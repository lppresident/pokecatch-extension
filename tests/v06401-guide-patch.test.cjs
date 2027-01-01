const {test} = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const root = path.join(__dirname, "..");

// Game v0.6.401 (2026-12-31, build facbf5cb7b, app.95b6422fe0.js): small convenience update — daycare helper
// polish (normal/shiny dual portrait & pick, helper swap order new → outgoing, Victini +1 badge and boosted
// effect, big-screen tabs, Belue berry position), mega-evolved Pokémon can no longer be helpers (rank kept,
// jewels refunded), jewel bag shows all 18 supreme jewels + usable on Arceus, update-notes folding, friend
// next-day lend list at Paris midnight, Quark browser save restore. No stat/move/CONFIG changes.
const {loadSiteIndexHtml, loadContent} = require("./helpers/guide-board-content.cjs");
const index = loadSiteIndexHtml(); // index.html + content/guide-board.json 카드를 브라우저처럼 렌더한 HTML
const content = loadContent();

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
const cardAt = index.indexOf('id="guide-patch-06401"');
assert.ok(cardAt > 0, "guide-patch-06401 missing in rendered board");
const card = sliceDetails(index, index.lastIndexOf("<details", cardAt));

test("content/guide-board.json: #guide-patch-06401은 #guide-update-notes 자식 patch 카드이고 updatedAt은 12/31이다", () => {
  const saved = content.cards.find((c) => c.id === "guide-patch-06401");
  assert.ok(saved, "guide-patch-06401 missing");
  assert.equal(saved.category, "patch");
  assert.equal(saved.parent, "guide-update-notes");
  assert.ok(content.updatedAt.startsWith("2027-01-01"));
  assert.equal(content.cards.length, 46);
  const parent = content.cards.find((c) => c.id === "guide-update-notes");
  assert.ok(parent.html.includes('<time datetime="2026-12-31">12/31</time>'));
  assert.ok(parent.html.includes("패치 카드 23건 · v0.6.41(12/31)까지"));
  assert.ok(parent.html.includes('<span class="gb-impact">v0.6.41</span>'));
});

test("#guide-patch-06401은 #guide-update-notes 접이식 안 맨 위, #guide-patch-0640 바로 위에 온다", () => {
  const updateStart = index.indexOf('id="guide-update-notes"');
  const updateBlock = index.slice(updateStart, index.indexOf('id="guide-type-stat-top5"', updateStart));
  const listAt = updateBlock.indexOf('class="gb-body gb-update-list"');
  const zerothInner = updateBlock.indexOf('<details class="gb-post"', listAt);
  assert.ok(updateBlock.slice(zerothInner, zerothInner + 120).includes("guide-patch-0641"), "0641 must be first inside the fold");
  const firstInner = updateBlock.indexOf('<details class="gb-post"', zerothInner + 20);
  assert.ok(updateBlock.slice(firstInner, firstInner + 120).includes("guide-patch-06401"), "06401 must follow 0641");
  const secondInner = updateBlock.indexOf('<details class="gb-post"', firstInner + 20);
  assert.ok(updateBlock.slice(secondInner, secondInner + 120).includes("guide-patch-0640"), "0640 must follow 06401");
  assert.ok(updateBlock.includes("패치 카드 23건"));
  assert.ok(updateBlock.includes("v0.6.41(12/31)까지"));
});

test("#guide-patch-06401 뼈대: patch 카테고리 · 12/31 · v0.6.401 배지 · 한눈에 보기 · 섹션 불릿 · 번들 출처", () => {
  assert.ok(card.startsWith('<details class="gb-post" id="guide-patch-06401" data-guide-category="patch">'));
  assert.ok(card.includes('<span class="gb-post-meta"><span>업데이트</span><time datetime="2026-12-31">12/31</time></span>'));
  assert.ok(card.includes('<span class="gb-impact">v0.6.401</span>'));
  assert.ok(card.includes('<p class="gb-version">v0.6.401 · 2026-12-31 (파리)'));
  assert.ok(card.includes('class="gb-key-points"') && card.includes("<strong>한눈에 보기</strong>"));
  assert.ok(card.includes('class="gb-patch-grid"'));
  assert.ok((card.match(/class="gb-patch-section"/g) || []).length >= 4);
  assert.ok((card.match(/class="gb-patch-list"/g) || []).length >= 4);
  assert.ok((card.match(/<li>/g) || []).length >= 12, "섹션 불릿이 충분해야 한다");
  assert.ok(card.includes('class="gb-source"'));
  assert.ok(card.includes("https://pokecatch-online.app/bundle/app.95b6422fe0.js"));
  assert.ok(card.includes("facbf5cb7b"));
  assert.ok(card.includes('<a href="#guide-daycare-v0640">'));
  assert.ok(card.includes('<a href="#guide-type-top5">') && card.includes('<a href="#guide-type-stat-top5">'));
});

