"use strict";

const themes = {
  flooded: { name: "침수", types: ["water", "grass", "electric"] },
  volcanic: { name: "화산", types: ["fire", "rock", "ground"] },
  crystal: { name: "수정", types: ["ice", "psychic", "steel"] },
  dark: { name: "어둠", types: ["ghost", "dark", "poison"] },
  ancient: { name: "고대", types: ["dragon", "fighting", "fairy"] },
  galleries: { name: "갱도", types: ["normal", "bug", "flying"] },
  lush: { name: "수풀", types: ["grass", "bug", "fairy"] },
  industrial: { name: "공업", types: ["electric", "steel", "poison"] },
  frozen: { name: "빙결", types: ["ice", "water", "flying"] },
  ossuary: { name: "유골", types: ["ghost", "ground", "rock"] },
  hideout: { name: "아지트", types: ["fighting", "dark", "normal"] },
  meteor: { name: "운석", types: ["dragon", "fire", "psychic"] },
};

// Keep at least one theme enabled and ignore stale/unknown configuration keys.
function excludedExpeditionThemes(values) {
  const selected = new Set(Array.isArray(values) ? values : []);
  const keys = Object.keys(themes);
  return keys.filter(key=>selected.has(key)).slice(0,keys.length-1);
}

function allowedExpeditionThemes(values) {
  const excluded = new Set(excludedExpeditionThemes(values));
  return Object.keys(themes).filter(key=>!excluded.has(key));
}

function matchup(attacking, defending) {
  return defending.reduce((multiplier, type) => multiplier * (gameData.chart[attacking]?.[type] ?? 1), 1);
}

function isPriorityCandidate(mon) {
  return mon.rank > 0 || Boolean(mon.profile.mega);
}

function eliteEffectiveRank(rank, tier) {
  return tier && rank > tier ? tier + (rank - tier) * .1 : rank;
}

function battleStats(mon, assumeLevel100 = false) {
  const { profile, rank, shiny, shinyBonus = .1, statMult = 1, taste, godStat = 0 } = mon;
  const level = assumeLevel100 ? 100 : mon.level;
  // v0.6.40: ge(M) = (1 + shinyStat) * (1 + godStat) * statMult * 1.15 ** rank. godStat is the
  // Arceus "신들의 신" bonus (+1% per distinct rank V form, +20% with all 18) and multiplies
  // the other bonuses rather than adding to them.
  const boost = (shiny ? 1 + shinyBonus : 1) * (1 + (Number(godStat) || 0)) * statMult * 1.15 ** rank;
  return Object.fromEntries(Object.entries(profile.stats).map(([key, base]) => {
    const scaled = Math.floor(2 * base * level / 100);
    if (key === "hp") return [key, Math.floor((scaled + level + 10) * boost)];
    const training = Math.min(25, Math.max(0, taste?.up?.[key] ?? 0)) / 25;
    const tasteBoost = 0.2 * (0.6 * (1 - (1 - training) ** 2) + 0.4 * training);
    const tasteMultiplier = 1 + tasteBoost - (key === taste?.h ? 0.2 : 0);
    return [key, Math.floor((scaled + 5) * boost * tasteMultiplier)];
  }));
}

// The live game applies CONFIG.MOVE_POWER_OVERRIDES and ACC_CURVE on top of the base MOVES table:
// hyper-beam and giga-impact run at power 90 with 100 - (100 - 80) * (90 - 40) / 110 = 90.909% accuracy.
// gameData.moves keeps the raw 150/90 entries, so scoring must use the effective values.
const recommendMoveOverrides = {"hyper-beam": [90, 90.90909090909091], "giga-impact": [90, 90.90909090909091]};
function recommendMove(key) {
  const move = gameData.moves[key];
  const override = recommendMoveOverrides[key];
  return override ? [move[0], move[1], override[0], override[1]] : move;
}

