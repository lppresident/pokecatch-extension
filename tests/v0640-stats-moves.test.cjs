const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.join(__dirname, "../extension");

// Game v0.6.40 (build 4e68b45bee, app.89f6c77a6f.js):
//  - 종족값 4종 (184 마릴리 공 90 · 289 게을킹 공 100·특공 60·스피드 60 · 308 요가램 공 100 · 660 파르토 공 95)
//  - 지오컨트롤 (페어리 특수, 전용기 130 · 명중 83.64%) · 히트스탬프 80 · 묵사발 전용기 120 · 716 burst = geomancy
//  - 조건부 위력 11종 (CONFIG.POWER_IF 6 · POWER_HP 5) — 시뮬레이터 attack/bestAttack/지하통로·배틀타워 타격에 반영
const worker = fs.readFileSync(path.join(root, "simulation-worker.js"), "utf8");
const imports = worker.match(/importScripts\(([\s\S]*?)\);/);
const files = [...imports[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]);
const code = files.map((n) => fs.readFileSync(path.join(root, n), "utf8")).join("\n") + "\n" + worker.replace(imports[0], "");
const api = new Function("self", code + `
  return {gameData, simulationData, eliteRulesData, expeditionOptimizerData, attack, bestAttack, damage,
    conditionalPowerScale, conditionalPowerRatio, actualConditionalHit, undergroundCurrentDamage, towerAct, towerFreshStatus};`)({postMessage() {}});

const close = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps * Math.max(1, Math.abs(a), Math.abs(b));
const unit = (types = ["fairy"], stats = {}) => ({level: 100, types, stats: {hp: 100, atk: 100, def: 100, spa: 100, spd: 100, spe: 100, ...stats}});
const attacker = unit(), defender = unit();

test("v0.6.40 종족값 4종이 game-data.js 에 반영됐다", () => {
  const dex = api.gameData.dex;
  assert.equal(dex["184"].stats.atk, 90);
  assert.deepEqual(dex["289"].stats, {hp: 150, atk: 100, def: 100, spa: 60, spd: 65, spe: 60});
  assert.equal(dex["308"].stats.atk, 100);
  assert.equal(dex["660"].stats.atk, 95);
  // 나머지 종족값은 그대로
  assert.equal(dex["184"].stats.hp, 100);
  assert.equal(dex["308"].stats.spa, 60);
  assert.equal(dex["660"].stats.def, 77);
});

test("game-data.js moves 에 지오컨트롤(130/83.64%)·히트스탬프(80/92.73%)가 추가됐다", () => {
  const g = api.gameData.moves["geomancy"];
  assert.deepEqual(g.slice(0, 3), ["fairy", "spa", 130]);
  assert.ok(close(g[3], 100 - 20 * (130 - 40) / 110));
  const h = api.gameData.moves["heat-crash"];
  assert.deepEqual(h.slice(0, 3), ["fire", "atk", 80]);
  assert.ok(close(h[3], 100 - 20 * (80 - 40) / 110));
});

test("시뮬레이터 moves 표: 지오컨트롤·히트스탬프 추가, 묵사발 120·명중 85.45%", () => {
  const sim = api.simulationData.moves;
  assert.deepEqual(sim["geomancy"].slice(0, 3), ["fairy", "spa", 130]);
  assert.ok(close(sim["geomancy"][3], 1 - 20 * (130 - 40) / 110 / 100));
  assert.equal(sim["geomancy"][4], "geomancy");
  assert.deepEqual(sim["heat-crash"].slice(0, 3), ["fire", "atk", 80]);
  assert.ok(close(sim["heat-crash"][3], 1 - 20 * (80 - 40) / 110 / 100));
  assert.deepEqual(sim["crush-grip"].slice(0, 4), ["normal", "atk", 120, sim["crush-grip"][3]]);
  assert.ok(close(sim["crush-grip"][3], 1 - 20 * (120 - 40) / 110 / 100));

  const opt = api.expeditionOptimizerData.moves;
  assert.deepEqual(opt["geomancy"].slice(0, 3), ["fairy", "spa", 130]);
  assert.ok(close(opt["geomancy"][3], 1 - 20 * (130 - 40) / 110 / 100));
  assert.deepEqual(opt["heat-crash"].slice(0, 3), ["fire", "atk", 80]);
  assert.deepEqual(opt["crush-grip"].slice(0, 3), ["normal", "atk", 120]);
  assert.ok(close(opt["crush-grip"][3], 1 - 20 * (120 - 40) / 110 / 100));

  // elite-rules-data: 히트스탬프 80 · 묵사발 120 (지오컨트롤·716 burst 는 P0 엘리트 데이터 PR #128 이 담당)
  const elite = api.eliteRulesData.moves;
  assert.deepEqual(elite["heat-crash"], {type: "fire", stat: "atk", power: 80, accuracy: elite["heat-crash"].accuracy});
  assert.ok(close(elite["heat-crash"].accuracy, 1 - 20 * (80 - 40) / 110 / 100));
  assert.equal(elite["crush-grip"].power, 120);
  assert.ok(close(elite["crush-grip"].accuracy, 1 - 20 * (120 - 40) / 110 / 100));
});

