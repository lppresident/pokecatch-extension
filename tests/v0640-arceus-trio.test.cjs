// PokéCatch v0.6.40 (build 4e68b45bee, app.89f6c77a6f.js) Arceus world boss rework:
//  - 3-type elite/chroma: the three plate forms are shuffled per battle and the boss type
//    switches at the 2/3 and 1/3 HP lines (Hr/oe/je); damage never crosses a line.
//  - judgment-<current type> is the rage burst; the 3-type HP/power = hpx × _e / Oe.
//  - godStat: +1% per distinct rank V Arceus form (18 forms → +20%), multiplied into stats.
//  - capture: 1% per ball (4 shakes at 0.01^0.25), no pity, no berry/gauge bonus.
//  - world boss elite I~V / chroma (stage 6), capture stage 7; Arceus cannot fight Arceus.
//  - expedition: one Arceus per day per shiny state — every same-colour form is locked.
const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const root = path.join(__dirname, "..");
const ext = (name) => fs.readFileSync(path.join(root, "extension", name), "utf8");
const safari = fs.readFileSync(path.join(root, "downloads/pokecatch-guide-safari.user.js"), "utf8");

function loadModules(names, extra = {}) {
  const context = vm.createContext({console, JSON, Math, Number, String, Array, Object, Set, Map, RegExp, Error, Boolean, ...extra});
  for (const name of names) vm.runInContext(ext(name), context, {filename: name});
  return context;
}
function workerContext() {
  const context = vm.createContext({console: {...console, error() {}, warn() {}}, structuredClone, setTimeout, clearTimeout,
    self: {postMessage() {}}});
  context.importScripts = (...files) => { for (const name of files) vm.runInContext(ext(name), context, {filename: name}); };
  vm.runInContext(ext("simulation-worker.js"), context, {filename: "simulation-worker.js"});
  return context;
}

// ---------------------------------------------------------------- rules
test("v0.6.40 Arceus rules: 18 plate forms, godStat and the 1% capture odds", () => {
  const ctx = loadModules(["elite-threat.js"]);
  const R = vm.runInContext("({arceusRules, arceusBaseOf, isArceusId, arceusPlateForm, arceusGodStat, arceusCatchChance, arceusCatchAfter})", ctx);
  const forms = R.arceusRules.PLATE_FORMS;
  assert.equal(Object.keys(forms).length, 18);
  assert.equal(forms.normal, 493);
  assert.equal(forms.fire, 49301);
  assert.equal(forms.water, 49302);
  assert.equal(forms.dragon, 49314);
  assert.equal(forms.dark, 49315);
  assert.equal(forms.steel, 49316);
  assert.equal(forms.fairy, 49317);
  for (const [type, id] of Object.entries(forms)) assert.equal(R.arceusPlateForm(type), id);
  assert.equal(R.arceusPlateForm("unknown"), 0);
  assert.equal(R.arceusBaseOf(493), 493);
  assert.equal(R.arceusBaseOf(49301), 493);
  assert.equal(R.arceusBaseOf(49317), 493);
  assert.equal(R.arceusBaseOf(49318), 0);
  assert.equal(R.isArceusId(25), false);
  // _e / Oe step tables and the trioHp() fallback [chromaHP, eliteHP, chromaPower, elitePower]
  assert.deepEqual([...R.arceusRules.HP_STEP], [1.6, 1.41, 1.25, 1.11, 1]);
  assert.deepEqual([...R.arceusRules.POWER_STEP], [0.505, 0.618, 0.767, 0.883, 1]);
  assert.deepEqual([...R.arceusRules.DEFAULT_HPX], [1.28, 1.64, 1.18, 1.27]);
  assert.equal(R.arceusRules.ELITE_BASE_HP, 2.7);
  // godStat: +1% per distinct rank V form, 18 forms → +20% (not +18%)
  assert.equal(R.arceusGodStat(0), 0);
  assert.equal(R.arceusGodStat(1), 0.01);
  assert.equal(R.arceusGodStat(17), 0.17);
  assert.ok(Math.abs(R.arceusGodStat(18) - 0.2) < 1e-12);
  assert.equal(R.arceusGodStat(20), 0.2);
  // capture: prob 0.01 → four shakes at 0.01^0.25 = 0.3162…
  const odds = R.arceusCatchChance();
  assert.equal(odds.shakes, 4);
  assert.ok(Math.abs(odds.perShake - 0.316227766) < 1e-6, String(odds.perShake));
  assert.ok(Math.abs(odds.chance - 0.01) < 1e-12);
  assert.ok(Math.abs(R.arceusCatchAfter(100) - (1 - 0.99 ** 100)) < 1e-12);
  assert.equal(R.arceusCatchAfter(0), 0);
});

