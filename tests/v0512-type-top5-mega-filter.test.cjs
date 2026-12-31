const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const {createDocument} = require("./helpers/mini-dom.cjs");
const root = path.join(__dirname, "..");
const {loadSiteIndexHtml} = require("./helpers/guide-board-content.cjs");
const index = loadSiteIndexHtml(); // index.html + content/guide-board.json 카드를 브라우저처럼 렌더한 HTML
const scriptSrc = fs.readFileSync(path.join(root, "type-top5.js"), "utf8");
const cssSrc = fs.readFileSync(path.join(root, "type-top5.css"), "utf8");

// v0.5.13: #guide-type-top5(18개 타입별 최강 딜러 TOP 5)에 메가 포함 | 메가 제외 토글을 추가.
// 메가 제외 = 번들 도감에서 mega 플래그가 참인 개체(메가진화 48종 + 원시회귀 2종 = 50종)를 후보에서 빼고
// 기존과 같은 공식으로 다시 매긴 18타입 × (전체/물리/특수) 카드 54장을 더했다.
// (v0.5.13 전설 제외 토글이 더해져 카드는 216장 — 이 테스트는 전설 포함 카드만 본다.)

function sliceDetails(html, startIdx) {
  let depth = 0;
  for (let i = startIdx; i < html.length;) {
    if (html.startsWith("<details", i)) { depth += 1; i += 8; }
    else if (html.startsWith("</details>", i)) {
      depth -= 1; i += 10;
      if (depth === 0) return html.slice(startIdx, i);
    } else i += 1;
  }
  throw new Error("unbalanced details");
}
function cardBlock(html, id) {
  const at = html.indexOf('id="' + id + '"');
  assert.ok(at > 0, "missing card: " + id);
  return sliceDetails(html, html.lastIndexOf("<details", at));
}

const TYPE_ORDER = ["normal", "fire", "water", "electric", "grass", "ice", "fighting", "poison", "ground",
  "flying", "psychic", "bug", "rock", "ghost", "dragon", "dark", "steel", "fairy"];
const MEGA_IDS = ["70031", "70061", "70062", "70091", "70151", "70181", "70651", "70801", "70941", "71151",
  "71271", "71301", "71421", "71501", "71502", "71811", "72081", "72121", "72141", "72291",
  "72481", "72541", "72571", "72601", "72821", "73021", "73031", "73061", "73081", "73101",
  "73191", "73231", "73341", "73541", "73591", "73621", "73731", "73761", "73801", "73811",
  "73821", "73831", "73841", "74281", "74451", "74481", "74601", "74751", "75311", "77191"];

