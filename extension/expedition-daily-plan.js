"use strict";

// One saved theme per slot. Only an idle slot's displayed theme is actionable.
// A busy slot's saved next theme can be redrawn if it conflicts when opened.
function dailyExpeditionRequests(bays, remaining) {
  const slots = [], conflicts = expeditionThemeConflicts(bays);
  for (const {bay, busy, theme, nextTheme, nextToday, readyAt} of bays ?? []) {
    if (busy && nextToday === false) continue;
    const saved = busy ? nextTheme : theme;
    if (!Object.hasOwn(themes,saved)) continue;
    const conflict = conflicts.get(bay);
    slots.push(conflict ? {...conflict,stage:"reserve",theme:null}
      : {stage:busy?"next":"now",theme:saved,bay, ...(busy && Number.isFinite(readyAt) ? {readyAt} : {})});
  }
  slots.sort((a,b) => (a.stage==="now"?0:a.stage==="next"?1:2)-(b.stage==="now"?0:b.stage==="next"?1:2) || a.bay-b.bay);
  const unknown = Math.max(0, remaining - slots.length);
  for (let i=0;i<unknown;i++) slots.push({stage:"reserve",theme:null,bay:null});
  return slots;
}

function dailyExpeditionPlan(data, level100, report = () => {}) {
  const task = dailyExpeditionPlanTask(data, level100, report);
  let step = task.next();
  while (!step.done) step = task.next();
  return step.value;
}
function expeditionPlanningContext(data, level100) {
  const unique = new Map(data.candidates.filter(mon => mon.expedition && !mon.usedToday && !mon.away)
    .map(mon => [mon.rosterIndex, mon]));
  return {
    entries: [...unique.values()].map(mon => ({
      mon, unit: fighter(mon, level100 && isPriorityCandidate(mon)), profiles: {},
    })),
    coverage: {},
    ranked: new Map(),
    routes: new Map(),
    samples: new Map(),
  };
}

// Cooperative task for the Safari inline fallback (yield = repaint/cancel point).
function* dailyExpeditionPlanTask(data, level100, report = () => {}, shared = expeditionPlanningContext(data, level100)) {
  const excludedThemes = excludedExpeditionThemes(data.excludedThemes);
  const keys = allowedExpeditionThemes(excludedThemes);
  const allThemes = data.kind === "expedition-themes";
  const remaining = allThemes ? keys.length : Math.max(0, Math.min(10, Math.trunc(data.remaining) || 0));
  // All expedition recommendation options use the same floor-one battle
  // forecast and project loot for every unlocked starting floor.
  const from = 1;
  const starts = unlockedExpeditionStarts(data.undergroundBest);
  const requests = allThemes ? keys.map(theme=>({stage:"theme",theme,bay:null})) : dailyExpeditionRequests(data.bays, remaining);
  const {entries, coverage, ranked} = shared;
  if (allThemes && entries.length < 3) return {plans: [], remaining, from, trials, excludedThemes};

  // Precompute real matchup coverage for each available theme.
  for (const [i, theme] of keys.entries()) {
    report(0, i, keys.length, undefined, allThemes ? undefined : .03 * i / keys.length);
    yield;
    if (coverage[theme]) continue;
    const themeEntries = entries.map(entry => {
      const profile = {mon: entry.mon, unit: entry.unit};
      entry.profiles[theme] = profile;
      return profile;
    });
    coverage[theme] = yield* expeditionMatchupsTask(theme, data.dexEnd, from, themeEntries);
  }
  const groupKeys = request => request.theme ? [request.theme] : keys;
  function score(request, team) {
    const scenarios = groupKeys(request);
    return scenarios.reduce((sum, theme) => sum + coverage[theme](team.map(entry => entry.profiles[theme])), 0) / scenarios.length;
  }
  for (const theme of keys) {
    if (ranked.has(theme)) continue;
    ranked.set(theme,
    entries.map(entry => ({entry, value: score({theme}, [entry])}))
      .sort((a, b) => expeditionScoreCompare(a.value, b.value, a.entry.mon, b.entry.mon))
      .map(({entry}) => entry));
    yield;
  }
  const compatible = (team, entry) => team.every(member => expeditionCompatible(member.mon, entry.mon));
  const id = entry => entry.mon.rosterIndex;
  const legal = team => team.every((entry, index) => compatible(team.slice(0, index), entry));
  function* sample(theme, team, count, seed, miningStarts) {
    const context = [theme, data.dexEnd, from, data.autoSwitch !== false];
    const routeKey = JSON.stringify(context);
    if (!shared.routes.has(routeKey)) {
      shared.routes.set(routeKey, undergroundRoute(theme, data.dexEnd, from, data.autoSwitch));
    }
    return yield* expeditionCachedSampleTask(shared.samples, context, shared.routes.get(routeKey),
      team.map(id), team.map(entry => entry.unit), count, seed, miningStarts);
  }

  if (!allThemes) return yield* adaptiveExpeditionPlan({data, remaining, from, starts, requests, entries,
    keys, ranked, id, score, compatible, report, level100, sample});

  function* recommend(request, taken) {
    const available = ranked.get(request.theme).filter(entry => !taken.has(id(entry)));
    let best = null;
    // Different leads and complementary counters, using the full remaining
    // pool as a fallback if the short list contains incompatible forms.
    for (const lead of available.slice(0, 5)) {
      yield;
      const team = [lead];
      while (team.length < 3) {
        const pool = available.filter(entry => !team.includes(entry) && compatible(team, entry));
        if (!pool.length) break;
        let chosen = null, max = -1;
        for (const entry of pool.slice(0, 18)) {
          const value = score(request, [...team, entry]);
          if (expeditionScoreBetter(value, entry.mon, max, chosen?.mon)) { chosen = entry; max = value; }
        }
        team.push(chosen);
      }
      if (team.length !== 3) continue;
      const value = score(request, team);
      if (!best || expeditionTeamBetter(value, team, best.value, best.team)) best = {request, team, value};
    }
    if (best) return best;
    const fallback = firstExpeditionTeam(available);
    return fallback && {request, team: fallback, value: score(request, fallback)};
  }
  function* assign(order) {
    const taken = new Set();
    const plans = [];
    for (const request of order) {
      if (plans.length === remaining) break;
      const plan = yield* recommend(request, taken);
      if (!plan) continue;
      plan.team.forEach(entry => taken.add(id(entry)));
      plans.push(plan);
    }
    return plans;
  }
  const stages = ["theme"];
  const byStage = stages.map(stage => requests.filter(row => row.stage === stage));
  const orders = [
    byStage.flat(),
    byStage.flatMap(group => [...group].reverse()),
    byStage.flatMap(group => [...group.slice(1), ...group.slice(0, 1)]),
  ];
  if (allThemes) {
    for(let i=2;i<requests.length;i++) orders.push([...requests.slice(i),...requests.slice(0,i)]);
    orders.push([...requests].sort((a,b)=>ranked.get(a.theme).slice(0,3).reduce((n,entry)=>n+score(a,[entry]),0)-ranked.get(b.theme).slice(0,3).reduce((n,entry)=>n+score(b,[entry]),0)));
  }
  const metrics = plans => [plans.length, plans.filter(({request}) => request.stage === "now").length,
    plans.filter(({request}) => request.stage === "next").length, plans.reduce((sum, plan) => sum + plan.value, 0)];
  function better(a, b) {
    const left = metrics(a), right = metrics(b);
    for (let i = 0; i < left.length; i++) {
      if (Math.abs(left[i] - right[i]) > 1e-9) return left[i] > right[i];
    }
    return expeditionAllocationTieBreak(a, b) < 0;
  }
  let best = [];
  const allocations = [];
  for (const [i, order] of orders.entries()) {
    report(1, i, orders.length);
    const plans = yield* assign(order);
    if (allThemes) allocations.push(plans);
    if (better(plans, best)) best = plans;
    yield;
  }

  // Improve the total by exchanging individuals across disjoint teams, then
  // consider strong unused individuals; never consume a used individual twice.
  for (let a = 0; a < best.length; a++) {
    report(2, a, best.length);
    yield;
    for (let b = a + 1; b < best.length; b++) {
      const first = best[a], second = best[b];
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
        const left = [...first.team], right = [...second.team];
        [left[i], right[j]] = [right[j], left[i]];
        if (!legal(left) || !legal(right)) continue;
        const leftValue = score(first.request, left), rightValue = score(second.request, right);
        if (leftValue + rightValue <= first.value + second.value + 1e-9) continue;
        first.team = left; first.value = leftValue;
        second.team = right; second.value = rightValue;
      }
    }
    const plan = best[a];
    const used = new Set(best.flatMap(row => row.team.map(id)));
    for (const spare of ranked.get(plan.request.theme).filter(entry => !used.has(id(entry))).slice(0, 12)) {
      for (let i = 0; i < 3; i++) {
        const team = [...plan.team];
        team[i] = spare;
        if (!legal(team) || used.has(id(spare))) continue;
        const value = score(plan.request, team);
        if (value <= plan.value + 1e-9) continue;
        used.delete(id(plan.team[i])); used.add(id(spare));
        plan.team = team; plan.value = value;
      }
    }
  }

  // Run actual independent battle samples for every allocated team.
  const copyPreviews = new Map();
  if (allThemes && best.length) {
    // Matchup coverage is a fast heuristic, not an actual floor forecast.
    // Compare a handful of complete, disjoint assignments using real route
    // samples, so the chosen six teams prioritize combined reachable floors.
    const options = new Map();
    const planKey = plan => plan.request.theme+":"+plan.team.map(id).join(",");
    const add = plans => {
      if (plans.length === best.length) options.set(plans.map(planKey).sort().join("/"),plans);
    };
    add(best);
    allocations.sort((a,b)=>better(a,b)?-1:better(b,a)?1:0).forEach(plans=>{if(options.size<(data.quickRefresh?2:4))add(plans);});
    const previews = new Map();
    function* average(plan) {
      const key=planKey(plan);
      if (!previews.has(key)) {
        const result = yield* sample(plan.request.theme, plan.team, 12, 4000);
        previews.set(key,result.mean);
        if(!copyPreviews.has(plan.request.theme)) copyPreviews.set(plan.request.theme,[]);
        copyPreviews.get(plan.request.theme).push({team:plan.team.map(id),...result});
      }
      return previews.get(key);
    };
    let peak=-Infinity;
    for(const [i,plans] of [...options.values()].entries()) {
      report(2,i,options.size);
      yield;
      let total = 0;
      for (const plan of plans) total += yield* average(plan);
      if(Number.isFinite(peak) && Math.abs(total-peak)<=1e-9 ? expeditionAllocationTieBreak(plans,best)<0 : total>peak){peak=Math.max(peak,total);best=plans;}
    }
  }
  const totals = expeditionLootTotals(data.undergroundPlates);
  best.sort((a, b) => stages.indexOf(a.request.stage) - stages.indexOf(b.request.stage)
    || (allThemes ? keys.indexOf(a.request.theme)-keys.indexOf(b.request.theme) : (a.request.bay ?? 0) - (b.request.bay ?? 0)));
  const totalScenarios = best.reduce((sum, {request}) => sum + groupKeys(request).length, 0);
  let completed = 0;
  const plans = [];
  for (const {request, team} of best) {
    const lootBonus = friendLootBonus(team.map(entry => entry.mon));
    const scenarios = [];
    for (const theme of groupKeys(request)) {
      report(3, completed++, totalScenarios);
      yield;
      const {clearedFloors, miningMs, ...result} = yield* sample(theme, team, trials, 0, data.includeMining ? starts : undefined);
      scenarios.push({theme, ...result, loot: expeditionLootForecast(clearedFloors, starts, totals, lootBonus, miningMs)});
    }
    plans.push({...request, team: team.map(id), scenarios, loot:averageExpeditionLoot(scenarios.map(row=>row.loot)),
      lootBonus, mean: scenarios.reduce((sum, row) => sum + row.mean, 0) / scenarios.length});
    yield;
  }
  for (const plan of plans) {
    const blocked = new Set(plans.filter(other=>other!==plan).flatMap(other=>other.team));
    const samples = [...(copyPreviews.get(plan.theme)??[]),...plans.filter(other=>other.theme===plan.theme).map(other=>({team:other.team,...other.scenarios[0]}))];
    Object.assign(plan, expeditionCopyComparison(plan.team, entries.map(entry=>entry.mon), samples, {blocked,starts,totals}));
  }
  return {plans, remaining, from, trials, excludedThemes};
}

