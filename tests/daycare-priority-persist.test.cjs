// 키우미집 육성 패널의 우선 육성(priority training) 선택 유지 회귀 테스트.
// - 토글 즉시 localStorage에 저장, 새 모듈 로드(팝업 재오픈) 후에도 선택 유지
// - 깨진 저장값·저장소 오류는 무시하고 패널은 그대로 동작
// - 즐겨찾기 목록에서 빠진 uid는 렌더 중 정리(prune)되고 저장소에서도 제거
// - 저장 목록 길이 상한
const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const {createDocument} = require("./helpers/mini-dom.cjs");

const root = path.join(__dirname, "..");
const read = rel => fs.readFileSync(path.join(root, rel), "utf8");
const STORAGE_KEY = "pokecatch-guide.daycare-priority-uids.v1";

function kalosSave(overrides = {}) {
  const save = {
    adv: {unlocked: 100, badges: ["a", "b", "c", "d", "e", "f", "g", "h"]},
    items: {"exp-candy-big": 10, "exp-candy-xl": 2, "rare-candy": 3, "exp-candy-m": 1, "exp-candy-s": 4},
    money: 500000,
    team: ["t1"],
    buddy: {uid: "t1", ko: 2},
    mons: [
      {uid: "t1", id: 25, level: 50, xp: 0, shiny: false, rank: 0, fav: true, reg: "kalos"},
      {uid: "p1", id: 26, level: 100, xp: 0, shiny: true, rank: 0, fav: false, reg: "kalos"},
      {uid: "p2", id: 172, level: 20, xp: 0, shiny: false, rank: 1, fav: false, reg: "kalos"},
      {uid: "f2", id: 25, level: 30, xp: 0, shiny: false, rank: 0, fav: true, reg: "kalos"},
    ],
    pension: {mons: [], open: {slots: 4}},
    under: {slots: []},
  };
  return JSON.parse(JSON.stringify({...save, ...overrides}));
}

function createStorage(initial = {}) {
  const store = new Map(Object.entries(initial));
  return {
    store,
    getItem: key => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => { store.set(key, String(value)); },
    removeItem: key => { store.delete(key); },
  };
}

function createDoc() {
  const doc = createDocument(`
    <section id="panel-meter"><details id="daycare-xp" open>
      <input id="daycare-adventure-xp" type="number" value="800">
      <div id="daycare-xp-body"></div>
    </details></section>
  `);
  doc.getElementById("daycare-adventure-xp").value = "800";
  return doc;
}

function loadPanel({document: doc = createDoc(), localStorage: storage} = {}) {
  const context = vm.createContext({
    console, JSON, Math, Date, Intl, Number, String, Array, Object, Set, Map, RegExp, Error, Boolean,
    document: doc,
    ...(storage === undefined ? {} : {localStorage: storage}),
  });
  for (const name of ["pokemon-icon-data.js", "dex-species-data.js", "shiny-trade-data.js", "team-xp-progress.js", "daycare-xp.js", "daycare-xp-panel.js"]) {
    vm.runInContext(read("extension/" + name), context, {filename: name});
  }
  return context;
}

function render(panel, save = kalosSave()) {
  panel.__save = save;
  return vm.runInContext(`renderDaycareXp(daycareSnapshotFromSave(__save, 1000), {document})`, panel);
}

function tile(doc, uid) {
  return doc.getElementById("daycare-target-picker").querySelector(`[data-daycare-uid="${uid}"]`);
}

function storedUids(storage) {
  const raw = storage.getItem(STORAGE_KEY);
  return raw == null ? null : JSON.parse(raw);
}

test("우선 육성 토글은 즉시 localStorage에 저장되고, 해제하면 저장소에서도 빠진다", () => {
  const doc = createDoc();
  const storage = createStorage();
  const panel = loadPanel({document: doc, localStorage: storage});
  render(panel);
  assert.equal(tile(doc, "t1").getAttribute("aria-pressed"), "false");
  assert.equal(storedUids(storage), null, "선택 전에는 저장값이 없다");
  tile(doc, "t1").click();
  assert.equal(tile(doc, "t1").getAttribute("aria-pressed"), "true");
  assert.deepEqual(storedUids(storage), ["t1"]);
  tile(doc, "t1").click();
  assert.equal(tile(doc, "t1").getAttribute("aria-pressed"), "false");
  assert.deepEqual(storedUids(storage), []);
});

test("새로 모듈을 불러(팝업을 껐다 켜거나 새로고침)도 저장된 우선 육성 선택이 유지된다", () => {
  const storage = createStorage();
  const firstDoc = createDoc();
  const first = loadPanel({document: firstDoc, localStorage: storage});
  render(first);
  tile(firstDoc, "t1").click();
  assert.deepEqual(storedUids(storage), ["t1"]);

  const secondDoc = createDoc();
  const second = loadPanel({document: secondDoc, localStorage: storage});
  assert.equal(vm.runInContext("daycarePriorityUids.has('t1')", second), true, "모듈 로드 시 저장소에서 복원");
  render(second);
  assert.equal(tile(secondDoc, "t1").getAttribute("aria-pressed"), "true");
  assert.match(secondDoc.getElementById("daycare-xp-plan").textContent, /우선 육성 계획/);
  assert.match(secondDoc.getElementById("daycare-xp-body").textContent, /우선 육성 1마리/);
});