test("v0.6.40 godStat multiplies into battleStats (HP and every stat) on top of rank/shiny", () => {
  const ctx = loadModules(["game-data.js", "elite-threat.js", "recommend.js"]);
  const battleStats = vm.runInContext("battleStats", ctx);
  const dex = JSON.parse(vm.runInContext("JSON.stringify(gameData.dex)", ctx));
  const mon = (godStat) => ({id: 493, profile: dex[493], level: 100, rank: 5, shiny: false, statMult: 1, taste: null, godStat});
  const base = battleStats(mon(0));
  const boosted = battleStats(mon(0.2));
  const rank5 = 1.15 ** 5;
  // floor( (floor(2*120*100/100) + level + 10) * 1.15^5 * 1.2 ) — ge = (1+shiny)(1+godStat)·statMult·1.15^rank
  assert.equal(base.hp, Math.floor(350 * rank5));
  assert.equal(boosted.hp, Math.floor(350 * rank5 * 1.2));
  assert.equal(boosted.atk, Math.floor((240 + 5) * rank5 * 1.2));
  assert.equal(boosted.spe, Math.floor((240 + 5) * rank5 * 1.2));
  const small = battleStats(mon(0.01));
  assert.equal(small.hp, Math.floor(350 * rank5 * 1.01));
});

// ---------------------------------------------------------------- 3-phase battle
const TRIO = [{id: 49301, type: "fire"}, {id: 49302, type: "water"}, {id: 49303, type: "grass"}];
function trioBattle({hp = 3000, allyPower = 100, allyType = "water"} = {}) {
  const ctx = workerContext();
  const engine = vm.runInContext("({makeEliteBattle})", ctx);
  const unit = (o) => ({stats: o.stats, maxHp: o.maxHp, level: 100, types: o.types ?? ["normal"], aura: 1,
    attacks: o.attacks ?? [], supports: o.supports ?? []});
  const boss = unit({stats: {hp, atk: 1, def: 1000, spa: 1, spd: 1000, spe: 1}, maxHp: hp});
  const ally = unit({stats: {hp: 1e9, atk: 1000, def: 1e9, spa: 1, spd: 1e9, spe: 100}, maxHp: 1e9,
    attacks: [{type: allyType, stat: "atk", power: allyPower, accuracy: 1}]});
  // constant 0.5 rolls: shuffle → [fire, grass, water] (Fisher–Yates j=1 then j=1), no crit, spread .925
  ctx.dice = () => () => 0.5;
  const battle = engine.makeEliteBattle(boss, 493, 1, false, {power: 1, burst: "judgment", trio: TRIO});
  const diagnostic = {};
  const result = battle([ally], 1, null, null, diagnostic);
  return {result, diagnostic};
}

test("v0.6.40 3-type Arceus: HP clamps at the 2/3 and 1/3 lines and the type changes per phase", () => {
  const {result, diagnostic} = trioBattle({hp: 3000, allyPower: 100});
  assert.equal(result.wins, 1);
  const hits = JSON.parse(JSON.stringify(diagnostic.hits.filter((hit) => hit.to === 0).map((hit) => [hit.damage, hit.hpAfter])));
  // 2/3 line = 2000: 159-damage hits walk 3000 → 2046, the next hit is clamped to 46 (not 159)
  assert.deepEqual(hits.slice(0, 7), [[159, 2841], [159, 2682], [159, 2523], [159, 2364], [159, 2205], [159, 2046], [46, 2000]]);
  // phase 2 = grass (shuffle with 0.5): water is 0.5× there → 39 damage per hit instead of 159
  assert.deepEqual(hits[7], [39, 1961]);
  // 1/3 line = 1000: ... 1025 → clamped to 25 → 1000, then the last phase still takes 39 → 961
  const secondBoundary = hits.findIndex(([, hpAfter]) => hpAfter === 1000);
  assert.ok(secondBoundary > 7, "reaches the 1/3 line");
  assert.deepEqual(hits[secondBoundary], [25, 1000]);
  assert.deepEqual(hits[secondBoundary + 1], [39, 961]);
  assert.deepEqual(hits.at(-1), [25, 0]);
});

