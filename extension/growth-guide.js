"use strict";

function eliteGrowthCompatible(a, b) {
  // Elite zones / Elite League / legendary Mega captures: speciesOf + one legendary.
  return eliteTeamCompatible(a, b);
}

function eliteJewelCost(mon, next, stock) {
  const tier = eliteGrowthData.tiers[mon.id];
  const keys = [...new Set(mon.profile.types)].map((type) => `${type}:${tier}`);
  const need = (next * (next + 1) - mon.rank * (mon.rank + 1)) / 2;
  if (tier == null) return {need, missing: null, keys: [], use: {}};
  const use = {};
  let missing = need;
  for (const key of keys.slice().sort((a, b) => (stock[a] ?? 0) - (stock[b] ?? 0))) {
    const take = Math.min(missing, stock[key] ?? 0);
    if (take) use[key] = take;
    missing -= take;
  }
  return {need, missing, keys, use};
}

// A model can expose a finer-grained battle task; synchronous callers drain it.
function* growthBattleTask(model, roster, count) {
  yield;
  return model.battleTask ? yield* model.battleTask(roster, count) : model.battle(roster, count);
}
function recommendGrowthTeam(...args) { return pkcDrainTask(recommendGrowthTeamTask(...args)); }
function* recommendGrowthTeamTask(pool, model, current = [], report = () => {}, deep = false) {
  const {score, size, compatible, compare, previewCount} = model;
  const ordered = pool.map((mon) => ({mon, score: score(mon)}))
    .sort((a, b) => b.score - a.score).map(({mon}) => mon);
  const seed = [];
  for (const mon of ordered) {
    if (seed.every((teammate) => compatible(teammate, mon))) seed.push(mon);
    if (seed.length === size) break;
  }
  const incumbent = current.length === size && current.every((mon, i) =>
    current.slice(0, i).every((mate) => mate.rosterIndex !== mon.rosterIndex && compatible(mate, mon))) ? current : null;
  if (seed.length < size && !incumbent) return {team: seed, baseline: null};
  const previews = new Map();
  function* preview(team) {
    const key = team.map(({rosterIndex}) => rosterIndex).sort((a,b) => a-b).join(",");
    if (team.length === size && !previews.has(key)) previews.set(key, {team, result: yield* growthBattleTask(model, team, previewCount)});
  }
  const examined = new Set();
  function* swaps(team) {
    if (team.length !== size || examined.has(team)) return;
    examined.add(team);
    report(0, examined.size - 1, deep ? 6 : 4);
    for (const [slot] of team.entries()) {
      const others = team.filter((_, index) => index !== slot);
      for (const mon of ordered.slice(0, deep ? 44 : 26)) {
        if (team.some((mate) => mate.rosterIndex === mon.rosterIndex) || others.some((mate) => !compatible(mate, mon))) continue;
        yield* preview(team.map((mate, index) => index === slot ? mon : mate));
      }
    }
  }
  const bestPreviews = () => [...previews.values()].sort((a, b) => compare(a.result, b.result));
  if (incumbent) yield* preview(incumbent);
  yield* preview(seed);
  if (incumbent) yield* swaps(incumbent);
  yield* swaps(seed);
  for (const {team} of bestPreviews().filter(({team}) => !examined.has(team)).slice(0, deep ? 4 : 2)) yield* swaps(team);
  const finalists = new Set(bestPreviews().slice(0, deep ? 24 : 10).map(({team}) => team));
  if (incumbent) finalists.add(incumbent);
  const results = [];
  for (const [index, team] of [...finalists].entries()) {
    if (index % 2 === 0) report(1, index, finalists.size);
    results.push({team, baseline: yield* growthBattleTask(model, team, trials)});
  }
  results.sort((a, b) => compare(a.baseline, b.baseline));
  const baseline = results.find(({team}) => team === incumbent);
  return baseline && compare(results[0].baseline, baseline.baseline) >= 0 ? baseline : results[0];
}