const top5 = cardBlock(index, "guide-type-top5");
const article = (type, view, mega = "include", legend = "include") => {
  const at = top5.indexOf(`data-t5-type="${type}" data-t5-cat="${view}" data-t5-mega="${mega}" data-t5-legend="${legend}"`);
  assert.ok(at > 0, `missing card ${type}/${view}/${mega}/${legend}`);
  const start = top5.lastIndexOf("<article", at);
  return top5.slice(start, top5.indexOf("</article>", start) + 10);
};
const rowNames = (html, extra = false) => [...html.matchAll(/<li class="t5-row[^"]*"[^>]*data-q="([^"]*)"/g)]
  .filter((m) => m[0].includes("t5-row-extra") === extra)
  .map((m) => m[1].split(" ")[0]);

test("메가 포함 | 메가 제외 토글과 54장(18타입×3뷰) 추가 카드 구조", () => {
  assert.ok(top5.includes('data-t5-mega-filter="include" aria-pressed="true">메가 포함</button>'));
  assert.ok(top5.includes('data-t5-mega-filter="exclude" aria-pressed="false">메가 제외</button>'));
  assert.ok(top5.includes('aria-label="메가 폼 포함 여부"'));
  // 메가 제외 카드(전설 포함 기준)는 54장(18타입 × 전체/물리/특수)이고 기본 hidden
  const exclude = [...top5.matchAll(/<article class="t5-card" data-t5-type="([a-z]+)" data-t5-cat="(all|phys|spec)" data-t5-mega="exclude" data-t5-legend="include"/g)];
  assert.equal(exclude.length, 54);
  const keys = exclude.map((m) => m[1] + "/" + m[2]).sort();
  const expected = TYPE_ORDER.flatMap((t) => ["all", "phys", "spec"].map((v) => t + "/" + v)).sort();
  assert.deepEqual(keys, expected);
  for (const type of TYPE_ORDER) {
    for (const view of ["all", "phys", "spec"]) {
      const block = article(type, view, "exclude");
      assert.ok(/<article class="t5-card"[^>]*data-t5-mega="exclude"[^>]*hidden>/.test(block), `${type}/${view} exclude must start hidden`);
      // 메가 제외 후보가 7마리뿐인 격투 특수만 6~7위까지, 나머지는 8행
      const expectedRows = (type === "fighting" && view === "spec") ? 7 : 8;
      assert.equal((block.match(/<li class="t5-row/g) || []).length, expectedRows, `${type}/${view}/exclude rows`);
      assert.equal((block.match(/t5-row-extra/g) || []).length, expectedRows - 5, `${type}/${view}/exclude extra rows`);
      assert.ok(block.includes(`<details class="t5-more"><summary>6~${expectedRows}위</summary>`), `${type}/${view} more label`);
      if (view === "phys") assert.ok(!block.includes("<small>특공"), `${type}/phys/exclude must only list physical moves`);
      if (view === "spec") assert.ok(!/<small>공 \d/.test(block), `${type}/spec/exclude must only list special moves`);
      assert.ok(!/<span class="t5-name">(메가 |원시 )/.test(block), `${type}/${view}/exclude must not list mega/primal forms`);
    }
  }
  // aria-label·헤더 문구
  assert.ok(top5.includes('aria-label="노말 타입 TOP 5 (메가 제외)"'));
  assert.ok(top5.includes('aria-label="비행 타입 물리 TOP 5 (메가 제외)"'));
  assert.ok(top5.includes('aria-label="비행 타입 특수 TOP 5 (메가 제외)"'));
  assert.ok(article("flying", "all", "exclude").includes('<span class="t5-head-note">메가 제외 · 최고 <b>23,580</b></span>'));
  assert.ok(article("flying", "phys", "exclude").includes('<span class="t5-head-note">물리 · 메가 제외 · 최고 <b>23,073</b></span>'));
  assert.ok(article("flying", "spec", "exclude").includes('<span class="t5-head-note">특수 · 메가 제외 · 최고 <b>23,580</b></span>'));
  // 메가 제외 카드(전설 포함) 전체에 메가·원시회귀 개체 id가 하나도 없다
  const excludeHtml = [...top5.matchAll(/<article class="t5-card" data-t5-type="[a-z]+" data-t5-cat="(?:all|phys|spec)" data-t5-mega="exclude" data-t5-legend="include"[\s\S]*?<\/article>/g)]
    .map((m) => m[0]).join("");
  assert.equal((excludeHtml.match(/<article /g) || []).length, 54);
  for (const id of MEGA_IDS) {
    assert.ok(!excludeHtml.includes(`data-t5-id="${id}"`), "mega id leaked into exclude cards: " + id);
  }
  // 본문·계산식 접이식에 메가 제외 설명이 있다
  assert.ok(top5.includes("<strong>메가 포함 / 메가 제외</strong>"));
  assert.ok(top5.includes("모두 50종을 후보에서 빼고 같은 공식으로 다시 매깁니다"));
  assert.ok(top5.includes("<code>audit_type_top5_v06354_mega.js</code>"));
});

test("메가 제외 재계산 값: 일반 진화체끼리 다시 매긴 순위와 동점·최고 점수", () => {
  // 비행 통합(메가 제외): 이벨타르 → 레쿠쟈 → 칠색조 (메가 레쿠쟈·쁘사이저·프테라·리자몽 Y 빠짐)
  const flyAll = article("flying", "all", "exclude");
  assert.deepEqual(rowNames(flyAll), ["이벨타르", "레쿠쟈", "칠색조", "켄호로우", "켄호로우"]);
  assert.deepEqual(rowNames(flyAll, true), ["돈크로우", "워글", "두트리오"]);
  assert.ok(flyAll.includes("<b>23,580</b>") && flyAll.includes("<b>23,073</b>") && flyAll.includes("<b>22,336</b>"));
  assert.ok(flyAll.includes("칠색조<span class=\"t5-types\">") && flyAll.includes("불새 <small>(140 / 81.8%)</small>"));
  // 비행 물리(메가 제외): 레쿠쟈(화룡점정 23,073) → 이벨타르(불새 22,508) → 칠색조
  const flyPhys = article("flying", "phys", "exclude");
  assert.deepEqual(rowNames(flyPhys), ["레쿠쟈", "이벨타르", "칠색조", "켄호로우", "켄호로우"]);
  assert.ok(flyPhys.includes("이벨타르<span class=\"t5-types\"") && flyPhys.includes("<b>22,508</b>"));
  // 비행 특수(메가 제외): 이벨타르(데스윙 23,580) → 레쿠쟈(폭풍 21,600)
  const flySpec = article("flying", "spec", "exclude");
  assert.deepEqual(rowNames(flySpec).slice(0, 2), ["이벨타르", "레쿠쟈"]);
  assert.ok(flySpec.includes("<b>23,580</b>") && flySpec.includes("<b>21,600</b>"));
  // 불꽃 통합(메가 제외): 원시 그란돈·메가 폭타·메가 리자몽 Y가 빠져 레시라무 1위(푸른불꽃 25,773), 칠색조 2위
  const fireAll = article("fire", "all", "exclude");
  assert.deepEqual(rowNames(fireAll).slice(0, 2), ["레시라무", "칠색조"]);
  assert.ok(fireAll.includes("레시라무<span class=\"t5-types\"") && fireAll.includes("푸른불꽃 <small>(140 / 81.8%)</small>"));
  // 격투 통합(메가 제외): 상위 5종이 모두 메가진화라 빠지고 노보청 1위(21,535), 케르디오·테라키온 공동 2위
  const fightAll = article("fighting", "all", "exclude");
  assert.deepEqual(rowNames(fightAll).slice(0, 3), ["노보청", "케르디오", "테라키온"]);
  assert.ok(fightAll.includes("동점 공동 2위") && fightAll.includes("<b>21,535</b>"));
  // 에스퍼 통합(메가 제외): 메가 뮤츠 Y가 빠져 테오키스 (어택폼) 1위(사이코부스트 30,927)
  const psyAll = article("psychic", "all", "exclude");
  assert.deepEqual(rowNames(psyAll).slice(0, 2), ["테오키스", "굴레를"]);
  assert.ok(psyAll.includes("테오키스 (어택폼)<span class=\"t5-types\">") && psyAll.includes("사이코부스트 <small>(140 / 81.8%)</small>"));
  // 풀 통합(메가 제외) 1위는 나시·로즈레이드 공동(20,386)
  const grassAll = article("grass", "all", "exclude");
  assert.deepEqual(rowNames(grassAll).slice(0, 2), ["나시", "로즈레이드"]);
  assert.ok(grassAll.includes("동점 공동 1위") && grassAll.includes("<b>20,386</b>"));
  // 메가 제외 1위가 바뀌는 타입 수: v0.6.40 기준 통합 13 · 물리 12 · 특수 12
  const firstOf = (block) => (block.match(/data-q="([^"]*)"/) || [])[1];
  const changed = (view) => TYPE_ORDER.filter((t) => firstOf(article(t, view, "include")) !== firstOf(article(t, view, "exclude")));
  assert.equal(changed("all").length, 13);
  assert.equal(changed("phys").length, 12);
  assert.equal(changed("spec").length, 12);
  assert.ok(changed("all").includes("flying") && changed("all").includes("fire") && changed("all").includes("fighting"));
  assert.ok(!changed("all").includes("normal") && !changed("all").includes("rock"));
});

test("type-top5.js: 메가 제외 토글이 분류·타입·검색과 함께 동작한다 (mini-DOM)", () => {
  const doc = createDocument(top5);
  const context = vm.createContext({document: doc});
  vm.runInContext(scriptSrc, context);
  const status = () => doc.querySelector("#guide-type-top5 [data-t5-status]").textContent.trim();
  const empty = () => doc.querySelector("#guide-type-top5 [data-t5-empty]");
  const visible = () => doc.querySelectorAll("#guide-type-top5 [data-t5-type]").filter((c) => !c.hidden);
  const cat = (v) => doc.querySelector(`#guide-type-top5 [data-t5-cat-filter="${v}"]`);
  const mega = (v) => doc.querySelector(`#guide-type-top5 [data-t5-mega-filter="${v}"]`);
  const chip = (type) => doc.querySelector(`#guide-type-top5 [data-t5-type-filter="${type}"]`);
  const search = doc.querySelector("#guide-type-top5 [data-t5-search]");
  const setQuery = (value) => {
    search.value = value;
    search.dispatchEvent({type: "input", target: search});
  };

  // 초기: 메가 포함 + 전체 — 지금까지와 같은 18장 · 144마리
  assert.equal(visible().length, 18);
  assert.ok(visible().every((c) => c.getAttribute("data-t5-mega") === "include" && c.getAttribute("data-t5-cat") === "all"));
  assert.equal(status(), "18개 타입 · 전체 · 144마리 표시 중");
  assert.equal(mega("include").getAttribute("aria-pressed"), "true");
  assert.equal(mega("exclude").getAttribute("aria-pressed"), "false");

  // 메가 제외 토글
  mega("exclude").click();
  assert.equal(visible().length, 18);
  assert.ok(visible().every((c) => c.getAttribute("data-t5-mega") === "exclude" && c.getAttribute("data-t5-cat") === "all"));
  assert.equal(mega("exclude").getAttribute("aria-pressed"), "true");
  assert.equal(mega("include").getAttribute("aria-pressed"), "false");
  assert.equal(status(), "18개 타입 · 전체 · 메가 제외 · 144마리 표시 중");
  assert.ok(!visible().some((c) => c.textContent.includes("메가 레쿠쟈")));

  // 분류 + 메가 제외 조합
  cat("phys").click();
  assert.equal(visible().length, 18);
  assert.ok(visible().every((c) => c.getAttribute("data-t5-cat") === "phys" && c.getAttribute("data-t5-mega") === "exclude"));
  assert.equal(status(), "18개 타입 · 물리 · 메가 제외 · 144마리 표시 중");

  // 타입 칩 + 물리 + 메가 제외
  chip("flying").click();
  assert.equal(visible().length, 1);
  assert.equal(visible()[0].getAttribute("data-t5-type"), "flying");
  assert.equal(status(), "비행 · 물리 · 메가 제외 · 8마리 표시 중");
  assert.ok(visible()[0].textContent.includes("칠색조") && visible()[0].textContent.includes("이벨타르"));

  // 메가 제외 중 메가 이름 검색은 0마리 + 안내 문구에 메가 제외 언급
  setQuery("메가 레쿠쟈");
  assert.equal(visible().length, 0);
  assert.equal(empty().hidden, false);
  assert.equal(status(), '비행 · 물리 · 메가 제외 · "메가 레쿠쟈" 검색 결과 0마리');
  assert.ok(empty().textContent.includes("'메가 제외' 중이라"));
  assert.ok(empty().textContent.includes("'메가 포함'으로 바꾸거나"));

  // 메가 포함으로 바꾸면 같은 검색어로 1마리
  mega("include").click();
  assert.equal(visible().length, 1);
  assert.equal(visible()[0].getAttribute("data-t5-mega"), "include");
  assert.equal(empty().hidden, true);
  assert.equal(status(), '비행 · 물리 · "메가 레쿠쟈" 검색 결과 1마리');

  // 6~8위에서만 검색되는 경우(메가 제외 비행 통합 8위 두트리오) 접이식 자동 펼침
  setQuery("");
  cat("all").click();
  mega("exclude").click();
  assert.equal(status(), "비행 · 전체 · 메가 제외 · 8마리 표시 중");
  setQuery("두트리오");
  assert.equal(visible().length, 1);
  assert.equal(visible()[0].querySelector(".t5-more").open, true);
  assert.equal(status(), '비행 · 전체 · 메가 제외 · "두트리오" 검색 결과 1마리');

  // 메가 포함으로 돌리면 두트리오는 목록에 없어 빈 결과
  mega("include").click();
  assert.equal(visible().length, 0);
  assert.equal(empty().hidden, false);
  assert.equal(status(), '비행 · 전체 · "두트리오" 검색 결과 0마리');
  assert.ok(!empty().textContent.includes("'메가 제외' 중이라"));

  // 전체로 복귀하면 메가 포함 · 전체 144마리
  setQuery("");
  chip("all").click();
  assert.equal(visible().length, 18);
  assert.equal(status(), "18개 타입 · 전체 · 144마리 표시 중");
  assert.equal(empty().hidden, true);
});

test("type-top5.css: 메가 포함/제외 토글 스타일이 있다", () => {
  assert.ok(cssSrc.includes(".t5-toggles {"));
  assert.ok(cssSrc.includes(".t5-cats.t5-megas button[aria-pressed=\"true\"]"));
  assert.ok(cssSrc.includes("@media (max-width: 560px)"));
  assert.ok(cssSrc.includes(".t5-toggles { flex: 1 1 100%; }"));
});
