const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.join(__dirname, "..");
const {loadContent, renderCards} = require("./helpers/guide-board-content.cjs");

// 2026-12-31 v0.6.401 구버전 공략 카드 6갈래 업데이트 + 엘리트 재조정 신규 카드.
const content = loadContent();
const byId = Object.fromEntries(content.cards.map((c) => [c.id, c]));
const card = (id) => {
  assert.ok(byId[id], "missing card: " + id);
  return byId[id].html;
};

test("content/guide-board.json: v0.6.401 구버전 공략 카드 6갈래 + 엘리트 재조정 신규 카드가 반영된다", () => {
  assert.equal(content.updatedAt, "2027-01-02T09:40:00+09:00");
  assert.equal(content.cards.length, 52);
  const topIds = content.cards.filter((c) => !c.parent).map((c) => c.id);
  assert.equal(topIds[0], "guide-update-notes");
  assert.equal(topIds[6], "guide-rare-uncommon-1231", "1/1 새 인포그래픽이 공략 카드 맨 위");
  assert.equal(topIds[7], "guide-daycare-supports-1231");
  assert.equal(topIds[8], "guide-arceus-raid-1230", "12/31 새 가이드");
  assert.equal(topIds[9], "guide-daycare-supports-1230");
  assert.equal(topIds[10], "guide-slaking-nerf-1230");
  assert.equal(topIds[11], "guide-elite-rebalance-v06401");
  assert.equal(topIds[12], "guide-daycare-v0640");
  const elite = byId["guide-elite-rebalance-v06401"];
  assert.equal(elite.category, "training");
  assert.equal(elite.parent, undefined);
  assert.ok(elite.html.startsWith('<details class="gb-post" id="guide-elite-rebalance-v06401" data-guide-category="training">'));
  const rendered = renderCards(content);
  assert.ok(rendered.includes('id="guide-elite-rebalance-v06401"'));
  for (const id of ["guide-arceus-boss", "guide-mega-raids", "guide-battle-tower-forms", "guide-underground-top10", "guide-underground-teams", "guide-candy-rankup", "guide-mega-top20"]) {
    const html = card(id);
    assert.ok(html.includes('<time datetime="2026-12-31">12/31</time>'), id + " date");
    assert.ok(html.includes('<span class="gb-impact">v0.6.401</span>'), id + " impact");
  }
});

test("엘리트 재조정 카드: 89종·BASE.hp 2.7·단계 곡선·추천 12마리·게임 승률/최적화만 다루고 #121 관련 내용은 없다", () => {
  const h = card("guide-elite-rebalance-v06401");
  for (const text of [
    "70 → 89종", "71 → 89종", "6 → 2.7", "62 → 81종", "71개",
    "뮤(151)", "49301~49317", "ELITE_ADJ", "ELITE_CHROMA", "ELITE_TIPS",
    "4.843", "3.085", "1.150", "2.308", "1.60", "0.505", "0.956", "1.055",
    "앞 6마리 출전", "뒤 6마리 대체", "예상 승률", "최적화", "5% 단위", "70% 이상 초록",
    "전설의 구역 50곳", "챕터 메가 레이드 10종", "72곳", "facbf5cb7b", "차이 0건",
  ]) assert.ok(h.includes(text), "elite card missing: " + text);
  for (const forbidden of ["#121", "ELITE_WORTH", "확장", "베타", "예측 모델"]) {
    assert.ok(!h.includes(forbidden), "elite card must not mention extension model: " + forbidden);
  }
});

test("guide-arceus-boss: 2차 방패 3줄·×1.5, 1% 4연속·피티 없음, 엘리트 I~V, godStat·신들의 신", () => {
  const h = card("guide-arceus-boss");
  for (const text of [
    "아르세우스 월드보스 가이드 (v0.6.401)", "2차 방패", "세 줄", "×1.5", "하루 3번", "매번 다른",
    "4연속", "피티 없음", "회차당 1마리", "지존의 주얼", "색이 다른 아르세우스", "레이드마다",
    "2/3", "1/3", "심판의뭉치", "godStat", "18폼", "+20%", "적응", "신들의 신", "지하통로",
    "11,867", "12,970", "0.48", "24초", "25초", "26초",
  ]) assert.ok(h.includes(text), "arceus card missing: " + text);
});