function growthGuide(...args) { return pkcDrainTask(growthGuideTask(...args)); }
function* growthGuideTask(pool, settings, model) {
  const {size, battle, compare, compatible, supported, score, previewCount, context} = model;
  const {jewels, normalStones, shinyStones, linkedRegion, owned, dexEnd, useCurrent, deep} = settings;
  const report = searchProgress(["출전팀 탐색", "기준 팀 최종 비교", "랭크업·메가진화 비교", "미보유 후보 비교"]);
  const current = settings.currentTeam ?? [];
  const {team, baseline} = useCurrent ? {team: current, baseline: yield* growthBattleTask(model, current, trials)}
    : yield* recommendGrowthTeamTask(pool, model, current, report, deep);
  if (!baseline) return {availableCount: team.length, size};
  const summarize = ({id, profile, level, rank, shiny}) => ({id, name: profile.name, level, rank, shiny});
  const replace = (roster, slot, mon) => roster.map((member, index) => index === slot ? mon : member);
  const legal = (roster, slot, mon) => roster.every((member, index) =>
    index === slot || compatible(member, mon));
  const sample = (roster) => growthBattleTask(model, roster, trials);
  const preview = (roster) => growthBattleTask(model, roster, previewCount);

  const replacementCompare = context.kind === "expedition" ? (a, b) => b.median - a.median : compare;
  const improves = (result) => replacementCompare(result, baseline) < 0;

  report(2, 0, team.length + 1);
  const ranks = [];
  const megas = [];
  for (const [slot, mon] of team.entries()) {
    report(2, slot, team.length + 1);
    const before = summarize(mon);
    if (mon.rank < 5) {
      const trained = {...mon, level: 100};
      const levelOnly = mon.level === 100 ? baseline : yield* sample(replace(team, slot, trained));
      for (let rank = mon.rank + 1; rank <= 5; rank++) {
        const after = {...trained, rank};
        ranks.push({before, after: summarize(after), cost: eliteJewelCost(mon, rank, jewels), levelOnly,
          result: yield* sample(replace(team, slot, after))});
      }
    }
  }

  function megaOptions(mon) {
    return eliteGrowthData.stones.flatMap((stone) => {
      if (stone.base !== mon.id || !gameData.dex[stone.id] || !supported(stone.id)) return [];
      const after = {...mon, id: stone.id, profile: gameData.dex[stone.id]};
      const have = (mon.shiny ? shinyStones : normalStones)[stone.key] ?? 0;
      const restriction = linkedRegion && ((mon.region === linkedRegion) !== (stone.region === linkedRegion)) ? "스토리 진행 중 출신 지방 제한"
        : owned.some((entry) => entry.id === after.id && (mon.shiny ? entry.shiny : entry.quantity - entry.shiny)) ? "같은 색의 메가 폼 보유 · 진화 가능 여부 확인"
        : null;
      return [{mon, after, have, restriction}];
    });
  }
  function* addMega(slot, {mon, after, have, restriction}) {
    if (restriction || !legal(team, slot, after)) return;
    const result = yield* sample(replace(team, slot, after));
    const evolutionImproves = improves(result);
    const nextRank = after.rank + 1;
    const upgraded = {...after, level: 100, rank: nextRank};
    const upgradedResult = nextRank <= 5 ? yield* sample(replace(team, slot, upgraded)) : null;
    const followup = upgradedResult && improves(upgradedResult) && replacementCompare(upgradedResult, result) < 0
      ? {after: summarize(upgraded), cost: eliteJewelCost(after, nextRank, jewels), result: upgradedResult} : null;
    if (!evolutionImproves && !followup) return;
    const baseResult = !legal(team, slot, mon) ? null
      : team[slot] === mon ? baseline : yield* sample(replace(team, slot, mon));
    megas.push({before: summarize(mon), after: summarize(after), have, baseResult, result, followup, evolutionImproves,
      replaced: team[slot] !== mon ? summarize(team[slot]) : null});
  }
  report(2, team.length, team.length + 1);
  for (const [slot, mon] of team.entries()) for (const option of megaOptions(mon)) yield* addMega(slot, option);

  // A base form can be outside the recommended team and still be useful after Mega Evolution.
  const bench = pool.filter((mon) => !team.includes(mon) &&
    !team.some((member) => member.rosterIndex === mon.rosterIndex)).flatMap(megaOptions)
    .filter(({after}) => team.some((_, slot) => legal(team, slot, after)))
    .map((option) => ({...option, priority: score(option.after)})).sort((a, b) => b.priority - a.priority);
  const distinct = new Map();
  for (const option of bench) {
    const key = `${option.after.id}:${option.after.shiny}`;
    if (!distinct.has(key)) distinct.set(key, option);
    if (distinct.size === (deep ? 14 : 6)) break;
  }
  const megaPreviews = [];
  for (const option of distinct.values()) {
    const choices = [];
    for (const [slot] of team.entries()) {
      if (legal(team, slot, option.after)) choices.push({slot, option, result: yield* preview(replace(team, slot, option.after))});
    }
    megaPreviews.push(...choices.sort((a, b) => compare(a.result, b.result)).slice(0, 1));
  }
  for (const {slot, option} of megaPreviews.sort((a, b) => compare(a.result, b.result)).slice(0, deep ? 7 : 3)) yield* addMega(slot, option);
  ranks.sort((a, b) => compare(a.result, b.result) || a.cost.need - b.cost.need);
  megas.sort((a, b) => compare(a.followup?.result ?? a.result, b.followup?.result ?? b.result));

  report(3, 0, 0);
  const ownedIds = new Set(owned.map(({id}) => id));
  const missingPool = Object.keys(gameData.dex).map(Number)
    .filter((id) => id <= dexEnd && !ownedIds.has(id) && supported(id))
    .map(expeditionBaselineMon)
    .filter((mon) => team.some((_, slot) => legal(team, slot, mon)))
    .map((mon) => ({mon, score: score(mon)}))
    .sort((a, b) => b.score - a.score).slice(0, deep ? 30 : 12);
  // Show replacements with a measured benefit. Test a developed version as
  // well as rank 0 so the list can explain which investments unlock a benefit.
  function* bestReplacement(mon, rank) {
    const replacement = {...mon, rank};
    const options = [];
    for (const [slot] of team.entries()) if (legal(team, slot, replacement)) {
      options.push({slot, mon: replacement, result: yield* preview(replace(team, slot, replacement))});
    }
    return options.sort((a, b) => compare(a.result, b.result))[0];
  }
  const replacements = [];
  for (const {mon} of missingPool) {
    const unranked = yield* bestReplacement(mon, 0);
    const trained = yield* bestReplacement(mon, 5);
    replacements.push({mon, unranked, trained,
      previewResult: compare(unranked.result, trained.result) < 0 ? unranked.result : trained.result});
  }
  const replacementTrials = replacements.sort((a, b) => compare(a.previewResult, b.previewResult)).slice(0, deep ? 20 : 8);
  const missing = [];
  for (const [index, {mon, unranked, trained}] of replacementTrials.entries()) {
    report(3, index, replacementTrials.length);
    const verify = ({slot, mon: replacement}) => sample(replace(team, slot, replacement));
    const initial = yield* verify(unranked);
    if (improves(initial)) {
      missing.push({before: summarize(team[unranked.slot]), after: summarize(unranked.mon), result: initial, cost: null});
      continue;
    }
    const final = yield* verify(trained);
    if (!improves(final)) continue;
    for (const rank of [1, 2, 3, 4, 5]) {
      const after = {...mon, rank};
      const result = rank === 5 ? final : yield* verify({slot: trained.slot, mon: after});
      if (!improves(result)) continue;
      missing.push({before: summarize(team[trained.slot]), after: summarize(after), result,
        cost: eliteJewelCost(mon, rank, jewels)});
      break;
    }
  }
  missing.sort((a, b) => a.after.rank - b.after.rank || compare(a.result, b.result));
  missing.splice(5);

  const suggestions = [
    ...ranks.map((row) => ({kind: "rank", row, result: row.result, ready: row.cost.missing === 0})),
    ...megas.flatMap((row) => [
      ...(row.evolutionImproves ? [{kind: "mega", row, result: row.result, ready: row.have > 0}] : []),
      ...(row.followup ? [{kind: "mega-rank", row, result: row.followup.result,
        ready: row.have > 0 && row.followup.cost.missing === 0}] : []),
    ]),
  ].filter(({result}) => compare(result, baseline) < 0)
    .sort((a, b) => compare(a.result, b.result));
  const ready = suggestions.find((item) => item.ready);
  const highlights = [...new Set([ready, suggestions[0]].filter(Boolean))];
  return {team: team.map(summarize), baseline, ranks, megas, missing, highlights, useCurrent, context};
}

