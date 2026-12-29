// v0.4.118 후속: 지하통로 원석 기댓값 표에 지존의 원석(geode tier 4 / key "mega") 추가.
// 게임 클라이언트 v0.6.354(app.a1d85fb417.js, BUILD 94ea9c5723)의 UNDERGROUND.LOOT와
// 드롭 필터 Ct(), 정산 Ge()를 기준으로 기대값·해금 조건·층 경계·lootBonus·표시를 검증한다.
const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");

const root = path.join(__dirname, "..");
const plain = value => JSON.parse(JSON.stringify(value));

// ---------- 게임 번들에서 대조한 값 (v0.6.354) ----------
// UNDERGROUND.LOOT.ITEMS geode4: kind "geode", tier 4, guard:true, w:[0,0,0,0,0,.1,.3]
// BANDS [1,25,50,75,100,150,200], WALL_ROLLS 2, GUARD_ROLLS 2, LOOT_MULT 1.2,
// GUARD_MULT 3, MONEY [..,1000,1000], SHARDS [..,2,2]
const GUARD_OTHERS = [43, 50.3, 59.15, 54.6, 77.2, 77.7, 77.7];
const WALL_OTHERS = [820, 785, 750, 729.5, 673, 637, 637];
const PLATES = [0, .15, .6, .6, 1.2, 1.2, 1.2];
const GEODES = [
  [3.2, 2.8, 2, 2, 1, 1, 1],
  [.6, 2, 2.8, 3.2, 2.8, 2.8, 2.8],
  [0, 0, 1, 1.6, 2.8, 3.4, 3.4],
  [0, 0, 0, 0, .9, 2.4, 2.4],
  [0, 0, 0, 0, 0, .1, .3],
];
const POOLS = band => {
  const geodes = GEODES.map(row => row[band]);
  const guard = geodes.reduce((sum, weight) => sum + weight, GUARD_OTHERS[band]);
  return {geodes, guard, wall: guard + WALL_OTHERS[band]};
};
const close = (actual, expected, label) =>
  assert.ok(Math.abs(actual - expected) < 1e-12, `${label}: ${actual} !== ${expected}`);

// ---------- 엔진 ----------
const lootSrc = fs.readFileSync(path.join(root, "extension/expedition-loot.js"), "utf8");
const loot = vm.runInContext(lootSrc + `
  ({expeditionLootTotals, expeditionLootForecast, averageExpeditionLoot})
`, vm.createContext({console}), {filename: "expedition-loot.js"});

test("지존의 원석(geode4): 150층 미만 0, 150~199층 가중치 0.1, 200층 이상 0.3 — 게임 UNDERGROUND.LOOT 그대로", () => {
  const totals = plain(loot.expeditionLootTotals(false));
  assert.equal(totals.length, 1001);
  assert.equal(totals[149].mega, 0);
  assert.equal(totals[100].mega, 0);
  assert.deepEqual(totals[0], {uncommon: 0, rare: 0, legendary: 0, mega: 0});

  const band5 = POOLS(5); // 150~199층: 사다리꼴? no — w = 0.1
  const band6 = POOLS(6); // 200층 이상: w = 0.3
  const baseRolls = 2 * 1.2; // WALL_ROLLS × LOOT_MULT (기대 드롭 수 = 1 + (1.2-1) = 1.2배)
  // 150층은 10층마다 오는 수호자 층(GUARD_ROLLS 2회)까지 더해진다.
  close(totals[150].mega - totals[149].mega, baseRolls * (0.1 / band5.wall + 0.1 / band5.guard), "150층 증가분");
  close(totals[151].mega - totals[150].mega, baseRolls * (0.1 / band5.wall), "151층 증가분");
  close(totals[199].mega - totals[198].mega, baseRolls * (0.1 / band5.wall), "199층 증가분");
  close(totals[200].mega - totals[199].mega, baseRolls * (0.3 / band6.wall + 0.3 / band6.guard), "200층 경계 증가분");
  close(totals[201].mega - totals[200].mega, baseRolls * (0.3 / band6.wall), "201층 증가분");
  close(totals[250].mega, 0.13028671423625968, "250층 누적");
  // 기존 등급 수식은 그대로 (분모에 geode4 가중치가 이미 들어 있다)
  close(totals[250].legendary, 1.797065761927406, "250층 전설");
  close(totals[250].rare, 3.4343610149236556, "250층 드묾");
  close(totals[250].uncommon, 4.0496077206814265, "250층 조금 드묾");
});

