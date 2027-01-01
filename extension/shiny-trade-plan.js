"use strict";

const shinyTradeGrades = ["흔함", "조금 드묾", "드묾"];
const shinyTradeDemand = ["수요 매우 낮음", "수요 낮음", "수요 있음", "수요 높음"];
const tradeBase = id => dexSpeciesData.formBase[id] ?? id;
const tradeGrade = id => shinyTradeData.rarity[id] ?? shinyTradeData.rarity[tradeBase(id)];
const tradeFamily = id => dexSpeciesData.family[tradeBase(id)] ?? tradeBase(id);
const tradeRegionStops = [[151, "kanto"], [251, "johto"], [386, "hoenn"], [493, "sinnoh"], [649, "unova"], [721, "kalos"]];
const tradeRegionOf = id => tradeRegionStops.find(([max]) => tradeBase(id) <= max)?.[1];
const tradeFocusCount = (gain, focus) => focus
  ? gain.reduce((count, id) => count + Number(tradeRegionOf(id) === focus), 0) : 0;
const tradeFocusGain = (gain, focus) => focus ? gain.filter(id => tradeRegionOf(id) === focus) : [];

// Focused-region gains come first; cross-region gains earned on the same path
// are kept as a tie-breaker on total registrations.
function shinyTradeGainLabel(gain, focus, regionName = "", focused = null) {
  if (!focus) return {text: "신규 " + gain.length + "종", focused: gain.length, other: 0};
  const inFocus = focused ? focused.length : tradeFocusGain(gain, focus).length;
  const other = gain.length - inFocus;
  const name = regionName || focus;
  return {text: other ? name + " " + inFocus + "종 + 타 지방 " + other + "종 · 총 " + gain.length + "종"
      : name + " " + inFocus + "종", focused: inFocus, other};
}

function shinyTradeGainNames(gain, focus, name, focused = null) {
  if (!focus) return gain.map(name);
  const inFocus = new Set(focused ?? tradeFocusGain(gain, focus));
  return gain.map(id => name(id) + (inFocus.has(id) ? "" : " (타 지방)"));
}

function shinyTradeQuota(snapshot) {
  const rules = shinyTradeData;
  const caps = [rules.commonBase + rules.bonusBadges.filter(badge => snapshot.badges.includes(badge)).length,
    rules.uncommon, rules.rare];
  const pending = [0, 0, 0];
  for (const id of snapshot.pending) {
    const grade = tradeGrade(id);
    if (grade >= 0 && grade < pending.length) pending[grade]++;
  }
  const used = caps.map((_, grade) => Math.max(0, Number(snapshot.used[grade]) || 0));
  return {caps, used, pending, left: caps.map((cap, grade) => Math.max(0, cap - used[grade] - pending[grade]))};
}

// v0.6.331 WORLD_TRADE: species demand weight = WORLD_SHINY base62 char + latest-region
// multiplier (1 + (SHINY_LAST-1) * 0.5^(days since region since / SHINY_LAST_HALF)).
const tradeShinyAlphabet = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
function shinyTradeLatestMultiplier(now = Date.now()) {
  const last = Number(shinyTradeData.shinyLast ?? 1) || 1;
  const since = Date.parse(shinyTradeData.latestRegionSince ?? "");
  const days = Number.isFinite(since) ? Math.max(0, Math.floor((now - since) / 864e5)) : 0;
  const half = Number(shinyTradeData.shinyLastHalf) || Infinity;
  return 1 + (last - 1) * Math.pow(.5, days / half);
}
function worldTradeWeight(id, now = Date.now()) {
  const base = tradeBase(id);
  const index = tradeShinyAlphabet.indexOf(String(shinyTradeData.worldShiny ?? "")[base - 1] ?? "-");
  const weight = index < 0 ? 1 : Math.exp(index / 61 * 3.6 - 1.8);
  return weight * (tradeRegionOf(base) === shinyTradeData.latestRegion ? shinyTradeLatestMultiplier(now) : 1);
}
// Game ot(give, take) = i(give)/i(take) * (De(give)/F(give)) / (De(take, ivs null)/F(take))
// = i(give)/i(take) * (0.9 + 0.2 * iv).
function worldTradeRatio(give, take) {
  const iv = Number.isFinite(give.iv) ? give.iv : .5;
  return worldTradeWeight(give.id) / worldTradeWeight(take) * (.9 + .2 * iv);
}
function worldTradeDelay(give, take, {shiny = true} = {}) {
  const {min, max, base, exponent} = shinyTradeData.delay;
  const ratio = worldTradeRatio(give, take);
  if (shiny) {
    if (!worldTradeDemandLevel(ratio)) return null;
    return Math.max(min, base * (shinyTradeData.shinyWait / 1.2 / ratio) ** exponent);
  }
  // Normal trades use the species power ratio (not modelled) — keep the demand ratio shape.
  const delay = Math.max(min, base * (1 / ratio) ** exponent);
  return delay <= max ? delay : null;
}

function worldTradeDemandLevel(ratio) {
  if (ratio == null || !Number.isFinite(ratio)) return 0;
  const thresholds = shinyTradeData.shinyDemand ?? [.45, .8, 2.5];
  return thresholds.filter(value => ratio >= value).length;
}