// The same priority/fallback rule is used by the existing daily collision
// planner and by the first-wave forecast. Exclusions affect dispatch, not draws.
function expeditionDrawOptions(keys, groups) {
  for (let n = groups.length; n >= 0; n--) {
    const blocked = new Set(groups.slice(0, n).flat());
    const available = keys.filter(key => !blocked.has(key));
    if (available.length) return available;
  }
  return [];
}
function expeditionBayThemeOptions(keys, state, bay, opening = false) {
  const others = state.filter(other => other.bay !== bay.bay);
  const shown = others.map(other => other.theme).filter(Boolean);
  const saved = others.map(other => other.busy ? other.nextTheme : other.theme).filter(Boolean);
  if (!opening) return expeditionDrawOptions(keys, [[bay.theme], shown, saved]);
  const value = bay.busy ? bay.nextTheme : bay.theme;
  const collision = others.some(other => other.theme === value && (other.busy || other.bay < bay.bay));
  return value && keys.includes(value) && !collision ? [value] : expeditionDrawOptions(keys, [shown, saved]);
}

// Enumerate the conditional draws (including collision rerolls) while small;
// systematic probability sampling bounds larger trees. Unlike cyclic shifts,
// the second draw depends on the first and can explore nonadjacent pairs.
// Collection order is a planning assumption: use the first-wave dispatch order.
function staggerExpeditionDraws(keys, bays, firstWave, limit = 36) {
  if (!keys.length || !firstWave.length) return [];
  let branches = [{state: bays.map(bay => ({...bay})), weight: 1}];
  const sampled = rows => {
    let i = 0, cumulative = rows[0].weight;
    const total = rows.reduce((sum, row) => sum + row.weight, 0);
    return Array.from({length: limit}, (_, j) => {
      const point = (j + .5) * total / limit;
      while (i < rows.length - 1 && point >= cumulative) cumulative += rows[++i].weight;
      return {state: rows[i].state, weight: 1 / limit};
    });
  };
  const advance = (bayId, opening) => {
    const expanded = [];
    for (const {state, weight} of branches) {
      const bay = state.find(row => row.bay === bayId);
      if (!bay) continue;
      const choices = expeditionBayThemeOptions(keys, state, bay, opening);
      for (const theme of choices) {
        expanded.push({weight: weight / choices.length, state: state.map(row => row.bay !== bayId ? row :
          opening ? {...row, busy: false, theme, nextTheme: null} : {...row, busy: true, nextTheme: theme})});
      }
    }
    // Identical states can result from rerolls; combine probability before
    // capping so repeated paths do not crowd out different scenarios.
    const combined = new Map();
    for (const row of expanded) {
      const key = JSON.stringify(row.state.map(bay => [bay.bay, bay.busy, bay.theme, bay.nextTheme]));
      if (combined.has(key)) combined.get(key).weight += row.weight;
      else combined.set(key, row);
    }
    const rows = [...combined.values()];
    branches = rows.length > limit ? sampled(rows) : rows;
  };
  for (const bay of firstWave) advance(bay, false);
  for (const bay of firstWave) advance(bay, true);
  if (!branches.length) return [];
  const equal = branches.every(row => Math.abs(row.weight - branches[0].weight) < 1e-12);
  return (equal ? branches : sampled(branches)).map(row => row.state);
}

