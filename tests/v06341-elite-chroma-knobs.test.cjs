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
  "71501": [0.8, 0.965], // 메가뮤츠X
  "71502": [0.8, 0.97],  // 메가뮤츠Y
  "73801": [0.8, 0.97],  // 메가라티아스
  "73811": [0.8, 0.98],  // 메가라티오스
  "73821": [0.8, 0.96],  // 원시가이오가
  "73831": [0.8, 0.96],  // 원시그란돈
  "73841": [0.8, 0.96],  // 메가레쿠쟈
  "77191": [0.8, 0.96],  // 메가디안시
};

test("v0.6.341 adds the 8 legendary mega raid species to shinyEliteKnobs", () => {
  assert.equal(Object.keys(knobs).length, 64);
  for (const [id, value] of Object.entries(added)) {
    assert.deepEqual(knobs[id], value, id);
  }
});

test("existing elite chroma multipliers are unchanged", () => {
  assert.deepEqual(knobs["144"], [0.83, 1]);
  assert.deepEqual(knobs["150"], [0.85, 1]);
  assert.deepEqual(knobs["38601"], [0.8, 1.04]);
  assert.deepEqual(knobs["64801"], [0.82, 1]);
});

test("rank (non-chroma) elite knobs are untouched by v0.6.341", () => {
  assert.deepEqual(simulationData.knobs["71501"], [[0.5, 0.96], [0.5, 0.95], [0.5, 0.945], [0.5, 0.935], [0.5, 0.925]]);
  assert.deepEqual(simulationData.knobs["73831"], [[0.6, 0.55], [0.6, 0.55], [0.6, 0.55], [0.6, 0.55], [0.6, 0.55]]);
  assert.deepEqual(simulationData.knobs["144"], [[1, 1.4], [1, 1.4], [1, 1.4], [1, 1.4], [1, 1.4]]);
  assert.equal(Object.keys(simulationData.knobs).length, 70);
});

test("simulation-worker applies shinyEliteKnobs only to chroma elites and legendary mega captures", () => {
  const worker = fs.readFileSync(path.join(root, "extension/simulation-worker.js"), "utf8");
  assert.ok(worker.includes("const [shinyHp, shinyPower] = elite && screen.chroma"));
  assert.ok(worker.includes("? shinyEliteKnobs[screen.target] ?? shinyEliteKnobs[eliteBase] ?? [1, 1] : [1, 1];"));
  assert.ok(worker.includes("boss.hp = Math.floor(boss.stats.hp * raidLevelHp(cap) * 4.5 * 6 * hpFactor * shinyHp);"));
  assert.ok(worker.includes("battleOptions = {power: powerFactor * shinyPower};"));
});

test("Safari userscript embeds the v0.6.341 elite chroma knobs and v0.6.353 build", () => {
  const safariKnobs = loadConst(safari, /const shinyEliteKnobs = (\{[\s\S]*?\});/, "safari shinyEliteKnobs");
  for (const [id, value] of Object.entries(added)) {
    assert.deepEqual(safariKnobs[id], value, id);
  }
  assert.equal(safari.split('"71501":[0.8,0.965]').length - 1, 1);
  assert.equal(safari.split('build: "fcec65bbe0"').length - 1, 2);
  assert.equal(safari.split("v0.6.353 (build fcec65bbe0)").length - 1, 2);
  assert.ok(!safari.includes('build: "3a36937a76"'));
});

test("Chrome extension files match the Safari userscript for the new table", () => {
  assert.equal(raidSrc.split('"71501":[0.8,0.965]').length - 1, 1);
  assert.match(raidSrc, /const shinyEliteKnobs = \{[^}]*"77191":\[0\.8,0\.96\]\};/);
});
