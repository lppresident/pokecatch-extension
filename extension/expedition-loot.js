"use strict";

const expeditionStartBonuses = {1: 1, 25: 1, 50: 1.05, 75: 1.1, 100: 1.15, 150: 1.3};
function unlockedExpeditionStarts(best) {
  return Object.keys(expeditionStartBonuses).map(Number).filter((floor) => floor === 1 || floor <= best);
}
// v0.6.42 CONFIG.UNDERGROUND.THEME_REROLL = 20 — 비어 있는 모든 자리의 테마를 바꾼다.
// 비용은 20 × (오늘 바꾼 횟수 + 1) 조각(20/40/60…)이고 횟수는 매일(파리 자정) 초기화된다.
const expeditionThemeReroll = Object.freeze({cost: 20, step: 20, reset: "daily"});
function expeditionThemeRerollCost(rerollsToday = 0) {
  const used = Math.max(0, Math.floor(Number(rerollsToday) || 0));
  return expeditionThemeReroll.cost + expeditionThemeReroll.step * used;
}

// v0.6.421 (app.f69a4c4cb9.js, build 7f173c6f82): the Supreme Geode (geode4 / 지존의 원석) pool
// adds Arceus forms (FORMS.formsOf(493) = 493, 49301..49317) to the 8 isSupreme Kalos megas, so
// every one of the 18 jewel types now drops from the geode itself at the same chance — no Arceus
// required (was 9 types from the isSupreme megas only). Drop weights below are unchanged.
const expeditionSupremeGeodeTypes = Object.freeze([
  "normal", "fire", "water", "grass", "electric", "ice", "fighting", "poison", "ground",
  "flying", "psychic", "bug", "rock", "ghost", "dragon", "dark", "steel", "fairy",
]);

// UNDERGROUND.LOOT from the game client (v0.6.40, build 4e68b45bee). The bands describe the floor cleared.
// Band 8 (250+) repeats the 200 band except geode4 w 0.3 → 0.45 (guard weight 0.38 → 0.57).
// `w` is the wall-roll weight and `g` the guard-roll weight: the game picks
// `(guard && item.g ? item.g : item.w)[tier]`, so an item without `g` uses `w` in guard rolls too.
// Guard rolls only pick `guard` items (shards is wall-only; money gained guard:true in v0.6.40).
// GUARD_EVERY 10, WALL_ROLLS 2, GUARD_ROLLS 2, LOOT_MULT 1.2 are unchanged.
const expeditionLootBands = [1, 25, 50, 75, 100, 150, 200, 250];
const expeditionLootItems = [
  {id: "money", kind: "money", guard: true, w: [806, 774.8, 743.4, 720.55, 673.3, 636.8, 636.8, 636.8], g: [2, 3.2, 4.4, 3.68, 6.7, 6.55, 6.55, 6.55]},
  {id: "shards", kind: "shards", w: [20, 20, 20, 20, 20, 20, 20, 20]},
  {id: "rare-candy", kind: "item", guard: true, w: [2.1, 2.2, 6.8, 6.7, 13.9, 13.9, 13.9, 13.9], g: [2.3, 2.5, 8, 7.9, 17, 16.9, 16.9, 16.9]},
  {id: "exp-candy-s", kind: "item", guard: true, w: [31.9, 16.5, 5.6, 0, 0, 0, 0, 0], g: [34.9, 19, 6.6, 0, 0, 0, 0, 0]},
  {id: "exp-candy-m", kind: "item", guard: true, w: [0, 16.5, 16.9, 11.2, 5.8, 0, 0, 0], g: [0, 19, 19.9, 13.1, 7.1, 0, 0, 0]},
  {id: "exp-candy-xl", kind: "item", guard: true, w: [0, 0, 11.3, 16.8, 17.4, 17.4, 17.4, 17.4], g: [0, 0, 13.3, 19.6, 21.3, 21.2, 21.2, 21.2]},
  {id: "exp-candy-big", kind: "item", guard: true, w: [0, 0, 0, 0, 11.6, 17.4, 17.4, 17.4], g: [0, 0, 0, 0, 14.2, 21.2, 21.2, 21.2]},
  {id: "stone", kind: "item", guard: true, w: [3, 3, 1.5, 1.5, 0.5, 0.5, 0.5, 0.5]},
  {id: "stone2", kind: "item", guard: true, w: [0, 2, 2, 2, 0.7, 0.7, 0.7, 0.7]},
  {id: "evo-item", kind: "item", guard: true, w: [0, 0, 0.25, 0.75, 1, 1, 1, 1]},
  {id: "evo-item-sinnoh", kind: "item", guard: true, w: [0, 0.3, 1.4, 2.6, 3, 3, 3, 3]},
  {id: "geode0", kind: "geode", tier: 0, guard: true, w: [3.2, 2.8, 2, 2, 1, 1, 1, 1], g: [3.87, 3.56, 2.62, 2.43, 1.36, 1.27, 1.27, 1.27]},
  {id: "geode1", kind: "geode", tier: 1, guard: true, w: [0.6, 2, 2.8, 3.2, 2.8, 2.8, 2.8, 2.8], g: [0.73, 2.54, 3.67, 3.89, 3.81, 3.56, 3.55, 3.55]},
  {id: "geode2", kind: "geode", tier: 2, guard: true, w: [0, 0, 1, 1.6, 2.8, 3.4, 3.4, 3.4], g: [0, 0, 1.31, 1.95, 3.81, 4.33, 4.31, 4.31]},
  {id: "geode3", kind: "geode", tier: 3, guard: true, w: [0, 0, 0, 0, 0.9, 2.4, 2.4, 2.4], g: [0, 0, 0, 0, 1.22, 3.06, 3.04, 3.04]},
  {id: "geode4", kind: "geode", tier: 4, guard: true, w: [0, 0, 0, 0, 0, 0.1, 0.3, 0.45], g: [0, 0, 0, 0, 0, 0.13, 0.38, 0.57]},
  {id: "fossil", kind: "fossil", guard: true, w: [0, 0, 0, 2, 3, 4, 4, 4]},
  {id: "plate", kind: "plate", guard: true, w: [0, 0.15, 0.6, 0.6, 1.2, 1.2, 1.2, 1.2]},
];
// The three field berries retired from ITEMS in v0.6.40 — only expeditions already under way
// still award them (LOOT.PAST, 8 kinds).
const expeditionLootPast = ["cheri-berry", "pinap-berry", "lansat-berry", "golden-razz-berry", "nanab-berry", "enigma-berry", "bluk-berry", "starf-berry"];

