"use strict";

function eliteCombatant(mon, stats, hp, fallbackMoves = []) {
  const learned = (eliteRulesData.learned[mon.id] ?? []).filter(([level]) => level <= mon.level);
  const allowed = learned.filter(([, key]) => !mon.bannedMoves?.includes(key));
  const selected = (allowed.some(([, key]) => eliteRulesData.moves[key].power) ? allowed : learned)
    .map(([, key]) => eliteRulesData.moves[key]);
  const moves = selected.length ? selected : fallbackMoves.map(([type, stat, power, accuracy]) =>
    ({type, stat, power, accuracy})).filter((move) => move.power > 0);
  return {
    stats, maxHp: hp, level: mon.level, types: mon.profile.types,
    aura: mon.shiny ? 1 : Math.max(1, (mon.auraLevel ?? mon.level) / 100 * 1.15 ** mon.rank),
    attacks: [...new Set(moves.filter((move) => move.power))],
    supports: [...new Set(moves.filter((move) => !move.power))].reverse(),
  };
}

function makeEliteBattle(boss, zone, tier, night, options) {
  const arena = eliteRulesData.zones[zone];
  const burst = eliteRulesData.moves[options.burst ?? arena?.burst];
  const counter = eliteRulesData.moves[options.counter ?? arena?.counter];
  const weather = options.weather ?? eliteRulesData.weather[arena?.weather];
  // v0.6.40 Arceus elite/chroma (3 types): Ar() shuffles the three plate forms per
  // battle; oe()/Hr() switch the boss type when its HP reaches the 2/3 and 1/3 lines and
  // je() clamps damage to that line so one hit never crosses a phase boundary.
  const trioUnits = Array.isArray(options.trio) && options.trio.length === 3
    ? options.trio.map(({id, type}) => {
        const unit = eliteCombatant({id, profile: {types: [type]}, level: boss.level, rank: 0, shiny: false}, boss.stats, boss.maxHp);
        return unit.attacks.length ? unit : null;
      }).filter(Boolean) : null;
  const trio = trioUnits && trioUnits.length === options.trio.length ? trioUnits : null;
  const stabMovesFor = (() => {
    const cache = new WeakMap();
    return (unit) => {
      let list = cache.get(unit);
      if (!list) cache.set(unit, list = unit.attacks.filter((move) => unit.types.includes(move.type))
        .sort((a, b) => a.power - b.power));
      return list;
    };
  })();
  const burstFor = (unit) => {
    if (!burst) return null;
    if (trio && unit) {
      // The normal-type plate has no "judgment-normal" move; the game falls back to "judgment".
      const judgment = eliteRulesData.moves["judgment-" + unit.types[0]] ??
        (unit.types[0] === "normal" ? eliteRulesData.moves.judgment : null) ?? burst;
      if (judgment) return judgment;
    }
    return burst;
  };
  const statusResist = statusData.eliteResist[tier] ?? 1;
  const divisor = statusData.eliteDivisor[tier] ?? statusData.defaultDivisor;
  const lockStatuses = ["sleep", "freeze", "paralysis"];
  const fallback = {power: 50, stat: "atk", accuracy: 1 - .2 * 10 / 110};
  const weatherFactor = (type) => (weather?.[type] ?? 1) * (night ? eliteRulesData.night?.[type] ?? 1 : 1);
  const effectiveness = (move, unit) => move.type ? matchup(move.type, unit.types) : 1;
  const allowedStatus = (move, target) => move?.status && (move.status === "confusion" ? !target.confusion : !target.status) &&
    (!(target.lockCooldown > 0) || !["sleep", "freeze"].includes(move.status)) &&
    canApplyStatus(move.status, move.type, target.unit.types);

  const moveKeys = new Map(Object.entries(eliteRulesData.moves).map(([key, move]) => [move, key]));
  function damageFor(move, attacker, defender, hitPower = move.power, selecting = false) {
    const key = moveKeys.get(move);
    if (conditionalHpPower[key] || conditionalStatusPower[key]) {
      const effects = {attacker: attacker.status, defender: defender.status,
        attackerHp: attacker.hp, attackerMaxHp: attacker.unit.maxHp, defenderHp: defender.hp, defenderMaxHp: defender.unit.maxHp};
      hitPower *= selecting && conditionalStatusPower[key]?.cure ? 1 : conditionalPowerScale(key, move.power, effects);
    }
    const physical = move.stat === "atk";
    const reducedAttack = attacker.status === (physical ? "burn" : "poison");
    const reducedDefense = defender.status === (physical ? "sleep" : "freeze");
    const attackStat = attacker.unit.stats[move.stat] * (reducedAttack ? .75 : 1);
    const defenseStat = defender.unit.stats[physical ? "def" : "spd"] * (reducedDefense ? .75 : 1);
    const stab = attacker.unit.types.includes(move.type) ? 1.5 : 1;
    const base = (2 * attacker.unit.level / 5 + 2) * hitPower * attackStat / Math.max(1, defenseStat) / 50 + 2;
    return base * stab * Math.min(4, effectiveness(move, defender.unit)) * weatherFactor(move.type);
  }

  function bestMove(attacker, defenders) {
    let best = fallback;
    let value = 0;
    for (const move of attacker.unit.attacks) {
      const score = defenders.reduce((sum, target) => sum + damageFor(move, attacker, target, move.power, true), 0) * move.accuracy;
      if (score > value) {
        best = move;
        value = score;
      }
    }
    return best;
  }

  const matchups = new WeakMap();
  const dynamicMoveUnits = new WeakMap();
  function pairMove(attacker, target) {
    if (!dynamicMoveUnits.has(attacker.unit)) dynamicMoveUnits.set(attacker.unit,
      attacker.unit.attacks.some(move => conditionalHpPower[moveKeys.get(move)] || conditionalStatusPower[moveKeys.get(move)]?.half));
    if (dynamicMoveUnits.get(attacker.unit)) return bestMove(attacker, [target]);
    let defenders = matchups.get(attacker.unit);
    if (!defenders) matchups.set(attacker.unit, defenders = new WeakMap());
    let states = defenders.get(target.unit);
    if (!states) defenders.set(target.unit, states = new Map());
    const key = `${attacker.status ?? ""}:${target.status ?? ""}`;
    if (!states.has(key)) states.set(key, bestMove(attacker, [target]));
    return states.get(key);
  }

  const ripostes = new WeakMap();
  function counterMove(foe, target) {
    if (counter && effectiveness(counter, target.unit)) return counter;
    const main = pairMove(foe, target);
    let cache = ripostes.get(target.unit);
    if (!cache) ripostes.set(target.unit, cache = new Map());
    if (!cache.has(main)) {
      const matches = counter || options.alternateCounter ? [] : stabMovesFor(foe.unit).filter((move) => effectiveness(move, target.unit));
      const alternate = foe.unit.attacks.filter((move) => move !== main && effectiveness(move, target.unit))
        .sort((a, b) => Number(foe.unit.types.includes(a.type)) - Number(foe.unit.types.includes(b.type)) || a.power - b.power)[0];
      cache.set(main, matches[Math.floor((matches.length - 1) / 2)] ?? alternate ?? main);
    }
    return cache.get(main);
  }

  function* runTask(team, count, report, auraContext = null, diagnostic = null) {
    // Live app.js (v0.6.311) aura rules:
    //  - legendary zone / mega chapter raid: power x aura^2, HP x aura (LEGEND_ZONE.AURA = 1)
    //  - daily shiny raid (f.raid): HP x raid aura ONLY, power is f.power (no aura^2);
    //    raid aura = average of the own raid mons, allies count as 1 each (Raids.team()).
    const auraMode = auraContext?.mode ?? options.aura;
    let aura = 1;
    if (auraMode === "hp") {
      const ownCount = Math.max(0, Math.min(team.length, auraContext?.own ?? options.auraOwn ?? team.length));
      const allyCount = Math.max(0, auraContext?.allies ?? team.length - ownCount);
      const total = ownCount + allyCount;
      if (total) aura = (team.slice(0, ownCount).reduce((sum, member) => sum + member.aura, 0) + allyCount) / total;
    } else if (auraMode) {
      aura = team.reduce((sum, member) => sum + member.aura, 0) / Math.max(1, team.length);
    }
    const bossPower = auraMode === "hp" ? options.power : options.power * aura ** 2;
    const enemy = auraMode ? {...boss, maxHp: Math.floor(boss.maxHp * aura)} : boss;
    // v0.6.354: a.CONFIG.LEGEND_ZONE.RAGE_TEAM adds TEAM_SIZE / max(1, min(TEAM_SIZE, alive allies))
    // on each damaging ally hit — fainted Pokémon no longer count (previously the brought count).
    let wins = 0, winningActions = 0, losingActions = 0, totalDamage = 0;
    for (let trial = 0; trial < count; trial++) {
      yield;
      const random = dice((trial + 1) * 362436069 + 20261209);
      const newFighter = (unit) => ({unit, hp: unit.maxHp, status: null, duration: 0, bit: 0, resistance: 0, lockCooldown: 0, confusion: 0, missed: false});
      const foe = newFighter(enemy);
      // Fisher–Yates over the three plate forms, same as the live battle start.
      const phaseOrder = trio ? (() => {
        const order = trio.slice();
        for (let i = order.length - 1; i > 0; i--) {
          const j = Math.floor(random() * (i + 1));
          [order[i], order[j]] = [order[j], order[i]];
        }
        return order;
      })() : null;
      if (phaseOrder) { foe.unit = phaseOrder[0]; foe.phase = 0; }
      // Hr(R): HP floor of the current phase (0 on the last phase).
      const phaseGuard = (fighter) => phaseOrder && fighter.phase < phaseOrder.length - 1
        ? Math.max(1, Math.round(enemy.maxHp * (1 - (fighter.phase + 1) / phaseOrder.length))) : 0;
      // je() clamps the hit to Hr; oe() then morphs to the next form when the line is reached.
      const loseHp = (fighter, amount) => {
        if (fighter !== foe || !phaseOrder) { fighter.hp -= amount; return; }
        fighter.hp = Math.max(phaseGuard(fighter), fighter.hp - amount);
        while (fighter.hp > 0 && fighter.phase < phaseOrder.length - 1 && fighter.hp <= phaseGuard(fighter)) {
          fighter.phase++;
          fighter.unit = phaseOrder[fighter.phase];
        }
      };
      const party = team.map(newFighter);
      let charge = 0, rounds = 0, actions = 0, quietRounds = 0, activity = false;
      const trace = diagnostic && trial === 0 ? [] : null;
      const slot = fighter => fighter === foe ? 0 : party.indexOf(fighter) + 1;
      const logHit = (attacker, defender, move, scale, damage, outcome) => {
        if (!trace) return;
        if (trace.length >= 500) { diagnostic.truncated = true; return; }
        trace.push({round:rounds, action:actions, from:slot(attacker), to:slot(defender),
          move:Object.keys(eliteRulesData.moves).find(key => eliteRulesData.moves[key] === move) ?? null,
          type:move.type ?? null, power:move.power, scale, damage, outcome, hpAfter:Math.max(0,defender.hp)});
      };
      const living = () => party.filter(({hp}) => hp > 0);
      const pick = (alive) => alive[Math.floor(random() * alive.length)];
      const clear = (fighter) => {
        if (fighter === foe && (fighter.status === "sleep" || fighter.status === "freeze")) fighter.lockCooldown = 3;
        fighter.status = null;
      };
      function inflict(move, target) {
        if (move.status === "tri") {
          const status = ["burn", "paralysis", "freeze"][Math.floor(random() * 3)];
          move = {...move, status};
        }
        if (!allowedStatus(move, target)) return;
        const lock = lockStatuses.includes(move.status);
        const chance = move.chance * (target === foe ? statusResist : 1) *
          (lock ? Math.max(.25, .6 ** target.resistance) : 1);
        if (random() >= chance) return;
        activity = true;
        if (move.status === "confusion") {
          target.confusion = 2 + Math.floor(random() * 4);
          return;
        }
        target.status = move.status;
        target.bit = 0;
        if (lock) target.resistance++;
        const fatigue = Math.max(0, target.resistance - 1);
        const bossLock = Math.max(1, 2 - fatigue);
        const paralysis = target === foe ? Math.max(1, 3 - fatigue) : 3;
        target.duration = {paralysis, sleep: 1 + Math.floor(random() * (target === foe ? bossLock : 3)),
          freeze: target === foe ? bossLock : Infinity,
          burn: target === foe ? 4 : 5, poison: target === foe ? 4 : 5}[target.status];
      }
      function strike(attacker, defender, move, scale, applyStatus) {
        const missed = attacker.missed;
        attacker.missed = false;
        if (!missed && random() >= move.accuracy) {
          attacker.missed = true;
          if (trace) logHit(attacker, defender, move, scale, 0, "miss");
          return 0;
        }
        if (!effectiveness(move, defender.unit)) {
          if (trace) logHit(attacker, defender, move, scale, 0, "immune");
          return 0;
        }
        let power = move.hits ?? [move.power];
        if (power === "2-5") {
          let roll = random();
          const odds = eliteRulesData.multiHitOdds;
          let hits = 2;
          while (hits < 5 && (roll -= odds[hits - 2]) > 0) hits++;
          power = Array(hits).fill(move.hitPower);
        } else if (Number.isInteger(power)) {
          power = Array(power).fill(move.hitPower);
        }
        let dealt = 0;
        for (const part of power) {
          const crit = random() < 1 / 24 ? 1.5 : 1;
          const spread = .85 + random() * .15;
          const base = damageFor(move, attacker, defender, part);
          const level = 1.06 ** (attacker.unit.level - defender.unit.level);
          const hit = Math.max(1, Math.round(Math.max(1, Math.floor(base * level * crit * spread)) * scale));
          const before = defender.hp;
          loseHp(defender, hit);
          dealt += defender === foe && phaseOrder ? Math.max(0, before - defender.hp) : hit;
          if (defender.hp <= 0) break;
        }
        activity = true;
        const rule = conditionalStatusPower[moveKeys.get(move)];
        if (dealt && defender.hp > 0 && rule?.cure && rule.foe.includes(defender.status)) {
          defender.bit = 0;
          clear(defender);
        }
        if (applyStatus && defender.hp > 0) {
          if (defender.status === "freeze" && move.type === "fire") clear(defender);
          inflict(move, defender);
        }
        if (trace) logHit(attacker, defender, move, scale, dealt, "hit");
        return dealt;
      }
      function canAct(fighter) {
        switch (fighter.status) {
          case "paralysis":
            // Live game Bn(): bit++ on every turn, independent of the full-paralysis skip.
            fighter.bit++;
            if (random() < .25) return false;
            break;
          case "sleep":
          case "freeze":
            if (fighter.duration-- > 0 && (fighter.status === "sleep" || random() >= .2)) return false;
            clear(fighter);
            break;
        }
        if (fighter.confusion > 0 && --fighter.confusion > 0 && random() < .33) {
          const {stats, level} = fighter.unit;
          loseHp(fighter, Math.max(1, Math.floor((2 * level / 5 + 2) * 40 * stats.atk / stats.def / 50 + 2)));
          activity = true;
          return false;
        }
        return true;
      }
      function tick(fighter) {
        if (fighter.status === "burn" || fighter.status === "poison") {
          loseHp(fighter, Math.max(1, Math.floor(fighter.unit.maxHp / (fighter === foe ? divisor : 8))));
          activity = true;
          if (--fighter.duration <= 0) clear(fighter);
        } else if (fighter.status === "paralysis") {
          // Live game Mo(): compare the turn counter with the cap (stCap ?? 3) only on a turn
          // the fighter could act; duration holds that cap for paralysis.
          if (fighter.bit >= fighter.duration) clear(fighter);
        }
      }
      function turn(attacker, target) {
        const best = pairMove(attacker, target);
        const scale = attacker === foe ? bossPower * (options.wild ? .85 : 1) : 1;
        const level = 1.06 ** (attacker.unit.level - target.unit.level);
        let finisher = null;
        for (const move of attacker.unit.attacks) {
          if (!effectiveness(move, target.unit)) continue;
          const minPower = move.hits === "2-5" ? move.hitPower * 2 : move.power;
          const minimum = Math.max(1, Math.round(Math.max(1,
            Math.floor(damageFor(move, attacker, target, minPower) * level * .85)) * scale));
          if (minimum >= target.hp && (!finisher || move.accuracy > finisher.accuracy ||
              (move.accuracy === finisher.accuracy && move.power > finisher.power))) finisher = move;
        }
        if (finisher) return strike(attacker, target, finisher, scale, true);
        const support = attacker.unit.supports.find((move) => allowedStatus(move, target));
        if (support && (best === fallback || random() < eliteRulesData.supportChance)) {
          inflict(support, target);
          return 0;
        }
        return strike(attacker, target, best, scale, true);
      }
      function retaliation() {
        if (foe.status === "sleep" || foe.status === "freeze" ||
            (foe.status === "paralysis" && random() < .2)) return;
        const alive = living();
        if (!alive.length) return;
        charge += 6 / Math.max(1, Math.min(6, alive.length));
        if (charge >= 8 - 1e-9) {
          charge = 0;
          const shared = bestMove(foe, alive);
          const burstMove = burstFor(foe.unit);
          for (const target of alive) {
            const move = burstMove ? (effectiveness(burstMove, target.unit) ? burstMove : pairMove(foe, target)) : shared;
            strike(foe, target, move, bossPower, false);
          }
          return;
        }
        const target = pick(alive);
        const move = counterMove(foe, target);
        strike(foe, target, move, .3 * bossPower, false);
      }
      while (rounds < 200 && quietRounds < 8 && foe.hp > 0 && living().length) {
        rounds++;
        activity = false;
        if (foe.lockCooldown > 0) foe.lockCooldown--;
        const speed = ({unit, status}) => unit.stats.spe * (status === "paralysis" ? .25 : 1);
        const order = [...living(), foe].map((unit) => [unit, random()])
          .sort(([a, tieA], [b, tieB]) => speed(b) - speed(a) || tieA - tieB);
        for (const [actor] of order) {
          if (foe.hp <= 0 || !living().length) break;
          if (actor.hp <= 0) continue;
          actions++;
          const target = actor === foe ? pick(living()) : foe;
          const acted = canAct(actor);
          const hit = acted && turn(actor, target);
          // Live game v0.6.331: Mo() is a separate comma-expression after the
          // skip-gated attack, so status ticks run even when Bn() skips the action,
          // provided the actor is alive and the battle has not ended.
          if (actor.hp > 0 && foe.hp > 0 && (actor !== foe || living().length)) tick(actor);
          if (actor !== foe && hit && foe.hp > 0) retaliation();
        }
        quietRounds = activity ? 0 : quietRounds + 1;
      }
      const endedByLimit = rounds >= 200 || quietRounds >= 8;
      const wonOnStall = !tier && endedByLimit && living().length > 0 &&
        party.reduce((sum, fighter) => sum + Math.max(0, fighter.hp), 0) /
        party.reduce((sum, fighter) => sum + fighter.unit.maxHp, 0) > foe.hp / enemy.maxHp;
      if (trace) Object.assign(diagnostic, {sample:1, seed:362436069 + 20261209,
        rounds, actions, won:foe.hp <= 0 || wonOnStall, bossPower, aura,
        bossHp:enemy.maxHp, bossHpRemaining:Math.max(0,foe.hp),
        survivors:party.map((fighter,index)=>({slot:index+1, hp:Math.max(0,fighter.hp), maxHp:fighter.unit.maxHp, status:fighter.status})),
        hits:trace});
      if (foe.hp <= 0 || wonOnStall) {
        wins++;
        winningActions += actions;
      } else losingActions += actions;
      totalDamage += Math.min(1, (enemy.maxHp - foe.hp) / enemy.maxHp);
      if (report && ((trial + 1) % 500 === 0 || trial + 1 === count)) report(trial + 1, count);
    }
    return {...raidResult(wins, winningActions, losingActions, totalDamage, count), bossHp: enemy.maxHp};
  }
  const run = (...args) => {
    const task = runTask(...args);
    let step = task.next();
    while (!step.done) step = task.next();
    return step.value;
  };
  run.task = runTask;
  return run;
}
