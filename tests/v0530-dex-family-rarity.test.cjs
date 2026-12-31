const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const {createDocument} = require("./helpers/mini-dom.cjs");
const root = path.join(__dirname, "..");
const read = name => fs.readFileSync(path.join(root, name), "utf8");
const ui = read("extension/dex-view.js");
const css = read("extension/popup.css");
const safari = read("downloads/pokecatch-guide-safari.user.js");
const LABELS = ["흔함", "조금 드묾", "드묾", "전설", "유일", "지존"];
const FAMILY_BLOCK = source => source.slice(source.indexOf("function dexFamilyStatus("), source.indexOf("function setupDexView("));
const RENDER_FAMILY_BLOCK = source => source.slice(source.indexOf("  function renderFamily() {"), source.indexOf("  function openFamily("));

function familyHarness({gameData, filters, data, target, tradeData = {evolutions: {}, oneOnly: [], quests: []}}) {
  const doc = createDocument("<h3 id=\"dex-family-title\"></h3><div id=\"dex-family-content\" class=\"dex-family-content\"></div>");
  const ctx = vm.createContext({
    document: doc, Map, Set,
    gameData, pokecatchDexFilters: filters, shinyTradeData: tradeData, labels: LABELS,
    baseOf: filters.baseOf, familyOf: filters.familyOf,
    familyTitle: doc.getElementById("dex-family-title"),
    familyContent: doc.getElementById("dex-family-content"),
    searchUrl: "https://example.test/",
    pokemonIcons: {icon: () => null},
    shinyTradePanel: {setTarget() {}},
    activateTab() {}, closeFamily() {}, setGuideTab() {},
  });
  vm.runInContext(read("extension/shiny-dex-data.js"), ctx);
  vm.runInContext(`let familyTarget = ${target}; let familySignature = null; const data = ${JSON.stringify(data)};`, ctx);
  vm.runInContext(FAMILY_BLOCK(ui), ctx);
  vm.runInContext(RENDER_FAMILY_BLOCK(ui), ctx);
  return {ctx, doc};
}

function realHarness(data, target) {
  const doc = createDocument("<h3 id=\"dex-family-title\"></h3><div id=\"dex-family-content\" class=\"dex-family-content\"></div>");
  const ctx = vm.createContext({
    document: doc, Map, Set,
    familyTitle: doc.getElementById("dex-family-title"),
    familyContent: doc.getElementById("dex-family-content"),
    searchUrl: "https://example.test/",
    pokemonIcons: {icon: () => null},
    shinyTradePanel: {setTarget() {}},
    activateTab() {}, closeFamily() {}, setGuideTab() {},
  });
  vm.runInContext(read("extension/dex-species-data.js"), ctx);
  vm.runInContext(read("extension/shiny-dex-data.js"), ctx);
  vm.runInContext(read("extension/shiny-trade-data.js"), ctx);
  vm.runInContext(read("extension/game-data.js"), ctx);
  vm.runInContext(`
    const baseOf = (id) => dexSpeciesData.formBase[id] ?? id;
    const familyOf = (id) => dexSpeciesData.family[baseOf(id)] ?? baseOf(id);
    const labels = ["흔함", "조금 드묾", "드묾", "전설", "유일", "지존"];
    globalThis.pokecatchDexFilters = {rarity: shinyTradeData.rarity, baseOf, familyOf, shinyUnavailable: new Set(dexSpeciesData.noShiny)};
    globalThis.pokemonIcons = {icon: () => null};
    let familyTarget = ${target}; let familySignature = null;
    const data = ${JSON.stringify(data)};
  `, ctx);
  vm.runInContext(FAMILY_BLOCK(ui), ctx);
  vm.runInContext(RENDER_FAMILY_BLOCK(ui), ctx);
  return {ctx, doc};
}

