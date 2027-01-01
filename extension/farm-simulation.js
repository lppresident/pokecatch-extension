"use strict";

const farmHours = 100;
const farmHour = 3600;
const farmRegions = ["kanto", "johto", "hoenn", "sinnoh", "unova", "kalos"];
// farm-data samples include the first-clear route-trainer bonus, not on leaders.
const farmLeagueFirstClearXp = {kanto: 2.4, johto: 2.2, hoenn: 2, sinnoh: 2, unova: 2, kalos: 2};

function farmReplayXp(sampleXp, region, completed, leader, eliteReplay) {
  // Undo the sampled bonus before applying active/buddy/berry multipliers.
  // Sample XP was rounded, so the reconstructed base may differ by ~1 XP.
  return completed && !leader && !eliteReplay ? sampleXp / (farmLeagueFirstClearXp[region] ?? 1) : sampleXp;
}

function farmLevelCap(settings) {
  return farmData.caps[settings.activeRegion]?.find(([chapter, , badge]) =>
    chapter >= settings.unlocked && (!badge || !settings.badges.includes(badge)))?.[1] ?? 100;
}

function compareFarmPerformance(a, b) {
  return Number(a.clearSeconds === null) - Number(b.clearSeconds === null) || a.defeats - b.defeats ||
    (a.clearSeconds ?? Infinity) - (b.clearSeconds ?? Infinity);
}

// Visible league battles await the VS animation, send-outs and victory banner.
// Only the scaled portions of those sequences follow the game's speed setting.
function farmLeaguePresentation(pace, teamSize) {
  return {
    trainerStart: 1.04 + 5.30 / pace,
    leaderStart: 1.46 + 6.32 / pace,
    victory: 0.50 + 3.20 / pace,
    knockout: (1.15 + .06 * teamSize) / pace,
    sendOut: 1.25 / pace,
    chapterEnd: 0.50 + 1.525 / pace,
  };
}

// v0.6.332 offline replay (Dr): completed leagues skip their final leader node
// before charging a step. The offline clock is independent of the visible speed.
function farmOfflineLeague(settings, route = farmData.routes[settings.chapter]) {
  return settings.timingMode === "offline" && !settings.eliteReplay && !!route?.league &&
    !!settings.completedLeagueRegions?.includes(route.region);
}

function farmReplayRoutes(settings) {
  const route = farmData.routes[settings.chapter];
  const chapters = settings.eliteReplay ?? (route.league
    ? farmData.leagues[route.region].map(chapter => farmData.routes[chapter]) : [route]);
  return farmOfflineLeague(settings, route) ? chapters.map(chapter => ({
    ...chapter, steps: chapter.steps.slice(0, -1),
  })) : chapters;
}

