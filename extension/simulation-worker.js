"use strict";

importScripts("game-data.js", "elite-data.js", "elite-threat.js", "status-data.js", "status-effects.js",
  "recommend.js", "raid-rules-data.js", "expedition-optimizer-data.js", "expedition-data.js", "expedition.js", "simulation-data.js", "elite-rules-data.js", "elite-battle.js", "elite-growth-data.js", "growth-guide.js", "farm-data.js", "farm-simulation.js",
  "daily-event-data.js", "daily-event-simulation.js", "farm-analysis.js", "expedition-loot.js", "tower-data.js", "tower-simulation.js",
  "dex-species-data.js", "shiny-dex-data.js", "shiny-trade-data.js", "shiny-trade-plan.js",
  "simulation-common.js", "sim-policy.js", "friend-lend.js", "elite-projection.js", "expedition-daily-plan.js");

let trials = finalSimulationTrials;
const modeledBattleActionSeconds = 2.8;

function raidResult(wins, winningActions, losingActions, totalDamage, count) {
  return {
    wins, trials: count,
    clearActions: wins ? winningActions / wins : null,
    clearSeconds: wins ? winningActions * modeledBattleActionSeconds / wins : null,
    lossSeconds: wins < count ? losingActions * modeledBattleActionSeconds / (count - wins) : null,
    damage: totalDamage / count,
  };
}

function compareBattleSuccess(a, b) {
  const timeA = a.clearSeconds ?? Infinity;
  const timeB = b.clearSeconds ?? Infinity;
  const winDifference = a.trials > 0 && b.trials > 0 && a.trials !== b.trials
    ? b.wins / b.trials - a.wins / a.trials : b.wins - a.wins;
  return winDifference || (timeA === timeB ? 0 : timeA - timeB);
}

// v0.4.85: cooperative tasks for the Safari inline fallback (see
// safariSimulationWorker in the Safari userscript). A task is a generator whose
// `yield` marks a point where the page thread may repaint or cancel. Native
// workers and sync callers pull the same steps in one pass with pkcDrainTask,
// so results and order stay identical.
function pkcDrainTask(task) {
  let step = task.next();
  while (!step.done) step = task.next();
  return step.value;
}

// Preserve custom synchronous battle callbacks used by callers/tests.
function* runRaidTask(run, ...args) {
  yield;
  return run.task ? yield* run.task(...args) : run(...args);
}
// Estimated work shares, not time guarantees. Final full-trial comparisons
// cost much more than the short previews; reserve work for assignment/results.
const expeditionSlotWeights = [.05, .15, .10, .70];
const expeditionDailyWeights = [.05, .15, .15, .65];
function expeditionWeightedProgress(phase, done, total, weights) {
  const fraction = total > 0 ? Math.max(0, Math.min(done / total, 1)) : 0;
  return weights.slice(0, phase).reduce((sum, weight) => sum + weight, 0) + (weights[phase] ?? 0) * fraction;
}
function searchProgress(stages, segment = 0, segments = 1, context = "", weights = null, range = null) {
  return (phase, done, total, detail, estimated) => {
    const fraction = total ? Math.min(done / total, 1) : 0;
    const local = Number.isFinite(estimated) ? estimated : weights
      ? expeditionWeightedProgress(phase, done, total, weights) : (phase + fraction) / stages.length;
    const overall = range ? range[0] + (range[1] - range[0]) * local : (segment + local) / segments;
    self.postMessage({searchProgress: {
      stage: [context, detail ?? stages[phase]].filter(Boolean).join(" · "),
      done, total, segment, segments, fraction: overall,
    }});
  };
}

function dice(seed) {
  let x = seed;
  return () => {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return (x >>> 0) / 4294967296;
  };
}

function fighter(mon, level100 = false, tier = null) {
  const rank = eliteEffectiveRank(mon.rank, tier);
  const combatant = {...mon, rank};
  const unit = expeditionFighter(combatant, level100);
  if (!unit.moves.length) {
    const learned = combatant.profile.learn.filter(([level, key]) => level <= unit.level && simulationData.moves[key]);
    const allowed = learned.filter(([, key]) => !combatant.bannedMoves?.includes(key));
    unit.moves = (allowed.length ? allowed : learned).map(([, key]) => simulationData.moves[key]);
  }
  if (tier) unit.hp = Math.floor(unit.stats.hp * Math.min(2.5, 1 + 1.5 * unit.level / 100));
  unit.hits = new Map();
  unit.id = combatant.id;
  unit.bannedMoves = combatant.bannedMoves;
  return unit;
}

const noHit = {damage: 0, accuracy: 1};

// v0.6.40 (app.89f6c77a6f.js): CONFIG.POWER_IF / CONFIG.POWER_HP — 조건부 위력 배율 Zn()/Qa().
//   POWER_IF: 조건(상대·자신 상태이상, 상대 HP 절반 이하)을 만족하면 위력 ×2.
//             객기(facade)는 fullAtk — 화상 공격력 ×0.75 를 2/0.75 로 상쇄해 순 ×2 가 된다.
//   POWER_HP: 분화·해수스파우팅 = max(1, 150×자신 HP 비율), 묵사발 = max(1, 120×상대 HP 비율),
//             바둥바둥·기사회생 = floor(48×자신 HP 비율) 구간표(20~200) ÷ 기준 위력 40.
//   배율은 기준 위력에 곱해 피해 공식에 넣고, 내림은 최종 피해에서 한 번만 한다.
//   effects 에 attackerHp·attackerMaxHp·defenderHp·defenderMaxHp 가 없으면 HP 비율은 1(가득 찬 HP)로 본다.
const conditionalStatusPower = Object.freeze({
  hex: {foe: ["burn", "poison", "paralysis", "sleep", "freeze"]},
  venoshock: {foe: ["poison"]},
  facade: {self: ["burn", "poison", "paralysis"], fullAtk: true},
  brine: {half: true},
  "wake-up-slap": {foe: ["sleep"], cure: true},
  "smelling-salts": {foe: ["paralysis"], cure: true},
});
const conditionalHpPower = Object.freeze({
  eruption: "attacker", "water-spout": "attacker", "crush-grip": "defender", flail: "low", reversal: "low",
});
const conditionalHpSteps = Object.freeze([[1, 200], [4, 150], [9, 100], [16, 80], [32, 40], [48, 20]]);

function conditionalHpRatio(hp, maxHp) {
  if (hp == null || !(maxHp > 0)) return 1;
  return Math.min(1, Math.max(0, hp / maxHp));
}

function conditionalPowerScale(key, power, effects) {
  const hpRule = conditionalHpPower[key];
  if (hpRule) {
    const base = Math.max(1, power);
    if (hpRule === "low") {
      const steps = Math.floor(48 * conditionalHpRatio(effects?.attackerHp, effects?.attackerMaxHp));
      const row = conditionalHpSteps.find(([limit]) => steps <= limit) ?? conditionalHpSteps[conditionalHpSteps.length - 1];
      return row[1] / base;
    }
    const ratio = hpRule === "defender"
      ? conditionalHpRatio(effects?.defenderHp, effects?.defenderMaxHp)
      : conditionalHpRatio(effects?.attackerHp, effects?.attackerMaxHp);
    return Math.max(1 / base, ratio);
  }
  const rule = conditionalStatusPower[key];
  if (!rule) return 1;
  const attacker = effects?.attacker ?? null, defender = effects?.defender ?? null;
  const active = rule.foe ? rule.foe.includes(defender)
    : rule.self ? rule.self.includes(attacker)
    : effects?.defenderHp != null && effects.defenderHp * 2 <= effects.defenderMaxHp;
  if (!active) return 1;
  return rule.fullAtk ? 2 / towerStatusStat(attacker, "atk") : 2;
}

// strike 때 현재 HP·상태로 배율을 다시 맞춘다: bestAttack 이 기준 상태로 계산해 둔 damage 에 대한 보정비.
function conditionalPowerRatio(hit, current, baseline) {
  const scale = conditionalPowerScale(hit.key, hit.power, current);
  const base = conditionalPowerScale(hit.key, hit.power, baseline);
  return base ? scale / base : scale;
}

// 잠깨움뺨치기(잠듦)·정신차리기(마비): 명중·피해가 있고 대상이 살아 있을 때만 상태를 푼다 (app.js ya()).
function conditionalCure(cureKey, targetState, targetHp, dealt) {
  const rule = conditionalStatusPower[cureKey];
  if (!rule?.cure || !dealt || targetHp <= 0 || !targetState?.effect || !rule.foe.includes(targetState.effect)) return false;
  targetState.effect = null;
  targetState.bit = 0;
  targetState.sleep = 0;
  return true;
}

// effects (optional): active statuses of the combatants, e.g. {attacker: "burn", defender: "sleep"}.
// The live client applies STATUS_FX.STAT (burn atk ×0.75, poison spa ×0.75, sleep def ×0.75,
// freeze spd ×0.75) inside the damage formula, so those stats are scaled before the roll.
// v0.6.40 의 조건부 위력 배율(POWER_IF/POWER_HP)도 여기서 기준 위력에 곱한다.
function attack(attacker, defender, move, effects = null, selecting = false) {
  const [type, category, power, accuracy, key] = move;
  const effectiveness = matchup(type, defender.types);
  if (!effectiveness) return noHit;
  const defenseStat = category === "atk" ? "def" : "spd";
  const attackStat = effects ? attacker.stats[category] * towerStatusStat(effects.attacker, category) : attacker.stats[category];
  const defense = effects ? defender.stats[defenseStat] * towerStatusStat(effects.defender, defenseStat) : defender.stats[defenseStat];
  const stab = attacker.types.includes(type) ? 1.5 : 1;
  const powerScale = selecting && conditionalStatusPower[key]?.cure ? 1 : conditionalPowerScale(key, power, effects);
  const base = (2 * attacker.level / 5 + 2) * power * powerScale * attackStat / Math.max(1, defense) / 50 + 2;
  const effect = towerStatusMove(key);
  const status = effect && towerCanApplyStatus(effect.effect, type, defender.types) ? effect : null;
  return {damage: base * stab * Math.min(4, effectiveness) * 1.06 ** (attacker.level - defender.level),
    accuracy, category, status, key, type, power, powerScale, stab, eff: Math.min(4, effectiveness), atk: attackStat, def: defense};
}

function bestAttack(attacker, defender, levelScale = 1, effects = null) {
  let best = noHit;
  let score = 0;
  for (const move of attacker.moves) {
    const power = attack(attacker, defender, move, effects, true);
    const expected = power.damage * power.accuracy;
    if (expected > score) {
      best = power;
      score = expected;
    }
  }
  if(!score && attacker.moves.length)best={...attack(attacker,defender,["typeless","atk",50,1-.2*10/110,"struggle"],effects),typeless:true};
  return {...best, damage: best.damage * levelScale, levelScale};
}

// Current HP and statuses are needed both to choose conditional moves and to
// calculate their actual damage. The fixed +2 term is never multiplied by a move-power ratio.
const conditionalMoveUnits = new WeakMap();
function hasConditionalMoves(unit) {
  if (!conditionalMoveUnits.has(unit)) {
    conditionalMoveUnits.set(unit, Boolean(unit.moves?.some(move => conditionalHpPower[move[4]] || conditionalStatusPower[move[4]])));
  }
  return conditionalMoveUnits.get(unit);
}
function currentCombatEffects(actor, target) {
  return {attacker: actor.state.effect, defender: target.state.effect,
    attackerHp: actor.hp, attackerMaxHp: actor.unit.hp,
    defenderHp: target.hp, defenderMaxHp: target.unit.hp};
}
function actualConditionalHit(actor, target, hit) {
  if (!hit.damage || !(conditionalHpPower[hit.key] || conditionalStatusPower[hit.key])) return hit;
  const exact = attack(actor.unit, target.unit, [hit.type, hit.category, hit.power, hit.accuracy, hit.key], currentCombatEffects(actor, target));
  return {...hit, ...exact, damage: exact.damage * (hit.levelScale ?? 1)};
}

function damage(hit, random, status, certain = false) {
  if (!hit.damage || (!certain && random() >= hit.accuracy)) return 0;
  const reduced = (status === "burn" && hit.category === "atk") || (status === "poison" && hit.category === "spa");
  return Math.max(1, Math.floor(hit.damage * (reduced ? .75 : 1) *
    (.85 + random() * .15) * (random() < 1 / 24 ? 1.5 : 1)));
}

// The game's auto-switch favors favorable KO races using each combatant's full HP.
// app.js v0.6.34 xt(): actions = turns to KO (damage at the .925 roll, scaled by accuracy,
// min 1, 1000 when the hit deals no damage); Sa() = log2(incoming / outgoing). `weak`
// keeps the opponent best move's type multiplier against the ally for ya().
function switchPair(ally, enemy, outgoing, incoming) {
  const actions = (hp, hit) => hit.damage > 0 ? Math.max(1, hp / (hit.damage * hit.accuracy * .925)) : 1000;
  const out = actions(enemy.hp, outgoing), turns = actions(ally.hp, incoming);
  return {score: Math.log2(turns / out), out, in: turns, weak: incoming.eff ?? 0};
}
function switchScore(ally, enemy, outgoing, incoming) {
  return switchPair(ally, enemy, outgoing, incoming).score;
}
// app.js v0.6.34 ya(): single opponents and hordes average Sa() over the opponents. In a
// double/triple battle the ally's best KO rate is weighed against the summed incoming KO
// rates, minus a weakness penalty when an opponent's best move hits the ally for 4x (1.5)
// or 2x (.5).
const doubleSwitchWeakPenalty = {4: 1.5, 2: .5};
function switchScoreAll(pairs, horde = false) {
  if (pairs.length < 2 || horde) return pairs.reduce((sum, pair) => sum + pair.score, 0) / pairs.length;
  let incoming = 0, outgoing = 0, weak = 0;
  for (const pair of pairs) {
    incoming += 1 / pair.in;
    outgoing = Math.max(outgoing, 1 / pair.out);
    weak = Math.max(weak, pair.weak);
  }
  return Math.log2(outgoing / incoming) - (weak >= 4 ? doubleSwitchWeakPenalty[4] : weak >= 2 ? doubleSwitchWeakPenalty[2] : 0);
}

// ns(): prefer a currently deployed ally by .1; equal scores keep input order.
function rankSwitchCandidates(candidates, scoreFor, active = []) {
  return candidates.map((i, order) => ({i, order, score: scoreFor(i) + (active.includes(i) ? .1 : 0)}))
    .sort((a, b) => b.score - a.score || a.order - b.order).map(({i}) => i);
}

// app.js v0.6.311 (build 3d4b31f6fd) status rules for Underground "Sauvage"/"Gardien" battles (non-boss).
// Mirrors STATUS_FX (STAT/DOT_TURNS/PARA_TURNS), STATUS_MOVE_CHANCE, STATUS_RESIST, FULL_PARA_CHANCE,
// THAW_CHANCE, CONFUSION_SELF_HIT and STATUS.MOVES capOf (status 75 / damaging 30 / signature 75).
const undergroundStatusRules = Object.freeze({
  stat: {burn: ["atk", .75], poison: ["spa", .75], sleep: ["def", .75], freeze: ["spd", .75]},
  dotTurns: 5,
  paraTurns: 3,
  moveChance: .3,
  resistStep: .6,
  resistFloor: .25,
  resistOn: ["sleep", "freeze", "paralysis"],
  fullParaChance: .25,
  thawChance: .2,
  confusionSelfHit: .33,
  statusCap: 75,
  damagingCap: 30,
  signature: ["spore", "sacred-fire", "nuzzle", "zap-cannon", "inferno", "dynamic-punch"],
  tri: ["burn", "paralysis", "freeze"],
});

function undergroundMovePower(key) {
  return expeditionOptimizerData.moves[key]?.[2] ?? statusData.moves[key]?.power ?? 0;
}

// cr() in app.js: walk learnOf(attacker) in learn order and keep power-0 status moves learned at this level.
function undergroundStatusMoveList(unit) {
  if (unit.id == null) return [];
  const learned = statusData.learned[unit.id] ?? eliteRulesData.learned?.[unit.id] ?? [];
  const banned = unit.bannedMoves;
  const allowed = banned?.length ? learned.filter(([, key]) => !banned.includes(key)) : learned;
  const usable = (list) => list.some(([required, key]) => required <= unit.level && undergroundMovePower(key) > 0);
  const list = usable(allowed) ? allowed : learned;
  const moves = [];
  for (const [required, key] of list) {
    if (required > unit.level) continue;
    const move = statusData.moves[key];
    if (!move || move.power !== 0) continue;
    moves.push({key, effect: move.effect, type: move.type,
      chance: Math.min(move.accuracy * 100, undergroundStatusRules.statusCap) / 100});
  }
  return moves;
}

const undergroundStatusCache = new WeakMap();
function undergroundStatusMoves(unit) {
  let moves = undergroundStatusCache.get(unit);
  if (!moves) undergroundStatusCache.set(unit, moves = undergroundStatusMoveList(unit));
  return moves;
}

// app.js v0.6.311 STATUS.immune adds electric as a paralysis immunity. statusData.immune keeps the
// older a4eb46b02e table for the elite/raid engine, so the Underground applies that rule locally.
function undergroundStatusBlocked(effect, types) {
  if (effect === "paralysis" && types.includes("electric")) return true;
  return (statusData.immune[effect] ?? []).some((type) => types.includes(type));
}

function undergroundStatusOptions(unit, defender) {
  return undergroundStatusMoves(unit).filter((move) => !undergroundStatusBlocked(move.effect, defender.types) &&
    matchup(move.type, defender.types) > 0);
}

function undergroundStatusEffectChance(key) {
  const move = statusData.moves[key];
  if (!move) return 0;
  const cap = undergroundStatusRules.signature.includes(key) || move.power <= 0
    ? undergroundStatusRules.statusCap : undergroundStatusRules.damagingCap;
  return Math.min(move.chance, cap / 100);
}

function undergroundResistFactor(resist, key, effect) {
  if (!undergroundStatusRules.resistOn.includes(effect)) return 1;
  return Math.max(undergroundStatusRules.resistFloor,
    undergroundStatusRules.resistStep ** (resist.get(key) ?? 0));
}