function raidGrowthCompare(a, b) {
  return compareBattleSuccess(a, b) || b.damage - a.damage;
}

function expeditionGrowth(...args) { return pkcDrainTask(expeditionGrowthTask(...args)); }
function* expeditionGrowthTask(candidates, settings, {theme, from}) {
  const route = undergroundRoute(theme, settings.dexEnd, from, settings.autoSwitch);
  const units = new WeakMap();
  const unit = (mon) => {
    if (!units.has(mon)) units.set(mon, fighter(mon));
    return units.get(mon);
  };
  const median = (floors) => (floors[Math.floor((floors.length - 1) / 2)] + floors[Math.floor(floors.length / 2)]) / 2;
  function* sample(team, count) {
    const members = team.map(unit);
    const floors = [];
    for (let i = 0; i < count; i++) { yield; floors.push(route(i, members)); }
    floors.sort((a,b) => a-b);
    return {median: median(floors), mean: floors.reduce((sum, floor) => sum + floor, 0) / count,
      low: floors[Math.floor(count * .1)], reach: floors.filter((floor) => floor >= Math.max(200, from)).length / count};
  }
  return yield* growthGuideTask(candidates, settings, {
    size: 3, score: expeditionScorer(theme, "optimizer"), compatible: expeditionCompatible,
    compare: (a,b) => b.median - a.median || b.low - a.low || b.mean - a.mean,
    supported: (id) => Boolean(expeditionOptimizerData.learned[id]?.length),
    battleTask: sample, previewCount: 6, context: {kind: "expedition", theme, from},
  });
}

