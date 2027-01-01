const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.join(__dirname, "..");

// Game v0.6.341 (build 2211e63b0a) added the 8 legendary mega raid species to the elite
// chroma (shiny) HP/power multiplier table (shinyEliteKnobs).
// v0.6.40 (build 4e68b45bee) rebalanced every elite multiplier: ELITE_ADJ 70 -> 89 species
// (adds 151 Mew and 493 Arceus + 49301..49317 forms) and ELITE_CHROMA 71 -> 89 species
// (adds 493 + the 17 forms); every old entry changed and CONFIG.ELITE.BASE.hp went 6 -> 2.7.
// v0.6.41 (build 8d943327fc) readjusted Elite V and shiny fights again: 71 of the 89 ELITE_ADJ
// entries (T4/T5 mostly) and 71 of the 89 ELITE_CHROMA entries lost attack, and ELITE_CHROMA
// gained 64901 (Genesect douse drive) for 90 keys; the 18 Arceus keys are unchanged.
function loadConst(src, pattern, name) {
  const match = src.match(pattern);
  assert.ok(match, "not found: " + name);
  const context = vm.createContext({});
  vm.runInContext("globalThis.value = " + match[1], context);
  return JSON.parse(JSON.stringify(context.value));
}
const raidSrc = fs.readFileSync(path.join(root, "extension/raid-rules-data.js"), "utf8");
const knobs = loadConst(raidSrc, /const shinyEliteKnobs = (\{[\s\S]*?\});/, "shinyEliteKnobs");
const simSrc = fs.readFileSync(path.join(root, "extension/simulation-data.js"), "utf8");
const simulationData = loadConst(simSrc, /const simulationData = (\{[\s\S]*\});/, "simulationData");
const safari = fs.readFileSync(path.join(root, "downloads/pokecatch-guide-safari.user.js"), "utf8");

const added = {
  "71501": [0.785, 0.846], // 메가뮤츠X
  "71502": [0.782, 0.858], // 메가뮤츠Y
  "73801": [0.779, 0.866], // 메가라티아스
  "73811": [0.786, 0.855], // 메가라티오스
  "73821": [0.793, 0.837], // 원시가이오가
  "73831": [0.789, 0.859], // 원시그란돈
  "73841": [0.78, 0.851],  // 메가레쿠쟈
  "77191": [0.786, 0.834], // 메가디안시
};
const kalosAdded = {
  "716": [0.8, 0.849], "717": [0.835, 0.799], "718": [0.766, 0.891], "719": [0.813, 0.83],
  "720": [0.825, 0.823], "721": [0.807, 0.824], "72001": [0.799, 0.887],
};
const arceus = {
  "493": [0.79, 0.889], "49301": [0.769, 0.933], "49317": [0.792, 0.908],
};
const arceusKeys = ["493", ...Array.from({length: 17}, (_, i) => String(49301 + i))];

test("shinyEliteKnobs covers all 90 elite chroma species including the 8 legendary megas, 7 Kalos, the 18 Arceus keys and Genesect drive 64901 (v0.6.41)", () => {
  assert.equal(Object.keys(knobs).length, 90);
  assert.deepEqual(knobs["64901"], [0.807, 0.429], "v0.6.41 genevo drive 64901");
  for (const [id, value] of Object.entries({...added, ...kalosAdded, ...arceus})) {
    assert.deepEqual(knobs[id], value, id);
  }
  for (const id of arceusKeys) assert.ok(id in knobs, "missing Arceus key " + id);
});

test("v0.6.41 readjusts every elite chroma power multiplier (HP stays)", () => {
  assert.deepEqual(knobs["144"], [0.843, 0.778]);
  assert.deepEqual(knobs["150"], [0.792, 0.861]);
  assert.deepEqual(knobs["38601"], [0.864, 0.765]);
  assert.deepEqual(knobs["64801"], [0.816, 0.82]);
});

