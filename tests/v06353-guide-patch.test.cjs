const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.join(__dirname, "..");

// Game v0.6.353 (build fcec65bbe0, app.a8d6877e98.js): X (Twitter) browser save warning,
// Google login blocked notice on X, bug-report Discord channel, trainer card portrait preview,
// friend gauge formula, trade wishlist badge, underground type icon size, PC team tile size.
// plus InsomniacPillow's 12/28 BATTLE TOWER FORMS GUIDE infographic card.
// No data/CONFIG changes, so the extension data and simulator stay unchanged.
const {loadSiteIndexHtml} = require("./helpers/guide-board-content.cjs");
const index = loadSiteIndexHtml(); // index.html + content/guide-board.json 카드를 브라우저처럼 렌더한 HTML
const safari = fs.readFileSync(path.join(root, "downloads/pokecatch-guide-safari.user.js"), "utf8");
const boardCss = fs.readFileSync(path.join(root, "guide-board.css"), "utf8");
const dataSrc = fs.readFileSync(path.join(root, "extension/shiny-trade-data.js"), "utf8");
const dataContext = vm.createContext({});
vm.runInContext(dataSrc + "\nglobalThis.shinyTradeData = shinyTradeData;", dataContext);
const data = dataContext.shinyTradeData;
const iconData = JSON.parse(
  fs.readFileSync(path.join(root, "pokemon-icon-data.js"), "utf8")
    .replace(/^\s*globalThis\.pokemonIconData\s*=\s*/, "")
    .trim()
    .replace(/;$/, ""),
);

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
function cardBlock(id) {
  const at = index.indexOf('id="' + id + '"');
  assert.ok(at > 0, "missing card: " + id);
  return sliceDetails(index, index.lastIndexOf("<details", at));
}
function count(text, needle) {
  return text.split(needle).length - 1;
}

test("#guide-patch-06401, #guide-patch-0640, #guide-patch-06354 and #guide-patch-06353 are the newest patch cards inside #guide-update-notes", () => {
  const updateStart = index.indexOf('id="guide-update-notes"');
  const updateBlock = index.slice(updateStart, index.indexOf('id="guide-type-stat-top5"', updateStart));
  const listAt = updateBlock.indexOf('class="gb-body gb-update-list"');
  const zerothInner = updateBlock.indexOf('<details class="gb-post"', listAt);
  assert.ok(updateBlock.slice(zerothInner, zerothInner + 120).includes("guide-patch-0641"), "0641 must be first inside the fold");
  const firstInner = updateBlock.indexOf('<details class="gb-post"', zerothInner + 20);
  assert.ok(updateBlock.slice(firstInner, firstInner + 120).includes("guide-patch-06401"), "06401 must follow 0641");
  const secondInner = updateBlock.indexOf('<details class="gb-post"', firstInner + 20);
  assert.ok(updateBlock.slice(secondInner, secondInner + 120).includes("guide-patch-0640"), "0640 must be second inside the fold");
  const thirdInner = updateBlock.indexOf('<details class="gb-post"', secondInner + 20);
  assert.ok(updateBlock.slice(thirdInner, thirdInner + 120).includes("guide-patch-06354"), "06354 must be third inside the fold");
  const fourthInner = updateBlock.indexOf('<details class="gb-post"', thirdInner + 20);
  assert.ok(updateBlock.slice(fourthInner, fourthInner + 120).includes("guide-patch-06353"), "06353 must be fourth inside the fold");
  assert.ok(updateBlock.includes("패치 카드 23건"));
  assert.ok(updateBlock.includes("v0.6.41(12/31)까지"));
  assert.ok(updateBlock.includes('<time datetime="2026-12-31">12/31</time>'));

  const c353 = cardBlock("guide-patch-06353");
  assert.ok(c353.includes('data-guide-category="patch"'));
  assert.ok(c353.includes('<span class="gb-impact">v0.6.353</span>'));
  assert.ok(c353.includes('class="gb-key-points"') && c353.includes("<strong>한눈에 보기</strong>"));
  assert.ok(c353.includes('class="gb-patch-section"') && c353.includes('class="gb-patch-list"'));
  for (const text of ["X(트위터)", "Discord로 로그인", "Google", "1577658665635291146", "/Twitter/", "max-height: 500px", "12/29 04:28 KST", "app.a8d6877e98.js"]) {
    assert.ok(c353.includes(text), "06353 missing " + text);
  }

  const c352 = cardBlock("guide-patch-06352");
  assert.ok(c352.includes('data-guide-category="patch"'));
  assert.ok(c352.includes('<span class="gb-impact">v0.6.352</span>'));
  assert.ok(c352.includes('class="gb-key-points"') && c352.includes("<strong>한눈에 보기</strong>"));
  assert.ok(c352.includes('class="gb-patch-section"') && c352.includes('class="gb-patch-list"'));
  for (const text of ["21/40", "위시리스트", "52.5%", "tileScale", "66", ":lang(ja)", "310px", "12/29 03:01 KST", "app.a8d6877e98.js"]) {
    assert.ok(c352.includes(text), "06352 missing " + text);
  }
});