test("지존의 원석: 플레이트가 켜지면 수호자 풀에 플레이트 가중치가 들어가 확률이 함께 낮아진다", () => {
  const off = plain(loot.expeditionLootTotals(false));
  const on = plain(loot.expeditionLootTotals(true));
  const band5Off = POOLS(5);
  const guardOn = band5Off.guard + PLATES[5];
  const wallOn = guardOn + WALL_OTHERS[5];
  // 프리즘 플레이트는 5번 밴드에서만 확률이 붙는다 (전설의 원석과 같은 풀을 나눠 쓴다)
  close(on[150].mega - on[149].mega, 2.4 * (0.1 / wallOn + 0.1 / guardOn), "150층(플레이트)");
  assert.ok(on[250].mega < off[250].mega, "플레이트 풀이 커지면 기존 기댓값이 낮아진다");
  close(off[150].mega - off[149].mega, 2.4 * (0.1 / band5Off.wall + 0.1 / band5Off.guard), "150층(플레이트 없음)");
});

test("해금 조건: 게임은 Mega.open()일 때만 geode4를 풀에 넣는다 — 잠기면 지존 0 + 분모에서도 빠진다", () => {
  assert.deepEqual(plain(loot.expeditionLootTotals(false)), plain(loot.expeditionLootTotals(false, true)),
    "기본값은 게임 라이브와 같은 해금 상태(Mega.open() = kalos 지역 공개·!wip → 모든 세이브 공통 true)");
  const enabled = plain(loot.expeditionLootTotals(false, true));
  const locked = plain(loot.expeditionLootTotals(false, false));
  // 150층 미만은 원래 가중치가 0이라 해금 여부와 무관하게 같다.
  assert.deepEqual(enabled[149], locked[149]);
  // 150층부터는 geode4 가 풀에서 빠져 지존 0, 나머지 원석의 확률은 분모가 줄어 아주 조금 올라간다.
  assert.equal(locked[150].mega, 0);
  assert.equal(locked[250].mega, 0);
  assert.ok(locked[150].legendary > enabled[150].legendary);
  assert.ok(locked[250].rare > enabled[250].rare);
  const p5 = POOLS(5);
  const lockedGuard = p5.guard - 0.1, lockedWall = lockedGuard + WALL_OTHERS[5];
  close(locked[150].legendary - locked[149].legendary, 2.4 * (2.4 / lockedWall + 2.4 / lockedGuard), "잠금 150층 전설");
  close(enabled[150].legendary - enabled[149].legendary, 2.4 * (2.4 / p5.wall + 2.4 / p5.guard), "해금 150층 전설");
});

test("expeditionLootForecast: 시작층 보정은 원석에 적용, 친구 대여 lootBonus 는 원석에 적용되지 않는다", () => {
  const totals = plain(loot.expeditionLootTotals(false));
  const single = plain(loot.expeditionLootForecast([150], [150], totals, 0));
  close(single[0].mega, totals[150].mega * 1.3, "150층 출발 보정 ×1.3");
  assert.equal(single[0].from, 150);
  // 게임 Ge(): fb 는 money/shards/items 에만 곱하고 geodes 배열은 그대로 복사한다.
  const withBonus = plain(loot.expeditionLootForecast([250], [1, 150], totals, 0.15));
  const withoutBonus = plain(loot.expeditionLootForecast([250], [1, 150], totals, 0));
  assert.deepEqual(withBonus, withoutBonus, "대여 보너스로 원석 기댓값이 바뀌지 않는다");
  assert.ok(withBonus[0].mega > 0);
  // 1층 출발은 누적합 그대로, 150층 출발은 150층 미만을 빼고 보정한다.
  close(withBonus[0].mega, totals[250].mega, "1층 출발");
  close(withBonus[1].mega, (totals[250].mega - totals[149].mega) * 1.3, "150층 출발");
  // 2회 표본([150, 250]) 평균은 두 산행 기대값의 평균이다.
  const mixed = plain(loot.expeditionLootForecast([150, 250], [1], totals, 0));
  close(mixed[0].mega, (totals[150].mega + totals[250].mega) / 2, "2회 표본 평균");
  // 표본 수로 나눈 평균: 같은 150층으로 2회 끝난 표본의 합 ÷ 2 = 1회 기대값
  const averaged = plain(loot.expeditionLootForecast([150, 150], [150], totals, 0));
  close(averaged[0].mega, totals[150].mega * 1.3, "2회 평균");
  // 150층 미만에서 끝난 산행은 0
  assert.equal(plain(loot.expeditionLootForecast([149], [1], totals, 0))[0].mega, 0);
  assert.equal(plain(loot.expeditionLootForecast([100, 149], [1], totals, 0))[0].mega, 0);
});

