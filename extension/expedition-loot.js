"use strict";

const expeditionStartBonuses = {1: 1, 25: 1, 50: 1.05, 75: 1.1, 100: 1.15, 150: 1.3};
function unlockedExpeditionStarts(best) {
  return Object.keys(expeditionStartBonuses).map(Number).filter((floor) => floor === 1 || floor <= best);
}

// UNDERGROUND.LOOT from the game client (v0.6.354). The bands describe the floor cleared.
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

function expeditionLootTotals(platesEnabled, megaEnabled = true) {
  const pools = expeditionLootBands.map((_, band) => {
    const geodes = expeditionGeodeWeights.map((weights) => weights[band]);
    // Geode tier 4 ("Géode suprême" / 지존의 원석, item geode4) is only in the roll pool
    // while Mega.open() is true: the game filters `item.tier !== 4 || Mega.open()`.
    // Mega.open() is a global flag (kalos region exists and is not wip) — true on live
    // v0.6.354 for every save — so it is not a save-state unlock. The parameter mirrors
    // the filter: with it off geode4 leaves the weight pool entirely (denominator too).
    if (!megaEnabled) geodes[4] = 0;
    const items = geodes.reduce((sum, weight) => sum + weight, expeditionOtherGuardWeights[band]);
    const guard = items + (platesEnabled ? expeditionPlateWeights[band] : 0);
    return {uncommon: geodes[1], rare: geodes[2], legendary: geodes[3], mega: geodes[4], guard, wall: guard + expeditionMoneyAndShardWeights[band]};
  });
  const totals = [{uncommon: 0, rare: 0, legendary: 0, mega: 0}];
  const baseRolls = 2 * 1.2; // WALL_ROLLS × LOOT_MULT expected drops per floor
  let band = 0;
  for (let floor = 1; floor <= 1000; floor++) {
    if (floor === expeditionLootBands[band + 1]) band++;
    const {uncommon, rare, legendary, mega, guard, wall} = pools[band];
    const weight = baseRolls * (1 / wall + (floor % 10 === 0 ? 1 / guard : 0));
    const previous = totals[floor - 1];
    totals.push({
      uncommon: previous.uncommon + weight * uncommon,
      rare: previous.rare + weight * rare,
      legendary: previous.legendary + weight * legendary,
      mega: previous.mega + weight * mega,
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
    ...Object.fromEntries(["uncommon","rare","legendary","mega"].map(grade=>[grade,
      forecasts.reduce((sum,rows)=>sum+(rows[i]?.[grade]??0),0)/forecasts.length])),
    ...(forecasts.every(rows => Number.isFinite(rows[i]?.miningMs)) && {miningMs:
      forecasts.reduce((sum, rows) => sum + rows[i].miningMs, 0) / forecasts.length}),
  }));
}

function expeditionLootForecast(clearedFloors, starts, totals, lootBonus = 0, miningMs) {
  // Count rewards from the chosen start through the last cleared floor of each run.
  // Geodes are not scaled by the FriendLend loot bonus: the game settles fb only on
  // money, shards and items, and copies the geodes array unchanged (app.js v0.6.354
  // Ge(): `geodes:[...wt.geodes]`; borrow help: "Le nombre de géodes ne change pas").
  // The start-floor bonus (roll count ×START_BONUS) applies to geodes; lootBonus stays
  // in the signature because callers still use it to break recommendation ties.
  return starts.map((from, index) => {
    const skipped = totals[from - 1];
    let uncommon = 0;
    let rare = 0;
    let legendary = 0;
    let mega = 0;
    for (const floor of clearedFloors) {
      if (floor < from) continue;
      const cleared = totals[floor];
      uncommon += cleared.uncommon - skipped.uncommon;
      rare += cleared.rare - skipped.rare;
      legendary += cleared.legendary - skipped.legendary;
      mega += cleared.mega - skipped.mega;
    }
    const multiplier = expeditionStartBonuses[from] / clearedFloors.length;
    return {from, uncommon: uncommon * multiplier, rare: rare * multiplier, legendary: legendary * multiplier, mega: mega * multiplier,
      ...(Number.isFinite(miningMs?.[index]) && {miningMs: miningMs[index]})};
  });
}