function compareTradeCoverage(a, b, focus = "") {
  return (focus ? tradeFocusCount(b.gain, focus) - tradeFocusCount(a.gain, focus) : 0) ||
    b.gain.length - a.gain.length || a.tradeCount - b.tradeCount ||
    a.prep - b.prep || a.wait - b.wait;
}

function combineShinyTradePaths(paths, stock, left, includeMissingItems, focus = "") {
  const budgetKey = plan => plan.spend.join(",");
  const groups = new Map();
  for (const path of paths) {
    if (!groups.has(path.start)) groups.set(path.start, new Map());
    const group = groups.get(path.start);
    const key = budgetKey(path);
    if (!group.has(key)) group.set(key, []);
    const choices = group.get(key);
    if (choices.length < 8) choices.push(path);
  }

  let plans = [{paths: [], gain: [], visited: new Set(), spend: [0, 0, 0], items: {},
    tradeCount: 0, prep: 0, wait: 0}];
  for (const routes of groups.values()) {
    const next = new Map();
    function retain(plan) {
      const key = budgetKey(plan);
      if (!next.has(key)) next.set(key, []);
      const bucket = next.get(key);
      const index = bucket.findIndex(other => compareTradeCoverage(plan, other, focus) < 0);
      if (index < 0) {
        if (bucket.length < 6) bucket.push(plan);
      } else {
        bucket.splice(index, 0, plan);
        if (bucket.length > 6) bucket.pop();
      }
    }
    const choices = [...routes.values()].flat();
    for (const plan of plans) {
      retain(plan);
      for (const path of choices) {
        const spend = plan.spend.map((count, grade) => count + path.spend[grade]);
        if (spend.some((count, grade) => count > left[grade]) || path.visited.some(id => plan.visited.has(id))) continue;
        const gain = path.gain.filter(id => !plan.gain.includes(id));
        if (!gain.length) continue;
        const items = {...plan.items};
        for (const [id, needed] of Object.entries(path.items)) items[id] = (items[id] ?? 0) + needed;
        if (!includeMissingItems && Object.entries(items).some(([id, count]) => count > (Number(stock[id]) || 0))) continue;
        retain({paths: [...plan.paths, path], gain: [...plan.gain, ...gain], visited: new Set([...plan.visited, ...path.visited]),
          spend, items, tradeCount: plan.tradeCount + path.tradeCount,
          prep: plan.prep + path.prep, wait: plan.wait + path.wait});
      }
    }
    plans = [...next.values()].flat();
  }
  return plans.filter(plan => plan.gain.length).sort((a, b) => compareTradeCoverage(a, b, focus)).map(({visited, ...plan}) => ({
    ...plan, ...(focus ? {focusGain: tradeFocusGain(plan.gain, focus)} : {}),
    missingItems: Object.fromEntries(Object.entries(plan.items)
      .map(([id, count]) => [id, count - (Number(stock[id]) || 0)]).filter(([, count]) => count > 0)),
  }));
}

function shinyTradeAlternatives(sorted, maximize, limit) {
  const best = [];
  const offered = new Set();
  const firstTargets = new Set();
  const firstSources = new Set();
  for (const requireDistinct of [true, false]) {
    for (const option of sorted) {
      if (best.length >= (requireDistinct ? Math.min(limit, 5) : limit)) break;
      const paths = option.paths ?? [option];
      const trades = paths.flatMap(path => path.steps.filter(step => step.type === "trade"));
      const first = trades[0];
      const from = tradeFamily(first?.from ?? paths[0].start);
      const to = first?.to ?? paths[0].id;
      const key = maximize
        ? (trades.length ? trades.map(step => step.from + ":" + step.to) : paths.map(path => path.start + ":" + path.id)).sort().join("|")
        : to + ":" + from;
      if (offered.has(key) || requireDistinct && firstTargets.has(to) && firstSources.has(from)) continue;
      offered.add(key);
      firstTargets.add(to);
      firstSources.add(from);
      best.push(option);
    }
  }
  return sorted.filter(option => best.includes(option));
}

// An active offer is not a completed registration. Exclude just the
// requested species and its automatic trade evolution from new trade gains;
// optional evolutions and unrelated forms are still eligible.
function shinyTradeReservedTargets(snapshot) {
  const reserved = new Set();
  for (const id of snapshot.pendingTargets ?? []) {
    if (!gameData.dex[id]) continue;
    reserved.add(tradeBase(Number(id)));
    const automatic = shinyTradeData.evolutions[id]?.find(rule => rule.item === "link-cable");
    if (automatic) reserved.add(tradeBase(automatic.to));
  }
  return reserved;
}

