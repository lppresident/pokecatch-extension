const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.join(__dirname, "..");

// Game v0.6.40 (2026-12-31, build 4e68b45bee, app.89f6c77a6f.js): daycare overhaul (level 1~8, helpers,
// Ditto helper, hatching), Arceus second shield/elite/adaptation/God of gods frame, Tuesday legendary
// mega raid picker + pity, elite 71 rebalance + win odds/optimiser, stat 4 species, move rules, region
// move button, tower 201+ shiny bosses, underground loot change, community removals.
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
const cardAt = index.indexOf('id="guide-patch-0640"');
assert.ok(cardAt > 0, "guide-patch-0640 missing in rendered board");
const card = sliceDetails(index, index.lastIndexOf("<details", cardAt));

test("content/guide-board.json: #guide-patch-0640은 #guide-update-notes 자식 patch 카드이고 updatedAt은 12/31이다", () => {
  const saved = content.cards.find((c) => c.id === "guide-patch-0640");
  assert.ok(saved, "guide-patch-0640 missing");
  assert.equal(saved.category, "patch");
  assert.equal(saved.parent, "guide-update-notes");
  assert.ok(content.updatedAt.startsWith("2027-01-01"));
  assert.equal(content.cards.length, 46);
  // 업데이트 노트 묶음 요약이 22건 / v0.6.401(12/31)으로 갱신됐다(최신 카드 #guide-patch-06401 · 이 카드는 그 아래).
  const parent = content.cards.find((c) => c.id === "guide-update-notes");
  assert.ok(parent.html.includes('<time datetime="2026-12-31">12/31</time>'));
  assert.ok(parent.html.includes("패치 카드 23건 · v0.6.41(12/31)까지"));
  assert.ok(parent.html.includes('<span class="gb-impact">v0.6.41</span>'));
});

test("#guide-patch-0640은 #guide-patch-06401 바로 아래, #guide-patch-06354 바로 위에 온다", () => {
  const updateStart = index.indexOf('id="guide-update-notes"');
  const updateBlock = index.slice(updateStart, index.indexOf('id="guide-type-stat-top5"', updateStart));
  const listAt = updateBlock.indexOf('class="gb-body gb-update-list"');
  const zerothInner = updateBlock.indexOf('<details class="gb-post"', listAt);
  assert.ok(updateBlock.slice(zerothInner, zerothInner + 120).includes("guide-patch-0641"), "0641 must be first inside the fold");
  const firstInner = updateBlock.indexOf('<details class="gb-post"', zerothInner + 20);
  assert.ok(updateBlock.slice(firstInner, firstInner + 120).includes("guide-patch-06401"), "06401 must follow 0641");
  const secondInner = updateBlock.indexOf('<details class="gb-post"', firstInner + 20);
  assert.ok(updateBlock.slice(secondInner, secondInner + 120).includes("guide-patch-0640"), "0640 must follow 06401");
  const thirdInner = updateBlock.indexOf('<details class="gb-post"', secondInner + 20);
  assert.ok(updateBlock.slice(thirdInner, thirdInner + 120).includes("guide-patch-06354"), "06354 must follow 0640");
  assert.ok(updateBlock.includes("패치 카드 23건"));
  assert.ok(updateBlock.includes("v0.6.41(12/31)까지"));
});

