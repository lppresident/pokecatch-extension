"use strict";

const visibleFailureDifference = .1;

function farmPreview(team, settings) {
  return farmForecast(team, {...settings, singleClear: true}, 8);
}

function farmChangeSlot(team, slot, mon) {
  const next = team.slice();
  next[slot] = mon;
  return next;
}

function farmBenchChoices(team, slots, pool, settings) {
  const used = new Set(team.map(({rosterIndex}) => rosterIndex));
  const bench = rankFarmCandidates(pool.filter((mon) => !used.has(mon.rosterIndex)), settings);
  return slots.flatMap((slot) => bench.filter((mon) => team.every((member, i) =>
    i === slot || expeditionCompatible(member, mon))).slice(0, 14).map((mon) => {
    const roster = farmChangeSlot(team, slot, mon);
    return {mon, slot, roster, preview: farmPreview(roster, settings)};
  })).sort((a, b) => compareBattleSuccess(a.preview, b.preview));
}

function farmLineupSummary({rosterIndex, guideUid, id, profile, level, rank, shiny}) {
  return {rosterIndex, guideUid, id, name: profile.name, level, rank, shiny};
}

function notableFarmImprovement(baseline, result) {
  if (result.clearSeconds === null) return false;
  if (baseline.clearSeconds === null || baseline.defeats - result.defeats >= visibleFailureDifference) return true;
  return result.defeats <= baseline.defeats &&
    baseline.clearSeconds - result.clearSeconds >= Math.max(1, baseline.clearSeconds * .03);
}

function safeFarmTrainingOptions(team, settings) {
  // Only the retained power Pokémon fight in these forecasts.
  let combinations = [[]];
  for (const mon of team) combinations = [...combinations, ...combinations.map((members) => [...members, mon])];
  const bestBySize = new Map();
  for (const roster of combinations) {
    if (!roster.length || roster.length > 3 || roster.length >= team.length) continue;
    const preview = farmPreview(roster, settings);
    const best = bestBySize.get(roster.length);
    if (!best || compareBattleSuccess(preview, best.preview) < 0) bestBySize.set(roster.length, {roster, preview});
  }
  return [...bestBySize.values()].sort((a, b) => a.roster.length - b.roster.length);
}

function analyzeFarmTeam(team, pool, settings, jewels) {
  const progress = searchProgress(["현재 팀 계산", "보유 포켓몬·육성 후보 탐색", `후보 ${trials}시간 검증`]);
  const baseline = farmForecast(team, settings, trials, progress);
  self.postMessage({farmBaseline: baseline});

  progress(1, 0, 0);
  const stable = baseline.clearSeconds !== null && baseline.defeats < .05;
  const slots = team.map((_, slot) => slot);
  if (team.length < 6) slots.push(team.length);
  const cap = farmLevelCap(settings);
  const upgrades = [];
  for (const [slot, mon] of team.entries()) {
    if (mon.level < cap) {
      upgrades.push({kind: "level", slot, mon: {...mon, level: cap, xp: 0}});
    }
    if (mon.rank < 5) {
      const cost = eliteJewelCost(mon, mon.rank + 1, jewels);
      if (cost.missing === 0) upgrades.push({kind: "rank", slot, mon: {...mon, rank: mon.rank + 1, xp: 0}, cost});
    }
  }
  const rankedUpgrades = upgrades.map((candidate) => {
    const roster = farmChangeSlot(team, candidate.slot, candidate.mon);
    return {...candidate, roster, preview: farmPreview(roster, settings)};
  }).sort((a, b) => compareBattleSuccess(a.preview, b.preview));
  const options = [
    ...farmBenchChoices(team, slots, pool, settings).slice(0, 3).map((candidate) => ({...candidate, kind: "swap"})),
    ...rankedUpgrades.slice(0, 3),
  ];
  if (stable) options.unshift(...safeFarmTrainingOptions(team, settings).map((candidate) => ({...candidate, kind: "slots"})));
  const verified = options.map(({kind, mon, slot, roster, cost}, i) => {
    progress(2, i, options.length);
    const result = farmForecast(roster, settings, trials);
    return {kind, mon: mon ? farmLineupSummary(mon) : null, before: team[slot] ? farmLineupSummary(team[slot]) : null,
      team: roster.map(farmLineupSummary), cost, result};
  });
  const spare = verified.find(({kind, result}) => kind === "slots" && result.clearSeconds !== null &&
    result.defeats < .05 && result.clearSeconds <= baseline.clearSeconds * 1.1);
  const improvements = verified.filter(({kind, result}) => kind !== "slots" && notableFarmImprovement(baseline, result))
    .sort((a, b) => compareFarmPerformance(a.result, b.result));
  const actions = spare ? [spare, ...improvements.slice(0, 1)] : improvements.slice(0, 2);
  return {baseline, actions};
}