test("v0.6.41 readjusts the rank (non-chroma) elite multipliers — 71 of 89 changed, Arceus keys unchanged", () => {
  assert.deepEqual(simulationData.knobs["71501"], [[1.011, 0.864], [0.907, 1.041], [0.819, 1.269], [0.728, 1.464], [0.641, 1.612]]);
  assert.deepEqual(simulationData.knobs["73831"], [[1.563, 0.393], [1.38, 0.474], [1.233, 0.584], [1.089, 0.675], [0.966, 0.721]]);
  assert.deepEqual(simulationData.knobs["144"], [[2.322, 0.952], [1.906, 1.243], [1.763, 1.499], [1.613, 1.738], [1.452, 1.92]]);
  assert.deepEqual(simulationData.knobs["151"], [[1.119, 1.643], [0.934, 2.187], [0.885, 2.341], [0.795, 2.544], [0.716, 2.561]]);
  assert.deepEqual(simulationData.knobs["493"], [[0.81, 1.223], [0.81, 1.223], [0.81, 1.223], [0.81, 1.223], [0.81, 1.223]]);
  assert.deepEqual(simulationData.knobs["49301"], [[0.847, 1.638], [0.847, 1.638], [0.847, 1.638], [0.847, 1.638], [0.847, 1.638]]);
  assert.deepEqual(simulationData.knobs["49317"], [[0.688, 1.691], [0.688, 1.691], [0.688, 1.691], [0.688, 1.691], [0.688, 1.691]]);
  assert.equal(Object.keys(simulationData.knobs).length, 89);
});

test("simulation-worker applies shinyEliteKnobs only to chroma elites and legendary mega captures, with ELITE.BASE.hp 2.7", () => {
  const worker = fs.readFileSync(path.join(root, "extension/simulation-worker.js"), "utf8");
  assert.ok(worker.includes("const [shinyHp, shinyPower] = elite && screen.chroma"));
  assert.ok(worker.includes("? shinyEliteKnobs[screen.target] ?? shinyEliteKnobs[eliteBase] ?? [1, 1] : [1, 1];"));
  assert.ok(worker.includes("boss.hp = Math.floor(boss.stats.hp * raidLevelHp(cap) * 4.5 * 2.7 * hpFactor * shinyHp);"));
  assert.ok(!worker.includes("4.5 * 6 *"));
  assert.ok(worker.includes("battleOptions = {power: powerFactor * shinyPower};"));
  assert.ok(worker.includes("shinyBonus: screen.chroma ? 0.15 : .1"), "v0.6.354 ELITE.CHROMA.STAT 0.15");
});

test("Safari userscript embeds the v0.6.40 elite chroma knobs and build", () => {
  const safariKnobs = loadConst(safari, /const shinyEliteKnobs = (\{[\s\S]*?\});/, "safari shinyEliteKnobs");
  for (const [id, value] of Object.entries({...added, ...kalosAdded, ...arceus})) {
    assert.deepEqual(safariKnobs[id], value, id);
  }
  assert.equal(safari.split('"71501":[0.785,0.846]').length - 1, 1);
  assert.ok(!safari.includes('"71501":[0.8,0.858]'));
  assert.equal(safari.split('build: "4e68b45bee"').length - 1, 2);
  // Additional v0.6.40 modules use the same verified build label.
  assert.ok(safari.split("v0.6.40 (build 4e68b45bee)").length - 1 >= 2);
  assert.ok(!safari.includes('build: "94ea9c5723"'));
  assert.ok(!safari.includes('build: "fcec65bbe0"'));
});

test("Chrome extension files match the Safari userscript for the new table", () => {
  assert.equal(raidSrc.split('"71501":[0.785,0.846]').length - 1, 1);
  assert.match(raidSrc, /const shinyEliteKnobs = \{[^}]*"716":\[0\.8,0\.849\][^}]*"72001":\[0\.799,0\.887\][^}]*"77191":\[0\.786,0\.834\]\};/);
  assert.match(raidSrc, /"64801":\[0\.816,0\.82\],"64901":\[0\.807,0\.429\]/);
});