function adventureGrowth(...args) { return pkcDrainTask(adventureGrowthTask(...args)); }
function* adventureGrowthTask(candidates, settings, farmSettings) {
  const route = farmData.routes[farmSettings.chapter];
  const opponents = new Map();
  for (const step of route.steps) {
    if (step[0] !== 2) continue;
    for (const [id, level] of step[2]) {
      const [types, stats] = farmData.dex[id] ?? [];
      const profile = gameData.dex[id] ?? {types, stats};
      if (profile.stats) opponents.set(id, fighter({id, profile, level, rank: 0}));
    }
  }
  return yield* growthGuideTask(candidates, settings, {
    size: 6, battleTask: (team, count) => farmForecastTask(team, {...farmSettings, singleClear: true}, count),
    score: (mon) => {
      const unit = fighter(mon);
      return [...opponents.values()].reduce((total, foe) => total +
        Math.log1p(bestAttack(unit, foe).damage * unit.hp / Math.max(1, bestAttack(foe, unit).damage)), 0);
    },
    compatible: expeditionCompatible,
    compare: (a,b) => b.wins - a.wins || (a.clearSeconds ?? Infinity) - (b.clearSeconds ?? Infinity),
    supported: (id) => Boolean(expeditionOptimizerData.learned[id]?.length),
    previewCount: 8, context: {kind: "farm"},
  });
}