test("v0.6.40 3-type Arceus: the rage burst is judgment-<current phase type>", () => {
  const {diagnostic} = trioBattle({hp: 3000, allyPower: 1});
  const bossHits = diagnostic.hits.filter((hit) => hit.from === 0);
  // first phase (fire) at 0.5 shuffle: counter at 0.3× is judgment-fire, and the 2nd charge burst (1×) too
  assert.equal(bossHits[0].move, "judgment-fire");
  assert.equal(bossHits[0].type, "fire");
  assert.equal(bossHits[0].scale, 0.3);
  assert.ok(bossHits.some((hit) => hit.move === "judgment-fire" && hit.scale === 1), "burst uses judgment-fire");
  // the boss never uses the normal-type judgment from the base form
  assert.ok(!bossHits.some((hit) => hit.move === "judgment"));
});

test("v0.6.40 3-type Arceus: without a trio the boss stays single-type (no clamp)", () => {
  const ctx = workerContext();
  const engine = vm.runInContext("({makeEliteBattle})", ctx);
  const unit = (o) => ({stats: o.stats, maxHp: o.maxHp, level: 100, types: o.types ?? ["normal"], aura: 1,
    attacks: o.attacks ?? [], supports: o.supports ?? []});
  const boss = unit({stats: {hp: 3000, atk: 1, def: 1000, spa: 1, spd: 1000, spe: 1}, maxHp: 3000, types: ["fire"]});
  const ally = unit({stats: {hp: 1e9, atk: 1000, def: 1e9, spa: 1, spd: 1e9, spe: 100}, maxHp: 1e9,
    attacks: [{type: "water", stat: "atk", power: 100, accuracy: 1}]});
  ctx.dice = () => () => 0.5;
  const battle = engine.makeEliteBattle(boss, 493, 1, false, {power: 1, burst: "judgment"});
  const diagnostic = {};
  battle([ally], 1, null, null, diagnostic);
  const hits = JSON.parse(JSON.stringify(diagnostic.hits.filter((hit) => hit.to === 0).map((hit) => [hit.damage, hit.hpAfter])));
  assert.deepEqual(hits.slice(5, 8), [[159, 2046], [159, 1887], [159, 1728]]);
});

// ---------------------------------------------------------------- elite numbers
test("v0.6.40 Arceus elite I~V and chroma HP match the 3-type table (11,867 … 12,970 · chroma 11,649)", () => {
  const ctx = workerContext();
  const dex = JSON.parse(vm.runInContext("JSON.stringify(gameData.dex)", ctx));
  ctx.__c6 = [3, 6, 9, 65, 76, 130].map((id, i) => ({id, profile: dex[id], rosterIndex: i, level: 100, rank: 5,
    rankKnown: true, shiny: false, statMult: 1, taste: null, bannedMoves: []}));
  const expected = {1: 11867, 2: 12018, 3: 12269, 4: 12533, 5: 12970, 6: 11649};
  for (const stage of [1, 2, 3, 4, 5, 6]) {
    const chroma = stage === 6 ? 2 : null;
    ctx.__threat = {tier: stage === 6 ? 5 : stage, foeTypes: ["normal"], available: [], target: dex[493],
      phases: TRIO.map(({type}) => ({type}))};
    ctx.__screen = {target: 493, zone: 493, size: 6, level: 100, worldBoss: true, chroma,
      trio: TRIO.map(({type}) => type), encounter: "zone", region: "sinnoh", currentTeam: [],
      formCandidates: [], megaInventory: null, exactProjection: true, fillProjection: false,
      fullDexProjection: false, projectionAlternatives: false, diagnosticCapture: false};
    const out = vm.runInContext(`JSON.stringify(pkcDrainTask(raidBenchmarksTask("elite", __c6, __threat, __screen, false, undefined, false)).best)`, ctx);
    const best = JSON.parse(out);
    assert.equal(best.bossHp, expected[stage], "stage " + stage);
  }
});

