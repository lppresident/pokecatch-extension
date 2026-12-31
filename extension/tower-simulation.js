"use strict";

const towerHorizon = 500;

function towerRandom(key) {
  let hash = 2166136261;
  for (const char of key) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  let seed = (hash >>> 0) % 2147483647 || 1;
  return () => (seed = seed * 16807 % 2147483647) / 2147483647;
}

function towerShuffle(list, random) {
  const copy = list.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function towerFloor(floor, week) {
  const rules = towerData.rules;
  const group = Math.floor((floor - 1) / rules.THEME_FLOORS);
  const types = towerShuffle(towerData.types, towerRandom(week + "|" + Math.floor(group / 9)))
    .slice(2 * (group % 9), 2 * (group % 9) + 2);
  const boss = floor % rules.BOSS_EVERY === 0;
  const level = Math.min(rules.LEVEL_MAX, Math.floor(rules.LEVEL_START + (floor - 1) * rules.LEVEL_STEP));
  const pool = towerData.pool.filter(([, speciesTypes]) => speciesTypes.some(type => types.includes(type)));
  const eligible = boss ? pool.sort((a, b) => b[2] - a[2]).slice(0, rules.BOSS_TOP) : pool;
  const enemies = towerShuffle(eligible, towerRandom(week + "|floor|" + floor)).slice(0, rules.SIZE);
  const {CURVE, BOSS, OVER_PT} = rules.RANKS;
  const next = CURVE.findIndex(([end]) => end >= floor);
  let points = 0;
  if (next !== 0) {
    const index = next < 0 ? CURVE.length - 1 : next;
    const [fromFloor, fromRank] = CURVE[index - 1];
    const [toFloor, toRank] = CURVE[index];
    points = Math.floor(fromRank + (floor - fromFloor) * (toRank - fromRank) / (toFloor - fromFloor)) + (boss ? BOSS : 0);
  }
  const ranks = Math.min(points, enemies.length * 5);
  const enemyLevel = Math.min(rules.LEVEL_MAX, level + (boss ? rules.BOSS_LEVEL : 0));
  // v0.6.40 CONFIG.TOWER.SHINY: from 201/211/221 the first 1/2/3 team slots are shiny
  // (app.js E(): qn = SHINY.FLOORS.filter(f => floor >= f).length), carrying the 4th tuple
  // value sb = SHINY.STAT (the client turns it into shiny:true + sb, +15% stats).
  const shinyCount = (rules.SHINY?.FLOORS ?? []).filter(from => floor >= from).length;
  return {level, types, boss, statMult: 1 + OVER_PT * (points - ranks), team: enemies.map(([id], i) => {
    const rank = Math.floor(ranks / enemies.length) + Number(i < ranks % enemies.length);
    return i < shinyCount ? [id, enemyLevel, rank, rules.SHINY.STAT] : [id, enemyLevel, rank];
  })};
}

function towerEligibleIndices(army, hp, level) {
  const preferred = [], reserve = [];
  const margin = towerData.rules.MARGIN;
  for (let i = 0; i < army.length; i++) {
    if (hp[i] <= 0 || army[i].mon.level < level - margin) continue;
    (army[i].mon.level <= level + margin ? preferred : reserve).push(i);
  }
  return preferred.concat(reserve).slice(0, 6);
}

function towerArmy(roster) {
  const ranked = roster.map(mon => {
    const unit = fighter(mon);
    const strength = Object.values(unit.stats).reduce((sum, stat) => sum + stat, 0);
    return {mon, unit, strength};
  }).sort((a, b) => b.strength - a.strength);
  const arceusForms = [...new Set(roster.filter(mon => towerData.single[mon.id] === 493 && gameData.dex[mon.id])
    .map(mon => mon.id))].sort((a, b) => a - b);
  const used = new Set();
  return ranked.filter(({mon}) => {
    const species = towerData.single[mon.id] ?? mon.id;
    if (used.has(species)) return false;
    used.add(species);
    return true;
  }).map(entry => {
    // The chosen Arceus keeps its original level, rank, shiny bonus and taste.
    // Only its form/profile changes; weaker owned forms unlock alternate types.
    if (towerData.single[entry.mon.id] === 493 && arceusForms.length > 1) {
      entry.forms = new Map(arceusForms.map(id => [id, id === entry.mon.id ? entry.unit :
        fighter({...entry.mon, id, profile: gameData.dex[id]})]));
    }
    return entry;
  });
}

// Native tower form selection runs independently of the auto-switch setting.
function towerChooseForm(forms, current, foes, score) {
  if (!forms || !foes.length) return current;
  const value = id => foes.reduce((sum, foe) => sum + score(id, foe), 0) / foes.length;
  let best = current, bestScore = value(current) + .05;
  for (const id of forms.keys()) {
    if (id === current) continue;
    const next = value(id);
    if (next > bestScore) { best = id; bestScore = next; }
  }
  return best;
}

// Status rules from the live PokeCatch client v0.6.32 (build 84d26a2ecc). Battle Tower floors
// are ordinary trainer battles (a.Tower.floorNode → kind "trainer", tower: floor) with no boss
// flags, so they use a.STATUS + the generic battle loop: STATUS_FX (STAT / DOT_TURNS 5 /
// PARA_TURNS 3), STATUS_MOVE_CHANCE .3, STATUS_RESIST (.6 step, .25 floor, sleep/freeze/
// paralysis only), FULL_PARA_CHANCE .25, THAW_CHANCE .2, CONFUSION_SELF_HIT .33 and
// STATUS.immune (electric blocks paralysis, steel/poison block poison, fire burn, ice freeze).
const towerStatusRules = Object.freeze({
  stat: {burn: ["atk", .75], poison: ["spa", .75], sleep: ["def", .75], freeze: ["spd", .75]},
  dotTurns: 5,
  paraTurns: 3,
  paraSpeed: .25,
  dotDivisor: 8,
  moveChance: .3,
  resistStep: .6,
  resistFloor: .25,
  resistOn: ["sleep", "freeze", "paralysis"],
  fullParaChance: .25,
  thawChance: .2,
  confusionSelfHit: .33,
  selfHitPower: 40,
  tri: ["burn", "paralysis", "freeze"],
});

const towerFreshStatus = () => ({effect: null, bit: 0, sleep: 0, confused: 0});
let towerStatusMoveIndex = null;

// towerData.status.moves: [effect, capped chance %, status-move accuracy %, move type].
// Damaging moves use the capped secondary-effect chance (STATUS.MOVES chance, capped by
// capOf: status/signature 75, damaging 30); power-0 status moves use the capped accuracy
// (nr(): min(MOVES.acc, capOf)) as their success chance.
function towerStatusMove(key) {
  if (!towerStatusMoveIndex) {
    towerStatusMoveIndex = Object.fromEntries(Object.entries(towerData.status.moves).map(([moveKey, entry]) =>
      [moveKey, {key: moveKey, effect: entry[0], chance: entry[1], accuracy: entry[2], type: entry[3]}]));
  }
  return towerStatusMoveIndex[key] ?? null;
}

function towerStatusBlocked(effect, types) {
  return (towerData.status.immune[effect] ?? []).some(type => types.includes(type));
}

function towerCanApplyStatus(effect, moveType, types) {
  return !towerStatusBlocked(effect, types) && matchup(moveType, types) > 0;
}

// STATUS_FX.STAT: only atk (burn) and spa (poison) for the attacker, def (sleep) and
// spd (freeze) for the defender — matching en(mon, stat) in On()/Bt().
function towerStatusStat(effect, stat) {
  const entry = towerStatusRules.stat[effect];
  return entry && entry[0] === stat ? entry[1] : 1;
}

function towerSpeed(state) {
  return state?.effect === "paralysis" ? towerStatusRules.paraSpeed : 1;
}

// STATUS.canGet(): confusion only checks confused; other statuses need no active status and no immune type.
function towerCanGet(state, effect, types) {
  if (effect === "confusion") return !(state && state.confused > 0);
  if (state && state.effect) return false;
  return !towerStatusBlocked(effect, types);
}

function towerInflict(state, effect, random) {
  if (effect === "confusion") {
    state.confused = 2 + Math.floor(random() * 4);
    return;
  }
  state.effect = effect;
  state.bit = 0;
  if (effect === "sleep") state.sleep = 1 + Math.floor(random() * 3);
}

// Cs()/dn(): sleep, freeze and paralysis share the target's battle-scoped resistance count.
function towerResistFactor(resist, key, effect) {
  if (!towerStatusRules.resistOn.includes(effect)) return 1;
  return Math.max(towerStatusRules.resistFloor, towerStatusRules.resistStep ** (resist.get(key) ?? 0));
}

function towerResistRecord(resist, key, effect) {
  if (!towerStatusRules.resistOn.includes(effect)) return;
  resist.set(key, (resist.get(key) ?? 0) + 1);
}

// nr() in app.js: walk learnOf(attacker) in learn order and keep the last learned power-0
// status move usable at this level. towerData.status.learned is built from the live
// POKEDEX learn sets (pre-evolutions included); the client's runtime re-levelling of
// learnAll is approximated with the listed learn levels.
const towerStatusMoveCache = new WeakMap();
function towerStatusMoveList(unit) {
  let list = towerStatusMoveCache.get(unit);
  if (!list) {
    const learned = unit.id == null ? [] : towerData.status.learned[unit.id] ?? [];
    list = learned.filter(([level, key]) => level <= unit.level && !unit.bannedMoves?.includes(key))
      .map(([, key]) => towerStatusMove(key)).filter(Boolean);
    towerStatusMoveCache.set(unit, list);
  }
  return list;
}

function towerSupportMove(unit, target, targetState) {
  const list = towerStatusMoveList(unit);
  for (let index = list.length - 1; index >= 0; index--) {
    const move = list[index];
    if (towerCanGet(targetState, move.effect, target.types) && matchup(move.type, target.types) > 0) return move;
  }
  return null;
}

// ko() in app.js: sleep/freeze/paralysis turn checks, then confusion countdown/self-hit.
function towerBeforeMove(actor, random) {
  const state = actor.state;
  if (state.effect === "sleep") {
    if (state.sleep > 0) { state.sleep--; return true; }
    state.effect = null;
  } else if (state.effect === "freeze") {
    if (random() >= towerStatusRules.thawChance) return true;
    state.effect = null;
  } else if (state.effect === "paralysis") {
    state.bit++;
    if (random() < towerStatusRules.fullParaChance) return true;
  }
  if (state.confused > 0) {
    state.confused--;
    if (state.confused <= 0) state.confused = 0;
    else if (random() < towerStatusRules.confusionSelfHit) {
      const stats = actor.unit.stats;
      actor.hp -= Math.max(1, Math.floor((2 * actor.unit.level / 5 + 2) * towerStatusRules.selfHitPower *
        stats.atk / stats.def / 50 + 2));
      return true;
    }
  }
  return false;
}

// cr() in app.js: paralysis ends after PARA_TURNS own turns; burn/poison deal 1/8 max HP for DOT_TURNS turns.
function towerAfterMove(actor) {
  const state = actor.state;
  if (state.effect === "paralysis") {
    if (state.bit >= towerStatusRules.paraTurns) { state.effect = null; state.bit = 0; }
    return false;
  }
  if (state.effect !== "burn" && state.effect !== "poison") return false;
  actor.hp -= Math.max(1, Math.floor(actor.unit.hp / towerStatusRules.dotDivisor));
  state.bit++;
  if (state.bit >= towerStatusRules.dotTurns && actor.hp > 0) { state.effect = null; state.bit = 0; }
  return true;
}

// Sr()/Dr() in app.js: a guaranteed KO (minimum roll ≥ target HP) skips the status-move branch;
// otherwise a usable power-0 status move is used with STATUS_MOVE_CHANCE (or always when the
// best move is typeless struggle); otherwise the damaging move hits, may thaw a frozen target
// and rolls its secondary status (tri-attack picks burn/paralysis/freeze first).
function towerAct(actor, target, hit, resist, random) {
  if (hasConditionalMoves(actor.unit)) {
    hit = bestAttack(actor.unit, target.unit, hit.levelScale ?? 1, currentCombatEffects(actor, target));
  }
  hit = actualConditionalHit(actor, target, hit);
  const finisher = !hit.typeless && hit.damage > 0 && Math.max(1, Math.floor(hit.damage * .85)) >= target.hp;
  if (!finisher) {
    const support = towerSupportMove(actor.unit, target.unit, target.state);
    if (support && (hit.typeless || random() < towerStatusRules.moveChance)) {
      const factor = towerResistFactor(resist, target.key, support.effect);
      if (random() * 100 < support.accuracy * factor) {
        towerInflict(target.state, support.effect, random);
        towerResistRecord(resist, target.key, support.effect);
        return {damage: 0, inflicted: true};
      }
      return {damage: 0, inflicted: false};
    }
  }
  const dealt = damage(hit, random, null);
  if (!dealt) return {damage: 0, inflicted: false};
  target.hp = Math.max(0, target.hp - dealt);
  if (target.hp <= 0) return {damage: dealt, inflicted: false};
  if (target.state.effect === "freeze" && hit.type === "fire") {
    target.state.effect = null;
    target.state.sleep = 0;
    target.state.bit = 0;
  }
  conditionalCure(hit.key, target.state, target.hp, dealt);
  const effect = hit.status;
  if (effect) {
    const status = effect.effect === "tri"
      ? towerStatusRules.tri[Math.floor(random() * 3)] : effect.effect;
    if (random() * 100 < effect.chance * towerResistFactor(resist, target.key, status) &&
        towerCanGet(target.state, status, target.unit.types)) {
      towerInflict(target.state, status, random);
      towerResistRecord(resist, target.key, status);
      return {damage: dealt, inflicted: true};
    }
  }
  return {damage: dealt, inflicted: false};
}

function towerPairStatusKey(state) {
  switch (state.effect) {
    case "burn": return "b";
    case "poison": return "p";
    case "sleep": return "s";
    case "freeze": return "f";
    default: return "";
  }
}

function towerBenchmarks(roster, screen, count, report) {
  const task = towerBenchmarksTask(roster, screen, count, report);
  let step = task.next();
  while (!step.done) step = task.next();
  return step.value;
}
// Cooperative task for the Safari inline fallback (yield = repaint/cancel point).
function* towerBenchmarksTask(roster, {week, autoSwitch}, count, report) {
  const army = towerArmy(roster);
  const finished = [];
  const floorCache = new Map();
  function getFloor(floor) {
    if (floorCache.has(floor)) return floorCache.get(floor);
    const definition = towerFloor(floor, week);
    const enemies = definition.team.map(([id, level, rank, shinyStat]) => {
      // The 4th tuple value marks a shiny opponent with an sb% stat bonus (app.js: shiny:!0,
      // sb:Jo → (1 + sb/100)), on top of the floor statMult and rank multiplier.
      const unit = fighter({id, level, rank, profile: gameData.dex[id], statMult: definition.statMult,
        ...(shinyStat ? {shiny: true, shinyBonus: shinyStat / 100} : {})});
      return {unit, pairs: new Map()};
    });
    const cached = {...definition, enemies};
    floorCache.set(floor, cached);
    return cached;
  }
  for (let trial = 0; trial < count && army.length; trial++) {
    if (trial % 5 === 0) report(0, trial, count);
    yield;
    const random = dice((trial + 1) * 130363);
    const hp = army.map(({unit}) => unit.hp);
    // Ally statuses follow the run like HP (healTeam() is skipped inside the tower) and are
    // cleared only when the run ends; each trial is one run.
    const allyStates = army.map(() => towerFreshStatus());
    const activeForms = army.map(({mon}) => mon.id);
    const playerUnit = i => army[i].forms?.get(activeForms[i]) ?? army[i].unit;
    let floor = 1;
    for (; floor <= towerHorizon; floor++) {
      // One long tower run can exceed a slice; pause at each floor.
      yield;
      const {level, enemies} = getFloor(floor);
      const foeHp = enemies.map(({unit}) => unit.hp);
      const foeStates = enemies.map(() => towerFreshStatus());
      // Every tower floor is a fresh trainer battle: the STATUS_RESIST counts reset, enemy
      // statuses start empty and confusion is cleared on every team member (Nt()).
      const resist = new Map();
      for (const state of allyStates) state.confused = 0;
      const slots = random() < .3 ? 2 : 1;
      function pair(enemy, ally, form = activeForms[ally]) {
        const {unit, pairs} = enemies[enemy];
        const allyState = allyStates[ally], foeState = foeStates[enemy];
        const allyKey = towerPairStatusKey(allyState), foeKey = towerPairStatusKey(foeState);
        const key = ally + ":" + form + ":" + allyKey + foeKey;
        let entry = pairs.get(key);
        if (!entry) {
          const player = army[ally].forms?.get(form) ?? army[ally].unit;
          const active = allyKey || foeKey;
          const outgoing = bestAttack(player, unit, 1, active ? {attacker: allyState.effect, defender: foeState.effect} : null);
          const incoming = bestAttack(unit, player, .9, active ? {attacker: foeState.effect, defender: allyState.effect} : null);
          // xt() strips statuses before scoring the switch (app.js v0.6.34).
          let plain = pairs.get("~" + ally + ":" + form);
          if (!plain) {
            plain = switchPair(player, unit, active ? bestAttack(player, unit) : outgoing,
              bestAttack(unit, player));
            pairs.set("~" + ally + ":" + form, plain);
          }
          entry = {outgoing, incoming, score: plain.score, switchPair: plain};
          pairs.set(key, entry);
        }
        return entry;
      }
      let calm = 0;
      let active = [];
      for (let round = 0; round < 180 && calm < 8; round++) {
        const foes = enemies.flatMap((_, i) => foeHp[i] > 0 ? [i] : []).slice(0, slots);
        let allies = towerEligibleIndices(army, hp, level);
        if (!foes.length || !allies.length) break;
        for (const i of allies) {
          activeForms[i] = towerChooseForm(army[i].forms, activeForms[i], foes,
            (form, foe) => pair(foe, i, form).score);
          hp[i] = Math.min(hp[i], playerUnit(i).hp);
        }
        if (autoSwitch) {
          const score = i => switchScoreAll(foes.map(foe => pair(foe, i).switchPair));
          allies = rankSwitchCandidates(allies, score, active);
        }
        allies = allies.slice(0, slots);
        // Us(): an ally switched out of the field loses confusion; the rest keep status and HP.
        for (const i of active) if (!allies.includes(i)) allyStates[i].confused = 0;
        active = allies;
        const actors = [
          ...allies.map(i => ({i, ally: true, unit: playerUnit(i), state: allyStates[i], hp: hp[i], key: "a" + i})),
          ...foes.map(i => ({i, ally: false, unit: enemies[i].unit, state: foeStates[i], hp: foeHp[i], key: "e" + i})),
        ];
        // Cn(): speed sort, paralysis ×0.25; ties are random like the client.
        const turns = actors.map(actor => ({actor, speed: actor.unit.stats.spe * towerSpeed(actor.state), tie: random()}))
          .sort((a, b) => b.speed - a.speed || a.tie - b.tie);
        let activity = false;
        for (const {actor} of turns) {
          if (actor.hp <= 0) continue;
          const targets = actor.ally ? actors.filter(t => !t.ally && t.hp > 0) : actors.filter(t => t.ally && t.hp > 0);
          if (!targets.length) continue;
          const skipped = towerBeforeMove(actor, random);
          if (skipped && actor.hp <= 0) activity = true;
          if (!skipped && actor.hp > 0) {
            const target = actor.ally
              ? targets.reduce((best, t) => pair(t.i, actor.i).outgoing.damage / t.hp >
                  pair(best.i, actor.i).outgoing.damage / best.hp ? t : best)
              : targets[Math.floor(random() * targets.length)];
            const hit = actor.ally ? pair(target.i, actor.i).outgoing : pair(actor.i, target.i).incoming;
            const result = towerAct(actor, target, hit, resist, random);
            if (result.damage > 0 || result.inflicted) activity = true;
          }
          if (actor.hp > 0 && towerAfterMove(actor)) activity = true;
        }
        for (const actor of actors) {
          if (actor.ally) hp[actor.i] = Math.max(0, actor.hp); else foeHp[actor.i] = Math.max(0, actor.hp);
        }
        calm = activity ? 0 : calm + 1;
      }
      if (foeHp.some(value => value > 0)) break;
    }
    finished.push(floor - 1);
    yield;
  }
  finished.sort((a, b) => a - b);
  const first = towerEligibleIndices(army, army.map(({unit}) => unit.hp), towerData.rules.LEVEL_START).map(i => army[i].mon.rosterIndex);
  const at = p => finished[Math.floor((finished.length - 1) * p)] ?? 0;
  const mean = finished.reduce((sum, floor) => sum + floor, 0) / (finished.length || 1);
  const next = Math.min(towerHorizon, at(.5) + 1);
  return {mean, low: at(.1), median: at(.5), high: at(.9), total: army.length, first,
    week, limit: towerHorizon, ceilingHits: finished.filter(floor => floor === towerHorizon).length,
    milestones: [80, 100, 150, 165, 200].map(floor => ({floor, clears: finished.filter(n => n >= floor).length})),
    next: {floor: next, team: towerFloor(next, week).team}, trials: finished.length};
}