function undergroundResistRecord(resist, key, effect) {
  if (!undergroundStatusRules.resistOn.includes(effect)) return;
  resist.set(key, (resist.get(key) ?? 0) + 1);
}

const freshUndergroundStatus = () => ({effect: null, bit: 0, sleep: 0, confused: 0});

function undergroundStatusStat(state, stat) {
  const entry = state?.effect ? undergroundStatusRules.stat[state.effect] : null;
  return entry && entry[0] === stat ? entry[1] : 1;
}

// STATUS.canGet(): confusion only checks confused; other statuses need no active status and no immune type.
function undergroundCanGet(state, effect, types) {
  if (effect === "confusion") return !(state && state.confused > 0);
  if (state && state.effect) return false;
  return !undergroundStatusBlocked(effect, types);
}

function undergroundInflict(state, effect, random) {
  if (effect === "confusion") {
    state.confused = 2 + Math.floor(random() * 4);
    return;
  }
  state.effect = effect;
  state.bit = 0;
  if (effect === "sleep") state.sleep = 1 + Math.floor(random() * 3);
}

// A combatant is a small battle-local record: {unit, state, hp, key, scale, hit, statusMoves}.
// scale is the battle's enemy damage factor Sn(): trainer battles use ENEMY_DAMAGE.trainer = 0.9.
function undergroundCombatantRaw(actor, target, hit) {
  const physical = hit.category === "atk";
  const attackMult = undergroundStatusStat(actor.state, physical ? "atk" : "spa");
  const defenseMult = undergroundStatusStat(target.state, physical ? "def" : "spd");
  if (attackMult === 1 && defenseMult === 1) return hit.damage;
  const base = (2 * actor.unit.level / 5 + 2) * hit.power * (hit.atk * attackMult) /
    Math.max(1, hit.def * defenseMult) / 50 + 2;
  return base * hit.stab * hit.eff * 1.06 ** (actor.unit.level - target.unit.level);
}

// A cached nonconditional hit retains the existing status-stat correction.
function undergroundCurrentDamage(actor, target, hit) {
  if (conditionalHpPower[hit.key] || conditionalStatusPower[hit.key]) {
    return actualConditionalHit(actor, target, hit).damage;
  }
  const a = actor.state.effect, d = target.state.effect;
  return (a === "burn" || a === "poison" || d === "sleep" || d === "freeze") && !hasConditionalMoves(actor.unit)
    ? undergroundCombatantRaw(actor, target, hit) : hit.damage;
}

// Fn() in app.js: the minimum possible roll (0.85, no crit) a damaging move can deal.
function undergroundMinimumDamage(actor, target, hit) {
  if (!hit.damage) return 0;
  const raw = undergroundCurrentDamage(actor, target, hit);
  let dealt = Math.max(1, Math.floor(raw * .85));
  if (actor.scale !== 1) dealt = Math.max(1, Math.round(dealt * actor.scale));
  return dealt;
}

// So() in app.js: sleep/freeze/paralysis turn checks, then confusion countdown/self-hit.
function undergroundBeforeMove(actor, random) {
  const state = actor.state;
  if (state.effect === "sleep") {
    if (state.sleep > 0) { state.sleep--; return true; }
    state.effect = null;
  } else if (state.effect === "freeze") {
    if (random() >= undergroundStatusRules.thawChance) return true;
    state.effect = null;
  } else if (state.effect === "paralysis") {
    state.bit++;
    if (random() < undergroundStatusRules.fullParaChance) return true;
  }
  if (state.confused > 0) {
    state.confused--;
    if (state.confused <= 0) state.confused = 0;
    else if (random() < undergroundStatusRules.confusionSelfHit) {
      const stats = actor.unit.stats;
      actor.hp -= Math.max(1, Math.floor((2 * actor.unit.level / 5 + 2) * 40 * stats.atk /
        Math.max(1, stats.def) / 50 + 2));
      return true;
    }
  }
  return false;
}

// Do() in app.js: paralysis ends after PARA_TURNS actions; burn/poison deal 1/8 max HP for DOT_TURNS turns.
function undergroundAfterMove(actor) {
  const state = actor.state;
  if (state.effect === "paralysis") {
    if (state.bit >= undergroundStatusRules.paraTurns) { state.effect = null; state.bit = 0; }
    return;
  }
  if (state.effect !== "burn" && state.effect !== "poison") return;
  actor.hp -= Math.max(1, Math.floor(actor.unit.hp / 8));
  state.bit++;
  if (state.bit >= undergroundStatusRules.dotTurns && actor.hp > 0) { state.effect = null; state.bit = 0; }
}

function undergroundStrike(actor, target, hit, resist, random) {
  if (!hit.damage || random() > hit.accuracy) return 0;
  const raw = undergroundCurrentDamage(actor, target, hit);
  const crit = random() < 1 / 24 ? 1.5 : 1;
  const roll = .85 + random() * .15;
  let dealt = Math.max(1, Math.floor(raw * crit * roll));
  if (actor.scale !== 1) dealt = Math.max(1, Math.round(dealt * actor.scale));
  if (dealt > target.hp) dealt = target.hp;
  target.hp -= dealt;
  if (target.hp <= 0) return dealt;
  if (target.state.effect === "freeze" && hit.type === "fire") {
    target.state.effect = null; target.state.bit = 0; target.state.sleep = 0;
  }
  conditionalCure(hit.key, target.state, target.hp, dealt);
  const effect = statusData.moves[hit.key];
  if (effect?.effect) {
    const status = effect.effect === "tri"
      ? undergroundStatusRules.tri[Math.floor(random() * 3)] : effect.effect;
    if (random() < undergroundStatusEffectChance(hit.key) * undergroundResistFactor(resist, target.key, status) &&
        undergroundCanGet(target.state, status, target.unit.types)) {
      undergroundInflict(target.state, status, random);
      undergroundResistRecord(resist, target.key, status);
    }
  }
  return dealt;
}

// Dr() in app.js: KO finisher first; else a power-0 status move with STATUS_MOVE_CHANCE when available; else attack.
const undergroundConditionalCache = new WeakMap();
function undergroundConditionalAttack(actor, target) {
  const unit = actor.unit;
  let cached = undergroundConditionalCache.get(unit);
  if (cached === undefined) {
    const dynamic = unit.moves.some(move => conditionalHpPower[move[4]]);
    cached = dynamic ? null : {pairs:new WeakMap(), count:0};
    undergroundConditionalCache.set(unit, cached);
  }
  if (!cached) return bestAttack(unit, target.unit, 1, currentCombatEffects(actor, target));
  let pairs = cached.pairs.get(target.unit);
  if (!pairs) cached.pairs.set(target.unit, pairs = new Map());
  const key = (actor.state.effect ?? "") + "|" + (target.state.effect ?? "") + "|" +
    Number(target.hp * 2 <= target.unit.hp);
  if (!pairs.has(key)) {
    // Cap per-fighter status combinations; eviction only costs recomputation.
    if (cached.count >= 4096) {
      cached.pairs = new WeakMap();
      cached.count = 0;
      cached.pairs.set(target.unit, pairs = new Map());
    }
    pairs.set(key, bestAttack(unit, target.unit, 1, currentCombatEffects(actor, target)));
    cached.count++;
  }
  return pairs.get(key);
}
function undergroundMove(actor, target, resist, random) {
  const hit = hasConditionalMoves(actor.unit)
    ? undergroundConditionalAttack(actor, target)
    : actor.hit;
  if (actor.statusMoves.length) {
    const finisher = hit.damage > 0 && undergroundMinimumDamage(actor, target, hit) >= target.hp;
    let support = null;
    if (!finisher) {
      for (let index = actor.statusMoves.length - 1; index >= 0; index--) {
        const option = actor.statusMoves[index];
        if (undergroundCanGet(target.state, option.effect, target.unit.types)) { support = option; break; }
      }
    }
    if (support && (hit.typeless || random() < undergroundStatusRules.moveChance)) {
      if (random() < support.chance * undergroundResistFactor(resist, target.key, support.effect) &&
          undergroundCanGet(target.state, support.effect, target.unit.types)) {
        undergroundInflict(target.state, support.effect, random);
        undergroundResistRecord(resist, target.key, support.effect);
      }
      return;
    }
  }
  undergroundStrike(actor, target, hit, resist, random);
}

function undergroundTurn(actor, target, resist, random) {
  const skipped = undergroundBeforeMove(actor, random);
  if (actor.hp <= 0) return;
  if (!skipped) undergroundMove(actor, target, resist, random);
  if (target.hp <= 0 || actor.hp <= 0) return;
  undergroundAfterMove(actor);
}

function undergroundPair(unit, enemy) {
  const outgoing = bestAttack(unit, enemy);
  const incoming = bestAttack(enemy, unit);
  return {outgoing, incoming, switchScore: switchScore(unit, enemy, outgoing, incoming),
    allyStatus: undergroundStatusOptions(unit, enemy), enemyStatus: undergroundStatusOptions(enemy, unit)};
}

const expeditionCheckpointRoutes = new WeakMap();
let expeditionCheckpoint = null;

// A journal stores completed deterministic battle samples, never generator objects.
// Replaying planning rebuilds its shortlists/assignment state without replaying saved battles.
function expeditionCheckpointHash(value) {
  const text = JSON.stringify(value);
  let a = 2166136261, b = 5381;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    a = Math.imul(a ^ code, 16777619);
    b = Math.imul(b, 33) + code | 0;
  }
  return (a >>> 0).toString(16).padStart(8, "0") + (b >>> 0).toString(16).padStart(8, "0");
}
function expeditionCheckpointBegin(data) {
  expeditionCheckpoint = null;
  if (!data.expeditionResume || !/^expedition(?:$|-daily$|-raid$|-themes$|-peaks$|-audit$)/.test(data.kind)) return;
  const groups = new Map();
  for (const row of data.expeditionResume.groups ?? []) {
    if (!Array.isArray(row) || !/^[0-9a-f]{16}$/.test(row[0]) || !Array.isArray(row[1])) continue;
    if (row[1].length <= 1000 && row[1].every(sample => Array.isArray(sample) && sample.length >= 1 &&
        Number.isInteger(sample[0]) && sample[0] >= 0 && sample[0] <= 1000 &&
        sample.slice(1).every(n => Number.isFinite(n) && n >= 0))) groups.set(row[0], row[1]);
  }
  expeditionCheckpoint = {groups, dirty: new Set(), count: [...groups.values()].reduce((n, rows) => n + rows.length, 0),
    at: Date.now(), requestId: data.requestId};
}
function expeditionCheckpointSeries(route, team, seed, miningStarts) {
  if (!expeditionCheckpoint || !expeditionCheckpointRoutes.has(route)) return null;
  const key = expeditionCheckpointHash([expeditionCheckpointRoutes.get(route), seed, miningStarts ?? null,
    team.map(unit => [unit.id, unit.level, unit.types, unit.stats, unit.hp, unit.moves, unit.bannedMoves])]);
  const {groups} = expeditionCheckpoint;
  let rows = groups.get(key);
  if (rows && rows.some(row => row.length !== 1 + (miningStarts?.length ?? 0))) {
    groups.delete(key);
    expeditionCheckpoint.count -= rows.length;
    rows = null;
  }
  if (!rows) rows = [];
  else groups.delete(key);
  groups.set(key, rows);
  return {key, rows};
}
function expeditionCheckpointFlush() {
  const journal = expeditionCheckpoint;
  if (!journal?.dirty.size) return;
  const rows = [...journal.dirty].map(key => [key, journal.groups.get(key).map(row => row.slice())]);
  journal.dirty.clear();
  journal.at = Date.now();
  try { self.postMessage({requestId: journal.requestId, expeditionCheckpoint: rows}); } catch {}
  // Bound worker memory independently of the browser storage budget.
  while (journal.groups.size > 4096 || journal.count > 60000) {
    const key = journal.groups.keys().next().value;
    journal.count -= journal.groups.get(key).length;
    journal.groups.delete(key);
  }
}
function expeditionCheckpointRecord(series, index, floor, miningMs) {
  if (!series || index !== series.rows.length) return;
  series.rows.push([floor, ...(miningMs ?? [])]);
  const journal = expeditionCheckpoint;
  if (!journal.groups.has(series.key)) {
    journal.groups.set(series.key, series.rows);
    journal.count += series.rows.length;
  } else journal.count++;
  journal.dirty.add(series.key);
  if (Date.now() - journal.at >= 1500 || journal.dirty.size >= 128) expeditionCheckpointFlush();
}
function undergroundRoute(theme, dexEnd, from, autoSwitch = true) {
  const guards = expeditionOptimizerData.guards[theme];
  const wild = simulationData.tables[dexEnd]?.[theme] ?? guards;
  const foes = new Map();
  function foe(pool, floor, rank, guard, random) {
    const id = pool[Math.floor(random() * pool.length)];
    const level = Math.min(100, Math.round(30 + (floor - 1) * .7));
    const scale = (guard ? 2 : 1) * (1 + Math.max(0, floor - 350) * .01);
    const key = ((floor > 350 ? floor : level) * 12 + rank * 2 + Number(guard)) * 1024 + id;
    if (!foes.has(key)) {
      const unit = fighter({id, profile: gameData.dex[id] ?? simulationData.added[id], level, rank, statMult: scale});
      foes.set(key, unit);
    }
    return foes.get(key);
  }
  const route = (seed, team, onFloorCleared) => {
    const path = dice(seed * 36901 + 17);
    const combat = dice(seed * 69069 + 31);
    const hp = team.map((unit) => unit.hp);
    const statuses = team.map(() => null);
    const resist = new Map();
    const heal = () => team.forEach((unit, i) => {
      hp[i] = unit.hp;
      statuses[i] = null;
    });
    function fight(enemy) {
      const starts = Math.floor(combat() * team.length);
      let targetHp = enemy.hp;
      let enemyState = null;
      resist.clear();
      // Dt(): every battle clears confusion on team mons; other statuses carry over between floors.
      for (const state of statuses) if (state) state.confused = 0;
      const active = [];
      for (let offset = 0; offset < team.length; offset++) {
        const i = (offset + starts) % team.length;
        if (hp[i] <= 0) continue;
        const unit = team[i];
        let pair = unit.hits.get(enemy);
        if (!pair) {
          pair = undergroundPair(unit, enemy);
          if (unit.hits.size >= 12000) unit.hits.clear();
          unit.hits.set(enemy, pair);
        }
        active.push({i, unit, pair});
      }
      if (autoSwitch) active.sort((a, b) => b.pair.switchScore - a.pair.switchScore);
      for (const {i, unit, pair} of active) {
        const {outgoing, incoming} = pair;
        if (!outgoing.damage && !incoming.damage) continue;
        const ally = {unit, state: statuses[i] ?? (statuses[i] = freshUndergroundStatus()), hp: hp[i], key: i,
          scale: 1, hit: outgoing, statusMoves: pair.allyStatus};
        const foeUnit = {unit: enemy, state: enemyState ?? (enemyState = freshUndergroundStatus()), hp: targetHp,
          key: "foe", scale: .9, hit: incoming, statusMoves: pair.enemyStatus};
        for (let turn = 0; turn < 150 && ally.hp > 0 && foeUnit.hp > 0; turn++) {
          const allySpeed = unit.stats.spe * (ally.state.effect === "paralysis" ? .25 : 1);
          const foeSpeed = enemy.stats.spe * (foeUnit.state.effect === "paralysis" ? .25 : 1);
          if (allySpeed > foeSpeed || (allySpeed === foeSpeed && combat() < .5)) {
            undergroundTurn(ally, foeUnit, resist, combat);
            if (ally.hp <= 0 || foeUnit.hp <= 0) break;
            undergroundTurn(foeUnit, ally, resist, combat);
          } else {
            undergroundTurn(foeUnit, ally, resist, combat);
            if (ally.hp <= 0 || foeUnit.hp <= 0) break;
            undergroundTurn(ally, foeUnit, resist, combat);
          }
        }
        hp[i] = ally.hp;
        targetHp = foeUnit.hp;
        enemyState = foeUnit.state;
        if (foeUnit.hp <= 0) return true;
      }
      return false;
    }
    for (let floor = from; floor <= 1000; floor++) {
      const stage = Math.max(0, (floor - 100) / 50);
      const low = Math.min(5, Math.floor(stage));
      const high = floor < 100 ? 0 : Math.min(5, low + 1);
      const additional = 2 * Math.max(0, Math.min(1, (floor - 250) / 150));
      const fights = 1 + Math.floor(additional) + Number(path() < additional % 1);
      for (let n = 0; n < fights; n++) {
        const rank = path() < stage % 1 ? high : low;
        if (!fight(foe(wild, floor, rank, false, path))) return floor - 1;
      }
      if (hp.every((value) => value <= 0)) return floor - 1;
      if (path() < .17) heal();
      if (floor % 10 === 0) {
        heal();
        if (!fight(foe(guards, floor, high, true, path))) return floor - 1;
      }
      if (onFloorCleared) {
        let alive = 0;
        for (const value of hp) if (value > 0) alive++;
        onFloorCleared(floor, alive);
      }
    }
    return 1000;
  };
  expeditionCheckpointRoutes.set(route, [theme, dexEnd, from, autoSwitch !== false]);
  return route;
}

function estimate(...args) { return pkcDrainTask(estimateTask(...args)); }
function expeditionSampleSummary(floors, count, keepFloors) {
  floors.sort((a, b) => a - b);
  return {trials: count, mean: floors.reduce((a, b) => a + b, 0) / count,
    low: floors[Math.floor(count * .1)], high: floors[Math.ceil(count * .9) - 1],
    ...(keepFloors && {clearedFloors: floors})};
}