function farmRankGroupCost(members, jewels) {
  const costs = members.map((mon) => eliteJewelCost(mon, mon.rank + 1, jewels));
  const need = costs.reduce((sum, cost) => sum + cost.need, 0);
  if (costs.some((cost) => cost.missing === null)) return {need, missing: null};

  const keys = new Set(costs.flatMap((cost) => cost.keys));
  const stock = new Map(Array.from(keys, (key) => [key,
    Array.from({length: Math.min(jewels[key] ?? 0, need)}, () => ({owner: null}))]));
  const requests = costs.flatMap((cost) => {
    const allowed = cost.keys.flatMap((key) => stock.get(key));
    return Array.from({length: cost.need}, () => allowed);
  });

  // Reassign shared jewels when another rank-up has fewer supported types.
  function assign(allowed, seen) {
    for (const jewel of allowed) {
      if (seen.has(jewel)) continue;
      seen.add(jewel);
      if (!jewel.owner || assign(jewel.owner, seen)) {
        jewel.owner = allowed;
        return true;
      }
    }
    return false;
  }
  const missing = requests.filter((allowed) => !assign(allowed, new Set())).length;
  const use = Object.fromEntries(Array.from(stock, ([key, units]) =>
    [key, units.filter((jewel) => jewel.owner).length]).filter(([, count]) => count));
  return {need, missing, use};
}

function farmGroupBenchChoices(team, slots, pool, settings, progress) {
  if (slots.length === 1) return farmBenchChoices(team, slots, pool, settings).slice(0, 5)
    .map(({roster}) => roster);
  const used = new Set(team.map((mon) => mon.rosterIndex));
  const ranked = rankFarmCandidates(pool.filter((mon) => !used.has(mon.rosterIndex)), settings);
  const start = team.slice();
  for (const slot of slots) start[slot] = null;
  let lineups = [{roster: start}];

  for (const [step, slot] of slots.entries()) {
    progress(2, step, slots.length);
    const next = lineups.flatMap(({roster}) => {
      const active = roster.filter(Boolean);
      return ranked.filter((mon) => active.every((mate) =>
        mate.rosterIndex !== mon.rosterIndex && expeditionCompatible(mate, mon))).slice(0, 10).map((mon) => {
        const filled = farmChangeSlot(roster, slot, mon);
        return {roster: filled, preview: farmPreview(filled.filter(Boolean), settings)};
      });
    });
    if (!next.length) break;
    lineups = next.sort((a, b) => compareBattleSuccess(a.preview, b.preview)).slice(0, 6);
  }

  return lineups.filter(({roster}) => slots.some((slot) => roster[slot])).map(({roster}) => roster);
}

function compareFarmRankSubstitutes(team, pool, settings, memberIds, jewels) {
  const chosen = new Set(memberIds);
  const slots = team.flatMap((mon, slot) => chosen.has(mon.rosterIndex) && mon.rank < 5 ? [slot] : []);
  if (!slots.length || slots.length !== chosen.size) throw new Error("Missing rank-up candidate");
  const members = slots.map((slot) => team[slot]);
  const progress = searchProgress(["기준 편성 계산", "랭크업 전후 비교", "대체 편성 탐색", `대체 편성 ${trials}시간 검증`]);
  const baseline = farmForecast(team, settings, trials, progress);

  const trainedTeam = team.map((mon) => chosen.has(mon.rosterIndex) ? {...mon, rank: mon.rank + 1, xp: 0} : mon);
  progress(1, 0, 3);
  const justRanked = farmForecast(trainedTeam.map((mon) => chosen.has(mon.rosterIndex) ? {...mon, level: 5} : mon), settings, trials);
  progress(1, 1, 3);
  const trained = farmForecast(trainedTeam, settings, trials);
  progress(1, 2, 3);
  const remaining = team.filter((mon) => !chosen.has(mon.rosterIndex));
  const unfilled = remaining.length ? farmForecast(remaining, settings, trials) : null;

  progress(2, 0, 0);
  const choices = farmGroupBenchChoices(team, slots, pool, settings, progress);
  const verified = choices.map((roster, index) => {
    progress(3, index, choices.length);
    const swaps = slots.flatMap((slot) => roster[slot]
      ? [{before: farmLineupSummary(team[slot]), after: farmLineupSummary(roster[slot])}] : []);
    return {swaps, result: farmForecast(roster.filter(Boolean), settings, trials)};
  }).sort((a, b) => compareFarmPerformance(a.result, b.result));
  const seen = new Set();
  const substitutes = verified.filter(({swaps}) => {
    const key = swaps.map(({after}) => after.rosterIndex).sort((a, b) => a - b).join(",");
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, 3);

  return {members: members.map(farmLineupSummary), cost: farmRankGroupCost(members, jewels),
    baseline, justRanked, trained, unfilled, remaining: remaining.map(farmLineupSummary), substitutes};
}