test("깨진 저장값(파싱 실패·비배열·비문자열 항목)은 안전하게 버린다", () => {
  for (const raw of ["{broken", "null", "123", "\"t1\"", "{\"t1\":true}", "true"]) {
    const storage = createStorage({[STORAGE_KEY]: raw});
    const doc = createDoc();
    const panel = loadPanel({document: doc, localStorage: storage});
    assert.equal(vm.runInContext("daycarePriorityUids.size", panel), 0, raw);
    render(panel);
    assert.equal(tile(doc, "t1").getAttribute("aria-pressed"), "false", raw);
  }
  // 배열이어도 문자열이 아닌 항목은 버리고 문자열만 남긴다
  const mixed = createStorage({[STORAGE_KEY]: JSON.stringify(["t1", 1, null, {}, true, "", "f2"])});
  const doc = createDoc();
  const panel = loadPanel({document: doc, localStorage: mixed});
  assert.deepEqual(JSON.parse(vm.runInContext("JSON.stringify([...daycarePriorityUids])", panel)), ["t1", "f2"]);
  render(panel);
  assert.equal(tile(doc, "t1").getAttribute("aria-pressed"), "true");
  assert.equal(tile(doc, "f2").getAttribute("aria-pressed"), "true");
});

test("localStorage를 쓸 수 없거나 오류가 나도 패널은 그대로 동작한다", () => {
  // 저장소 자체가 없는 환경
  const noStorageDoc = createDoc();
  const noStorage = loadPanel({document: noStorageDoc});
  render(noStorage);
  tile(noStorageDoc, "t1").click();
  assert.equal(tile(noStorageDoc, "t1").getAttribute("aria-pressed"), "true");

  // 읽기·쓰기가 모두 막힌 저장소
  const blocked = {
    getItem: () => { throw new Error("SecurityError"); },
    setItem: () => { throw new Error("QuotaExceededError"); },
  };
  const blockedDoc = createDoc();
  const blockedPanel = loadPanel({document: blockedDoc, localStorage: blocked});
  assert.equal(vm.runInContext("daycarePriorityUids.size", blockedPanel), 0);
  render(blockedPanel);
  tile(blockedDoc, "t1").click();
  assert.equal(tile(blockedDoc, "t1").getAttribute("aria-pressed"), "true");
  assert.match(blockedDoc.getElementById("daycare-xp-plan").textContent, /우선 육성 계획/);
  tile(blockedDoc, "t1").click();
  assert.equal(tile(blockedDoc, "t1").getAttribute("aria-pressed"), "false");
});

test("즐겨찾기에서 빠진 uid는 렌더 중 정리되고 저장소에서도 제거된다", () => {
  const storage = createStorage({[STORAGE_KEY]: JSON.stringify(["t1", "f2", "ghost", "p1"])});
  const doc = createDoc();
  const panel = loadPanel({document: doc, localStorage: storage});
  // f2는 즐겨찾기 해제, p1은 Lv.100(즐겨찾기 육성 대상 아님), ghost는 저장소에만 남은 유령
  const save = kalosSave();
  save.mons.find(mon => mon.uid === "f2").fav = false;
  save.mons.find(mon => mon.uid === "p1").fav = true;
  render(panel, save);
  assert.deepEqual(JSON.parse(vm.runInContext("JSON.stringify([...daycarePriorityUids])", panel)), ["t1"]);
  assert.deepEqual(storedUids(storage), ["t1"]);
  assert.equal(tile(doc, "t1").getAttribute("aria-pressed"), "true");
  assert.equal(tile(doc, "f2"), null, "즐겨찾기가 아니면 목록에서 빠진다");
});

test("저장 목록은 길이 상한을 넘지 않는다", () => {
  const many = Array.from({length: 600}, (_, index) => "u" + index);
  const storage = createStorage({[STORAGE_KEY]: JSON.stringify(many)});
  const panel = loadPanel({localStorage: storage});
  const limit = vm.runInContext("daycarePriorityStorageLimit", panel);
  assert.equal(limit, 500);
  assert.equal(vm.runInContext("daycarePriorityUids.size", panel), limit);
  assert.equal(vm.runInContext("daycarePriorityUids.has('u0')", panel), true);
  assert.equal(vm.runInContext("daycarePriorityUids.has('u499')", panel), true);
  assert.equal(vm.runInContext("daycarePriorityUids.has('u500')", panel), false);
  // 가득 찬 상태에서 새 uid를 토글해도 저장 길이는 상한 이하
  vm.runInContext("daycarePriorityUids.add('extra'); saveDaycarePriorityUids()", panel);
  assert.equal(storedUids(storage).length, limit);
});

test("두 패널에서 기존 우선 육성 선택을 덮어쓰지 않는다", () => {
  const storage = createStorage();
  const firstDoc = createDoc(), secondDoc = createDoc();
  const first = loadPanel({document:firstDoc, localStorage:storage});
  const second = loadPanel({document:secondDoc, localStorage:storage});
  render(first);
  render(second);
  tile(firstDoc, "t1").click();
  tile(secondDoc, "f2").click();
  assert.deepEqual(storedUids(storage), ["t1", "f2"]);
  render(first);
  assert.equal(tile(firstDoc, "f2").getAttribute("aria-pressed"), "true");
});
