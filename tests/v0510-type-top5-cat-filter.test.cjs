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

// v0.5.13: 18개 타입별 최강 딜러 TOP 5를 다시 계산해 공략 게시판 맨 위(#guide-update-notes 바로 뒤)로 옮기고,
// 전체/물리(공격)/특수(특공) 3개 뷰 카드와 3분할 토글을 추가했다.
// v0.5.13 메가 포함/제외 토글 → 18타입 × 3뷰 × 2범위 = 108장, 전설 포함/제외 토글 추가로 18타입 × 3뷰 × 2 × 2 = 216장.
// v0.6.40(빌드 4e68b45bee, app.89f6c77a6f.js) 번들 데이터로 다시 계산해 갱신했다(이전 v0.6.354: app.a1d85fb417.js, build 94ea9c5723).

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

test("TOP 5 카드가 v0.6.40 기준으로 공략 게시판 맨 위(#guide-update-notes → #guide-type-stat-top5 바로 뒤)에 온다", () => {
  const updateAt = index.indexOf('id="guide-update-notes"');
  const statAt = index.indexOf('id="guide-type-stat-top5"');
  const top5At = index.indexOf('id="guide-type-top5"');
  const formsAt = index.indexOf('id="guide-battle-tower-forms"');
  assert.ok(updateAt > 0 && statAt > updateAt && statAt < top5At && top5At < formsAt, "stat-top5 then type-top5 must follow #guide-update-notes");
  // update-notes 접이식이 닫힌 뒤 곧바로 18타입 종합 스텟 TOP 5 카드, 그 아래에 최강 딜러 TOP 5 카드가 온다
  const before = index.slice(updateAt, statAt);
  assert.ok(before.lastIndexOf("</details>") > before.lastIndexOf('<details class="gb-post"'), "update-notes fold must close before the stat TOP 5 card");
  const between = index.slice(statAt, top5At);
  assert.ok(between.lastIndexOf("</details>") > between.lastIndexOf('<details class="gb-post"'), "stat TOP 5 card must close before the type TOP 5 card");
  assert.ok(top5.startsWith('<details class="gb-post t5-post" id="guide-type-top5" data-guide-category="ranking">'));
  assert.ok(top5.includes('<time datetime="2026-12-31">12/31</time>'));
  assert.ok(top5.includes('<span class="gb-impact">v0.6.40</span>'));
  assert.ok(top5.includes("실게임 v0.6.40 코드 검증 (v0.6.401 동일) · 18타입 × 5위 · 공/특공 분리"));
  assert.ok(top5.includes("<strong>v0.6.40</strong>(빌드 <code>4e68b45bee</code>)"));
  assert.ok(top5.includes("https://pokecatch-online.app/bundle/app.95b6422fe0.js") && top5.includes("facbf5cb7b"));
  assert.ok(top5.includes("변경 0건") && top5.includes("순위·점수는 v0.6.40과 같습니다"));
  assert.ok(top5.includes('href="https://pokecatch-online.app/bundle/app.89f6c77a6f.js"'));
  assert.ok(top5.includes("2026년 12월 31일 확인"));
  assert.ok(top5.includes("<code>audit_type_top5_v06354.js</code>"));
  assert.ok(!top5.includes("v0.6.331</strong>") && !top5.includes("app.b8edcb9121.js"));
  assert.ok(index.includes('type-top5.css?v=2026.12.30') && index.includes('type-top5.js?v=2026.12.30'));
});