function* estimateTask(route, team, count, seed = 0, keepFloors = false, miningStarts) {
  const floors = [];
  const miningMs = miningStarts?.map(() => 0);
  const series = expeditionCheckpointSeries(route, team, seed, miningStarts);
  for (let i = 0; i < count; i++) {
    yield;
    const saved = series?.rows[i];
    if (saved) {
      floors.push(saved[0]);
      if (miningMs) for (let j = 0; j < miningMs.length; j++) miningMs[j] += saved[j + 1];
      continue;
    }
    const perTrial = miningStarts?.map(() => 0);
    const onFloorCleared = perTrial && ((floor, alive) => {
      for (const [j, start] of miningStarts.entries()) {
        if (floor >= start) perTrial[j] += expeditionWallMs(alive, start, floor);
      }
    });
    const floor = onFloorCleared ? route(seed + i, team, onFloorCleared) : route(seed + i, team);
    floors.push(floor);
    if (miningMs) for (let j = 0; j < miningMs.length; j++) miningMs[j] += perTrial[j];
    expeditionCheckpointRecord(series, i, floor, perTrial);
  }
  return {...expeditionSampleSummary(floors, count, keepFloors),
    ...(miningMs && {miningMs: miningMs.map(ms => ms / count)})};
}

// Scoped to one request. Preserve lineup order, route settings and the seed.
// Higher sample counts continue the same series without changing its prefix.
function* expeditionCachedSampleTask(cache, context, route, ids, team, count, seed, miningStarts, onProgress) {
  const key = JSON.stringify([context, ids, seed, miningStarts ?? null]);
  let series = cache.get(key);
  if (!series) {
    if (cache.size >= 4096) cache.delete(cache.keys().next().value);
    series = [];
    cache.set(key, series);
  }
  const checkpoint = expeditionCheckpointSeries(route, team, seed, miningStarts);
  // The request-local cache may still have a prefix whose journal group was evicted.
  if (checkpoint) for (let i = checkpoint.rows.length; i < series.length; i++) {
    expeditionCheckpointRecord(checkpoint, i, series[i].floor, series[i].miningMs);
  }
  if (onProgress) onProgress(Math.min(series.length, count));
  for (let i = series.length; i < count; i++) {
    if (onProgress && i % 10 === 0) onProgress(i);
    const saved = checkpoint?.rows[i];
    if (saved) {
      series.push({floor: saved[0], miningMs: miningStarts ? saved.slice(1) : undefined});
      yield;
      continue;
    }
    const miningMs = miningStarts?.map(() => 0);
    const onFloorCleared = miningMs && ((floor, alive) => {
      for (const [index, start] of miningStarts.entries()) {
        if (floor >= start) miningMs[index] += expeditionWallMs(alive, start, floor);
      }
    });
    yield;
    const floor = onFloorCleared ? route(seed + i, team, onFloorCleared) : route(seed + i, team);
    series.push({floor, miningMs});
    expeditionCheckpointRecord(checkpoint, i, floor, miningMs);
  }
  if (onProgress) onProgress(count);
  const used = series.slice(0, count);
  const result = expeditionSampleSummary(used.map(row => row.floor), count, true);
  if (miningStarts) result.miningMs = miningStarts.map((_, i) =>
    used.reduce((total, row) => total + row.miningMs[i], 0) / count);
  return result;
}

function expeditionMatchups(...args) { return pkcDrainTask(expeditionMatchupsTask(...args)); }
function* expeditionMatchupsTask(theme, dexEnd, from, entries) {
  const guards = expeditionOptimizerData.guards[theme];
  const wild = simulationData.tables[dexEnd]?.[theme] ?? guards;
  const floor = Math.min(1000, Math.max(150, from + 30));
  const level = Math.min(100, Math.round(30 + (floor - 1) * .7));
  const rank = Math.min(5, Math.floor((floor - 100) / 50));
  const scale = 1 + Math.max(0, floor - 350) * .01;
  const foes = [[guards, 2, .4], [wild, 1, .6]].flatMap(([pool, factor, weight]) =>
    pool.map((id) => ({
      unit: fighter({id, profile: gameData.dex[id] ?? simulationData.added[id], level, rank, statMult: scale * factor}),
      weight: weight / pool.length,
    })));
  for (const entry of entries) {
    yield;
    entry.coverage = foes.map(({unit: foe}) => {
      const outgoing = bestAttack(entry.unit, foe);
      const incoming = bestAttack(foe, entry.unit, .9);
      if (!outgoing.damage) return 0;
      const turnsToWin = Math.max(1, foe.hp / (outgoing.damage * outgoing.accuracy));
      const replies = Math.max(0, turnsToWin - Number(entry.unit.stats.spe > foe.stats.spe));
      const hpCost = replies * incoming.damage * incoming.accuracy / entry.unit.hp;
      return 1 / (1 + hpCost + turnsToWin / 10);
    });
  }
  return (team) => foes.reduce((sum, {weight}, i) => {
    let best = 0, backup = 0;
    for (const {coverage} of team) {
      const value = coverage[i];
      if (value >= best) {
        backup = best;
        best = value;
      } else if (value > backup) backup = value;
    }
    return sum + weight * (.85 * best + .15 * backup);
  }, 0);
}

function* expeditionOrderComparisonTask(theme, team, candidates, dexEnd, level100) {
  const found = new Map(candidates.map(mon => [mon.rosterIndex, mon]));
  const members = team.map(id => found.get(id));
  if (team.length !== 3 || new Set(team).size !== 3 || members.some(mon => !mon)) return;
  const units = new Map(members.map(mon => [mon.rosterIndex, fighter(mon, level100 && isPriorityCandidate(mon))]));
  const route = undergroundRoute(theme, dexEnd, 1, false);
  const block = 24;
  const sample = (order, seed) => estimateTask(route, order.map(id => units.get(id)), block, seed, true);
  const [a, b, c] = team;
  const alternatives = [[a, c, b], [b, a, c], [b, c, a], [c, a, b], [c, b, a]];
  const baseline = yield* sample(team, 45000);
  let chosen, first;
  for (const order of alternatives) {
    const result = yield* sample(order, 45000);
    if (result.mean < baseline.mean + 1 || first && result.mean <= first.mean) continue;
    chosen = order;
    first = result;
  }
  if (!chosen) return;
  const baselineRepeat = yield* sample(team, 50000);
  const repeat = yield* sample(chosen, 50000);
  if (repeat.mean < baselineRepeat.mean + 1) return;
  return {trials:block * 2, rows:[
    {team, ...expeditionSampleSummary([...baseline.clearedFloors, ...baselineRepeat.clearedFloors], block * 2, false)},
    {team:chosen, ...expeditionSampleSummary([...first.clearedFloors, ...repeat.clearedFloors], block * 2, false)},
  ]};
}

function* attachExpeditionOrderComparison(plan, data, level100, deep) {
  if (!plan || !deep || data.autoSwitch !== false) return;
  const comparison = yield* expeditionOrderComparisonTask(plan.theme, plan.team, data.candidates, data.dexEnd, level100);
  if (comparison) plan.orderComparison = comparison;
}

