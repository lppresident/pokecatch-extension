"use strict";

function eventMembers(team) {
  return team.map(({mon}) => ({id: mon.rosterIndex, level: mon.level}));
}

function eventEntry(mon, level100) {
  const projected = level100 && isPriorityCandidate(mon) ? {...mon,level:100} : mon;
  return {mon: projected, unit: fighter(projected)};
}

function eventTeamCompatible(first, second) {
  return first !== second && expeditionCompatible(first.mon, second.mon);
}

function eventLineups(ranked, current, size, deep) {
  const lineups = new Map();
  const width = deep ? 24 : 12;
  function add(team) {
    if (team.length) lineups.set(team.map(({mon}) => mon.rosterIndex).join(","), team);
  }
  function fill(lead) {
    const team = [...lead];
    for (const member of ranked) {
      if (team.length === size) break;
      if (team.every((other) => eventTeamCompatible(other, member))) team.push(member);
    }
    return team;
  }

  const base = fill([]);
  add(base);
  add(current);
  add(fill(current));
  for (const entry of ranked.slice(0, width)) add(fill([entry]));
  for (const team of [base, current.filter(Boolean)]) {
    for (let slot = 0; slot < team.length; slot++) {
      const rest = team.filter((_, index) => index !== slot);
      for (const member of ranked.slice(0, width)) {
        if (!rest.every((other) => eventTeamCompatible(member, other))) continue;
        const variant = [...rest];
        variant.splice(slot, 0, member);
        add(fill(variant));
      }
    }
  }
  return [...lineups.values()];
}

function filteredEventTeam(entries, current, restrictCandidates) {
  if (!restrictCandidates) return current;
  const allowed = new Set(entries.map(({mon}) => mon.rosterIndex));
  return current.every(({mon}) => allowed.has(mon.rosterIndex)) ? current : [];
}

function searchEventLineups(kind, entries, current, size, deep, score, run, compare, restrictCandidates) {
  return pkcDrainTask(searchEventLineupsTask(kind, entries, current, size, deep, score,
    function* (team, count) { return run(team, count); }, compare, restrictCandidates));
}
function* searchEventLineupsTask(kind, entries, current, size, deep, score, run, compare, restrictCandidates) {
  const report = searchProgress(["후보 편성 탐색", `유력 편성 ${trials}회 비교`], 0, 1, kind, [.30,.70]);
  const searchTeam = filteredEventTeam(entries, current, restrictCandidates);
  const ranked = [...new Set([...entries, ...searchTeam])].map((entry) => ({entry, score: score(entry)}))
    .sort((a, b) => b.score - a.score).map(({entry}) => entry);
  const lineups = eventLineups(ranked, searchTeam, size, deep);
  const scored = [];
  for (const [i, team] of lineups.entries()) {
    if (i % 5 === 0) report(0, i, lineups.length);
    scored.push({team, ...(yield* run(team, deep ? 14 : 8))});
  }
  scored.sort(compare);
  const finalists = scored.slice(0, deep ? 15 : 8).map(({team}) => team);
  if (current.length && !finalists.includes(current)) finalists.push(current);
  const results = [];
  for (const [i, team] of finalists.entries()) {
    report(1, i * trials, finalists.length * trials);
    results.push({team, ...(yield* run(team, trials, done => report(1, i * trials + done, finalists.length * trials)))});
  }
  results.sort(compare);
  const baseline = results.find(({team}) => team === current);
  const leader = results.find(({team}) => team !== current || searchTeam === current);
  const best = baseline && searchTeam === current && compare(baseline, leader) <= 0 ? baseline : leader;
  const result = (row) => row && {...row, team: eventMembers(row.team)};
  return {best: result(best), current: result(baseline), keepCurrent: Boolean(baseline && best === baseline),
    compared: lineups.length, trials, finalists: finalists.length};
}

function eventMove(key) {
  const move = eliteRulesData.moves[key];
  return move?.power ? [move.type, move.stat, move.power, move.accuracy, key] : null;
}

