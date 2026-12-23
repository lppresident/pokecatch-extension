"use strict";

// The game checks shown themes when a bay opens; saved next values can
// collide with another bay's displayed OR saved theme. Keep ambiguous future
// bays as flexible reservations, not fixed teams.
function expeditionThemeConflicts(bays = []) {
  const conflicts = new Map();
  for (const bay of bays) {
    const saved = bay.busy ? bay.nextTheme : bay.theme;
    if (!Object.hasOwn(themes,saved)) continue;
    const others = bays.filter(other=>other.bay!==bay.bay);
    const shown = others.filter(other=>other.theme===saved && (bay.busy || other.busy || other.bay<bay.bay));
    const next = bay.busy ? others.filter(other=>other.busy && other.nextTheme===saved) : [];
    if(shown.length || next.length) conflicts.set(bay.bay,{bay:bay.bay,stage:bay.busy?"next":"now",savedTheme:saved,
      withBays:[...new Set([...shown,...next].map(other=>other.bay))]});
  }
  return conflicts;
}


function expeditionFighter(mon, assumeLevel100) {
  const level = assumeLevel100 ? 100 : mon.level;
  const stats = battleStats(mon, assumeLevel100);
  const learnset = expeditionOptimizerData.learned[mon.id] ?? [];
  const learned = learnset.filter(([required]) => required <= level);
  const allowed = learned.filter(([, move]) => !mon.bannedMoves?.includes(move));
  return {
    level, types: mon.profile.types, stats,
    hp: Math.floor(stats.hp * Math.min(2.5, 1 + 1.5 * level / 100) * 1.1),
    moves: (allowed.length ? allowed : learned).map(([, key]) => [...expeditionOptimizerData.moves[key], key]),
  };
}

function expeditionDamage(attacker, defender) {
  let best = 0;
  for (const [type, stat, power, accuracy] of attacker.moves) {
    const defense = defender.stats[stat === "atk" ? "def" : "spd"];
    const base = (2 * attacker.level / 5 + 2) * power * attacker.stats[stat] / Math.max(1, defense) / 50 + 2;
    const stab = attacker.types.includes(type) ? 1.5 : 1;
    best = Math.max(best, base * accuracy * stab * Math.min(4, matchup(type, defender.types)));
  }
  return best * 1.06 ** (attacker.level - defender.level);
}

function expeditionBaselineMon(id) {
  return {id, profile: gameData.dex[id], level: 100, rank: 0, shiny: false};
}

function expeditionOptimizerScore(mon, guards, assumeLevel100) {
  const fighter = expeditionFighter(mon, assumeLevel100);
  return guards.reduce((sum, guard) =>
    sum + expeditionDamage(fighter, guard) * fighter.hp / Math.max(1, expeditionDamage(guard, fighter)), 0) / guards.length;
}

function expeditionReferenceFloor(theme, mon) {
  const {overall, nonLegendary} = expeditionBenchmarks[theme];
  return overall[mon.id] ?? nonLegendary[mon.id];
}

function expeditionScorer(theme, ranking, assumeLevel100) {
  const guards = expeditionOptimizerData.guards[theme].map((id) => expeditionFighter(expeditionBaselineMon(id), false));
  const byGuards = (mon) => expeditionOptimizerScore(mon, guards, assumeLevel100);
  if (ranking !== "reference") return byGuards;

  const targets = themes[theme].types.map((type) => [type]);
  const {overall, nonLegendary} = expeditionBenchmarks[theme];
  const baseline = (id) => scoreCandidate(expeditionBaselineMon(id), targets, false);
  const observed = Object.entries({...overall, ...nonLegendary});
  const calibration = observed.reduce((sum, [id, floor]) => sum + floor / baseline(id), 0) / observed.length;
  const weakestLegend = Math.min(...Object.values(overall));
  const weakestRegular = Math.min(...Object.values(nonLegendary));
  return (mon) => {
    const neutral = baseline(mon.id);
    const ceiling = mon.profile.legendary ? weakestLegend : weakestRegular;
    const reference = expeditionReferenceFloor(theme, mon) ?? Math.min(ceiling - 0.01, neutral * calibration);
    return reference * scoreCandidate(mon, targets, assumeLevel100) / neutral;
  };
}

function expeditionCompatible(a, b) {
  const duplicate = a.profile.group === b.profile.group && (a.id !== b.id || a.shiny === b.shiny);
  // a.FriendLend: one borrowed mon per team (underground, elite, league, capture).
  return !duplicate && !(a.profile.mega && b.profile.mega) && !(a.lent && b.lent) && !expeditionOptimizerData.teamApart.some(([id, others]) =>
    (a.id === id && others.includes(b.id)) || (b.id === id && others.includes(a.id)));
}

function expeditionPlans(candidates, requests, assumeLevel100 = false, ranking = "optimizer") {
  const available = candidates.filter((mon) => mon.expedition);
  const assigned = new Set();
  return requests.map((request) => {
    const score = expeditionScorer(request.theme, ranking, assumeLevel100);
    const ranked = available.filter((mon) => !assigned.has(mon) &&
      (request.bay === undefined || !mon.reservedBays?.some((bay) => bay !== request.bay)))
      .map((mon) => ({mon, score: score(mon)})).sort((a, b) => b.score - a.score);
    const team = [];
    for (const {mon} of ranked) {
      if (team.some((member) => !expeditionCompatible(member, mon))) continue;
      team.push(mon);
      assigned.add(mon);
      if (team.length === 3) break;
    }
    return {...request, team};
  });
}