// Equal weights are a planning assumption, not a prediction of the game's
// draws. Each block of six covers each possible theme once per turn. For
// two or more turns, cover all 36 ordered first pairs (including repeats).
function dailyExpeditionPaths(keys, count) {
  if (!count) return [];
  const n = keys.length, paths = [], random = dice(89621);
  for (let block = 0; block < (count === 1 ? 1 : n); block++) {
    const rows = keys.map((key, i) => count === 1 ? [key] : [key, keys[(i + block + 1) % n]]);
    for (let turn = 2; turn < count; turn++) {
      const column = [...keys];
      for (let i = n - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [column[i], column[j]] = [column[j], column[i]];
      }
      rows.forEach((path, i) => path.push(column[i]));
    }
    paths.push(...rows);
  }
  return paths;
}

// Model the first pending wave under the same exclusion priorities as the
// game. The player may collect finished bays in a different order, so compare
// multiple orders; later unknown cycles retain the balanced theme assumption.
function dailyCollisionPaths(keys,count,bays,requests,excluded = new Set()) {
  const pending=requests.filter(row=>row.savedTheme);
  if (!count || !pending.length) return dailyExpeditionPaths(keys,count);
  const random=dice(19871), paths=[];
  const baseline=dailyExpeditionPaths(keys,Math.max(2,count));
  for(const [i,base] of baseline.entries()) {
    const state=(bays??[]).map(bay=>({...bay}));
    const draw=(groups)=>{
      const available=expeditionDrawOptions(keys,groups);
      return available[Math.min(available.length-1,Math.floor(random()*available.length))];
    };
    const others=bay=>state.filter(other=>other.bay!==bay.bay);
    const shown=bay=>others(bay).map(other=>other.theme).filter(Boolean);
    const saved=bay=>others(bay).map(other=>other.busy?other.nextTheme:other.theme).filter(Boolean);
    const dispatch=bay=>{
      bay.busy=true;
      bay.nextTheme=draw([[bay.theme],shown(bay),saved(bay)]);
    };
    // Confirmed idle slots are used now. Conflicting idle snapshots get
    // resolved before any later releases, just as the game's opening does.
    for(const req of requests.filter(row=>row.stage==="now")){
      const bay=state.find(row=>row.bay===req.bay); if(bay)dispatch(bay);
    }
    const resolve=bay=>{
      const value=bay.busy?bay.nextTheme:bay.theme;
      bay.busy=false;
      const collision=others(bay).some(other=>other.theme===value&&(other.busy||other.bay<bay.bay));
      bay.theme=!value||collision?draw([shown(bay),saved(bay)]):value;
      bay.nextTheme=null;
      const theme=bay.theme;if(!excluded.has(theme))dispatch(bay);return theme;
    };
    const unsettled = requests.filter(req=>req.savedTheme || req.stage==="next").sort((a,b)=>a.bay-b.bay);
    const idle=unsettled.filter(req=>!state.find(bay=>bay.bay===req.bay)?.busy);
    const active=unsettled.filter(req=>state.find(bay=>bay.bay===req.bay)?.busy);
    // Uniform permutations of pending completed slots; a duplicate is
    // retained only if still legal at its opening, otherwise redrawn.
    for(let j=active.length-1;j>0;j--){const k=Math.floor(random()*(j+1));[active[j],active[k]]=[active[k],active[j]];}
    const path=[];
    for(const req of [...idle,...active]){
      if(path.length===count)break;
      const bay=state.find(row=>row.bay===req.bay);
      if(bay){const theme=resolve(bay);if(req.savedTheme)path.push(theme);}
    }
    // Repeats in later independent cycles are legal, unlike simultaneous bays.
    while(path.length<count)path.push(base[path.length%base.length]);
    paths.push(path);
  }
  return paths;
}

