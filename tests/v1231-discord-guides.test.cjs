const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.join(__dirname, "..");
const {loadContent, renderCards, loadSiteIndexHtml} = require("./helpers/guide-board-content.cjs");

// 2026-12-31 @destryyy Discord #guide-and-tips 새 가이드 3종 (12/30 ARCEUS GUIDE, 12/30 DAYCARE GUIDE, 12/30 RIP SLAKING).
// v0.6.40 기준 인포그래픽 — content/guide-board.json + assets/guide-1231 + #sources 출처 카드.
const content = loadContent();
const byId = Object.fromEntries(content.cards.map((c) => [c.id, c]));
const card = (id) => {
  assert.ok(byId[id], "missing card: " + id);
  return byId[id].html;
};
const index = loadSiteIndexHtml();

const NEW_CARDS = [
  ["guide-arceus-raid-1230", "training", "arceus-raid-v0640.webp"],
  ["guide-daycare-supports-1230", "training", "daycare-supports-v0640.webp"],
  ["guide-slaking-nerf-1230", "ranking", "slaking-nerf-v0640.webp"],
];

test("content/guide-board.json: 12/31 @destryyy 새 가이드 3종이 #guide-update-notes 아래 공략 카드 맨 위에 온다", () => {
  assert.equal(content.updatedAt, "2027-01-02T20:55:00+09:00");
  assert.equal(content.cards.length, 53);
  const topIds = content.cards.filter((c) => !c.parent).map((c) => c.id);
  assert.equal(topIds[0], "guide-update-notes");
  assert.deepEqual(topIds.slice(8, 11), NEW_CARDS.map((c) => c[0]), "12/31 카드는 1/1 카드 뒤(최신순)");
  assert.deepEqual(topIds.slice(11, 13), ["guide-elite-rebalance-v06401", "guide-daycare-v0640"], "기존 최신 카드 순서 유지");
  const rendered = renderCards(content);
  for (const [id] of NEW_CARDS) {
    assert.ok(rendered.includes('id="' + id + '"'));
    assert.equal(byId[id].parent, undefined);
  }
});