function farmForecast(...args) { return pkcDrainTask(farmForecastTask(...args)); }
function* farmForecastTask(team, settings, hours = farmHours, report) {
  const route = farmData.routes[settings.chapter];
  if (!route || !team.length) throw new Error("Missing farming inputs");
  const offline = farmOfflineLeague(settings, route);
  const replay = farmReplayRoutes(settings);
  const templates = new Map();
  const initial = team.map((mon) => ({mon, unit: fighter(mon)}));
  const adventureCap = farmLevelCap(settings);
  const xpTable = farmData.xpToNext[settings.activeRegion] ?? farmData.xpToNext[route.region];
  const penalty = Math.min(3, Math.max(0, farmRegions.indexOf(settings.activeRegion) - farmRegions.indexOf(route.region)));
  const goldMultiplier = [1, .75, .6, .5][penalty];
  const pace = settings.speed === 4 ? 2.5 : 1;
  const actionSeconds = offline ? 1.12 : modeledBattleActionSeconds / pace;
  const presentation = !offline && route.league && !settings.eliteReplay ? farmLeaguePresentation(pace, team.length) : null;
  const normalLeague = route.league && !settings.eliteReplay;
  const completedLeague = normalLeague && settings.completedLeagueRegions?.includes(route.region);
  // Use the original chapters: after offline skipping the last trainer is not a leader.
  const leaderSteps = normalLeague ? new Set(farmData.leagues[route.region].map(id =>
    farmData.routes[id].steps.filter(step => step[0] === 2).at(-1))) : null;
  const totals = {gold: 0, trainingXp: 0, clearXp: 0, clearSeconds: 0, items: {}, runs: 0, defeats: 0};

  const stageWins = replay.map(() => 0);
  let leagueDamage = 0;
  function prepare(definition, enemyPower, leader) {
    const [id, level, hpMultiplier, type, category, power, xp] = definition;
    const [types, stats] = farmData.dex[id] ?? [];
    const fallback = [type, category, power, .95];
    const profile = gameData.dex[id] ?? {types, stats, learn: []};
    const unit = fighter({id, profile, level, rank: settings.eliteTier ?? 0, shiny: false});
    if (!unit.moves.length) unit.moves = [fallback];
    return {
      unit,
      hp: Math.floor(unit.hp * hpMultiplier),
      xp: farmReplayXp(xp, route.region, completedLeague, leader, settings.eliteReplay),
      enemyPower, pairings: initial.map(() => new Map()),
    };
  }

  for (const chapter of replay) {
    for (const step of chapter.steps) {
      if (step[0] === 2) templates.set(step, step[2].map((definition) => prepare(definition, step[4], leaderSteps?.has(step))));
    }
  }

  for (let trial = 0; trial < hours; trial++) {
    if (report && trial % 5 === 0) report(0, trial, hours);
    yield;
    const random = dice((trial + 1) * 130363 + settings.chapter);
    const members = initial.map(({mon, unit}) => ({mon: {...mon}, unit}));
    const hp = members.map(({unit}) => unit.hp);
    const townAt = new Map();
    let townAny = -Infinity;
    let elapsed = 0;

    function restoreTeam() {
      for (let i = 0; i < members.length; i++) hp[i] = members[i].unit.hp;
    }

    function takeLoot(table, roll) {
      for (const [item, amount, weight] of table) {
        roll -= weight;
        if (roll >= 0) continue;
        if (item) totals.items[item] = (totals.items[item] ?? 0) + amount;
        if (!item && Array.isArray(amount)) totals.gold += Math.round((amount[0] +
          random() * (amount[1] - amount[0])) * .9 * buff("money"));
        return;
      }
    }

    function buff(kind) {
      return elapsed < (settings.buffs?.[kind] ?? 0) ? 1.25 : 1;
    }

    function matchupFor(foe, index) {
      const {unit} = members[index];
      const results = foe.pairings[index];
      if (!results.has(unit.level)) {
        const incoming = bestAttack(foe.unit, unit);
        const outgoing = bestAttack(unit, foe.unit);
        const pair = switchPair(unit, foe, outgoing, incoming);
        const pairing = {
          incoming: {...incoming, damage: incoming.damage * foe.enemyPower},
          outgoing,
          switchScore: pair.score,
          switchPair: pair,
        };
        if (!settings.eliteReplay) {
          pairing.incomingFinishers = finishingMoves(foe.unit, unit, foe.enemyPower);
          pairing.outgoingFinishers = finishingMoves(unit, foe.unit, 1);
        }
        results.set(unit.level, pairing);
      }
      return results.get(unit.level);
    }

    function finishingMoves(attacker, defender, scale) {
      return attacker.moves.map((move) => {
        const hit = attack(attacker, defender, move);
        const {hits, hitPower} = eliteRulesData.moves[move[4]] ?? {};
        const minimumPower = hits === "2-5" ? 2 * hitPower : move[2];
        const minimumHit = minimumPower === move[2] ? hit
          : attack(attacker, defender, [move[0], move[1], minimumPower, move[3], move[4]]);
        return {...hit, damage: hit.damage * scale,
          minimum: Math.round(Math.floor(minimumHit.damage * .85) * scale)};
      }).filter((hit) => hit.minimum > 0)
        .sort((a, b) => b.accuracy - a.accuracy || b.damage - a.damage);
    }

    function gainXp(index, xp) {
      const member = members[index];
      const mon = member.mon;
      if (mon.level >= adventureCap) return;
      mon.xp = (mon.xp ?? 0) + xp;
      const before = mon.level;
      while (mon.level < adventureCap) {
        const required = Math.max(1, Math.floor(xpTable[mon.level - 1] * 1.5 ** mon.rank));
        if (mon.xp < required) break;
        mon.xp -= required;
        mon.level++;
      }
      if (mon.level !== before) {
        const unit = fighter(mon);
        if (hp[index] > 0) hp[index] += unit.hp - member.unit.hp;
        member.unit = unit;
      }
    }

    function* fight(foes, slots, payout) {
      function win() {
        totals.gold += Math.round(payout * goldMultiplier * buff("money"));
        elapsed += presentation?.victory ?? 0;
        return elapsed <= farmHour;
      }
      const enemyHp = foes.map((foe) => foe.hp);
      let activeAllies = [];
      const missedAllies = new Set();
      const missedEnemies = new Set();
      let calm = 0;
      function chooseAllies(enemy) {
        let available = members.flatMap((member, i) => hp[i] > 0 ? [i] : []);
        if (settings.autoSwitch !== false) {
          available = available.map((i) => ({
            i,
            score: switchScoreAll(enemy.map((id) => matchupFor(foes[id], i).switchPair)) +
              (!settings.eliteReplay && activeAllies.includes(i) ? .1 : 0),
          })).sort((a, b) => b.score - a.score).map(({i}) => i);
        }
        const selected = available.slice(0, slots);
        if (settings.eliteReplay) return selected;
        const additions = selected.filter((i) => !activeAllies.includes(i));
        return activeAllies.map((i) => selected.includes(i) ? i : additions.shift())
          .concat(additions).filter((i) => i !== undefined);
      }
      function strike(actor, hit, finishers, targetHp) {
        if (settings.eliteReplay) return damage(hit, random, null);
        const move = finishers.find((candidate) => candidate.minimum >= targetHp) ?? hit;
        const missed = actor.ally ? missedAllies : missedEnemies;
        const certain = missed.delete(actor.id);
        if (!certain && random() >= move.accuracy) {
          missed.add(actor.id);
          return 0;
        }
        return damage(move, random, null, true);
      }
      const livingEnemies = () => foes.flatMap((foe, i) => enemyHp[i] > 0 ? [i] : []).slice(0, Math.min(3, slots));
      while (elapsed < farmHour && calm < 8) {
        yield;
        const enemy = livingEnemies();
        if (!enemy.length) return win();
        activeAllies = chooseAllies(enemy);
        let allies = activeAllies;
        let activeEnemies = enemy;
        if (!allies.length) return false;
        let changed = false;
        const queue = [
          ...allies.map((id) => ({id, ally: true, speed: members[id].unit.stats.spe})),
          ...enemy.map((id) => ({id, ally: false, speed: foes[id].unit.stats.spe})),
        ].sort((a, b) => b.speed - a.speed);
        for (const actor of queue) {
          if (elapsed >= farmHour) return false;
          if (!(actor.ally ? allies : activeEnemies).includes(actor.id)) continue;
          const opponents = actor.ally ? activeEnemies.filter((i) => enemyHp[i] > 0) : allies.filter((i) => hp[i] > 0);
          if (!opponents.length) break;
          if (actor.ally ? hp[actor.id] <= 0 : enemyHp[actor.id] <= 0) continue;
          elapsed += actionSeconds;
          if (elapsed > farmHour) return false;
          if (actor.ally) {
            const id = opponents.reduce((best, i) =>
              matchupFor(foes[i], actor.id).outgoing.damage / enemyHp[i] >
              matchupFor(foes[best], actor.id).outgoing.damage / enemyHp[best] ? i : best);
            const {outgoing, outgoingFinishers} = matchupFor(foes[id], actor.id);
            const hit = strike(actor, outgoing, outgoingFinishers, enemyHp[id]);
            if (settings.eliteReplay) leagueDamage += Math.min(enemyHp[id], hit) / foes[id].hp;
            enemyHp[id] -= hit;
            if (hit) changed = true;
            if (enemyHp[id] <= 0) {
              const xpMultiplier = buff("xp");
              totals.trainingXp += Math.round(foes[id].xp * xpMultiplier);
              for (const [i, {mon}] of members.entries()) {
                gainXp(i, Math.round(foes[id].xp * (allies.includes(i) ? 1.1 : 1) *
                  (mon.rosterIndex === settings.buddy ? 1.3 : 1) * xpMultiplier));
              }
              const nextEnemies = livingEnemies();
              if (presentation) {
                elapsed += presentation.knockout;
                if (nextEnemies.some(i => !activeEnemies.includes(i))) elapsed += presentation.sendOut;
              }
              if (!nextEnemies.length) return win();
              if (!settings.eliteReplay) {
                activeEnemies = nextEnemies;
                activeAllies = allies = chooseAllies(activeEnemies);
              }
            }
          } else {
            const id = opponents[Math.floor(random() * opponents.length)];
            const {incoming, incomingFinishers} = matchupFor(foes[actor.id], id);
            const hit = strike(actor, incoming, incomingFinishers, hp[id]);
            hp[id] -= hit;
            if (hit) changed = true;
            if (!settings.eliteReplay && hp[id] <= 0) activeAllies = allies = chooseAllies(activeEnemies);
          }
        }
        calm = changed ? 0 : calm + 1;
      }
      return false;
    }

    while (elapsed < farmHour) {
      const started = elapsed;
      const startingXp = totals.trainingXp;
      let completed = true;
      replayLoop:
      for (const [stage, chapter] of replay.entries()) {
        for (const step of chapter.steps) {
          yield;
          const stepSeconds = presentation && step[0] === 2
            ? leaderSteps.has(step) ? presentation.leaderStart : presentation.trainerStart
            : actionSeconds;
          if (elapsed + stepSeconds > farmHour) {
            completed = false;
            elapsed = farmHour;
            break replayLoop;
          }
          elapsed += stepSeconds;
          if (step[0] === 0) {
            restoreTeam();
            const town = chapter.league ? null : step[1];
            if (town && elapsed >= townAny + 120 && elapsed >= (townAt.get(town) ?? -Infinity) + 600) {
              townAny = elapsed;
              townAt.set(town, elapsed);
              const roll = random() * 1e5;
              if (roll >= 7e4 && roll < 9e4) totals.gold += Math.round((800 + random() * 1700) * .9 * buff("money"));
              else if (roll < 7e4) takeLoot(farmData.town[chapter.town], roll);
            }
          } else if (step[0] === 1 && !chapter.league) {
            takeLoot(farmData.loot[chapter.loot], random() * 1e5);
          } else if (step[0] === 2 && !(yield* fight(templates.get(step), step[1], step[3]))) {
            if (elapsed < farmHour) totals.defeats++;
            completed = false;
            break replayLoop;
          }
        }
        if (presentation) {
          elapsed += presentation.chapterEnd;
          if (elapsed > farmHour) {
            completed = false;
            break replayLoop;
          }
        }
        if (settings.eliteReplay) stageWins[stage]++;
      }
      if (completed) {
        totals.runs++;
        totals.clearSeconds += elapsed - started;
        totals.clearXp += totals.trainingXp - startingXp;
      }
      if (settings.eliteReplay || settings.singleClear) break;
      restoreTeam();
      if (!offline) elapsed += actionSeconds;
    }
  }

  return {
    hours,
    ...(settings.eliteReplay || settings.singleClear ? {wins: totals.runs} : {}),
    ...(settings.eliteReplay ? {stageWins, leagueDamage} : {}),
    gold: totals.gold / hours,
    trainingXp: totals.trainingXp / hours,
    trainingXpPerClear: totals.runs ? totals.clearXp / totals.runs : null,
    clearSeconds: totals.runs ? totals.clearSeconds / totals.runs : null,
    runs: totals.runs / hours,
    defeats: totals.defeats / hours,
    items: Object.entries(totals.items).sort((a, b) => b[1] - a[1]).map(([item, amount]) =>
      ({item, count: amount, hourly: amount / hours})),
  };
}