test("v0.6.401 변경이 카드에 모두 들어 있다: 키우미집 도우미 다듬기·메가진화 불가·편의성·버그 수정·코드 확인", () => {
  for (const text of [
    // 키우미집
    "일반·색이 다른 모습", "초상화 두 개", "새 도우미를 고른 다음", "내보낼 도우미",
    "비크티니", "\"+1\" 배지", "강해진 효과", "큰 화면", "맡긴 포켓몬 탭과 알 탭",
    "루베열매", "부화 시간을 더 이상 가리지 않습니다",
    // 편의성
    "주얼 가방", "지존의 주얼 18종", "아직 없는 것도", "아르세우스에게도 쓸 수 있다", "업데이트 노트", "펼쳐집니다",
    // 버그 수정
    "메가진화 포켓몬은 이제 도우미로 둘 수 없습니다", "둘 수 있었던 건 버그였습니다",
    "랭크는 그대로 가지고 컴퓨터로", "랭크에 쓴 주얼을 돌려받습니다",
    "친구가 다음 날 빌려줄 포켓몬", "자정(파리 시간)", "Quark 브라우저", "다른 기기에서 저장한 게임이 다시 열립니다",
    // 코드 확인
    "CONFIG", "179키", "POKEDEX", "910종", "learnAll", "MOVES", "685", "0건 차이",
    "스탯·기술 변경 없음", "SUPPORTS[효과].v", "rank×(rank+1)/2", "rankKeys",
    "Normal ou chromatique ?", "Touche celui à remplacer", "Les Mégas ne sont plus des supports",
    "Méga Suprême <strong>ou un Arceus {type}</strong>",
  ]) assert.ok(card.includes(text), "06401 card missing " + text);
  // 다른 JSON 카드와 마찬가지로 details/div/ul/li 짝이 맞는다.
  for (const tag of ["details", "div", "ul", "li", "summary", "aside", "p"]) {
    const open = (card.match(new RegExp("<" + tag + "[\\s>]", "g")) || []).length;
    const close = (card.match(new RegExp("</" + tag + ">", "g")) || []).length;
    assert.equal(open, close, `unbalanced ${tag}`);
  }
});

test("18타입 랭킹 카드 두 장에 v0.6.401 동일 확인 문구가 붙는다(스탯·기술 변경 0건)", () => {
  const stat = content.cards.find((c) => c.id === "guide-type-stat-top5").html;
  const top5 = content.cards.find((c) => c.id === "guide-type-top5").html;
  assert.ok(stat.includes("실게임 v0.6.40 기준 (v0.6.401 동일)"));
  assert.ok(stat.includes("v0.6.401") && stat.includes("facbf5cb7b") && stat.includes("변경 0건"));
  assert.ok(stat.includes("https://pokecatch-online.app/bundle/app.95b6422fe0.js"));
  assert.ok(top5.includes("실게임 v0.6.40 코드 검증 (v0.6.401 동일)"));
  assert.ok(top5.includes("v0.6.401") && top5.includes("facbf5cb7b") && top5.includes("변경 0건"));
  assert.ok(top5.includes("https://pokecatch-online.app/bundle/app.95b6422fe0.js"));
  // 기존 v0.6.40 기준 값·배지·출처는 그대로 남는다.
  assert.ok(stat.includes("4e68b45bee") && stat.includes("app.89f6c77a6f.js") && stat.includes('<span class="gb-impact">v0.6.40</span>'));
  assert.ok(top5.includes("4e68b45bee") && top5.includes("app.89f6c77a6f.js") && top5.includes('<span class="gb-impact">v0.6.40</span>'));
});
