// Live-game status timing for the elite battle engine (PokéCatch client v0.6.331, build 3590dc75ba).
//  - Bn() gates the attack, not Mo(): the comma-expression runs Mo() on every turn
//    while the actor is alive and the battle is ongoing (bundle L1, offset 1257999).
//  - Mo() clears paralysis at bit >= stCap ?? 3 even after a full-paralysis skip.
const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const root = path.join(__dirname, "..");
const extension = name => fs.readFileSync(path.join(root, "extension", name), "utf8");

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
const engine = vm.runInContext("({makeEliteBattle, eliteCombatant, fighter, gameData, dice})", context);
const unit = o => ({stats: o.stats, maxHp: o.maxHp, level: 100, types: o.types ?? ["normal"], aura: 1,
  attacks: o.attacks ?? [], supports: o.supports ?? []});
const battleOptions = {power: 1, aura: null, counter: "dazzling-gleam", burst: "moonblast"};

// Burn + confusion on the ally. tick() reads fighter.unit.maxHp only when it applies burn/poison
// dot, and newFighter() reads it once per trial, so getter reads = dot ticks + 1.
function burnConfusionBattle(allyMaxHp) {
  const boss = unit({
    stats: {hp: 1000, atk: 10, def: 100000, spa: 10, spd: 100000, spe: 1}, maxHp: 1000, attacks: [],
    supports: [
      {type: "fire", stat: "spa", power: 0, accuracy: 1, status: "burn", chance: 1},
      {type: "psychic", stat: "spa", power: 0, accuracy: 1, status: "confusion", chance: 1},
    ],
  });
  const ally = unit({
    stats: {hp: allyMaxHp, atk: 10, def: 100000, spa: 10, spd: 100000, spe: 100},
    maxHp: allyMaxHp, attacks: [{type: "normal", stat: "atk", power: 1, accuracy: 1}],
  });
  let maxHp = allyMaxHp, count = 0;
  Object.defineProperty(ally, "maxHp", {get() { count++; return maxHp; }});
  const battle = engine.makeEliteBattle(boss, 716, 5, false, battleOptions);
  const result = battle([ally], 1);
  return {result, reads: count};
}

test("live game: burn dot ticks even on a confused self-hit turn", () => {
  // Seeded trial 1: the ally is burned on round 1, acts on round 2, then a confusion self-hit
  // makes it skip round 3. Mo() still runs, resulting in 9 maxHp reads.
  const {result, reads} = burnConfusionBattle(100);
  assert.equal(reads, 9);
  assert.equal(result.wins, 0);
});

// Scripted random() calls (index: value) for the paralysis scenario below.
//   10       first boss-turn support roll, 0.1 < supportChance 0.3 → the ally is paralyzed.
//   15/22/29/36 the ally's paralysis rolls on its 2nd–5th turns, 0.1 < 0.25 → full paralysis.
// Every other roll is 0.5 (attack accuracy 1 hits, no crit, spread .925 → 2 damage per hit).
const PARALYSIS_ROLLS = {10: 0.1, 15: 0.1, 22: 0.1, 29: 0.1, 36: 0.1};

function paralysisBattle(script) {
  const boss = unit({
    stats: {hp: 8, atk: 1, def: 100000, spa: 1, spd: 100000, spe: 1}, maxHp: 8,
    attacks: [{type: "normal", stat: "atk", power: 50, accuracy: 1}],
    supports: [{type: "electric", stat: "spa", power: 0, accuracy: 1, status: "paralysis", chance: 1}],
  });
  const ally = unit({
    stats: {hp: 5000, atk: 100, def: 100000, spa: 10, spd: 100000, spe: 100},
    maxHp: 5000, attacks: [{type: "normal", stat: "atk", power: 60, accuracy: 1}],
  });
  const original = context.dice;
  context.dice = () => { let index = 0; return () => {
    const value = index in script ? script[index] : 0.5;
    index++;
    return value;
  }; };
  try {
    return engine.makeEliteBattle(boss, 716, 5, false, battleOptions)([ally], 1);
  } finally {
    context.dice = original;
  }
}

test("live game: paralysis expires at cap even on a fully paralyzed turn", () => {
  // The ally is paralyzed on round 1. Mo() clears it on the third skipped turn (round 4).
  // The boss falls on the 13th action rather than the v0.4.87 result of 15.
  const result = paralysisBattle(PARALYSIS_ROLLS);
  assert.equal(result.wins, 1);
  assert.equal(result.clearActions, 13);
});