function eventDamage(attacker, defender, move, minimumMatchup = 0) {
  const [type, category, power] = move;
  const defense = defender.stats[category === "atk" ? "def" : "spd"];
  const base = Math.floor(Math.floor(Math.floor(2 * attacker.level / 5 + 2) * power *
    attacker.stats[category] / Math.max(1, defense)) / 50) + 2;
  return base * (attacker.types.includes(type) ? 1.5 : 1) * Math.max(minimumMatchup, matchup(type, defender.types));
}

function blocBossBenchmarks(...args) { return pkcDrainTask(blocBossBenchmarksTask(...args)); }
function* blocBossBenchmarksTask(entries, current, screen, deep) {
  const boss = gameData.dex[screen.target];
  const phases = (screen.taste === "all" ? blocWeekendPhases : blocPhases)
    .map(([level, rank, blocks, candy, hpScale = 1]) => {
      const factor = 560 / Object.values(boss.stats).reduce((sum, stat) => sum + stat, 0);
      const stats = Object.fromEntries(Object.entries(boss.stats).map(([key, value]) => {
        const base = Math.floor(2 * value * factor * level / 100) + (key === "hp" ? level + 10 : 5);
        return [key, Math.floor(base * 1.15 ** rank * (key === screen.taste ? 1.2 : 1))];
      }));
      return {types: boss.types, level, stats, hp: Math.round(stats.hp * 200 * hpScale), blocks, candy};
    });
  const moves = blocBossMoves[screen.target].map(eventMove).filter(Boolean);
  const spread = new Set(["earthquake", "heat-wave", "hyper-voice", "water-spout"]);
  const encounters = new Map();
  function pairing(entry) {
    if (encounters.has(entry)) return encounters.get(entry);
    const {unit} = entry;
    const selected = unit.moves.map((move) => ({move, score: move[2] * move[3] *
      (unit.types.includes(move[0]) ? 1.5 : 1) * matchup(move[0], boss.types) *
      unit.stats[move[1]]})).sort((a, b) => b.score - a.score)[0]?.move ?? ["normal", "atk", 50, 1];
    const result = phases.map((phase) => ({
      outgoing: eventDamage(unit, phase, selected, .25),
      incoming: moves.map((move) => eventDamage(phase, unit, move) * (spread.has(move[4]) ? .5 : 1)),
    }));
    encounters.set(entry, result);
    return result;
  }
  function* run(team, count, onProgress) {
    let cleared = 0, blocks = 0, candy = 0, progress = 0, damage = 0;
    const pairings = team.map(pairing);
    for (let trial = 0; trial < count; trial++) {
      if (onProgress && trial % 10 === 0) onProgress(trial);
      yield;
      const random = dice((trial + 1) * 130363 + screen.target);
      const hp = team.map(({unit}) => unit.hp);
      const hitAt = team.map((_, i) => .3 + i * 1.1 / team.length);
      const specialAt = team.map((_, i) => 12 * (.35 + .65 * i / team.length));
      const interval = 5 / (screen.taste === "spe" ? 1.2 : 1);
      let phase = 0, bossHp = phases[0].hp, nextBoss = interval;
      let moveIndex = Math.floor(random() * moves.length);
      while (true) {
        const alive = hp.flatMap((value, i) => value > 0 ? [i] : []);
        if (!alive.length || bossHp <= 0) break;
        let at = nextBoss, actor = -1, special = false;
        for (const i of alive) {
          if (specialAt[i] < at) { at = specialAt[i]; actor = i; special = true; }
          if (hitAt[i] < at) { at = hitAt[i]; actor = i; special = false; }
        }
        if (at >= 150) break;
        if (actor < 0) {
          const index = moveIndex++ % moves.length;
          const targets = spread.has(moves[index][4]) ? alive : [alive[Math.floor(random() * alive.length)]];
          for (const target of targets) {
            hp[target] -= Math.round(pairings[target][phase].incoming[index] * (.85 + .15 * random()));
          }
          nextBoss += interval;
        } else {
          const critical = random() < 1 / 16 ? 1.5 : 1;
          let dealt = Math.round(pairings[actor][phase].outgoing * (.85 + .15 * random()) * critical * (special ? 3 : 1));
          damage += dealt;
          while (dealt >= bossHp && phase < phases.length - 1) {
            dealt -= bossHp;
            phase++;
            bossHp = phases[phase].hp;
            blocks += phases[phase].blocks;
            candy += phases[phase].candy;
          }
          bossHp -= dealt;
          if (special) {
            specialAt[actor] += 12;
            hitAt[actor] = Math.max(hitAt[actor], at + 1);
          } else hitAt[actor] += 1.1 * (.92 + .16 * random());
        }
      }
      cleared += phase;
      progress += phase + Math.min(1, 1 - bossHp / phases[phase].hp);
    }
    return {step: cleared / count, blocks: blocks / count, candy: candy / count,
      progress: progress / count, damage: damage / count};
  }
  const score = (entry) => {
    const stats = pairing(entry)[3];
    return stats.outgoing * Math.min(150, 5 * entry.unit.hp /
      Math.max(1, stats.incoming.reduce((sum, hit) => sum + hit, 0) / moves.length) * 3);
  };
  return yield* searchEventLineupsTask("포록 보스", entries, current, screen.size, deep, score, run,
    (a, b) => b.step - a.step || b.progress - a.progress || b.damage - a.damage, screen.restrictCandidates);
}