test("v0.6.40 Arceus elite HP/power use the world-boss hpx step tables, not the generic ELITE.BASE.hp path", () => {
  const worker = ext("simulation-worker.js");
  assert.ok(worker.includes("const hpx = arceusTrio && arceusTrio.types.length === 3 ? arceusTrio.hpx : null;"));
  assert.ok(worker.includes("const hpPower = hpx ? (screen.chroma ? hpx[0] : hpx[1]) * arceusRules.HP_STEP[step]"));
  assert.ok(worker.includes("const powerPower = hpx ? (screen.chroma ? hpx[2] : hpx[3]) * arceusRules.POWER_STEP[step]"));
  assert.ok(worker.includes("battleOptions.trio = arceusTrio.types.map((type) => ({id: arceusPlateForm(type), type}))"));
  assert.ok(worker.includes("shinyBonus: screen.chroma ? 0.15 : .1"), "ELITE.CHROMA.STAT 15% boss bonus");
  // the posted Arceus battle really carries the 3 phase forms with the 3 types
  const ctx = workerContext();
  const dex = JSON.parse(vm.runInContext("JSON.stringify(gameData.dex)", ctx));
  const forms = vm.runInContext(`JSON.stringify(${JSON.stringify(TRIO)}.map(({type}) => ({id: arceusPlateForm(type), type})))`, ctx);
  assert.deepEqual(JSON.parse(forms), TRIO);
});

// ---------------------------------------------------------------- snapshot
test("v0.6.40 raidOpponentSnapshot: world boss elite I~V / chroma (6) are elite battles, stage 7 is the capture", () => {
  const ctx = loadModules(["simulation-common.js"]);
  const snap = vm.runInContext("raidOpponentSnapshot", ctx);
  const capture = snap({kind: "capture", threat: {tier: null}, screen: {mode: "capture", worldBoss: true, zone: 493, target: 493}});
  assert.equal(capture.kind, "capture");
  assert.equal(capture.stage, 7);
  assert.equal(capture.screen.chroma, null);
  for (const tier of [1, 2, 3, 4, 5]) {
    const elite = snap({kind: "elite", threat: {tier}, screen: {mode: "elite", worldBoss: true, zone: 493, target: 493, tier}});
    assert.equal(elite.kind, "elite", "tier " + tier);
    assert.equal(elite.stage, tier);
    assert.equal(elite.threat.tier, tier);
  }
  // live elite screen without a stage argument derives the stage from the screen tier
  const derived = snap({kind: "elite", threat: {}, screen: {mode: "elite", worldBoss: true, tier: 4, zone: 493, target: 493}});
  assert.equal(derived.stage, 4);
  // chroma capture (stage 6) stays an elite battle with chroma 2 and rank tier 5
  const chroma = snap({kind: "elite", threat: {tier: 5}, screen: {mode: "elite", worldBoss: true, chroma: 2, tier: 5, zone: 493, target: 493}});
  assert.equal(chroma.kind, "elite");
  assert.equal(chroma.stage, 6);
  assert.equal(chroma.screen.chroma, 2);
  assert.equal(chroma.threat.tier, 5);
  // an explicit stage overrides the screen (manual stage choice)
  const manual = snap({kind: "capture", threat: {}, screen: {mode: "capture", worldBoss: true, zone: 493, target: 493}, stage: 3});
  assert.equal(manual.kind, "elite");
  assert.equal(manual.stage, 3);
  // trio data flows through the snapshot unchanged
  const withTrio = snap({kind: "elite", threat: {tier: 2}, screen: {mode: "elite", worldBoss: true, tier: 2, zone: 493,
    target: 493, trio: ["fire", "water", "grass"], trioHpx: [1.28, 1.64, 1.18, 1.27]}});
  assert.deepEqual(withTrio.screen.trio, ["fire", "water", "grass"]);
  assert.deepEqual(withTrio.screen.trioHpx, [1.28, 1.64, 1.18, 1.27]);
  // a legendary Mega capture keeps the old branch
  const mega = snap({kind: "capture", threat: {tier: 5}, screen: {mode: "capture", legendaryMega: true, chroma: 2, target: 73831, zone: 73831}});
  assert.equal(mega.kind, "capture");
  assert.equal(mega.stage, 6);
  assert.equal(mega.screen.chroma, 2);
});

