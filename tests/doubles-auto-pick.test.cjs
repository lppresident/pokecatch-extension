// Live-game auto-switch (PokéCatch client v0.6.33/v0.6.34, app.dcec7d513c.js):
//   xt(c,k): actions = turns to KO = damage > 0 ? max(1, hp / (damage * accuracy * .925)) : 1000
//            out = actions(enemy.hp, outgoing), in = actions(ally.hp, incoming),
//            v = log2(in / out); weak = opponent best move's type multiplier vs the ally.
//   Sa(c,k) = xt(c,k).v
//   ya(c,k): k.length < 2 || battle.horde -> average of Sa over k
//            otherwise log2(max(1 / out) / sum(1 / in)) - (weak >= 4 ? 1.5 : weak >= 2 ? .5 : 0)
//   ns(c,k,active): sort by ya + (active includes ? .1 : 0)
// Before v0.6.33 the pick was the plain average of Sa, which ignored a 4x weakness to one
// of two opponents. The extension mirrors ya() in simulation-worker.js (switchPair,
// switchScoreAll) and the farm, tower and candy-factory simulators use it.
const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const root = path.join(__dirname, "..");
const extension = name => fs.readFileSync(path.join(root, "extension", name), "utf8");
const near = (a, b) => Math.abs(a - b) < 1e-12;

function worker() {
  const context = vm.createContext({console, structuredClone, setTimeout, clearTimeout, self: {postMessage() {}}});
  context.importScripts = (...files) => {
    for (const name of files) vm.runInContext(extension(name), context, {filename: name});
  };
  vm.runInContext(extension("simulation-worker.js"), context, {filename: "simulation-worker.js"});
  return context;
}
const context = worker();
const api = vm.runInContext("({switchPair, switchScore, switchScoreAll, rankSwitchCandidates})", context);

const pair = (out, turns, weak) => ({score: Math.log2(turns / out), out, in: turns, weak});
const oldAverage = pairs => pairs.reduce((sum, p) => sum + p.score, 0) / pairs.length;

test("switchPair matches app.js v0.6.34 xt() turn race and opponent weakness", () => {
  const ally = {hp: 300}, enemy = {hp: 200};
  const outgoing = {damage: 50, accuracy: 1, eff: 2};
  const incoming = {damage: 30, accuracy: .9, eff: 4};
  const out = 200 / (50 * 1 * .925), turns = 300 / (30 * .9 * .925);
  const result = api.switchPair(ally, enemy, outgoing, incoming);
  assert.ok(near(result.out, out));
  assert.ok(near(result.in, turns));
  assert.ok(near(result.score, Math.log2(turns / out)));
  assert.equal(result.weak, 4);
  // Sa() keeps the single-pair log2 race.
  assert.equal(api.switchScore(ally, enemy, outgoing, incoming), result.score);
  // A hit that deals no damage returns the 1000-turn cap and no weakness.
  const none = api.switchPair(ally, enemy, {damage: 0, accuracy: 1}, {damage: 0, accuracy: 1});
  assert.equal(none.out, 1000);
  assert.equal(none.in, 1000);
  assert.equal(none.score, 0);
  assert.equal(none.weak, 0);
  // Immunity (eff 0) never counts as a weakness.
  assert.equal(api.switchPair(ally, enemy, outgoing, {damage: 0, accuracy: 1, eff: 0}).weak, 0);
  // A 1-turn KO is floored at one action; accuracy stretches the race.
  const oneShot = api.switchPair(ally, enemy, {damage: 10000, accuracy: 1, eff: 1}, {damage: 30, accuracy: 1, eff: 2});
  assert.equal(oneShot.out, 1);
  const halved = api.switchPair(ally, enemy, outgoing, {damage: 30, accuracy: .45, eff: 4});
  assert.ok(near(halved.in, turns * 2));
});

test("switchScoreAll matches app.js v0.6.34 ya() for doubles, triples and hordes", () => {
  const ally = {hp: 100}, foe1 = {hp: 100}, foe2 = {hp: 100}, foe3 = {hp: 100};
  const p1 = api.switchPair(ally, foe1, {damage: 50, accuracy: 1, eff: 1}, {damage: 25, accuracy: 1, eff: 1});
  const p2 = api.switchPair(ally, foe2, {damage: 100, accuracy: 1, eff: 1}, {damage: 20, accuracy: 1, eff: 4});
  const p3 = api.switchPair(ally, foe3, {damage: 20, accuracy: 1, eff: 1}, {damage: 10, accuracy: 1, eff: 2});
  // Single opponent: Sa() exactly.
  assert.equal(api.switchScoreAll([p1]), p1.score);
  // Horde keeps the old average of Sa().
  assert.equal(api.switchScoreAll([p1, p2], true), oldAverage([p1, p2]));
  // Double battle: best outgoing rate against the summed incoming rates, minus the 4x penalty.
  const doubles = Math.log2(Math.max(1 / p1.out, 1 / p2.out) / (1 / p1.in + 1 / p2.in)) - 1.5;
  assert.ok(near(api.switchScoreAll([p1, p2]), doubles));
  assert.ok(Math.abs(api.switchScoreAll([p1, p2]) - oldAverage([p1, p2])) > .1);
  // Triple battle uses the same formula across all three opponents.
  const triples = Math.log2(Math.max(1 / p1.out, 1 / p2.out, 1 / p3.out) /
    (1 / p1.in + 1 / p2.in + 1 / p3.in)) - 1.5;
  assert.ok(near(api.switchScoreAll([p1, p2, p3]), triples));
  // Weakness penalty is 1.5 for 4x, .5 for 2x and 0 otherwise.
  const base = pair(2, 4, 1);
  const noPenalty = api.switchScoreAll([p1, base]);
  assert.ok(near(noPenalty, Math.log2(Math.max(1 / p1.out, .5) / (1 / p1.in + .25))));
  assert.ok(near(noPenalty - api.switchScoreAll([p1, pair(2, 4, 2)]), .5));
  assert.ok(near(noPenalty - api.switchScoreAll([p1, pair(2, 4, 4)]), 1.5));
});

