"use strict";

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
  const defaultCounters = available.filter((move) => !foeTypes.includes(move.type));
  const shownCounter = readMove("counter") ?? eliteMove(zone?.counter) ??
    [...(defaultCounters.length ? defaultCounters : available)].sort((a, b) => a.power - b.power)[0] ?? null;
  const fixedCounter = eliteMove(zone?.counter) ?? (!zone ? readMove("counter") : null);
  const rage = readMove("rage") ?? eliteMove(zone?.rage);

  if (!target && !available.length) return null;
  return {
    target, foeTypes, available, fixedCounter, rage, counterOnScreen: shownCounter, tier: screen.tier,
    knownCounterRule: Boolean(zone), foeStats: target?.stats ?? {atk:100,spa:100},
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
      (threat.foeTypes.includes(move.type) ? 1.5 : 1) * (200 / Math.max(1, defense)) ** 0.35;
  };
  const values = [
    [severity(eliteCounter(threat, defenderTypes)), 0.30],
    [severity(threat.rage), 0.45],
    [threat.available.length ? Math.max(...threat.available.map(severity)) : null, 0.25],
  ].filter(([value]) => value !== null);
  if (!values.length) return null;
  return values.reduce((sum, [value, weight]) => sum + value * weight, 0) /
    values.reduce((sum, [, weight]) => sum + weight, 0);
}