// Cooperative task: `yield` marks a point where the Safari inline fallback
// (see simulation-worker.js `__pkcTask`) may repaint or cancel. Sync callers
// and native workers drain the same task through planShinyTrades below.
function* planShinyTradesTask(snapshot, {startId, query = "", objective, region = "", includeRanked = false}, report = () => {}) {
  const {left} = shinyTradeQuota(snapshot);
  const maxTrades = left.reduce((sum, count) => sum + count, 0);
  const maximize = objective === "max";
  const focus = maximize ? region : "";
  const {evolutions, quests, questFlags, oneOnly, noShiny, wildRegions} = shinyTradeData;
  const normal = new Set(snapshot.normalDex);
  const registered = new Set(snapshot.shinyDex.filter(id => !gameData.dex[id]?.mega).map(tradeBase));
  const held = new Set(snapshot.held);
  const reserved = shinyTradeReservedTargets(snapshot);
  const gifts = new Set(snapshot.gifts);
  const regionOf = tradeRegionOf;
  const inFocus = id => !focus || regionOf(id) === focus;
  const onSide = id => {
    if (!snapshot.link) return true;
    const {region, side} = snapshot.link;
    return [regionOf(id), ...Object.entries(wildRegions[tradeBase(id)] ?? {})
      .filter(([, chapter]) => chapter <= snapshot.unlocked).map(([key]) => key)]
      .some(key => key && (key === region) === (side === "to"));
  };
  const blocked = id => {
    const base = tradeBase(id);
    const pokemon = gameData.dex[id];
    return !pokemon || pokemon.legendary || pokemon.mega || !(tradeGrade(id) >= 0 && tradeGrade(id) <= 2) ||
      noShiny.includes(base) || oneOnly.includes(id) ||
      quests.includes(id) && !normal.has(id) && !gifts.has(questFlags[id] ?? questFlags[tradeFamily(id)]) || !onSide(id);
  };
  for (const id of held) {
    if (!gameData.dex[id]?.mega) registered.add(tradeBase(id));
  }

  const term = maximize ? "" : query.trim().normalize("NFKC").toLowerCase().replace(/\s/g, "");
  const normalize = name => name.normalize("NFKC").toLowerCase().replace(/\s/g, "");
  const targets = new Set();
  let queuedTargetCount = 0;
  if (term) {
    const exact = [];
    const similar = [];
    for (const [idText, mon] of Object.entries(gameData.dex)) {
      const id = tradeBase(Number(idText));
      if (id > snapshot.dexEnd || registered.has(id)) continue;
      const names = [mon.name, ...(mon.aliases ?? [])].map(normalize);
      if (names.includes(term)) exact.push(id);
      else if (names.some(name => name.includes(term))) similar.push(id);
    }
    const matched = new Set(exact.length ? exact : similar);
    queuedTargetCount = [...matched].filter(id => reserved.has(id)).length;
    for (const id of matched) if (!reserved.has(id)) targets.add(id);
    if (!targets.size) return {best: [], efficient: [], targetCount: 0, queuedTargetCount};
  }
  const hitsTarget = gain => !term || gain.some(id => targets.has(id));
  const targetLikelihood = path => Number(targets.has(path.id) || path.gain.some(id => targets.has(id)));
  const empty = {spend: [0, 0, 0], items: {}, gain: [], visited: [], steps: [], wait: 0, prep: 0, tradeCount: 0};

  // Keep every new registration side by side: the focused region wins the
  // ranking, while cross-region registrations on the same path are bonuses.
  function withRegistration(path, id) {
    const base = tradeBase(id);
    if (registered.has(base) || reserved.has(base) || path.gain.includes(base)) return path;
    return {...path, gain: [...path.gain, base]};
  }

  function evolve(path, rule, automatic = false) {
    if ((!automatic && path.rank) || tradeBase(rule.to) > snapshot.dexEnd ||
        held.has(rule.to) || path.visited.includes(rule.to) || !gameData.dex[rule.to]) return null;
    // Evolution level and item stock are not planning constraints. Preserve
    // the actual evolution edge, but give every possible evolution equal cost.
    const next = {...path, id: rule.to, visited: [...path.visited, rule.to],
      steps: [...path.steps, {type:"evolve", from:path.id, to:rule.to,
        time:rule.time, weather:rule.weather, party:rule.party, flip:rule.flip, automatic}]};
    return withRegistration(next, rule.to);
  }

  function prepare(path) {
    const result = [path];
    for (let index = 0; index < result.length; index++) {
      const parent = result[index];
      for (const rule of evolutions[parent.id] ?? []) {
        const next = evolve(parent, rule);
        if (next) result.push(next);
      }
    }
    return result;
  }

  const candidates = [[], [], []];
  for (let id = 1; id <= snapshot.dexEnd; id++) {
    const grade = tradeGrade(id);
    if (!normal.has(id) || blocked(id) || held.has(id) || reserved.has(tradeBase(id))) continue;
    const direct = withRegistration({...empty, id, level: 100, rank: 0, visited: [id]}, id);
    const forms = prepare(direct);
    const potential = Math.max(...forms.map(path => path.gain.length));
    const focusPotential = Math.max(...forms.map(path => tradeFocusCount(path.gain, focus)));
    const matching = forms.some(path => targetLikelihood(path));
    const climbs = forms.some(path => tradeGrade(path.id) > grade);
    if (potential || climbs || matching || focus) candidates[grade].push({id, potential, focusPotential, matching, climbs});
  }

  const bySpecies = new Map();
  for (const mon of snapshot.pool) {
    if (!maximize && startId && mon.id !== startId || blocked(mon.id)) continue;
    // v0.4.85: ranked copies (rank > 0) stay out of the offer candidates by default;
    // the panel's "랭크 있는 포켓몬도 보내기" option turns them back on.
    if (!includeRanked && (Number(mon.rank) || 0) > 0) continue;
    const prior = bySpecies.get(mon.id);
    const score = entry => entry.iv * 5 - Number(entry.inCare) * 10 - (entry.rank ? 200 : 0);
    if (!prior || score(mon) > score(prior)) {
      bySpecies.set(mon.id, mon);
    }
  }
  const start = [...bySpecies.values()].map(mon => ({...empty, ...mon, start: mon.id, startLevel: mon.level,
    seedInCare: mon.inCare, seedRank: mon.rank, visited: [mon.id], prep: mon.inCare ? .5 : 0}));
  const outcomes = new Map();
  const comparePlan = (a, b) => (term ? a.tradeCount - b.tradeCount : 0) || compareTradeCoverage(a, b, focus);
  function remember(path) {
    if (!path.tradeCount || !path.gain.length || !hitsTarget(path.gain)) return;
    const first = path.steps.find(step => step.type === "trade");
    const key = [path.tradeCount, path.gain.length, first?.to ?? path.start, path.id,
      maximize ? (focus ? tradeFocusCount(path.gain, focus) + "/" : "") + path.start + "/" + path.spend.join(",") : ""].join(":");
    const previous = outcomes.get(key);
    if (!previous || comparePlan(path, previous) < 0) outcomes.set(key, path);
  }

  let beam = start;
  for (let depth = 0; depth <= maxTrades && beam.length; depth++) {
    report(depth, maxTrades + 1);
    yield;
    const next = [];
    for (const path of beam) {
      yield;
      for (const ready of prepare(path)) {
        remember(ready);
        const grade = tradeGrade(ready.id);
        if (!(left[grade] > ready.spend[grade]) || blocked(ready.id)) continue;
        const choices = [];
        for (const candidate of candidates[grade]) {
          if (ready.visited.includes(candidate.id)) continue;
          const ratio = worldTradeRatio(ready, candidate.id);
          const wait = worldTradeDelay(ready, candidate.id);
          if (wait === null) continue;
          const unneeded = ready.gain.includes(candidate.id) || registered.has(candidate.id) || reserved.has(tradeBase(candidate.id));
          const stillNeeded = !unneeded && inFocus(candidate.id);
          const stillOther = focus && !unneeded && !inFocus(candidate.id);
          const priority = (focus
            ? candidate.focusPotential * 2 + candidate.potential * .3 + Number(stillNeeded) * 1.2 + Number(stillOther) * .35
            : candidate.potential + Number(stillNeeded) * .5) + Number(candidate.climbs) * .4 +
            Number(candidate.matching && !hitsTarget(ready.gain)) * 3 - wait / 170;
          choices.push({candidate, wait, ratio, demand: worldTradeDemandLevel(ratio), priority});
        }
        choices.sort((a, b) => b.priority - a.priority);
        for (const {candidate, wait, ratio, demand, priority} of choices.slice(0, depth ? 12 : 7)) {
          const spend = ready.spend.map((used, index) => used + Number(index === grade));
          const received = withRegistration({...ready, id: candidate.id, rank: 0, iv: .5, spend, tradeCount: depth + 1,
            wait: ready.wait + wait, visited: [...ready.visited, candidate.id],
            firstTarget: ready.firstTarget ?? candidate.id,
            steps: [...ready.steps, {type: "trade", from: ready.id, to: candidate.id, grade, wait, ratio, demand}]}, candidate.id);
          const automatic = evolutions[candidate.id]?.find(rule => rule.item === "link-cable");
          const after = automatic ? evolve(received, automatic, true) ?? received : received;
          next.push({path: after, score: (focus ? tradeFocusCount(after.gain, focus) * 12 : 0) + after.gain.length * 3 +
            priority - after.prep * .35 - after.wait / 150 + Number(term && hitsTarget(after.gain)) * 6});
        }
      }
    }
    next.sort((a, b) => b.score - a.score || comparePlan(a.path, b.path));
    const kept = new Map();
    const diversity = new Map();
    let beamSize = 0;
    for (const {path} of next) {
      if (beamSize >= 100) break;
      const key = [path.id, path.spend.join(""), path.gain.slice().sort((a, b) => a - b).join(","),
        maximize ? path.start : ""].join("|");
      const stream = path.firstTarget;
      const streams = diversity.get(stream) ?? 0;
      if (kept.has(key) || streams >= 5) continue;
      kept.set(key, path);
      diversity.set(stream, streams + 1);
      beamSize++;
    }
    beam = [...kept.values()];
  }
  yield;

  const paths = [...outcomes.values()].sort(comparePlan);
  const sorted = maximize ? combineShinyTradePaths(paths, {}, left, true, focus) : paths;
  const best = shinyTradeAlternatives(sorted, maximize, 8);
  const efficient = [];
  let previousGain = 0;
  for (let n = 0; n <= maxTrades; n++) {
    const option = sorted.find(path => path.tradeCount === n);
    if (!option) continue;
    const count = focus ? tradeFocusCount(option.gain, focus) : option.gain.length;
    if (count > previousGain) {
      efficient.push(focus ? {tradeCount: n, count, otherCount: option.gain.length - count} : {tradeCount: n, count});
      previousGain = count;
    }
  }
  return {best, efficient, targetCount: targets.size, queuedTargetCount, region:focus};
}