test("#guide-patch-0640 뼈대: patch 카테고리 · 12/31 · v0.6.40 배지 · 한눈에 보기 · 섹션 불릿 · 번들 출처", () => {
  assert.ok(card.startsWith('<details class="gb-post" id="guide-patch-0640" data-guide-category="patch">'));
  assert.ok(card.includes('<span class="gb-post-meta"><span>업데이트</span><time datetime="2026-12-31">12/31</time></span>'));
  assert.ok(card.includes('<span class="gb-impact">v0.6.40</span>'));
  assert.ok(card.includes('<p class="gb-version">v0.6.40 · 2026-12-31 (파리)'));
  assert.ok(card.includes('class="gb-key-points"') && card.includes("<strong>한눈에 보기</strong>"));
  assert.ok(card.includes('class="gb-patch-grid"'));
  assert.ok((card.match(/class="gb-patch-section"/g) || []).length >= 6);
  assert.ok((card.match(/class="gb-patch-list"/g) || []).length >= 6);
  assert.ok((card.match(/<li>/g) || []).length >= 18, "섹션 불릿이 충분해야 한다");
  assert.ok(card.includes('class="gb-source"'));
  assert.ok(card.includes("https://pokecatch-online.app/bundle/app.89f6c77a6f.js"));
  assert.ok(card.includes("4e68b45bee"));
  assert.ok(card.includes('<a href="#guide-daycare-v0640">'));
});

test("v0.6.40 큰 줄기가 카드에 모두 들어 있다: 키우미집·아르세우스·전설 메가·엘리트 재조정·스탯/기술·편의·커뮤니티", () => {
  for (const text of [
    // 키우미집
    "살아 있는 공원", "레벨 1~8", "도우미 18종", "메타몽도 도우미", "×1.03", "×1.25",
    "4시간 30분", "3시간 30분", "사탕", "3→", "30", "16시간", "상호작용 50가지", "분위기 메이커",
    // 아르세우스 레이드
    "두 번째 방패", "세 줄", "하루 3번", "매번 다른 포켓몬", "×1.5", "24시간 더",
    // 아르세우스 엘리트·내 팀
    "매주 세 가지 타입", "심판의뭉치", "지존의 주얼", "색이 다른 아르세우스", "적응", "+1%", "+20%",
    "신들의 신", "아르세우스끼리 싸울 수 없고",
    // 전설 메가 선택제
    "메가뮤츠X/Y", "메가라티아스/라티오스", "원시그란돈", "메가디안시", "250번째로 놓친 볼부터", "+0.1%",
    // 엘리트 재조정·승률·최적화
    "71개 배틀", "맛 취향", "최적화 부활", "예상 승률", "초록·주황·빨강", "많이 고른 포켓몬",
    // 포켓몬·기술
    "마릴리", "파르토", "요가램", "게을킹", "지오컨트롤", "130", "히트스탬프", "객기", "묵사발", "드래곤클로",
    // 그 밖
    "지방 이동", "201/211/221층", "+15%", "250층", "지하통로", "새 소식 창", "피아나", "메가레쿠쟈",
    "1시간 안에 온라인 저장", "공격 애니메이션", "문의", "알리페이", "위챗페이",
    // 코드 확인
    "ELITE.BASE.hp", "2.7", "ELITE_ADJ", "89", "ELITE_CHROMA", "ELITE_TIPS", "HATCH_MIN", "270",
    "SHINY_CANDY_MULT", "DUPLICATE_CANDIES", "MEGA_RAID.PITY", "0.001", "TOWER.SHINY",
    "ARCEUS_FORM_STAT", "ARCEUS_ALL_STAT", "ELITE_WORTH", "5~95%", "POWER_IF", "POWER_HP", "WHATS_NEW",
  ]) assert.ok(card.includes(text), "0640 card missing " + text);
  // 표 밖(HTML 태그로 오인되는) 표기는 이스케이프돼 있어야 한다.
  assert.ok(card.includes("judgment-&lt;타입&gt;"));
  assert.ok(!card.includes("judgment-<타입>"));
  // 다른 JSON 카드와 마찬가지로 details/div/ul/li 짝이 맞는다.
  for (const tag of ["details", "div", "ul", "li", "summary", "aside", "p"]) {
    const open = (card.match(new RegExp("<" + tag + "[\\s>]", "g")) || []).length;
    const close = (card.match(new RegExp("</" + tag + ">", "g")) || []).length;
    assert.equal(open, close, `unbalanced ${tag}`);
  }
});
