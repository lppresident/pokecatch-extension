// v0.6.40 UNDERGROUND.LOOT 표 검증: BANDS 8칸(250층 신규), ITEMS 18종(w/g),
// PAST 8종(현장 지급 폐지된 나무열매), guard 굴림 전용 `g` 배열.
// 게임 번들 app.89f6c77a6f.js (BUILD 4e68b45bee) CONFIG.UNDERGROUND.LOOT 에서 기계 추출한 값이다.
const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");

const root = path.join(__dirname, "..");
const plain = value => JSON.parse(JSON.stringify(value));

const source = fs.readFileSync(path.join(root, "extension/expedition-loot.js"), "utf8");
const loot = vm.runInContext(source + `
  ({expeditionLootBands, expeditionLootItems, expeditionLootPast,
    expeditionGeodeWeights, expeditionGeodeGuardWeights, expeditionOtherWallWeights,
    expeditionOtherGuardWeights, expeditionMoneyAndShardWeights, expeditionMoneyGuardWeights,
    expeditionPlateWeights, expeditionLootTotals})
`, vm.createContext({console}), {filename: "expedition-loot.js"});

const close = (actual, expected, label) =>
  assert.ok(Math.abs(actual - expected) < 1e-12, `${label}: ${actual} !== ${expected}`);
const closeArray = (actual, expected, label) => {
  assert.equal(actual.length, expected.length, `${label} 길이`);
  expected.forEach((value, index) => close(actual[index], value, `${label}[${index}]`));
};
const sum = (array) => array.reduce((total, value) => total + value, 0);

test("BANDS: 8칸, 250층 밴드 신규 — [1, 25, 50, 75, 100, 150, 200, 250]", () => {
  assert.deepEqual(plain(loot.expeditionLootBands), [1, 25, 50, 75, 100, 150, 200, 250]);
});

test("ITEMS 18종: 나무열매 berry·berry2·starf-berry 삭제, 모든 w·g 8칸, geode4 250층 w 0.45·g 0.57", () => {
  const items = plain(loot.expeditionLootItems);
  assert.equal(items.length, 18);
  assert.deepEqual(items.map(item => item.id), [
    "money", "shards", "rare-candy", "exp-candy-s", "exp-candy-m", "exp-candy-xl", "exp-candy-big",
    "stone", "stone2", "evo-item", "evo-item-sinnoh", "geode0", "geode1", "geode2", "geode3", "geode4", "fossil", "plate",
  ]);
  const ids = new Set(items.map(item => item.id));
  for (const retired of ["berry", "berry2", "starf-berry"]) assert.ok(!ids.has(retired), `삭제된 항목 ${retired}`);
  for (const item of items) {
    assert.equal(item.w.length, 8, `${item.id} w 길이`);
    if (item.g) assert.equal(item.g.length, 8, `${item.id} g 길이`);
  }
  const geode4 = items.find(item => item.id === "geode4");
  assert.equal(geode4.kind, "geode");
  assert.equal(geode4.tier, 4);
  assert.equal(geode4.guard, true);
  assert.deepEqual(geode4.w, [0, 0, 0, 0, 0, 0.1, 0.3, 0.45]);
  assert.deepEqual(geode4.g, [0, 0, 0, 0, 0, 0.13, 0.38, 0.57]);
  // 250층 밴드는 200층 밴드와 geode4(그리고 지존 원석의 guard 가중치)만 다르다.
  for (const item of items) {
    if (item.id === "geode4") continue;
    assert.equal(item.w[7], item.w[6], `${item.id} 250층 w`);
    if (item.g) assert.equal(item.g[7], item.g[6], `${item.id} 250층 g`);
  }
  // 사탕·원석 가중치가 v0.6.354 값에서 올랐다 (이상한사탕 12→13.9, 경험사탕 XL 15→17.4, geode0 1→1 …).
  assert.deepEqual(items.find(item => item.id === "rare-candy").w, [2.1, 2.2, 6.8, 6.7, 13.9, 13.9, 13.9, 13.9]);
  assert.deepEqual(items.find(item => item.id === "exp-candy-xl").w, [0, 0, 11.3, 16.8, 17.4, 17.4, 17.4, 17.4]);
  assert.deepEqual(items.find(item => item.id === "exp-candy-big").w, [0, 0, 0, 0, 11.6, 17.4, 17.4, 17.4]);
});

test("PAST: 출발한 탐험용 나무열매 8종은 남고 ITEMS 에서는 빠졌다", () => {
  assert.deepEqual(plain(loot.expeditionLootPast), [
    "cheri-berry", "pinap-berry", "lansat-berry", "golden-razz-berry",
    "nanab-berry", "enigma-berry", "bluk-berry", "starf-berry",
  ]);
  const ids = new Set(loot.expeditionLootItems.map(item => item.id));
  for (const name of loot.expeditionLootPast) assert.ok(!ids.has(name), `PAST 항목이 ITEMS 에 남아 있다: ${name}`);
});

