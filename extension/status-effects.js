"use strict";

const damageStatuses = ["burn", "poison"];
const statusNames = { burn: "화상", poison: "독" };

function canApplyStatus(effect, moveType, target) {
  return !(statusData.immune[effect] ?? []).some((type) => target.includes(type)) && matchup(moveType, target) > 0;
}

function statusOdds(mon, target, assumeLevel100, threat) {
  const level = assumeLevel100 ? 100 : mon.level;
  const learned = (statusData.learned[mon.id] ?? []).filter(([required]) => required <= level);
  const allowed = learned.filter(([, key]) => !mon.bannedMoves?.includes(key));
  const moves = allowed.some(([, key]) => eliteData.moves[key]) ? allowed : learned;
  const odds = {burn: 0, poison: 0};
  let support = null;
  let attack = null;
  let attackScore = 0;
  const stats = battleStats(mon, assumeLevel100);
  for (const [, key] of moves) {
    const effect = statusData.moves[key];
    if (effect?.power === 0 && canApplyStatus(effect.effect, effect.type, target)) {
      support = effect;
    }
    const move = eliteMove(key);
    if (!move) continue;
    const attacker = stats[move.category];
    const defense = threat?.target?.stats[move.category === "atk" ? "def" : "spd"] ?? 100;
    const stab = mon.profile.types.includes(move.type) ? 1.5 : 1;
    const score = move.power * attacker / defense * stab * (move.accuracy / 100) * matchup(move.type, target);
    if (score > attackScore) {
      attackScore = score;
      attack = effect;
    }
  }

  const resistance = statusData.eliteResist[threat?.tier] ?? 1;
  const statusTurn = support ? (attackScore ? statusData.fallbackChance : 1) : 0;
  for (const effect of damageStatuses) {
    if (support?.effect === effect) odds[effect] += statusTurn * support.accuracy;
    if (attack?.effect === effect && canApplyStatus(effect, attack.type, target)) {
      odds[effect] += (1 - statusTurn) * attack.accuracy * attack.chance;
    }
    odds[effect] *= resistance;
  }
  return odds;
}

function statusTeamValue(entries, threat) {
  const divisor = statusData.eliteDivisor[threat?.tier] ?? statusData.defaultDivisor;
  let best = {effect: null, value: 0};
  for (const effect of damageStatuses) {
    // Multiple providers can make the first application more reliable. Their
    // effects share one status slot, so only one uptime/damage value is counted.
    const chance = 1 - entries.reduce((none, entry) => none * (1 - entry.odds[effect]), 1);
    const uptime = statusData.duration * chance / (1 + statusData.duration * chance);
    const reduced = effect === "burn" ? "atk" : "spa";
    const rageShare = threat?.rage ? (threat.rage.category === reduced ? 0.7 : 0.3) : 0.5;
    const value = uptime * (2500 * statusData.duration / divisor + 350 * statusData.attackPenalty[effect] * rageShare);
    if (value > best.value) best = {effect, value};
  }
  return best;
}

function incomingStatusRisk(threat, defending) {
  if (!threat) return 0;
  return threat.available.reduce((worst, move) => {
    const status = statusData.moves[move.key];
    return status && damageStatuses.includes(status.effect) && canApplyStatus(status.effect, status.type, defending)
      ? Math.max(worst, status.accuracy * status.chance) : worst;
  }, 0);
}