function candyFloorSeed(day, floor) {
  let seed = 2166136261;
  for (const char of `candy|${day}|${floor}`) seed = Math.imul(seed ^ char.charCodeAt(0), 16777619);
  let value = (seed >>> 0) % 2147483647 || 1;
  return () => (value = value * 16807 % 2147483647) / 2147483647;
}

// Live game CANDY_RUN (app.js v0.6.313, build 9e78ef7b17):
//   SB_N 5, SB_AT 10, SB_EVERY 10, SB_SLOW 30, SB_SLOW_EVERY 20, SB_DAY Infinity.
// A cleared floor f pays SB_N Rare Candies when f >= 10 and
//   f <= 30: (f - 10) % 10 === 0  -> 10, 20, 30
//   f >  30: (f - 30) % 20 === 0  -> 50, 70, 90, ...
const CANDY_RARE = {count: 5, from: 10, every: 10, slowFrom: 30, slowEvery: 20};

function candyRareFloor(floor) {
  return floor >= CANDY_RARE.from && (floor <= CANDY_RARE.slowFrom
    ? (floor - CANDY_RARE.from) % CANDY_RARE.every === 0
    : (floor - CANDY_RARE.slowFrom) % CANDY_RARE.slowEvery === 0);
}

function candyRareRewards(from, cleared) {
  const start = Math.max(1, Math.ceil(from));
  const end = Math.floor(cleared);
  if (!(end >= start)) return 0;
  let count = 0;
  // 10, 20, 30: every 10 floors up to and including 30.
  const fastFirst = Math.max(CANDY_RARE.from,
    CANDY_RARE.from + Math.ceil((start - CANDY_RARE.from) / CANDY_RARE.every) * CANDY_RARE.every);
  const fastLast = Math.min(end, CANDY_RARE.slowFrom);
  if (fastFirst <= fastLast) count += Math.floor((fastLast - fastFirst) / CANDY_RARE.every) + 1;
  // 50, 70, 90, ...: 30 + 20k (k >= 1) after floor 30.
  const slowKMin = Math.max(1, Math.ceil((start - CANDY_RARE.slowFrom) / CANDY_RARE.slowEvery));
  const slowKMax = Math.floor((end - CANDY_RARE.slowFrom) / CANDY_RARE.slowEvery);
  if (slowKMax >= slowKMin) count += slowKMax - slowKMin + 1;
  return count * CANDY_RARE.count;
}