// ---------------------------------------------------------------- team rules
test("v0.6.40 projectionTeamError: Arceus cannot fight Arceus and world boss elite keeps the elite team rules", () => {
  const ctx = loadModules(["game-data.js", "elite-data.js", "elite-threat.js", "status-data.js", "status-effects.js",
    "expedition-data.js", "expedition-optimizer-data.js", "recommend.js", "expedition.js", "elite-projection.js"]);
  const call = (members, context) => vm.runInContext("projectionTeamError", ctx)(
    members.map((id, i) => vm.runInContext("projectionMember", ctx)({id, rank: 5}, i)), false, context);
  assert.match(call([49301], {worldBoss: true, mode: "capture"}), /아르세우스는 아르세우스와 싸울 수 없어요/);
  assert.match(call([493], {worldBoss: true, mode: "elite"}), /아르세우스는 아르세우스와 싸울 수 없어요/);
  assert.equal(call([3, 6, 9], {worldBoss: true, mode: "elite"}), null);
  // world boss elite = elite battle: only one legendary / mythical
  assert.match(call([3, 150, 151], {worldBoss: true, mode: "elite"}), /전설·환상은 최대 1마리/);
  // the capture fight itself does not apply the elite legendary limit
  assert.equal(call([150, 151], {worldBoss: true, mode: "capture"}), null);
  assert.match(vm.runInContext("projectionTeamError", ctx)(
    [vm.runInContext("projectionMember", ctx)({id: 150, rank: 5}, 0),
     {...vm.runInContext("projectionMember", ctx)({id: 3, rank: 5}, 1), lent: true}], false, {worldBoss: true, mode: "elite"}),
    /친구 대여 포켓몬/);
});