function* adaptiveExpeditionPlan({data, remaining, from, starts, requests, entries, keys, ranked, id, score, compatible, report, level100, sample}) {
  const grades = ["uncommon", "rare", "legendary", "mega"];
  // Added rewards are display-only; keep the existing optimization objectives.
  const displayGrades = [...grades, "common", "rareCandy", "bigCandy"];
  const objective = [...grades, "totalLoot"].includes(data.dailyObjective) ? data.dailyObjective : "floors";
  const excludedThemes=excludedExpeditionThemes(data.excludedThemes);
  const excluded=new Set(excludedThemes);
  const skippedBays=requests.filter(row=>excluded.has(row.theme));
  const activeRequests=requests.filter(row=>!excluded.has(row.theme));
  const availableRequests=activeRequests.filter(row=>row.theme);
  const compareDepartureTimes=data.kind==="expedition-daily" && remaining>0 &&
    availableRequests.length>remaining && availableRequests.some(row=>row.stage==="next");
  const known=compareDepartureTimes ? availableRequests : availableRequests.slice(0,remaining);
  const skippedCount=Math.min(skippedBays.length, Math.max(0,remaining-known.length));
  // A skipped known bay is not an automatic reroll. Unknown draw paths
  // retain every possible theme, and excluded draws consume no Pokémon.
  const allAfterReset=data.bays?.length && data.bays.every(bay=>bay.busy && bay.nextToday===false);
  const noOpenPath=allAfterReset || (skippedBays.length && !activeRequests.some(row=>row.bay!=null));
  const count=noOpenPath ? 0 : Math.max(0,remaining-known.length-skippedCount);
  const conflicts = requests.filter(row=>row.savedTheme).map(({bay,savedTheme,withBays})=>({bay,theme:savedTheme,withBays}));
  const paths = data.auditPaths ? data.auditPaths(count)
    : dailyCollisionPaths(Object.keys(themes),count,data.bays,activeRequests,excluded);
  const totals = expeditionLootTotals(data.undergroundPlates);
  const copySamples = new Map(), verifiedSamples = new Map();
  function* evaluate(theme, team, n, seed) {
    const verified = verifiedSamples.get(theme)?.get(team.map(id).join(","));
    const battle = verified ?? (yield* sample(theme, team, n, seed,
      data.includeMining && seed === 0 ? starts : undefined));
    const {clearedFloors, miningMs, ...result} = battle;
    // FriendLend: team max loot bonus (max, not sum) multiplies the expedition loot.
    const lootBonus = friendLootBonus(team.map(entry => entry.mon));
    const loot = expeditionLootForecast(clearedFloors, starts, totals, lootBonus, miningMs);
    if (!copySamples.has(theme)) copySamples.set(theme,new Map());
    const ids=team.map(id), cache=copySamples.get(theme), key=ids.join(",");
    if (!cache.has(key) || cache.get(key).trials < result.trials) cache.set(key,{team:ids,...result,loot,lootBonus});
    if (objective === "floors") return {theme, ...result, loot, value: result.mean, lootBonus};
    const amount = row => objective === "totalLoot" ? grades.reduce((sum, grade) => sum + row[grade], 0) : row[objective];
    const best = loot.reduce((a, b) => amount(b) > amount(a) ? b : a);
    return {theme, ...result, loot, value: amount(best), bestFrom: best.from, lootBonus};
  }

  // Build only the teams encountered by this policy. The choice at a turn
  // depends on the current theme and the unused roster, never later draws.
  const choices = new Map(), teams = new Map();
  function register(theme, team) {
    const teamKey = theme + ":" + team.map(id).join(",");
    if (!teams.has(teamKey)) teams.set(teamKey, {theme, team, teamKey});
    return teams.get(teamKey);
  }
  function pick(theme, taken) {
    const pool = ranked.get(theme);
    const leaders = [];
    for (const entry of pool) {
      if (!taken.has(id(entry))) leaders.push(entry);
      if (leaders.length === 9) break;
    }
    if (leaders.length < 3) return null;
    const key = theme + ":" + leaders.map(id).join(",");
    if (choices.has(key)) return choices.get(key);
    let team = [leaders[0]];
    while (team.length < 3) {
      let best, peak = -Infinity;
      for (const entry of leaders) {
        if (team.includes(entry) || !compatible(team, entry)) continue;
        const value = score({theme}, [...team, entry]);
        if (expeditionScoreBetter(value, entry.mon, peak, best?.mon)) { peak = value; best = entry; }
      }
      if (!best) break;
      team.push(best);
    }
    // When the shortlist contains conflicting forms or Megas, allow any
    // eligible replacement. Such a fallback is not keyed by leaders alone.
    const fallback = team.length < 3;
    if (fallback) team = firstExpeditionTeam(pool.filter(entry => !taken.has(id(entry))));
    if (!team) return null;
    const selected = register(theme, team);
    if (!fallback) choices.set(key, selected);
    return selected;
  }
  const take = (taken, row) => row.team.forEach(entry => taken.add(id(entry)));
  const options = new Map();
  const raidAware = data.kind === "expedition-raid";
  const raidIds = new Set(raidAware ? entries.filter(entry=>entry.mon.raidActive).map(id) : []);
  const raidPlanning = raidIds.size > 0;
  const waitsForRaid = choice => choice.team.some(entry => raidIds.has(id(entry)));
  const immediate = ({request,choice}) => request.stage === "now" && !waitsForRaid(choice);
  function propose(order, omit = [], fixed = [], immediateBays = null) {
    const taken = new Set(omit), assigned = [...fixed];
    for (const {choice} of fixed) take(taken, choice);
    for (const request of order) {
      if (assigned.length >= remaining) break;
      if (fixed.some(row=>row.request===request)) continue;
      const blocked = raidPlanning && immediateBays?.has(request.bay) && request.stage === "now"
        ? new Set([...taken,...raidIds]) : taken;
      const choice = pick(request.theme, blocked);
      if (!choice) { if (raidPlanning) continue; break; }
      take(taken, choice);
      assigned.push({request, choice});
    }
    assigned.sort((a,b) => known.indexOf(a.request) - known.indexOf(b.request));
    const key = assigned.map(({request, choice}) => known.indexOf(request) + "/" + choice.teamKey).join("|");
    if (!options.has(key)) options.set(key, {assigned, future: []});
    return options.get(key);
  }

  // In addition to changing which bay picks first, explicitly try leaving
  // each individual out. Omissions constrain known assignments only. Every
  // omitted individual is immediately available again on every future path.
  const base = propose(known);
  const now = known.filter(row => row.stage === "now"), next = known.filter(row => row.stage === "next");
  const rotate = (rows, i) => rows.slice(i).concat(rows.slice(0, i));
  for (let i = 1; i < known.length; i++) {
    propose([...rotate(now, i % (now.length || 1)), ...rotate(next, i % (next.length || 1))]);
    if (compareDepartureTimes || known.length <= remaining) propose(rotate(known, i));
  }
  // Explore both waiting and immediately dispatchable assignments. The
  // raid members remain in the shared pool for later slots and unknown draws.
  if (raidPlanning && now.length) {
    const allNow = new Set(now.map(row=>row.bay));
    propose(known,[],[],allNow);
    for (const request of now) {
      const first = [request,...known.filter(row=>row!==request)];
      propose(first,[],[],new Set([request.bay]));
      propose(first,[],[],new Set([...allNow].filter(bay=>bay!==request.bay)));
    }
  }
  if (count && entries.length > base.assigned.length * 3) {
    for (const {choice} of base.assigned) for (const entry of choice.team) propose(known, [id(entry)]);
    for (const theme of keys) {
      const choice = pick(theme, new Set());
      if (choice) propose(known, choice.team.map(id));
    }
  }

  // Build and verify an independent current-only assignment. Coverage-only
  // greedy selection can miss entire high-performing teams (e.g. saved teams).
  // Mix actual optimizer leaders, coverage counters, and existing teams.
  const byId = new Map(entries.map(entry => [id(entry), entry]));
  const currentSlots = [], verifiedSlots = [], verifiedAlternatives = [];
  const verifiedThemeSlots = new Map();
  const independentRequests=data.verifiedSearch || compareDepartureTimes ? known : now;
  for (const [index, request] of independentRequests.entries()) {
    report(0, index, independentRequests.length, "독립 편성 탐색",
      .03 + .72 * index / independentRequests.length);
    yield;
    if (data.verifiedSearch) {
      // The independent search has no bay-specific inputs. Reuse the entire
      // shortlist and verification when multiple departures share one theme.
      let slot = verifiedThemeSlots.get(request.theme);
      if (!slot) {
        slot = yield* slotTeamsTask({theme:request.theme}, entries.map(entry=>entry.mon),
          data.dexEnd, level100, (stage, done, total)=>report(stage, done, total,
            `${themes[request.theme].name} · ${index+1}/${independentRequests.length} 자리 · ${["개체 비교","편성 탐색","유력 편성","정밀 검증 표본"][stage]}`,
            .03 + .72 * (index + expeditionWeightedProgress(stage, done, total, expeditionSlotWeights)) / independentRequests.length),
          data.deep, data.autoSwitch, {miningStarts:data.includeMining ? starts : undefined});
        verifiedThemeSlots.set(request.theme, slot);
      }
      if (!verifiedSamples.has(request.theme)) verifiedSamples.set(request.theme,new Map());
      for (const team of slot.teams) verifiedSamples.get(request.theme).set(team.team.join(","),team);
      const teams = [];
      for (const result of slot.teams) {
        const choice = register(request.theme,result.team.map(value=>byId.get(value)));
        const verified = yield* evaluate(request.theme,choice.team,trials,0);
        teams.push({team:result.team, mean:verified.value, choice, lent:result.lent, lootBonus:result.lootBonus});
      }
      teams.sort((a,b)=>b.mean-a.mean || b.lent-a.lent || b.lootBonus-a.lootBonus);
      verifiedSlots.push({request,teams});
      if (request.stage==="now") currentSlots.push({request,teams});
      if (teams.length && remaining===1) verifiedAlternatives.push(propose([],[],[{request,choice:teams[0].choice}]));
      continue;
    }
    const coverageOrder = ranked.get(request.theme);
    let optimizerOrder = coverageOrder;
    try {
      const scoreMon = expeditionScorer(request.theme, "optimizer", level100);
      optimizerOrder = entries.map(entry => ({entry, score: scoreMon(entry.mon)}))
        .sort((a,b) => expeditionScoreCompare(a.score, b.score, a.entry.mon, b.entry.mon)).map(({entry})=>entry);
    } catch {}
    const shortlist = [...new Set([...optimizerOrder.slice(0, 10), ...coverageOrder.slice(0, 10)])];
    const all = [];
    for (let a=0; a<shortlist.length-2; a++) for (let b=a+1; b<shortlist.length-1; b++) {
      yield;
      if (!compatible([shortlist[a]],shortlist[b])) continue;
      for (let c=b+1;c<shortlist.length;c++) {
        const team=[shortlist[a],shortlist[b],shortlist[c]];
        if (!compatible(team.slice(0,2),team[2])) continue;
        all.push({team,coverage:score(request,team),
          optimizer:team.reduce((total,entry)=>total+optimizerOrder.indexOf(entry),0)});
      }
    }
    const probe=new Map();
    const add=team=>{
      if (team.length!==3 || new Set(team).size!==3 || !team.every((entry,i)=>compatible(team.slice(0,i),entry))) return;
      const key=team.map(id).join(",");
      if(!probe.has(key))probe.set(key,register(request.theme,team));
    };
    const saved=(data.bays?.find(row=>row.bay===request.bay)?.team??[]).map(value=>byId.get(value));
    if(saved.length===3&&saved.every(Boolean))add(saved);
    all.sort((a,b)=>expeditionTeamCompare(a.coverage, b.coverage, a.team, b.team));
    all.slice(0,32).forEach(({team})=>add(team));
    all.slice().sort((a,b)=>a.optimizer-b.optimizer || expeditionTeamTieBreak(a.team,b.team)).slice(0,24).forEach(({team})=>add(team));
    // Ensure alternatives do not all share the same strongest individuals.
    for(const lead of shortlist.slice(0,6)){
      all.filter(({team})=>!team.includes(lead)).slice(0,4).forEach(({team})=>add(team));
    }
    const fallback=pick(request.theme,new Set());if(fallback)add(fallback.team);
    const sampled=[];
    for (const choice of probe.values()) { sampled.push({choice, sample:yield* evaluate(request.theme,choice.team,5,1000)}); yield; }
    sampled.sort((a,b)=>{
        if (Math.abs(a.sample.value-b.sample.value)>1e-9) return b.sample.value-a.sample.value;
        if (Math.abs(b.sample.mean-a.sample.mean)>1e-9) return b.sample.mean-a.sample.mean;
        return expeditionTeamTieBreak(a.choice.team,b.choice.team);
      });
    const finalists=new Set(sampled.slice(0,12).map(row=>row.choice));
    if(saved.length===3&&saved.every(Boolean)){
      const incumbent=[...probe.values()].find(choice=>choice.team.every(entry=>saved.includes(entry)));
      if(incumbent)finalists.add(incumbent);
    }
    for(const lead of sampled[0]?.choice.team??[]){
      sampled.filter(({choice})=>!choice.team.includes(lead)).slice(0,3).forEach(({choice})=>finalists.add(choice));
    }
    const verified=[];
    for (const choice of finalists) {
      const sample=yield* evaluate(request.theme,choice.team,Math.min(32,trials),2000);
      verified.push({team:choice.team.map(id),mean:sample.value,choice,
        lent:expeditionTeamLent(choice.team),lootBonus:expeditionTeamLootBonus(choice.team)});
      yield;
    }
    verified.sort((a,b)=>Math.abs(a.mean-b.mean)>1e-9?b.mean-a.mean:expeditionTeamTieBreak(a.choice.team,b.choice.team));
    if (request.stage==="now") currentSlots.push({request, teams:verified});
    if (compareDepartureTimes) for (const {choice} of verified.slice(0,2)) {
      propose(rotate(known,index).slice(1),[],[{request,choice}]);
    }
    yield;
  }
  report(2, 0, 0, "중복 없는 팀 배정", .75);
  const anchorCurrent=(yield* assignSlotsTask(currentSlots,Math.min(remaining,now.length),"sum"))
    .flatMap(slot=>slot.plan?[{request:slot.request,choice:slot.plan.choice}]:[]);
  const anchor=propose(next,[],anchorCurrent);
  if (verifiedSlots.length && remaining>1) {
    const joint = (yield* assignSlotsTask(verifiedSlots,remaining,"sum"))
      .flatMap(slot=>slot.plan?[{request:slot.request,choice:slot.plan.choice}]:[]);
    verifiedAlternatives.push(propose(known,[],joint));
  }

  function rollout(option, path) {
    const taken = new Set(), rows = [];
    for (const {choice} of option.assigned) take(taken, choice);
    for (const theme of path) {
      if (excluded.has(theme)) continue;
      const choice = pick(theme, taken);
      if (!choice) break;
      rows.push(choice);
      take(taken, choice);
    }
    return rows;
  }
  const sum = (rows, fn) => rows.reduce((total, row) => total + fn(row), 0);
  function compare(a, b) {
    if (compareDepartureTimes) return b.assigned.length-a.assigned.length || b.value-a.value || b.now-a.now || b.floors-a.floors;
    if (raidPlanning) return b.assigned.length-a.assigned.length ||
      Number(b.now>0)-Number(a.now>0) || b.value-a.value || b.now-a.now || b.runs-a.runs ||
      b.lent-a.lent || b.lootBonus-a.lootBonus;
    return b.now - a.now || b.assigned.length - a.assigned.length ||
      b.value - a.value || b.currentValue - a.currentValue || b.floors - a.floors || b.runs - a.runs ||
      b.lent - a.lent || b.lootBonus - a.lootBonus;
  }
  // Screen against one balanced block, then replay the finalists against
  // the full set. Use common battle seeds, share identical team previews,
  // and spend extra samples on teams used on many different paths.
  function* screen(candidates, pathCount, phase, budget) {
    const weights = new Map();
    const add = (choice, weight) => weights.set(choice, (weights.get(choice) ?? 0) + weight);
    const divisor = Math.max(1, pathCount);
    for (const option of candidates) {
      for (const {choice} of option.assigned) add(choice, divisor);
      while (option.future.length < pathCount) {
        option.future.push(rollout(option, paths[option.future.length]));
        yield;
      }
      for (const rows of option.future) for (const choice of rows) add(choice, 1);
    }
    const scale = Math.max(0, budget - weights.size) / (sum([...weights.values()], Math.sqrt) || 1);
    let done = 0;
    for (const [choice, weight] of weights) {
      if (done++ % 5 === 0) report(phase, done, weights.size, "전체 편성 비교",
        (phase === 1 ? .77 : .84) + (phase === 1 ? .07 : .06) * done / weights.size);
      // Equal sample counts keep the same future lineup comparable across exclusions.
      const n = data.auditPaths ? (phase === 1 ? 3 : 8)
        : Math.min(phase === 1 ? 10 : 24, 1 + Math.floor(scale * Math.sqrt(weight)));
      if (!choice.preview || choice.preview.trials < n) choice.preview = yield* evaluate(choice.theme, choice.team, n, 4000);
      yield;
    }
    for (const option of candidates) {
      option.now = option.assigned.filter(immediate).length;
      option.runs = sum(option.future, rows => rows.length) / divisor;
      const total = key => sum(option.assigned, ({choice}) => choice.preview[key]) +
        sum(option.future, rows => sum(rows, choice => choice.preview[key])) / divisor;
      option.value = total("value");
      option.floors = total("mean");
      option.currentValue = sum(option.assigned.filter(({request})=>request.stage==="now"),({choice})=>choice.preview.value);
      option.currentFloors = sum(option.assigned.filter(({request})=>request.stage==="now"),({choice})=>choice.preview.mean);
      option.lent = sum(option.assigned, ({choice}) => expeditionTeamLent(choice.team));
      option.lootBonus = sum(option.assigned, ({choice}) => expeditionTeamLootBonus(choice.team));
    }
    return candidates.sort(compare);
  }
  const screened = yield* screen([...options.values()], Math.min(paths.length, Object.keys(themes).length), 1, data.quickRefresh ? 160 : 420);
  const readyAnchor = raidPlanning ? screened.find(option=>option.now>0) : null;
  // Keep a verified comparison for each possible last departure.
  const lastRunAlternatives=compareDepartureTimes && remaining===1 ? known
    .map(request=>screened.find(option=>option.assigned[0]?.request===request)).filter(Boolean) : [];
  const finalOptions = yield* screen([...new Set([anchor, ...(readyAnchor?[readyAnchor]:[]), ...lastRunAlternatives, ...verifiedAlternatives,
    ...screened.slice(0,data.quickRefresh?2:4)])], paths.length, 2, data.quickRefresh?300:650);
  // Recheck current assignments on identical final seeds before exchanging
  // today's guaranteed performance for uncertain future benefits.
  const confirmed=new Map();
  function* verify(choice) {
    if(!confirmed.has(choice))confirmed.set(choice,yield* evaluate(choice.theme,choice.team,trials,0));
    return confirmed.get(choice);
  }
  const finalChoices = new Set(finalOptions.flatMap(option => (compareDepartureTimes ? option.assigned :
    option.assigned.filter(({request}) => request.stage === "now")).map(({choice}) => choice)));
  report(3, 0, finalChoices.size, "최종 편성 재검증", .90);
  for(const option of finalOptions){
    const current=option.assigned.filter(({request})=>request.stage==="now");
    // Verify the same choices in the same order, then aggregate once all are cached.
    for (const {choice} of compareDepartureTimes ? option.assigned : current) {
      yield* verify(choice);
      report(3, confirmed.size, finalChoices.size, "최종 편성 재검증",
        .90 + .04 * confirmed.size / Math.max(1, finalChoices.size));
    }
    option.currentValue=sum(current,({choice})=>confirmed.get(choice).value);
    option.currentFloors=sum(current,({choice})=>confirmed.get(choice).mean);
    option.futureValue=sum(option.assigned.filter(({request})=>request.stage!=="now"),({choice})=>(compareDepartureTimes ? confirmed.get(choice) : choice.preview).value)
      +sum(option.future,rows=>sum(rows,choice=>choice.preview.value))/Math.max(1,paths.length);
    yield;
  }
  const strongest=[...finalOptions].sort((a,b)=>b.now-a.now||b.currentValue-a.currentValue||b.currentFloors-a.currentFloors||b.lent-a.lent||b.lootBonus-a.lootBonus)[0];
  function worthwhile(option){
    if(option.now!==strongest.now)return false;
    const loss=Math.max(0,strongest.currentValue-option.currentValue);
    const futureGain=option.futureValue-strongest.futureValue;
    const cap=objective==="floors"?Math.max(10*strongest.now,.05*strongest.currentValue):Math.max(.05*strongest.currentValue,.05);
    const margin=objective==="floors"?5:.05;
    return !loss || (loss<=cap && futureGain>=1.5*loss && futureGain-loss>=margin);
  }
  const verifiedTotal=option=>option.currentValue+option.futureValue;
  const departureOptions=compareDepartureTimes ? finalOptions.sort((a,b)=>b.assigned.length-a.assigned.length ||
    verifiedTotal(b)-verifiedTotal(a) || b.now-a.now) : [];
  let best=compareDepartureTimes ? departureOptions[0] : raidPlanning ? finalOptions.sort((a,b)=>b.assigned.length-a.assigned.length ||
    Number(b.now>0)-Number(a.now>0) ||
    (b.currentValue+b.futureValue)-(a.currentValue+a.futureValue)||b.now-a.now||b.runs-a.runs||b.lent-a.lent||b.lootBonus-a.lootBonus)[0] :
    finalOptions.filter(worthwhile).sort((a,b)=>b.now-a.now||
    (b.currentValue+b.futureValue)-(a.currentValue+a.futureValue)||b.currentValue-a.currentValue||b.runs-a.runs||b.lent-a.lent||b.lootBonus-a.lootBonus)[0]??strongest;

  // v0.5.x 오늘 전체 편성 추천 — 첫 사이클 분할 배정 비교.
  // 지금은 남은 횟수만큼 팀을 한꺼번에 짜지만, 일부만 먼저 보내고 완료된 자리의 새 테마를
  // 본 뒤 나머지를 짜는 편이 기대값이 높을 수 있다. 첫 사이클 1팀 ~ 지금 출전 가능한 자리
  // 수(min(4, 빈 자리))마다 같은 표본·같은 테마 경로 가정으로 하루 기대 도달층(또는 목표값)을
  // 계산해 나란히 비교하고, 기대값이 가장 높은 안을 자동으로 고른다. 오차 범위(0.5%) 안이면
  // 더 적게 먼저 돌리는 안을 고르되, 기존 '전부 한 번에' 편성이 범위 안이면 그 기본 동작을
  // 그대로 유지한다. 사용자가 고르는 UI는 없다.
  const staggerTolerance = 0.005;
  const staggerMetric = row => objective === "floors" ? row.expectedFloors : row.expectedValue;
  let planPaths = paths;
  let stagger = null;
  if (data.kind === "expedition-daily" && !data.auditPaths && remaining > 1) {
    const nowAssigned = best.assigned.filter(({request}) => request.stage === "now");
    if (nowAssigned.length >= 2 && !requests.some(row => row.savedTheme) &&
        !data.bays?.some(bay => bay.busy && bay.nextToday !== false &&
          !best.assigned.some(({request}) => request.bay === bay.bay))) {
      const nextAssigned = best.assigned.filter(({request}) => request.stage !== "now");
      const metricChoice = choice => {
        const verified = confirmed.get(choice) ?? choice.preview;
        return objective === "floors" ? verified?.mean ?? 0 : verified?.value ?? 0;
      };
      const nowOrdered = [...nowAssigned].sort((a, b) =>
        metricChoice(b.choice) - metricChoice(a.choice) || known.indexOf(a.request) - known.indexOf(b.request));
      // Start-floor forecasts are alternatives, not additive rewards. Compare
      // every plan on the same (floor-one) basis and label it in the UI.
      const lootOf = result => {
        const row = result?.loot?.find(entry => entry.from === from);
        return Object.fromEntries(displayGrades.map(grade => [grade, Number(row?.[grade]) || 0]));
      };
      for (const {choice} of best.assigned) yield* verify(choice);
      const rows = [], optionFor = new Map();
      const drawTrials = data.quickRefresh ? 6 : 10;
      const allThemes = Object.keys(themes);
      const staggerPreviews = new Map();
      function* previewChoice(choice) {
        if (!staggerPreviews.has(choice)) {
          const preview = choice.preview?.trials >= drawTrials ? choice.preview :
            yield* evaluate(choice.theme, choice.team, drawTrials, 4000);
          // Do not mutate the baseline's previews after its totals are recorded.
          staggerPreviews.set(choice, {...choice, preview});
        }
        return staggerPreviews.get(choice);
      }
      for (let k = 1; k <= nowAssigned.length; k++) {
        report(3, k - 1, nowAssigned.length, "분할 배정 시나리오 비교",
          .94 + .04 * (k - 1) / nowAssigned.length);
        const wave1Now = nowOrdered.slice(0, k), heldOver = nowOrdered.slice(k);
        const heldOverThemes = heldOver.map(({request}) => request.theme).filter(Boolean);
        const waveBays = wave1Now.map(({request}) => request.bay).sort((a,b) => a-b);
        const tripsLeft = remaining - k - nextAssigned.length;
        const limit = data.quickRefresh ? 18 : 36;
        const firstDraws = tripsLeft > 0 ? staggerExpeditionDraws(allThemes, data.bays ?? [], waveBays, limit) : [[]];
        if (!firstDraws.length) continue;
        // If later cycles are needed, cross the first-wave outcomes with more
        // than one balanced tail. Preserve equal first-outcome weights.
        const repeats = tripsLeft > firstDraws[0].filter(bay => !bay.busy).length
          ? Math.max(1, Math.floor(limit / firstDraws.length)) : 1;
        const draws = Array.from({length:firstDraws.length * repeats}, (_, i) => firstDraws[i % firstDraws.length]);
        const assigned = [...wave1Now, ...nextAssigned]
          .sort((a, b) => known.indexOf(a.request) - known.indexOf(b.request));
        const option = {assigned, future: [], runs: 0, tripsLeft};
        const baseTaken = new Set(), pathList = [];
        for (const {choice} of assigned) take(baseTaken, choice);
        const laterPaths = dailyExpeditionPaths(allThemes, tripsLeft);
        for (const [index, state] of draws.entries()) {
          if (index % 5 === 0) report(3, index, draws.length, `분할 배정 ${k}/${nowAssigned.length} 시나리오`,
            .94 + .04 * (k - 1 + index / draws.length) / nowAssigned.length);
          const taken = new Set(baseTaken), pathRows = [], path = [];
          // See all currently open themes together, before committing to the
          // next team. Existing and freshly drawn themes compete on actual
          // preview value; don't silently truncate the new draws.
          const open = state.filter(bay => !bay.busy && allThemes.includes(bay.theme));
          const conflicts = expeditionThemeConflicts(state);
          const available = open.filter(bay => !excluded.has(bay.theme) && !conflicts.has(bay.bay));
          while (available.length && pathRows.length < tripsLeft) {
            let bestChoice = null, bestIndex = -1;
            for (const [i, bay] of available.entries()) {
              const choice = pick(bay.theme, taken);
              if (!choice) continue;
              const preview = yield* previewChoice(choice);
              if (!bestChoice || preview.preview.value > bestChoice.preview.value) {
                bestChoice = preview;
                bestIndex = i;
              }
              yield;
            }
            if (!bestChoice) break;
            available.splice(bestIndex, 1);
            pathRows.push(bestChoice);
            path.push(bestChoice.theme);
            take(taken, bestChoice);
          }
          // Further independent cycles use the existing balanced draw model.
          // An excluded/blocked opening consumes a planning opportunity, not
          // a team; do not silently reroll it into an allowed theme.
          const laterCount = Math.max(0, tripsLeft - open.length);
          if (pathRows.length && !available.length) {
            for (const theme of (laterPaths[index % laterPaths.length] ?? []).slice(0, laterCount)) {
              if (excluded.has(theme)) continue;
              const choice = pick(theme, taken);
              if (!choice) break;
              const preview = yield* previewChoice(choice);
              pathRows.push(preview);
              path.push(theme);
              take(taken, preview);
              yield;
            }
          }
          pathList.push(path);
          option.future.push(pathRows);
          yield;
        }
        const divisor = Math.max(1, pathList.length);
        option.runs = sum(option.future, pathRows => pathRows.length) / divisor;
        const lootTotal = Object.fromEntries(displayGrades.map(grade => [grade, 0]));
        for (const {choice} of assigned) {
          const loot = lootOf(confirmed.get(choice) ?? choice.preview);
          for (const grade of displayGrades) lootTotal[grade] += loot[grade];
        }
        for (const pathRows of option.future) for (const choice of pathRows) {
          const loot = lootOf(choice.preview);
          for (const grade of displayGrades) lootTotal[grade] += loot[grade] / divisor;
        }
        const row = {
          firstWave: k, remainingTrips: tripsLeft, expectedRuns: assigned.length + option.runs,
          expectedFloors: sum(assigned, ({choice}) => confirmed.get(choice)?.mean ?? choice.preview?.mean ?? 0) +
            sum(option.future, pathRows => sum(pathRows, choice => choice.preview?.mean ?? 0)) / divisor,
          expectedValue: sum(assigned, ({choice}) => confirmed.get(choice)?.value ?? choice.preview?.value ?? 0) +
            sum(option.future, pathRows => sum(pathRows, choice => choice.preview?.value ?? 0)) / divisor,
          heldOverThemes, drawScenarios: pathList.length, lootTotal, baseline: k === nowAssigned.length, selected: false,
        };
        optionFor.set(row, {option, paths: pathList, tripsLeft});
        rows.push(row);
      }
      const baselineRow = rows.find(row => row.baseline);
      const staggerRows = rows.filter(row => !row.baseline);
      if (baselineRow && staggerRows.length) {
        const baseMetric = staggerMetric(baselineRow);
        const bestMetric = Math.max(...staggerRows.map(staggerMetric));
        const within = staggerRows.filter(row => staggerMetric(row) >=
          bestMetric - Math.max(1e-9, Math.abs(bestMetric) * staggerTolerance) &&
          staggerMetric(row) > baseMetric + Math.max(1e-9, Math.abs(baseMetric) * staggerTolerance));
        within.sort((a, b) => a.firstWave - b.firstWave || staggerMetric(b) - staggerMetric(a));
        // Compare all first-wave sizes with the same policy, including "all at
        // once". Keep its immediate teams when it wins, and use its new forecast.
        const candidate = within[0] ?? baselineRow;
        candidate.selected = true;
        const picked = optionFor.get(candidate);
        planPaths = picked.paths;
        best = {...picked.option, staggerForecast: true, selectedStagger: candidate.baseline ? null : candidate};
        stagger = {tolerance: staggerTolerance, selectedFirstWave: candidate.firstWave,
          baselineFirstWave: baselineRow.firstWave, lootFrom: from, rows};
      }
    }
  }

  const plans = [];
  for (const [i, {request, choice}] of best.assigned.entries()) {
    report(3, i, best.assigned.length, "추천팀 최종 확인", .98 + .01 * i / best.assigned.length);
    yield;
    const result = yield* verify(choice);
    plans.push({...request, ...(raidAware?{waitRaid:waitsForRaid(choice)}:{}), team: choice.team.map(id), scenarios: [result], mean: result.mean,
      loot: result.loot, lootBonus: result.lootBonus, bestFrom: result.bestFrom, expectedValue: result.value});
    yield;
  }
  const assignedIds = new Set(plans.flatMap(plan => plan.team));
  for (const plan of plans) {
    const blocked=new Set(plans.filter(other=>other!==plan).flatMap(other=>other.team));
    if (raidAware && !plan.waitRaid && plan.stage==="now") for (const id of raidIds) blocked.add(id);
    Object.assign(plan,expeditionCopyComparison(plan.team,entries.map(entry=>entry.mon),
      copySamples.get(plan.theme)?.values()??[],{blocked,starts,totals}));
  }
  const candidateIds = entries.map(id).filter(key => !assignedIds.has(key));
  const future = best.future.flat();
  const uses = new Map();
  for (const choice of future) for (const entry of choice.team) uses.set(id(entry), (uses.get(id(entry)) ?? 0) + 1);
  const shortlistIds = [...uses].sort((a, b) => b[1] - a[1]).slice(0, 9).map(([key]) => key);
  const divisor = Math.max(1, planPaths.length);
  const lootTotals = (rows, divisor = 1) => starts.map((from, i) => ({from,
    ...Object.fromEntries(displayGrades.map(grade => [grade, sum(rows, row => Number(row.loot[i][grade]) || 0) / divisor])),
  }));
  const nextByTheme = keys.flatMap(theme=>{
    const matching=best.future.filter((rows,i)=>planPaths[i]?.[0]===theme);
    if(!matching.length)return [];
    return [{theme,mean:sum(matching,rows=>rows[0]?.preview.mean??0)/matching.length}];
  });
  const selectedStagger = best.selectedStagger ?? null;
  const reserve = {count: best.staggerForecast ? Math.max(0, remaining - best.assigned.length) : count,
    conflicts, candidateIds, shortlistIds, nextByTheme, scenarioCount: planPaths.length,
    ...(selectedStagger ? {stagger: {firstWave: selectedStagger.firstWave, baselineFirstWave: stagger?.baselineFirstWave ?? selectedStagger.firstWave,
      heldOverThemes: selectedStagger.heldOverThemes, drawScenarios: selectedStagger.drawScenarios}} : {}),
    expectedRuns: best.runs, expectedFloors: sum(future, row => row.preview.mean) / divisor,
    expectedValue: sum(future, row => row.preview.value) / divisor,
    loot: lootTotals(future.map(row => row.preview), divisor)};
  const departureAlternatives=remaining===1 && compareDepartureTimes ? known.flatMap(request=>{
    const option=departureOptions.find(option=>option.assigned[0]?.request===request);
    if (!option) return [];
    const result=confirmed.get(option.assigned[0].choice);
    return [{...request, mean:result.mean, value:result.value}];
  }) : [];
  return {plans, reserve, remaining, from, trials, objective, excludedThemes, skippedBays,
    ...(stagger ? {stagger} : {}),
    ...(departureAlternatives.length>1 ? {departureAlternatives} : {}), ...(raidAware?{raidAware:true,raidCount:raidIds.size}:{}), loot: lootTotals([...plans, reserve]),
    expectedFloors: reserve.expectedFloors + sum(plans, plan => plan.mean),
    expectedValue: reserve.expectedValue + sum(plans, plan => plan.expectedValue)};
}