function planShinyTrades(snapshot, options, report = () => {}) {
  const task = planShinyTradesTask(snapshot, options, report);
  let step = task.next();
  while (!step.done) step = task.next();
  return step.value;
}

function levelTradeMapScope(game) {
  const chapter = game?.tradeGuide?.chapter ?? game?.screen?.chapter;
  return Number.isInteger(chapter) ? shinyTradeData.wildChapters?.[chapter] ?? [] : null;
}

function isLocalTradeSpecies(game, id) {
  return levelTradeMapScope(game)?.includes(tradeBase(id)) ?? false;
}

function levelTradeDonors(game, {localOnly = true} = {}) {
  const local = localOnly ? levelTradeMapScope(game) : null;
  const scope = local && new Set(local);
  return (game?.tradeGuide?.send ?? []).filter(mon => mon.level === 100 && !mon.shiny &&
    (!scope || scope.has(tradeBase(mon.id))) && !gameData.dex[mon.id]?.legendary &&
    !gameData.dex[mon.id]?.mythical && !gameData.dex[mon.id]?.mega && !gameData.dex[mon.id]?.unique &&
    !shinyTradeData.quests.includes(mon.id) && !shinyTradeData.oneOnly.includes(mon.id) &&
    tradeGrade(mon.id) >= 0 && tradeGrade(mon.id) <= 2);
}