// Pool weights derived from expeditionLootItems, per band. Guard rolls read `g` where it exists
// and fall back to `w`; wall rolls always read `w`.
const expeditionGuardWeight = (item) => item.g ?? item.w;
const expeditionBandSum = (items, guard) => expeditionLootBands.map((_, band) =>
  items.reduce((sum, item) => sum + (guard ? expeditionGuardWeight(item) : item.w)[band], 0));
const expeditionGeodeItems = [0, 1, 2, 3, 4].map((tier) => expeditionLootItems.find((item) => item.kind === "geode" && item.tier === tier));
const expeditionNonGeode = (guard) => expeditionLootItems.filter((item) => (!guard || item.guard) && !["geode", "money", "shards", "plate"].includes(item.kind));
const expeditionGeodeWeights = expeditionGeodeItems.map((item) => item.w);
const expeditionGeodeGuardWeights = expeditionGeodeItems.map(expeditionGuardWeight);
const expeditionOtherWallWeights = expeditionBandSum(expeditionNonGeode(false), false);
const expeditionOtherGuardWeights = expeditionBandSum(expeditionNonGeode(true), true);
const expeditionMoneyAndShardWeights = expeditionBandSum(expeditionLootItems.filter((item) => item.kind === "money" || item.kind === "shards"), false);
const expeditionMoneyGuardWeights = expeditionBandSum(expeditionLootItems.filter((item) => item.kind === "money"), true);
const expeditionPlateWeights = expeditionBandSum(expeditionLootItems.filter((item) => item.kind === "plate"), false);

const expeditionCandyItems = ["rare-candy", "exp-candy-big"].map(id => expeditionLootItems.find(item => item.id === id));
const expeditionLootGrades = ["mega", "legendary", "rare", "uncommon", "common", "rareCandy", "bigCandy"];