test("POWER_IF 6종: 조건이 맞을 때만 ×2 (객기는 화상 공격력 ×0.75 상쇄 2/0.75)", () => {
  const scale = api.conditionalPowerScale;
  assert.equal(scale("hex", 65, null), 1);
  for (const status of ["burn", "poison", "paralysis", "sleep", "freeze"]) {
    assert.equal(scale("hex", 65, {defender: status}), 2, "hex vs " + status);
  }
  assert.equal(scale("hex", 65, {defender: null}), 1);
  assert.equal(scale("hex", 65, {attacker: "poison"}), 1, "병상첨병은 상대 상태만 본다");
  assert.equal(scale("venoshock", 65, {defender: "poison"}), 2);
  assert.equal(scale("venoshock", 65, {defender: "burn"}), 1);
  // 소금물: 상대 HP 가 절반 이하일 때만 (정확히 절반 포함)
  assert.equal(scale("brine", 65, {defenderHp: 50, defenderMaxHp: 100}), 2);
  assert.equal(scale("brine", 65, {defenderHp: 51, defenderMaxHp: 100}), 1);
  assert.equal(scale("brine", 65, null), 1);
  // 객기: 자신이 화상이면 2/0.75(공격력 ×0.75 와 상쇄해 순 ×2), 독·마비는 ×2, 그대로
  assert.ok(close(scale("facade", 70, {attacker: "burn"}), 2 / 0.75));
  assert.equal(scale("facade", 70, {attacker: "poison"}), 2);
  assert.equal(scale("facade", 70, {attacker: "paralysis"}), 2);
  assert.equal(scale("facade", 70, {attacker: "sleep"}), 1);
  // 잠깨움뺨치기(잠듦)·정신차리기(마비)
  assert.equal(scale("wake-up-slap", 70, {defender: "sleep"}), 2);
  assert.equal(scale("wake-up-slap", 70, {defender: "paralysis"}), 1);
  assert.equal(scale("smelling-salts", 70, {defender: "paralysis"}), 2);
  assert.equal(scale("smelling-salts", 70, {defender: "sleep"}), 1);
  // 조건부 기술이 아닌 기술은 항상 1
  assert.equal(scale("tackle", 40, {defender: "burn", attacker: "burn"}), 1);
});

test("attack(): 조건부 위력이 피해에 반영되고, 객기는 화상이어도 순 ×2 가 된다", () => {
  const hex = ["ghost", "spa", 65, 1, "hex"];
  // 위력 130 짜리 기술과 같은 피해 (+2 고정항이 있어 정확히 2배는 아니다)
  const hex130 = ["ghost", "spa", 130, 1, "hex"];
  assert.ok(close(api.attack(attacker, defender, hex, {attacker: null, defender: "poison"}).damage,
    api.attack(attacker, defender, hex130).damage));
  const base = api.attack(attacker, defender, hex);
  assert.ok(close(api.attack(attacker, defender, hex, {attacker: null, defender: "none"}).damage, base.damage));

  // 객기: 화상(공격력 ×0.75) + 2/0.75 → 위력 140 짜리 기술과 같은 피해
  const facade = ["normal", "atk", 70, 1, "facade"];
  const burned = api.attack(attacker, defender, facade, {attacker: "burn", defender: null});
  const plain140 = api.attack(attacker, defender, ["normal", "atk", 140, 1, "facade"]);
  assert.ok(close(burned.damage, plain140.damage));
  // 독·마비는 공격력에 페널티가 없어 위력 140 짜리 기술과 같은 피해
  for (const status of ["poison", "paralysis"]) {
    const boosted = api.attack(attacker, defender, facade, {attacker: status, defender: null});
    const plain = api.attack(attacker, defender, ["normal", "atk", 140, 1, "facade"]);
    assert.ok(close(boosted.damage, plain.damage), "facade " + status);
  }
});