function levelTradeEvolutionSources(game, target = 0) {
  const focus = tradeBase(Number(target));
  const owned = new Map();
  for (const row of game?.tradeGuide?.rows ?? []) {
    const mon = gameData.dex[row.id];
    if (!mon || mon.mega || mon.legendary || mon.mythical || mon.unique) continue;
    const id = tradeBase(row.id);
    const group = owned.get(id) ?? {maxed: 0, replaceable: 0};
    const normalCount = row.normalCount ?? row.count - (row.shinyCount ?? 0);
    const maxed = row.normalLevel100Count ?? (row.shinyCount ? 0 : row.level100Count ?? Number(row.maxLevel === 100));
    group.maxed += maxed;
    group.replaceable += row.normalReplaceableCount ?? Math.max(0, normalCount - maxed);
    owned.set(id, group);
  }

  const dexEnd = game?.dexEnd ?? game?.shinyTrade?.dexEnd ?? Infinity;
  const sources = new Map();
  for (const [key, rules] of Object.entries(shinyTradeData.evolutions)) {
    const id = tradeBase(Number(key));
    const mon = gameData.dex[id];
    if (!mon || mon.mega || mon.legendary || mon.mythical || mon.unique || id > dexEnd) continue;
    for (const rule of rules) {
      const evolved = tradeBase(rule.to);
      if (id === evolved || evolved > dexEnd || focus && focus !== id && focus !== evolved) continue;
      const current = owned.get(evolved);
      if (current?.maxed) continue;
      const count = (owned.get(id)?.replaceable ?? 0) + (current?.replaceable ?? 0);
      if (count > 0) sources.set(id + ":" + evolved, {id, target: evolved, count});
    }
  }
  return [...sources.values()];
}