function rankFarmCandidates(pool, settings) {
  const chapters = farmReplayRoutes(settings);
  const opponents = new Map();
  for (const chapter of chapters) {
    for (const step of chapter.steps) {
      if (step[0] !== 2) continue;
      for (const [id, level] of step[2]) {
        const [types, stats] = farmData.dex[id] ?? [];
        const profile = gameData.dex[id] ?? {types, stats, learn: []};
        const key = id + ":" + level;
        if (profile.stats && !opponents.has(key)) opponents.set(key, fighter({id, profile, level, rank: 0}));
      }
    }
  }
  const foes = [...opponents.values()].sort((a, b) => b.level - a.level).slice(0, 12);
  return pool.map((mon) => {
    const unit = fighter(mon);
    const score = foes.reduce((sum, foe) => sum + Math.log1p(bestAttack(unit, foe).damage), 0) + Math.log1p(unit.hp);
    return {mon, score};
  }).sort((a, b) => b.score - a.score).map(({mon}) => mon);
}

function compareFarmTraining(a, b) {
  return b.totalTrainingXp - a.totalTrainingXp || compareFarmPerformance(a, b);
}

function farmPartyOptions(...args) { return pkcDrainTask(farmPartyOptionsTask(...args)); }
function* farmPartyOptionsTask(pool, settings, current = [], deep = false) {
  const ranked = rankFarmCandidates(pool, settings);
  const options = [];
  const trainingOptions = [];
  const shortlist = ranked.slice(0, deep ? 30 : 18);
  const sizes = [1, 2, 3, 6].filter((size) => size <= ranked.length);
  const compatible = (a, b) => a.rosterIndex !== b.rosterIndex && expeditionCompatible(a, b);
  const compare = compareFarmPerformance;
  for (const [segment, count] of sizes.entries()) {
    const work = searchProgress(["전력 조합 탐색", `${trials}시간 최종 비교`], segment, sizes.length, `전력 ${count}마리`, [.30,.70]);
    const previews = new Map();
    const keyFor = (team) => team.map(({rosterIndex}) => rosterIndex).join(",");
    const seedCount = deep ? 3 : 2;
    function* preview(team) {
      if (team.length !== count) return;
      const key = keyFor(team);
      if (previews.has(key)) return;
      if (previews.size % 8 === 0) work(0, previews.size, count * shortlist.length * seedCount + shortlist.length + 1);
      previews.set(key, {team, ...(yield* farmForecastTask(team, {...settings, singleClear: true}, deep ? 9 : 7))});
    }
    function* assemble(team) {
      for (const mon of ranked) {
        if (team.length === count) break;
        if (team.every((mate) => compatible(mate, mon))) team.push(mon);
      }
      yield* preview(team);
    }
    const incumbent = current.length === count && current.every((mon, i) =>
      current.slice(0, i).every((mate) => compatible(mate, mon))) ? current : null;
    if (incumbent) yield* preview(incumbent);
    for (const lead of shortlist) yield* assemble([lead]);

    const seeds = [...previews.values()].sort(compare).slice(0, seedCount).map(({team}) => team);
    if (incumbent && !seeds.includes(incumbent)) seeds[Math.min(seeds.length, seedCount - 1)] = incumbent;
    for (const team of seeds) {
      for (const [slot] of team.entries()) {
        for (const mon of shortlist) {
          if (team.some((mate, i) => i !== slot && !compatible(mate, mon))) continue;
          yield* preview(team.map((mate, i) => i === slot ? mon : mate));
        }
      }
    }
    const finalists = new Set([...previews.values()].sort(compare).slice(0, deep ? 5 : 2).map(({team}) => team));
    if (incumbent) finalists.add(incumbent);
    const free = 6 - count;
    if (free > 0) {
      const trainingPreview = [...previews.values()]
        .filter(({clearSeconds}) => clearSeconds > 0)
        .sort((a, b) => b.trainingXp / b.clearSeconds - a.trainingXp / a.clearSeconds)[0];
      if (trainingPreview) finalists.add(trainingPreview.team);
    }
    const final = [];
    for (const [index, team] of [...finalists].entries()) {
      work(1, index * trials, finalists.size * trials);
      const result = yield* farmForecastTask(team, settings, trials, (_, done) => work(1, index * trials + done, finalists.size * trials));
      final.push({...result, team, free, totalTrainingXp: result.trainingXp * free});
    }
    final.sort(compare);
    const best = final[0];
    if (!best) continue;
    const existing = final.find(({team}) => team === incumbent);
    const keepCurrent = Boolean(existing && compare(best, existing) >= 0);
    const winner = keepCurrent ? existing : best;
    winner.keepCurrent = keepCurrent;
    options.push(winner);
    trainingOptions.push(...final.filter(({free, clearSeconds, totalTrainingXp}) =>
      free > 0 && clearSeconds !== null && totalTrainingXp > 0));
  }

  const speed = options.filter(({clearSeconds}) => clearSeconds !== null).sort(compare)[0];
  const training = trainingOptions.sort(compareFarmTraining)[0];
  if (training && !options.includes(training)) {
    const index = options.findIndex(({free}) => free === training.free);
    options.splice(index + 1, 0, training);
  }
  return {trials, options: options.map((option) => ({
    ...option,
    team: option.team.map(({rosterIndex}) => rosterIndex),
    speedRecommended: option === speed,
    trainingRecommended: option === training,
  }))};
}