test("POWER_HP 5종: 분화·해수스파우팅(자신 HP)·묵사발(상대 HP)·바둥바둥·기사회생(구간표)", () => {
  const scale = api.conditionalPowerScale;
  // 분화·해수스파우팅 = max(1, 150 × 자신 HP 비율)
  assert.equal(scale("eruption", 150, {attackerHp: 50, attackerMaxHp: 100}), 0.5);
  assert.equal(scale("eruption", 150, {attackerHp: 1, attackerMaxHp: 1000}), 1 / 150);
  assert.equal(scale("water-spout", 150, {attackerHp: 150, attackerMaxHp: 150}), 1);
  // 묵사발 = max(1, 120 × 상대 HP 비율)
  assert.equal(scale("crush-grip", 120, {defenderHp: 30, defenderMaxHp: 120}), 0.25);
  assert.equal(scale("crush-grip", 120, {defenderHp: 1, defenderMaxHp: 120}), 1 / 120);
  assert.equal(scale("crush-grip", 120, {defenderHp: 120, defenderMaxHp: 120}), 1);
  // 바둥바둥·기사회생: e = floor(48 × 비율), 표 [[1,200],[4,150],[9,100],[16,80],[32,40],[48,20]] ÷ 40
  const table = [[0, 200], [1, 200], [4, 150], [9, 100], [16, 80], [32, 40], [48, 20]];
  for (const [e, power] of table) {
    assert.equal(scale("flail", 40, {attackerHp: e, attackerMaxHp: 48}), power / 40, "flail e=" + e);
    assert.equal(scale("reversal", 40, {attackerHp: e, attackerMaxHp: 48}), power / 40, "reversal e=" + e);
  }
  // HP 정보가 없으면 가득 찬 HP 로 본다: 분화 1 · 바둥바둥 20/40
  assert.equal(scale("eruption", 150, null), 1);
  assert.equal(scale("flail", 40, null), 0.5);
  // attack() 피해에도 반영: 상대 HP 절반일 때 묵사발 = 위력 60
  const crush = ["normal", "atk", 120, 1, "crush-grip"];
  const half = api.attack(attacker, defender, crush, {defenderHp: 50, defenderMaxHp: 100});
  const plain60 = api.attack(attacker, defender, ["normal", "atk", 60, 1, "crush-grip"]);
  assert.ok(close(half.damage, plain60.damage));
});

test("bestAttack(): 상태이상 조건이 켜지면 조건부 기술을 고른다", () => {
  const mon = unit(["fairy"]);
  mon.moves = [["ghost", "spa", 65, 1, "shadow-ball"], ["ghost", "spa", 65, 1, "hex"]];
  const plain = api.bestAttack(mon, defender);
  assert.equal(plain.key, "shadow-ball", "조건이 없으면 같은 위력끼리는 먼저 배운 기술");
  const boosted = api.bestAttack(mon, defender, 1, {attacker: null, defender: "poison"});
  assert.equal(boosted.key, "hex");
});

