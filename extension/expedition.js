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
  if (ranking !== "reference" || !expeditionBenchmarks[theme]) return byGuards;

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

// Live game team duplicate rules (PokeCatch app.js v0.6.311, build 3d4b31f6fd).
//  - FORMS.single (Ce): the 12 species below merge every form and shiny/normal into one key.
//  - beingOf (Nn): Mega -> "mega"; single base -> base; else (shiny ? "shiny:" : "mon:") + id.
//    Shiny + normal of an ordinary species may share a team (Dialga normal + shiny OK).
//  - speciesOf (uo): Mega -> "mega"; single base -> base; else "sp:" + id. Shiny is ignored.
//  - TEAM_APART (So): Reshiram (643) x White Kyurem (64602), Zekrom (644) x Black Kyurem (64601).
//  - Tower (ue): singleOf(id) || id - one per species, shiny ignored.
const teamSingleBases = Object.freeze([386, 479, 487, 492, 493, 641, 642, 645, 646, 648, 649, 720]);

function teamProfile(mon) {
  return mon?.profile ?? (mon?.id != null ? gameData?.dex?.[mon.id] : null);
}
function teamSingleBase(mon) {
  const profile = teamProfile(mon);
  return profile && teamSingleBases.includes(profile.group) ? profile.group : null;
}
function teamBeingKey(mon) { // app.js Nn (beingOf)
  const profile = teamProfile(mon);
  if (!mon || !profile) return null;
  if (profile.mega) return "mega";
  const single = teamSingleBase(mon);
  return single != null ? "single:" + single : (mon.shiny ? "shiny:" : "mon:") + mon.id;
}
function teamSpeciesKey(mon) { // app.js uo (speciesOf)
  const profile = teamProfile(mon);
  if (!mon || !profile) return null;
  if (profile.mega) return "mega";
  const single = teamSingleBase(mon);
  return single != null ? "single:" + single : "sp:" + mon.id;
}
function teamApart(a, b) { // app.js So (CONFIG.TEAM_APART)
  return (expeditionOptimizerData.teamApart ?? []).some(([id, others]) =>
    (a?.id === id && others.includes(b?.id)) || (b?.id === id && others.includes(a?.id)));
}
function teamBeingCompatible(a, b, {lent = true} = {}) {
  const ka = teamBeingKey(a), kb = teamBeingKey(b);
  if (!ka || !kb || ka === kb) return false;
  return !teamApart(a, b) && !(lent && a.lent && b.lent);
}
function teamSpeciesCompatible(a, b, {lent = true} = {}) {
  const ka = teamSpeciesKey(a), kb = teamSpeciesKey(b);
  if (!ka || !kb || ka === kb) return false;
  return !teamApart(a, b) && !(lent && a.lent && b.lent);
}
function teamLegendCompatible(a, b) { // ELITE.LEGENDS = RAID.LEGENDS = 1 (legendary covers mythical)
  const pa = teamProfile(a), pb = teamProfile(b);
  return !(pa?.legendary && pb?.legendary);
}

// Underground expedition, adventure/farm, normal legendary zones, timed Mega raids,
// world boss, PokeBlocks and Candy Factory: beingOf. Not for Elite zones/League.
function expeditionCompatible(a, b) {
  const duplicate = teamBeingKey(a) === teamBeingKey(b) || !teamBeingKey(a) || !teamBeingKey(b);
  // a.FriendLend: one borrowed mon per team (underground, elite, league, capture).
  return !duplicate && !(a.profile && b.profile && a.profile.mega && b.profile.mega) && !(a.lent && b.lent) && !teamApart(a, b);
}

// v0.4.79: when combat scores tie (within floating-point noise), prefer the
// friend-lent copy, then the higher underground loot bonus. Otherwise keep the
// original order. Teams follow the same priority: any lent member, then the
// team's max loot bonus. The duplicate / one-lent team rules are unchanged.
function expeditionLootBonus(mon) {
  return Math.max(0, Number(mon?.lootBonus ?? mon?.friendLoot ?? 0) || 0);
}
function expeditionTieBreak(a, b) {
  return Number(Boolean(b?.lent)) - Number(Boolean(a?.lent)) ||
    expeditionLootBonus(b) - expeditionLootBonus(a);
}
function expeditionScoreCompare(aScore, bScore, a, b) {
  return Math.abs(aScore - bScore) > 1e-9 ? bScore - aScore : expeditionTieBreak(a, b);
}
function expeditionScoreBetter(value, mon, bestValue, bestMon) {
  if (bestMon == null) return true;
  if (Math.abs(value - bestValue) > 1e-9) return value > bestValue;
  return expeditionTieBreak(mon, bestMon) < 0;
}
function expeditionTeamMember(entry) {
  return entry?.mon ?? entry;
}
function expeditionTeamLent(team) {
  return (team ?? []).reduce((count, entry) => count + Number(Boolean(expeditionTeamMember(entry)?.lent)), 0);
}
function expeditionTeamLootBonus(team) {
  return Math.max(0, ...(team ?? []).map(entry => expeditionLootBonus(expeditionTeamMember(entry))));
}
function expeditionTeamTieBreak(aTeam, bTeam) {
  return expeditionTeamLent(bTeam) - expeditionTeamLent(aTeam) ||
    expeditionTeamLootBonus(bTeam) - expeditionTeamLootBonus(aTeam);
}
function expeditionTeamCompare(aScore, bScore, aTeam, bTeam) {
  return Math.abs(aScore - bScore) > 1e-9 ? bScore - aScore : expeditionTeamTieBreak(aTeam, bTeam);
}
function expeditionTeamBetter(value, team, bestValue, bestTeam) {
  if (Math.abs(value - bestValue) > 1e-9) return value > bestValue;
  return expeditionTeamTieBreak(team, bestTeam) < 0;
}
// Multi-team allocations: more teams carrying a lent copy, then higher total bonus.
function expeditionAllocationTieBreak(aPlans, bPlans) {
  const lent = plans => (plans ?? []).filter(plan => expeditionTeamLent(plan.team) > 0).length;
  const bonus = plans => (plans ?? []).reduce((sum, plan) => sum + expeditionTeamLootBonus(plan.team), 0);
  return lent(bPlans) - lent(aPlans) || bonus(bPlans) - bonus(aPlans);
}

// Elite zones, Elite League and legendary Mega raid captures: speciesOf + one legendary.
function eliteTeamCompatible(a, b) {
  return teamSpeciesCompatible(a, b) && teamLegendCompatible(a, b);
}

// Regional raid / daily raid team (raid:<region>, own 2 + lent 4, RAID.LEGENDS = 1).
function teamRaidCompatible(a, b) {
  return teamBeingCompatible(a, b, {lent: false}) && teamLegendCompatible(a, b);
}

// Tower army key (app.js Tower ue: singleOf(id) || id).
function teamTowerKey(mon) {
  const single = teamSingleBase(mon);
  return single != null ? single : mon?.id;
}

function expeditionPlans(candidates, requests, assumeLevel100 = false, ranking = "optimizer") {
  const available = candidates.filter((mon) => mon.expedition);
  const assigned = new Set();
  return requests.map((request) => {
    const score = expeditionScorer(request.theme, ranking, assumeLevel100);
    const ranked = available.filter((mon) => !assigned.has(mon) &&
      (request.bay === undefined || !mon.reservedBays?.some((bay) => bay !== request.bay)))
      .map((mon) => ({mon, score: score(mon)}))
      .sort((a, b) => expeditionScoreCompare(a.score, b.score, a.mon, b.mon));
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