test("averageExpeditionLoot: 알 수 없는 테마 평균에도 mega 를 포함한다", () => {
  const a = [{from: 1, uncommon: .2, rare: .4, legendary: .6, mega: .1}];
  const b = [{from: 1, uncommon: .4, rare: .2, legendary: .2, mega: .3}];
  const [row] = plain(loot.averageExpeditionLoot([a, b]));
  close(row.mega, 0.2, "mega 평균");
  close(row.legendary, 0.4, "legendary 평균");
  close(row.uncommon, 0.3, "uncommon 평균");
  // 예전 계산 결과(mega 키 없음)도 0으로 처리한다
  const [legacy] = plain(loot.averageExpeditionLoot([[{from: 1, uncommon: .2, rare: .4, legendary: .6}]]));
  assert.equal(legacy.mega, 0);
});

// ---------- 표 렌더링 (simulation-popup.js 의 renderExpeditionLoot 그대로 실행) ----------
const popupSrc = fs.readFileSync(path.join(root, "extension/simulation-popup.js"), "utf8");
const start = popupSrc.indexOf("function expeditionLootCount(");
const end = popupSrc.indexOf("function renderExpeditionOrderComparison(");
assert.ok(start > 0 && end > start, "renderExpeditionLoot 구간을 찾지 못했습니다");
const renderSrc = popupSrc.slice(start, end);

function renderTable(forecasts) {
  const script = `
    const lines = [];
    const simulationLine = (parent, text) => lines.push(text);
    const battleTime = seconds => seconds + "초";
    ${renderSrc}
    const parent = el("div");
    renderExpeditionLoot(parent, FORECASTS);
    const readTable = region => {
      const table = region.children[0];
      const head = table.children[0].children[0].children.map(c => ({text: c.textContent, title: c.title ?? null}));
      const rows = table.children[1].children.map(r => r.children.map(c => ({
        text: c.textContent, className: c.className ?? "", title: c.title ?? ""})));
      return {aria: table.attrs["aria-label"], head, rows};
    };
    const region = parent.children[0];
    const detail = parent.children[1];
    const detailRegion = detail.children[1];
    globalThis.__rendered = {...readTable(region), lines, regionClass: region.className,
      detailTag: detail.tagName, detailSummary: detail.children[0].textContent, detail: readTable(detailRegion)};
  `;
  const context = vm.createContext({
    console,
    FORECASTS: forecasts,
    document: {
      createElement(tag) { return makeEl(tag); },
      createTextNode(text) { return {nodeType: 3, textContent: text}; },
    },
  });
  context.el = tag => makeEl(tag);
  function makeEl(tag) {
    const node = {
      nodeType: 1, tagName: tag.toUpperCase(), children: [], attrs: {}, className: "", textContent: "", title: "",
      scope: "", type: "",
      setAttribute(key, value) { this.attrs[key] = String(value); },
      append(...nodes) { this.children.push(...nodes); },
      appendChild(node) { this.children.push(node); return node; },
      insertRow() { const row = makeEl("tr"); this.children.push(row); return row; },
      insertCell() { const cell = makeEl("td"); this.children.push(cell); return cell; },
      createTHead() { const head = makeEl("thead"); this.children.push(head); return head; },
      createTBody() { const body = makeEl("tbody"); this.children.push(body); return body; },
    };
    return node;
  }
  vm.runInContext(script, context, {filename: "renderExpeditionLoot"});
  return plain(context.__rendered);
}