test("타격 시 현재 HP·상태로 배율을 다시 맞추는 보정비 (조건부 HP 기술)", () => {
  const hit = {key: "crush-grip", power: 120, damage: 100};
  // 기준(가득 찬 HP)으로 계산된 hit 를 상대 HP 1/4 이면 1/4 로
  assert.equal(api.conditionalPowerRatio(hit, {defenderHp: 25, defenderMaxHp: 100}, null), 0.25);
  const flailHit = {key: "flail", power: 40, damage: 50};
  // 바둥바둥은 기준 위력 20(가득 찬 HP)으로 계산돼 있고, HP 9/48 이면 100 위력 → ×(100/20)=5
  assert.equal(api.conditionalPowerRatio(flailHit, {attackerHp: 9, attackerMaxHp: 48}, null), 5);
  // 상태 조건은 기준에도 반영되어 있으면 중복 적용되지 않는다
  assert.equal(api.conditionalPowerRatio({key: "hex", power: 65, damage: 100},
    {defender: "poison"}, {defender: "poison"}), 1);
  assert.equal(api.conditionalPowerRatio({key: "hex", power: 65, damage: 100},
    {defender: "poison"}, null), 2);
});

test("배틀타워 towerAct: 잠깨움뺨치기·정신차리기는 명중 후 대상이 살아 있으면 상태를 푼다", () => {
  const actorUnit = unit(["fighting"]);
  const targetUnit = unit(["normal"]);
  const actor = {unit: actorUnit, state: api.towerFreshStatus(), hp: 100, key: "a", scale: 1};
  const makeTarget = () => ({unit: targetUnit, state: {effect: "sleep", bit: 0, sleep: 2, confused: 0}, hp: 500, key: "e", scale: 1});
  const hit = api.attack(actorUnit, targetUnit, ["fighting", "atk", 70, 1, "wake-up-slap"], {attacker: null, defender: "sleep"});
  const target = makeTarget();
  const result = api.towerAct(actor, target, hit, new Map(), () => 0.5);
  assert.ok(result.damage > 0);
  assert.equal(target.state.effect, null, "잠듦 해제");
  // 대상이 쓰러지면 해제하지 않는다
  const dying = makeTarget();
  dying.hp = 1;
  api.towerAct(actor, dying, hit, new Map(), () => 0.5);
  assert.equal(dying.hp, 0);
  assert.equal(dying.state.effect, "sleep");
  // 잠들지 않은 대상은 해제하지 않는다
  const awake = {unit: targetUnit, state: {effect: "burn", bit: 0, sleep: 0, confused: 0}, hp: 500, key: "e", scale: 1};
  api.towerAct(actor, awake, api.attack(actorUnit, targetUnit, ["fighting", "atk", 70, 1, "wake-up-slap"]), new Map(), () => 0.5);
  assert.equal(awake.state.effect, "burn");
});

test("Safari 유저스크립트에도 조건부 위력 규칙과 새 데이터가 들어 있다", () => {
  const safari = fs.readFileSync(path.join(__dirname, "../downloads/pokecatch-guide-safari.user.js"), "utf8");
  assert.ok(safari.includes("conditionalPowerScale"));
  assert.ok(safari.includes("conditionalCure"));
  assert.ok(safari.includes('"geomancy":["fairy","spa",130,'));
});

test("v0.6.40 newly learned signature and evolution moves are usable in all formats", () => {
  for (const [id, move] of [[716, "geomancy"], [73831, "heat-crash"], [257, "high-jump-kick"]]) {
    assert.ok(api.gameData.dex[id].learn.some(([, key]) => key === move));
    assert.ok(api.eliteRulesData.learned[id].some(([, key]) => key === move));
    assert.ok(api.expeditionOptimizerData.learned[id].some(([, key]) => key === move));
  }
});

test("current-HP damage rescales only the power term, not the fixed +2", () => {
  const a = {...unit(["fire"]), hp: 100};
  const d = {...unit(["normal"]), hp: 100};
  const actor = {unit: a, hp: 50, state: {effect: null}};
  const target = {unit: d, hp: 100, state: {effect: null}};
  const cached = api.attack(a, d, ["fire", "spa", 150, 1, "eruption"]);
  const expected = api.attack(a, d, ["fire", "spa", 75, 1, "test-plain"]);
  assert.ok(close(api.actualConditionalHit(actor, target, cached).damage, expected.damage));
  assert.ok(close(api.undergroundCurrentDamage(actor, target, cached), expected.damage));
  assert.notEqual(cached.damage * .5, expected.damage);
});