test("전체/물리/특수 3분할 토글과 216장(18타입×3뷰×2메가범위×2전설범위) 카드 구조", () => {
  assert.ok(top5.includes('data-t5-cat-filter="all" aria-pressed="true">전체</button>'));
  assert.ok(top5.includes('data-t5-cat-filter="phys" aria-pressed="false">물리 (공격)</button>'));
  assert.ok(top5.includes('data-t5-cat-filter="spec" aria-pressed="false">특수 (특공)</button>'));
  const cards = [...top5.matchAll(/<article class="t5-card" data-t5-type="([a-z]+)" data-t5-cat="(all|phys|spec)" data-t5-mega="(include|exclude)" data-t5-legend="(include|exclude)"/g)];
  assert.equal(cards.length, 216);
  const keys = cards.map((m) => m[1] + "/" + m[2] + "/" + m[3] + "/" + m[4]).sort();
  const expected = TYPE_ORDER.flatMap((t) => ["include", "exclude"].flatMap((l) => ["include", "exclude"].flatMap((m) => ["all", "phys", "spec"].map((v) => t + "/" + v + "/" + m + "/" + l)))).sort();
  assert.deepEqual(keys, expected);
  // 전설 포함+메가 포함+전체 카드만 기본 표시, 나머지는 hidden
  for (const type of TYPE_ORDER) {
    assert.ok(!/<article class="t5-card"[^>]*data-t5-cat="all"[^>]*hidden>/.test(article(type, "all")), type + "/all must be visible by default");
    assert.ok(/<article class="t5-card"[^>]*data-t5-cat="phys"[^>]*hidden>/.test(article(type, "phys")), type + "/phys starts hidden");
    assert.ok(/<article class="t5-card"[^>]*data-t5-cat="spec"[^>]*hidden>/.test(article(type, "spec")), type + "/spec starts hidden");
    for (const view of ["all", "phys", "spec"]) {
      for (const legend of ["include", "exclude"]) {
        for (const mega of ["include", "exclude"]) {
          if (view === "all" && legend === "include" && mega === "include") continue;
          assert.ok(/<article class="t5-card"[^>]*hidden>/.test(article(type, view, mega, legend)), `${type}/${view}/${mega}/${legend} starts hidden`);
        }
      }
    }
  }
  assert.ok(top5.includes('aria-label="노말 타입 TOP 5"'));
  assert.ok(top5.includes('aria-label="노말 타입 물리 TOP 5"'));
  assert.ok(top5.includes('aria-label="노말 타입 특수 TOP 5"'));
  // 모든 카드에 TOP 5 + 6~8위 8행, 공/특공 라벨이 맞다
  for (const type of TYPE_ORDER) {
    for (const view of ["all", "phys", "spec"]) {
      const block = article(type, view);
      assert.equal((block.match(/<li class="t5-row/g) || []).length, 8, `${type}/${view} rows`);
      assert.equal((block.match(/t5-row-extra/g) || []).length, 3, `${type}/${view} extra rows`);
      assert.ok(block.includes('<details class="t5-more"><summary>6~8위</summary>'));
      if (view === "phys") assert.ok(!block.includes("<small>특공"), `${type}/phys must only list physical moves`);
      if (view === "spec") assert.ok(!/<small>공 \d/.test(block), `${type}/spec must only list special moves`);
    }
    const all = article(type, "all");
    assert.ok(/<small>공 \d/.test(all) || /<small>특공 \d/.test(all));
  }
  assert.ok(top5.includes('data-t5-status>18개 타입 · 전체 · 144마리 표시 중'));
  assert.ok(top5.includes('data-t5-empty hidden'));
});

test("v0.6.354 재계산 값: 전체 순위는 v0.6.331과 같고, 물리/특수 뷰는 분류별로 다시 매긴다", () => {
  // 전체 뷰 — v0.6.331과 동일(비행 5위 레쿠쟈 23,073, 7위 칠색조 22,336)
  const flyAll = article("flying", "all");
  assert.deepEqual(rowNames(flyAll), ["메가", "메가", "이벨타르", "메가", "레쿠쟈"]);
  assert.deepEqual(rowNames(flyAll, true), ["메가", "칠색조", "켄호로우"]);
  assert.ok(flyAll.includes("<b>23,073</b>") && flyAll.includes("<b>22,336</b>"));
  assert.ok(flyAll.includes("칠색조<span class=\"t5-types\">") && flyAll.includes("불새 <small>(140 / 81.8%)</small>"));
  // 물리 비행 — 이벨타르 5위(불새 22,508), 칠색조 6위(22,336)
  const flyPhys = article("flying", "phys");
  assert.ok(flyPhys.includes("물리 · 최고 <b>27,687</b>"));
  assert.ok(flyPhys.indexOf("이벨타르") > 0 && flyPhys.indexOf("칠색조") > flyPhys.indexOf("이벨타르"));
  assert.ok(flyPhys.includes("이벨타르<span class=\"t5-types\"") && flyPhys.includes("<b>22,508</b>"));
  assert.ok(!/메가 리자몽 Y/.test(flyPhys), "special-only Mega Charizard Y must drop out of the physical view");
  // 불꽃 — 전체/특수 1위 원시 그란돈(분화), 물리 1위 칠색조(성스러운불꽃 24,960)
  assert.ok(article("fire", "all").includes("원시 그란돈<span"));
  assert.ok(article("fire", "phys").includes("물리 · 최고 <b>24,960</b>"));
  assert.ok(article("fire", "phys").indexOf("칠색조") < article("fire", "phys").indexOf("메가 번치코"));
  assert.ok(article("fire", "spec").includes("특수 · 최고 <b>27,000</b>"));
  // 물 특수 5위는 메가 야도란·볼케니온 공동, 특수 뷰 동점 표시
  const waterSpec = article("water", "spec");
  assert.ok(waterSpec.includes("동점 공동 5위"));
  // 얼음 전체 1위 공동(화이트큐레무·블랙큐레무 29,209)
  assert.ok(article("ice", "all").includes("동점 공동 1위"));
});

test("type-top5.js: 3분할 토글이 타입·검색과 함께 동작한다 (mini-DOM)", () => {
  const doc = createDocument(top5);
  const context = vm.createContext({document: doc});
  vm.runInContext(scriptSrc, context);
  const status = () => doc.querySelector("#guide-type-top5 [data-t5-status]").textContent.trim();
  const empty = () => doc.querySelector("#guide-type-top5 [data-t5-empty]");
  const visible = () => doc.querySelectorAll("#guide-type-top5 [data-t5-type]").filter((c) => !c.hidden);
  const btn = (cat) => doc.querySelector(`#guide-type-top5 [data-t5-cat-filter="${cat}"]`);
  const chip = (type) => doc.querySelector(`#guide-type-top5 [data-t5-type-filter="${type}"]`);
  const search = doc.querySelector("#guide-type-top5 [data-t5-search]");

  // 초기: 전체 뷰 18장 · 144마리
  assert.equal(visible().length, 18);
  assert.ok(visible().every((c) => c.getAttribute("data-t5-cat") === "all"));
  assert.equal(status(), "18개 타입 · 전체 · 144마리 표시 중");

  // 물리(공격) 토글
  btn("phys").click();
  assert.equal(visible().length, 18);
  assert.ok(visible().every((c) => c.getAttribute("data-t5-cat") === "phys"));
  assert.equal(btn("phys").getAttribute("aria-pressed"), "true");
  assert.equal(btn("all").getAttribute("aria-pressed"), "false");
  assert.equal(status(), "18개 타입 · 물리 · 144마리 표시 중");

  // 타입 칩 + 물리
  chip("flying").click();
  assert.equal(visible().length, 1);
  assert.equal(visible()[0].getAttribute("data-t5-type"), "flying");
  assert.equal(status(), "비행 · 물리 · 8마리 표시 중");
  assert.ok(visible()[0].textContent.includes("칠색조"));

  // 검색은 현재 뷰 안에서만 센다
  search.value = "칠색조";
  search.dispatchEvent({type: "input", target: search});
  assert.equal(status(), '비행 · 물리 · "칠색조" 검색 결과 1마리');
  assert.equal(empty().hidden, true);

  // 특수 토글: 비행 특수에는 칠색조가 없어 0마리 → 빈 안내
  search.value = "";
  search.dispatchEvent({type: "input", target: search});
  btn("spec").click();
  assert.equal(visible().length, 1);
  assert.equal(visible()[0].getAttribute("data-t5-cat"), "spec");
  assert.equal(status(), "비행 · 특수 · 8마리 표시 중");
  search.value = "칠색조";
  search.dispatchEvent({type: "input", target: search});
  assert.equal(visible().length, 0);
  assert.equal(empty().hidden, false);
  assert.equal(status(), '비행 · 특수 · "칠색조" 검색 결과 0마리');

  // 전체/전체로 복귀하면 검색이 다시 보인다
  search.value = "";
  search.dispatchEvent({type: "input", target: search});
  btn("all").click();
  chip("all").click();
  assert.equal(visible().length, 18);
  assert.equal(status(), "18개 타입 · 전체 · 144마리 표시 중");
  assert.equal(empty().hidden, true);

  // 전체 뷰에서 "문포스" 검색: 페어리 카드만 남는다
  search.value = "문포스";
  search.dispatchEvent({type: "input", target: search});
  assert.equal(visible().length, 1);
  assert.equal(visible()[0].getAttribute("data-t5-type"), "fairy");
  assert.ok(status().startsWith("18개 타입 · 전체 · \"문포스\" 검색 결과"));

  // 6~8위에서만 검색되면 그 카드의 '6~8위' 접이식을 펼친다 (찌르호크 = 노말 통합 6위)
  search.value = "찌르호크";
  search.dispatchEvent({type: "input", target: search});
  assert.equal(visible().length, 1);
  assert.equal(visible()[0].getAttribute("data-t5-type"), "normal");
  assert.equal(visible()[0].querySelector(".t5-more").open, true);
  assert.equal(status(), '18개 타입 · 전체 · "찌르호크" 검색 결과 1마리');
});

test("type-top5.css: 3분할 토글 스타일이 있다", () => {
  assert.ok(cssSrc.includes(".t5-cats {"));
  assert.ok(cssSrc.includes('.t5-cats button[aria-pressed="true"]'));
  assert.ok(cssSrc.includes(".t5-cats button"));
});