// ---------------------------------------------------------------- roster
const SAVE_KEY = "gachamon-save-v1";
const pick = (s, start, end) => {
  const a = s.indexOf(start), b = s.indexOf(end, a);
  assert.ok(a >= 0 && b > a, `missing slice ${start}`);
  return s.slice(a, b);
};
function rosterContext(store, query) {
  const document = {hidden: false, querySelector: (sel) => query?.(sel) ?? null, querySelectorAll: () => [], getElementById: () => null};
  const window = {addEventListener() {}, removeEventListener() {}, dispatchEvent() {}};
  const context = vm.createContext({console, JSON, Math, Date, Intl, Number, String, Array, Object, Set, Map, RegExp, Error,
    localStorage: {getItem: (key) => (Object.hasOwn(store, key) ? store[key] : null),
      setItem: (key, value) => { store[key] = String(value); }, removeItem: (key) => { delete store[key]; }},
    document, location: {origin: "https://pokecatch-online.app", href: "https://pokecatch-online.app/"},
    setTimeout, clearTimeout, performance: {now: () => Date.now()}, navigator: {},
    CustomEvent: class { constructor(type, options) { this.type = type; this.detail = options?.detail; } },
    URLSearchParams, window});
  const wrapper = pick(safari, "const {readGameRoster, readFarmMeterSnapshot} = ((document) => {", "})(gameDocument);")
    .replace("const {readGameRoster, readFarmMeterSnapshot} =", "this.rosterModule =") + "})(document);";
  vm.runInContext(wrapper + "\nthis.roster = this.rosterModule.readGameRoster;", context);
  return context;
}
function readRoster(context) {
  return context.roster({}, [], null, {}, null, false, null, {}, {}, false, false, null, false, false);
}
const parisToday = new Intl.DateTimeFormat("en-CA", {timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit"}).format(new Date());
function arceusSave() {
  return {fmt: 2, mz: {m: [
    {uid: "a1", id: 49301, level: 100, rank: 5, shiny: 0},
    {uid: "a2", id: 49302, level: 100, rank: 5, shiny: 0},
    {uid: "a3", id: 49303, level: 100, rank: 4, shiny: 0},
    {uid: "a4", id: 493, level: 100, rank: 5, shiny: 1},
    {uid: "p1", id: 25, level: 100, rank: 5, shiny: 0},
  ]}, team: ["a1"], eventTeams: {}, dex: {}, items: {}, link: null, mega: {}, under: {day: parisToday, used: {}},
  fl: {day: parisToday, raid: 0, used: {}, under: {}, steps: {}, fp: {}, copies: {}}, adv: {}};
}
const wbRaid = (view) => ({querySelector: (sel) => (sel === ".wb-capv" ? view : null), querySelectorAll: () => []});
const arceusBadges = (...types) => types.map((type) => type === null
  ? {classList: {contains: (name) => name === "wb-unk"}, dataset: {}}
  : {classList: {contains: () => false}, dataset: {type}});

test("v0.6.40 roster: .wb-capv elite button and the 3 type badges select the Arceus elite screen", () => {
  const view = {querySelector: (sel) => (sel === "[data-wbz-elite]" ? {dataset: {wbzElite: "3"}} : null),
    querySelectorAll: (sel) => (sel === ".mp-chips .type" ? arceusBadges("fire", "water", "grass") : [])};
  const out = readRoster(rosterContext({[SAVE_KEY]: JSON.stringify(arceusSave())}, (sel) => (sel === "#screen-raid.active" ? wbRaid(view) : null)));
  assert.equal(out.screen.mode, "elite");
  assert.equal(out.screen.worldBoss, true);
  assert.equal(out.screen.target, 493);
  assert.equal(out.screen.tier, 3);
  assert.equal(out.screen.chroma, null);
  assert.deepEqual(JSON.parse(JSON.stringify(out.screen.trio)), ["fire", "water", "grass"]);
  // chroma button (data-wbz-elite="6") → elite chroma capture, tier 5
  const chroma = {querySelector: (sel) => (sel === "[data-wbz-elite]" ? {dataset: {wbzElite: "6"}} : null), querySelectorAll: () => []};
  const chromaOut = readRoster(rosterContext({[SAVE_KEY]: JSON.stringify(arceusSave())}, (sel) => (sel === "#screen-raid.active" ? wbRaid(chroma) : null)));
  assert.equal(chromaOut.screen.mode, "elite");
  assert.equal(chromaOut.screen.chroma, 2);
  assert.equal(chromaOut.screen.tier, 5);
  // the capture view (no elite button) stays the Lv.100 capture fight
  const captureView = {querySelector: () => null, querySelectorAll: () => []};
  const captureOut = readRoster(rosterContext({[SAVE_KEY]: JSON.stringify(arceusSave())}, (sel) => (sel === "#screen-raid.active" ? wbRaid(captureView) : null)));
  assert.equal(captureOut.screen.mode, "capture");
  assert.equal(captureOut.screen.worldBoss, true);
  // an unrevealed badge (wb-unk) keeps the trio hidden
  const masked = {querySelector: (sel) => (sel === "[data-wbz-elite]" ? {dataset: {wbzElite: "1"}} : null),
    querySelectorAll: (sel) => (sel === ".mp-chips .type" ? arceusBadges("fire", null, null) : [])};
  const maskedOut = readRoster(rosterContext({[SAVE_KEY]: JSON.stringify(arceusSave())}, (sel) => (sel === "#screen-raid.active" ? wbRaid(masked) : null)));
  assert.equal(maskedOut.screen.trio, undefined);
  // inside the adventure zone, adv.zone.elite / chroma decide the stage
  const zoneSave = arceusSave();
  zoneSave.adv = {zone: {id: 493, foe: 493, level: 100, elite: 2}, nodes: []};
  const zoneOut = readRoster(rosterContext({[SAVE_KEY]: JSON.stringify(zoneSave)}, (sel) => (sel === "#screen-adventure.active" ? {} : null)));
  assert.equal(zoneOut.screen.mode, "elite");
  assert.equal(zoneOut.screen.tier, 2);
  zoneSave.adv = {zone: {id: 493, foe: 493, level: 100, elite: 5, chroma: 2}, nodes: []};
  const zoneChroma = readRoster(rosterContext({[SAVE_KEY]: JSON.stringify(zoneSave)}, (sel) => (sel === "#screen-adventure.active" ? {} : null)));
  assert.equal(zoneChroma.screen.mode, "elite");
  assert.equal(zoneChroma.screen.chroma, 2);
  assert.equal(zoneChroma.screen.tier, 5);
});

test("v0.6.40 roster: godStat counts distinct rank V Arceus forms (18 → 20%) and world boss bars Arceus forms", () => {
  const view = {querySelector: (sel) => (sel === "[data-wbz-elite]" ? {dataset: {wbzElite: "3"}} : null), querySelectorAll: () => []};
  const out = readRoster(rosterContext({[SAVE_KEY]: JSON.stringify(arceusSave())}, (sel) => (sel === "#screen-raid.active" ? wbRaid(view) : null)));
  const arceus = out.captured.filter((mon) => [493, 49301, 49302, 49303].includes(mon.id));
  // 3 distinct rank V forms (49301, 49302, 493 normal-shiny) — the rank IV 49303 does not count
  for (const mon of arceus) assert.equal(mon.godStat, 0.03);
  assert.equal(out.captured.find((mon) => mon.id === 25).godStat, undefined);
  // no Arceus may fight the world boss (capture or elite)
  for (const mon of arceus) {
    assert.equal(mon.elite, false);
    assert.equal(mon.captureEligible, false);
    assert.equal(mon.eliteProjection, false);
  }
  // 18 rank V forms → +20%
  const save = arceusSave();
  save.mz.m = Object.keys({normal:493, fire:49301, water:49302, grass:49303, electric:49304, ice:49305, fighting:49306,
    poison:49307, ground:49308, flying:49309, psychic:49310, bug:49311, rock:49312, ghost:49313, dragon:49314, dark:49315,
    steel:49316, fairy:49317}).map((type, index) => ({uid: "g" + index, id: {normal:493, fire:49301, water:49302, grass:49303,
    electric:49304, ice:49305, fighting:49306, poison:49307, ground:49308, flying:49309, psychic:49310, bug:49311, rock:49312,
    ghost:49313, dragon:49314, dark:49315, steel:49316, fairy:49317}[type], level: 100, rank: 5, shiny: 0}));
  const full = readRoster(rosterContext({[SAVE_KEY]: JSON.stringify(save)}, () => null));
  assert.equal(full.captured.find((mon) => mon.id === 493).godStat, 0.2);
  assert.equal(full.captured.length, 18);
});

test("v0.6.40 roster: one Arceus per day/slot per shiny state — every same-colour form is locked", () => {
  const save = arceusSave();
  save.under = {day: parisToday, used: {a1: 1}};
  const out = readRoster(rosterContext({[SAVE_KEY]: JSON.stringify(save)}, () => null));
  const byId = new Map(out.captured.map((mon) => [mon.id, mon]));
  for (const id of [49301, 49302, 49303]) {
    assert.equal(byId.get(id).usedToday, true, id + " used today");
    assert.equal(byId.get(id).expedition, false, id + " expedition locked");
  }
  assert.equal(byId.get(493).usedToday, false, "the shiny Arceus keeps its own daily use");
  assert.equal(byId.get(493).expedition, true);
  // in an expedition slot the same-colour forms are all away and unusable
  const awaySave = arceusSave();
  awaySave.under = {day: parisToday, used: {}, slots: [{bay: 0, theme: "flooded", end: Date.now() + 600000, mons: [{uid: "a2", id: 49302}]}]};
  const away = readRoster(rosterContext({[SAVE_KEY]: JSON.stringify(awaySave)}, () => null));
  const awayById = new Map(away.captured.map((mon) => [mon.id, mon]));
  for (const id of [49301, 49302, 49303]) assert.equal(awayById.get(id).away, true, id + " away");
  assert.equal(awayById.get(493).away, false, "the shiny Arceus is unaffected");
});

test("v0.6.40 expedition detail: a same-colour Arceus form that went today marks the others as participated", () => {
  const ctx = loadModules(["expedition-detail.js"]);
  const read = vm.runInContext("readExpeditionDetailSave", ctx);
  const participated = vm.runInContext("expeditionDetailParticipation", ctx);
  const save = JSON.stringify({fmt: 2, mz: {m: [
    {uid: "a1", id: 49301, level: 100, rank: 5, shiny: 0},
    {uid: "a2", id: 49302, level: 100, rank: 5, shiny: 0},
    {uid: "a4", id: 493, level: 100, rank: 5, shiny: 1},
  ]}, under: {day: "2026-12-31", used: {a1: 1}}});
  assert.equal(participated(read(save), {id: 49302, shiny: false, level: 100}, "a2", "2026-12-31"), true, "same-colour form counts");
  assert.equal(participated(read(save), {id: 493, shiny: true, level: 100}, "a4", "2026-12-31"), false, "the shiny Arceus is separate");
  assert.equal(participated(read(save), {id: 25, shiny: false, level: 100}, "p1", "2026-12-31"), null);
});

// ---------------------------------------------------------------- safari
test("v0.6.40 Safari userscript carries the Arceus rules and battle engine copies", () => {
  for (const name of ["elite-threat.js", "elite-battle.js", "simulation-common.js", "recommend.js", "elite-projection.js",
    "rank-five-panel.js", "fixed-simulator.js", "saved-raid.js", "expedition-detail.js"]) {
    assert.ok(safari.includes(ext(name)), "Safari copy out of sync: " + name);
  }
  const worker = ext("simulation-worker.js");
  assert.ok(safari.includes(worker.slice(worker.indexOf("let trials ="))), "Safari worker slice out of sync");
  assert.ok(safari.includes("const arceusRules = Object.freeze({"), "Safari Arceus rules");
  assert.ok(safari.includes("const trioUnits = Array.isArray(options.trio) && options.trio.length === 3"), "Safari trio battle");
});

test("Arceus godStat is not inherited by unrelated virtual team members", () => {
  const ctx = loadModules(["game-data.js", "elite-projection.js"]);
  const make = vm.runInContext("projectionMember", ctx);
  assert.equal(make({id: 25, rank: 5, godStat: .2}, 0).godStat, 0);
  assert.equal(make({id: 493, rank: 5, godStat: .2}, 0).godStat, .2);
});


test("Arceus opponent stage switches rebuild the threat and normal capture removes elite phases", () => {
  const ctx = workerContext();
  const result = vm.runInContext(`JSON.stringify((() => {
    const screen = {mode:"elite", worldBoss:true, target:493, zone:493, tier:5, level:100, size:6, trio:["fire","water","grass"],types:["fire"]};
    const threat = makeEliteThreat(screen);
    const capture = raidOpponentSnapshot({kind:"elite",screen,threat,stage:7});
    const elite = raidOpponentSnapshot({kind:"capture",screen:capture.screen,threat:capture.threat,stage:4});
    return {capture,elite};
  })())`, ctx);
  const {capture,elite}=JSON.parse(result);
  assert.equal(capture.screen.mode,"capture");
  assert.equal(capture.threat.tier,null);
  assert.deepEqual(capture.threat.foeTypes,["normal"]);
  assert.equal(capture.threat.phases,undefined);
  assert.equal(elite.screen.mode,"elite");
  assert.equal(elite.threat.tier,4);
  assert.equal(elite.threat.phases.length,3);
});

test("Arceus auto recommendation excludes lent mons and Arceus forms", () => {
  const ctx=workerContext();
  const result=vm.runInContext(`JSON.stringify((() => {
    trials=2;
    const mons=[3,6,49301].map((id,i)=>({id,profile:gameData.dex[id],rosterIndex:i,level:100,rank:5,
      rankKnown:true,shiny:false,statMult:1,taste:null,bannedMoves:[],lent:i===1}));
    const screen={mode:"elite",target:493,zone:493,size:6,level:100,worldBoss:true,tier:1,encounter:"zone",currentTeam:[],formCandidates:[],megaInventory:null};
    return raidBenchmarks("elite",mons,makeEliteThreat(screen),screen,false);
  })())`,ctx);
  const out=JSON.parse(result);
  assert.deepEqual(out.rows.map(row=>row.id),[0]);
  assert.ok(out.best.team.every(mon=>mon.id===0 || mon.id===3));
});