function levelTradeRoutes(game, {region = "", target = 0, localOnly = true} = {}) {
  const guide = game?.tradeGuide;
  if (!guide?.send?.length) return [];

  const {evolutions, quests, oneOnly, wildRegions} = shinyTradeData;
  const progression = game.shinyTrade ?? {};
  const dexEnd = game.dexEnd ?? progression.dexEnd ?? 0;
  const regions = [[151, "kanto"], [251, "johto"], [386, "hoenn"], [493, "sinnoh"], [649, "unova"], [721, "kalos"]];
  const regionOf = id => regions.find(([end]) => tradeBase(id) <= end)?.[1];
  const onSide = id => {
    if (!progression.link) return true;
    const {region: split, side} = progression.link;
    const available = [regionOf(id), ...Object.entries(wildRegions[tradeBase(id)] ?? {})
      .filter(([, chapter]) => chapter <= progression.unlocked).map(([key]) => key)];
    return available.some(key => key && (key === split) === (side === "to"));
  };
  const valid = id => {
    const mon = gameData.dex[id];
    const grade = tradeGrade(id);
    return mon && tradeBase(id) <= dexEnd && !mon.legendary && !mon.mythical && !mon.unique && !mon.mega &&
      !oneOnly.includes(id) && grade >= 0 && grade <= 2;
  };
  const tradable = id => valid(id) && !quests.includes(id) && onSide(id);
  const rows = new Map((guide.rows ?? []).map(row => [row.id, row]));
  const normalCount = id => {
    const row = rows.get(id);
    return row ? row.normalCount ?? row.count - (row.shinyCount ?? 0) : 0;
  };
  const ownsNormal = id => normalCount(id) > 0;
  const keepDup = new Set(guide.keepDup ?? []);
  const retainable = id => !ownsNormal(id) || tradeFamily(id) === id && keepDup.has(id) && normalCount(id) === 1;
  const owned100 = new Set([...rows.values()].filter(row => (row.normalMaxLevel ?? (row.shinyCount ? 0 : row.maxLevel)) >= 100).map(row => tradeBase(row.id)));
  const needs100 = id => !owned100.has(tradeBase(id));
  const requested = Number(target);
  const hitsTarget = id => (!requested || tradeBase(id) === tradeBase(requested)) &&
    (!region || regionOf(id) === region);

  const compare = (a, b) => a.transient.length - b.transient.length || a.tradeCount - b.tradeCount ||
    a.steps.length - b.steps.length || a.wait - b.wait || b.iv - a.iv;
  const outcomes = new Map();

  function remember(path) {
    const grade = tradeGrade(path.id);
    if (!path.steps.length || !requested && grade < 1 || !needs100(path.id) || !hitsTarget(path.id)) return;
    const key = [path.id, Boolean(path.tradeCount)].join(":");
    const previous = outcomes.get(key);
    if (!previous || compare(path, previous) < 0) outcomes.set(key, {...path, grade});
  }

  function stepTo(path, step) {
    const {to, type, wait} = step;
    const consumesFirstLv100 = path.steps.length > 0 && needs100(path.id) && !path.steps.at(-1).disappears;
    return {...path, id: to, visited: [...path.visited, to], wait: path.wait + (wait ?? 0),
      transient: consumesFirstLv100 ? [...path.transient, path.id] : path.transient,
      steps: [...path.steps, {...step, consumesFirstLv100}],
      tradeCount: path.tradeCount + Number(type === "trade"),
      estimatedIv: type === "trade" || path.estimatedIv, iv: type === "trade" ? .5 : path.iv};
  }

  function evolveTo(path, rule, automatic = false) {
    return stepTo(path, {...rule, type: "evolve", from: path.id, grade: tradeGrade(rule.to),
      wait: 0, item: automatic ? undefined : rule.item, automatic});
  }

  const candidates = [[], [], []];
  for (let id = 1; id <= dexEnd; id++) {
    if (!tradable(id) || tradeBase(id) !== id) continue;
    const automatic = evolutions[id]?.find(rule => rule.item === "link-cable" && tradeBase(rule.to) <= dexEnd);
    // A duplicate normal can become XP instead of joining the roster.
    // An owned trade evolution makes the automatic-evolution outcome uncertain.
    if (automatic ? !valid(automatic.to) || ownsNormal(automatic.to) : !retainable(id)) continue;
    candidates[tradeGrade(id)].push({id, automatic});
  }

  const seeds = new Map();
  for (const mon of levelTradeDonors(game, {localOnly})) {
    if (tradeGrade(mon.id) !== 0 || !tradable(mon.id)) continue;
    const seed = {...mon, start: mon.id, startLevel: 100, iv: Number.isFinite(mon.iv) ? mon.iv : .5,
      estimatedIv: !Number.isFinite(mon.iv), visited: [mon.id], steps: [], transient: [], tradeCount: 0, wait: 0};
    const previous = seeds.get(seed.id);
    if (!previous || Number(previous.estimatedIv) > Number(seed.estimatedIv) ||
      previous.estimatedIv === seed.estimatedIv && seed.iv > previous.iv) seeds.set(seed.id, seed);
  }

  let frontier = [...seeds.values()];
  // An uncommon trade can reach a rare evolution, then a rare trade can
  // match that evolution to the final target.
  for (let depth = 0; depth <= 2 && frontier.length; depth++) {
    const next = new Map();
    function visit(path) {
      remember(path);
      for (const rule of evolutions[path.id] ?? []) {
        if (!valid(rule.to) || ownsNormal(rule.to) || path.visited.includes(rule.to)) continue;
        visit(evolveTo(path, rule));
      }

      if (depth === 2 || path.steps.at(-1)?.type !== "evolve" || !tradable(path.id)) return;
      const grade = tradeGrade(path.id);
      const choices = grade === 0 ? candidates[0].filter(candidate => candidate.id === requested) : candidates[grade];
      for (const {id, automatic} of choices) {
        if (path.visited.some(visited => tradeBase(visited) === id) ||
          automatic && path.visited.includes(automatic.to)) continue;
        const ratio = worldTradeRatio(path, id);
        const wait = worldTradeDelay(path, id, {shiny: false});
        const demand = worldTradeDemandLevel(ratio);
        if (demand < 2) continue;
        const received = stepTo(path, {type: "trade", from: path.id, to: id, grade, wait,
          demand, ratio, iv: path.iv, estimatedIv: path.estimatedIv, disappears: Boolean(automatic)});
        const result = automatic ? evolveTo(received, automatic, true) : received;
        remember(result);
        if (depth > 0 || grade === 2 || !(evolutions[result.id]?.length) && !automatic) continue;
        const key = [result.id, Boolean(automatic)].join(":");
        const previous = next.get(key);
        if (!previous || compare(result, previous) < 0) next.set(key, result);
      }
    }

    for (const path of frontier) visit(path);
    frontier = [...next.values()];
  }

  const sorted = [...outcomes.values()].sort(compare);
  if (requested) return sorted;
  const choices = [];
  for (const grade of [1, 2]) {
    for (const hasTrade of [false, true]) {
      choices.push(...sorted.filter(path => path.grade === grade && Boolean(path.tradeCount) === hasTrade).slice(0, 5));
    }
  }
  return choices;
}