function scoreCandidate(mon, targets, assumeLevel100, threat, elite = false) {
  const { profile } = mon;
  const level = assumeLevel100 ? 100 : mon.level;
  const stats = battleStats(mon, assumeLevel100);
  const moves = profile.learn.filter(([required]) => required <= level).map(([, key]) => recommendMove(key));
  const attackingTypes = targets.flat();
  const attacks = moves.length ? moves : profile.types.map((type) => [type, stats.atk >= stats.spa ? "atk" : "spa", 45, 100]);
  const coverage = targets.map((target) => Math.max(...attacks.map(([type, stat, power, accuracy]) =>
    stats[stat] * (power / 85) ** 0.7 * (accuracy / 100) *
    (profile.types.includes(type) ? 1.35 : 1) * matchup(type, target) ** 0.54)));
  const pressures = attackingTypes.map((type) => matchup(type, profile.types));
  const average = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;
  const typePressure = 0.78 * average(pressures) + 0.22 * Math.max(...pressures);
  const movePressure = threat ? eliteIncomingPressure(threat, profile.types, stats) : null;
  const pressure = movePressure === null ? typePressure : 0.15 * typePressure + 0.85 * movePressure;
  const bulk = Math.sqrt(stats.hp * Math.sqrt(stats.def * stats.spd));
  const combatScore = (0.75 * average(coverage) + 0.25 * Math.min(...coverage)) * 0.56 +
    bulk / Math.max(0.38, pressure) ** 0.43 * 0.37;
  const bossBaseSpeed = threat?.target?.stats.spe;
  const expectedBossSpeed = bossBaseSpeed && threat.tier
    ? Math.floor((2 * bossBaseSpeed + 5) * 1.15 ** threat.tier)
    : Infinity;
  const speedBonus = elite
    ? (stats.spe > expectedBossSpeed ? combatScore * 0.005 : 0)
    : stats.spe * 0.07;
  const score = combatScore + speedBonus;
  if (!threat || elite) return score;

  // Team-wide rage can knock out a strong attacker before it contributes.
  const counter = eliteCounter(threat, profile.types);
  const rageType = threat.rage ? matchup(threat.rage.type, profile.types) : 1;
  const counterType = counter ? matchup(counter.type, profile.types) : 1;
  const rageSafety = rageType <= 1 ? 1 + 0.10 * (1 - rageType) : 1 / (1 + 0.33 * (rageType - 1));
  const counterSafety = 1 / (1 + 0.12 * Math.max(0, counterType - 1));
  const statusSafety = 1 / (1 + 0.18 * incomingStatusRisk(threat, profile.types));
  return score * rageSafety * counterSafety * statusSafety;
}

function topTeam(candidates, targets, { count, elite = false, assumeLevel100 = false, threat = null }) {
  const ordered = candidates.map((mon) => ({mon, score: scoreCandidate(mon, targets, assumeLevel100, threat, elite)}))
    .sort((a, b) => b.score - a.score);
  const team = [];
  for (const {mon} of ordered) {
    if (elite && team.some((mate) => !eliteTeamCompatible(mate, mon))) continue;
    team.push(mon);
    if (team.length === count) break;
  }
  return team;
}

function elitePlan(candidates, target, {assumeLevel100 = false, threat = null} = {}) {
  // A 3-type Arceus passes [[typeA], [typeB], [typeC]]; a normal opponent passes one type array.
  const targets = Array.isArray(target) && Array.isArray(target[0]) ? target : [target];
  const targetTypes = targets.flat();
  const entries = candidates.map((mon) => {
    const combatant = {...mon, rank: eliteEffectiveRank(mon.rank, threat?.tier)};
    return {
      mon,
      score: scoreCandidate(combatant, targets, assumeLevel100, threat, true),
      odds: statusOdds(combatant, targetTypes, assumeLevel100, threat),
    };
  });
  const legal = (team, {mon}) => team.every((entry) => eliteTeamCompatible(entry.mon, mon));
  const score = (team) =>
    team.reduce((total, entry) => total + entry.score, 0) + statusTeamValue(team, threat).value;

  const selected = [];
  while (selected.length < 6) {
    let next = null;
    let best = -Infinity;
    for (const entry of entries) {
      if (selected.includes(entry) || !legal(selected, entry)) continue;
      const value = score([...selected, entry]);
      if (value > best) {
        next = entry;
        best = value;
      }
    }
    if (!next) break;
    selected.push(next);
  }

  const reserve = [];
  for (const entry of entries) {
    if (selected.includes(entry)) continue;
    const possible = selected.length < 6 && legal(selected, entry)
      ? [score([...selected, entry])]
      : selected.map((_, slot) => {
          const others = selected.filter((__, index) => index !== slot);
          return legal(others, entry) ? score([...others, entry]) : -Infinity;
        });
    const best = Math.max(...possible);
    if (Number.isFinite(best)) reserve.push({entry, best});
  }
  reserve.sort((a, b) => b.best - a.best);

  return {
    team: selected.map(({mon}) => mon),
    backups: reserve.slice(0, 4).map(({entry}) => entry.mon),
    odds: new Map(entries.map(({mon, odds}) => [mon, odds])),
    status: statusTeamValue(selected, threat).effect,
  };
}

