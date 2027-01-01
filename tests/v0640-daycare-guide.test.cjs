const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.join(__dirname, "..");
const {loadSiteIndexHtml, loadContent} = require("./helpers/guide-board-content.cjs");
const index = loadSiteIndexHtml(); // index.html + content/guide-board.json 카드를 브라우저처럼 렌더한 HTML
const content = loadContent();

// v0.6.40(2026-12-31) 새 키우미집 공략 카드 #guide-daycare-v0640 — 게임 코드 CONFIG.PENSION 기준.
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
const at = index.indexOf('id="guide-daycare-v0640"');
const card = at > 0 ? sliceDetails(index, index.lastIndexOf("<details", at)) : "";

test("content/guide-board.json: #guide-daycare-v0640 카드가 추가되고 updatedAt이 12/31이다", () => {
  const saved = content.cards.find((c) => c.id === "guide-daycare-v0640");
  assert.ok(saved, "guide-daycare-v0640 missing");
  assert.equal(saved.category, "training");
  assert.ok(!saved.parent);
  assert.ok(content.updatedAt.startsWith("2027-01-01"));
  assert.equal(content.cards.length, 46);
});

test("#guide-daycare-v0640은 #guide-update-notes 접이식 바로 뒤, 공략 카드 맨 위에 온다", () => {
  assert.ok(at > 0, "card missing in rendered board");
  const updateAt = index.indexOf('id="guide-update-notes"');
  const statAt = index.indexOf('id="guide-type-stat-top5"');
  assert.ok(updateAt > 0 && updateAt < at && at < statAt, "daycare card must sit between update-notes and type-stat-top5");
  const closeBefore = index.lastIndexOf("</details>", at);
  assert.ok(closeBefore > updateAt && closeBefore < at, "update-notes fold must close before the daycare card");
  const closeAfter = index.indexOf("</details>", at);
  assert.ok(closeAfter > at && closeAfter < statAt, "daycare card must close before type-stat-top5");
});

test("v0.6.40 카드 뼈대: 육성 카테고리 · 12/31 날짜 · v0.6.401 배지(v0.6.401 규칙 반영) · 근거 번들", () => {
  assert.ok(card.startsWith('<details class="gb-post" id="guide-daycare-v0640" data-guide-category="training">'));
  assert.ok(card.includes('<span class="gb-post-meta"><span>육성</span><time datetime="2026-12-31">12/31</time></span>'));
  assert.ok(card.includes("<strong>새 키우미집 공략 — 레벨·도우미 랭크별 수치 (v0.6.401)</strong>"));
  assert.ok(card.includes('<span class="gb-impact">v0.6.401</span>'));
  assert.ok(card.includes("12/31 v0.6.401 게임 코드 기준"));
  assert.ok(card.includes("https://pokecatch-online.app/bundle/app.95b6422fe0.js"));
  assert.ok(card.includes("facbf5cb7b"));
  assert.ok(card.includes("4e68b45bee"), "v0.6.40 대비 0건 차이 확인 문구 유지");
  assert.ok(card.includes("CONFIG.PENSION"));
  // v0.6.401 규칙: 메가진화 도우미 불가·주얼 환급 · 비크티니 +1 표시 · 도우미 초상화 선택·바꾸기 순서
  assert.ok(card.includes("gv-callout--v06401"));
  assert.ok(card.includes("메가진화 포켓몬은 이제 도우미가 될 수 없습니다"));
  assert.ok(card.includes("랭크를 유지한 채 컴퓨터로"));
  assert.ok(card.includes("랭크에 쓴 주얼을 환급"));
  assert.ok(card.includes('다른 도우미 랭크에 <strong>"+1" 배지</strong>'));
  assert.ok(card.includes("초상화 두 개"));
  assert.ok(card.includes("도우미 바꾸기는 <strong>새 도우미 → 내보낼 도우미</strong> 순서"));
});

test("키우미집 핵심 수치가 카드에 들어 있다: 레벨표 · 랭크 0~VI 표 · 알 확률 · 추천", () => {
  assert.ok(card.includes('class="gb-key-points"'));
  assert.ok(card.includes('class="gv-banner"'));
  assert.ok(card.includes('class="gv-kpis"'));
  assert.equal((card.match(/class="gb-table gv-scroll"/g) || []).length, 12, "table count");
  assert.equal((card.match(/<caption>/g) || []).length, 12);
  // 레벨 1→8 누적 문턱
  for (const v of ["Lv.2</th><td>60", "Lv.3</th><td>800", 'Lv.4</th><td>2,500', "Lv.5</th><td>6,000", "Lv.6</th><td>13,000", "Lv.7</th><td>25,000", "Lv.8</th><td>44,000"]) {
    assert.ok(card.includes(v), "level row missing: " + v);
  }
  for (const v of ["알 부화 <strong>+250</strong>", "부화한 알 ×<strong>500</strong>", "최소 6시간", "오프라인 상한 8시간", "기본 4시간 30분", "기본 1/512"]) {
    assert.ok(card.includes(v), "key fact missing: " + v);
  }
  // 도우미 랭크 표 값(코드 CONFIG.PENSION)
  for (const v of ["<td>×1.03</td>", "<td>×1.25</td>", "<td>×1.30</td>", "<td>4h25</td>", "<td>3h30</td>", "<td>20%</td>", "<td>Lv.60</td>", "<td>+225%</td>", "<td>2,000 ₽/h</td>", "<td>40,000 ₽/h</td>", "<td>36h</td>", "<td>3h</td>"]) {
    assert.ok(card.includes(v), "support value missing: " + v);
  }
  assert.ok(card.includes("지그제구리 · 먹고자"));
  assert.ok(card.includes("정해진 열매 16종"));
  assert.ok(card.includes("환상의 포켓몬 도우미 6종"));
  assert.ok(card.includes("지라치 소원 — 랭크별 보상"));
  assert.ok(card.includes("무엇을 놓을까"));
});