function candyFactoryBenchmarks(...args) { return pkcDrainTask(candyFactoryBenchmarksTask(...args)); }
function* candyFactoryBenchmarksTask(entries, current, screen, deep) {
  const ceiling = 220;
  const caps = [151, 251, 386, 493, 649, 721];
  const fallbackCap = caps.find((cap) => cap > screen.dexEnd && cap <= 493 && candySpeciesPools[cap]?.[screen.type]?.length);
  const pool = (candySpeciesPools[screen.dexEnd]?.[screen.type]?.length
    ? candySpeciesPools[screen.dexEnd][screen.type] : candySpeciesPools[fallbackCap]?.[screen.type] ?? [])
    .filter((id) => gameData.dex[id]);
  if (!pool.length) throw new Error("Candy Factory opponent pool unavailable");
  const foes = new Map();
  function opponents(floor) {
    if (!foes.has(floor)) {
      const random = candyFloorSeed(screen.day, floor);
      const level = Math.min(100, Math.floor(80 + (floor - 1) * 20 / 55));
      const rank = floor < 60 ? 0 : Math.min(5, 1 + Math.floor((floor - 60) / 5));
      const statMult = 1 + .04 * Math.max(0, floor - 80);
      foes.set(floor, Array.from({length: 6}, () => {
        const id = pool[Math.floor(random() * pool.length)];
        return fighter({id, profile: gameData.dex[id], level, rank, statMult});
      }));
    }
    return foes.get(floor);
  }

  function strikes(attacker, defender) {
    if (!attacker.hits.has(defender)) {
      attacker.hits.set(defender,bestAttack(attacker,defender));
    }
    return attacker.hits.get(defender);
  }
  function encounter(own, hp, enemies, random) {
    const enemyHp = enemies.map((foe) => foe.hp);
    const slots = random() < .3 ? 2 : 1;
    const ownMiss = own.map(() => false);
    const enemyMiss = enemies.map(() => false);
    const alive = (values) => values.flatMap((value, i) => value > 0 ? [i] : []);
    let active = [];
    for (let round = 0; round < 80; round++) {
      const enemy = alive(enemyHp).slice(0, slots);
      if (!enemy.length) return true;
      let members = alive(hp);
      if (!members.length) return false;
      const match = (i) => switchScoreAll(enemy.map((index) => {
        const foe = enemies[index];
        return switchPair(own[i], foe, strikes(own[i], foe), strikes(foe, own[i]));
      }));
      if (screen.autoSwitch) members = rankSwitchCandidates(members, match, active);
      members.length = Math.min(members.length, slots);
      active = members;
      const turn = [...members.map((i) => ({i, ally: true, speed: own[i].stats.spe})),
        ...enemy.map((i) => ({i, ally: false, speed: enemies[i].stats.spe}))]
        .sort((a, b) => b.speed - a.speed || Number(b.ally) - Number(a.ally));
      for (const {i, ally} of turn) {
        if ((ally ? hp[i] : enemyHp[i]) <= 0) continue;
        const targets = (ally ? enemy : members).filter((index) => (ally ? enemyHp : hp)[index] > 0);
        if (!targets.length) continue;
        const hitter = ally ? own[i] : enemies[i];
        const defenders = ally ? enemies : own;
        const health = ally ? enemyHp : hp;
        const target = ally ? targets.reduce((best, option) =>
          strikes(hitter, defenders[option]).damage / health[option] >
          strikes(hitter, defenders[best]).damage / health[best] ? option : best)
          : targets[Math.floor(random() * targets.length)];
        const hit = strikes(hitter, defenders[target]);
        const missed = ally ? ownMiss : enemyMiss;
        if (!missed[i] && random() >= hit.accuracy) {
          missed[i] = true;
          continue;
        }
        missed[i] = false;
        health[target] = Math.max(0, health[target] - Math.round(damage(hit, random, null, true) * (ally ? 1 : .9)));
      }
    }
    return false;
  }
  function* run(team, count, onProgress) {
    const members = team.map(({unit}) => unit);
    const floors = [];
    let rewards = 0;
    for (let trial = 0; trial < count; trial++) {
      if (onProgress && trial % 10 === 0) onProgress(trial);
      yield;
      const random = dice((trial + 1) * 130363 + screen.from);
      const hp = members.map((unit) => unit.hp);
      let floor = screen.from;
      for (; floor <= ceiling; floor++) {
        yield;
        if (floor % 5 === 0) {
          members.forEach((unit, i) => { hp[i] = unit.hp; });
          continue;
        }
        if (!encounter(members, hp, opponents(floor), random)) break;
      }
      const cleared = floor - 1;
      floors.push(cleared);
      rewards += candyRareRewards(screen.from, cleared);
    }
    floors.sort((a, b) => a - b);
    return {median: (floors[Math.floor((count - 1) / 2)] + floors[Math.floor(count / 2)]) / 2,
      lower: floors[Math.floor((count - 1) * .1)], upper: floors[Math.ceil((count - 1) * .9)],
      mean: floors.reduce((sum, floor) => sum + floor, 0) / count, candy: rewards / count};
  }

  const samples = [...new Set([10, 25, 45, 65, 80, 95, 115].flatMap(opponents))];
  const score = ({unit}) => {
    const results = samples.map((foe) => {
      const hit = strikes(unit, foe);
      const dealt = hit.damage * hit.accuracy / foe.hp;
      const taken = strikes(foe, unit).damage / unit.hp;
      return dealt / Math.sqrt(.05 + taken) + unit.stats.spe / 4000;
    });
    return results.reduce((sum, value) => sum + value, 0) / results.length;
  };
  return {...(yield* searchEventLineupsTask("사탕공장", entries, current, screen.size, deep, score, run,
    (a, b) => b.median - a.median || b.lower - a.lower || b.mean - a.mean, screen.restrictCandidates)), ceiling};
}

