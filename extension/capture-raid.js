"use strict";

// Same mode rules as raidBenchmarks (app.js v0.6.311): legendary Mega captures use
// speciesOf + one legendary, regional raids beingOf + one legendary, other
// captures (legendary zones, timed Mega, world boss) beingOf.
function captureRaidCompatible(screen) {
  if (screen?.legendaryMega || screen?.mode === "elite") return eliteTeamCompatible;
  if (screen?.encounter === "raid") return teamRaidCompatible;
  return expeditionCompatible;
}

function captureRaidPlan(candidates, screen, threat, assumeLevel100) {
  const bossId = screen.target;
  const boss = expeditionFighter({...expeditionBaselineMon(bossId), level: screen.level}, false);
  const zone = eliteData.zones[bossId];
  const forceMove = (move) => ({...boss, moves: move ? [move] : []});
  const moveFor = (key) => boss.moves.find((move) => move[4] === key);

  const entries = candidates.filter((mon) => mon.captureEligible).map((mon) => {
    const projected = {...mon, level: Math.min(screen.level, assumeLevel100 ? 100 : mon.level)};
    const fighter = expeditionFighter(projected, false);
    const hitting = boss.moves.filter(([type]) => matchup(type, fighter.types) > 0);
    const main = hitting.reduce((best, move) => expeditionDamage(forceMove(move), fighter) >
      expeditionDamage(forceMove(best), fighter) ? move : best, null);
    const other = hitting.filter((move) => move !== main).sort((a, b) => a[2] - b[2]);
    const counter = moveFor(threat.fixedCounter?.key ?? zone?.counter) ??
      other.find(([type]) => !boss.types.includes(type)) ?? other[0] ?? main;
    const rage = moveFor(threat.rage?.key ?? zone?.rage) ?? main;
    const incoming = expeditionDamage(boss, fighter) / 6 +
      0.3 * expeditionDamage(forceMove(counter), fighter) +
      0.75 * expeditionDamage(forceMove(rage), fighter);
    return {
      mon,
      value: expeditionDamage(fighter, boss) * fighter.hp / Math.max(1, incoming),
      odds: statusOdds(projected, threat.foeTypes, false, threat),
    };
  });

  const selected = [];
  const compatible = captureRaidCompatible(screen);
  while (selected.length < screen.size) {
    let best = null;
    let bestScore = -Infinity;
    for (const entry of entries) {
      if (selected.includes(entry) || !selected.every(({mon}) => compatible(entry.mon, mon))) continue;
      const score = entry.value + statusTeamValue([...selected, entry], threat).value;
      if (score > bestScore) {
        best = entry;
        bestScore = score;
      }
    }
    if (!best) break;
    selected.push(best);
  }
  return {team: selected.map(({mon}) => mon), odds: new Map(entries.map(({mon, odds}) => [mon, odds]))};
}
