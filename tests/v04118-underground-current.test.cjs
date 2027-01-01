// v0.4.118: 지하통로 시뮬레이터 개편 — 현재 편성 스냅샷, 전용 expedition-current
// 요청(엔진 일치·순서 검증·기본 결과 우선), 공통 카드 비교·갱신 규칙을 검증한다.
const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const root = path.join(__dirname, "..");
const plain = value => JSON.parse(JSON.stringify(value));
const day = () => new Intl.DateTimeFormat("en-CA", {timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit"})
  .format(Date.now());

// ---------- worker engine ----------
const workerSrc = fs.readFileSync(path.join(root, "extension/simulation-worker.js"), "utf8");
function workerContext() {
  const messages = [];
  const context = vm.createContext({console, self: {postMessage: message => messages.push(message)}, messages});
  context.importScripts = (...files) => {
    for (const file of files) vm.runInContext(fs.readFileSync(path.join(root, "extension", file), "utf8"), context, {filename: file});
  };
  const api = vm.runInContext(workerSrc + `
    trials = 5;
    ({themes, expeditionBaselineMon, expeditionCachedSampleTask, estimateTask, undergroundRoute, fighter,
      pkcDrainTask, slotTeamsTask, expeditionCurrentTask, expeditionCurrentContext, expeditionCurrentMemberKey,
      expeditionCurrentCombatKey, expeditionOrderVerificationTask, expeditionOrderPasses,
      expeditionOrderVerifySeeds, expeditionOrderSearchSeed, expeditionOrderThreshold,
      dailyExpeditionPlanTask, adaptiveExpeditionPlan, dailyExpeditionRequests,
      setTrials: value => { trials = value; }})
  `, context, {filename: "simulation-worker.js"});
  return {context, api, messages};
}
const {context, api, messages} = workerContext();
const themeKey = Object.keys(api.themes)[0];
const member = (id, uid, extra = {}) => ({...api.expeditionBaselineMon(id), rosterIndex: id, uid, key: uid, expedition: true, ...extra});

test("one remaining expedition compares immediate departure with all saved themes that open today", () => {
  const [a,b,d,e,f,g,h] = Object.keys(api.themes);
  const candidates = [3,6,9].map(id=>({mon:member(id,"last"+id)}));
  const compare = (floors, laterToday=true, remaining=1) => {
    const bays = [
      {bay:0,busy:true,theme:e,nextTheme:b,readyAt:120000,nextToday:laterToday},
      {bay:1,busy:true,theme:f,nextTheme:d,readyAt:180000,nextToday:laterToday},
      {bay:2,busy:false,theme:a},
      {bay:3,busy:true,theme:g,nextTheme:h,readyAt:240000,nextToday:laterToday},
    ];
    return api.pkcDrainTask(api.adaptiveExpeditionPlan({
      data:{kind:"expedition-daily",bays}, remaining, from:1, starts:[1],
      requests:api.dailyExpeditionRequests(bays,remaining), entries:candidates, keys:[a,b,d,h],
      ranked:new Map([a,b,d,h].map(theme=>[theme,candidates])),
      id:entry=>entry.mon.rosterIndex, score:()=>1, compatible:()=>true, report:()=>{},
      sample:function* (theme, _team, count) {
        return {mean:floors[theme], trials:count, clearedFloors:Array(count).fill(floors[theme])};
      },
    }));
  };
  const scores = {[a]:280,[b]:339,[d]:322,[h]:316};
  const waiting = compare(scores);
  assert.equal(waiting.plans.length,1);
  assert.equal(waiting.plans[0].stage,"next");
  assert.equal(waiting.plans[0].bay,0);
  assert.equal(waiting.plans[0].readyAt,120000);
  assert.equal(waiting.expectedFloors,339);
  assert.deepEqual(Array.from(waiting.departureAlternatives, row=>row.bay),[2,0,1,3]);
  assert.equal(compare({...scores,[a]:350}).plans[0].stage,"now");
  assert.equal(compare({...scores,[a]:339}).plans[0].stage,"now");
  assert.equal(compare(scores,false).plans[0].theme,a);
});

test("verified daily search compares each known theme with its standalone full search", () => {
  const [current, later, busy] = Object.keys(api.themes);
  const candidates = [3,6,9,76,130].map(id=>member(id,"verified"+id));
  const options = {dexEnd:151, undergroundBest:1, excludedThemes:Object.keys(api.themes).slice(2)};
  const bays = [{bay:0,busy:false,theme:current}, {bay:1,busy:true,theme:busy,nextTheme:later}];
  const result = api.pkcDrainTask(api.dailyExpeditionPlanTask({
    ...options, kind:"expedition-daily", candidates, bays, remaining:1, verifiedSearch:true,
  },false));
  const standalone = [current,later].map(theme=>
    api.pkcDrainTask(api.slotTeamsTask({theme},candidates,151,false)).teams[0].mean);
  assert.equal(result.plans.length,1);
  assert.ok(result.expectedFloors>=Math.max(...standalone));
  for (const [index,theme] of [current,later].entries()) {
    assert.ok(result.departureAlternatives.find(row=>row.theme===theme).mean>=standalone[index]);
  }
});

test("expedition-current matches slotTeamsTask.currentTeams mean and range for the same team, theme, autoSwitch and seed", () => {
  for (const order of [[3, 6, 9], [9, 3, 6]]) {
    for (const autoSwitch of [true, false]) {
      const members = order.map(id => member(id, "u" + id));
      api.setTrials(5);
      const slot = api.pkcDrainTask(api.slotTeamsTask({theme: themeKey, bay: 0, currentTeams: [{bay: 0, members}]},
        members.map(mon => ({...mon})), 151, false, () => {}, false, autoSwitch));
      const comparison = plain(slot.currentTeams[0]);
      assert.ok(Number.isFinite(comparison.mean));
      const result = plain(api.pkcDrainTask(api.expeditionCurrentTask({trials: 5, dexEnd: 151, autoSwitch, orderCheck: false,
        bays: [{bay: 0, theme: themeKey, members}]}, false)));
      const row = result.bays[0];
      assert.equal(row.mean, comparison.mean);
      assert.equal(row.low, comparison.low);
      assert.equal(row.high, comparison.high);
      assert.equal(row.trials, 5);
      assert.deepEqual(row.team, order.map(id => "u" + id));
    }
  }
});

test("exploring members keep their own identity without rosterIndex and order stays in the cache key", () => {
  const a = member(3, "explore:a"); delete a.rosterIndex;
  const b = member(6, "explore:b"); delete b.rosterIndex;
  const c = member(9, "explore:c"); delete c.rosterIndex;
  assert.deepEqual([a, b, c].map((mon, i) => api.expeditionCurrentMemberKey(mon, i)), ["explore:a", "explore:b", "explore:c"]);
  assert.equal(api.expeditionCurrentMemberKey({id: 3, level: 100}, 2), "m2:3:100");
  // The cache key expeditionCachedSampleTask builds is [context, ordered ids, seed].
  const keyFor = (members, {theme = themeKey, dexEnd = 151, autoSwitch = true, seed = 0} = {}) => JSON.stringify([
    api.expeditionCurrentContext(theme, dexEnd, autoSwitch, members),
    members.map((mon, i) => api.expeditionCurrentMemberKey(mon, i)), seed]);
  const base = keyFor([a, b, c]);
  assert.notEqual(base, keyFor([b, a, c]), "order must change the cache key");
  assert.ok(base.includes("expedition-current") && base.includes("explore:a") && base.includes(themeKey), "version, identity and theme are in the key");
  assert.ok(base.includes(String(151)) && base.includes("true") && base.includes("[\"expedition-current\",1,1"), "dex range, autoSwitch and start floor are in the key");
  const lent = {...a, lent: true, lootBonus: 0.1};
  const shiny = {...a, shiny: true, shinyBonus: 0.2};
  assert.notEqual(base, keyFor([lent, b, c]), "lent changes the key");
  assert.notEqual(base, keyFor([shiny, b, c]), "shiny bonus changes the key");
  assert.notEqual(base, keyFor([a, b, c], {autoSwitch: false}), "autoSwitch changes the key");
  assert.notEqual(base, keyFor([a, b, c], {dexEnd: 251}), "dex range changes the key");
  assert.notEqual(base, keyFor([a, b, c], {theme: Object.keys(api.themes)[1]}), "theme changes the key");
  assert.notEqual(base, keyFor([a, b, c], {seed: 1}), "seed changes the key");
});

test("basic results for every bay are posted before order verification and the task yields for cancellation", () => {
  const {api: c, messages: posted} = workerContext();
  const m = id => ({...c.expeditionBaselineMon(id), rosterIndex: id, uid: "x" + id, key: "x" + id});
  const task = c.expeditionCurrentTask({trials: 2, dexEnd: 151, autoSwitch: true, orderCheck: true, bays: [
    {bay: 0, theme: themeKey, members: [m(3), m(6), m(9)]},
    {bay: 1, theme: themeKey, members: [m(25), m(26), m(65)]},
  ]}, false);
  let steps = 0, step = task.next();
  while (!step.done) { steps++; step = task.next(); }
  assert.ok(steps > 2, "generator yields between samples");
  const base = posted.filter(message => message.expeditionCurrent).map(message => message.expeditionCurrent.bay);
  assert.deepEqual(base, [0, 1]);
  const firstOrder = posted.findIndex(message => message.expeditionCurrentOrder);
  const doneIndex = posted.findIndex(message => message.expeditionCurrentBaseDone);
  assert.ok(doneIndex > 0 && doneIndex < firstOrder, "base done is posted before order verification");
  assert.ok(posted.some(message => message.expeditionCurrentProgress?.phase === "order"));
  assert.equal(step.value.kind, "expedition-current");
  assert.equal(step.value.bays.length, 2);
});

test("an incomplete bay fails alone while the other bays still return a basic result", () => {
  const {api: c, messages: posted} = workerContext();
  const m = id => ({...c.expeditionBaselineMon(id), rosterIndex: id, uid: "y" + id, key: "y" + id});
  const result = c.pkcDrainTask(c.expeditionCurrentTask({trials: 2, dexEnd: 151, autoSwitch: true, orderCheck: false, bays: [
    {bay: 0, theme: themeKey, members: [m(3), m(6)]},
    {bay: 1, theme: themeKey, members: [m(25), m(26), m(65)]},
  ]}, false));
  assert.equal(result.bays.length, 1);
  assert.equal(result.bays[0].bay, 1);
  assert.deepEqual(plain(result.failed.map(row => row.bay)), [0]);
  assert.ok(posted.some(message => message.expeditionCurrentError?.bay === 0));
  assert.ok(posted.some(message => message.expeditionCurrent?.bay === 1));
});

test("order alternative is exposed only when both independent ranges reach 1.0 floor before rounding", () => {
  vm.runInContext(`globalThis.orderMembers = ["a","b","c"].map((key, i) => ({...expeditionBaselineMon([3,6,9][i]),
    rosterIndex:[3,6,9][i], uid:key, key, profile:gameData.dex[[3,6,9][i]]}));`, context);
  const run = (first, second) => plain(vm.runInContext(`(() => {
    const original = expeditionCachedSampleTask;
    expeditionCachedSampleTask = function* (cache, context, route, ids, units, count, seed) {
      const alternate = ids.join(",") !== "a,b,c";
      const delta = alternate
        ? (seed === expeditionOrderSearchSeed ? 2 : seed === expeditionOrderVerifySeeds[0] ? ${first} : ${second}) : 0;
      return {trials: count, mean: 100 + delta, low: 90 + delta, high: 110 + delta, clearedFloors: Array(count).fill(100 + delta)};
    };
    try {
      return pkcDrainTask(expeditionOrderVerificationTask(new Map(), () => 0, "dark", 151, true,
        orderMembers, ["a", "b", "c"], false));
    } finally { expeditionCachedSampleTask = original; }
  })()`, context));
  assert.equal(run(0.999, 1.4), null, "0.999 in one range hides the alternative");
  assert.equal(run(1.4, 0.999), null);
  const accepted = run(1.0, 1.0);
  assert.ok(accepted, "1.0 in both ranges exposes the alternative");
  assert.equal(accepted.improvement, 1);
  assert.equal(accepted.trials, 100);
  assert.equal(accepted.searchTrials, 24);
  assert.equal(accepted.ranges.length, 2);
  assert.deepEqual(accepted.alternative, ["a", "c", "b"]);
  assert.equal(api.expeditionOrderPasses([{difference: 2}]), false, "single verification is hidden");
  assert.equal(api.expeditionOrderPasses([{difference: 1}, {difference: 1}]), true);
  assert.equal(api.expeditionOrderPasses([{difference: 0.999}, {difference: 1.4}]), false);
  assert.equal(api.expeditionOrderThreshold, 1);
});

// ---------- roster.js current lineup snapshot ----------
const rosterSrc = fs.readFileSync(path.join(root, "extension/roster.js"), "utf8");
function readExpeditionSave(save, {shinyDex = null, knownContext = null, reveal = false} = {}) {
  const store = {"gachamon-save-v1": JSON.stringify(save)};
  const document = {
    hidden: false,
    querySelector: selector => selector === "#screen-underground.active" ? {} : null,
    querySelectorAll: () => [], getElementById: () => null,
  };
  const window = {addEventListener() {}, removeEventListener() {}, dispatchEvent() {}};
  const context = vm.createContext({console, JSON, Math, Date, Intl, Number, String, Array, Object, Set, Map, RegExp, Error,
    localStorage: {getItem: key => (Object.hasOwn(store, key) ? store[key] : null),
      setItem: (key, value) => { store[key] = String(value); }, removeItem: key => { delete store[key]; }},
    document, location: {origin: "https://pokecatch-online.app", href: "https://pokecatch-online.app/"},
    setTimeout, clearTimeout, performance: {now: () => Date.now()}, navigator: {}, CustomEvent: class {}, URLSearchParams, window});
  vm.runInContext(rosterSrc + "\nthis.readGameRoster = readGameRoster;", context);
  return {store, context, read: () => context.readGameRoster({}, [], shinyDex, {}, knownContext, reveal, null, {}, {}, false, false, null, false, false)};
}
function expeditionSave() {
  return {
    mons: [
      {uid: "u1", id: 3, level: 100, shiny: true, rank: 5, reg: "kanto"},
      {uid: "u2", id: 6, level: 95, rank: 2, reg: "kanto"},
      {uid: "u3", id: 9, level: 80, rank: 0, reg: "kanto"},
      {uid: "u4", id: 25, level: 70, rank: 1, reg: "kanto"},
      {uid: "u5", id: 26, level: 70, rank: 0, reg: "kanto"},
      {uid: "u6", id: 65, level: 60, rank: 0, reg: "kanto"},
    ],
    team: [], eventTeams: {"under:1": ["u5", "u4", "u6"]}, dex: {}, items: {}, link: null, mega: {},
    under: {day: day(), sent: 1, used: {}, best: 0, next: {0: "dark", 1: "volcanic", 2: "frozen"}, extra: 2, slots: [
      {bay: 0, theme: "dark", team: ["u1", "u2", "u3"],
        mons: [{uid: "u1", id: 3, level: 100, shiny: true, rank: 5}, {uid: "u2", id: 6, level: 95, rank: 2},
          {uid: "u3", id: 9, level: 80, rank: 0}], start: 1, end: 2, res: {floors: 999}, from: 1},
    ]},
    fl: {day: day(), raid: 0, used: {}, under: {}, steps: {}, fp: {}, copies: {}}, adv: {}, autoSwitch: true,
  };
}
const snapshotOf = result => result.currentExpedition.bays.map(row => ({
  bay: row.bay, busy: row.busy, theme: row.theme, reason: row.reason, count: row.count, complete: row.complete,
  uids: row.members.map(mon => mon.guideUid),
}));

test("snapshot reads saved and exploring lineups in order with their real themes", () => {
  const save = expeditionSave();
  const result = readExpeditionSave(save).read();
  assert.equal(result.screen.mode, "expedition");
  assert.deepEqual(plain(snapshotOf(result)), [
    {bay: 0, busy: true, theme: "dark", reason: null, count: 3, complete: true, uids: ["u1", "u2", "u3"]},
    {bay: 1, busy: false, theme: "volcanic", reason: null, count: 3, complete: true, uids: ["u5", "u4", "u6"]},
    {bay: 2, busy: false, theme: "frozen", reason: "empty", count: 0, complete: false, uids: []},
  ]);
});

test("exploring team removed from the PC still resolves through slot mons and never joins the recommendation pool", () => {
  const save = expeditionSave();
  save.mons = save.mons.filter(mon => !["u1", "u2", "u3"].includes(mon.uid));
  save.under.used = {u1: 1, u2: 1, u3: 1};
  const result = readExpeditionSave(save).read();
  const bay = result.currentExpedition.bays[0];
  assert.deepEqual(plain(bay.members.map(mon => [mon.id, mon.level, mon.rank, mon.shiny, mon.guideUid])),
    [[3, 100, 5, true, "u1"], [6, 95, 2, false, "u2"], [9, 80, 0, false, "u3"]]);
  assert.equal(bay.complete, true);
  assert.ok(result.captured.every(mon => !["u1", "u2", "u3"].includes(mon.guideUid)),
    "exploring members stay out of the general roster/recommendation pool");
});

test("slot.team order wins over mons order and slot.mons alone is trusted only when ordered", () => {
  const save = expeditionSave();
  save.under.slots[0].team = ["u3", "u1", "u2"];
  save.under.slots[0].mons = [{uid: "u1", id: 3, level: 100, shiny: true, rank: 5}, {uid: "u2", id: 6, level: 95, rank: 2},
    {uid: "u3", id: 9, level: 80, rank: 0}];
  assert.deepEqual(plain(readExpeditionSave(save).read().currentExpedition.bays[0].members.map(mon => mon.guideUid)), ["u3", "u1", "u2"]);
  delete save.under.slots[0].team;
  assert.deepEqual(plain(readExpeditionSave(save).read().currentExpedition.bays[0].members.map(mon => mon.guideUid)), ["u1", "u2", "u3"]);
  save.under.slots[0].mons = [{uid: "u1", id: 3, level: 100}, {id: 6, level: 95}];
  assert.equal(readExpeditionSave(save).read().currentExpedition.bays[0].reason, "order-unknown");
});

test("conflicting, duplicate, excess or incomplete lineups only break their own row", () => {
  const conflict = expeditionSave();
  conflict.under.slots[0].team = ["u1", "u2", "u3"];
  conflict.under.slots[0].mons = [{uid: "u1", id: 3, level: 100}, {uid: "u2", id: 6, level: 95}, {uid: "u9", id: 9, level: 80}];
  let result = readExpeditionSave(conflict).read();
  assert.equal(result.currentExpedition.bays[0].reason, "conflict");
  assert.equal(result.currentExpedition.bays[1].complete, true, "other bays keep calculating");

  const duplicate = expeditionSave();
  duplicate.eventTeams["under:1"] = ["u4", "u4", "u5"];
  result = readExpeditionSave(duplicate).read();
  assert.equal(result.currentExpedition.bays[1].reason, "duplicate");
  assert.equal(result.currentExpedition.bays[0].complete, true);

  const excess = expeditionSave();
  excess.eventTeams["under:1"] = ["u4", "u5", "u6", "u2"];
  assert.equal(readExpeditionSave(excess).read().currentExpedition.bays[1].reason, "excess");

  const missing = expeditionSave();
  missing.eventTeams["under:1"] = ["u4", "u5", "ghost"];
  assert.equal(readExpeditionSave(missing).read().currentExpedition.bays[1].reason, "missing");

  const partial = expeditionSave();
  partial.eventTeams["under:1"] = ["u4", "u5"];
  result = readExpeditionSave(partial).read();
  assert.equal(result.currentExpedition.bays[1].reason, "incomplete");
  assert.equal(result.currentExpedition.bays[1].count, 2);
  assert.equal(result.currentExpedition.bays[1].complete, false);
});

test("compressed and plain saves give the same snapshot, and same-species copies keep their own UID", () => {
  const plainSave = expeditionSave();
  plainSave.mons.push({uid: "u7", id: 3, level: 100, shiny: true, rank: 5, reg: "kanto"});
  plainSave.eventTeams["under:1"] = ["u7", "u4", "u5"];
  const compressed = JSON.parse(JSON.stringify(plainSave));
  compressed.fmt = 2;
  compressed.mz = {m: compressed.mons.map(mon => [mon.uid, mon.id, mon.level, 0, 0, 0, 0,
    {rank: mon.rank, shiny: mon.shiny ? 1 : 0, reg: mon.reg}]), r: {0: "kanto"}};
  delete compressed.mons;
  const a = readExpeditionSave(plainSave).read();
  const b = readExpeditionSave(compressed).read();
  assert.deepEqual(plain(snapshotOf(a)), plain(snapshotOf(b)));
  assert.deepEqual(plain(a.currentExpedition.bays[1].members.map(mon => [mon.guideUid, mon.id])), [["u7", 3], ["u4", 25], ["u5", 26]]);
  assert.equal(a.currentExpedition.key, b.currentExpedition.key);
});

test("current snapshot works with every bay exploring, zero runs left and spoiler preview off", () => {
  const save = expeditionSave();
  save.under.used = {u1: 1, u2: 1, u3: 1, u4: 1, u5: 1, u6: 1};
  save.under.sent = 20;
  save.under.slots.push({bay: 1, theme: "volcanic", team: ["u4", "u5", "u6"],
    mons: [{uid: "u4", id: 25, level: 70, rank: 1}, {uid: "u5", id: 26, level: 70}, {uid: "u6", id: 65, level: 60}], start: 1, end: 2});
  const result = readExpeditionSave(save, {reveal: false}).read();
  assert.equal(result.remaining, 0);
  assert.equal(result.expeditionPreview?.runs ?? null, null, "spoiler preview stays off");
  assert.ok(result.currentExpedition.bays[0].complete && result.currentExpedition.bays[1].complete);
});

test("snapshot key ignores slot.res and reached floors but changes with order, theme or combat stats", () => {
  const base = expeditionSave();
  const original = readExpeditionSave(base).read().currentExpedition.key;
  const resChanged = expeditionSave();
  resChanged.under.slots[0].res = {floors: 5, loot: []};
  resChanged.under.slots[0].recalled = Date.now();
  assert.equal(readExpeditionSave(resChanged).read().currentExpedition.key, original, "slot.res must not invalidate");
  const orderChanged = expeditionSave();
  orderChanged.under.slots[0].team = ["u1", "u3", "u2"];
  assert.notEqual(readExpeditionSave(orderChanged).read().currentExpedition.key, original);
  const levelChanged = expeditionSave();
  levelChanged.mons[1].level = 96;
  assert.notEqual(readExpeditionSave(levelChanged).read().currentExpedition.key, original);
  const themeChanged = expeditionSave();
  themeChanged.under.next[1] = "lush";
  assert.notEqual(readExpeditionSave(themeChanged).read().currentExpedition.key, original);
});

// ---------- panel logic ----------
const popupSrc = fs.readFileSync(path.join(root, "extension/simulation-popup.js"), "utf8");
const slice = (start, end) => {
  const a = popupSrc.indexOf(start), b = popupSrc.indexOf(end, a);
  assert.ok(a >= 0 && b > a, `missing slice ${start} .. ${end}`);
  return popupSrc.slice(a, b);
};
function panelState() {
  const calls = {renders: 0, status: ""};
  const context = vm.createContext({
    console, JSON, Math, Number, String, Boolean, Array, Object, Set, Map, RegExp, Error,
    localStorage: {getItem: () => null, setItem() {}, removeItem() {}},
    themes: {dark: {name: "어둠"}, volcanic: {name: "화산"}},
    gameData: {dex: {3: {name: "리자몽"}, 6: {name: "리자몽"}, 9: {name: "거북왕"}}},
    game: {autoSwitch: true, currentExpedition: null},
    candidates: [], mode: "expedition",
    level100: false, trialsSelected: 100,
    renderExpeditionCurrent: () => { calls.renders++; },
    updateExpeditionCurrentStatus: () => {},
    clearSimulation: () => {},
    restoreExpeditionSnapshot: () => false,
    startExpeditionCurrent: () => true,
    $: () => ({textContent: ""}),
  });
  vm.runInContext(`
    let level100 = false, trialsSelected = 100, mode = "expedition", expeditionView = null;
    const usingLevel100 = () => level100;
    const selectedSimulationTrials = () => trialsSelected;
    const showingGrowth = () => false;
    const rankFiveForecast = () => false;
    globalThis.setLevel = value => { level100 = value; };
    globalThis.setTrials = value => { trialsSelected = value; };
    globalThis.setMode = value => { mode = value; };
  `, context);
  vm.runInContext(slice("const expeditionReasonLabels = {", "function expeditionCurrentMember(mon, index) {")
    + "\n" + slice("function expeditionOrderSummary(comparison) {", "function expeditionOrderNames(ids) {")
    + "\n" + slice("function expeditionCurrentMeanForTheme(", "function expeditionCurrentCard(")
    + "\n" + slice("function expeditionOrderLine(comparison, busy = false) {", "function renderExpeditionOrderDetail(")
    + "\n" + slice("function failExpeditionCurrent(message) {", "function renderDailyExpedition(result) {")
    + `
    this.api = {expeditionCurrentState, expeditionCurrentRow, expeditionTab, setExpeditionView, expeditionRowSignature,
      expeditionCurrentCalcKey, reconcileExpeditionCurrent, cancelExpeditionCurrent, handleExpeditionCurrentMessage,
      expeditionOrderSummary, expeditionOrderLine, expeditionCurrentMeanForTheme, expeditionSlotCurrentMean, hasReadableCurrentLineup,
      get view() { return expeditionView; }, set worker(value) { expeditionCurrentWorker = value; },
      get worker() { return expeditionCurrentWorker; }};
  `, context);
  return {context, api: context.api, calls};
}
const rowFor = (bay, theme, uids) => ({bay, busy: false, theme, count: uids.length, reason: uids.length === 3 ? null : "incomplete",
  complete: uids.length === 3, members: uids.map((uid, i) => ({guideUid: uid, id: [3, 6, 9][i], level: 100, rank: 0, shiny: false,
    shinyBonus: null, statMult: 1, taste: null, bannedMoves: [], lent: false, lootBonus: 0}))});
const setSnapshot = (context, bays) => {
  context.game.currentExpedition = {key: JSON.stringify(["expedition-current-v1", 151, true,
    bays.map(row => [row.bay, row.busy, row.theme, row.reason, row.members.map(m => m.guideUid)])]), bays};
};

test("tab defaults to current when a readable lineup exists and respects an explicit choice", () => {
  const {context, api} = panelState();
  assert.equal(api.expeditionTab(), "recommend", "no snapshot → recommendation tab");
  setSnapshot(context, [rowFor(0, "dark", ["u1", "u2", "u3"])]);
  assert.equal(api.expeditionTab(), "current");
  api.setExpeditionView("recommend");
  assert.equal(api.expeditionTab(), "recommend");
  api.setExpeditionView("current");
  assert.equal(api.expeditionTab(), "current");
  setSnapshot(context, [rowFor(0, "dark", ["u1", "u2"])]);
  assert.equal(api.expeditionTab(), "current", "explicit choice stays even without a complete team");
});

test("rows report unknown themes and missing profiles only for themselves", () => {
  const {api} = panelState();
  assert.equal(api.expeditionCurrentRow(rowFor(0, "unknown", ["u1", "u2", "u3"])).reason, "unknown-theme");
  const missingProfile = api.expeditionCurrentRow({bay: 1, busy: false, theme: "dark", count: 3, reason: null,
    members: [{guideUid: "u9", id: 999, level: 100, rank: 0, shiny: false}]});
  assert.equal(missingProfile.reason, "no-profile");
  assert.equal(api.expeditionCurrentRow(rowFor(2, "dark", ["u1", "u2", "u3"])).complete, true);
  assert.equal(api.expeditionCurrentRow(rowFor(3, "dark", ["u1", "u2"])).reason, "incomplete");
});

test("stale or mismatched responses are discarded and only changed rows are invalidated", () => {
  const {context, api} = panelState();
  setSnapshot(context, [rowFor(0, "dark", ["u1", "u2", "u3"]), rowFor(1, "volcanic", ["u4", "u5", "u6"])]);
  api.reconcileExpeditionCurrent();
  assert.ok(api.expeditionCurrentCalcKey());
  const state = api.expeditionCurrentState;
  const fakeWorker = {terminate() { this.terminated = true; }};
  api.worker = fakeWorker;
  state.requestId = 7;
  state.running = true;
  state.calcKey = api.expeditionCurrentCalcKey();
  for (const row of [rowFor(0, "dark", ["u1", "u2", "u3"]), rowFor(1, "volcanic", ["u4", "u5", "u6"])]) {
    state.rows.set(row.bay, {signature: api.expeditionRowSignature(row), status: "pending", row: null, order: null, error: null});
  }
  // Old request id from another request: ignored.
  api.handleExpeditionCurrentMessage(fakeWorker, {requestId: 6, expeditionCurrent: {bay: 0,
    row: {bay: 0, team: ["u1", "u2", "u3"], trials: 100, mean: 1, low: 1, high: 1}}});
  assert.equal(state.rows.get(0).status, "pending");
  // Another worker: ignored.
  api.handleExpeditionCurrentMessage({}, {requestId: 7, expeditionCurrent: {bay: 0,
    row: {bay: 0, team: ["u1", "u2", "u3"], trials: 100, mean: 2, low: 1, high: 2}}});
  assert.equal(state.rows.get(0).status, "pending");
  // Current request: accepted.
  api.handleExpeditionCurrentMessage(fakeWorker, {requestId: 7, expeditionCurrent: {bay: 0,
    row: {bay: 0, team: ["u1", "u2", "u3"], trials: 100, mean: 300, low: 280, high: 320}}});
  assert.equal(state.rows.get(0).status, "done");
  assert.equal(state.rows.get(0).row.mean, 300);
  // The lineup changes while the request is running: only that row is invalidated and the
  // in-flight request is cancelled.
  const changed = rowFor(0, "dark", ["u3", "u2", "u1"]);
  setSnapshot(context, [changed, rowFor(1, "volcanic", ["u4", "u5", "u6"])]);
  api.reconcileExpeditionCurrent();
  assert.equal(state.rows.has(0), false, "changed row invalidated");
  assert.equal(state.rows.has(1), false, "cancelled pending row is no longer marked calculating");
  assert.equal(fakeWorker.terminated, true);
  assert.equal(api.worker, null);
});

test("cancel clears unfinished rows, retains completed rows and rejects late responses", () => {
  const {context, api} = panelState();
  const a = rowFor(0, "dark", ["a", "b", "c"]);
  const b = rowFor(1, "volcanic", ["d", "e", "f"]);
  setSnapshot(context, [a, b]);
  api.reconcileExpeditionCurrent();
  const state = api.expeditionCurrentState;
  const worker = {terminate() { this.terminated = true; }};
  api.worker = worker;
  state.running = true;
  state.rows.set(0, {signature: api.expeditionRowSignature(a), status: "done", row: {mean: 200, trials: 100}});
  state.rows.set(1, {signature: api.expeditionRowSignature(b), status: "pending"});
  api.cancelExpeditionCurrent();
  assert.equal(worker.terminated, true);
  assert.equal(state.running, false);
  assert.equal(state.rows.get(0).row.mean, 200);
  assert.equal(state.rows.has(1), false);
  api.handleExpeditionCurrentMessage(worker, {expeditionCurrent: {bay: 1, row: {mean: 999}}});
  assert.equal(state.rows.has(1), false);
});

test("a lineup change preserves completed unrelated bays; global rules invalidate every affected bay", () => {
  const {context, api} = panelState();
  const a = rowFor(0, "dark", ["a", "b", "c"]);
  const b = rowFor(1, "volcanic", ["d", "e", "f"]);
  setSnapshot(context, [a, b]);
  api.reconcileExpeditionCurrent();
  const state = api.expeditionCurrentState;
  for (const row of [a,b]) state.rows.set(row.bay, {signature: api.expeditionRowSignature(row), status:"done", row:{mean: 250, trials:100}});
  setSnapshot(context, [rowFor(0,"dark",["c","a","b"]),b]);
  api.reconcileExpeditionCurrent();
  assert.equal(state.rows.has(0),false);
  assert.equal(state.rows.get(1).row.mean,250);
  context.game.autoSwitch = false;
  api.reconcileExpeditionCurrent();
  assert.equal(state.rows.has(1),false);
  state.rows.set(1,{signature:api.expeditionRowSignature(b),status:"done",row:{mean:250,trials:100}});
  context.game.dexEnd = 721;
  api.reconcileExpeditionCurrent();
  assert.equal(state.rows.has(1),false);
});

test("same-theme bays compare only against the matching bay, never against an arbitrary team", () => {
  const {context,api} = panelState();
  const a = rowFor(0,"dark",["a","b","c"]), b = rowFor(1,"dark",["d","e","f"]);
  setSnapshot(context,[a,b]);
  api.reconcileExpeditionCurrent();
  const state=api.expeditionCurrentState;
  for (const [row,mean] of [[a,100],[b,300]]) state.rows.set(row.bay,{signature:api.expeditionRowSignature(row),status:"done",row:{mean,trials:100}});
  assert.equal(api.expeditionCurrentMeanForTheme("dark",100,0),100);
  assert.equal(api.expeditionCurrentMeanForTheme("dark",100,1),300);
  assert.equal(api.expeditionCurrentMeanForTheme("dark",100),null);
  assert.equal(api.expeditionCurrentMeanForTheme("dark",100,2),null);
  state.rows.delete(1);
  assert.equal(api.expeditionCurrentMeanForTheme("dark",100,1),null);
  assert.equal(api.expeditionCurrentMeanForTheme("dark",100),null);
  const currentTeams = [{bay:0,team:[1,2,3],mean:100},{bay:1,team:[4,5,6],mean:300}];
  assert.equal(api.expeditionSlotCurrentMean({bay:1,currentTeams}),300);
  assert.equal(api.expeditionSlotCurrentMean({currentTeams}),null);
  assert.equal(api.expeditionSlotCurrentMean({bay:2,currentTeams}),null);
});

test("exclude-theme audit does not compare a single current team to the whole-day average", () => {
  const start=popupSrc.indexOf("function renderExpeditionThemeAudit(");
  const end=popupSrc.indexOf("\nfunction ",start+1);
  assert.ok(end>start);
  const src=popupSrc.slice(start,end);
  assert.doesNotMatch(src,/expeditionCurrentMeanForTheme|compare:currentMean/);
});

test("current mean is compared only when the current result used the same settings and theme", () => {
  const {context, api} = panelState();
  setSnapshot(context, [rowFor(0, "dark", ["u1", "u2", "u3"]), rowFor(1, "volcanic", ["u4", "u5", "u6"])]);
  api.reconcileExpeditionCurrent();
  const state = api.expeditionCurrentState;
  state.calcKey = api.expeditionCurrentCalcKey();
  state.rows.set(0, {signature: api.expeditionRowSignature(rowFor(0, "dark", ["u1", "u2", "u3"])), status: "done",
    row: {bay: 0, team: ["u1", "u2", "u3"], trials: 100, mean: 328.4, low: 300, high: 350}, order: null});
  assert.equal(api.expeditionCurrentMeanForTheme("dark", 100), 328.4);
  assert.equal(api.expeditionCurrentMeanForTheme("dark", 200), null, "different trial count is not comparable");
  assert.equal(api.expeditionCurrentMeanForTheme("volcanic", 100), null, "no current result for that theme");
  context.setTrials(200);
  assert.equal(api.expeditionCurrentMeanForTheme("dark", 100), null, "changed settings invalidate comparison");
  context.setTrials(100);
  context.setLevel(true);
  assert.equal(api.expeditionCurrentMeanForTheme("dark", 100), null, "Lv.100 assumption is a different condition");
});

test("order lines show only verified improvements with the next-run note for exploring teams", () => {
  const {api} = panelState();
  const verified = {team: ["a", "b", "c"], alternative: ["b", "a", "c"], improvement: 1.4, trials: 100, searchTrials: 24,
    ranges: [{difference: 1.4, trials: 100, current: {mean: 100, low: 90, high: 110}, alternative: {mean: 101.4, low: 90, high: 112}},
      {difference: 1.4, trials: 100, current: {mean: 100, low: 90, high: 110}, alternative: {mean: 101.4, low: 90, high: 112}}]};
  assert.equal(api.expeditionOrderLine(verified), "순서 변경 시 +1.4층");
  assert.equal(api.expeditionOrderLine(verified, true), "순서 변경 시 +1.4층 · 다음 출전 참고");
  assert.equal(api.expeditionOrderLine({...verified, improvement: 0.999}), null);
  assert.equal(api.expeditionOrderLine({rows: [{team: [1, 2, 3], mean: 100}, {team: [2, 1, 3], mean: 100.999}]}), null);
  assert.equal(api.expeditionOrderLine({rows: [{team: [1, 2, 3], mean: 100}, {team: [2, 1, 3], mean: 101}]}), "순서 변경 시 +1.0층");
});

test("empty or incomplete snapshots never start a worker", () => {
  const {context, api} = panelState();
  setSnapshot(context, [rowFor(0, "dark", ["u1", "u2"])]);
  assert.equal(api.hasReadableCurrentLineup(), false);
  assert.equal(api.expeditionTab(), "recommend");
  context.game.currentExpedition = null;
  assert.equal(api.hasReadableCurrentLineup(), false);
});

// ---------- UI/CSS guards ----------
test("two expedition tabs, folded advanced settings and the shared card CSS are present", () => {
  const html = fs.readFileSync(path.join(root, "extension/popup.html"), "utf8");
  const css = fs.readFileSync(path.join(root, "extension/popup.css"), "utf8");
  const safari = fs.readFileSync(path.join(root, "downloads/pokecatch-guide-safari.user.js"), "utf8");
  assert.match(html, /id="exp-view-tabs"[^>]*>\s*<button type="button" data-exp-view="current"[^>]*>현재 편성<\/button>\s*<button type="button" data-exp-view="recommend"[^>]*>팀 추천<\/button>/);
  assert.ok(html.indexOf("data-exp-view=\"current\"") < html.indexOf("id=\"theme\""), "tabs sit above the recommendation controls");
  assert.match(html, /<details id="exp-advanced" class="exp-advanced">/);
  assert.ok(!/<details id="exp-advanced"[^>]*open/.test(html), "advanced settings are folded by default");
  assert.match(css, /\.exp-card-head \{ display: grid; grid-template-columns: minmax\(0, 1fr\) auto minmax\(0, auto\);/);
  assert.match(css, /#sim-results \.exp-card-floor \{[^}]*white-space: nowrap;/);
  assert.match(css, /\.exp-card-detail \.sim-table \{ max-height: none; overflow: visible;/);
  assert.match(css, /@media \(max-width: 359px\) \{[\s\S]*?--exp-sprite-scale: \.7/);
  assert.match(css, /@media \(min-width: 700px\) \{[\s\S]*?--exp-sprite-scale: 1\.1/);
  for (const source of [html, css, popupSrc]) {
    assert.ok(!/원석 전용|원석 파밍/.test(source), "no ore-only tab or goal is added");
  }
  const start = safari.lastIndexOf("mountSafariGuide({markup:");
  const safariMarkup = JSON.parse(safari.slice(start).match(/markup: ("(?:[^"\\]|\\.)*")/)[1]);
  assert.ok(safariMarkup.includes('data-exp-view="current"') && safariMarkup.includes("지하통로 시뮬레이터 보기"));
  assert.ok(safari.includes(".exp-card-head { display: grid;"));
});

test("game destination floor is available independently of reward preview, without entering simulation snapshot",()=>{
  const save=expeditionSave();
  save.under.slots[0].res={floors:321,loot:[]};
  const endAt=save.under.slots[0].end;
  const result=readExpeditionSave(save,{reveal:false}).read();
  assert.equal(result.expeditionPreview.runs,null);
  assert.equal(result.expeditionPreview.currentFloors[0].floor,321);
  assert.ok(!JSON.stringify(result.currentExpedition).includes('"floor"'));
  const ctx=vm.createContext({Number,Array});
  vm.runInContext(slice("function expeditionActualRun(", "function expeditionCurrentCard("),ctx);
  const row=result.currentExpedition.bays[0];
  assert.equal(ctx.expeditionActualRun(row,result.expeditionPreview).floor,321);
  assert.equal(ctx.expeditionActualRun(row,result.expeditionPreview).endAt,endAt);
  assert.ok(!JSON.stringify(result.currentExpedition).includes("endAt"));
  assert.equal(ctx.expeditionReturnLabel(7_064_000, 0), " · 남은 시간 117분 44초");
  assert.equal(ctx.expeditionActualRun({...row,busy:false},result.expeditionPreview),null);
  assert.equal(ctx.expeditionActualRun({...row,theme:"volcanic"},result.expeditionPreview),null);
});

test("전체 계산은 완성된 슬롯을 한 요청에 보내고 취소 시 완료 결과를 유지한다",()=>{
  const {context,api}=panelState();
  const a=rowFor(0,"dark",["a","b","c"]), b=rowFor(1,"volcanic",["d","e","f"]);
  const incomplete=rowFor(2,"dark",["g","h"]);
  setSnapshot(context,[a,b,incomplete]);
  api.reconcileExpeditionCurrent();
  const state=api.expeditionCurrentState;
  let payload;
  context.createSimulationWorker=()=>({postMessage(data){payload=data;},terminate(){}});
  vm.runInContext(slice("function startExpeditionCurrent()", "function failExpeditionCurrent("),context);
  assert.equal(context.startExpeditionCurrent(),true);
  assert.deepEqual(Array.from(payload.bays, row=>row.bay),[0,1]);
  assert.equal(state.rows.has(2),false);
  assert.equal(context.startExpeditionCurrent(),false,"single active worker");
  state.rows.set(0,{signature:api.expeditionRowSignature(a),status:"done",row:{mean:222,trials:100}});
  api.cancelExpeditionCurrent();
  assert.equal(state.rows.get(0).row.mean,222);
  assert.equal(state.rows.has(1),false);
});


test("탐험 추천 선택을 저장하며 제외되거나 사라진 선택은 적용하지 않는다", () => {
  const store = new Map();
  const select = {value:"auto", options:[{value:"auto"},{value:"daily"},{value:"dark",disabled:true}]};
  const context=vm.createContext({localStorage:{setItem:(...args)=>store.set(...args)}, $:()=>select});
  vm.runInContext(slice("const expeditionRecommendationPreference", "let expeditionExcluded"),context);
  vm.runInContext('setExpeditionRecommendation("daily"); setExpeditionRecommendation("dark"); setExpeditionRecommendation("old");',context);
  assert.equal(select.value,"daily");
  assert.equal(store.get("pokecatch-guide.expedition-recommendation"),"daily");
});

test("two departures with the same theme share the expensive verified shortlist", () => {
  const result = vm.runInContext(`(() => {
    const original = slotTeamsTask;
    const calls = [];
    slotTeamsTask = function*(request, ...args) {
      calls.push(request.theme);
      return yield* original(request, ...args);
    };
    try {
      const theme = Object.keys(themes)[0];
      const candidates = [3,6,9,76,130,25].map(id=>({...expeditionBaselineMon(id),rosterIndex:id,expedition:true}));
      const result = pkcDrainTask(dailyExpeditionPlanTask({
        kind:"expedition-daily", candidates, bays:[{bay:0,busy:false,theme},{bay:1,busy:false,theme}],
        remaining:2, dexEnd:151, undergroundBest:1, verifiedSearch:true,
        excludedThemes:Object.keys(themes).slice(1), auditPaths:()=>[],
      },false));
      return {calls,plans:result.plans};
    } finally { slotTeamsTask = original; }
  })()`, context);
  assert.equal(result.calls.length,1,"one independent deep search per theme, not per bay");
  assert.ok(result.plans.length > 0);
});