function raidTeamCompatible(first, second) {
  if (!first || !second || first === second) return false;
  const a = first.mon ?? first, b = second.mon ?? second;
  if (a === b) return false;
  if (!teamProfile(a) || !teamProfile(b)) return false;
  // Live raid team rules (app.js v0.6.311: beingOf / teamApart / RAID.LEGENDS = 1):
  //  - beingOf: shiny + normal of an ordinary species may share a team, while
  //    single-form species (386/479/487/492/493/641/642/645/646/648/649/720) and
  //    Mega form share one key (mega -> "mega");
  //  - TEAM_APART pairs cannot share a team (643 x 64602, 644 x 64601);
  //  - at most one legendary. RAID.LENT = 4 friend-lent copies can share a raid
  //    team, so lent + lent is allowed here.
  return teamRaidCompatible(a, b);
}

function dailyRaidBenchmarks(...args) { return pkcDrainTask(dailyRaidBenchmarksTask(...args)); }
function* dailyRaidBenchmarksTask(entries, current, screen, deep, makeEntry, boss, battle) {
  const report = searchProgress(["내 포켓몬 편성 탐색", "레이드 대여 조합 탐색", "유력 조합 재검증", `최종 조합 ${trials}회 비교`], 0, 1, "오늘의 레이드", [.10,.20,.15,.55]);
  function helperEntry(helper) {
    const units = helper.mons.filter(({id}) => gameData.dex[id]).map((mon) =>
      makeEntry({...mon, profile: gameData.dex[mon.id], level: Math.min(100, mon.level)}).combatant);
    return units.length === helper.mons.length && units.length > 0 ? {...helper, units} : null;
  }
  const helperKey = ({name, bot, mons, key}) => key ?? JSON.stringify([name, bot, mons.map(({id, shiny, level, rank}) => [id, shiny, level, rank])]);
  const helpers = new Map();
  const selected = screen.selectedHelpers.map(helperEntry).filter(Boolean);
  for (const helper of [...selected, ...screen.availableHelpers.map(helperEntry).filter(Boolean)]) {
    helpers.set(helperKey(helper), helper);
  }
  const score = (entry) => {
    const hit = bestAttack(entry.unit, boss);
    const counter = bestAttack(boss, entry.unit);
    return hit.damage * hit.accuracy * Math.sqrt(entry.unit.hp / Math.max(1, counter.damage));
  };
  // Friend-lent raid slots (app.js CONFIG.RAID.LENT = 4). FriendLend.Ne never
  // offers legendaries and roster.js already dropped locked copies; each lent
  // mon is scored against the boss on its own so the matchup (not the roster's
  // friend-bonus/level order) decides which 4 are fielded.
  const raidSlots = friendLendRules.RAID_LENT;
  const lentEntries = (screen.lentMons ?? []).filter((mon) => gameData.dex[mon.id] && mon.legendary !== true)
    .flatMap((mon, index) => {
      const spec = {id: mon.id, level: Math.min(100, mon.level), shiny: Boolean(mon.shiny), rank: mon.rank ?? 0,
        shinyBonus: mon.shinyBonus, taste: mon.taste, statMult: mon.statMult, bannedMoves: mon.bannedMoves ?? [],
        uid: mon.uid, guideUid: mon.guideUid ?? mon.uid, friendName: mon.friendName,
        friendUid: mon.friendUid, friendLevel: mon.friendLevel, lent: true, selected: Boolean(mon.selected)};
      const entry = makeEntry({...spec, profile: gameData.dex[spec.id]});
      if (!entry?.combatant) return [];
      const key = typeof spec.uid === "string" && spec.uid ? spec.uid : `lent:${spec.id}:${index}`;
      return [{key, name: "대여", bot: false, lent: true, mons: [spec], units: [entry.combatant],
        entry, mon: spec, score: score(entry)}];
    });
  const lentSupport = (picks) => picks.length ? {key: "lent:" + picks.map((pick) => pick.key).join("|"),
    name: "대여", bot: false, lent: true, mons: picks.map((pick) => pick.mons[0]),
    units: picks.map((pick) => pick.units[0])} : null;
  const selectedLent = lentEntries.filter((pick) => pick.mons[0].selected).slice(0, raidSlots);
  const initialSupport = [...selected, ...(selectedLent.length ? [lentSupport(selectedLent)] : [])];
  const eligibleLent = screen.candidateRules
    ? lentEntries.filter(({mon}) => screen.includeFriendLend && simRecommendEligible(mon, screen.candidateRules))
    : lentEntries;
  const baselineEligible = !screen.candidateRules || selectedLent.every(pick => eligibleLent.includes(pick));
  const searchTeam = filteredEventTeam(entries, current, screen.restrictCandidates);
  const ranked = [...new Set([...entries, ...searchTeam])].map((entry) => ({entry, score: score(entry)}))
    .sort((a, b) => b.score - a.score).map(({entry}) => entry);
  const legendCount = (team) => team.filter(({mon}) => mon?.profile?.legendary || mon?.profile?.mythical).length;
  const teams = eventLineups(ranked, searchTeam, screen.size, deep).filter((team) => legendCount(team) <= 1);
  if (!teams.length && searchTeam.length) teams.push(searchTeam);
  function compare(a, b) {
    const timeA = a.expectedSeconds ?? Infinity;
    const timeB = b.expectedSeconds ?? Infinity;
    return (timeA === timeB ? 0 : timeA - timeB) || b.wins - a.wins ||
      b.damage - a.damage || (b.lossSeconds ?? 0) - (a.lossSeconds ?? 0);
  }
  function* run(team, support, count, onProgress = null) {
    yield;
    const own = team.map(({combatant}) => combatant);
    const allyUnits = support.flatMap(({units}) => units ?? []);
    const allyCount = allyUnits.length;
    const units = [...own, ...allyUnits];
    // Raid aura (app.js wa()): own raid mons keep their aura; every ally slot
    // (lent copy, friend or NPC helper) counts as 1. Boss HP scales by aura only.
    const result = yield* runRaidTask(battle, units, count, onProgress, {mode: "hp", own: own.length, allies: allyCount});
    const expectedSeconds = result.wins
      ? result.clearSeconds + (result.lossSeconds ?? 0) * (count - result.wins) / result.wins : null;
    return {team, support, expectedSeconds, ...result};
  }
  const testedTeams = [];
  for (const [i, team] of teams.entries()) {
    if (i % 5 === 0) report(0, i, teams.length);
    testedTeams.push(yield* run(team, initialSupport, deep ? 16 : 10));
  }
  const bestTeams = testedTeams.sort(compare).slice(0, deep ? 22 : 12);
  if (searchTeam.length && !bestTeams.some(({team}) => team === searchTeam)) bestTeams.push({team: searchTeam});

  const supportPool = [...helpers.values()];
  const supportUnits = (support) => (support ?? []).reduce((sum, helper) => sum + (helper.units?.length ?? 0), 0);
  const choices = [];
  const choiceKeys = new Set();
  function addChoice(support) {
    if (!support) return;
    const key = JSON.stringify(support.map((helper) => helper.key).sort());
    if (choiceKeys.has(key)) return;
    choiceKeys.add(key);
    choices.push(support);
  }
  if (!eligibleLent.length) {
    if (!supportPool.length) addChoice([]);
    if (supportPool.length === 1) addChoice(supportPool);
    for (let a = 0; a < supportPool.length; a++) {
      for (let b = a + 1; b < supportPool.length; b++) addChoice([supportPool[a], supportPool[b]]);
    }
  } else {
    const rankedLent = eligibleLent.slice().sort((a, b) => b.score - a.score);
    const maxLent = Math.min(raidSlots, rankedLent.length);
    const conflictsWithTeam = (team, pick) => team.some(({mon}) => !raidTeamCompatible(mon, pick.mon));
    const greedyPicks = (team = []) => {
      const picks = [];
      for (const pick of rankedLent) {
        if (picks.length >= maxLent) break;
        if (conflictsWithTeam(team, pick)) continue;
        if (!picks.every((other) => raidTeamCompatible(other.mon, pick.mon))) continue;
        picks.push(pick);
      }
      return picks;
    };
    const combos = new Map();
    const addCombo = (picks) => {
      if (picks.length !== maxLent) return;
      const key = picks.map((pick) => pick.key).join("|");
      if (!combos.has(key)) combos.set(key, {picks, sum: picks.reduce((sum, pick) => sum + pick.score, 0)});
    };
    const shortlist = rankedLent.slice(0, Math.min(rankedLent.length, deep ? 12 : 8));
    const chosen = [];
    const enumerate = (start) => {
      if (chosen.length === maxLent) { addCombo(chosen.slice()); return; }
      for (let i = start; i <= shortlist.length - (maxLent - chosen.length); i++) {
        const pick = shortlist[i];
        if (!chosen.every((other) => raidTeamCompatible(other.mon, pick.mon))) continue;
        chosen.push(pick);
        enumerate(i + 1);
        chosen.pop();
      }
    };
    if (maxLent > 0) enumerate(0);
    const pickedCombos = [...combos.values()].sort((a, b) => b.sum - a.sum).slice(0, deep ? 28 : 14);
    const pickedKeys = new Set(pickedCombos.map(({picks}) => picks.map((pick) => pick.key).join("|")));
    const keepCombo = (picks) => {
      if (!picks.length) return;
      const key = picks.map((pick) => pick.key).join("|");
      if (pickedKeys.has(key)) return;
      pickedKeys.add(key);
      pickedCombos.push(combos.get(key) ?? {picks, sum: picks.reduce((sum, pick) => sum + pick.score, 0)});
    };
    // Always keep the best boss-matchup set (and one that fits each own team),
    // even when compatibility pushes it out of the shortlist combinations.
    keepCombo(greedyPicks([]));
    for (const {team} of bestTeams.slice(0, deep ? 9 : 4)) keepCombo(greedyPicks(team));
    for (const {picks} of pickedCombos) {
      const lent = lentSupport(picks);
      addChoice([lent]);
      for (const helper of supportPool) {
        if (picks.length + helper.units.length <= raidSlots) addChoice([lent, helper]);
      }
    }
    if (supportPool.length === 1) addChoice(supportPool);
    for (let a = 0; a < supportPool.length; a++) {
      for (let b = a + 1; b < supportPool.length; b++) addChoice([supportPool[a], supportPool[b]]);
    }
  }
  const supportCompatible = (team, support) => support.every((helper) => !helper.lent ||
    helper.mons.every((mon) => team.every(({mon: ownMon}) => raidTeamCompatible(ownMon, mon))));
  // Evaluate each support against several own teams before refining shortlisted ones.
  const sampled = [];
  const previewTeams = bestTeams.slice(0, deep ? 9 : 4);
  const total = choices.length * previewTeams.length;
  let done = 0;
  for (const support of choices) {
    for (const {team} of previewTeams) {
      if (done % 10 === 0) report(1, done, total);
      done++;
      if (!supportCompatible(team, support)) continue;
      sampled.push(yield* run(team, support, deep ? 10 : 6));
    }
  }
  sampled.sort(compare);
  const bestForPair = new Map();
  for (const row of sampled) {
    const key = JSON.stringify(row.support.map(helperKey).sort());
    if (!bestForPair.has(key)) bestForPair.set(key, row);
  }
  const finalChoices = [...bestForPair.values()].slice(0, deep ? 12 : 6).map(({support}) => support);
  const refined = [];
  let completed = 0;
  for (const support of finalChoices) {
    for (const {team} of bestTeams) {
      if (completed % 10 === 0) report(2, completed, finalChoices.length * bestTeams.length);
      completed++;
      if (!supportCompatible(team, support)) continue;
      refined.push(yield* run(team, support, deep ? 22 : 14));
    }
  }
  refined.sort(compare);
  const finalists = refined.slice(0, deep ? 24 : 12);
  for (const support of finalChoices) {
    const row = refined.find((entry) => entry.support === support);
    if (row && !finalists.includes(row)) finalists.push(row);
  }
  if (current.length) finalists.push({team: current, support: initialSupport, baseline: true});
  const rows = [];
  for (const [i, {team, support, baseline}] of finalists.entries()) {
    report(3, i * trials, finalists.length * trials);
    rows.push({...(yield* run(team, support, trials, done => report(3, i * trials + done, finalists.length * trials))), baseline});
  }
  rows.sort(compare);
  const baseline = rows.find((row) => row.baseline);
  const targetUnits = Math.max(0, ...choices.map(supportUnits));
  const fullSupport = (row) => Boolean(row) && supportUnits(row.support) === targetUnits;
  const supportComplete = (row) => fullSupport(row) && (Boolean(eligibleLent.length) || supportPool.length >= 2);
  const recommended = rows.filter((row) => fullSupport(row) && (!row.baseline || searchTeam === current && baselineEligible));
  const best = searchTeam === current && baselineEligible && fullSupport(baseline) && (!recommended.length || compare(baseline, recommended[0]) <= 0)
    ? baseline : recommended[0] ?? (!screen.candidateRules && fullSupport(baseline) ? baseline : undefined);
  const summarize = (row) => row && {
    ...row, team: eventMembers(row.team), support: row.support.map(({key, name, bot, lent, mons}) => ({
      key, name, bot, lent: Boolean(lent),
      mons: mons.map(({id, level, shiny, rank, taste, statMult, bannedMoves, uid, guideUid, friendName, friendUid, friendLevel}) => ({
        id, level, shiny: Boolean(shiny), rank: rank ?? 0, taste, statMult: statMult ?? 1,
        ...(lent ? {uid, guideUid: guideUid ?? uid, friendName, friendUid, friendLevel, lent: true} : {})})),
    })),
  };
  const alternatives = [];
  const rankedPairs = new Set(best ? [JSON.stringify(best.support.map(helperKey).sort())] : []);
  for (const row of recommended) {
    const key = JSON.stringify(row.support.map(helperKey).sort());
    if (rankedPairs.has(key)) continue;
    rankedPairs.add(key);
    alternatives.push(summarize(row));
    if (alternatives.length >= 2) break;
  }
  return {best: summarize(best), current: summarize(baseline), keepCurrent: Boolean(best && best === baseline && supportComplete(baseline)),
    alternatives, trials, compared: done + completed, supportCount: supportPool.length, pairCount: choices.length,
    lentCount: lentEntries.length, sawChooser: screen.sawChooser};
}