function eliteLeagueScenario(region, tier, autoSwitch) {
  const bouts = eliteLeagueData[region];
  const chapter = farmData.leagues[region]?.[0];
  if (!bouts?.length || chapter === undefined) throw new Error("Unknown Elite League");
  const eliteReplay = bouts.map(({heal, slots, power, team}) => {
    const hp = 1.3 * power * Math.max(1, 6 / team.length) ** .7;
    const foes = team.map((id) => [id, 100, hp, "normal", "atk", 50, 0]);
    return {league: true, steps: [...(heal ? [[0]] : []), [2, slots, foes, 0, 1.3 * power]]};
  });
  const settings = {chapter, activeRegion: region, unlocked: chapter, speed: 1, badges: [],
    eliteTier: tier, eliteReplay, autoSwitch};
  const opponents = bouts.map(({team}) => team.map((id) =>
    fighter({id, profile: gameData.dex[id], level: 100, rank: tier})));
  return {settings, opponents, bouts};
}

function leagueScores(mon, opponents) {
  const unit = fighter(mon);
  const scores = opponents.map((party) => party.reduce((sum, foe) =>
    sum + Math.log1p(bestAttack(unit, foe).damage * unit.hp / Math.max(1, bestAttack(foe, unit).damage)), 0) / party.length);
  return {mon, scores, overall: scores.reduce((sum, value) => sum + value, 0)};
}

