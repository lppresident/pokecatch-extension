"use strict";

// v0.6.40 Arceus (world boss) rules read from the app.89f6c77a6f.js bundle.
// Shared by the popup engine modules and the simulation worker (importScripts order:
// elite-data.js → elite-threat.js → recommend.js → simulation-common.js → elite-battle.js).
const arceusRules = Object.freeze({
  BASE_ID: 493,
  PLATE_FORMS: Object.freeze({normal:493, fire:49301, water:49302, grass:49303, electric:49304, ice:49305,
    fighting:49306, poison:49307, ground:49308, flying:49309, psychic:49310, bug:49311, rock:49312,
    ghost:49313, dragon:49314, dark:49315, steel:49316, fairy:49317}),
  // ELITE.CATCH of the Arceus capture: 1% per ball, 4 consecutive shakes at prob^0.25.
  CATCH: 0.01, CATCH_SHAKES: 4,
  // CONFIG.ARCEUS_FORM_STAT / ARCEUS_ALL_STAT: +1% per distinct rank V form, 18 → +20%.
  GOD_FORM_STAT: 0.01, GOD_ALL_STAT: 0.20, GOD_FORMS: 18,
  ELITE_BASE_HP: 2.7,
  // World-boss elite step multipliers: _e (HP) and Oe (power) for tier 1..5; tier 5 / chroma = 1.
  HP_STEP: Object.freeze([1.6, 1.41, 1.25, 1.11, 1]),
  POWER_STEP: Object.freeze([0.505, 0.618, 0.767, 0.883, 1]),
  // WorldBoss.trioHp() fallback: [chromaHP, eliteHP, chromaPower, elitePower].
  DEFAULT_HPX: Object.freeze([1.28, 1.64, 1.18, 1.27]),
});
function arceusBaseOf(id) {
  const value = Number(id);
  return value === 493 || (value >= 49301 && value <= 49317) ? 493 : 0;
}
function isArceusId(id) { return arceusBaseOf(id) === 493; }
function arceusPlateForm(type) { return arceusRules.PLATE_FORMS[type] ?? 0; }
// godStat(M): distinct rank V Arceus forms the player owns (18 forms → 20% instead of 18%).
function arceusGodStat(rankFiveForms) {
  const count = Math.max(0, Math.floor(Number(rankFiveForms) || 0));
  return count >= arceusRules.GOD_FORMS ? arceusRules.GOD_ALL_STAT : count * arceusRules.GOD_FORM_STAT;
}
// Capture: prob 0.01 enters Ri() as prob^0.25 per shake and all 4 shakes must pass.
// There is no pity (LEGEND_PITY excludes 493) and berries / the Master Ball gauge do not apply.
function arceusCatchChance(prob = arceusRules.CATCH) {
  const perShake = prob ** (1 / arceusRules.CATCH_SHAKES);
  return {prob, shakes: arceusRules.CATCH_SHAKES, perShake, chance: perShake ** arceusRules.CATCH_SHAKES};
}
// Cumulative odds after n balls thrown at 1% each.
function arceusCatchAfter(throws, prob = arceusRules.CATCH) {
  const count = Math.max(0, Math.floor(Number(throws) || 0));
  return 1 - (1 - prob) ** count;
}

const eliteTierNames = ["", "I", "II", "III", "IV", "V"];

// Stage 6 is a UI/projection selection, not a sixth combat rank.
function eliteOpponentStage(tier, chroma) {
  return chroma ? 6 : eliteTierNames[tier] ? Number(tier) : null;
}
function eliteOpponentStageLabel(stage) {
  if (Number(stage) === 6) return "이로치 V";
  return eliteTierNames[stage] ? "엘리트 " + eliteTierNames[stage] : "";
}

function eliteMove(key) {
  const properties = eliteData.moves[key];
  if (!properties) return null;
  const [name, type, category, power, accuracy] = properties;
  return {key, name, type, category, power, accuracy};
}