// Compare each exclusion against the same remaining departures and roster.
function expeditionThemeAudit(data, level100, report=()=>{}) {
  const task = expeditionThemeAuditTask(data, level100, report);
  let step = task.next();
  while (!step.done) step = task.next();
  return step.value;
}
// Cooperative task for the Safari inline fallback (yield = repaint/cancel point).
function* expeditionThemeAuditTask(data, level100, report=()=>{}) {
  const excludedThemes = excludedExpeditionThemes(data.excludedThemes);
  const keys = allowedExpeditionThemes(excludedThemes);
  const remaining = Math.max(0, Math.min(10, Math.trunc(data.remaining) || 0));
  const shared = expeditionPlanningContext(data, level100);
  const baselineExcluded = new Set(excludedThemes);
  const baselineRequests = dailyExpeditionRequests(data.bays, remaining);
  const baselineActive = baselineRequests.filter(row => !baselineExcluded.has(row.theme));
  const pathsByCount = new Map();
  function auditPaths(count) {
    if (!pathsByCount.has(count)) {
      pathsByCount.set(count, dailyCollisionPaths(Object.keys(themes), count, data.bays, baselineActive, baselineExcluded));
    }
    return pathsByCount.get(count);
  }
  const scenarios = [null, ...(remaining && keys.length > 1 ? keys : [])];
  const results = [];
  let baselinePlan;
  for (const [i, theme] of scenarios.entries()) {
    const excluded = theme ? [...excludedThemes, theme] : excludedThemes;
    const sameAsBaseline = theme && !baselinePlan.reserve?.count &&
      !baselineRequests.some(row => row.theme === theme || row.savedTheme === theme);
    const plan = sameAsBaseline ? baselinePlan : yield* dailyExpeditionPlanTask({...data, kind:"expedition-daily", remaining,
      excludedThemes:excluded, dailyObjective:"floors", includeMining:false, quickRefresh:true, auditPaths}, level100,
      (stage, done, total, detail, estimated) => report(i, scenarios.length, stage, done, total, detail, estimated), shared);
    if (!theme) baselinePlan = plan;
    const current = plan.plans.filter(row => row.stage === "now");
    const currentFloors = current.reduce((sum, row) => sum + row.mean, 0);
    const expectedRuns = plan.plans.length + (plan.reserve?.expectedRuns ?? 0);
    const total = plan.expectedFloors ?? 0;
    results.push({theme, plans:plan.plans, targetCount:remaining, teamCount:plan.plans.length,
      expectedRuns, total, average:expectedRuns ? total / expectedRuns : 0,
      currentCount:current.length, currentFloors, futureFloors:total - currentFloors});
    yield;
  }
  const [baseline] = results;
  const alternatives = results.slice(1).map(row => ({...row, delta:row.average - baseline.average,
    totalDelta:row.total - baseline.total, runDelta:row.expectedRuns - baseline.expectedRuns,
    currentDelta:row.currentFloors - baseline.currentFloors, futureDelta:row.futureFloors - baseline.futureFloors}))
    .sort((a, b) => b.totalDelta - a.totalDelta || b.runDelta - a.runDelta || b.currentDelta - a.currentDelta);
  // A higher mean from skipping a departure alone does not improve the day.
  const recommendation = alternatives.find(row => row.totalDelta > 1e-9 && row.runDelta >= -1e-9 &&
    row.currentCount >= baseline.currentCount && row.currentDelta >= -1e-9) ?? null;
  return {baseline, alternatives, recommendation, excludedThemes, trials, scope:"daily"};
}