test("세 카드는 요약 박스·여러 소제목·출처·원본 인포그래픽 접이식을 갖추고 한 문단 통짜가 아니다", () => {
  for (const [id, category, file] of NEW_CARDS) {
    const h = card(id);
    assert.equal(byId[id].category, category);
    assert.ok(h.startsWith('<details class="gb-post" id="' + id + '" data-guide-category="' + category + '">'), id + " opener");
    assert.ok(h.includes('<time datetime="2026-12-31">12/31</time>'), id + " date");
    assert.ok(h.includes('<span class="gb-impact">v0.6.40</span>'), id + " impact");
    assert.ok(h.includes('class="gv-banner"'), id + " banner");
    assert.ok(h.includes('class="gb-key-points"'), id + " at-a-glance box");
    assert.ok(h.includes("</ul></div>"), id + " bullet list closed");
    assert.ok(h.includes('class="gb-source"'), id + " source line");
    assert.ok(h.includes("@destryyy"), id + " credit");
    assert.ok(/https:\/\/discord\.com\/channels\/1558172928649207899\/1572678629161443501\/\d+/.test(h), id + " discord source");
    assert.ok(h.includes('class="fold gb-image-full gb-orig"'), id + " original infographic fold");
    assert.ok(h.includes('src="assets/guide-1231/' + file + '"'), id + " img");
    assert.ok(h.includes('href="assets/guide-1231/' + file + '"'), id + " original link");
    assert.ok(h.includes('loading="lazy"'), id + " lazy");
    assert.ok(!/<script/i.test(h), id + " no script");
    assert.ok(!/src="https?:\/\//.test(h), id + " no hotlinked image");
    assert.ok(!h.includes("@@"), id + " no placeholder token");
    // 이미지·썸네일 파일이 실제로 있고 용량이 충분하다.
    const img = path.join(root, "assets/guide-1231", file);
    assert.ok(fs.existsSync(img) && fs.statSync(img).size > 10000, "image file missing: " + file);
    const thumb = path.join(root, "assets/source-thumbnails", file.replace(/\.webp$/, "-thumb.webp"));
    assert.ok(fs.existsSync(thumb) && fs.statSync(thumb).size > 1000, "thumbnail missing: " + thumb);
  }
});

test("아르세우스 레이드 카드: 5단계·1차 방패·포획 1%·2차 방패 3줄·엘리트 I~IV·V 색이 다른 아르세우스·딜러 6인·포획 25초", () => {
  const h = card("guide-arceus-raid-1230");
  for (const text of [
    "금요일 18시(파리)", "최대 3일", "하루 3번", "새 팀", "공격·특공만",
    "24시간", "1%", "레이드당 1마리", "세 줄", "18폼", "현재 줄만",
    "×1.5", "24시간 연장", "최고급 보석 1개", "3타입 중", "지하통로 해금",
    "열매 사용 불가", "색이 다른 아르세우스", "타입으로 고정",
    "메가뮤츠Y", "테오키스(어택폼)", "블랙큐레무", "굴레를 벗어난 후파", "램펄드", "레지기가스",
    "메가헤라크로스", "버섯모", "테라키온", "메로엣타(스텝폼)", "괴력몬", "엘레이드", "노보청", "26초", "25초",
    "아르세우스와 싸울 수 없습니다", "1588073312213274714",
  ]) assert.ok(h.includes(text), "arceus raid card missing: " + text);
  assert.equal((h.match(/class="gv-phase"/g) || []).length, 5, "5 raid phases");
  assert.equal((h.match(/<span class="gv-six-rank">/g) || []).length, 6, "six shield dealers");
});

test("키우미집 도우미 카드: 메타몽 알 생산 조건·Lv.4 2,500pt·목표별 랭크 V 수치·세레비·진화 금지·두 파트너 주의", () => {
  const h = card("guide-daycare-supports-1230");
  for (const text of [
    "알 생산에는 메타몽 필수", "Lv 4(2,500점)", "랭크 V = 보석 15개", "최소 6시간",
    "지그제구리", "+1개/일", "최대 +6개/일",
    "핑복", "4시간 25분", "3시간 30분", "쌍둥이 5% → 20%",
    "밀탱크", "Lv 10", "Lv 60",
    "다부니", "+5%", "+50%",
    "요가랑", "둔타", "무우마", "+8%", "+80%", "격투·에스퍼·강철", "불꽃·바위·땅", "고스트·악·전기",
    "꼴깍몬", "36시간마다", "4시간마다",
    "바닐프티 또는 세꿀버리", "M · 30분마다", "특대 · 18분마다",
    "나옹", "2,000₽/h", "30,000₽/h",
    "디그다", "20시간마다", "3시간 30분마다", "포리스트배지",
    "세레비", "16시간", "12시간", "진화시키지 마세요", "직구리", "두 파트너 = 메타몽 없음 = 알 없음",
    "동안", "1588062994510782506",
  ]) assert.ok(h.includes(text), "daycare supports card missing: " + text);
  assert.equal((h.match(/<tbody>.*<\/tbody>/s)[0].match(/<tr>/g) || []).length, 11, "11 partner rows");
});

test("게을킹 너프 카드: 종족값 3종·10위/10·941→593·40/52→13/52·+9층→동률·100%→63%·14→2·HP·방어 유지·대체 3종·종길 +25%", () => {
  const h = card("guide-slaking-nerf-1230");
  for (const text of [
    "공격 <strong>160→100</strong>", "스피드 <strong>100→60</strong>", "특공 <strong>95→60</strong>",
    "피카츄(스피드 90)", "10위/10", "941 → 593", "잠만보 이하",
    "40 / 52", "13 / 52", "+9층", "동률", "100%", "63%", "14", "2",
    "HP 150·방어 100은 그대로", "지하통로 탱커", "한카리아스", "마기라스", "램펄드",
    "종길(노먼) 체육관 팀", "+25%", "1588054765672337421",
  ]) assert.ok(h.includes(text), "slaking card missing: " + text);
});

test("#sources에 12/31 새 가이드 3종 출처 카드와 썸네일이 추가된다", () => {
  const srcStart = index.indexOf('<section id="sources"');
  const src = index.slice(srcStart, index.indexOf("</section>", srcStart));
  assert.ok(src.includes("12월 31일 <strong>@destryyy 새 가이드 3종</strong>"));
  assert.equal((src.match(/<div class="source-entry">/g) || []).length, 32);
  for (const [id, , file] of NEW_CARDS) {
    const thumb = file.replace(/\.webp$/, "-thumb.webp");
    assert.ok(src.includes('src="assets/source-thumbnails/' + thumb + '"'), "source thumb missing: " + thumb);
    assert.ok(src.includes('href="assets/guide-1231/' + file + '"'), "source link missing: " + file);
    assert.ok(src.includes('href="#' + id + '"'), "source card link missing: " + id);
  }
});

test("키우미집 조건·특대 보상 정정 및 Safari 내장 공략 동기화", () => {
  const h = card("guide-daycare-supports-1230");
  assert.match(h, /알 생산에는 메타몽 필수/);
  assert.match(h, /알이 필요 없다면 메타몽 없이 경험치·재화 도우미/);
  assert.match(h, /특대 · 18분마다/);
  assert.doesNotMatch(h, /메타몽이 첫 도우미 자리를 항상 차지/);
  const native = fs.readFileSync(path.join(root, "extension/native-guide-data.js"), "utf8");
  const snapshot = JSON.parse(native.split("const nativeGuideData = ")[1].trim().replace(/;$/, ""));
  for (const [id, , file] of NEW_CARDS) {
    const offline = snapshot.cards.find(c => c.id === id);
    assert.ok(offline, "missing offline card: " + id);
    assert.equal(snapshot.art["assets/guide-1231/" + file], undefined, "full guide art must not be embedded: " + file);
    assert.match(snapshot.fallbackArt["assets/guide-1231/" + file], /^data:image\/webp;base64,/);
    assert.ok((offline.header + offline.body).includes('data-native-guide-full="https://lppresident.github.io/pokecatch-extension/assets/guide-1231/' + file + '"'), "absolute guide image url: " + file);
  }
  const correction = snapshot.cards.find(c => c.id === "guide-daycare-supports-1230").body;
  assert.match(correction, /특대 · 18분마다/);
  assert.match(correction, /알이 필요 없다면 메타몽 없이/);
  const safari = fs.readFileSync(path.join(root, "downloads/pokecatch-guide-safari.user.js"), "utf8");
  assert.ok(safari.includes(native), "Safari native guide snapshot out of sync");
});
