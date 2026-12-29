const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.join(__dirname, "..");

// Game v0.6.341 (build 2211e63b0a) added the 8 legendary mega raid species to the elite
// chroma (shiny) HP/power multiplier table (shinyEliteKnobs).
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
  "71501": [0.8, 0.858], // 메가뮤츠X
  "71502": [0.8, 0.869], // 메가뮤츠Y
  "73801": [0.8, 0.863], // 메가라티아스
  "73811": [0.8, 0.83],  // 메가라티오스
  "73821": [0.8, 0.86],  // 원시가이오가
  "73831": [0.8, 0.848], // 원시그란돈
  "73841": [0.8, 0.836], // 메가레쿠쟈
  "77191": [0.8, 0.854], // 메가디안시
};
const kalosAdded = {
  "716": [1, 0.796], "717": [1, 0.755], "718": [1, 0.677], "719": [1, 0.736],
  "720": [1, 0.714], "721": [1, 0.767], "72001": [1, 0.725],
};

test("shinyEliteKnobs covers all 71 elite chroma species including the 8 legendary megas and 7 Kalos additions (v0.6.354)", () => {
  assert.equal(Object.keys(knobs).length, 71);
  for (const [id, value] of Object.entries({...added, ...kalosAdded})) {
    assert.deepEqual(knobs[id], value, id);
  }
});

test("v0.6.354 lowers the elite chroma power multipliers (HP unchanged)", () => {
  assert.deepEqual(knobs["144"], [0.83, 0.884]);
  assert.deepEqual(knobs["150"], [0.85, 0.929]);
  assert.deepEqual(knobs["38601"], [0.8, 1.018]);
  assert.deepEqual(knobs["64801"], [0.82, 0.878]);
});

test("v0.6.354 lowers the rank (non-chroma) elite power multipliers; unchanged species stay put", () => {
  assert.deepEqual(simulationData.knobs["71501"], [[0.5, 0.913], [0.5, 0.904], [0.5, 0.899], [0.5, 0.89], [0.5, 0.88]]);
  assert.deepEqual(simulationData.knobs["73831"], [[0.6, 0.526], [0.6, 0.526], [0.6, 0.526], [0.6, 0.526], [0.6, 0.526]]);
  assert.deepEqual(simulationData.knobs["144"], [[1, 1.4], [1, 1.4], [1, 1.4], [1, 1.4], [1, 1.4]]);
  assert.equal(Object.keys(simulationData.knobs).length, 70);
});

test("simulation-worker applies shinyEliteKnobs only to chroma elites and legendary mega captures", () => {
  const worker = fs.readFileSync(path.join(root, "extension/simulation-worker.js"), "utf8");
  assert.ok(worker.includes("const [shinyHp, shinyPower] = elite && screen.chroma"));
  assert.ok(worker.includes("? shinyEliteKnobs[screen.target] ?? shinyEliteKnobs[eliteBase] ?? [1, 1] : [1, 1];"));
  assert.ok(worker.includes("boss.hp = Math.floor(boss.stats.hp * raidLevelHp(cap) * 4.5 * 6 * hpFactor * shinyHp);"));
  assert.ok(worker.includes("battleOptions = {power: powerFactor * shinyPower};"));
  assert.ok(worker.includes("shinyBonus: screen.chroma ? 0.15 : .1"), "v0.6.354 ELITE.CHROMA.STAT 0.15");
});

test("Safari userscript embeds the v0.6.354 elite chroma knobs and build", () => {
  const safariKnobs = loadConst(safari, /const shinyEliteKnobs = (\{[\s\S]*?\});/, "safari shinyEliteKnobs");
  for (const [id, value] of Object.entries({...added, ...kalosAdded})) {
    assert.deepEqual(safariKnobs[id], value, id);
  }
  assert.equal(safari.split('"71501":[0.8,0.858]').length - 1, 1);
  assert.equal(safari.split('build: "94ea9c5723"').length - 1, 2);
  assert.equal(safari.split("v0.6.354 (build 94ea9c5723)").length - 1, 2);
  assert.ok(!safari.includes('build: "fcec65bbe0"'));
});

test("Chrome extension files match the Safari userscript for the new table", () => {
  assert.equal(raidSrc.split('"71501":[0.8,0.858]').length - 1, 1);
  assert.match(raidSrc, /const shinyEliteKnobs = \{[^}]*"77191":\[0\.8,0\.854\],"716":\[1,0\.796\][^}]*"72001":\[1,0\.725\]\};/);
});
