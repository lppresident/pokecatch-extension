"use strict";

const expeditionStartBonuses = {1: 1, 25: 1, 50: 1.05, 75: 1.1, 100: 1.15, 150: 1.3};
function unlockedExpeditionStarts(best) {
  return Object.keys(expeditionStartBonuses).map(Number).filter((floor) => floor === 1 || floor <= best);
}

// UNDERGROUND.LOOT from the game client. The bands describe the floor cleared.
const expeditionLootBands = [1, 25, 50, 75, 100, 150, 200];
const expeditionGeodeWeights = [
  [3.2, 2.8, 2, 2, 1, 1, 1],
  [.6, 2, 2.8, 3.2, 2.8, 2.8, 2.8],
  [0, 0, 1, 1.6, 2.8, 3.4, 3.4],
  [0, 0, 0, 0, .9, 2.4, 2.4],
  [0, 0, 0, 0, 0, .1, .3],
];
const expeditionOtherGuardWeights = [43, 50.3, 59.15, 54.6, 77.2, 77.7, 77.7];
const expeditionMoneyAndShardWeights = [820, 785, 750, 729.5, 673, 637, 637];
const expeditionPlateWeights = [0, .15, .6, .6, 1.2, 1.2, 1.2];

function expeditionLootTotals(platesEnabled) {
  const pools = expeditionLootBands.map((_, band) => {
    const geodes = expeditionGeodeWeights.map((weights) => weights[band]);
    const items = geodes.reduce((sum, weight) => sum + weight, expeditionOtherGuardWeights[band]);
    const guard = items + (platesEnabled ? expeditionPlateWeights[band] : 0);
    return {uncommon: geodes[1], rare: geodes[2], legendary: geodes[3], guard, wall: guard + expeditionMoneyAndShardWeights[band]};
  });
  const totals = [{uncommon: 0, rare: 0, legendary: 0}];
  const baseRolls = 2 * 1.2;
  let band = 0;
  for (let floor = 1; floor <= 1000; floor++) {
    if (floor === expeditionLootBands[band + 1]) band++;
    const {uncommon, rare, legendary, guard, wall} = pools[band];
    const weight = baseRolls * (1 / wall + (floor % 10 === 0 ? 1 / guard : 0));
    const previous = totals[floor - 1];
    totals.push({
      uncommon: previous.uncommon + weight * uncommon,
      rare: previous.rare + weight * rare,
      legendary: previous.legendary + weight * legendary,
    });
  }
  return totals;
}

// A shared projection based on floor-one battle samples, just as in the
// ordinary expedition recommendation. Unknown-theme teams average projections
// across their possible themes rather than treating the rewards as additive.
function averageExpeditionLoot(forecasts) {
  if (!forecasts.length) return [];
  return forecasts[0].map(({from},i)=>({from,
    ...Object.fromEntries(["uncommon","rare","legendary"].map(grade=>[grade,
      forecasts.reduce((sum,rows)=>sum+(rows[i]?.[grade]??0),0)/forecasts.length])),
    ...(forecasts.every(rows => Number.isFinite(rows[i]?.miningMs)) && {miningMs:
      forecasts.reduce((sum, rows) => sum + rows[i].miningMs, 0) / forecasts.length}),
  }));
}

function expeditionLootForecast(clearedFloors, starts, totals, lootBonus = 0, miningMs) {
  // Count rewards from the chosen start through the last cleared floor of each run.
  // FriendLend loot bonus: game multiplies money/shards/items by (1 + fb), where
  // fb = Math.max(0, ...team.map(mon => FriendLend.lootBonus(mon))) (max, not sum).
  const friendMultiplier = 1 + Math.max(0, Number(lootBonus) || 0);
  return starts.map((from, index) => {
    const skipped = totals[from - 1];
    let uncommon = 0;
    let rare = 0;
    let legendary = 0;
    for (const floor of clearedFloors) {
      if (floor < from) continue;
      const cleared = totals[floor];
      uncommon += cleared.uncommon - skipped.uncommon;
      rare += cleared.rare - skipped.rare;
      legendary += cleared.legendary - skipped.legendary;
    }
    const multiplier = expeditionStartBonuses[from] / clearedFloors.length * friendMultiplier;
    return {from, uncommon: uncommon * multiplier, rare: rare * multiplier, legendary: legendary * multiplier,
      ...(Number.isFinite(miningMs?.[index]) && {miningMs: miningMs[index]})};
  });
}
