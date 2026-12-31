// 포케캐치 v0.6.40 (2026-12-31) 배틀타워 201층+ 색이 다른 보스 (issue #123).
// CONFIG.TOWER.SHINY = {FLOORS:[201,211,221], STAT:15}: from 201/211/221 the first 1/2/3 team
// slots are shiny with a +15% stat bonus (team tuple 4th value sb). app.js E() builds
// `team: Ha.map((rn,Pn) => Pn < qn ? [rn.id, Es, cn[Pn], SHINY.STAT] : ...)`, qn =
// SHINY.FLOORS.filter(f => floor >= f).length, and the battle turns the 4th value into
// `shiny:true, sb:Jo` → (1 + sb/100) in the stat multiplier (ge()/Fs()).
const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const root = path.join(__dirname, "..");
const read = rel => fs.readFileSync(path.join(root, rel), "utf8");
const json = value => JSON.parse(value);

const simWorker = read("extension/simulation-worker.js");
const simPopup = read("extension/simulation-popup.js");
const safari = read("downloads/pokecatch-guide-safari.user.js");
const towerDataSrc = read("extension/tower-data.js");
const towerSimSrc = read("extension/tower-simulation.js");
const workerImports = [...simWorker.match(/importScripts\(([^)]+)\)/)[1].matchAll(/"([^"]+)"/g)].map(match => match[1]);

function workerHarness() {
  const ctx = vm.createContext({
    console: {...console, error() {}, warn() {}}, JSON, Math, Date, Intl, Number, String, Array, Object, Set, Map,
    RegExp, Error, Boolean, structuredClone, performance: {now: () => Date.now()},
    self: {postMessage() {}, posted: []}, importScripts() {},
  });
  for (const file of workerImports) vm.runInContext(read("extension/" + file), ctx, {filename: file});
  vm.runInContext(simWorker, ctx, {filename: "simulation-worker.js"});
  return {
    ctx, dex: JSON.parse(vm.runInContext("JSON.stringify(gameData.dex)", ctx)),
    run: code => vm.runInContext(code, ctx),
  };
}

const w = workerHarness();
const week = "2026-W52";

test("v0.6.40 TOWER.SHINY 상수와 200/201/210/211/220/221층 편성", () => {
  assert.deepEqual(json(w.run("JSON.stringify(towerData.rules.SHINY)")), {FLOORS: [201, 211, 221], STAT: 15});
  const team = floor => json(w.run(`JSON.stringify(towerFloor(${floor}, "${week}").team)`));
  const shinySlots = floor => team(floor).map(([id, level, rank, sb]) => sb ?? 0);
  // Before 201 every slot stays a plain [id, level, rank] tuple.
  for (const floor of [1, 199, 200]) {
    assert.deepEqual(team(floor).map(entry => entry.length), [3, 3, 3]);
    assert.deepEqual(shinySlots(floor), [0, 0, 0]);
  }
  // 201~210: first slot; 211~220: first two; 221+: all three — 4th value = SHINY.STAT.
  for (const floor of [201, 205, 210]) {
    assert.deepEqual(shinySlots(floor), [15, 0, 0]);
    assert.equal(team(floor)[0].length, 4);
    assert.equal(team(floor)[1].length, 3);
  }
  for (const floor of [211, 220]) assert.deepEqual(shinySlots(floor), [15, 15, 0]);
  for (const floor of [221, 250, 500]) {
    assert.deepEqual(shinySlots(floor), [15, 15, 15]);
    assert.ok(team(floor).every(entry => entry.length === 4));
  }
  // Only the 4th value is added; the [id, level, rank] part stays as the plain tuple.
  const floor201 = team(201);
  assert.deepEqual(floor201.map(entry => entry.slice(0, 3).length), [3, 3, 3]);
  assert.ok(floor201.every(entry => [entry[0], entry[1], entry[2]].every(Number.isFinite)));
});