test("원석 표 헤더: 기본 요약은 조금 드묾을 숨긴 출발 | 드묾 | 전설 | 지존 (+ 예상 채굴), 전체 상세는 조금 드묾 포함 — 최고값 강조와 소수점 표시", () => {
  const withMining = renderTable([
    {from: 1, uncommon: 4.05, rare: 3.43, legendary: 1.8, mega: 0.13, miningMs: 45000},
    {from: 150, uncommon: 2.32, rare: 2.81, legendary: 1.99, mega: 0.17, miningMs: 15000},
    {from: 100, uncommon: 3.1, rare: 3, legendary: 1.5, mega: 0.004, miningMs: 30000},
  ]);
  assert.equal(withMining.aria, "출발층별 평균 원석과 예상 채굴 시간");
  assert.deepEqual(withMining.head.map(c => c.text), ["출발", "드묾", "전설", "지존", "예상 채굴"]);
  assert.equal(withMining.head[3].title, "지존의 원석");
  assert.deepEqual(withMining.rows.map(r => r.map(c => c.text)), [
    ["1층", "3.43개", "1.8개", "0.13개", "45초"],
    ["150층", "2.81개", "1.99개", "0.17개", "15초"],
    ["100층", "3개", "1.5개", "0.01개 미만", "30초"],
  ]);
  // 최고 기댓값 강조: 지존은 150층 행(0.17)만, 전설은 150층 행(1.99)만
  assert.equal(withMining.rows[1][3].className, "exp-loot-max mega");
  assert.equal(withMining.rows[1][3].title, "이 원석의 최고 기댓값");
  assert.equal(withMining.rows[0][3].className, "");
  assert.equal(withMining.rows[1][2].className, "exp-loot-max legendary");
  assert.equal(withMining.rows[1][2].title, "이 원석의 최고 기댓값");
  assert.equal(withMining.rows[2][3].className, "");
  assert.equal(withMining.lines.length, 1);
  assert.match(withMining.lines[0], /예상 채굴/);
  assert.match(withMining.lines[0], /검증 전/);
  // 접힌 전체 원석 상세에는 조금 드묾을 포함한 모든 등급이 그대로 보인다.
  assert.equal(withMining.detailTag, "DETAILS");
  assert.match(withMining.detailSummary, /전체 원석 상세/);
  assert.deepEqual(withMining.detail.head.map(c => c.text), ["출발", "조금 드묾", "드묾", "전설", "지존", "예상 채굴"]);
  assert.equal(withMining.detail.head[4].title, "지존의 원석");
  assert.deepEqual(withMining.detail.rows.map(r => r.map(c => c.text)), [
    ["1층", "4.05개", "3.43개", "1.8개", "0.13개", "45초"],
    ["150층", "2.32개", "2.81개", "1.99개", "0.17개", "15초"],
    ["100층", "3.1개", "3개", "1.5개", "0.01개 미만", "30초"],
  ]);
  assert.equal(withMining.detail.rows[1][4].className, "exp-loot-max mega");
  assert.equal(withMining.detail.rows[1][3].className, "exp-loot-max legendary");
});

test("원석 표: 예상 채굴이 없으면 기본 4열(조금 드묾 숨김), 상세는 5열, 지존이 전부 0이면 강조하지 않는다", () => {
  const table = renderTable([
    {from: 1, uncommon: 2, rare: 1, legendary: .3, mega: 0},
    {from: 150, uncommon: 1.5, rare: .9, legendary: .2, mega: 0},
  ]);
  assert.equal(table.aria, "출발층별 평균 원석 획득량");
  assert.deepEqual(table.head.map(c => c.text), ["출발", "드묾", "전설", "지존"]);
  assert.deepEqual(table.rows.map(r => r[3].text), ["0개", "0개"]);
  assert.deepEqual(table.rows.map(r => r[3].className), ["", ""]);
  assert.deepEqual(table.detail.head.map(c => c.text), ["출발", "조금 드묾", "드묾", "전설", "지존"]);
  assert.deepEqual(table.detail.rows.map(r => r[0].text), ["1층", "150층"]);
  assert.deepEqual(table.detail.rows.map(r => r[1].text), ["2개", "1.5개"]);
  assert.equal(table.lines.length, 0);
  // 지존만 값이 있는 경우: 지존 열만 강조된다
  const onlyMega = renderTable([{from: 150, uncommon: 0, rare: 0, legendary: 0, mega: .02}]);
  assert.equal(onlyMega.rows[0][3].className, "exp-loot-max mega");
  assert.deepEqual(onlyMega.rows[0].slice(1, 4).map(c => c.className), ["", "", "exp-loot-max mega"]);
  // 예전 계산 결과처럼 mega 키가 없어도 0으로 표시하고 예외가 나지 않는다
  const legacy = renderTable([{from: 1, uncommon: 1, rare: 1, legendary: 1}]);
  assert.equal(legacy.rows[0][3].text, "0개");
});

test("스타일·Safari 사본 동기화: 지존 최고값 강조 CSS 와 내장 엔진·UI", () => {
  const css = fs.readFileSync(path.join(root, "extension/popup.css"), "utf8");
  assert.match(css, /\.exp-loot-max\.mega\s*\{[^}]*background-clip:\s*text/);
  const safari = fs.readFileSync(path.join(root, "downloads/pokecatch-guide-safari.user.js"), "utf8");
  const engine = lootSrc.replace('"use strict";\n\n', "").trim();
  assert.ok(safari.includes(engine), "Safari 내장 expedition-loot 엔진이 일치하지 않습니다");
  assert.ok(safari.includes(`전체 원석 상세 (조금 드묾 포함)`), "Safari 내장 UI 라벨 누락");
  assert.ok(safari.includes(`{uncommon: "조금 드묾", rare: "드묾", legendary: "전설", mega: "지존"}`), "Safari 내장 등급 라벨 누락");
  assert.ok(safari.includes(popupSrc.slice(popupSrc.indexOf("function renderExpeditionLoot("), popupSrc.indexOf("function renderExpeditionOrderComparison("))), "Safari 내장 renderExpeditionLoot 불일치");
  assert.ok(safari.includes(`.exp-loot-max.mega { color: #c85bd6;`), "Safari 내장 CSS 누락");
});