test("Xerneas 716 shiny V screenshot team: repeatable fixed-seed engine result", () => {
  const {fighter, eliteCombatant, makeEliteBattle, gameData} = engine;
  const raidLevelHp = level => Math.min(2.5, 1 + 1.5 * level / 100);
  const tier = 5, level = 100, target = gameData.dex[716];
  const boss = fighter({id: 716, profile: {...target}, level, rank: tier, shiny: true, shinyBonus: .1}, false, tier);
  boss.hp = Math.floor(boss.stats.hp * raidLevelHp(level) * 4.5 * 6); // 54,000 HP as in the screenshot
  const spec = [{id: 70031, main: "spa", sb: .14}, {id: 3, main: "spa", sb: .14}, {id: 675, main: "atk", sb: .12},
    {id: 437, main: "spa", sb: .18}, {id: 486, main: "atk", sb: .18}, {id: 45, main: "spa", sb: .10}];
  const units = spec.map(s => {
    const mon = {id: s.id, profile: gameData.dex[s.id], level: 100, rank: 5, shiny: true, shinyBonus: s.sb,
      taste: {h: s.main === "spa" ? "atk" : "spa", up: {[s.main]: 25, spd: 25}}};
    const u = fighter(mon, false, tier);
    return eliteCombatant(mon, u.stats, u.hp, u.moves);
  });
  const battle = makeEliteBattle(eliteCombatant({id: 716, profile: {...target}, level}, boss.stats, boss.hp, boss.moves),
    716, tier, false, {power: .97});
  const trials = 4000;
  const {wins, bossHp} = battle(units, trials);
  assert.equal(bossHp, 54000);
  // The previous 72.3% external model used an incorrect skip-tick assumption; it
  // is not a validated live-game reference. Record the fixed-seed simulation result only.
  // v0.6.354: boss rage now scales with the surviving team count, so the same fixed seed yields 2187 (54.675%).
  // v0.6.40: Xerneas elite burst moonblast -> geomancy (fairy 130 power); the combined v0.6.40 learnsets and conditional powers yield 889.
  assert.equal(wins, 889); // deterministic simulator result, not a live win rate.
});

test("Safari userscript embeds the same elite battle engine as the extension", () => {
  const safari = fs.readFileSync(path.join(root, "downloads/pokecatch-guide-safari.user.js"), "utf8");
  const source = extension("elite-battle.js").replace(/^"use strict";\n\n/, "").trim();
  assert.ok(safari.includes(source));
});

// Capture the actual options passed by the worker rather than testing a disconnected table.
function raidWeatherOptions(kind, id, extra = {}) {
  const original = context.makeEliteBattle;
  const stop = {};
  let captured;
  context.makeEliteBattle = (...args) => { captured = args[4]; throw stop; };
  try {
    const target = engine.gameData.dex[id];
    const threat = {target, foeTypes: target.types, tier: 5, available: []};
    const task = context.raidBenchmarksTask(kind, [], threat,
      {target: id, zone: id, level: 100, size: 6, ...extra}, false);
    assert.throws(() => task.next(), error => error === stop);
    return JSON.parse(JSON.stringify(captured));
  } finally {
    context.makeEliteBattle = original;
  }
}

test("v0.6.331 all eight legendary Mega weatherDamage overrides reach the battle engine", () => {
  const expected = {
    71501: {psychic: 1.1, flying: .75, fairy: .75},
    71502: {psychic: 1.1, bug: .75, ghost: .75},
    73801: {ice: .75, bug: .75}, 73811: {ice: .75, bug: .75},
    73821: {water: 1.1, fire: .9, grass: .75},
    73831: {fire: 1.1, water: .5},
    73841: {flying: 1.1, ice: .5, rock: .75},
    77191: {steel: .5},
  };
  for (const [id, weather] of Object.entries(expected)) {
    assert.deepEqual(raidWeatherOptions("elite", Number(id), {legendaryMega: true,
      battleWeather: {water: 99}, battleWeatherKey: "storm"}).weather, weather, id);
  }
});

test("ordinary zone weather respects explicit damage override, clear and ambient key", () => {
  assert.deepEqual(raidWeatherOptions("capture", 382).weather, {water:1.1,electric:1.1,fire:.9});
  assert.deepEqual(raidWeatherOptions("capture", 382, {battleWeatherKey: null}).weather, {});
  assert.deepEqual(raidWeatherOptions("elite", 716, {battleWeatherKey: "psyche"}).weather, {psychic:1.1});
  assert.deepEqual(raidWeatherOptions("elite", 382, {battleWeather: {}, battleWeatherKey: "storm"}).weather, {});
  assert.deepEqual(raidWeatherOptions("capture", 151, {battleWeather: {fire:.5}, battleWeatherKey:"rain"}).weather, {fire:.5});
  assert.deepEqual(raidWeatherOptions("capture", 493, {worldBoss:true, battleWeatherKey:"storm"}).weather, {});
});
