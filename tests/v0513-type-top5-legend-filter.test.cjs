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

// v0.5.13: #guide-type-top5(18개 타입별 최강 딜러 TOP 5)에 전설 포함 | 전설 제외 토글을 추가.
// 전설 제외 = 번들 도감에서 legendary || mythical 이 참인 95개체(전설 51 + 환상 44)를 후보에서 빼고
// 기존과 같은 공식으로 다시 매긴 18타입 × (전체/물리/특수) × (메가 포함/제외) 카드 108장을 더했다(총 216장).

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
// 번들 POKEDEX(v0.6.354)에서 legendary=true 51개체 + mythical=true 44개체 = 95개체
const LEGENDARY_IDS = ["144", "145", "146", "150", "243", "244", "245", "249", "250", "377", "378", "379", "380",
  "381", "382", "383", "384", "480", "481", "482", "483", "484", "485", "486", "487", "488", "638", "639", "640",
  "641", "642", "643", "644", "645", "646", "716", "717", "718", "48701", "64601", "64602", "64101", "64201",
  "64501", "71501", "71502", "73801", "73811", "73821", "73831", "73841"];
const MYTHICAL_IDS = ["151", "251", "385", "386", "489", "490", "491", "492", "493", "494", "647", "648", "649",
  "719", "720", "721", "38601", "38602", "38603", "49201", "49301", "49302", "49303", "49304", "49305", "49306",
  "49307", "49308", "49309", "49310", "49311", "49312", "49313", "49314", "49315", "49316", "49317", "64801",
  "64901", "64902", "64903", "64904", "72001", "77191"];
const LEGEND_OR_MYTHICAL_IDS = [...LEGENDARY_IDS, ...MYTHICAL_IDS];
const MEGA_AND_LEGEND_IDS = ["71501", "71502", "73801", "73811", "73821", "73831", "73841", "77191"];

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
const allLegendExcludeHtml = () => [...top5.matchAll(/<article class="t5-card" data-t5-type="[a-z]+" data-t5-cat="(?:all|phys|spec)" data-t5-mega="(?:include|exclude)" data-t5-legend="exclude"[\s\S]*?<\/article>/g)]
  .map((m) => m[0]).join("");