test("모바일 넘침 방지: 표는 gb-table gv-scroll 안에만 두고 카드에 고정 폭 요소를 넣지 않는다", () => {
  assert.ok(card.includes('class="gb-table gv-scroll" tabindex="0" role="region"'));
  assert.ok(!/<img[^>]*width="(?!48)/.test(card.replace(/width="48" height="48"/g, "")), "unexpected fixed-width images");
  assert.ok(!/style="[^"]*width/.test(card), "no inline fixed widths");
});

// 2026.12.31 디자인 개편 — 18타입 랭킹 카드(ts-·t5-)의 결을 따라 히어로·색 섹션·랭크 스케일·추천 카드로 꾸민다.
// 수치·표·문구는 원본 그대로이고, 전용 CSS(daycare-v0640.css)의 클래스는 모두 dcv- 접두어로 이 카드에만 쓴다.
test("디자인 개편: 히어로·색 섹션·랭크 0~VI 칩·스케일 바·추천 카드 + 전용 CSS(dcv-)", () => {
  const css = fs.readFileSync(path.join(root, "daycare-v0640.css"), "utf8");
  const indexHtml = fs.readFileSync(path.join(root, "index.html"), "utf8");
  assert.ok(indexHtml.includes('<link rel="stylesheet" href="daycare-v0640.css?v=2026.12.31">'));
  assert.ok(css.includes("#guide-daycare-v0640 .dcv-body"));
  for (const sel of [".dcv-hero", ".dcv-slots", ".dcv-ranks", ".dcv-rkc", ".dcv-scale", ".dcv-bar", ".dcv-sec", ".dcv-berries", ".dcv-pick"]) {
    assert.ok(css.includes(sel), "css missing " + sel);
  }
  assert.match(css, /@media \(max-width: 560px\)/);
  // 히어로: 자리 3개(맡긴·알·도우미) + 랭크 0~VI 스케일 7칸
  assert.equal((card.match(/class="dcv-slot /g) || []).length, 3);
  assert.equal((card.match(/class="dcv-rk dcv-rk--\d"/g) || []).length, 7);
  // 랭크 0~VI 표 7개 × 7칸 = 49개 색 칩(머리글만), 값 셀은 그대로
  assert.equal((card.match(/class="dcv-rkc dcv-rkc--\d"/g) || []).length, 49);
  // 색 섹션 10개 + 랭크 0→V 스케일 바 6줄 + 추천 카드 4장 + 열매 칩 4개(로컬 아이콘)
  assert.equal((card.match(/class="dcv-sec dcv-sec--/g) || []).length, 10);
  assert.equal((card.match(/class="dcv-bar"/g) || []).length, 6);
  assert.equal((card.match(/class="dcv-pick" style="--pc:/g) || []).length, 4);
  assert.equal((card.match(/class="dcv-berries"/g) || []).length, 1);
  assert.equal((card.match(/<img src="assets\/item-icons\/[a-z-]+\.png" alt="" loading="lazy">/g) || []).length, 4);
  // 원본 표 11개는 dcv-rt(랭크 V·VI 열 강조) 안에 그대로
  assert.equal((card.match(/class="dcv-rt"/g) || []).length, 7);
  // dcv- 클래스는 이 카드 전용 — 다른 카드에는 없다
  for (const other of content.cards.filter((c) => c.id !== "guide-daycare-v0640")) {
    assert.ok(!other.html.includes("dcv-"), "dcv- class leaked into " + other.id);
  }
  for (const f of ["berry-oran.png", "berry-pecha.png", "berry-sitrus.png", "belue-berry.png"]) {
    assert.ok(fs.existsSync(path.join(root, "assets/item-icons", f)), "berry icon missing: " + f);
  }
});

// 12/31 뮤(도우미 copy) 2배 재검토 — v0.6.40 코드 sl()/Gi(): 짝의 랭크 그대로 2배, 비크티니와 불가(짝 최대 V).
test("뮤 2배 재검토: 짝 랭크 V 기준 수치와 한계가 카드에 반영되어 있다", () => {
  assert.ok(card.includes("뮤 2배 재검토 — 짝 도우미 랭크 V 기준 (2자리)"));
  assert.ok(card.includes("뮤 + 타입 도우미"), "뮤 + 타입 경험치 추천");
  assert.ok(card.includes("+80% ×2 = <strong>+160%</strong>"), "타입 경험치 160%");
  assert.ok(card.includes("+50% ×2 = <strong>+100%</strong>"), "다부니 뮤 100%");
  assert.ok(card.includes("30,000 ×2 = <strong>60,000 ₽/h</strong>"), "돈 60,000");
  assert.ok(card.includes("4h마다 ×2 = <strong>2h에 1개</strong>"), "이상한사탕");
  assert.ok(card.includes("18분마다 특대 ×2 = <strong>9분에 1개</strong>"), "경험사탕");
  assert.ok(card.includes("3h30마다 ×2 = <strong>13.7개/일</strong>"), "원석");
  assert.ok(card.includes("<strong>짝의 랭크 그대로</strong>"), "짝 랭크 기준 명시");
  assert.ok(card.includes("<strong>짝을 VI로는 못 올림</strong>"), "VI 불가");
  assert.ok(card.includes("뮤+뮤도 불가"), "뮤+뮤 불가");
  assert.ok(card.includes("정해진 열매 도우미 16종"), "정해진 열매 16종 정정");
  assert.ok(!card.includes("정해진 열매 8종만"), "틀린 8종 표기 제거");
});