test("guide-mega-raids: 화요일 전설 메가 선택제(08:00~08:00 KST·8종 4포스터·250회 +0.1%p)와 애터열매 1시간 연장", () => {
  const h = card("guide-mega-raids");
  for (const text of [
    "화요일 전설 메가 레이드", "화요일 08:00 ~ 수요일 08:00 KST", "8종", "4개 포스터", "메가뮤츠 X", "메가디안시", "메가라티아스", "원시가이오가",
    "250번 놓친 뒤", "+0.1%p", "다음 화요일에도 이어집니다", "서버가 정합니다", "12/01 뮤츠X/Y", "2027-01-05 디안시",
    "지존의 주얼", "프레임", "정확히 1시간", "최소 1시간 동안 레이드가 사라집니다", "14.68 → 9.29", "0.4 → 0.447",
  ]) assert.ok(h.includes(text), "mega raids card missing: " + text);
});

test("guide-battle-tower-forms: 201·211·221층 색이 다른 보스 +15%를 v0.6.40 규칙으로 추가", () => {
  const h = card("guide-battle-tower-forms");
  for (const text of ["201층부터", "211층부터", "221층부터", "1마리", "2마리", "3마리", "색이 다른 모습", "능력치 15%", "TOWER.SHINY {FLOORS:[201,211,221], STAT:15}", "v0.6.401에서도 이 값이 유지"]) {
    assert.ok(h.includes(text), "tower card missing: " + text);
  }
});

test("guide-underground-top10·teams: LOOT 8밴드·250층·나무열매 제외·경비 g·geode4 0.45 반영", () => {
  const top = card("guide-underground-top10");
  for (const text of [
    "v0.6.40 지하통로 보상 변경", "LOOT 8밴드", "BANDS 7 → 8칸", "[1, 25, 50, 75, 100, 150, 200, 250]",
    "berry·berry2·starf-berry", "PAST", "경비 굴림", "g", "250층 밴드", "geode4", "0.45", "0.57",
    "12→13.9", "15→17.4", "617→636.8", "13.9", "17.4", "774.8", "636.8", "11.3", "11.6",
  ]) assert.ok(top.includes(text), "underground top10 missing: " + text);
  const teams = card("guide-underground-teams");
  for (const text of ["현재 게임은 v0.6.401", "v0.6.40 보상 변경", "12개 구역", "v0.6.33 기준 <strong>6개 테마</strong>"]) {
    assert.ok(teams.includes(text), "underground teams missing: " + text);
  }
});

test("guide-candy-rankup: 12/18 사탕 규칙은 v0.6.401 동일, v0.6.40 learnAll 41개체·종족값 4종 반영", () => {
  const h = card("guide-candy-rankup");
  for (const text of [
    "12월 18일 기준 · v0.6.401 동일", "learnAll 41개체", "CONFIG·BASE_EXP 차이 0건",
    "마릴리 (184)", "공격 50 → <strong>90</strong>", "파르토 (660)", "공격 56 → <strong>95</strong>",
    "요가램 (308)", "공격 60 → <strong>100</strong>", "게을킹 (289)", "공격 160 → <strong>100</strong>",
    "(a) 기술이 새로 추가된 베이스 20종", "리자몽 (6)", "드래곤클로 44", "원시그란돈 (73831)", "히트스탬프 66",
    "(b) 메가 폼 15개체", "메가엘레이드 (74751)", "깜짝베기 85",
    "(c) 기술 추가 없이 레벨·출처만 바뀐 6개체", "하이드로펌프(65) 삭제", "지오컨트롤 55→65", "전용 위력 <strong>130</strong>",
  ]) assert.ok(h.includes(text), "candy card missing: " + text);
  const baseRows = h.slice(h.indexOf("(a) 기술이 새로 추가된 베이스 20종"), h.indexOf("(b) 메가 폼 15개체"));
  assert.equal((baseRows.match(/<th scope="row">/g) || []).length, 20, "20 base species");
  const megaRows = h.slice(h.indexOf("(b) 메가 폼 15개체"), h.indexOf("(c) 기술 추가 없이"));
  assert.equal((megaRows.match(/<th scope="row">/g) || []).length, 14, "14 mega rows (Mega Charizard X+Y share one row = 15 forms)");
});

test("guide-mega-top20: v0.6.401 점검 상자 — 지하통로 유효, 엘리트 V는 v0.6.33 원본 참고용", () => {
  const h = card("guide-mega-top20");
  for (const text of [
    "v0.6.401 번들 점검", "지하통로 1~5위 = 그대로", "엘리트 V 1~5위·통합 S/A/B = v0.6.33 원본(재검증 안 됨)",
    "ELITE.BASE.hp</code> 6→2.7", "ELITE_TIPS</code> 81종", "참고용", "guide-elite-rebalance-v06401", "guide-mega-raids",
  ]) assert.ok(h.includes(text), "mega top20 card missing: " + text);
});