test("전설 포함 | 전설 제외 토글과 108장(18타입×3뷰×2메가범위) 전설 제외 카드 구조", () => {
  assert.equal(LEGEND_OR_MYTHICAL_IDS.length, 95);
  assert.ok(top5.includes('data-t5-legend-filter="include" aria-pressed="true">전설 포함</button>'));
  assert.ok(top5.includes('data-t5-legend-filter="exclude" aria-pressed="false" title="전설 51 + 환상 44 = 95개체 제외">전설 제외</button>'));
  assert.ok(top5.includes('aria-label="전설·환상 포함 여부"'));
  // 전설 제외 카드는 108장(18타입 × 전체/물리/특수 × 메가 포함/제외)이고 모두 기본 hidden
  const exclude = [...top5.matchAll(/<article class="t5-card" data-t5-type="([a-z]+)" data-t5-cat="(all|phys|spec)" data-t5-mega="(include|exclude)" data-t5-legend="exclude"/g)];
  assert.equal(exclude.length, 108);
  const keys = exclude.map((m) => m[1] + "/" + m[2] + "/" + m[3]).sort();
  const expected = TYPE_ORDER.flatMap((t) => ["include", "exclude"].flatMap((m) => ["all", "phys", "spec"].map((v) => t + "/" + v + "/" + m))).sort();
  assert.deepEqual(keys, expected);
  for (const type of TYPE_ORDER) {
    for (const view of ["all", "phys", "spec"]) {
      for (const mega of ["include", "exclude"]) {
        const block = article(type, view, mega, "exclude");
        assert.ok(/<article class="t5-card"[^>]*data-t5-legend="exclude"[^>]*hidden>/.test(block), `${type}/${view}/${mega} legend exclude must start hidden`);
        if (view === "phys") assert.ok(!block.includes("<small>특공"), `${type}/phys/exclude must only list physical moves`);
        if (view === "spec") assert.ok(!/<small>공 \d/.test(block), `${type}/spec/exclude must only list special moves`);
        // 메가+전설 모두 제외한 카드에는 메가·원시회귀 폼이 없다
        if (mega === "exclude") assert.ok(!/<span class="t5-name">(메가 |원시 )/.test(block), `${type}/${view}/mega+legend exclude must not list mega/primal forms`);
      }
    }
  }
  // 후보가 8마리 미만인 뷰: 전설 제외 + 메가 포함 격투 특수는 4마리(접이식 없음), + 메가 제외는 3마리
  const fightSpecNl = article("fighting", "spec", "include", "exclude");
  assert.equal((fightSpecNl.match(/<li class="t5-row/g) || []).length, 4);
  assert.ok(!fightSpecNl.includes("t5-more"));
  assert.ok(fightSpecNl.includes('<span class="t5-head-note">특수 · 전설 제외 · 최고 <b>21,535</b></span>'));
  const fightSpecBoth = article("fighting", "spec", "exclude", "exclude");
  assert.equal((fightSpecBoth.match(/<li class="t5-row/g) || []).length, 3);
  assert.ok(!fightSpecBoth.includes("t5-more"));
  assert.ok(fightSpecBoth.includes('<span class="t5-head-note">특수 · 메가 제외 · 전설 제외 · 최고 <b>17,689</b></span>'));
  // 전설 제외 + 메가 포함 격투 특수는 4·5위가 없고, 메가 제외 격투 특수(전설 포함)는 6~7위 접이식
  assert.ok(article("fighting", "spec", "exclude", "include").includes('<details class="t5-more"><summary>6~7위</summary>'));
  // aria-label·헤더 문구 (조합별)
  assert.ok(top5.includes('aria-label="노말 타입 TOP 5 (전설 제외)"'));
  assert.ok(top5.includes('aria-label="비행 타입 TOP 5 (메가 제외 · 전설 제외)"'));
  assert.ok(top5.includes('aria-label="비행 타입 물리 TOP 5 (메가 제외 · 전설 제외)"'));
  assert.ok(article("flying", "all", "include", "exclude").includes('<span class="t5-head-note">전설 제외 · 최고 <b>23,842</b></span>'));
  assert.ok(article("flying", "phys", "exclude", "exclude").includes('<span class="t5-head-note">물리 · 메가 제외 · 전설 제외 · 최고 <b>19,759</b></span>'));
  // 전설 제외 카드 108장 전체에 전설·환상 95개체 id가 하나도 없다
  const excludeHtml = allLegendExcludeHtml();
  assert.equal((excludeHtml.match(/<article /g) || []).length, 108);
  for (const id of LEGEND_OR_MYTHICAL_IDS) {
    assert.ok(!excludeHtml.includes(`data-t5-id="${id}"`), "legendary/mythical id leaked into legend-exclude cards: " + id);
  }
  // 메가 포함 + 전설 제외 카드에도 메가 뮤츠·메가 레쿠쟈·원시 그란돈·메가 디안시 등 8개체가 없다
  const legendExcludeMegaInclude = [...top5.matchAll(/<article class="t5-card" data-t5-type="[a-z]+" data-t5-cat="(?:all|phys|spec)" data-t5-mega="include" data-t5-legend="exclude"[\s\S]*?<\/article>/g)].map((m) => m[0]).join("");
  for (const id of MEGA_AND_LEGEND_IDS) {
    assert.ok(!legendExcludeMegaInclude.includes(`data-t5-id="${id}"`), "legendary mega leaked into legend-exclude+mega-include: " + id);
  }
  // 반대로 전설 포함 카드 108장에는 전설·환상이 그대로 있다(예: 비행 통합 1위 메가 레쿠쟈)
  assert.ok(article("flying", "all", "include", "include").includes('data-t5-id="73841"'));
  assert.ok(article("psychic", "all", "include", "include").includes('data-t5-id="71502"'));
  // 본문·계산식 접이식에 전설 제외 기준(95개체 = 전설 51 + 환상 44)이 적혀 있다
  assert.ok(top5.includes("<strong>전설 포함 / 전설 제외</strong>"));
  assert.ok(top5.includes("전설 51개체(기본 38종 + 폼 6 + 메가 7)와 환상 44개체(기본 16종 + 폼 27 + 메가 디안시 1), 모두 95개체"));
  assert.ok(top5.includes("legendary || mythical"));
  assert.ok(top5.includes("<strong>메가 제외 + 전설 제외('일반만')</strong>"));
  assert.ok(top5.includes("<code>audit_type_top5_v06354_legend.js</code>"));
  assert.ok(top5.includes('data-t5-status>18개 타입 · 전체 · 144마리 표시 중'));
});

test("전설 제외 재계산 값: 전설·환상이 빠진 순위와 메가+전설 모두 제외한 일반 1위", () => {
  // 비행 통합(전설 제외·메가 포함): 메가 레쿠쟈·레쿠쟈·이벨타르·칠색조가 빠져 메가 쁘사이저 1위(23,842)
  const flyAll = article("flying", "all", "include", "exclude");
  assert.deepEqual(rowNames(flyAll), ["메가", "메가", "메가", "켄호로우", "켄호로우"]);
  assert.deepEqual(rowNames(flyAll, true), ["메가", "돈크로우", "워글"]);
  assert.ok(flyAll.includes("<b>23,842</b>") && flyAll.includes("<b>23,195</b>") && flyAll.includes("<b>22,896</b>"));
  assert.ok(flyAll.includes("메가 쁘사이저<span") && flyAll.includes("브레이브버드 <small>(120 / 85.5%)</small>"));
  // 비행 통합(메가 제외 + 전설 제외 = 일반만): 켄호로우·켄호로우 (Femelle) 공동 1위(19,759)
  const flyBoth = article("flying", "all", "exclude", "exclude");
  assert.deepEqual(rowNames(flyBoth), ["켄호로우", "켄호로우", "돈크로우", "워글", "두트리오"]);
  assert.deepEqual(rowNames(flyBoth, true), ["찌르호크", "프테라", "아케오스"]);
  assert.ok(flyBoth.includes("동점 공동 1위") && flyBoth.includes("<b>19,759</b>") && flyBoth.includes("<b>19,227</b>"));
  assert.ok(flyBoth.includes("불새 <small>(140 / 81.8%)</small>"));
  // 비행 물리(메가 제외 + 전설 제외): 켄호로우 → 켄호로우 (Femelle) → 돈크로우
  const flyPhysBoth = article("flying", "phys", "exclude", "exclude");
  assert.deepEqual(rowNames(flyPhysBoth).slice(0, 3), ["켄호로우", "켄호로우", "돈크로우"]);
  // 비행 특수(전설 제외·메가 포함): 메가 리자몽 Y(폭풍 22,896) → 메가 피죤투(19,440) → 리자몽(15,696)
  const flySpec = article("flying", "spec", "include", "exclude");
  assert.deepEqual(rowNames(flySpec).slice(0, 3), ["메가", "메가", "리자몽"]);
  assert.ok(flySpec.includes("<b>22,896</b>") && flySpec.includes("<b>19,440</b>"));
  // 불꽃 통합(전설 제외·메가 포함): 원시 그란돈·레시라무·칠색조가 빠져 메가 폭타 1위(분화 26,100)
  const fireAll = article("fire", "all", "include", "exclude");
  assert.deepEqual(rowNames(fireAll).slice(0, 2), ["메가", "메가"]);
  assert.ok(fireAll.includes("메가 폭타<span") && fireAll.includes("<b>26,100</b>"));
  // 에스퍼 통합(전설 제외·메가 포함): 메가 뮤츠 Y·테오키스 (어택폼)·굴레를 벗어난 후파가 빠져 메가 후딘 1위(26,918)
  const psyAll = article("psychic", "all", "include", "exclude");
  assert.ok(psyAll.includes("메가 후딘<span") && psyAll.includes("<b>26,918</b>"));
  // 에스퍼 통합(메가 제외 + 전설 제외): 후딘(미래예지 20,765) 1위
  const psyBoth = article("psychic", "all", "exclude", "exclude");
  assert.deepEqual(rowNames(psyBoth).slice(0, 2), ["후딘", "에브이"]);
  assert.ok(psyBoth.includes("후딘<span") && psyBoth.includes("미래예지 <small>(120 / 85.5%)</small>") && psyBoth.includes("<b>20,765</b>"));
  // 격투 특수(전설 제외): 메가 루카리오 1위(21,535), 메가 제외 + 전설 제외는 루카리오 1위(17,689)
  assert.ok(article("fighting", "spec", "include", "exclude").includes("<b>21,535</b>"));
  assert.ok(article("fighting", "spec", "exclude", "exclude").includes("<b>17,689</b>"));
  // 전설 제외로 통합 1위가 바뀌는 타입: v0.6.40 기준 11/18 (물리 11 · 특수 11), 메가+전설 모두 제외하면 17/18
  const firstOf = (block) => (block.match(/data-q="([^"]*)"[^>]*data-t5-id="([^"]*)"/) || [])[2];
  const changed = (view, mega, legend) => TYPE_ORDER.filter((t) => firstOf(article(t, view, "include", "include")) !== firstOf(article(t, view, mega, legend)));
  assert.equal(changed("all", "include", "exclude").length, 11);
  assert.equal(changed("phys", "include", "exclude").length, 11);
  assert.equal(changed("spec", "include", "exclude").length, 11);
  assert.ok(changed("all", "include", "exclude").includes("flying") && changed("all", "include", "exclude").includes("fire") && changed("all", "include", "exclude").includes("psychic"));
  assert.ok(changed("all", "include", "exclude").includes("normal"), "게을킹 하락으로 노말도 바뀐다");
  assert.ok(!changed("all", "include", "exclude").includes("grass") && !changed("all", "include", "exclude").includes("steel"));
  assert.equal(changed("all", "exclude", "exclude").length, 17);
});

test("type-top5.js: 전설 제외 토글이 메가·분류·타입·검색과 함께 동작한다 (mini-DOM)", () => {
  const doc = createDocument(top5);
  const context = vm.createContext({document: doc});
  vm.runInContext(scriptSrc, context);
  const status = () => doc.querySelector("#guide-type-top5 [data-t5-status]").textContent.trim();
  const empty = () => doc.querySelector("#guide-type-top5 [data-t5-empty]");
  const visible = () => doc.querySelectorAll("#guide-type-top5 [data-t5-type]").filter((c) => !c.hidden);
  const cat = (v) => doc.querySelector(`#guide-type-top5 [data-t5-cat-filter="${v}"]`);
  const mega = (v) => doc.querySelector(`#guide-type-top5 [data-t5-mega-filter="${v}"]`);
  const legend = (v) => doc.querySelector(`#guide-type-top5 [data-t5-legend-filter="${v}"]`);
  const chip = (type) => doc.querySelector(`#guide-type-top5 [data-t5-type-filter="${type}"]`);
  const search = doc.querySelector("#guide-type-top5 [data-t5-search]");
  const setQuery = (value) => {
    search.value = value;
    search.dispatchEvent({type: "input", target: search});
  };

  // 초기: 전설 포함 + 메가 포함 + 전체 — 지금까지와 같은 18장 · 144마리
  assert.equal(visible().length, 18);
  assert.ok(visible().every((c) => c.getAttribute("data-t5-legend") === "include" && c.getAttribute("data-t5-mega") === "include" && c.getAttribute("data-t5-cat") === "all"));
  assert.equal(status(), "18개 타입 · 전체 · 144마리 표시 중");
  assert.equal(legend("include").getAttribute("aria-pressed"), "true");
  assert.equal(legend("exclude").getAttribute("aria-pressed"), "false");

  // 전설 제외 토글 (메가 포함 유지)
  legend("exclude").click();
  assert.equal(visible().length, 18);
  assert.ok(visible().every((c) => c.getAttribute("data-t5-legend") === "exclude" && c.getAttribute("data-t5-mega") === "include" && c.getAttribute("data-t5-cat") === "all"));
  assert.equal(legend("exclude").getAttribute("aria-pressed"), "true");
  assert.equal(legend("include").getAttribute("aria-pressed"), "false");
  assert.equal(mega("include").getAttribute("aria-pressed"), "true");
  assert.equal(status(), "18개 타입 · 전체 · 전설 제외 · 144마리 표시 중");
  assert.ok(!visible().some((c) => c.textContent.includes("메가 레쿠쟈")) && !visible().some((c) => c.textContent.includes("이벨타르")));

  // 메가 제외 + 전설 제외 ("일반만") 조합
  mega("exclude").click();
  assert.equal(visible().length, 18);
  assert.ok(visible().every((c) => c.getAttribute("data-t5-legend") === "exclude" && c.getAttribute("data-t5-mega") === "exclude" && c.getAttribute("data-t5-cat") === "all"));
  assert.equal(status(), "18개 타입 · 전체 · 메가 제외 · 전설 제외 · 144마리 표시 중");

  // 타입 칩 비행 + 일반만
  chip("flying").click();
  assert.equal(visible().length, 1);
  assert.equal(visible()[0].getAttribute("data-t5-type"), "flying");
  assert.equal(status(), "비행 · 전체 · 메가 제외 · 전설 제외 · 8마리 표시 중");
  assert.ok(visible()[0].textContent.includes("켄호로우") && visible()[0].textContent.includes("아케오스"));
  assert.ok(!visible()[0].textContent.includes("메가 쁘사이저") && !visible()[0].textContent.includes("이벨타르"));

  // 분류까지 조합: 비행 + 물리 + 메가 제외 + 전설 제외
  cat("phys").click();
  assert.equal(visible().length, 1);
  assert.ok(visible().every((c) => c.getAttribute("data-t5-cat") === "phys" && c.getAttribute("data-t5-mega") === "exclude" && c.getAttribute("data-t5-legend") === "exclude"));
  assert.equal(status(), "비행 · 물리 · 메가 제외 · 전설 제외 · 8마리 표시 중");

  // 일반만 상태에서 전설 이름 검색은 0마리 + 두 토글 안내
  setQuery("이벨타르");
  assert.equal(visible().length, 0);
  assert.equal(empty().hidden, false);
  assert.equal(status(), '비행 · 물리 · 메가 제외 · 전설 제외 · "이벨타르" 검색 결과 0마리');
  assert.ok(empty().textContent.includes("'메가 제외'·'전설 제외' 중이라"));
  assert.ok(empty().textContent.includes("'메가 포함'·'전설 포함'으로 바꾸거나"));

  // 메가만 포함으로 바꿔도 전설 제외라 이벨타르는 여전히 0마리 (전설 제외 단독 안내)
  mega("include").click();
  assert.equal(visible().length, 0);
  assert.equal(empty().hidden, false);
  assert.ok(empty().textContent.includes("'전설 제외' 중이라 전설·환상 포켓몬(95개체)은 빠져 있어요"));
  assert.ok(empty().textContent.includes("'전설 포함'으로 바꾸거나"));
  assert.ok(!empty().textContent.includes("'메가 제외' 중이라"));

  // 전설 포함으로 바꾸면 같은 검색어로 1마리 (비행 물리 메가 포함 5위 이벨타르)
  legend("include").click();
  assert.equal(visible().length, 1);
  assert.equal(visible()[0].getAttribute("data-t5-legend"), "include");
  assert.equal(visible()[0].getAttribute("data-t5-mega"), "include");
  assert.equal(empty().hidden, true);
  assert.equal(status(), '비행 · 물리 · "이벨타르" 검색 결과 1마리');

  // 6~8위에서만 검색되는 경우(일반만 비행 통합 8위 아케오스) 접이식 자동 펼침
  setQuery("");
  cat("all").click();
  mega("exclude").click();
  legend("exclude").click();
  assert.equal(status(), "비행 · 전체 · 메가 제외 · 전설 제외 · 8마리 표시 중");
  setQuery("아케오스");
  assert.equal(visible().length, 1);
  assert.equal(visible()[0].querySelector(".t5-more").open, true);
  assert.equal(status(), '비행 · 전체 · 메가 제외 · 전설 제외 · "아케오스" 검색 결과 1마리');

  // 전설 포함으로 돌리면 아케오스는 목록에 없어 빈 결과
  legend("include").click();
  assert.equal(visible().length, 0);
  assert.equal(empty().hidden, false);
  assert.ok(!empty().textContent.includes("'전설 제외' 중이라"));

  // 전체·전설 포함·메가 포함으로 복귀하면 18장 · 144마리
  setQuery("");
  chip("all").click();
  mega("include").click();
  assert.equal(visible().length, 18);
  assert.equal(status(), "18개 타입 · 전체 · 144마리 표시 중");
  assert.equal(empty().hidden, true);
});

test("type-top5.css: 전설 포함/제외 토글 스타일이 있다", () => {
  assert.ok(cssSrc.includes(".t5-toggles {"));
  assert.ok(cssSrc.includes(".t5-cats.t5-legends button[aria-pressed=\"true\"]"));
  assert.ok(cssSrc.includes("var(--violet, #c4b5fd)"));
  assert.ok(cssSrc.includes(".t5-toggles { flex: 1 1 100%; }"));
  assert.ok(cssSrc.includes(".t5-cats { flex: 1 1 100%; display: flex; }"));
});