function leagueGrowthCompare(a, b) {
  return compareBattleSuccess(a, b) ||
    b.stageWins.reduce((sum,n) => sum+n,0) - a.stageWins.reduce((sum,n) => sum+n,0) ||
    b.leagueDamage - a.leagueDamage;
}

function leagueGrowth(...args) { return pkcDrainTask(leagueGrowthTask(...args)); }
function* leagueGrowthTask(candidates, growthSettings, region, tier) {
  const {settings, opponents, bouts} = eliteLeagueScenario(region, tier, growthSettings.autoSwitch);
  const project = (mon) => ({...mon, rank: eliteEffectiveRank(mon.rank, tier)});
  return yield* growthGuideTask(candidates, growthSettings, {
    size: 6, battle: (team, count) => farmForecast(team.map(project), settings, count),
    battleTask: (team, count) => farmForecastTask(team.map(project), settings, count),
    score: (mon) => leagueScores(project(mon), opponents).overall, compatible: eliteGrowthCompatible,
    compare: leagueGrowthCompare,
    supported: (id) => Boolean(expeditionOptimizerData.learned[id]?.length),
    previewCount: 8, context: {kind: "elite-league", tier, bouts: bouts.map(({name}) => name)},
  });
}

function eliteLeagueBenchmarks(...args) { return pkcDrainTask(eliteLeagueBenchmarksTask(...args)); }
function* eliteLeagueBenchmarksTask(candidates, region, tier, level100, currentTeam = [], deep = false, autoSwitch, restrictCandidates = false) {
  const {settings, opponents, bouts} = eliteLeagueScenario(region, tier, autoSwitch);
  const project = (mon) => ({
    ...mon, level: level100 && isPriorityCandidate(mon) ? 100 : mon.level,
    rank: eliteEffectiveRank(mon.rank, tier),
  });
  const projected = candidates.map(project);
  const ranked = projected.map((mon) => leagueScores(mon, opponents));
  const compatible = eliteTeamCompatible;
  const shortlist = [...ranked].sort((a, b) => b.overall - a.overall).map(({mon}) => mon);
  const sampled = new Map();
  const current = currentTeam.length === 6 && currentTeam.every((mon, i) =>
    currentTeam.slice(0, i).every((mate) => mon.rosterIndex !== mate.rosterIndex && compatible(mon, mate)))
      ? currentTeam.map(project) : null;
  const candidateIds = new Set(candidates.map(mon => mon.rosterIndex));
  const canUseCurrent = current && (!restrictCandidates || current.every(mon => candidateIds.has(mon.rosterIndex)));
  const work = searchProgress(["리그 조합 탐색", "유력 편성 재검증", `최종 리그 ${trials}회 비교`], 0, 1, "", [.25,.20,.55]);
  function* preview(team) {
    if (!team.length) return;
    const key = team.map(({rosterIndex}) => rosterIndex).sort((a,b) => a-b).join(",");
    if (sampled.has(key)) return;
    sampled.set(key, {team, ...(yield* farmForecastTask(team, settings, deep ? 15 : 12))});
  }
  function choose(list, first = []) {
    const team = first.slice();
    for (const mon of list) {
      if (team.length === 6) break;
      if (!team.includes(mon) && team.every((other) => compatible(mon, other))) team.push(mon);
    }
    return team;
  }
  const compare = leagueGrowthCompare;
  work(0, 0, 5);
  if (canUseCurrent) yield* preview(current);
  yield* preview(choose(shortlist));
  for (const mon of shortlist.slice(0, deep ? 40 : 24)) yield* preview(choose(shortlist, [mon]));
  for (let i = 0; i < bouts.length; i++) {
    const response = [...ranked].sort((a,b) => b.scores[i] - a.scores[i]);
    for (const {mon} of response.slice(0, deep ? 5 : 3)) yield* preview(choose(shortlist, [mon]));
  }
  const byResult = (a, b) => b.team.length - a.team.length || compare(a, b);
  const seeds = new Set([...sampled.values()].sort(byResult).slice(0, deep ? 5 : 3).map(({team}) => team));
  if (canUseCurrent) seeds.add(current);
  let seedIndex = 0;
  for (const team of seeds) {
    work(0, ++seedIndex, seeds.size + 1);
    for (let index = 0; index < team.length; index++) {
      const others = team.filter((_, i) => i !== index);
      for (const mon of shortlist.slice(0, deep ? 44 : 28)) {
        if (mon.rosterIndex !== team[index].rosterIndex && others.every((other) =>
          mon.rosterIndex !== other.rosterIndex && compatible(mon, other))) {
          yield* preview(team.map((entry, i) => i === index ? mon : entry));
        }
      }
    }
  }
  const contenders = [...sampled.values()].sort(byResult).slice(0, deep ? 64 : 28);
  const verified = [];
  for (const [index, {team}] of contenders.entries()) {
    if (index % 3 === 0) work(1, index, contenders.length);
    verified.push({team, ...(yield* farmForecastTask(team, settings, 32))});
  }
  verified.sort(byResult);
  const finalists = new Set(verified.slice(0, deep ? 40 : 18).map(({team}) => team));
  if (current) finalists.add(current);
  const finals = [];
  for (const [index, team] of [...finalists].entries()) {
    work(2, index * trials, finalists.size * trials);
    finals.push({team, ...(yield* farmForecastTask(team, settings, trials, (_, done) => work(2, index * trials + done, finalists.size * trials)))});
  }
  finals.sort(byResult);
  const incumbent = finals.find(({team}) => team === current);
  const top = finals.find(({team}) => team !== current || canUseCurrent);
  const keepCurrent = Boolean(canUseCurrent && incumbent && compareBattleSuccess(top, incumbent) >= 0);
  const view = (result) => result ? {...result, team: result.team.map(({rosterIndex: id, level}) => ({id, level}))} : null;
  return {best: view(keepCurrent ? incumbent : top), current: view(incumbent), keepCurrent,
    compared: finals.length, trials, bouts: bouts.map(({name}) => name)};
}