function makeEliteThreat(screen) {
  if (!["elite", "capture", "daily-raid"].includes(screen?.mode)) return null;
  let target = gameData.dex[screen.target];
  if (!target && !screen.target && screen.encounter === "zone" && eliteData.zones[screen.zone]?.region) {
    target = gameData.dex[screen.zone];
  }
  if (!target && (screen.moveTitle || screen.title)) {
    const title = (screen.title || screen.moveTitle).toLowerCase();
    target = Object.values(gameData.dex)
      .filter((entry) => [entry.name, ...(entry.aliases ?? [])].some((name) => title.includes(name.toLowerCase())))
      .sort((a, b) => b.name.length - a.name.length)[0];
  }
  const moves = screen.moves ?? [];
  const zone = eliteData.zones[screen.zone] ?? eliteData.zones[screen.target] ??
    ([38601,38602,38603].includes(Number(screen.target)) ? eliteData.zones[386] : null) ??
    (target && eliteData.zones[Object.keys(gameData.dex).find((id) => gameData.dex[id] === target)]);
  const readMove = (role) => {
    const row = moves.find((move) => move.role === role);
    if (!row) return null;
    const move = eliteMove(row.key);
    return move && row.type ? {...move, type: row.type} : move;
  };

  const moveKeys = moves.length ? moves.map(({key}) => key) :
    (target?.learn ?? []).filter(([level]) => level <= (screen.level ?? 100)).map(([, key]) => key);
  const available = [...new Set(moveKeys)].filter((key) => !eliteData.blacklist.includes(key))
    .map(eliteMove).filter(Boolean);
  const types = [...new Set(screen.types ?? [])].filter((type) => gameData.types[type]);
  const foeTypes = types.length ? types : target?.types ?? [];
  // v0.6.40: 3-type Arceus elite/chroma. WorldBoss.trio() is the 3 revealed second-shield
  // types; each elite battle shuffles them and switches form at the 2/3 and 1/3 HP lines,
  // so every phase has its own type, plate form and judgment-<type> burst.
  const trioTypes = [...new Set(Array.isArray(screen.trio) ? screen.trio : [])].filter((type) => gameData.types[type]);
  const arceusTrio = screen.mode === "elite" && arceusBaseOf(screen.target ?? screen.zone) === 493 && trioTypes.length === 3
    ? trioTypes.slice(0, 3) : null;
  // The game resolves the normal-type plate with La(): MOVES["judgment-normal"] is missing,
  // so it falls back to the base move key "judgment" (normal · power 100 · special). Keep the
  // same key so battleOptions.burst / the rage move lookup find it in eliteRulesData.moves.
  const judgmentKey = (type) => type === "normal" ? "judgment" : "judgment-" + type;
  const judgmentFor = (type) => {
    const key = judgmentKey(type);
    const move = eliteMove(key) ?? eliteMove("judgment");
    return move ? {...move, key, type} : null;
  };
  const phases = arceusTrio ? arceusTrio.map((type) =>
    ({type, formId: arceusPlateForm(type) || 493, judgment: judgmentFor(type)})) : null;
  if (phases) for (const {judgment} of phases) {
    if (judgment && !available.some((move) => move.key === judgment.key)) available.push(judgment);
  }
  const defaultCounters = available.filter((move) => !foeTypes.includes(move.type));
  const shownCounter = readMove("counter") ?? eliteMove(zone?.counter) ??
    [...(defaultCounters.length ? defaultCounters : available)].sort((a, b) => a.power - b.power)[0] ?? null;
  const fixedCounter = eliteMove(zone?.counter) ?? (!zone ? readMove("counter") : null);
  const rage = readMove("rage") ?? (phases ? phases[0].judgment : eliteMove(zone?.rage));

  if (!target && !available.length) return null;
  return {
    target, foeTypes, available, fixedCounter, rage, counterOnScreen: shownCounter, tier: screen.tier,
    knownCounterRule: Boolean(zone), foeStats: target?.stats ?? {atk:100,spa:100},
    ...(phases ? {trio: arceusTrio, phases, rages: phases.map(({judgment}) => judgment).filter(Boolean)} : {}),
  };
}

function eliteThreatForTypes(threat, targets) {
  if (!threat) return null;
  const selected = new Set(targets);
  if (threat.foeTypes.length &&
      (threat.foeTypes.length !== selected.size || threat.foeTypes.some((type) => !selected.has(type)))) return null;
  return threat;
}

function eliteCounter(threat, defenderTypes) {
  if (threat.fixedCounter) return threat.fixedCounter;
  if (!threat.knownCounterRule || !threat.foeTypes.length) return threat.counterOnScreen;
  const hitting = threat.available.filter((move) => matchup(move.type, defenderTypes) > 0);
  const byPower = (a, b) => a.power - b.power;
  const stab = hitting.filter((move) => threat.foeTypes.includes(move.type)).sort(byPower);
  if (stab.length) return stab[Math.floor((stab.length - 1) / 2)];
  return hitting.filter((move) => !threat.foeTypes.includes(move.type)).sort(byPower)[0] ?? null;
}

function eliteIncomingPressure(threat, defenderTypes, stats) {
  const severity = (move) => {
    if (!move) return null;
    const offense = threat.foeStats[move.category] ?? 100;
    const defense = stats[move.category === "atk" ? "def" : "spd"];
    return matchup(move.type, defenderTypes) * (1 - 0.25 * (1 - move.accuracy / 100)) *
      (move.power / 90) * (offense / 100) *
      ((threat.foeTypes.includes(move.type) || (threat.trio ?? []).includes(move.type)) ? 1.5 : 1) *
      (200 / Math.max(1, defense)) ** 0.35;
  };
  // A 3-type Arceus fires the judgment of whichever type is current; weigh every phase.
  const rageMoves = Array.isArray(threat.rages) && threat.rages.length ? threat.rages : [threat.rage];
  const rageValues = rageMoves.map((move) => severity(move)).filter((value) => value !== null);
  const rageValue = rageValues.length ? rageValues.reduce((sum, value) => sum + value, 0) / rageValues.length : null;
  const values = [
    [severity(eliteCounter(threat, defenderTypes)), 0.30],
    [rageValue, 0.45],
    [threat.available.length ? Math.max(...threat.available.map(severity)) : null, 0.25],
  ].filter(([value]) => value !== null);
  if (!values.length) return null;
  return values.reduce((sum, [value, weight]) => sum + value * weight, 0) /
    values.reduce((sum, [, weight]) => sum + weight, 0);
}