function contrast(a, b) {
  const lum = hex => {
    const [r, g, bl] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map(c => c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const syntheticSpecies = Array.from({length: 9}, (_, i) => i + 1);
function synthetic(gameData, rarityBy) {
  return familyHarness({
    gameData: {dex: Object.fromEntries(syntheticSpecies.map(id => [id, {name: "포켓몬" + id}]))},
    filters: {
      rarity: rarityBy,
      baseOf: id => id,
      familyOf: () => 1,
      shinyUnavailable: new Set(),
    },
    data: {dexEnd: 721, registeredDex: syntheticSpecies, registeredShinyDex: [], ownedDex: []},
    target: 1,
  });
}

test("dexFamilyStatus returns a normalized rarity grade without changing trade eligibility", () => {
  const ctx = vm.createContext({
    gameData: {dex: {43: {name: "뚜벅쵸"}, 44: {name: "냄새꼬"}, 45: {name: "라플레시아"}, 46: {name: "파라스"}, 47: {name: "파라섹트"}, 150: {name: "뮤츠", legendary: true}}},
    Map, Set,
  });
  vm.runInContext(read("extension/shiny-dex-data.js"), ctx);
  vm.runInContext('globalThis.pokecatchDexFilters = {baseOf:id=>id,familyOf:id=>id===150?150:43,rarity:{43:0,44:1,45:2,46:3,150:3,47:6},shinyUnavailable:new Set()}; const shinyTradeData={evolutions:{43:[{to:44}],44:[{to:45}]}};', ctx);
  vm.runInContext(FAMILY_BLOCK(ui) + "\nthis.f = dexFamilyStatus;", ctx);
  const rows = JSON.parse(JSON.stringify(ctx.f({dexEnd: 721, registeredDex: [43, 45], registeredShinyDex: [43], ownedDex: []}, 45)));
  assert.deepEqual(rows.map(r => [r.id, r.grade]), [[43, 0], [44, 1], [45, 2], [46, 3], [47, undefined]]);
  const legend = JSON.parse(JSON.stringify(ctx.f({dexEnd: 721, registeredDex: [], registeredShinyDex: [], ownedDex: []}, 150)));
  assert.deepEqual(legend.map(r => [r.id, r.grade, r.trade]), [[150, 3, false]]);
  // 등급 0~2만 교환 목표가 되고, 등급 없음·초과는 교환 대상이 아니다.
  const byId = Object.fromEntries(rows.map(r => [r.id, r]));
  assert.equal(byId[44].trade, true);
  assert.equal(byId[46].trade, false);
  assert.equal(byId[47].trade, false);
  // 문자열·음수·소수처럼 정수가 아닌 값은 등급을 알 수 없는 것으로 본다.
  vm.runInContext('globalThis.pokecatchDexFilters.rarity = {43:"1",44:2.5,45:-1,150:5,46:4,47:7};', ctx);
  const weird = JSON.parse(JSON.stringify(ctx.f({dexEnd: 721, registeredDex: [], registeredShinyDex: [], ownedDex: []}, 45)));
  assert.deepEqual(Object.fromEntries(weird.map(r => [r.id, r.grade])), {43: undefined, 44: undefined, 45: undefined, 46: 4, 47: undefined});
  assert.equal(JSON.parse(JSON.stringify(ctx.f({dexEnd: 721, registeredDex: [], registeredShinyDex: [], ownedDex: []}, 150)))[0].grade, 5);
});

test("Eleki family cards show the 드묾 rarity badge right after the name", () => {
  const {ctx, doc} = realHarness({dexEnd: 721, registeredDex: [125, 239, 466], registeredShinyDex: [239], ownedDex: [{id: 239, quantity: 1, shiny: 0}]}, 239);
  ctx.renderFamily();
  const cards = [...doc.querySelectorAll(".dex-family-card")];
  assert.deepEqual(cards.map(card => card.children[1].textContent), ["에레브", "에레키드", "에레키블"]);
  assert.deepEqual(cards.map(card => card.dataset.rarity), ["2", "2", "2"]);
  for (const card of cards) {
    const badge = card.children[2];
    assert.equal(badge.tagName, "SMALL");
    assert.equal(badge.className, "dex-family-rarity");
    assert.equal(badge.dataset.rarity, "2");
    assert.equal(badge.textContent, "드묾");
    // 기존 카드 구조(번호 · 이름 · 등급 · 일반 등록 · 이로치 · 보유)를 유지한다.
    assert.equal(card.children[0].textContent, "No." + String(card === cards[0] ? 125 : card === cards[1] ? 239 : 466).padStart(3, "0"));
    assert.match(card.children[3].textContent, /^일반 (등록|미등록)/);
    assert.equal(card.children[4].className, "dex-family-shiny");
    assert.match(card.children[5].textContent, /^보유 \d+ · ✦ \d+$/);
  }
  assert.equal(cards[1].dataset.selected, "true");
  assert.equal(cards[1].dataset.registered, "yes");
  assert.equal(cards[0].children.at(-1).tagName, "BUTTON");
  assert.equal(cards[0].children.at(-1).textContent, "교환 목표");
  assert.equal(doc.getElementById("dex-family-title").textContent, "에레키드 계열");
});

test("all six rarity grades render distinct labels, data-rarity attributes and keep lock/method rows", () => {
  const {ctx, doc} = synthetic(null, {1: 0, 2: 1, 3: 2, 4: 3, 5: 4, 6: 5});
  ctx.renderFamily();
  const cards = [...doc.querySelectorAll(".dex-family-card")];
  assert.equal(cards.length, 9);
  assert.deepEqual(cards.slice(0, 6).map(card => card.children[2].textContent), LABELS);
  assert.deepEqual(cards.slice(0, 6).map(card => card.children[2].dataset.rarity), ["0", "1", "2", "3", "4", "5"]);
  assert.deepEqual(cards.slice(0, 6).map(card => card.dataset.rarity), ["0", "1", "2", "3", "4", "5"]);
  assert.ok(cards.slice(0, 6).every(card => card.children[2].className === "dex-family-rarity"));
  // 등급이 없는 행은 badge가 있되 unknown으로 표시한다(목록 카드의 unknown 처리와 동일).
  for (const card of cards.slice(6)) {
    assert.equal(card.dataset.rarity, "unknown");
    assert.equal(card.children[2].dataset.rarity, "unknown");
    assert.equal(card.children[2].textContent, "등급 확인 필요");
  }
  // 잠금·진화 경로 행에서도 배지 다음에 기존 요소가 붙는다.
  const locked = realHarness({dexEnd: 100, registeredDex: [], registeredShinyDex: [], ownedDex: []}, 239);
  locked.ctx.renderFamily();
  const lockedCards = [...locked.doc.querySelectorAll(".dex-family-card")];
  assert.ok(lockedCards.every(card => card.children[2].className === "dex-family-rarity"));
  assert.ok(lockedCards.every(card => card.children.some(child => child.textContent === "지역 미해금")));
  assert.ok(lockedCards.every(card => card.children.at(-1).textContent === "지역 미해금"));
});

test("out-of-range and non-integer rarity marks the family card as 등급 확인 필요", () => {
  const {ctx, doc} = synthetic(null, {1: 0, 2: 6, 3: -1, 4: "2", 5: 1.5});
  ctx.renderFamily();
  const cards = [...doc.querySelectorAll(".dex-family-card")];
  assert.equal(cards[0].children[2].textContent, "흔함");
  assert.equal(cards[0].dataset.rarity, "0");
  for (const card of cards.slice(1)) {
    assert.equal(card.dataset.rarity, "unknown");
    assert.equal(card.children[2].dataset.rarity, "unknown");
    assert.equal(card.children[2].textContent, "등급 확인 필요");
  }
  // 목록 카드와 같은 라벨 목록을 쓴다.
  assert.ok(ui.includes('const labels = ["흔함", "조금 드묾", "드묾", "전설", "유일", "지존"];'));
  assert.ok(ui.includes("labels[row.grade]"));
});

test("family rarity badge CSS defines six graded colors and stays in the shared Chrome/Safari block", () => {
  const palette = ["#687382", "#5888b0", "#906bb4", "#b18a45", "#50a38b", "#b96577"];
  for (let grade = 0; grade <= 5; grade++) {
    const rule = css.match(new RegExp(`\\.dex-family-rarity\\[data-rarity="${grade}"\\] \\{([^}]*)\\}`));
    assert.ok(rule, "missing grade rule " + grade);
    assert.ok(rule[1].includes(palette[grade]), "palette border for grade " + grade);
    const bg = rule[1].match(/--dex-family-rarity-bg: (#[0-9a-f]{6})/)[1];
    const ink = rule[1].match(/--dex-family-rarity-ink: (#[0-9a-f]{6})/)[1];
    assert.ok(contrast(ink, bg) >= 4.5, `grade ${grade} contrast ${contrast(ink, bg).toFixed(2)}`);
  }
  assert.match(css, /\.dex-family-card \.dex-family-rarity \{[^}]*border-radius: 999px[^}]*\}/);
  assert.match(css, /\.dex-family-rarity\[data-rarity="unknown"\] \{/);

  const start = safari.lastIndexOf("mountSafariGuide({markup:");
  const embedded = JSON.parse(safari.slice(start).match(/, css: ("(?:[^"\\]|\\.)*"), assets:/)[1]);
  const blockStart = css.indexOf(".dex-family-card .dex-family-rarity {");
  const blockEnd = css.indexOf("\n.dex-family-location {", blockStart);
  const block = css.slice(blockStart, blockEnd);
  assert.ok(block.includes('data-rarity="5"'));
  assert.ok(embedded.includes(block), "Safari embedded CSS is out of sync");
  const sharedStart = css.indexOf("/* v0.5.1 compact district bonus");
  const sharedEnd = css.indexOf("/* Chrome desktop:");
  assert.ok(embedded.includes(css.slice(sharedStart, sharedEnd).trim()));
});

test("Safari userscript carries the same family rarity renderer and status code", () => {
  assert.equal(FAMILY_BLOCK(ui), FAMILY_BLOCK(safari));
  assert.equal(RENDER_FAMILY_BLOCK(ui), RENDER_FAMILY_BLOCK(safari));
  assert.ok(FAMILY_BLOCK(safari).includes("grade"));
  assert.ok(RENDER_FAMILY_BLOCK(safari).includes('badge.className = "dex-family-rarity"'));
  assert.ok(RENDER_FAMILY_BLOCK(safari).includes("등급 확인 필요"));
  // Safari 임베드에도 등급 배지가 실제로 렌더된다.
  const doc = createDocument("<h3 id=\"dex-family-title\"></h3><div id=\"dex-family-content\" class=\"dex-family-content\"></div>");
  const ctx = vm.createContext({
    document: doc, Map, Set,
    gameData: {dex: {1: {name: "이상해씨"}, 2: {name: "이상해풀"}, 3: {name: "이상해꽃"}}},
    pokecatchDexFilters: {rarity: {1: 0, 2: 3, 3: 5}, baseOf: id => id, familyOf: () => 1, shinyUnavailable: new Set()},
    shinyTradeData: {evolutions: {1: [{to: 2}], 2: [{to: 3}]}, oneOnly: [], quests: []},
    labels: LABELS,
    baseOf: id => id, familyOf: () => 1,
    familyTitle: doc.getElementById("dex-family-title"),
    familyContent: doc.getElementById("dex-family-content"),
    searchUrl: "https://example.test/",
    pokemonIcons: {icon: () => null},
    shinyTradePanel: {setTarget() {}}, activateTab() {}, closeFamily() {}, setGuideTab() {},
  });
  vm.runInContext(read("extension/shiny-dex-data.js"), ctx);
  vm.runInContext(`let familyTarget = 1; let familySignature = null; const data = {"dexEnd":721,"registeredDex":[],"registeredShinyDex":[],"ownedDex":[]};`, ctx);
  vm.runInContext(FAMILY_BLOCK(safari), ctx);
  vm.runInContext(RENDER_FAMILY_BLOCK(safari), ctx);
  ctx.renderFamily();
  const cards = [...doc.querySelectorAll(".dex-family-card")];
  assert.deepEqual(cards.map(card => card.children[2].textContent), ["흔함", "전설", "지존"]);
  assert.deepEqual(cards.map(card => card.dataset.rarity), ["0", "3", "5"]);
});