test("double battles avoid a Pokémon that is 4x weak to one opponent", () => {
  // A one-shots the first opponent's race but is 4x weak to the second; B is steady.
  // Build realizable KO races using the same >= 1 action floor as switchPair.
  const unit = {hp: 100};
  const hit = (actions, eff) => ({damage: 100 / (actions * .925), accuracy: 1, eff});
  const race = (out, incoming, weak) => api.switchPair(unit, unit, hit(out, 1), hit(incoming, weak));
  const glassCannon = [race(1, 2, 1), race(1, 1, 4)];
  const steady = [race(4, 4, 1), race(4, 4, 1)];
  // Before v0.6.33 the plain average picked the 4x-weak Pokémon first (.5 > 0).
  assert.ok(oldAverage(glassCannon) > oldAverage(steady));
  // v0.6.34 ya() penalises the weakness and counts both incoming races: steady wins.
  assert.ok(api.switchScoreAll(glassCannon) < api.switchScoreAll(steady));
  const ranked = ["glass", "steady"].map((name, i) => ({name, i, s: api.switchScoreAll(i ? steady : glassCannon)}))
    .sort((a, b) => b.s - a.s || a.i - b.i).map(({name}) => name);
  assert.deepEqual(ranked, ["steady", "glass"]);
  // A 2x weakness also loses to the steady pair.
  assert.ok(api.switchScoreAll([race(1, 2, 1), race(1, 1, 2)]) < api.switchScoreAll(steady));
});

test("auto-switch adds .1 only to currently deployed allies and keeps stable ties", () => {
  const candidates = [0, 1, 2, 3];
  const scores = [1, .95, 1, .8];
  const calls = [0, 0, 0, 0];
  const rank = active => Array.from(api.rankSwitchCandidates(candidates, i => {
    calls[i]++;
    return scores[i];
  }, active));
  assert.deepEqual(rank([]), [0, 2, 1, 3]);
  // A weaker ally stays on the field when the difference is less than .1.
  assert.deepEqual(rank([1]), [1, 0, 2, 3]);
  // The bonus cannot outweigh a larger advantage, even in a double battle.
  assert.deepEqual(rank([1, 3]), [1, 0, 2, 3]);
  assert.deepEqual(calls, [3, 3, 3, 3]);
  assert.deepEqual(candidates, [0, 1, 2, 3]);
});

test("farm, tower and candy simulators rank auto-switch with switchScoreAll", () => {
  const farm = extension("farm-simulation.js"), tower = extension("tower-simulation.js");
  const candy = extension("daily-event-simulation.js");
  assert.ok(farm.includes("switchScoreAll(enemy.map((id) => matchupFor(foes[id], i).switchPair))"));
  assert.ok(tower.includes("switchScoreAll(foes.map(foe => pair(foe, i).switchPair))"));
  assert.ok(candy.includes("switchScoreAll(enemy.map((index) => {"));
  assert.ok(tower.includes("rankSwitchCandidates(allies, score, active)"));
  assert.ok(candy.includes("rankSwitchCandidates(members, match, active)"));
  assert.ok(candy.includes("active = members;"));
  assert.ok(!farm.includes("sum + matchupFor(foes[id], i).switchScore, 0) /"));
  assert.ok(!tower.includes("foes.reduce((total, foe) => total + pair(foe, i).score, 0)"));
  assert.ok(!candy.includes("- .45 * strikes(foe, own[i]).damage / own[i].hp"));
  // Tower form choice (Os) still averages the single-pair Sa() score.
  assert.ok(tower.includes("(form, foe) => pair(foe, i, form).score"));
  // Safari userscript embeds the helper and all three call sites.
  const safari = fs.readFileSync(path.join(root, "downloads/pokecatch-guide-safari.user.js"), "utf8");
  assert.equal(safari.split("switchScoreAll").length - 1, 4);
  assert.equal(safari.split("rankSwitchCandidates").length - 1, 3);
  assert.ok(safari.includes("const doubleSwitchWeakPenalty = {4: 1.5, 2: .5};"));
});
