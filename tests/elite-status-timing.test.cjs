// Live-game status timing for the elite battle engine (PokéCatch client v0.6.331, build 3590dc75ba).
//  - Bn(): a skipped turn (full paralysis, sleep/freeze, confusion self-hit) ends before Mo(),
//    so dot damage and the paralysis expiry check do not run on that turn.
//  - Mo(): paralysis ends when the turn counter `bit` (incremented in Bn on every turn, skipped
//    or not) reaches the cap `stCap ?? 3`, checked only on a turn the fighter could act.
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

test("live game: burn dot tick is skipped on a confused self-hit turn", () => {
  // Seeded trial 1: the ally is burned on round 1, acts on round 2, then a confusion self-hit
  // makes it skip round 3. Live game skips Mo() on that turn, so the burn ticks 7 times before
  // the 100 HP ally dies (8 maxHp reads). v0.4.86 ticked on the skipped turn too (9 reads).
  const {result, reads} = burnConfusionBattle(100);
  assert.equal(reads, 8);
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

test("live game: paralysis counts every turn and ends only on a turn the fighter could act", () => {
  // The ally is paralyzed on round 1 and rolls full paralysis on turns 2–5 (bit 1–4). Live game
  // keeps the status through turn 5 and clears it after the acting 6th turn (bit 5 ≥ cap 3):
  // hits land on rounds 1, 6, 7, 8 → the 8 HP boss falls on the 15th action.
  // v0.4.86 decremented a duration on skipped turns, cleared after turn 4 and won in 13 actions.
  const result = paralysisBattle(PARALYSIS_ROLLS);
  assert.equal(result.wins, 1);
  assert.equal(result.clearActions, 15);
});

test("Xerneas 716 shiny V screenshot team: win rate matches the live-game model", () => {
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
  const rate = wins / trials;
  // Live-game rule model (game_sim.js port of app-b8edcb9121.js, 16,000 seeded trials): 72.3%.
  // v0.4.86 (tick on skip turns, duration-counted paralysis): 80.9% → +8.6pp optimistic.
  assert.ok(Math.abs(rate - .723) < .035, `win rate ${(rate * 100).toFixed(1)}% is outside 3.5pp of 72.3%`);
});

test("Safari userscript embeds the same elite battle engine as the extension", () => {
  const safari = fs.readFileSync(path.join(root, "downloads/pokecatch-guide-safari.user.js"), "utf8");
  const source = extension("elite-battle.js").replace(/^"use strict";\n\n/, "").trim();
  assert.ok(safari.includes(source));
});