// v0.4.118: dedicated current-lineup path. The saved/exploring lineup is
// measured from floor 1 with the same fighter + undergroundRoute +
// expeditionCachedSampleTask path as slotTeamsTask's currentTeams, so the same
// team, theme, autoSwitch and seed give identical mean/low/high. No candidate
// search, replacement search or mining forecast runs here.
const expeditionCurrentVersion = 1;
const expeditionCurrentTrials = 100;
const expeditionOrderSearchTrials = 24;
const expeditionOrderVerifyTrials = 100;
const expeditionOrderSearchSeed = 100000;
const expeditionOrderVerifySeeds = [120000, 140000];
const expeditionOrderThreshold = 1.0;
const expeditionOrderPermutations = [[0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];

function expeditionCurrentCombatKey(mon) {
  return [mon.id, mon.level, mon.rank ?? 0, Boolean(mon.shiny), mon.shinyBonus ?? null,
    Boolean(mon.shinyBonusEstimated), mon.statMult ?? 1, mon.godStat ?? 0, mon.taste ?? null,
    Array.isArray(mon.bannedMoves) ? mon.bannedMoves : [], Boolean(mon.lent), mon.lootBonus ?? 0];
}
// Ordered identity for the cache key. Exploring teams carry their UID; a roster
// index is only the fallback for callers that pass the live candidate roster.
function expeditionCurrentMemberKey(mon, index = 0) {
  if (mon?.key != null && mon.key !== "") return String(mon.key);
  if (mon?.uid != null && mon.uid !== "") return String(mon.uid);
  if (mon?.guideUid != null && mon.guideUid !== "") return String(mon.guideUid);
  if (mon?.rosterIndex != null) return "r" + mon.rosterIndex;
  return "m" + index + ":" + (mon?.id ?? "?") + ":" + (mon?.level ?? "?");
}
function expeditionCurrentContext(theme, dexEnd, autoSwitch, members) {
  return ["expedition-current", expeditionCurrentVersion, 1, theme, dexEnd, autoSwitch !== false,
    members.map(expeditionCurrentCombatKey)];
}
// Shared measurement for slotTeamsTask.currentTeams and expedition-current.
function* measureExpeditionCurrentTeam(cache, context, route, team, units, count, seed = 0, miningStarts) {
  return {team, ...(yield* expeditionCachedSampleTask(cache, context, route, team, units, count, seed, miningStarts))};
}
function expeditionCurrentUnits(members, level100 = false) {
  return members.map((mon) => fighter(mon, level100 && isPriorityCandidate(mon)));
}
// Order verification for one complete 3-member lineup: stage A picks the best of
// 5 other orders over 24 shared search seeds; stage B compares the current and
// candidate order over two independent 100-seed ranges, paired by seed index;
// stage C exposes the alternative only when both ranges reach +1.0 floor before
// rounding.
function expeditionOrderPasses(ranges) {
  return Array.isArray(ranges) && ranges.length === expeditionOrderVerifySeeds.length &&
    ranges.every((range) => range.difference >= expeditionOrderThreshold - 1e-9);
}
function* expeditionOrderVerificationTask(cache, route, theme, dexEnd, autoSwitch, members, ids, level100) {
  const contextFor = (list) => expeditionCurrentContext(theme, dexEnd, autoSwitch, list);
  const idsFor = (list) => list.map((mon, index) => expeditionCurrentMemberKey(mon, index));
  const baseContext = contextFor(members);
  const baseSearch = yield* expeditionCachedSampleTask(cache, baseContext, route, ids, expeditionCurrentUnits(members, level100),
    expeditionOrderSearchTrials, expeditionOrderSearchSeed);
  let best = null;
  for (const permutation of expeditionOrderPermutations) {
    const ordered = permutation.map((index) => members[index]);
    const orderedIds = permutation.map((index) => ids[index]);
    const result = yield* expeditionCachedSampleTask(cache, contextFor(ordered), route, orderedIds,
      expeditionCurrentUnits(ordered, level100), expeditionOrderSearchTrials, expeditionOrderSearchSeed);
    if (!best || result.mean > best.mean) best = {mean: result.mean, ordered, orderedIds, context: contextFor(ordered)};
  }
  if (!best || best.mean - baseSearch.mean < expeditionOrderThreshold - 1e-9) return null;
  const ranges = [];
  for (const seed of expeditionOrderVerifySeeds) {
    const current = yield* expeditionCachedSampleTask(cache, baseContext, route, ids, expeditionCurrentUnits(members, level100),
      expeditionOrderVerifyTrials, seed);
    const alternative = yield* expeditionCachedSampleTask(cache, best.context, route, best.orderedIds,
      expeditionCurrentUnits(best.ordered, level100), expeditionOrderVerifyTrials, seed);
    const difference = alternative.mean - current.mean;
    ranges.push({trials: expeditionOrderVerifyTrials, seed: seed,
      current: {mean: current.mean, low: current.low, high: current.high},
      alternative: {mean: alternative.mean, low: alternative.low, high: alternative.high},
      difference});
  }
  if (!expeditionOrderPasses(ranges)) return null;
  const improvement = ranges.reduce((sum, range) => sum + range.difference, 0) / ranges.length;
  return {team: ids, alternative: best.orderedIds, improvement, trials: expeditionOrderVerifyTrials,
    searchTrials: expeditionOrderSearchTrials, ranges};
}
function* expeditionCurrentTask(data, level100 = false) {
  const count = Math.max(1, Math.min(1000, Math.trunc(Number(data.trials) || expeditionCurrentTrials)));
  const dexEnd = data.dexEnd;
  const autoSwitch = data.autoSwitch !== false;
  const bays = Array.isArray(data.bays) ? data.bays : [];
  const cache = new Map();
  const results = [];
  const order = {};
  const failed = [];
  const total = bays.length;
  const requestId = data.requestId ?? null;
  const progress = (phase, done, bay = null) => self.postMessage({requestId, expeditionCurrentProgress: {phase, done, total, bay}});
  // Basic results for every complete bay are delivered first; order
  // verification never delays them.
  for (const [index, entry] of bays.entries()) {
    const {bay, theme, members} = entry;
    progress("base", index, bay);
    if (!Array.isArray(members) || members.length !== 3) {
      failed.push({bay});
      self.postMessage({requestId, expeditionCurrentError: {bay, message: "incomplete"}});
      continue;
    }
    try {
      const ids = members.map((mon, position) => expeditionCurrentMemberKey(mon, position));
      const route = undergroundRoute(theme, dexEnd, 1, autoSwitch);
      const sample = yield* measureExpeditionCurrentTeam(cache, expeditionCurrentContext(theme, dexEnd, autoSwitch, members),
        route, ids, expeditionCurrentUnits(members, level100), count, 0);
      const row = {bay, theme, team: ids, trials: sample.trials, mean: sample.mean, low: sample.low, high: sample.high};
      results.push(row);
      self.postMessage({requestId, expeditionCurrent: {bay, row}});
    } catch (error) {
      failed.push({bay, message: String(error?.message ?? error)});
      self.postMessage({requestId, expeditionCurrentError: {bay, message: "failed"}});
    }
    yield;
  }
  progress("base", total);
  self.postMessage({requestId, expeditionCurrentBaseDone: {total, completed: results.length}});
  yield;
  if (data.orderCheck !== false) for (const [index, entry] of bays.entries()) {
    const {bay, theme, members} = entry;
    progress("order", index, bay);
    try {
      if (!Array.isArray(members) || members.length !== 3) continue;
      const ids = members.map((mon, position) => expeditionCurrentMemberKey(mon, position));
      if (new Set(ids).size !== 3) continue;
      const route = undergroundRoute(theme, dexEnd, 1, autoSwitch);
      const comparison = yield* expeditionOrderVerificationTask(cache, route, theme, dexEnd, autoSwitch, members, ids, level100);
      if (comparison) order[bay] = comparison;
      self.postMessage({requestId, expeditionCurrentOrder: {bay, comparison: comparison ?? null}});
    } catch {
      self.postMessage({requestId, expeditionCurrentOrder: {bay, comparison: null, failed: true}});
    }
    yield;
  }
  progress("order", total);
  return {kind: "expedition-current", requestId, version: expeditionCurrentVersion, trials: count, seed: 0, dexEnd,
    autoSwitch, level100: Boolean(level100), bays: results, order, failed};
}

// Display-only underground copy comparison. Exact ordered lineup, same theme,
 // and the largest available sample; no call to the battle engine.
function expeditionCopyComparison(team, pool, samples, {blocked = new Set(), starts, totals} = {}) {
  const byId = new Map(pool.map(mon => [mon.rosterIndex, mon]));
  const available = pool.filter(mon => mon.expedition && !mon.usedToday && !mon.away && !blocked.has(mon.rosterIndex));
  const eligible = new Set(available.map(mon => mon.rosterIndex));
  const originals = team.map(id => byId.get(id));
  if (originals.some(mon => !mon)) return {};
  const legal = ids => new Set(ids).size === ids.length && ids.every((id, i) =>
    ids.slice(0, i).every(other => expeditionCompatible(byId.get(id), byId.get(other))));
  const key = ids => ids.join(",");
  const cached = new Map();
  for (const sample of samples) {
    if (!sample || !Number.isFinite(sample.mean) || !sample.trials) continue;
    const k = key(sample.team);
    if (!cached.has(k) || cached.get(k).trials < sample.trials) cached.set(k, sample);
  }
  function member(mon) {
    return {id:mon.rosterIndex, level:mon.level, name:mon.profile.name, rank:mon.rank,
      shiny:mon.shiny, shinyBonus:mon.shinyBonus, shinyBonusEstimated:mon.shinyBonusEstimated, lent:!!mon.lent, friendName:mon.friendName,
      lootBonus:friendLootBonus([mon])};
  }
  function metric(ids) {
    const sample = cached.get(key(ids));
    if (!sample) return null;
    const lootBonus = friendLootBonus(ids.map(id => byId.get(id)));
    const loot = sample.loot ?? (sample.clearedFloors && starts && totals
      ? expeditionLootForecast(sample.clearedFloors, starts, totals, lootBonus) : null);
    return {mean:sample.mean, low:sample.low, high:sample.high, trials:sample.trials, lootBonus, loot};
  }
  const groups = originals.flatMap((original, slot) => {
    const alternatives = available.filter(mon => mon.id === original.id && mon.rosterIndex !== original.rosterIndex &&
      (mon.lent || original.lent)).map(mon => {
        const ids = team.slice(); ids[slot] = mon.rosterIndex;
        return {member:member(mon), result: legal(ids) ? metric(ids) : null, legal:legal(ids)};
      });
    return alternatives.length ? [{slot,member:member(original),alternatives}] : [];
  });
  if (!groups.length) return {};
  const allowed = new Map(groups.map(group => [group.slot,new Set(group.alternatives.map(row => row.member.id))]));
  const multi = [];
  for (const sample of cached.values()) {
    const ids = sample.team;
    if (ids.length !== team.length || !ids.every((id,i) => id === team[i] || eligible.has(id) && allowed.get(i)?.has(id)) || !legal(ids)) continue;
    const changes = ids.flatMap((id,i) => id === team[i] ? [] : [i+":"+id]);
    if (changes.length > 1) multi.push({key:changes.join(","),result:metric(ids)});
  }
  return {copyComparison:{groups,multi}};
}

function slotTeams(request, candidates, dexEnd, level100, report = () => {}, deep = false, autoSwitch = true, options = {}) {
  return pkcDrainTask(slotTeamsTask(request, candidates, dexEnd, level100, report, deep, autoSwitch, options));
}
function* slotTeamsTask(request, candidates, dexEnd, level100, report = () => {}, deep = false, autoSwitch = true,
  {movableBays, allowExchanges = false, restrictCandidates = false, independentTheme = false, miningStarts, rankPolicy = false, candidateRules = simCandidateRules({})} = {}) {
  const {theme, bay} = request;
  const eligibleAtBay = (mon) => bay === undefined || (mon.reservedBays ?? []).every((reserved) =>
    reserved === bay || movableBays?.has(reserved));
  const shortlistSize = deep ? 27 : 20;
  const sampleTeams = independentTheme ? (deep ? 8 : 4) : (deep ? 52 : 26);
  const score = expeditionScorer(theme, "optimizer", level100);
  const eligible = candidates.filter(eligibleAtBay)
    .map((mon) => ({mon, score: score(mon)}))
    .sort((a, b) => expeditionScoreCompare(a.score, b.score, a.mon, b.mon));
  const route = undergroundRoute(theme, dexEnd, 1, autoSwitch);
  const copySamples = [];
  const samples = new Map();
  const sampleContext = [theme, dexEnd, 1, autoSwitch !== false];
  function* sample(team, units, n, seed) {
    const result = yield* expeditionCachedSampleTask(samples, sampleContext, route, team, units, n, seed);
    copySamples.push({team,...result});
    return result.mean;
  }
  const screen = (units, team) => sample(team, units, 16, 2000);
  const verify = (team, units, onProgress) =>
    expeditionCachedSampleTask(samples, sampleContext, route, team, units, trials, 0, miningStarts, onProgress);
  // v0.4.79: equal combat previews put a friend-lent team (then higher loot bonus) first.
  const comboRank = (a, b) => Math.abs(b.preview - a.preview) > 1e-9 ? b.preview - a.preview :
    Math.abs((b.coverage ?? 0) - (a.coverage ?? 0)) > 1e-9 ? (b.coverage ?? 0) - (a.coverage ?? 0) :
    (b.lent ?? 0) - (a.lent ?? 0) || (b.lootBonus ?? 0) - (a.lootBonus ?? 0);
  const teamRank = (a, b) => Math.abs(a.mean - b.mean) > 1e-9 ? b.mean - a.mean :
    (b.lent ?? 0) - (a.lent ?? 0) || (b.lootBonus ?? 0) - (a.lootBonus ?? 0);
  const currentTeams = [];
  for (const {bay, reason, members} of request.currentTeams ?? []) {
    if (reason) { currentTeams.push({bay, reason}); continue; }
    const team = members.map(({rosterIndex}) => rosterIndex);
    if (new Set(team).size !== 3) { currentTeams.push({bay, reason: "unavailable"}); continue; }
    const units = members.map((mon) => fighter(mon, level100 && isPriorityCandidate(mon)));
    const measured = yield* measureExpeditionCurrentTeam(samples, sampleContext, route, team, units, trials, 0, miningStarts);
    currentTeams.push({bay, lent: members.filter((mon) => mon.lent).length, lootBonus: friendLootBonus(members), ...measured});
    yield;
  }
  const pool = eligible.map(({mon}) => ({mon, unit: fighter(mon, level100 && isPriorityCandidate(mon))}));
  for (const current of restrictCandidates ? [] : request.currentTeams ?? []) {
    if (current.reason) continue;
    for (const mon of current.members) {
      // v0.5.0: a rank-0/unknown current-team member is still measured as the current
      // team, but never re-enters the automatic recommendation pool.
      if (rankPolicy && !simRecommendEligible(mon, candidateRules)) continue;
      if (eligibleAtBay(mon) && !pool.some((entry) => entry.mon.rosterIndex === mon.rosterIndex)) {
        pool.push({mon, unit: fighter(mon, level100 && isPriorityCandidate(mon))});
      }
    }
  }
  const coverage = yield* expeditionMatchupsTask(theme, dexEnd, 1, pool);
  const entries = pool.slice(0, shortlistSize);
  const byId = new Map(pool.map((entry) => [entry.mon.rosterIndex, entry]));
  for (const [index, entry] of entries.entries()) {
    if (index % 4 === 0) report(0, index, entries.length);
    Object.assign(entry, yield* estimateTask(route, [entry.unit, entry.unit, entry.unit], independentTheme ? 24 : trials));
    yield;
  }
  entries.sort((a, b) => Math.abs(a.mean - b.mean) > 1e-9 ? b.mean - a.mean : expeditionTieBreak(a.mon, b.mon));

  // Keep individual leaders and add counters that improve coverage alongside them.
  const specialists = pool.slice(shortlistSize).map((entry) => ({
    entry, coverage: Math.max(...entries.slice(0, 5).map((lead) =>
      expeditionCompatible(entry.mon, lead.mon) ? coverage([lead, entry]) - coverage([lead]) : 0)),
  })).sort((a, b) => Math.abs(b.coverage - a.coverage) > 1e-9 ? b.coverage - a.coverage : expeditionTieBreak(a.entry.mon, b.entry.mon)).slice(0, 6);
  const shortlist = [...entries, ...specialists.map(({entry}) => entry)];
  const combos = [];
  const complementary = [];
  for (let a = 0; a < shortlist.length - 2; a++) {
    for (let b = a + 1; b < shortlist.length - 1; b++) {
      yield;
      if (!expeditionCompatible(shortlist[a].mon, shortlist[b].mon)) continue;
      for (let c = b + 1; c < shortlist.length; c++) {
        if (!expeditionCompatible(shortlist[a].mon, shortlist[c].mon) || !expeditionCompatible(shortlist[b].mon, shortlist[c].mon)) continue;
        const members = [shortlist[a], shortlist[b], shortlist[c]];
        const team = members.map(({mon}) => mon.rosterIndex);
        const units = members.map(({unit}) => unit);
        const combo = {team, units, coverage: coverage(members),
          lent: members.filter(({mon}) => mon.lent).length, lootBonus: friendLootBonus(members.map(({mon}) => mon))};
        if (c < entries.length) combos.push(combo);
        else complementary.push(combo);
      }
    }
  }
  complementary.sort(comboRank);
  const extra = complementary.slice(0, deep ? 144 : 64);
  const keyOf = ({team}) => team.join(",");
  const nearby = new Map();
  const incumbents = [];
  for (const current of currentTeams) {
    if (current.reason) continue;
    const members = current.team.map((id) => byId.get(id));
    if (members.some((entry) => !entry) || members.some((entry, i) =>
      members.slice(0, i).some((other) => !expeditionCompatible(entry.mon, other.mon)))) continue;
    // Benchmark in the saved order and keep it as an eligible slot assignment.
    incumbents.push({team: current.team, units: members.map(({unit}) => unit), coverage: coverage(members), saved: current,
      lent: members.filter(({mon}) => mon.lent).length, lootBonus: friendLootBonus(members.map(({mon}) => mon))});
    members.forEach((_, slot) => {
      for (const entry of shortlist) {
        if (members.includes(entry) || members.some((other, i) => i !== slot && !expeditionCompatible(other.mon, entry.mon))) continue;
        const swap = members.map((other, i) => i === slot ? entry : other);
        const combo = {team: swap.map(({mon}) => mon.rosterIndex), units: swap.map(({unit}) => unit), coverage: coverage(swap),
          lent: swap.filter(({mon}) => mon.lent).length, lootBonus: friendLootBonus(swap.map(({mon}) => mon))};
        nearby.set(keyOf(combo), combo);
      }
    });
  }
  const savedKeys = new Set(incumbents.map(keyOf));
  const candidatesByKey = new Map([...combos, ...extra, ...nearby.values()]
    .filter((combo) => !savedKeys.has(keyOf(combo))).map((combo) => [keyOf(combo), combo]));
  // Six independent searches share the normal simulation stages, but keep
  // a bounded pool of promising teams per theme so all six finish promptly.
  const allPreviews = [...candidatesByKey.values()];
  const previewPool = independentTheme ? [...new Set([
    ...allPreviews.slice(0,deep ? 48 : 24),
    ...allPreviews.slice().sort(comboRank).slice(0,deep ? 96 : 48),
  ])] : allPreviews;
  for (const [index, combo] of previewPool.entries()) {
    if (index % 24 === 0) report(1, index, previewPool.length);
    combo.preview = yield* sample(combo.team, combo.units, 5, 1000);
    yield;
  }
  const byPreview = comboRank;
  previewPool.sort(byPreview);
  const refined = new Set([...previewPool.slice(0, independentTheme ? (deep ? 24 : 12) : (deep ? 104 : 45)),
    ...previewPool.filter((combo) => nearby.has(keyOf(combo))).slice(0, deep ? 28 : 14),
    ...previewPool.slice().sort(comboRank).slice(0, 5)]);
  // Leave choices for assigning teams to several bays without duplicate Pokémon.
  const strongest = previewPool[0]?.team ?? [];
  for (const id of strongest) {
    for (const combo of previewPool.filter(({team}) => !team.includes(id)).slice(0, 4)) refined.add(combo);
  }
  const refinedPool = [];
  for (const [index, combo] of [...refined].entries()) {
    if (index % 4 === 0) report(2, index, refined.size);
    refinedPool.push({...combo, preview: yield* screen(combo.units, combo.team)});
    yield;
  }
  refinedPool.sort(byPreview);
  const selected = new Set([...incumbents, ...refinedPool.slice(0, sampleTeams),
    ...refinedPool.filter((combo) => nearby.has(keyOf(combo))).slice(0, deep ? 16 : 8)]);
  for (const id of strongest) {
    for (const combo of refinedPool.filter(({team}) => !team.includes(id)).slice(0, 3)) selected.add(combo);
  }
  // A narrow shortlist can contain only conflicting forms or Mega Pokémon.
  if (!selected.size) {
    const compatibleTeam = firstExpeditionTeam(pool);
    if (compatibleTeam) selected.add({
      team: compatibleTeam.map(({mon}) => mon.rosterIndex),
      units: compatibleTeam.map(({unit}) => unit),
      lent: compatibleTeam.filter(({mon}) => mon.lent).length,
      lootBonus: friendLootBonus(compatibleTeam.map(({mon}) => mon)),
    });
  }
  const teams = [];
  for (const [index, {team, units, saved}] of [...selected].entries()) {
    const progress = done => report(3, index * trials + done, selected.size * trials);
    progress(0);
    teams.push({team, lent: team.filter((id) => byId.get(id)?.mon.lent).length,
      lootBonus: friendLootBonus(team.map((id) => byId.get(id)?.mon)), ...(saved ?? (yield* verify(team, units, progress)))});
    if (saved) progress(trials);
    yield;
  }
  teams.sort(teamRank);
  const clones = entries.slice(0, 5).map(({mon, mean, low, high}) => ({id: mon.rosterIndex, mean, low, high}));
  const slot = {...request, currentTeams, teams, clones, tested: entries.length};
  Object.defineProperty(slot, "copyCache", {value:{pool:pool.map(entry=>entry.mon),samples:copySamples,teams,currentTeams}});
  if (allowExchanges) {
    const previews = [...previewPool];
    const confirmed = new Map(teams.map((plan) => [plan.team.join(","), plan]));
    const probed = new Map(refinedPool.map(({team, preview}) => [team.join(","), preview]));
    for (const combo of selected) {
      if (candidatesByKey.has(keyOf(combo))) continue;
      previews.push({...combo, preview: yield* sample(combo.team, combo.units, 5, 1000)});
      yield;
    }
    previews.sort(byPreview);
    slot.search = {
      previews,
      fallback(used) {
        const available = pool.filter(({mon}) => !used.has(mon.rosterIndex));
        const members = firstExpeditionTeam(available);
        return members && {team: members.map(({mon}) => mon.rosterIndex), units: members.map(({unit}) => unit),
          lent: members.filter(({mon}) => mon.lent).length, lootBonus: friendLootBonus(members.map(({mon}) => mon))};
      },
      probe(combo) { return pkcDrainTask(this.probeTask(combo)); },
      *probeTask({team, units}) {
        const key = team.join(",");
        if (!probed.has(key)) probed.set(key, yield* screen(units, team));
        return probed.get(key);
      },
      add(combo) { return pkcDrainTask(this.addTask(combo)); },
      *addTask({team, units}) {
        const key = team.join(",");
        if (!confirmed.has(key)) {
          const plan = {team, lent: team.filter((id) => byId.get(id)?.mon.lent).length,
            lootBonus: friendLootBonus(team.map((id) => byId.get(id)?.mon)), ...(yield* verify(team, units))};
          confirmed.set(key, plan);
          teams.push(plan);
          teams.sort(teamRank);
        }
        return confirmed.get(key);
      },
    };
  }
  return slot;
}

function firstExpeditionTeam(pool) {
  for (let a = 0; a < pool.length - 2; a++) {
    for (let b = a + 1; b < pool.length - 1; b++) {
      if (!expeditionCompatible(pool[a].mon, pool[b].mon)) continue;
      for (let c = b + 1; c < pool.length; c++) {
        if (expeditionCompatible(pool[a].mon, pool[c].mon) &&
            expeditionCompatible(pool[b].mon, pool[c].mon)) return [pool[a], pool[b], pool[c]];
      }
    }
  }
  return null;
}

function compareExpeditionAssignments(a, b, objective) {
  const sum = Math.abs(a.sum - b.sum) > 1e-8 ? b.sum - a.sum : 0;
  const peak = Math.abs(a.peak - b.peak) > 1e-8 ? b.peak - a.peak : 0;
  // v0.4.79: equal sums/peaks prefer more teams carrying a lent copy, then a
  // higher total underground loot bonus.
  const tie = (b.lent ?? 0) - (a.lent ?? 0) || (b.loot ?? 0) - (a.loot ?? 0);
  return b.count - a.count || (objective === "sum" ? sum || peak : peak || sum) || tie;
}

function assignSlots(...args) { return pkcDrainTask(assignSlotsTask(...args)); }
function* assignSlotsTask(slots, limit, objective = "peak") {
  const occupied = new Set();
  const assignment = [];
  let best = {plans: [], peak: -1, count: 0, sum: -1, lent: 0, loot: 0};
  let visited = 0;
  function* visit(index, count, peak, sum, lent, loot) {
    if (++visited % 64 === 0) yield;
    if (count + slots.length - index < best.count) return;
    if (best.count === limit && count < limit) {
      const possible = slots.slice(index).map(({teams}) =>
        teams.find(({team}) => team.every((id) => !occupied.has(id))))
        .filter(Boolean).sort((a, b) => b.mean - a.mean).slice(0, limit - count);
      if (possible.length < limit - count) return;
      const possibleScore = {count: limit, peak: Math.max(peak, possible[0].mean),
        sum: sum + possible.reduce((total, plan) => total + plan.mean, 0),
        lent: lent + possible.reduce((total, plan) => total + (plan.lent ?? 0), 0),
        loot: loot + possible.reduce((total, plan) => total + (plan.lootBonus ?? 0), 0)};
      if (compareExpeditionAssignments(possibleScore, best, objective) >= 0) return;
    }
    if (index === slots.length || count === limit) {
      const score = {count, peak, sum, lent, loot};
      if (compareExpeditionAssignments(score, best, objective) < 0) {
        best = {...score, plans: assignment.slice()};
      }
      return;
    }
    for (const plan of slots[index].teams) {
      if (plan.team.some((id) => occupied.has(id))) continue;
      for (const id of plan.team) occupied.add(id);
      assignment[index] = plan;
      yield* visit(index + 1, count + 1, Math.max(peak, plan.mean), sum + plan.mean,
        lent + (plan.lent ?? 0), loot + (plan.lootBonus ?? 0));
      assignment[index] = null;
      for (const id of plan.team) occupied.delete(id);
    }
    yield* visit(index + 1, count, peak, sum, lent, loot);
  }
  yield* visit(0, 0, -1, 0, 0, 0);
  return slots.map(({teams, search, ...slot}, i) => ({...slot, plan: best.plans[i]}));
}

function fillExpeditionCandidates(...args) { return pkcDrainTask(fillExpeditionCandidatesTask(...args)); }
function* fillExpeditionCandidatesTask(slots, plans, limit, objective) {
  const used = new Set(plans.flatMap(({plan}) => plan?.team ?? []));
  let assigned = plans.filter(({plan}) => plan).length;
  let added = false;
  for (const [index, slot] of slots.entries()) {
    if (plans[index].plan || assigned >= limit || !slot.search) continue;
    const {search} = slot;
    const combo = search.previews.find(({team}) => team.every((id) => !used.has(id))) ?? search.fallback(used);
    if (!combo) continue;
    if (search.addTask) yield* search.addTask(combo);
    else search.add(combo);
    for (const id of combo.team) used.add(id);
    assigned++;
    added = true;
  }
  return added ? yield* assignSlotsTask(slots, limit, objective) : plans;
}

function* addExpeditionExchangesTask(slots, plans, limit, objective, report) {
  const pairs = slots.flatMap((_, first) => slots.slice(first + 1).map((__, offset) => [first, first + offset + 1]));
  for (const [index, positions] of pairs.entries()) {
    report(1, index, pairs.length);
    yield;
    const otherPlans = plans.flatMap(({plan}, i) => plan && !positions.includes(i) ? [plan] : []);
    if (limit - otherPlans.length < 2) continue;
    const taken = new Set(otherPlans.flatMap(({team}) => team));
    const otherPeak = otherPlans.reduce((peak, plan) => Math.max(peak, plan.mean), 0);
    const pair = positions.map((i) => slots[i].search);
    const available = pair.map(({previews, fallback}) => {
      const legal = previews.filter(({team}) => team.every((id) => !taken.has(id)));
      if (legal.length) return legal;
      const spare = fallback(taken);
      return spare ? [spare] : [];
    });
    const alternatives = new Map();
    for (const lead of [0, 1]) {
      const follow = 1 - lead;
      for (const first of available[lead].slice(0, 10)) {
        yield;
        const matches = [];
        for (const second of available[follow]) {
          if (second.team.some((id) => first.team.includes(id))) continue;
          matches.push(second);
          if (matches.length === 2) break;
        }
        if (!matches.length) {
          const spare = pair[follow].fallback(new Set([...taken, ...first.team]));
          if (spare) matches.push(spare);
        }
        for (const second of matches) {
          const combos = lead === 0 ? [first, second] : [second, first];
          const key = combos.map(({team}) => team.join(",")).join("/");
          if (alternatives.has(key)) continue;
          const values = [];
          for (const [i, combo] of combos.entries()) {
            values.push(pair[i].probeTask ? yield* pair[i].probeTask(combo) : pair[i].probe(combo));
          }
          alternatives.set(key, {combos, count: 2, sum: values[0] + values[1], peak: Math.max(otherPeak, ...values),
            lent: combos.reduce((n, combo) => n + (combo.lent ?? 0), 0),
            loot: combos.reduce((n, combo) => n + (combo.lootBonus ?? 0), 0)});
        }
      }
    }
    const options = [...alternatives.values()].sort((a, b) => compareExpeditionAssignments(a, b, objective));
    for (const {combos} of options.slice(0, 4)) {
      for (const [i, combo] of combos.entries()) {
        if (pair[i].addTask) yield* pair[i].addTask(combo);
        else pair[i].add(combo);
      }
      yield;
    }
    yield;
  }
}

function completeExpeditionPlans(slots, settings, report = () => {}) {
  return pkcDrainTask(completeExpeditionPlansTask(slots, settings, report));
}
function* completeExpeditionPlansTask(slots, {limit, objective = "peak"}, report = () => {}) {
  report(0, 0, 0);
  yield;
  let plans = yield* assignSlotsTask(slots, limit, objective);
  if (limit > 0 && slots.every(({search}) => search)) {
    plans = yield* fillExpeditionCandidatesTask(slots, plans, limit, objective);
    yield;
    if (limit > 1 && slots.length > 1) {
      yield* addExpeditionExchangesTask(slots, plans, limit, objective, report);
      report(2, 0, 0);
      yield;
      plans = yield* fillExpeditionCandidatesTask(slots, yield* assignSlotsTask(slots, limit, objective), limit, objective);
      yield;
    }
  }
  const assigned = plans.filter(({plan}) => plan).length;
  for (const slot of plans) {
    if (!slot.plan) slot.reason = assigned >= limit ? "daily-limit" : "no-team";
  }
  return plans;
}

const raidLevelHp = (level) => Math.min(2.5, 1 + 1.5 * level / 100);

function raidStatDominates(a, b) {
  if (a.mon.id !== b.mon.id || a.unit.level !== b.unit.level ||
      JSON.stringify(a.unit.moves) !== JSON.stringify(b.unit.moves)) return false;
  const keys = Object.keys(b.unit.stats);
  return a.unit.hp >= b.unit.hp && keys.every(key => a.unit.stats[key] >= b.unit.stats[key]) &&
    (a.unit.hp > b.unit.hp || keys.some(key => a.unit.stats[key] > b.unit.stats[key]) ||
      a.mon.rank > b.mon.rank || (a.mon.rank === b.mon.rank && a.mon.shiny && !b.mon.shiny));
}

function raidMember({mon}) {
  return {id: mon.rosterIndex, level: mon.level,
    ...(mon.guideUid ? {uid: mon.guideUid} : {}),
    ...(mon.formFrom ? {speciesId: mon.id, formFrom: mon.formFrom} : {})};
}

// Use only results already produced during search. Order and the exact form
// are part of the key: a different slot order is not the same experiment.
function raidLineupKey(team) {
  return team.map(({mon}) => mon.rosterIndex + ":" + mon.id).join(",");
}

function raidCachedCopyGroups(team, pool, compatible, samples) {
  if (!team?.length) return [];
  const byKey = new Map();
  for (const {team: lineup, result} of samples) {
    if (!result) continue;
    const key = raidLineupKey(lineup);
    if (!byKey.has(key) || byKey.get(key).trials < result.trials) byKey.set(key, result);
  }
  return team.flatMap((original, slot) => {
    const copies = pool.filter(entry => entry.mon.id === original.mon.id &&
      entry.mon.rosterIndex !== original.mon.rosterIndex &&
      team.every((other, index) => index === slot || compatible(entry, other)));
    if (!copies.length) return [];
    return [{slot, member: raidMember(original), alternatives: copies.map(copy => {
      const lineup = team.slice();
      lineup[slot] = copy;
      const sample = byKey.get(raidLineupKey(lineup));
      const result = sample ? {wins: sample.wins, trials: sample.trials, clearSeconds: sample.clearSeconds,
        clearActions: sample.clearActions, lossSeconds: sample.lossSeconds, damage: sample.damage} : null;
      return {member: raidMember(copy), result};
    })}];
  });
}

// Same-species differences in a 100/200/500 trial search can be sampling noise.
// Recheck only up to two close one-slot copies against the same selected lineup.
// The display-only cache functions above never invoke run().
const raidCopyVerifyTrials = 2000;
const raidCopyVerifyLimit = 2;

function raidCloseTeamComparison(a, b) {
  if (!a?.trials || !b?.trials || a.wins + b.wins === 0) return false;
  const pa = a.wins / a.trials, pb = b.wins / b.trials;
  const margin = Math.max(.03, Math.min(.12, 2 * Math.sqrt(
    pa * (1 - pa) / a.trials + pb * (1 - pb) / b.trials)));
  if (Math.abs(pa - pb) > margin) return false;
  if (pa !== pb || a.clearSeconds == null || b.clearSeconds == null) return true;
  return Math.abs(a.clearSeconds - b.clearSeconds) <= Math.max(3, .1 * Math.min(a.clearSeconds, b.clearSeconds));
}

function* raidCopyRecheckTask(team, best, pool, compatible, samples, benchmark, compare, report = () => {}) {
  if (!team.length || best.trials >= raidCopyVerifyTrials) return null;
  const byKey = new Map();
  for (const {team: lineup, result} of samples) {
    const key = raidLineupKey(lineup);
    if (result && (!byKey.has(key) || byKey.get(key).trials < result.trials)) byKey.set(key, result);
  }
  const baseRate = best.wins / best.trials;
  const choices = [];
  for (const [slot, original] of team.entries()) {
    for (const copy of pool) {
      if (copy.mon.id !== original.mon.id || copy.mon.rosterIndex === original.mon.rosterIndex ||
        !team.every((other, index) => index === slot || compatible(copy, other))) continue;
      const lineup = team.slice();
      lineup[slot] = copy;
      const sample = byKey.get(raidLineupKey(lineup));
      // Do not spend extra time on clearly inferior copies. A missing sample
      // may be a stronger owned copy excluded by an early shortlist.
      if (sample) {
        const p = sample.wins / sample.trials;
        const noise = Math.min(.15, Math.max(.05, 2.5 * Math.sqrt(
          (baseRate * (1 - baseRate) + .005) / best.trials +
          (p * (1 - p) + .005) / sample.trials)));
        if (baseRate - p > noise) continue;
      } else if (!(original.mon.lent && !copy.mon.lent) && !raidStatDominates(copy, original)) continue;
      choices.push({lineup, sample, ownReplacement: original.mon.lent && !copy.mon.lent});
    }
  }
  choices.sort((a,b) => {
    if (a.sample && b.sample) return compare(a.sample,b.sample) || Number(b.ownReplacement)-Number(a.ownReplacement);
    return Number(Boolean(b.sample))-Number(Boolean(a.sample)) || Number(b.ownReplacement)-Number(a.ownReplacement);
  });
  const rivals = choices.slice(0, raidCopyVerifyLimit);
  if (!rivals.length) return null;
  let selected = team;
  report(0, rivals.length + 1);
  let result = yield* benchmark(team, raidCopyVerifyTrials, (done,total)=>report(done/total,rivals.length+1));
  for (const [index, {lineup}] of rivals.entries()) {
    report(index + 1, rivals.length + 1);
    const alternative = yield* benchmark(lineup, raidCopyVerifyTrials, (done,total)=>report(index+1+done/total,rivals.length+1));
    if (compare(alternative,result) < 0) {
      selected = lineup;
      result = alternative;
    }
  }
  report(rivals.length + 1, rivals.length + 1);
  return {team:selected, result, checked:rivals.length + 1};
}

// Expose only already evaluated exact lineups that replace same-species copies
// at two or more positions. Never create the Cartesian product or run battles.
function raidCachedMultiCopies(team, groups, samples) {
  if (groups.length < 2) return [];
  const allowed = new Map(groups.map(group => [group.slot,new Set(group.alternatives.map(({member}) => member.id))]));
  const byKey = new Map();
  for (const {team:lineup,result} of samples) {
    if (!result || lineup.length !== team.length) continue;
    const changes = [];
    for (let i=0;i<team.length;i++) {
      const original=team[i].mon, copy=lineup[i].mon;
      if (original.id !== copy.id || original.rosterIndex !== copy.rosterIndex && !allowed.get(i)?.has(copy.rosterIndex)) {
        changes.length=0; break;
      }
      if (original.rosterIndex !== copy.rosterIndex) changes.push([i,copy.rosterIndex]);
    }
    if (changes.length < 2) continue;
    const key=changes.map(change=>change.join(":")).join(",");
    if (!byKey.has(key) || byKey.get(key).result.trials < result.trials) byKey.set(key,{key,result:{
      wins:result.wins,trials:result.trials,clearSeconds:result.clearSeconds,clearActions:result.clearActions,
      lossSeconds:result.lossSeconds,damage:result.damage}});
  }
  return [...byKey.values()];
}

function raidCanEvolve(mon, stone, inventory) {
  const stock = mon.shiny ? inventory.shinyStones : inventory.normalStones;
  return (stock?.[stone.key] ?? 0) > 0 &&
    (!inventory.linkedRegion || ((mon.region === inventory.linkedRegion) === (stone.region === inventory.linkedRegion))) &&
    !inventory.owned?.some(entry => entry.id === stone.id && (mon.shiny ? entry.shiny : entry.quantity - entry.shiny));
}

function raidFormEntries(candidates, inventory, makeEntry) {
  if (!inventory) return [];
  const forms = [];
  for (const mon of candidates) {
    if (mon.away) continue;
    for (const stone of eliteGrowthData.stones) {
      const profile = gameData.dex[stone.id];
      if (mon.id === stone.base && profile && raidCanEvolve(mon, stone, inventory)) {
        forms.push(makeEntry({...mon, id: stone.id, profile, formFrom: mon.id}));
      }
    }
  }
  return forms;
}

// v0.5.6 (issue #76): 가상 편성의 후보 제외 목록을 워커 쪽 후보(메가진화 폼 포함)에도 적용한다.
//  - uids: 보유 개체 키(guideUid / "r:<rosterIndex>")
//  - forms: 도감 ID(폼 ID 포함) 전체 제외 — 메가·원시·지역폼
//  - species: 기본 종 ID(같은 종 전체 — 그 종의 폼 포함)
//  - virtualForms: 보유 개체 1마리 제외가 전체 도감 가상 후보까지 막지 않도록,
//    가상 후보(rosterIndex < 0)에는 같은 도감 ID로만 적용한다.
function raidExclusionMatch(mon, spec) {
  if (!mon || !spec) return false;
  if (mon.guideUid && spec.uids?.includes(mon.guideUid)) return true;
  const id = String(mon.id);
  if (spec.forms?.includes(id)) return true;
  if (spec.virtualForms?.includes(id) && (mon.virtual || Number(mon.rosterIndex) < 0)) return true;
  const base = String(projectionBase(mon.id));
  return Boolean(spec.species?.includes(id) || spec.species?.includes(base));
}

function raidShortTeam(team, best, run, compare, report = () => {}) {
  return pkcDrainTask(raidShortTeamTask(team, best, run, compare, report));
}
function* raidShortTeamTask(team, best, run, compare, report = () => {}) {
  if (team.length !== 6 || best.wins !== (best.trials ?? trials) || best.clearSeconds == null) return null;
  const tested = new Map();
  let faster = null;
  let parents = [{team, clearSeconds: best.clearSeconds}];
  for (let size = team.length - 1; size > 0 && parents.length; size--) {
    const variants = new Map();
    for (const parent of parents) {
      for (let index = 0; index < parent.team.length; index++) {
        const members = parent.team.filter((_, slot) => slot !== index);
        const key = members.map(({mon}) => mon.rosterIndex).join(",");
        const result = variants.get(key);
        if (!result || parent.clearSeconds > result.parentTime) {
          variants.set(key, {members, parentTime: parent.clearSeconds});
        }
      }
    }
    parents = [];
    for (const [key, {members, parentTime}] of variants) {
      report(size, tested.size);
      const result = {team: members, ...(yield* runRaidTask(run, members, trials))};
      tested.set(key, result);
      yield;
      if (result.wins !== trials || result.clearSeconds == null || result.clearSeconds >= parentTime) continue;
      parents.push(result);
      if (!faster || compare(result, faster) < 0) faster = result;
    }
  }
  if (!faster) return null;
  return {tested: tested.size, better: {...faster,
    team: faster.team.map(raidMember),
    removed: team.filter((entry) => !faster.team.includes(entry))
      .map(raidMember),
  }};
}

function* raidMegaAlternativesTask(team, pool, compatible, run, compare, deep) {
  const variants = new Map();
  const mega = team.find(entry => entry.mon.profile.mega);
  for (const next of pool) {
    if (!next.mon.profile.mega) continue;
    yield;
    const occupied = team.find(entry => entry.mon.rosterIndex === next.mon.rosterIndex);
    if (occupied?.mon.profile.mega || (occupied && mega)) continue;
    for (const slot of occupied ? [occupied] : mega ? [mega] : team) {
      if (slot.mon.profile.name === next.mon.profile.name) continue;
      const lineup = team.map(entry => entry === slot ? next : entry);
      if (!lineup.every((entry, index) => lineup.slice(0, index).every(other => compatible(entry, other)))) continue;
      const key = lineup.map(({mon}) => mon.rosterIndex + ":" + mon.id).sort().join(",");
      if (!variants.has(key)) {
        variants.set(key, {lineup, changes: [{from: slot.mon.id, to: next.mon.id}],
          estimate: yield* runRaidTask(run, lineup, deep ? 20 : 12)});
        yield;
      }
    }
  }
  const finalists = [...variants.values()].sort((a, b) => compare(a.estimate, b.estimate)).slice(0, deep ? 8 : 4);
  const tested = [];
  for (const {lineup, changes} of finalists) {
    tested.push({changes, ...(yield* runRaidTask(run, lineup, trials))});
    yield;
  }
  return tested.sort(compare);
}

// A reserve is a tested one-slot replacement, not an unrelated clone rank.
function* raidEntryAlternativesTask(team, ranked, compatible, preview, run, compare) {
  if(team.length!==6)return [];
  const variants=[];
  for(const [slot,from] of team.entries()) {
    const others=team.filter((_,i)=>i!==slot);
    const choices=ranked.map(row=>row.entry).filter(entry=>entry!==from &&
      !team.some(member=>member.mon.id===entry.mon.id) && others.every(other=>compatible(entry,other))).slice(0,18);
    const estimated=choices.map(to=>{
      const lineup=team.map((entry,i)=>i===slot?to:entry);
      return {from,to,lineup,estimate:preview(lineup).result,slot};
    }).sort((a,b)=>compare(a.estimate,b.estimate)).slice(0,3);
    variants.push(...estimated);
    yield;
  }
  const tested=[];
  for(const row of variants){ tested.push({...row,result:yield* runRaidTask(run,row.lineup,trials)}); yield; }
  tested.sort((a,b)=>compare(a.result,b.result));
  const result=[], used=new Set(), slots=new Set();
  for(const uniqueSlot of [true,false]) for(const row of tested){
    if(result.length>=4)break;
    if(used.has(row.to.mon.id)||uniqueSlot&&slots.has(row.slot))continue;
    used.add(row.to.mon.id);slots.add(row.slot);
    result.push({from:raidMember(row.from),to:raidMember(row.to),slot:row.slot,
      team:row.lineup.map(raidMember),...row.result});
  }
  return result.sort(compare);
}

// Direct projection with only some slots fixed: keep the fixed entries in their
// slots and search the empty slots from the full-dex candidate specs.
// Fixed members always keep the user's rank/shiny/taste; auto-filled members are
// rank V, Lv.100, non-shiny, no taste, and every combination passes the same
// projectionTeamError rules the exact custom projection uses.
const rankFiveFillResultLimit = 8;
const rankFiveFillVerifyCap = 500;
function rankFiveFillBenchmark(options) {
  return pkcDrainTask(rankFiveFillBenchmarkTask(options));
}
function* rankFiveFillBenchmarkTask({fixedEntries, fillEntries, emptySlots, foeTypes, threat, elite, worldBoss = false, compare, run, trials, deep, progress}) {
  const size = 6;
  const scoreTargets = Array.isArray(threat?.phases) && threat.phases.length ? threat.phases.map(({type}) => [type]) : [foeTypes];
  const emptyCount = emptySlots.length;
  if (emptyCount < 1 || emptyCount > 5 || fixedEntries.length + emptyCount !== size) {
    return {combos: [], compared: 0, fillMembers: []};
  }
  const compatible = (a, b) => a.mon.rosterIndex !== b.mon.rosterIndex && a.mon.id !== b.mon.id &&
    !(a.mon.guideUid && a.mon.guideUid === b.mon.guideUid) &&
    !projectionTeamError([a.mon, b.mon], false, {worldBoss});
  const fixedLegal = fixedEntries.every((entry, index) => fixedEntries.slice(0, index).every((other) => compatible(entry, other)));
  if (!fixedLegal || (worldBoss && fixedEntries.some(entry => entry.mon.lent))) return {combos: [], compared: 0, fillMembers: []};
  const pool = fillEntries.filter((entry) => (!worldBoss || !entry.mon.lent) && fixedEntries.every((fixed) => compatible(entry, fixed)));
  if (!pool.length) return {combos: [], compared: 0, fillMembers: []};

  // v0.5.6 (issue #76): 같은 개체의 원본과 메가진화 폼은 rosterIndex 가 같으므로
  // 채우기 후보 키/정렬에 도감 ID(폼 ID)를 함께 넣는다.
  const byRoster = (a, b) => a.mon.rosterIndex - b.mon.rosterIndex || a.mon.id - b.mon.id;
  const sortFills = (fills) => fills.slice().sort(byRoster);
  const keyOf = (fills) => fills.map((entry) => entry.mon.rosterIndex + ":" + entry.mon.id).join(",");
  const assemble = (fills) => {
    const team = new Array(size).fill(null);
    for (const entry of fixedEntries) team[-entry.mon.rosterIndex - 1] = entry;
    fills.forEach((entry, index) => { team[emptySlots[index]] = entry; });
    return team;
  };
  const legalFills = (fills) => fills.every((entry, index) => fills.slice(0, index).every((other) => compatible(entry, other)));

  // 1) Individual screen: the same clone test the full-dex search uses, plus the
  //    elite score heuristic so support Pokémon near the top are not missed.
  const screenTrials = 8;
  const scored = [];
  for (const [index, entry] of pool.entries()) {
    if (index % 12 === 0) progress(0, index, pool.length);
    scored.push({entry, clone: yield* runRaidTask(run, Array(size).fill(entry), screenTrials),
      heuristic: scoreCandidate({...entry.mon, rank: eliteEffectiveRank(entry.mon.rank, threat.tier)}, scoreTargets, true, threat, elite)});
    yield;
  }
  progress(0, pool.length, pool.length);
  yield;
  const cloneOrder = scored.slice().sort((a, b) => compare(b.clone, a.clone) || b.heuristic - a.heuristic);
  const heuristicOrder = scored.slice().sort((a, b) => b.heuristic - a.heuristic);
  const shortlistLimit = emptyCount === 1 ? 32 : 24;
  const shortlist = [];
  for (const row of [...cloneOrder.slice(0, 16), ...heuristicOrder.slice(0, 10)]) {
    if (shortlist.length >= shortlistLimit) break;
    if (!shortlist.includes(row.entry)) shortlist.push(row.entry);
  }

  const previewTrials = 8;
  const evaluated = new Map();
  function evaluate(fills) {
    const sorted = sortFills(fills);
    const key = keyOf(sorted);
    if (evaluated.has(key)) return evaluated.get(key);
    if (!legalFills(sorted)) return null;
    const team = assemble(sorted);
    if (team.some((entry) => !entry)) return null;
    const row = {key, fills: sorted, team, result: run(team, previewTrials)};
    evaluated.set(key, row);
    return row;
  }
  const unique = (rows) => {
    const seen = new Set();
    return rows.filter((row) => row && !seen.has(row.key) && (seen.add(row.key), true));
  };
  const orderedRows = (rows) => unique(rows).sort((a, b) => compare(a.result, b.result));

  // 2) Seeds: greedy picks in clone order and heuristic order.
  function greedy(order) {
    const picks = [];
    for (const entry of order) {
      if (picks.length === emptyCount) break;
      if (picks.every((other) => compatible(entry, other))) picks.push(entry);
    }
    return picks.length === emptyCount ? picks : null;
  }
  const seeds = [greedy(cloneOrder.map((row) => row.entry)), greedy(heuristicOrder.map((row) => row.entry))]
    .filter(Boolean).map(evaluate).filter(Boolean);
  const beamWidth = 4;
  let beam = orderedRows(seeds).slice(0, beamWidth);
  if (!beam.length) return {combos: [], compared: 0, fillMembers: []};

  // 3) Beam search: re-choose each empty slot from the shortlist while keeping the
  //    fixed slots untouched. Two sweeps cover exchanges after earlier slot picks.
  const rounds = emptyCount === 1 ? 1 : 2;
  for (let round = 0; round < rounds; round++) {
    for (let position = 0; position < emptyCount; position++) {
      const next = [];
      for (const row of beam) {
        for (const entry of shortlist) {
          if (row.fills.some((filled) => filled === entry || filled.mon.id === entry.mon.id)) continue;
          const trial = row.fills.slice();
          trial[position] = entry;
          const found = evaluate(trial);
          if (found) next.push(found);
          yield;
        }
      }
      if (next.length) beam = orderedRows([...beam, ...next]).slice(0, beamWidth);
      progress(1, round * emptyCount + position + 1, rounds * emptyCount);
      yield;
    }
  }

  // 4) Re-verify the best previews with a medium sample, then a capped sample so
  //    every listed combo gets the same comparison budget.
  const verifyTrials = Math.min(trials, rankFiveFillVerifyCap);
  const all = orderedRows([...evaluated.values()]);
  const middleTrials = Math.min(Math.max(verifyTrials, previewTrials), 48);
  const middlePool = [];
  const middleChoices = all.slice(0, deep ? 16 : 12);
  for (const [index, row] of middleChoices.entries()) {
    progress(2, index, middleChoices.length);
    if (middleTrials === previewTrials) { middlePool.push(row); continue; }
    middlePool.push({...row, result: yield* runRaidTask(run, row.team, middleTrials)});
    yield;
  }
  const middleRanked = middlePool.slice().sort((a, b) => compare(a.result, b.result));
  progress(2, middleChoices.length, middleChoices.length);
  yield;
  const finalists = middleRanked.slice(0, rankFiveFillResultLimit);
  const verified = [];
  for (const [index, row] of finalists.entries()) {
    progress(3, index * verifyTrials, finalists.length * verifyTrials);
    verified.push({...row, result: yield* runRaidTask(run, row.team, verifyTrials, done =>
      progress(3, index * verifyTrials + done, finalists.length * verifyTrials))});
    yield;
  }
  progress(3, finalists.length * verifyTrials, finalists.length * verifyTrials);
  yield;
  verified.sort((a, b) => compare(a.result, b.result));
  const fillMembers = [];
  const seenMembers = new Set();
  for (const row of verified) for (const entry of row.fills) {
    const memberKey = entry.mon.rosterIndex + ":" + entry.mon.id;
    if (seenMembers.has(memberKey)) continue;
    seenMembers.add(memberKey);
    const {id, rosterIndex, rank, shiny, shinyBonus, taste, formFrom} = entry.mon;
    fillMembers.push({id, rosterIndex, rank, shiny, shinyBonus, taste, ...(formFrom ? {formFrom, speciesId: id} : {})});
  }
  return {combos: verified.map((row, index) => ({rank: index + 1, team: row.team.map(raidMember),
    fills: row.fills.map((entry) => entry.mon.rosterIndex),
    fillSpecies: row.fills.map((entry) => entry.mon.id),
    fillForms: row.fills.map((entry) => entry.mon.formFrom ?? null), ...row.result})),
    compared: evaluated.size, fillMembers, verifyTrials};
}

function raidBenchmarks(kind, candidates, threat, screen, level100, growthSettings, deep = false, progressContext = {}) {
  return pkcDrainTask(raidBenchmarksTask(kind, candidates, threat, screen, level100, growthSettings, deep, progressContext));
}
function* raidBenchmarksTask(kind, candidates, threat, screen, level100, growthSettings, deep = false, progressContext = {}) {
  const {target, foeTypes, tier} = threat;
  const worldBossLegal = mon => !screen.worldBoss || (!mon.lent && arceusBaseOf(mon.id) !== 493);
  if (!screen.exactProjection && !screen.fillProjection) candidates = candidates.filter(worldBossLegal);
  // v0.6.40: a 3-type Arceus elite switches type at the 2/3 and 1/3 HP lines; score
  // candidates against each of the three types separately (average coverage, worst case).
  const scoreTargets = Array.isArray(threat.phases) && threat.phases.length ? threat.phases.map(({type}) => [type]) : [foeTypes];
  // v0.5.6 (issue #76): includeMega OFF면 탐색 후보에서 메가·원시폼(profile.mega)과
  // 보유 개체의 메가진화 폼(raidFormEntries)을 뺀다. 사용자가 직접 고정한 자리
  // (exactProjection·fillProjection 의 fixedEntries·currentTeam)는 그대로 계산한다.
  const includeMega = screen.includeMega !== false;
  const elite = kind === "elite" || screen.legendaryMega;
  const timedRaid = screen.timedMega ? timedMegaRaids[screen.target] : null;
  const regional = !elite && !timedRaid && screen.encounter === "raid";
  const zone = normalZoneRules[screen.zone ?? screen.target] ?? normalZoneRules[screen.target];
  const normalZone = !elite && !timedRaid && !regional;
  if (normalZone && !zone) throw new Error("Missing normal zone rules");
  const size = elite ? 6 : screen.size;
  const cap = elite ? 100 : screen.level;
  const eliteBase = genesectDriveZones.includes(screen.zone) ? 649 : screen.zone;
  const [hpFactor, powerFactor] = elite
    ? (simulationData.knobs[screen.target] ?? simulationData.knobs[eliteBase])?.[tier - 1] ?? [1, 1]
    : [1, 1];
  const [shinyHp, shinyPower] = elite && screen.chroma
    ? shinyEliteKnobs[screen.target] ?? shinyEliteKnobs[eliteBase] ?? [1, 1] : [1, 1];
  // v0.6.354: a.CONFIG.ELITE.CHROMA.STAT — chroma elite static encounters carry sb = 15
  // (previously the default 10% shiny bonus), so the shiny elite/chroma-Mega boss stat boost is 15%.
  const boss = fighter({id: screen.target, profile: {...target, types: foeTypes}, level: cap, rank: tier ?? 0,
    shiny: regional || Boolean(screen.chroma || timedRaid && screen.megaShiny),
    shinyBonus: screen.chroma ? 0.15 : .1}, false, tier);
  // v0.6.40 Arceus world boss elite/chroma uses the 3-type hpx coefficients
  // ([chromaHP, eliteHP, chromaPower, elitePower], default [1.28, 1.64, 1.18, 1.27]) with the
  // world-boss step tables _e / Oe; the single-form path multiplies ELITE_ADJ × _e / Oe.
  const arceusElite = elite && Boolean(screen.worldBoss || arceusBaseOf(screen.target) === 493);
  const arceusTrio = arceusElite && Array.isArray(screen.trio) && new Set(screen.trio).size === 3 && screen.trio.length === 3
    ? {types: screen.trio.filter((type) => arceusPlateForm(type)).slice(0, 3),
       hpx: (Array.isArray(screen.trioHpx) && screen.trioHpx.length === 4 && screen.trioHpx.every(value => Number.isFinite(Number(value)) && Number(value) > 0) ? screen.trioHpx : arceusRules.DEFAULT_HPX)
         .map((value) => Number(value) || 0)}
    : null;
  let battleOptions;
  if (elite) {
    boss.hp = Math.floor(boss.stats.hp * raidLevelHp(cap) * 4.5 * 2.7 * hpFactor * shinyHp);
    battleOptions = {power: powerFactor * shinyPower};
    if (arceusElite) {
      const step = screen.chroma ? arceusRules.HP_STEP.length - 1 : Math.max(1, Math.min(5, Number(tier) || 1)) - 1;
      const hpx = arceusTrio && arceusTrio.types.length === 3 ? arceusTrio.hpx : null;
      const hpPower = hpx ? (screen.chroma ? hpx[0] : hpx[1]) * arceusRules.HP_STEP[step]
        : arceusRules.ELITE_BASE_HP * hpFactor * shinyHp * arceusRules.HP_STEP[step];
      const powerPower = hpx ? (screen.chroma ? hpx[2] : hpx[3]) * arceusRules.POWER_STEP[step]
        : powerFactor * shinyPower * arceusRules.POWER_STEP[step];
      boss.hp = Math.floor(boss.stats.hp * raidLevelHp(cap) * 4.5 * hpPower);
      battleOptions = {power: powerPower, burst: "judgment"};
      if (hpx) battleOptions.trio = arceusTrio.types.map((type) => ({id: arceusPlateForm(type), type}));
    } else if (screen.legendaryMega) {
      battleOptions.burst = threat.rage?.key;
      battleOptions.weather = legendaryMegaWeatherDamage[screen.target] ?? {};
    }
  } else if (timedRaid) {
    boss.hp = boss.stats.hp * raidLevelHp(cap) * 1.1 * 4.5 * timedRaid.hp;
    battleOptions = {power: timedRaid.power, weather: timedRaid.weather, aura: true, wild: true, alternateCounter: true};
  } else if (regional) {
    const config = regionalRaidRules;
    const bst = Object.values(target.stats).reduce((sum, stat) => sum + stat, 0);
    const ratio = config.BST_REF / bst;
    const adjustment = config.ADJ[screen.target] ?? 1;
    const weatherKey = screen.raidWeatherKey ?? foeTypes.map((type) => config.typeWeather[type]).find(Boolean);
    const weather = {...config.weather[weatherKey]};
    if (weatherKey) for (const type of foeTypes) weather[type] = (weather[type] ?? 1) * config.weatherBoost;
    const hpPower = screen.raidHpPower ?? config.HP * ratio ** config.HP_EXP * adjustment;
    const power = screen.raidPower ?? config.POWER * ratio ** config.POWER_EXP * adjustment;
    boss.hp = Math.floor(boss.stats.hp * raidLevelHp(cap) * 1.1 * 4.5 * hpPower);
    // app.js f.raid: boss HP x raid aura only; power stays f.power (no aura^2).
    battleOptions = {power, weather: screen.raidWeather ?? weather,
      alternateCounter: true, aura: "hp", auraOwn: screen.size ?? 2};
  } else {
    const modifiers = zone.formKnobs?.[screen.target] ?? zone;
    boss.hp = boss.stats.hp * raidLevelHp(cap) * 4.5 * (modifiers.hp ?? zone.hp);
    battleOptions = {power: modifiers.power ?? zone.power, aura: true, counter: zone.counter, burst: zone.burst,
      weather: regionalRaidRules.weather[zone.weather] ?? {}};
  }
  if (!boss.moves.length) {
    boss.moves = threat.available.map((move) => [move.type, move.category, move.power, move.accuracy / 100, move.key]);
  }
  const project = (mon) => ({
    ...mon, auraLevel: level100 && isPriorityCandidate(mon) ? 100 : mon.level,
    level: Math.min(timedRaid && screen.megaInChapter ? 100 : cap, level100 && isPriorityCandidate(mon) ? 100 : mon.level),
  });
  const projected = (screen.exactProjection || screen.fillProjection ? candidates
    : candidates.filter(mon => includeMega || !mon.profile?.mega)).map(project);
  function makeEntry(mon) {
    const unit = fighter(mon, false, tier);
    if (normalZone) unit.hp = Math.floor(unit.stats.hp * raidLevelHp(mon.level));
    return {mon, unit, main: bestAttack(boss, unit), combatant: eliteCombatant(mon, unit.stats, unit.hp, unit.moves)};
  }
  const entries = growthSettings ? [] : projected.map(makeEntry);
  const currentEntries = growthSettings ? [] : (screen.currentTeam ?? []).filter(worldBossLegal).map((mon) => makeEntry(project(mon)));
  const allies = (screen.worldBoss ? [] : screen.raidAllies ?? []).filter((mon) => gameData.dex[mon.id])
    .map((mon) => makeEntry({...mon, profile: gameData.dex[mon.id], level: Math.min(cap, mon.level)}).combatant);
  const arenaZone = [38601,38602,38603].includes(Number(screen.zone??screen.target)) ? 386 : screen.zone??screen.target;
  if(elite&&!eliteRulesData.zones[arenaZone]&&!battleOptions.weather){
    battleOptions.weather=regionalRaidRules.weather[normalZoneRules[arenaZone]?.weather]??{};
    if(threat.rage?.key)battleOptions.burst=threat.rage.key;
  }
  // Only an explicitly observed matching zone can override the static zone weather.
  // An empty weatherDamage object or an explicit clear sky is authoritative.
  if (!screen.legendaryMega && !screen.worldBoss && !timedRaid && !regional) {
    if (screen.battleWeather != null) battleOptions.weather = screen.battleWeather;
    else if (screen.battleWeatherKey !== undefined) battleOptions.weather = regionalRaidRules.weather[screen.battleWeatherKey] ?? {};
  }
  const bossCombatant = eliteCombatant({id: screen.target, profile: {...target, types: foeTypes}, level: cap},
    boss.stats, boss.hp, boss.moves);
  const battle = makeEliteBattle(bossCombatant, arenaZone, tier, screen.night, battleOptions);
  if (kind === "daily-raid") {
    return yield* dailyRaidBenchmarksTask(entries, currentEntries, screen, deep, makeEntry, boss, battle);
  }
  const unitsFor = team => [...team.map(({combatant}) => combatant), ...allies];
  const run = (team, count, report) => battle(unitsFor(team), count, report);
  run.task = (team, count, report) => battle.task(unitsFor(team), count, report);

  if (screen.exactProjection) {
    // v0.5.0 review #5: mode-aware team validation (elite / legendary Mega capture
    // allow 1..6 members with empty slots; full-six modes keep the 6-member rule).
    const error = projectionLineupError(candidates, {mode: kind, legendaryMega: Boolean(screen.legendaryMega), worldBoss: Boolean(screen.worldBoss)});
    if (error) throw new Error(error);
    const report = searchProgress(["전투 계산"], progressContext.index, progressContext.total, progressContext.label);
    report(0, 0, trials);
    yield;
    const exactResult = yield* runRaidTask(run, entries, trials, (done, total) => report(0, done, total));
    yield;
    return {best:{team:entries.map(raidMember), ...exactResult},
      exact:true, compared:1};
  }
  if (growthSettings) {
    const cache = new WeakMap();
    const benchTeam = team => team.map(mon => {
      if (!cache.has(mon)) cache.set(mon, makeEntry(project(mon)));
      return cache.get(mon);
    });
    const bench = (team, count) => run(benchTeam(team), count);
    const benchTask = (team, count) => runRaidTask(run, benchTeam(team), count);
    const compatible = elite ? eliteGrowthCompatible : regional ? teamRaidCompatible : expeditionCompatible;
    return yield* growthGuideTask(candidates, growthSettings, {
      size, compatible, compare: raidGrowthCompare, battle: bench, battleTask: benchTask, previewCount: 10,
      supported: (id) => Boolean(eliteRulesData.learned[id]?.some(([, move]) => eliteRulesData.moves[move]?.power)),
      score: (mon) => scoreCandidate({...project(mon), rank: eliteEffectiveRank(mon.rank, tier)},
        scoreTargets, false, threat, elite),
      context: {kind, tier, cap, regional, allyCount: allies.length},
    });
  }

  const compare = (a, b) => compareBattleSuccess(a, b) ||
    b.damage - a.damage || (b.lossSeconds ?? 0) - (a.lossSeconds ?? 0);
  const progress = searchProgress(["개체별 전투", "교체 조합 탐색", "유력 편성 재검증", `최종 편성 ${trials}회 비교`, "접전 및 동종 개체 재검증", "적은 인원 검증", "메가 대안 비교"],
    progressContext.index, progressContext.total, progressContext.label, [.08,.17,.10,.40,.15,.05,.05]);
  const excludeSpec = screen.excludeSpec ?? null;
  const formPool = screen.fillProjection ? screen.fillMons ?? []
    : [...(screen.formCandidates ?? []), ...(screen.restrictCandidates ? [] : screen.currentTeam ?? []), ...candidates];
  const formSources = new Map(formPool.filter(worldBossLegal).map(mon => [mon.rosterIndex, mon]));
  const formEntries = includeMega && screen.megaInventory
    ? raidFormEntries(formSources.values(), screen.megaInventory, mon => makeEntry(project(mon)))
      .filter((entry) => !raidExclusionMatch(entry.mon, excludeSpec))
    : [];
  if (screen.fillProjection) {
    const fixedEntries = entries;
    const fixedSlots = projected.map((mon) => -mon.rosterIndex - 1);
    const validSlots = fixedSlots.every((slot) => Number.isInteger(slot) && slot >= 0 && slot < size) &&
      new Set(fixedSlots).size === fixedSlots.length;
    if (!validSlots) throw new Error("Invalid fixed slots");
    const emptySlots = Array.from({length: size}, (_, slot) => slot).filter((slot) => !fixedSlots.includes(slot));
    // v0.5.0: the unified lineup fill passes actual mon snapshots (fillMons) so owned
    // candidates keep their real level/rank/bonuses; virtual full-dex candidates are
    // built explicitly as Lv.100 rank V objects by the panel.
    // v0.5.6 (issue #76): 보유 개체의 메가진화 폼(formEntries)도 같은 빈 자리 후보로
    // 넣어, 본 비교(elite)에서 나온 "야도란 → 메가야도란" 과 같은 개체를 평가한다.
    const fillEntries = (screen.fillMons ?? (screen.fillCandidates ?? []).map((spec, index) => projectionMember(spec, 1000 + index)))
      .filter((mon) => mon && !raidExclusionMatch(mon, excludeSpec) && (includeMega || !mon.profile?.mega))
      .map((mon) => makeEntry(project(mon)));
    return yield* rankFiveFillBenchmarkTask({fixedEntries, fillEntries: [...fillEntries, ...formEntries], emptySlots, foeTypes, threat, elite,
      worldBoss: Boolean(screen.worldBoss), compare, run, trials, deep,
      progress: searchProgress(["빈 자리 후보 평가", "빈 자리 조합 탐색", "유력 조합 재검증", "최종 조합 비교"],
        progressContext.index, progressContext.total, progressContext.label, [.10,.20,.10,.60])});
  }
  const pool = [...entries, ...formEntries];
  const ranked = [];
  for (const [index, entry] of pool.entries()) {
    if (index === 0 || index % 8 === 0) progress(0, index, pool.length);
    ranked.push({entry, ...(yield* runRaidTask(run, Array(size).fill(entry), screen.fullDexProjection ? 16 : trials))});
    yield;
  }
  ranked.sort(compare);
  const rows = ranked.filter(({entry}) => !entry.mon.formFrom)
    .map(({entry, ...result}) => ({id: entry.mon.rosterIndex, level: entry.mon.level, ...result}));

  const verifiedSamples = [];
  const verifiedByKey = new Map();
  const benchmarkTeam = function* (team, count = trials, report) {
    const key = raidLineupKey(team) + "|" + count;
    if (verifiedByKey.has(key)) return verifiedByKey.get(key);
    const result = {team: team.map(raidMember), ...(yield* runRaidTask(run, team, count, report))};
    verifiedSamples.push({team, result});
    verifiedByKey.set(key,result);
    return result;
  };
  let current = currentEntries.length ? yield* benchmarkTeam(currentEntries) : null;
  const compatible = (a, b) => a.mon.rosterIndex !== b.mon.rosterIndex &&
    (elite ? eliteGrowthCompatible(a.mon, b.mon) && (!screen.fullDexProjection || !projectionTeamError([a.mon,b.mon], false))
      : regional ? teamRaidCompatible(a.mon, b.mon)
      : expeditionCompatible(a.mon, b.mon));
  const candidateIds = new Set(candidates.map(mon => mon.rosterIndex));
  const canUseCurrent = currentEntries.length === size &&
    (!screen.restrictCandidates || currentEntries.every(({mon}) => candidateIds.has(mon.rosterIndex))) &&
    currentEntries.every((entry, index) => currentEntries.slice(0, index).every((other) => compatible(entry, other)));
  if (!pool.length) return {rows, size, current, best: canUseCurrent ? current : null,
    keepCurrent: canUseCurrent, compared: Number(canUseCurrent), legendaryMega: screen.legendaryMega,
    timedMega: Boolean(timedRaid), regional, allyCount: allies.length};
  const byMon = new Map(pool.map((entry) => [entry.mon, entry]));
  const fromRows = [];
  for (const {entry} of ranked) {
    if (!fromRows.every((member) => compatible(member, entry))) continue;
    fromRows.push(entry);
    if (fromRows.length === size) break;
  }

  const heuristic = elite ? elitePlan(pool.map(({mon}) => mon), scoreTargets.length > 1 ? scoreTargets : foeTypes, {threat}) : null;
  const proposed = heuristic?.team.map((mon) => byMon.get(mon)) ?? fromRows;
  const base = proposed.every((entry, index) => proposed.slice(0, index).every((other) => compatible(entry, other)))
    ? proposed : fromRows;
  const previews = new Map();
  function preview(team) {
    const key = team.map(({mon}) => mon.rosterIndex + ":" + mon.id).sort().join(",");
    if (!previews.has(key)) previews.set(key, {team, result: run(team, deep ? 24 : 20)});
    return previews.get(key);
  }
  const swapPool = new Set(ranked.slice(0, deep ? 65 : 42).map(({entry}) => entry));
  for (const entry of formEntries) swapPool.add(entry);
  for (const mon of heuristic?.backups ?? []) swapPool.add(byMon.get(mon));
  // Top clone scores can miss Pokémon that can safely survive the boss or
  // bring reliable status effects to a mixed team.
  const support = entries.slice().sort((a, b) => {
    const score = (entry) => entry.unit.hp / Math.max(1, entry.main.damage);
    return score(b) - score(a);
  }).slice(0, 6);
  for (const entry of support) swapPool.add(entry);
  const expanded = new Set();
  let searchedSlots = 0;
  let slotBudget = 0;
  function* trySwaps(seed) {
    if (expanded.has(seed)) return new Set();
    expanded.add(seed);
    const {team} = seed;
    const nearby = new Set();
    for (const [index, member] of team.entries()) {
      progress(1, searchedSlots++, slotBudget);
      yield;
      const others = team.filter((entry) => entry !== member);
      const sameSpecies = pool.filter(entry => entry.mon.id === member.mon.id);
      for (const entry of new Set([...swapPool, ...sameSpecies])) {
        if (entry === member || !others.every((other) => compatible(entry, other))) continue;
        nearby.add(preview(team.map((entryAtSlot, slot) => index === slot ? entry : entryAtSlot)));
        yield;
      }
    }
    return nearby;
  }
  const byPreview = (a, b) => b.team.length - a.team.length || compare(a.result, b.result);

  // Preserve the actual lineup and its order when another search path finds the same six.
  const incumbent = canUseCurrent ? preview(currentEntries) : null;
  const baseline = preview(base);
  const alternate = preview(fromRows);
  const initial = new Set([baseline, alternate]);
  if (incumbent) initial.add(incumbent);
  const order = () => [...previews.values()].sort(byPreview);
  const secondRoundSize = deep ? 8 : 4;
  slotBudget = [...initial].reduce((sum, seed) => sum + seed.team.length, 0) + secondRoundSize * size;
  const nearby = incumbent ? yield* trySwaps(incumbent) : new Set();
  for (const seed of initial) yield* trySwaps(seed);
  // Keep at least one branch descended from the current team for a second swap.
  const branches = new Set([...nearby].sort(byPreview).slice(0, deep ? 2 : 1));
  for (const seed of order()) {
    if (branches.size === secondRoundSize) break;
    if (!expanded.has(seed)) branches.add(seed);
  }
  for (const seed of branches) yield* trySwaps(seed);

  const contenders = new Set([...initial, ...order().slice(0, deep ? 84 : 40), ...[...nearby].sort(byPreview).slice(0, deep ? 22 : 10)]);
  const intermediate = [];
  for (const [index, seed] of [...contenders].entries()) {
    if (index % 4 === 0) progress(2, index, contenders.size);
    intermediate.push({team: seed.team, result: yield* runRaidTask(run, seed.team, 48), seed});
    yield;
  }
  intermediate.sort(byPreview);

  const finalists = new Set([...initial, ...intermediate.slice(0, deep ? 52 : 24).map(({seed}) => seed),
    ...intermediate.filter(({seed}) => nearby.has(seed)).slice(0, deep ? 14 : 6).map(({seed}) => seed)]);
  const tested = [];
  for (const [index, candidate] of [...finalists].entries()) {
    progress(3, index * trials, finalists.size * trials);
    tested.push({candidate, result: candidate === incumbent ? current : yield* benchmarkTeam(candidate.team, trials, done =>
      progress(3, index * trials + done, finalists.size * trials))});
    yield;
  }
  tested.sort((a, b) => b.candidate.team.length - a.candidate.team.length || compare(a.result, b.result));
  const top = tested[0];
  let keepCurrent = Boolean(incumbent && compareBattleSuccess(top.result, current) >= 0);
  let best = keepCurrent ? current : top.result;
  let team = keepCurrent ? currentEntries : top.candidate.team;
  progress(4, 0, 0);
  // Explicitly challenge the selected individual against stronger same-species
  // copies, including ones outside the clone shortlist. Only accept on a
  // common-seed verified non-worse raid result; never assume rank alone wins.
  for (let slot = 0; slot < team.length; slot++) {
    const original = team[slot];
    const siblings = pool.filter(entry => entry.mon.id === original.mon.id &&
      entry.mon.rosterIndex !== original.mon.rosterIndex &&
      team.every((other, i) => i === slot || compatible(entry, other)) &&
      raidStatDominates(entry, original));
    for (const sibling of siblings) {
      const lineup = team.slice();
      lineup[slot] = sibling;
      const result = yield* benchmarkTeam(lineup);
      yield;
      if (compare(result, best) <= 0 && raidStatDominates(sibling, team[slot])) {
        team = lineup; best = result; keepCurrent = false;
      }
    }
  }
  // Recheck a small number of close same-species rivals together, even if
  // neither dominates all stats (e.g. physical attacker with lower SpA).
  const copyVerification = yield* raidCopyRecheckTask(team,best,pool,compatible,
    [...previews.values(),...intermediate,...verifiedSamples],benchmarkTeam,compare,
    (done,total) => progress(4,Math.round(done*2000),total*2000));
  if (copyVerification) {
    team = copyVerification.team;
    best = copyVerification.result;
    const currentVerified = verifiedByKey.get(raidLineupKey(currentEntries) + "|" + raidCopyVerifyTrials);
    if (currentVerified) current = currentVerified;
    keepCurrent = Boolean(incumbent && raidLineupKey(team) === raidLineupKey(currentEntries));
  }
  // Compare the strongest distinct challenger with the eligible current team
  // again on the same seed, including when the initial sample kept the current team.
  let currentVerification, shinySensitivity;
  if (deep && incumbent && currentEntries.length === size) {
    const currentKey = raidLineupKey(currentEntries);
    const distinct = raidLineupKey(team) !== currentKey
      ? {team, result:best}
      : tested.find(({candidate}) => candidate.team.length === size && raidLineupKey(candidate.team) !== currentKey);
    const rival = distinct?.team ?? distinct?.candidate?.team;
    let rivalResult = distinct?.result;
    if (rival?.length === size && raidCloseTeamComparison(current, rivalResult)) {
      if (Math.min(current.trials, rivalResult.trials) < raidCopyVerifyTrials) {
        const count = Math.max(raidCopyVerifyTrials, current.trials, rivalResult.trials);
        current = yield* benchmarkTeam(currentEntries, count, (done) => progress(4, done, count * 2));
        rivalResult = yield* benchmarkTeam(rival, count, (done) => progress(4, count + done, count * 2));
        currentVerification = {trials:count};
      }
      keepCurrent = compareBattleSuccess(current, rivalResult) <= 0;
      team = keepCurrent ? currentEntries : rival;
      best = keepCurrent ? current : rivalResult;
      const estimated = entry => entry.mon.lent && entry.mon.shiny && entry.mon.shinyBonusEstimated;
      if ([...currentEntries, ...rival].some(estimated)) {
        const count = Math.min(trials, 500);
        const preferred = (currentResult, challengerResult) => {
          const order = compareBattleSuccess(currentResult, challengerResult);
          return order < 0 ? "current" : order > 0 ? "recommended" : "tie";
        };
        const nominalCurrent = yield* benchmarkTeam(currentEntries, count);
        const nominalRival = yield* benchmarkTeam(rival, count);
        const outcomes = [{bonus:.1, preferred:preferred(nominalCurrent, nominalRival)}];
        for (const bonus of [0, .2]) {
          const withBonus = lineup => lineup.map(entry => estimated(entry)
            ? makeEntry({...entry.mon, shinyBonus:bonus}) : entry);
          const currentAtBonus = yield* runRaidTask(run, withBonus(currentEntries), count);
          const rivalAtBonus = yield* runRaidTask(run, withBonus(rival), count);
          outcomes.push({bonus, preferred:preferred(currentAtBonus, rivalAtBonus)});
        }
        if (outcomes.some(row => row.preferred !== outcomes[0].preferred)) {
          shinySensitivity = {trials:count, challenger:rival.map(raidMember),
            outcomes:outcomes.sort((a, b) => a.bonus - b.bonus)};
        }
      }
    }
  }
  progress(5, 0, 0);
  yield;
  const shortTeam = size === 6 ? yield* raidShortTeamTask(team, best, run, compare, (_, done) => progress(5, done, 62)) : null;
  progress(6, 0, 0);
  yield;
  const megaAlternatives = (yield* raidMegaAlternativesTask(team, pool, compatible, run, compare, deep))
    .filter((option) => compareBattleSuccess(option, best) < 0);
  yield;
  const alternatives=screen.projectionAlternatives ? yield* raidEntryAlternativesTask(team,ranked,compatible,preview,run,compare) : [];
  yield;
  const samples = [...previews.values(), ...intermediate, ...verifiedSamples];
  const currentCopies = raidCachedCopyGroups(currentEntries, pool, compatible, samples);
  const bestCopies = keepCurrent ? [] : raidCachedCopyGroups(team, pool, compatible, samples);
  const currentMultiCopies = raidCachedMultiCopies(currentEntries,currentCopies,samples);
  const bestMultiCopies = raidCachedMultiCopies(team,bestCopies,samples);
  // Only export the actual final entries, never the roster, friend identity or save.
  // Replay the deterministic first sample for each displayed lineup; no RNG or result is modified.
  let diagnostics;
  if (kind === "elite" && screen.diagnosticCapture) {
    const moveInfo = unit => ({attacks:unit.attacks, supports:unit.supports});
    const memberInfo = ({mon,unit,combatant}, index) => ({
      slot:index+1, id:mon.id, name:mon.profile.name, level:mon.level, types:unit.types,
      rank:mon.rank, effectiveRank:eliteEffectiveRank(mon.rank,tier), shiny:Boolean(mon.shiny),
      shinyBonus:mon.shiny ? mon.shinyBonus ?? .1 : 0,
      shinyBonusEstimated:Boolean(mon.shinyBonusEstimated), lent:Boolean(mon.lent),
      statMult:mon.statMult ?? 1, taste:mon.taste ?? null, bannedMoves:mon.bannedMoves ?? [],
      baseStats:mon.profile.stats, finalStats:unit.stats, maxHp:unit.hp,
      ...moveInfo(combatant),
    });
    const summarize = (lineup,result) => {
      if (!result || !lineup.length) return null;
      const sample = {};
      battle(unitsFor(lineup),1,undefined,null,sample);
      const {wins,trials,clearSeconds,lossSeconds,damage,bossHp} = result;
      return {members:lineup.map(memberInfo), result:{wins,trials,clearSeconds,lossSeconds,damage,bossHp},
        sample, allies:allies.map(unit=>({types:unit.types,level:unit.level,finalStats:unit.stats,maxHp:unit.maxHp,...moveInfo(unit)}))};
    };
    diagnostics = {schema:1, kind, target:screen.target, zone:arenaZone, tier, chroma:Boolean(screen.chroma),
      night:Boolean(screen.night), level100:Boolean(level100), battleOptions, hpFactor, powerFactor, shinyHp, shinyPower,
      boss:{name:target.name, types:foeTypes, level:cap, rank:tier, baseStats:target.stats,
        finalStats:boss.stats, maxHp:boss.hp,...moveInfo(bossCombatant)},
      current:summarize(currentEntries,current), recommended:summarize(team,best)};
  }
  return {rows, size, best, current, keepCurrent, shortTeam, megaAlternatives, alternatives, chroma: screen.chroma,
    ...(diagnostics && {diagnostics}),
    ...(currentVerification && {currentVerification}), ...(shinySensitivity && {shinySensitivity}),
    ...(copyVerification ? {copyVerification:{trials:raidCopyVerifyTrials,checked:copyVerification.checked},searchTrials:trials} : {}),
    ...(currentCopies.length ? {currentCopies} : {}), ...(bestCopies.length ? {bestCopies} : {}),
    ...(currentMultiCopies.length ? {currentMultiCopies} : {}), ...(bestMultiCopies.length ? {bestMultiCopies} : {}),
    compared: finalists.size, legendaryMega: screen.legendaryMega, timedMega: Boolean(timedRaid), regional, allyCount: allies.length};
}

// v0.4.85: the worker entry is a generator task so the Safari inline fallback
// can run it in time slices (see safariSimulationWorker in the Safari
// userscript). self.onmessage drains it in one pass for native workers and
// tests; the inline wrapper passes `__pkcTask` to get the resumable task back.
// v0.5.0: automatic recommendation pool gate (rank I+ policy). The popup sets
// rankPolicy: true; raw engine callers/tests without the flag keep their exact roster.
function lineupMemberSummary(mon) {
  return {rosterIndex: mon.rosterIndex, id: mon.id, level: mon.level, rank: mon.rank,
    ...(mon.formFrom ? {speciesId: mon.id, formFrom: mon.formFrom} : {}),
    rankKnown: mon.rankKnown !== false, shiny: Boolean(mon.shiny), shinyBonus: mon.shinyBonus,
    shinyBonusEstimated: Boolean(mon.shinyBonusEstimated), lent: Boolean(mon.lent), friendName: mon.friendName,
    virtual: Boolean(mon.virtual) || Number(mon.rosterIndex) < 0, taste: mon.taste ?? null,
    name: mon.profile?.name ?? gameData.dex[mon.id]?.name ?? null};
}

function* simulationTask({data}) {
  const {kind, candidates, level100} = data;
  expeditionCheckpointBegin(data);
  trials = simulatorTrials(kind, data.trials);
  const deep = data.deep === true;
  const rankPolicy = data.rankPolicy === true;
  const candidateRules = simCandidateRules(data.candidateRules ?? {});
  // v0.5.6 (issue #76): 메가진화 추천 허용(기본 ON). OFF면 자동 추천 후보와
  // 보유 개체의 메가진화 폼 후보에서만 메가·원시폼을 뺀다.
  const includeMega = candidateRules.includeMega !== false;
  const megaAllowed = mon => includeMega || !mon?.profile?.mega;
  const autoCandidates = rankPolicy ? candidates.filter(mon => simRecommendEligible(mon, candidateRules) && megaAllowed(mon)) : candidates;
  const rankedScreen = rankPolicy && data.screen ? {...data.screen, includeMega, restrictCandidates: true, candidateRules,
    includeFriendLend: data.includeFriendLend !== false,
    formCandidates: (data.screen.formCandidates ?? []).filter(mon => simRecommendEligible(mon, candidateRules) && megaAllowed(mon))}
    : data.screen ? {...data.screen, includeMega} : data.screen;
  try {
    if (kind === "shiny-trade") {
      const report = searchProgress(["이로치 교환 경로 비교"]);
      const task = data.options?.live ? planLiveShinyTradesTask : planShinyTradesTask;
      self.postMessage({result: yield* task(data.snapshot, data.options, (depth, total) => report(0, depth, total))});
      return;
    }
    if (kind === "expedition-current") {
      self.postMessage({result: yield* expeditionCurrentTask(data, level100)});
      return;
    }
    if (kind === "tower") {
      self.postMessage({result: yield* towerBenchmarksTask(candidates.filter(mon => !mon.lent), data.screen, trials,
        searchProgress(["전체 보유 포켓몬으로 타워 계산"]))});
      return;
    }
    if (kind === "growth") {
      const {mode} = data;
      const growthSettings = {...data.growthSettings, deep};
      const result = mode === "expedition" ? yield* expeditionGrowthTask(candidates, growthSettings, data)
        : mode === "farm" ? yield* adventureGrowthTask(candidates, growthSettings, data.settings)
        : mode === "elite-league" ? yield* leagueGrowthTask(candidates, growthSettings, data.region, data.tier)
        : yield* raidBenchmarksTask(mode, candidates, data.threat, data.screen, false, growthSettings);
      self.postMessage({result: {...result, trials}});
      return;
    }
    if (kind === "elite-league") {
      self.postMessage({result: yield* eliteLeagueBenchmarksTask(autoCandidates, data.region, data.tier, level100, data.currentTeam, deep,
        data.autoSwitch, rankPolicy || data.restrictCandidates)});
      return;
    }
    if (kind === "farm") {
      const {scenario, settings, currentTeam, jewels, memberIds} = data;
      const result = scenario === "analysis" ? yield* analyzeFarmTeamTask(currentTeam, autoCandidates, settings, jewels)
        : scenario === "substitutes" ? yield* compareFarmRankSubstitutesTask(currentTeam, autoCandidates, settings, memberIds, jewels)
        : scenario === "best" ? yield* farmPartyOptionsTask(autoCandidates, settings, currentTeam, deep)
          : yield* farmForecastTask(autoCandidates, settings, trials, searchProgress(["현재 팀 파밍 표본 계산"]));
      self.postMessage({result});
      return;
    }
    if (kind === "bloc" || kind === "candy") {
      const makeEntry = (mon) => eventEntry(mon, level100);
      const entries = autoCandidates.map(makeEntry);
      const current = data.currentTeam.map((mon) =>
        entries.find((entry) => entry.mon.rosterIndex === mon.rosterIndex) ?? makeEntry(mon));
      const benchmark = kind === "bloc" ? blocBossBenchmarksTask : candyFactoryBenchmarksTask;
      self.postMessage({result: yield* benchmark(entries, current, rankedScreen, deep)});
      return;
    }
    if (raidSimulationModes.includes(kind)) {
      const result = yield* raidBenchmarksTask(kind, autoCandidates, data.threat, rankedScreen, level100, undefined, deep);
      if (kind === "elite" || kind === "capture" && data.screen.legendaryMega) Object.assign(result, {
        opponentStage:kind === "capture" ? (data.screen.chroma ? 6 : 7) : eliteOpponentStage(data.threat.tier, data.screen.chroma),
        chroma:data.screen.chroma});
      self.postMessage({result});
      return;
    }
    if (kind === "lineup-exact" || kind === "lineup-fill") {
      const modeKind = data.modeKind === "capture" ? "capture" : "elite";
      // v0.5.0 review #4: the worker applies the same normalized opponent snapshot
      // (modeKind/threat.tier/screen.chroma) as team comparison, so a manually chosen
      // stage cannot be lost on the way to the direct lineup or fill search.
      const opponent = raidOpponentSnapshot({kind: modeKind, threat: data.threat, screen: data.screen,
        stage: data.opponentTier ?? null});
      // v0.5.6 (issue #76): 빈 자리 탐색(lineup-fill)도 본 비교와 같은 메가진화
      // (formCandidates + megaInventory)와 후보 제외(excludeSpec) 입력을 받는다.
      // 직접 편성 계산(lineup-exact)은 고정한 편성만 그대로 계산한다.
      const lineupScreen = kind === "lineup-fill"
        ? {formCandidates: data.screen?.formCandidates ?? [], megaInventory: data.screen?.megaInventory ?? null,
           excludeSpec: data.screen?.excludeSpec ?? null}
        : {formCandidates: [], megaInventory: null, excludeSpec: null};
      const screen = {...opponent.screen, includeMega, currentTeam: [], ...lineupScreen,
        fullDexProjection: false, projectionAlternatives: false, diagnosticCapture: false,
        exactProjection: kind === "lineup-exact", fillProjection: kind === "lineup-fill",
        fillMons: kind === "lineup-fill" ? (data.fillMons ?? []) : undefined};
      if (kind === "lineup-exact") {
        const validation = projectionLineupError(candidates, {mode: opponent.kind, legendaryMega: Boolean(screen.legendaryMega), worldBoss: Boolean(screen.worldBoss)});
        if (validation) throw new Error(validation);
      }
      const outcome = yield* raidBenchmarksTask(opponent.kind, candidates, opponent.threat, screen, false, undefined, deep,
        {label: kind === "lineup-exact" ? "가상 편성" : "빈 자리 조합", index: 0, total: 1});
      if (kind === "lineup-exact") {
        self.postMessage({result: {kind: "lineup-exact", source: "lineup", modeKind: opponent.kind,
          scenario: {stage: opponent.stage ?? null, label: "가상 편성", best: outcome.best},
          members: candidates.map(lineupMemberSummary), trials}});
      } else {
        const members = [...candidates, ...(data.fillMons ?? [])].map(lineupMemberSummary);
        self.postMessage({result: {scenarios: [{stage: opponent.stage ?? null, label: "빈 자리 조합",
          combos: outcome.combos, compared: outcome.compared}], compared: outcome.compared,
          verifyTrials: outcome.verifyTrials, members, trials: Math.min(trials, rankFiveFillVerifyCap)}});
      }
      return;
    }
    if (kind === "elite-rank-five" || kind === "elite-rank-five-all") {
      const all = kind === "elite-rank-five-all";
      // v0.5.6 (issue #76 steering): 후보 풀은 라디오(내 보유 · 내 보유 V · 전체 도감 V)에서 고른다.
      // keepRank = "내 보유 · 설정 기준"(실제 랭크 유지), 아니면 랭크만 V로 가정, 전체 도감 V는 Lv.100 가상.
      const keepRank = !all && data.keepRank === true;
      // v0.5.7: Owned V projects own (non-lent) members to Lv.100 / rank V; lent copies keep
      // their actual rank, level / owner shiny bonus (v0.5.0 review #3); the full-dex V
      // search is an explicit virtual Lv.100/rank V assumption.
      // v0.5.6 (issue #76): 탐색 후보에서만 메가·원시폼을 거른다(includeMega OFF).
      // 전체 도감 V 는 가상 후보 목록 자체에 메가 폼이 들어 있으므로 패널이 거른다.
      const projected = candidates.filter(megaAllowed).map(mon => {
        if (all) return {...mon, level: 100};
        if (keepRank || mon.lent) return mon;
        return {...mon, rank: 5, level: 100};
      });
      const opponent = raidOpponentSnapshot({kind: "elite", threat: data.threat, screen: data.screen,
        stage: data.opponentTier ?? null});
      // 내 보유(·V) 탐색은 본 비교처럼 보유 개체의 메가진화 폼 후보(formCandidates + megaInventory)를
      // 함께 평가하고, 후보 제외(excludeSpec)도 폼 후보에 적용한다.
      const screen = {...opponent.screen, includeMega, currentTeam: [],
        formCandidates: [],
        megaInventory: all ? null : (data.screen?.megaInventory ?? null),
        excludeSpec: data.screen?.excludeSpec ?? null,
        fullDexProjection: all, exactProjection: false, projectionAlternatives: true};
      const label = all ? "전체 도감 V" : keepRank ? "내 보유" : "내 보유 V";
      const outcome = yield* raidBenchmarksTask(opponent.kind, projected, opponent.threat, screen, false, undefined, deep,
        {label, index: 0, total: 1});
      self.postMessage({result: {scenarios: [{stage: opponent.stage ?? opponent.threat.tier ?? 5,
        label, best: outcome.best, alternatives: outcome.alternatives}],
        source: all ? "all" : keepRank ? "owned" : "ownedV", members: projected.map(lineupMemberSummary), count: projected.length, trials}});
      return;
    }
    if (kind === "expedition-audit") {
      const stages=["테마 상성 계산","편성 탐색","팀 교환","최종 검증"];
      self.postMessage({result: yield* expeditionThemeAuditTask({...data, candidates: autoCandidates},level100,(i,n,stage,done,total,detail,estimated)=>{
        searchProgress(stages,i,n,i===0?"기준":themes[allowedExpeditionThemes(data.excludedThemes)[i-1]].name+" 제외", expeditionDailyWeights)(stage,done,total,detail,estimated);
      })});
      return;
    }
    if (kind === "expedition-peaks") {
      const excludedThemes=excludedExpeditionThemes(data.excludedThemes);
      const keys = allowedExpeditionThemes(excludedThemes);
      const pool = [...new Map(autoCandidates.filter(mon=>mon.expedition && !mon.usedToday && !mon.away)
        .map(mon=>[mon.rosterIndex,mon])).values()];
      const starts = unlockedExpeditionStarts(data.undergroundBest);
      const totals = expeditionLootTotals(data.undergroundPlates);
      const plans = [];
      if (pool.length >= 3) for (const [i,theme] of keys.entries()) {
        const report = searchProgress(["개체 비교","편성 탐색","유력 편성 재검증",`최종 편성 ${trials}회 비교`],i,keys.length,themes[theme].name, expeditionSlotWeights);
        const slot = yield* slotTeamsTask({theme},pool,data.dexEnd,level100,report,deep,data.autoSwitch,
          {independentTheme:true, miningStarts:starts});
        const best = slot.teams[0];
        if (!best) continue;
        const {team,clearedFloors,miningMs,lootBonus,lent,...battle} = best;
        const loot = expeditionLootForecast(clearedFloors, starts, totals, lootBonus, miningMs);
        plans.push({theme,team,mean:battle.mean,lootBonus,lent:lent??0,scenarios:[{theme,...battle,loot}],loot,
          ...expeditionCopyComparison(team, slot.copyCache.pool, [...slot.copyCache.samples,...slot.teams], {starts,totals})});
      }
      plans.sort((a,b)=>Math.abs(a.mean-b.mean)>1e-9?b.mean-a.mean:(b.lent??0)-(a.lent??0)||(b.lootBonus??0)-(a.lootBonus??0));
      if (plans[0] && deep && data.autoSwitch === false) searchProgress(["출전 순서 재검증"])(0, 0, 0, undefined, .99);
      yield* attachExpeditionOrderComparison(plans[0], data, level100, deep);
      self.postMessage({result:{plans,from:1,trials,independent:true,excludedThemes}});
      return;
    }
    if (kind === "expedition-daily" || kind === "expedition-themes" || kind === "expedition-raid") {
      const report = searchProgress(["탐험 테마 상성 계산", "오늘 전체 편성 탐색", "팀 간 개체 교환", `추천팀 테마당 ${trials}회 검증`], 0, 1, "", expeditionDailyWeights);
      const result = yield* dailyExpeditionPlanTask({...data, candidates: autoCandidates, includeMining:true,
        verifiedSearch: kind === "expedition-daily", deep}, level100, report);
      const best = result.plans.reduce((top, plan) => !top || plan.mean > top.mean ? plan : top, null);
      if (best && deep && data.autoSwitch === false) report(3, 0, 0, "출전 순서 재검증", .99);
      yield* attachExpeditionOrderComparison(best, data, level100, deep);
      self.postMessage({result});
      return;
    }
    const {requests} = data;
    const allowExchanges = requests.length > 1 && requests.every(({bay}) => bay !== undefined);
    const releasedBays=(data.skippedBays??[]).map(row=>row.bay);
    const movableBays = data.reassign || releasedBays.length
      ? new Set([...releasedBays,...(data.reassign ? requests.map(({bay})=>bay) : [])]) : null;
    const objective = data.objective === "sum" ? "sum" : "peak";
    const segments = requests.length + 1;
    const slots = [];
    const starts = unlockedExpeditionStarts(data.undergroundBest);
    for (const [i, request] of requests.entries()) {
      slots.push(yield* slotTeamsTask(request, autoCandidates, data.dexEnd, level100,
        searchProgress(["개체 비교", "편성 탐색", "유력 편성 재검증", `최종 편성 ${trials}회 비교`], i, segments,
          request.bay === undefined ? themes[request.theme].name : `${request.bay + 1}번 슬롯`, expeditionSlotWeights,
          [.9 * i / requests.length, .9 * (i + 1) / requests.length]), deep, data.autoSwitch,
        {allowExchanges, movableBays, restrictCandidates:data.restrictCandidates, miningStarts:starts, rankPolicy, candidateRules}));
    }
    const stages = ["슬롯별 편성 배정", "자리 교환 후보 비교", "전체 다시 배정", "시작 층별 보상 계산"];
    const report = searchProgress(stages, slots.length, segments, "", null, [.9, .99]);
    const plans = yield* completeExpeditionPlansTask(slots, {...data, objective}, report);
    const totals = expeditionLootTotals(data.undergroundPlates);
    function withLoot({clearedFloors, miningMs, ...team}) {
      if (clearedFloors) team.loot = expeditionLootForecast(clearedFloors, starts, totals, team.lootBonus, miningMs);
      return team;
    }
    report(3, 0, 0);
    yield;
    const result = plans.map(({plan, currentTeams, ...slot}, index) => {
      const cache = slots[index].copyCache;
      const blocked = new Set(plans.flatMap((other,i)=>i===index?[]:other.plan?.team??[]));
      const compare = row => row?.team ? {...withLoot(row),
        ...expeditionCopyComparison(row.team, cache.pool, [...cache.samples,...cache.teams,...cache.currentTeams], {blocked,starts,totals})} : row;
      return {...slot, plan:plan && compare(plan), currentTeams:currentTeams.map(compare)};
    });
    const strongest = result.reduce((top, slot) =>
      slot.plan && (!top || slot.plan.mean > top.plan.mean) ? slot : top, null);
    if (strongest) {
      const {theme, plan} = strongest;
      const selected = {...plan, theme};
      if (deep && data.autoSwitch === false) report(3, 0, 0, "출전 순서 재검증", 1);
      yield* attachExpeditionOrderComparison(selected, data, level100, deep);
      if (selected.orderComparison) plan.orderComparison = selected.orderComparison;
    }
    self.postMessage({result: {slots: result, trials, objective, excludedThemes:data.excludedThemes??[], skippedBays:data.skippedBays??[]}});
  } catch (error) {
    console.error(error);
    expeditionCheckpointFlush();
    self.postMessage({error: true, message: String(error?.message ?? error)});
  } finally {
    expeditionCheckpoint = null;
  }
}
self.onmessage = message => {
  const task = simulationTask(message);
  if (message?.__pkcTask === true) return task;
  let step = task.next();
  while (!step.done) step = task.next();
  return step.value;
};
