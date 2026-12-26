// Live-game legendary mega raid weatherDamage (PokéCatch client v0.6.331, build 3590dc75ba).
// The legendary mega raid nodes in the live CONFIG carry their own weatherDamage map, which is
// used instead of eliteRulesData.weather[arena.weather]:
//   73801 mega Latias        {ice:.75, bug:.75}
//   73811 mega Latios        {ice:.75, bug:.75}
//   73821 primordial Kyogre  {water:1.1, fire:.9, grass:.75}
//   73831 primal Groudon     {fire:1.1, water:.5}
//   73841 mega Rayquaza      {flying:1.1, ice:.5, rock:.75}
//   71501 mega Mewtwo X      {psychic:1.1, flying:.75, fairy:.75}
//   71502 mega Mewtwo Y      {psychic:1.1, bug:.75, ghost:.75}
//   77191 mega Diancie       {steel:.5}
const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const root = path.join(__dirname, "..");
const extension = name => fs.readFileSync(path.join(root, "extension", name), "utf8");

const LIVE_WEATHER_DAMAGE = {
  71501: {psychic: 1.1, flying: .75, fairy: .75},
  71502: {psychic: 1.1, bug: .75, ghost: .75},
  73801: {ice: .75, bug: .75},
  73811: {ice: .75, bug: .75},
  73821: {water: 1.1, fire: .9, grass: .75},
  73831: {fire: 1.1, water: .5},
  73841: {flying: 1.1, ice: .5, rock: .75},
  77191: {steel: .5},
};

// Real Chrome worker environment (extension/simulation-worker.js) in a vm context.
function worker() {
  const context = vm.createContext({console, structuredClone, setTimeout, clearTimeout, self: {postMessage() {}}});
  context.importScripts = (...files) => {
    for (const name of files) vm.runInContext(extension(name), context, {filename: name});
  };
  vm.runInContext(extension("simulation-worker.js"), context, {filename: "simulation-worker.js"});
  return context;
}
const context = worker();
const api = vm.runInContext("({makeEliteThreat, makeEliteBattle, raidBenchmarksTask})", context);

// Run the real worker raid path for a legendary mega screen with an empty candidate pool
// (the search returns before any battle) and capture the battleOptions handed to makeEliteBattle.
function capturedOptions(id, kind = "elite") {
  const captured = [];
  const original = context.makeEliteBattle;
  context.makeEliteBattle = (...args) => { captured.push(args[4]); return original(...args); };
  try {
    const screen = {mode: kind, encounter: "zone", legendaryMega: true, target: id, zone: id, level: 100, size: 6,
      tier: kind === "capture" ? 1 : 5, chroma: kind === "capture" ? 2 : null};
    const threat = api.makeEliteThreat(screen);
    const task = api.raidBenchmarksTask(kind, [], threat, screen, false, undefined, false);
    let step = task.next();
    while (!step.done) step = task.next();
    assert.equal(captured.length, 1, `expected one battle for ${id}`);
    return captured[0];
  } finally {
    context.makeEliteBattle = original;
  }
}
const plain = value => JSON.parse(JSON.stringify(value));

const unit = o => ({stats: o.stats, maxHp: o.maxHp, level: 100, types: o.types ?? ["normal"], aura: 1,
  attacks: o.attacks ?? [], supports: o.supports ?? []});

// Fraction of boss HP removed in one seeded trial by a single attacker using one move type.
// Same seed for every call, so only the weather factor changes between neutral and modified runs.
function damageFraction(id, type, weather) {
  const boss = unit({stats: {hp: 1e9, atk: 1, def: 1, spa: 1, spd: 1, spe: 1}, maxHp: 1e9, types: ["dragon"]});
  const ally = unit({stats: {hp: 1e6, atk: 2000, def: 100000, spa: 2000, spd: 100000, spe: 100}, maxHp: 1e6,
    types: ["normal"], attacks: [{type, stat: "spa", power: 100, accuracy: 1}]});
  const battle = api.makeEliteBattle(boss, id, 5, false, {power: 1, weather});
  return battle([ally], 1).damage;
}
function weatherRatio(id, type, weather) {
  return damageFraction(id, type, weather) / damageFraction(id, type, {});
}