test("g 배열: money·rare-candy·경험사탕 4종·원석 5종에만 있고, guard 굴림 파생 가중치는 g ?? w", () => {
  const items = plain(loot.expeditionLootItems);
  assert.deepEqual(items.filter(item => item.g).map(item => item.id), [
    "money", "rare-candy", "exp-candy-s", "exp-candy-m", "exp-candy-xl", "exp-candy-big",
    "geode0", "geode1", "geode2", "geode3", "geode4",
  ]);
  // money 는 v0.6.40 에서 guard:true 가 되어 수호자 굴림에도 뽑힌다 (가중치는 작은 g).
  const money = items.find(item => item.id === "money");
  assert.equal(money.guard, true);
  assert.deepEqual(money.g, [2, 3.2, 4.4, 3.68, 6.7, 6.55, 6.55, 6.55]);
  // shards 는 여전히 일반(wall) 굴림 전용이다.
  const shards = items.find(item => item.id === "shards");
  assert.notEqual(shards.guard, true);
  assert.equal(shards.g, undefined);

  const guardWeight = item => item.g ?? item.w;
  const geodeItems = [0, 1, 2, 3, 4].map(tier => items.find(item => item.kind === "geode" && item.tier === tier));
  assert.deepEqual(plain(loot.expeditionGeodeWeights), geodeItems.map(item => item.w));
  assert.deepEqual(plain(loot.expeditionGeodeGuardWeights), geodeItems.map(guardWeight));
  assert.notDeepEqual(plain(loot.expeditionGeodeGuardWeights), plain(loot.expeditionGeodeWeights),
    "수호자 굴림은 w 가 아니라 g 배열을 써야 한다");

  const bands = loot.expeditionLootBands;
  const otherGuard = items.filter(item => item.guard && !["geode", "money", "shards", "plate"].includes(item.kind));
  const otherWall = items.filter(item => !["geode", "money", "shards", "plate"].includes(item.kind));
  assert.deepEqual(plain(loot.expeditionOtherGuardWeights), plain(bands.map((_, band) => sum(otherGuard.map(item => guardWeight(item)[band])))));
  assert.deepEqual(plain(loot.expeditionOtherWallWeights), plain(bands.map((_, band) => sum(otherWall.map(item => item.w[band])))));
  assert.deepEqual(plain(loot.expeditionMoneyAndShardWeights), plain(bands.map((_, band) => sum(items.filter(item => item.kind === "money" || item.kind === "shards").map(item => item.w[band])))));
  assert.deepEqual(plain(loot.expeditionMoneyGuardWeights), plain(bands.map((_, band) => sum(items.filter(item => item.kind === "money").map(item => guardWeight(item)[band])))));
  assert.deepEqual(plain(loot.expeditionPlateWeights), plain(bands.map((_, band) => sum(items.filter(item => item.kind === "plate").map(item => item.w[band])))));

  // v0.6.40 재산출 값 (소수 오차 허용)
  closeArray(loot.expeditionOtherGuardWeights, [40.2, 45.8, 52.95, 49.45, 67.8, 68.5, 68.5, 68.5], "otherGuard");
  closeArray(loot.expeditionOtherWallWeights, [37, 40.5, 45.75, 43.55, 56.9, 57.9, 57.9, 57.9], "otherWall");
  closeArray(loot.expeditionMoneyAndShardWeights, [826, 794.8, 763.4, 740.55, 693.3, 656.8, 656.8, 656.8], "moneyAndShard");
  closeArray(loot.expeditionMoneyGuardWeights, [2, 3.2, 4.4, 3.68, 6.7, 6.55, 6.55, 6.55], "moneyGuard");
  closeArray(loot.expeditionPlateWeights, [0, 0.15, 0.6, 0.6, 1.2, 1.2, 1.2, 1.2], "plate");
  closeArray(loot.expeditionGeodeGuardWeights[0], [3.87, 3.56, 2.62, 2.43, 1.36, 1.27, 1.27, 1.27], "geode0 guard");
});

test("수호자 층(10층마다) 굴림은 g 가중치를 쓴다 — 150층 증가분이 w 기준보다 크고 g 기준과 일치", () => {
  const totals = loot.expeditionLootTotals(false);
  const items = plain(loot.expeditionLootItems);
  const band = 5; // 150~199층
  const geode = (tier) => items.find(item => item.kind === "geode" && item.tier === tier);
  const geode4 = geode(4);
  // 플레이트 꺼짐: 플레이트를 뺀 전 항목 w 합이 일반 풀, guard 항목의 g ?? w 합이 수호자 풀.
  const wall = sum(items.filter(item => item.kind !== "plate").map(item => item.w[band]));
  const guardItems = items.filter(item => item.guard && item.kind !== "plate");
  const guard = sum(guardItems.map(item => (item.g ?? item.w)[band]));
  const wallPart = 2.4 * geode4.w[band] / wall;
  const withG = wallPart + 2.4 * geode4.g[band] / guard;
  const withW = wallPart + 2.4 * geode4.w[band] / guard;
  close(totals[150].mega - totals[149].mega, withG, "150층 g 기준 증가분");
  assert.ok(totals[150].mega - totals[149].mega > withW, "w 기준이면 더 작아야 한다(g 0.13 > w 0.1)");
  // 10층마다가 아니면 수호자 굴림이 없다.
  close(totals[151].mega - totals[150].mega, wallPart, "151층 일반 굴림만");
});

test("250층 밴드 결과: 지존 누적 0.153224591… (v0.6.354 0.130286714… 대비 +17.6%), 500·1000층 누적", () => {
  const totals = loot.expeditionLootTotals(false);
  close(totals[250].mega, 0.15322459114442696, "250층 지존");
  close(totals[250].legendary, 2.038043671007969, "250층 전설");
  close(totals[250].rare, 3.9162006823711644, "250층 드묾");
  close(totals[250].uncommon, 4.630883934548301, "250층 조금 드묾");
  close(totals[500].mega, 0.9153328568908571, "500층 지존");
  close(totals[1000].mega, 2.4395493883837283, "1000층 지존");
  assert.ok(totals[250].mega > 0.13028671423625968, "v0.6.354 250층 지존 기댓값보다 높다");
});