// Verified market details only. Never infer an edge from an aggregate count,
// estimated demand, or the old virtual planner. The native game still validates
// each actual trade; a route is a snapshot, not a reservation.
function* planLiveShinyTradesTask(snapshot, {objective = "max", startId = 0, query = "", region = "", includeRanked = false} = {}, report = () => {}) {
  const market = snapshot.market ?? {};
  const now = Date.now();
  const coverage = {loaded: market.loaded ?? 0, available: market.available ?? null,
    offers: 0, suggestions: (market.suggestions ?? []).filter(id=>gameData.dex[id]), asOf: market.asOf ?? now, quotaKnown: Array.isArray(market.quota) && market.quota.length === 3};
  const result = (best = [], targetCount = 0, reason = "") => ({best, efficient: [], targetCount, queuedTargetCount: 0,
    region: objective === "max" ? region : "", live: true, coverage, reason});
  if (!coverage.quotaKnown) return result([], 0, "quota");
  const left = market.quota.map(row => Math.max(0, Math.min(8, Math.floor(Number(row.left) || 0))));
  const maxTrades = left.reduce((a,b) => a+b, 0);
  if (!maxTrades) return result([], 0, "quota-empty");
  const registered = new Set([...(snapshot.shinyDex ?? []), ...(snapshot.held ?? [])].map(tradeBase));
  const held = new Set(snapshot.held ?? []);
  const reserved = shinyTradeReservedTargets(snapshot);
  const normal = new Set(snapshot.normalDex ?? []);
  const focus = objective === "max" ? region : "";
  const validSpecies = id => {
    const mon = gameData.dex[id], grade = tradeGrade(id);
    return Boolean(mon && !mon.legendary && !mon.mega && !shinyTradeData.noShiny.includes(tradeBase(id)) &&
      !shinyTradeData.oneOnly.includes(id) && grade >= 0 && grade <= 2 && tradeBase(id) <= snapshot.dexEnd);
  };
  const normalize = text => String(text ?? "").normalize("NFKC").toLowerCase().replace(/\\s/g, "");
  const term = objective === "target" ? normalize(query) : "";
  const exact = [], similar = [];
  if (term) for (const [key, mon] of Object.entries(gameData.dex)) {
    const id = Number(key), base = tradeBase(id);
    if (!validSpecies(id) || registered.has(base) || reserved.has(base)) continue;
    const names = [mon.name, ...(mon.aliases ?? [])].map(normalize);
    if (names.includes(term)) exact.push(base);
    else if (names.some(name => name.includes(term))) similar.push(base);
  }
  const targets = new Set(exact.length ? exact : similar);
  if (objective === "target" && !targets.size) return result([], 0, "target");
  const hits = gain => objective !== "target" || gain.some(id => targets.has(id));
  const compare = (a,b) => objective === "target"
    ? a.registeredHops - b.registeredHops || a.tradeCount - b.tradeCount || b.gain.length - a.gain.length
    : (focus ? tradeFocusCount(b.gain,focus)-tradeFocusCount(a.gain,focus) : 0) ||
      b.gain.length - a.gain.length || a.registeredHops-b.registeredHops || a.tradeCount-b.tradeCount;
  const seenOffers = new Set(), byWant = new Map(), open = [[],[],[]];
  for (const offer of market.offers ?? []) {
    if (!offer?.id || seenOffers.has(offer.id) || !(offer.expires > now) || !(offer.validUntil > now) ||
        !validSpecies(offer.give) || !normal.has(offer.give) || held.has(offer.give) ||
        reserved.has(tradeBase(offer.give))) continue;
    if (offer.want !== 0 && (!validSpecies(offer.want) || tradeGrade(offer.want) !== tradeGrade(offer.give))) continue;
    if (offer.want === 0 && !Array.isArray(offer.have)) continue;
    seenOffers.add(offer.id);
    if (offer.want === 0) open[tradeGrade(offer.give)].push(offer);
    else {
      if (!byWant.has(offer.want)) byWant.set(offer.want, []);
      byWant.get(offer.want).push(offer);
    }
  }
  coverage.offers = seenOffers.size;
  if (!seenOffers.size) return result([], targets.size, "offers");
  // At most the available quota worth of distinct seeds of each species can be
  // useful. Keep individual UIDs so separate paths cannot spend the same copy.
  const seeds = new Map();
  for (const mon of snapshot.pool ?? []) {
    const grade = tradeGrade(mon.id);
    if (mon.marketEligible !== true || !mon.uid || !validSpecies(mon.id) || mon.level < 5 ||
        startId && mon.id !== startId || !includeRanked && mon.rank ||
        !left[grade] || (!byWant.has(mon.id) && !open[grade].length)) continue;
    const list = seeds.get(mon.id) ?? [];
    if (list.length < left[grade] && !list.some(other => other.uid === mon.uid)) list.push(mon);
    seeds.set(mon.id, list);
  }
  const paths = [];
  let depth = 0;
  let beam = [...seeds.values()].flat().map(mon => ({
    uid:mon.uid,start:mon.id,startLevel:mon.level,seedRank:mon.rank,id:mon.id,rank:mon.rank,
    steps:[],gain:[],visited:[mon.id],spend:[0,0,0],tradeCount:0,registeredHops:0,
    offerIds:[],validUntil:Infinity,
  }));
  const limit = 800;
  let truncated = false;
  const remember = path => { if (path.gain.length && hits(path.gain) && (!focus || tradeFocusCount(path.gain,focus))) paths.push(path); };
  while (beam.length && depth < maxTrades) {
    report(depth, maxTrades + 1); yield;
    const next = [];
    for (const path of beam) {
      if (path.tradeCount && !includeRanked && path.rank) continue;
      const grade = tradeGrade(path.id);
      if (!(left[grade] > path.spend[grade])) continue;
      const offers = [...(byWant.get(path.id) ?? []), ...open[grade].filter(row => !row.have.includes(path.id) && !row.have.includes(tradeBase(path.id)))];
      // Bound branching before materializing candidates. Prioritize target/new
      // species and distinguish different usable offer IDs for multiple copies.
      offers.sort((a,b)=>Number(targets.has(tradeBase(b.give)))-Number(targets.has(tradeBase(a.give))) ||
        Number(registered.has(tradeBase(a.give)))-Number(registered.has(tradeBase(b.give))) ||
        b.validUntil-a.validUntil);
      if (offers.length > 80) truncated = true;
      for (const offer of offers.slice(0,80)) {
        if (path.offerIds.includes(offer.id) || path.visited.includes(offer.give)) continue;
        const gain = [...path.gain];
        const base = tradeBase(offer.give);
        if (!registered.has(base) && !gain.includes(base)) gain.push(base);
        const spend = path.spend.map((n,i)=>n+Number(i===grade));
        const steps = [...path.steps,{type:"trade",from:path.id,to:offer.give,grade,offerId:offer.id,expires:offer.expires,validUntil:offer.validUntil}];
        // Trade evolutions change the outgoing species; retain only a verified
        // automatic link-cable edge (no assumed level/item/manual evolutions).
        const automatic = shinyTradeData.evolutions[offer.give]?.find(rule => rule.item === "link-cable");
        let id = offer.give, visited = [...path.visited,id];
        if (automatic) {
          if (held.has(automatic.to) || visited.includes(automatic.to) || reserved.has(tradeBase(automatic.to))) continue;
          steps.push({type:"evolve",from:id,to:automatic.to,automatic:true});
          id = automatic.to; visited.push(id);
          const evolved = tradeBase(id);
          if (!registered.has(evolved) && !gain.includes(evolved)) gain.push(evolved);
        }
        const candidate = {...path,id,rank:offer.rank,steps,gain,visited,spend,tradeCount:path.tradeCount+1,
          registeredHops:path.registeredHops+Number(registered.has(base)),offerIds:[...path.offerIds,offer.id],
          validUntil:Math.min(path.validUntil,offer.validUntil)};
        next.push(candidate); remember(candidate);
      }
    }
    next.sort((a,b)=>compare(a,b) || b.validUntil-a.validUntil);
    if (paths.length > 2400) { paths.sort(compare); paths.length = 1200; truncated = true; }
    if (next.length > limit) truncated = true;
    beam = next.slice(0,limit); depth++;
  }
  report(maxTrades,maxTrades+1); yield;
  paths.sort(compare);
  if (paths.length > 1200) truncated = true;
  let best = paths.slice(0,12);
  if (objective === "max") {
    // Beam of disjoint bundles; no repeated donor, offer or intermediate
    // species. Scores use the union of new registrations, not path sums.
    let plans = [{paths:[],gain:[],spend:[0,0,0],tradeCount:0,registeredHops:0,offerIds:[],uids:[],visited:[],validUntil:Infinity}];
    for (const path of paths.slice(0,1200)) {
      const next = [...plans];
      for (const plan of plans) {
        if (plan.uids.includes(path.uid) || path.offerIds.some(id=>plan.offerIds.includes(id)) ||
            path.visited.some(id=>plan.visited.includes(id))) continue;
        const spend = plan.spend.map((n,i)=>n+path.spend[i]);
        if (spend.some((n,i)=>n>left[i])) continue;
        const gain = [...new Set([...plan.gain,...path.gain])];
        if (gain.length === plan.gain.length) continue;
        next.push({paths:[...plan.paths,path],gain,spend,tradeCount:plan.tradeCount+path.tradeCount,
          registeredHops:plan.registeredHops+path.registeredHops,offerIds:[...plan.offerIds,...path.offerIds],
          uids:[...plan.uids,path.uid],visited:[...plan.visited,...path.visited],validUntil:Math.min(plan.validUntil,path.validUntil)});
      }
      next.sort(compare);
      if (next.length > 64) truncated = true;
      plans = next.slice(0,64);
      yield;
    }
    best = plans.filter(plan=>plan.gain.length).slice(0,8);
  }
  coverage.truncated = truncated;
  return result(best, targets.size, best.length ? "" : "path");
}