function expeditionLootTotals(platesEnabled, megaEnabled = true) {
  const pools = expeditionLootBands.map((_, band) => {
    const wallGeodes = expeditionGeodeWeights.map((weights) => weights[band]);
    const guardGeodes = expeditionGeodeGuardWeights.map((weights) => weights[band]);
    // Geode tier 4 ("Géode suprême" / 지존의 원석, item geode4) is only in the roll pool
    // while Mega.open() is true: the game filters `item.tier !== 4 || Mega.open()`.
    // Mega.open() is a global flag (kalos region exists and is not wip) — true on live
    // v0.6.40 for every save — so it is not a save-state unlock. The parameter mirrors
    // the filter: with it off geode4 leaves the weight pool entirely (denominator too).
    if (!megaEnabled) {
      wallGeodes[4] = 0;
      guardGeodes[4] = 0;
    }
    const plate = platesEnabled ? expeditionPlateWeights[band] : 0;
    const wall = wallGeodes.reduce((sum, weight) => sum + weight, expeditionOtherWallWeights[band] + plate + expeditionMoneyAndShardWeights[band]);
    const guard = guardGeodes.reduce((sum, weight) => sum + weight, expeditionOtherGuardWeights[band] + plate + expeditionMoneyGuardWeights[band]);
    return {wallGeodes, guardGeodes, wall, guard};
  });
  const totals = [{uncommon: 0, rare: 0, legendary: 0, mega: 0, common: 0, rareCandy: 0, bigCandy: 0}];
  const baseRolls = 2 * 1.2; // WALL_ROLLS × LOOT_MULT = GUARD_ROLLS × LOOT_MULT expected drops per roll type per floor
  let band = 0;
  for (let floor = 1; floor <= 1000; floor++) {
    if (floor === expeditionLootBands[band + 1]) band++;
    const {wallGeodes, guardGeodes, wall, guard} = pools[band];
    const wallRolls = baseRolls / wall;
    const guardRolls = floor % 10 === 0 ? baseRolls / guard : 0;
    const grade = (tier) => wallRolls * wallGeodes[tier] + guardRolls * guardGeodes[tier];
    const candy = item => wallRolls * item.w[band] + guardRolls * expeditionGuardWeight(item)[band];
    const previous = totals[floor - 1];
    totals.push({
      uncommon: previous.uncommon + grade(1),
      rare: previous.rare + grade(2),
      legendary: previous.legendary + grade(3),
      mega: previous.mega + grade(4),
      common: previous.common + grade(0),
      rareCandy: previous.rareCandy + candy(expeditionCandyItems[0]),
      bigCandy: previous.bigCandy + candy(expeditionCandyItems[1]),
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
    ...Object.fromEntries(expeditionLootGrades.map(grade=>[grade,
      forecasts.reduce((sum,rows)=>sum+(rows[i]?.[grade]??0),0)/forecasts.length])),
    ...(forecasts.every(rows => Number.isFinite(rows[i]?.miningMs)) && {miningMs:
      forecasts.reduce((sum, rows) => sum + rows[i].miningMs, 0) / forecasts.length}),
  }));
}

function expeditionLootForecast(clearedFloors, starts, totals, lootBonus = 0, miningMs) {
  // Count rewards from the chosen start through the last cleared floor of each run.
  // Geodes are not scaled by the FriendLend loot bonus: the game settles fb only on
  // money, shards and items, and copies the geodes array unchanged (app.js v0.6.40
  // Xt(): `geodes:[...q.geodes]`; borrow help: "Le nombre de géodes ne change pas").
  // Both candies are items: live settlement applies fb in (0, 0.5] with stochastic
  // rounding, so their expected count scales exactly by (1 + fb).
  // The start-floor bonus (roll count ×START_BONUS) applies to all rewards.
  const itemMultiplier = lootBonus > 0 && lootBonus <= .5 ? 1 + lootBonus : 1;
  return starts.map((from, index) => {
    const skipped = totals[from - 1];
    let uncommon = 0;
    let rare = 0;
    let legendary = 0;
    let mega = 0, common = 0, rareCandy = 0, bigCandy = 0;
    for (const floor of clearedFloors) {
      if (floor < from) continue;
      const cleared = totals[floor];
      uncommon += cleared.uncommon - skipped.uncommon;
      rare += cleared.rare - skipped.rare;
      legendary += cleared.legendary - skipped.legendary;
      mega += cleared.mega - skipped.mega;
      common += cleared.common - skipped.common;
      rareCandy += cleared.rareCandy - skipped.rareCandy;
      bigCandy += cleared.bigCandy - skipped.bigCandy;
    }
    const multiplier = expeditionStartBonuses[from] / clearedFloors.length;
    return {from, uncommon: uncommon * multiplier, rare: rare * multiplier, legendary: legendary * multiplier, mega: mega * multiplier,
      common: common * multiplier, rareCandy: rareCandy * multiplier * itemMultiplier, bigCandy: bigCandy * multiplier * itemMultiplier,
      ...(Number.isFinite(miningMs?.[index]) && {miningMs: miningMs[index]})};
  });
}