test("#guide-patch-notes records 144 entries at v0.6.354 with the latest three details", () => {
  const notesStart = index.indexOf('id="guide-patch-notes"');
  const notes = index.slice(notesStart, index.indexOf("</details>", notesStart));
  assert.ok(notes.includes("인게임 변경 기록 144건 · v0.6.354(12/29) 기준"));
  assert.ok(notes.includes("144건 · 2026-10-10 ~ 2026-12-29"));
  assert.ok(notes.includes("최근 3개 버전(v0.6.354 / v0.6.353 / v0.6.352)"));
  for (const h of ["<h4>v0.6.354 · ", "<h4>v0.6.353 · ", "<h4>v0.6.352 · "]) {
    assert.ok(notes.includes(h), "missing detail: " + h);
  }
  assert.ok(!notes.includes("<h4>v0.6.35 · "));
  assert.ok(!notes.includes("<h4>v0.6.342 · "));
  assert.ok(notes.includes("<strong>v0.6.35 · 지하통로 새 테마"));
  assert.ok(notes.includes("<strong>v0.6.342 · 제안 취소 수수료 안내"));
  assert.ok(notes.includes("144건 전수 확인"));
  assert.ok(notes.includes("게임 v0.6.354 변경 기록"));
});

test("#guide-battle-tower-forms infographic card sits at the top right below #guide-update-notes with Korean gv-* visuals", () => {
  const updateAt = index.indexOf('id="guide-update-notes"');
  const undergroundAt = index.indexOf('id="guide-underground-top10"');
  const towerAt = index.indexOf('id="guide-battle-tower"');
  const formsAt = index.indexOf('id="guide-battle-tower-forms"');
  const typeTop5At = index.indexOf('id="guide-type-top5"');
  assert.ok(formsAt > 0 && formsAt < towerAt, "forms card must precede the battle tower card");
  assert.ok(updateAt < typeTop5At && typeTop5At < formsAt && formsAt < undergroundAt, "type-top5 then forms card sit right after #guide-update-notes");
  const block = cardBlock("guide-battle-tower-forms");
  assert.ok(block.startsWith('<details class="gb-post" id="guide-battle-tower-forms" data-guide-category="tower"'));
  const summary = block.slice(0, block.indexOf("</summary>") + 10);
  assert.ok(summary.includes("<strong>배틀타워 폼 가이드 — 어떤 폼이 탑에 오르나</strong>"));
  assert.ok(summary.includes('<time datetime="2026-12-31">12/31</time>'));
  assert.ok(summary.includes('<span class="gb-impact">v0.6.401</span>'));
  assert.ok(summary.includes('<span class="gb-expand"'));
  const body = block.slice(block.indexOf('<div class="gb-body">'));
  assert.ok(body.includes('class="gv-banner"'));
  assert.ok(body.includes('class="gb-key-points"'));
  assert.ok(body.includes('<details class="fold gb-image-full gb-orig">'));
  assert.ok(body.includes('href="assets/guide-1229/battle-tower-forms.webp"'));
  assert.ok(body.includes('src="assets/guide-1229/battle-tower-forms.webp"'));
  assert.ok(body.includes('width="1775" height="5500"'));
  assert.ok(body.includes('loading="lazy"'));
  assert.ok(body.includes('class="gb-source"'));
  assert.ok(body.includes("InsomniacPillow"));
  assert.ok(body.includes("https://discord.com/channels/1558172928649207899/1572678629161443501/1587227449534447646"));
  assert.ok(!/<script/i.test(body), "no script inside card body");
  assert.ok(!/src="https?:\/\//.test(body), "no hotlinked images inside card body");
  // 11 shared-spot species zones (8 same total + 3 different totals) and 46 form chips
  assert.equal(count(block, '<article class="gv-zone"'), 11);
  assert.equal(count(block, 'class="gv-chip"'), 46);
  assert.equal(count(block, 'class="gv-kpi"'), 6, "3 core rules + 3 floor-level boxes");
  assert.equal(count(block, 'class="gv-warn"'), 1, "banned-elsewhere callout");
  assert.equal(count(block, 'class="gv-notes"'), 1);
  for (const text of ["가장 강한 1마리", "같은 종은 한 자리", "대체 불가", "아르세우스는 1자리", "다른 팀에서는 금지", "폼마다 각자 한 자리", "6마리 선발", "Lv.100", "28층", "HP는 층 사이에 회복되지 않습니다", "고유(unique)", "키우미집", "201층부터", "211층부터", "221층부터", "TOWER.SHINY", "능력치 15%"]) {
    assert.ok(block.includes(text), "infographic missing " + text);
  }
  for (const species of ["테오키스", "게노세크트", "기라티나", "토네로스", "볼트로스", "랜드로스", "쉐이미", "메로에타", "로토무", "큐레무", "후파"]) {
    assert.ok(block.includes("<h4>" + species + "</h4>"), "missing zone: " + species);
  }
  for (const total of ["440", "520", "660", "700", "600", "680"]) {
    assert.ok(block.includes(">" + total + "<"), "missing base total: " + total);
  }
  const keys = [...block.matchAll(/data-guide-pokemon="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(keys.length, 46);
  for (const key of new Set(keys)) {
    assert.ok(iconData.named[key] || iconData.sprites?.[key], "unresolved sprite key: " + key);
    if (iconData.sprites?.[key]) assert.ok(fs.existsSync(path.join(root, iconData.sprites[key])), "missing sprite asset: " + iconData.sprites[key]);
  }
  // 로토무 6폼과 게노세크트 드라이브 4종은 각각 다른 폼 스프라이트를 쓴다(기본형 중복 금지).
  const chipKeys = [...block.matchAll(/<li class="gv-chip"><span class="gv-mon" data-guide-pokemon="([^"]+)"[\s\S]*?<strong>([^<]+)<\/strong>/g)].map((m) => [m[1], m[2]]);
  assert.equal(chipKeys.length, 46);
  for (const [form, sprite] of [["테오키스", 386], ["게노세크트", 649], ["기라티나", 487], ["토네로스", 641], ["볼트로스", 642], ["랜드로스", 645], ["쉐이미", 492], ["메로엣타", 648], ["로토무", 479], ["큐레무", 646], ["후파", 720]]) {
    assert.equal(iconData.named[form], sprite, "base form sprite changed: " + form);
  }
  const resolve = (key) => iconData.sprites?.[key] || iconData.named[key];
  const rotomKeys = chipKeys.filter(([k]) => k.startsWith("로토무")).map(([k]) => k);
  assert.deepEqual(rotomKeys, ["로토무", "로토무 (rotom-heat)", "로토무 (rotom-wash)", "로토무 (rotom-frost)", "로토무 (rotom-fan)", "로토무 (rotom-mow)"]);
  assert.equal(new Set(rotomKeys.map(resolve)).size, 6);
  const genesectKeys = chipKeys.filter(([k]) => k.startsWith("게노세크트")).map(([k]) => k);
  assert.equal(new Set(genesectKeys.map(resolve)).size, 5);
  assert.ok(genesectKeys.includes("게노세크트 (genesect-douse)") && genesectKeys.includes("게노세크트 (genesect-chill)"));
  // CSS helpers already exist in the guide board stylesheet
  assert.ok(boardCss.includes(".gv-banner") && boardCss.includes(".gv-kpis") && boardCss.includes(".gv-zone-grid") && boardCss.includes(".gv-warn") && boardCss.includes(".gv-notes"));
});

test("battle tower forms assets and #sources entry exist", () => {
  const img = path.join(root, "assets/guide-1229/battle-tower-forms.webp");
  const thumb = path.join(root, "assets/source-thumbnails/battle-tower-forms-thumb.webp");
  assert.ok(fs.existsSync(img) && fs.statSync(img).size > 100000);
  assert.ok(fs.existsSync(thumb) && fs.statSync(thumb).size > 1000);
  const srcStart = index.indexOf('<section id="sources"');
  const src = index.slice(srcStart, index.indexOf("</section>", srcStart));
  assert.ok(src.includes("12월 26~28일 <strong>@destryyy 갱신본 8종</strong>, 그리고 12월 29일 <strong>InsomniacPillow 배틀타워 폼 가이드</strong>"));
  assert.ok(src.includes('src="assets/source-thumbnails/battle-tower-forms-thumb.webp"'));
  assert.ok(src.includes('href="assets/guide-1229/battle-tower-forms.webp"'));
  assert.ok(src.includes('href="#guide-battle-tower-forms"'));
  assert.ok(src.includes("배틀타워 폼 가이드: InsomniacPillow (12/29)"));
  assert.equal(count(src, '<div class="source-entry">'), 23);
});

test("v0.6.353 bundle evidence and version markers are recorded", () => {
  const doc = fs.readFileSync(path.join(root, "docs/v06353-bundle-diff.md"), "utf8");
  assert.ok(doc.includes("app.a8d6877e98.js"));
  assert.ok(doc.includes("a8d6877e98abb0276c9a0520c0fdcd29f847709432fad74938eeda8596b06623"));
  assert.ok(doc.includes("0c8d40560eda3ec3f61e1c51d5513f4e07a0555a120a3da05ada5f1bf15c0e93"));
  assert.ok(doc.includes("33f7decaf563bcf0831e6db1f220e2d039dc58904dfcb71c259a0f752d32ed75"));
  assert.ok(doc.includes("fcec65bbe0"));
  assert.ok(doc.includes("143건"));
  assert.ok(doc.includes("확장 데이터·시뮬레이터·DOM 셀렉터 영향 없음"));
  assert.equal(JSON.parse(fs.readFileSync(path.join(root, "downloads/extension-version.json"), "utf8")).version, "0.5.42");
  assert.equal(JSON.parse(fs.readFileSync(path.join(root, "extension/manifest.json"), "utf8")).version, "0.5.42");
  assert.match(safari, /^\/\/ @version\s+0\.5\.42$/m);
  assert.ok(safari.includes('version: "0.5.42", site: "https://lppresident.github.io/pokecatch-extension"'));
  assert.ok(index.includes('class="nav-ver" aria-label="최신 버전">v0.5.42<'));
  assert.ok(index.includes('class="version-badge" title="최신 버전">v0.5.42<'));
  assert.ok(index.includes('<summary>v0.4.117 · 게임 v0.6.353·배틀타워 폼 가이드</summary>'));
});

test("v0.6.40 leaves the trade constants unchanged and only moves the build label", () => {
  assert.equal(data.build, "4e68b45bee");
  assert.ok(dataSrc.includes("PokéCatch v0.6.40 (build 4e68b45bee)"));
  assert.deepEqual(JSON.parse(JSON.stringify(data.shinyNew)), [[0, 0.15]]);
  assert.equal(data.shinyMore, 3);
  assert.equal(data.shinyOffers, 3);
  assert.equal(data.shinyLast, 3);
  assert.equal(data.shinyLastHalf, 18);
  assert.deepEqual(JSON.parse(JSON.stringify(data.shinyDemand)), [0.45, 0.8, 2.5]);
  assert.equal(data.shinyMyst.POP, 2 / 3);
  assert.equal(safari.split('build: "4e68b45bee"').length - 1, 2);
  assert.equal(safari.split("PokéCatch v0.6.40 (build 4e68b45bee)").length - 1, 2);
  assert.ok(!safari.includes('build: "94ea9c5723"'));
  assert.ok(!safari.includes('build: "ab134b0fa7"'));
});