test("live game: legendary mega raid weatherDamage matches the raid node for all 8 bosses", () => {
  for (const [id, expected] of Object.entries(LIVE_WEATHER_DAMAGE)) {
    for (const kind of ["elite", "capture"]) {
      const weather = capturedOptions(Number(id), kind).weather;
      assert.deepEqual(plain(weather), expected, `${id} ${kind} weatherDamage`);
    }
  }
});

test("live game: legendary mega weatherDamage multipliers are applied to the damage calculation", () => {
  for (const [id, expected] of Object.entries(LIVE_WEATHER_DAMAGE)) {
    const weather = capturedOptions(Number(id)).weather;
    for (const [type, multiplier] of Object.entries(expected)) {
      const ratio = weatherRatio(Number(id), type, weather);
      assert.ok(Math.abs(ratio - multiplier) < .001,
        `${id} ${type} damage ratio ${ratio.toFixed(4)} != ${multiplier}`);
    }
    // No other type may be modified (the old storm table also boosted electric to 1.1).
    const untouched = weatherRatio(Number(id), "electric", weather);
    assert.ok(Math.abs(untouched - 1) < .001, `${id} electric damage ratio ${untouched.toFixed(4)} != 1`);
  }
});

test("live game: corrected legendary mega multipliers replace the old arena weather values", () => {
  const ratio = (id, type) => weatherRatio(id, type, capturedOptions(id).weather);
  // 73831 primal Groudon: water 0.5 (old sun table: 0.9).
  assert.ok(Math.abs(ratio(73831, "water") - .5) < .001);
  assert.ok(Math.abs(ratio(73831, "fire") - 1.1) < .001);
  // 73841 mega Rayquaza: ice 0.5, rock 0.75 (old: only flying 1.1).
  assert.ok(Math.abs(ratio(73841, "ice") - .5) < .001);
  assert.ok(Math.abs(ratio(73841, "rock") - .75) < .001);
  assert.ok(Math.abs(ratio(73841, "flying") - 1.1) < .001);
  // 77191 mega Diancie: steel 0.5 (old: neutral).
  assert.ok(Math.abs(ratio(77191, "steel") - .5) < .001);
  // 73821 primordial Kyogre: grass 0.75 (old storm table: neutral, with electric 1.1).
  assert.ok(Math.abs(ratio(73821, "grass") - .75) < .001);
  assert.ok(Math.abs(ratio(73821, "water") - 1.1) < .001);
  assert.ok(Math.abs(ratio(73821, "fire") - .9) < .001);
  // 71501/71502 mega Mewtwo X/Y keep the v0.6.33 psyche weatherDamage.
  assert.ok(Math.abs(ratio(71501, "psychic") - 1.1) < .001);
  assert.ok(Math.abs(ratio(71501, "flying") - .75) < .001);
  assert.ok(Math.abs(ratio(71501, "fairy") - .75) < .001);
  assert.ok(Math.abs(ratio(71502, "psychic") - 1.1) < .001);
  assert.ok(Math.abs(ratio(71502, "bug") - .75) < .001);
  assert.ok(Math.abs(ratio(71502, "ghost") - .75) < .001);
  // 73801/73811 mega Latias/Latios: ice 0.75, bug 0.75 (old: neutral).
  for (const id of [73801, 73811]) {
    assert.ok(Math.abs(ratio(id, "ice") - .75) < .001, `${id} ice`);
    assert.ok(Math.abs(ratio(id, "bug") - .75) < .001, `${id} bug`);
  }
});

test("Safari userscript embeds the same simulation worker engine as the extension", () => {
  const safari = fs.readFileSync(path.join(root, "downloads/pokecatch-guide-safari.user.js"), "utf8");
  const source = extension("simulation-worker.js").replace(/^"use strict";\n\n/, "").trim();
  const embedded = source.slice(source.indexOf("let trials ="));
  assert.ok(embedded.length > 1000);
  assert.ok(safari.includes(embedded), "Safari userscript simulation worker differs from extension/simulation-worker.js");
});