test("색이 다른 타워 상대는 능력치 +15% (실게임 sb/100 보정식)", () => {
  const result = json(w.run(`(() => {
    const definition = towerFloor(201, "${week}");
    const [id, level, rank, sb] = definition.team[0];
    const plain = fighter({id, level, rank, profile: gameData.dex[id], statMult: definition.statMult});
    const shiny = fighter({id, level, rank, profile: gameData.dex[id], statMult: definition.statMult,
      shiny: true, shinyBonus: sb / 100});
    const [plainId, plainLevel, plainRank] = definition.team[1];
    const other = fighter({id: plainId, level: plainLevel, rank: plainRank, profile: gameData.dex[plainId],
      statMult: definition.statMult});
    return JSON.stringify({id, level, rank, sb, statMult: definition.statMult,
      plain: plain.stats, shiny: shiny.stats, other: other.stats, otherStats: gameData.dex[plainId].stats});
  })()`));
  assert.equal(result.sb, 15);
  const base = w.dex[result.id].stats;
  const boost = 1.15 * result.statMult * 1.15 ** result.rank;
  const scaled = key => Math.floor(2 * base[key] * result.level / 100);
  for (const key of ["hp", "atk", "def", "spa", "spd", "spe"]) {
    const expected = Math.floor((scaled(key) + (key === "hp" ? result.level + 10 : 5)) * boost);
    assert.equal(result.shiny[key], expected, key);
    assert.ok(result.shiny[key] > result.plain[key], key + " should rise with the shiny bonus");
  }
  // Non-shiny slots of the same floor keep the floor statMult only (no hidden shiny bonus).
  const otherBase = result.otherStats;
  const otherBoost = result.statMult * 1.15 ** result.rank;
  assert.equal(result.other.atk, Math.floor((Math.floor(2 * otherBase.atk * result.level / 100) + 5) * otherBoost));
});

test("201층+ 색이 다른 보스가 시뮬레이션 승패를 바꾼다", () => {
  const roster = [149, 248, 373, 445, 376, 635].map((id, i) => ({
    id, profile: w.dex[id], rosterIndex: i, level: 100, rank: 18,
    shiny: false, statMult: 1, taste: null, bannedMoves: [],
  }));
  w.run(`towerData.rules.SHINY.FLOORS = [201, 211, 221]`);
  const on = json(w.run(`JSON.stringify(towerBenchmarks(${JSON.stringify(roster)}, {week: "${week}", autoSwitch: true}, 1, () => {}))`));
  assert.ok(on.next.floor > 221, "test roster must pass floor 221");
  assert.deepEqual(on.next.team.map(([id, level, rank, sb]) => sb ?? 0), [15, 15, 15]);
  try {
    w.run(`towerData.rules.SHINY.FLOORS = []`);
    const off = json(w.run(`JSON.stringify(towerBenchmarks(${JSON.stringify(roster)}, {week: "${week}", autoSwitch: true}, 1, () => {}))`));
    assert.ok(off.next.team.every(entry => entry.length === 3), "rule off leaves plain 3-tuples");
    assert.notEqual(off.median, on.median, "the +15% shiny opponents must affect the battle result");
  } finally {
    w.run(`towerData.rules.SHINY.FLOORS = [201, 211, 221]`);
  }
});

test("타워 결과의 다음 층 상대에 색이 다른 보스 표시가 나온다", () => {
  for (const source of [simPopup, safari]) {
    assert.ok(source.includes("for (const [id, level, rank, shinyStat] of next.team) {"));
    assert.ok(source.includes("` · ✦ 색이 다른 보스 +${shinyStat}%`"));
    assert.ok(source.includes("Boolean(shinyStat)"));
    assert.ok(source.includes("201층부터는 편성 앞쪽 1마리가 색이 다른 개체(능력치 +15%)로 나오고, 211층부터 2마리·221층부터 3마리가 색이 달라요."));
  }
  // Safari user script keeps byte-identical copies of the tower modules.
  assert.ok(safari.includes(towerDataSrc));
  assert.ok(safari.includes(towerSimSrc));
});
