const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.join(__dirname, "..");
const read = rel => fs.readFileSync(path.join(root, rel), "utf8");
const {loadContent, renderCards, loadSiteIndexHtml} = require("./helpers/guide-board-content.cjs");

// Game v0.6.421 (build 7f173c6f82, app.f69a4c4cb9.js, 2027-01-02 10:15 KST):
// Google/Discord account linking (CONFIG.LINK_ACCOUNTS), underground adventure-team optimizer line
// (#evt-advline, 5-floor threshold), Supreme Geode pool adds Arceus forms (9 → 18 jewel types),
// Arceus world-boss shield damage optimizer (hit), duel/clash damage additive ue/oe (2v / 2/v),
// Arceus type-change animation split into 3 steps. POKEDEX/MOVES/ELITE_ADJ/ELITE_CHROMA unchanged.
const content = loadContent();
const byId = Object.fromEntries(content.cards.map((c) => [c.id, c]));
const index = loadSiteIndexHtml();
const safari = read("downloads/pokecatch-guide-safari.user.js");
const native = read("extension/native-guide-data.js");
const snapshot = JSON.parse(native.slice(native.indexOf("const nativeGuideData = ") + "const nativeGuideData = ".length).trim().replace(/;\s*$/, ""));
const manifest = JSON.parse(read("extension/manifest.json"));
const version = JSON.parse(read("downloads/extension-version.json")).version;
const lootSrc = read("extension/expedition-loot.js");
const lootCtx = vm.createContext({console});
vm.runInContext(lootSrc + "\nthis.api = {expeditionSupremeGeodeTypes, expeditionLootTotals};", lootCtx, {filename: "expedition-loot.js"});

test("v0.6.421 번들 대조 문서: 빌드 7f173c6f82 · app.f69a4c4cb9.js · 지존의 원석 18타입 · ue/oe · 계정 연결", () => {
  const doc = fs.readFileSync(path.join(root, "docs/v06421-bundle-diff.md"), "utf8");
  for (const text of [
    "7f173c6f82",
    "app.f69a4c4cb9.js",
    "f69a4c4cb9f1f9c219c236d05f53e88977d3eb1d6f316399520e4f836f592e47",
    "app.5af94fde34.js",
    "5af94fde344872f0a30bde49125fdb702b36acd4be675f5190cf3ba27773d36e",
    "LINK_ACCOUNTS: true",
    "0건 차이",
    "ELITE_ADJ",
    "ELITE_CHROMA",
    "FORMS.formsOf(493)",
    "26종 · 18타입",
    "9타입",
    "ue = 2 × v, oe = 1",
    "ue = 2 / v, oe = v",
    "clash()",
    "#evt-advline",
    "hit: {best, dmg, took}",
    "expeditionSupremeGeodeTypes",
    "docs/v06421-bundle-diff.md",
  ]) assert.ok(doc.includes(text), "doc missing " + text);
});

test("v0.6.421 패치 카드: #guide-update-notes 접이식 맨 위, 계정 연결·모험 팀·18타입·아르세우스 방패", () => {
  const card = byId["guide-patch-06421"];
  assert.ok(card, "guide-patch-06421 missing");
  assert.equal(card.category, "patch");
  assert.equal(card.parent, "guide-update-notes");
  const siblings = content.cards.filter((c) => c.parent === "guide-update-notes").map((c) => c.id);
  assert.equal(siblings[0], "guide-patch-06421", "최신 패치 카드가 접이식 맨 위");
  assert.equal(siblings[1], "guide-patch-0642");
  assert.equal(siblings.length, 25);
  for (const text of [
    "7f173c6f82", "app.f69a4c4cb9.js", "v0.6.421 · 2027-01-02 10:15",
    "LINK_ACCOUNTS", "모험 팀", "5층 이상", "FORMS.formsOf(493)", "18타입", "9타입",
    "ue", "2×v", "2/v", "oe", "isSupreme", "#evt-advline", "hit", "ELITE_ADJ", "0건 차이",
    "docs/v06421-bundle-diff.md",
  ]) assert.ok(card.html.includes(text), "patch card missing: " + text);
  // 가독성: 요약 박스 + 소제목 + 불릿 + 접힌 개발자 상세, 한 문단 통짜 금지
  assert.ok(card.html.includes('class="gb-key-points"'));
  assert.ok((card.html.match(/class="gb-patch-section"/g) || []).length >= 4);
  assert.ok((card.html.match(/<li>/g) || []).length >= 20);
  assert.ok(card.html.includes('class="fold gb-dev-fold"'));
  assert.ok(!/<script/i.test(card.html));
  for (const p of card.html.match(/<p[^>]*>[\s\S]*?<\/p>/g) || []) {
    assert.ok(p.replace(/<[^>]+>/g, "").length < 400, "paragraph too long: " + p.slice(0, 60));
  }
  assert.ok(card.html.includes('<time datetime="2027-01-02">01/02</time>'));
  assert.ok(card.html.includes('<span class="gb-impact">v0.6.421</span>'));
  assert.ok(index.includes('id="guide-patch-06421"'));
  assert.ok(renderCards(content).includes('id="guide-patch-06421"'));
});

test("#guide-update-notes 요약은 25건·v0.6.421, #guide-patch-0642 앞에 새 카드가 온다", () => {
  const update = byId["guide-update-notes"];
  assert.ok(update.html.includes("패치 카드 25건 · v0.6.421(01/02)까지"));
  assert.ok(update.html.includes('<span class="gb-impact">v0.6.421</span>'));
  const updateStart = index.indexOf('id="guide-update-notes"');
  const updateBlock = index.slice(updateStart, index.indexOf('id="guide-type-stat-top5"', updateStart));
  const listAt = updateBlock.indexOf('class="gb-body gb-update-list"');
  const innerIds = [...updateBlock.slice(listAt).matchAll(/<details class="gb-post" id="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(innerIds.slice(0, 4), ["guide-patch-06421", "guide-patch-0642", "guide-patch-0641", "guide-patch-06401"]);
  // #guide-patch-notes는 v0.6.354 기준 본문 그대로, 포인터만 최신 패치 카드로 갱신
  const notes = byId["guide-patch-notes"].html;
  assert.ok(notes.includes("최신 v0.6.421는 위 패치 카드"));
  assert.ok(notes.includes("인게임 변경 기록 144건 · v0.6.354(12/29) 기준"));
});

test("지존의 원석 v0.6.421 데이터: 지존의 주얼 18타입, 원석 가중치·기댓값은 그대로", () => {
  const types = JSON.parse(JSON.stringify(lootCtx.api.expeditionSupremeGeodeTypes));
  assert.equal(types.length, 18);
  assert.equal(new Set(types).size, 18);
  for (const t of ["normal", "fire", "water", "grass", "electric", "ice", "fighting", "poison", "ground", "flying", "psychic", "bug", "rock", "ghost", "dragon", "dark", "steel", "fairy"]) {
    assert.ok(types.includes(t), "missing type " + t);
  }
  const totals = JSON.parse(JSON.stringify(lootCtx.api.expeditionLootTotals(false)));
  assert.ok(Math.abs(totals[250].mega - 0.15322459114442696) < 1e-12, "geode4 drop rate unchanged");
  assert.equal(totals[149].mega, 0);
  assert.ok(safari.includes("const expeditionSupremeGeodeTypes = Object.freeze(["), "Safari carries the new loot data");
  assert.equal(safari.split(lootSrc).length - 1, 2, "both Safari loot copies match the source");
});

test("v0.6.421 Safari 스냅숏·버전: 새 카드와 오프라인 동기화, 확장 0.5.44 · 사이트 2027.01.02", () => {
  assert.equal(snapshot.updatedAt, content.updatedAt);
  assert.deepEqual(snapshot.cards.map((c) => c.id), content.cards.map((c) => c.id));
  assert.ok(native.includes('"id":"guide-patch-06421"'));
  assert.equal(snapshot.cards.length, 53);
  assert.ok(safari.includes(native), "Safari native guide snapshot out of sync");
  assert.equal(version, "0.5.44");
  assert.equal(manifest.version, "0.5.44");
  assert.match(safari, /^\/\/ @version\s+0\.5\.44$/m);
  assert.ok(safari.includes('version: "0.5.44", site: "https://lppresident.github.io/pokecatch-extension"'));
  assert.equal(JSON.parse(read("site-version.json")).version, "2027.01.02");
  const raw = read("index.html");
  assert.ok(raw.includes('aria-label="최신 버전">v0.5.44<'));
  assert.ok(raw.includes("v0.5.44 · v0.6.421 호환"));
  assert.ok(fs.existsSync(path.join(root, "docs/v06421-bundle-diff.md")));
  assert.ok(read("RELEASE_NOTES.md").includes("v0.5.44 · v0.6.421 호환"));
});


test("문서의 공식-확장 층 차이는 공개한 9개 조합의 표와 일치한다", () => {
  const doc = read("docs/v06421-bundle-diff.md");
  const rows = doc.split("\n").filter(line => /^\| \d+,\d+,\d+ \|/.test(line));
  assert.equal(rows.length, 9);
  const deltas = rows.map(line => {
    const fields = line.split("|").map(s => s.trim());
    return Number(fields[6]) - Number(fields[4]);
  });
  const mae = deltas.reduce((sum, n) => sum + Math.abs(n), 0) / deltas.length;
  assert.ok(doc.includes(mae.toFixed(2) + "층"), "MAE");
  assert.ok(doc.includes("−" + Math.abs(Math.min(...deltas)).toFixed(2) + "~+" + Math.max(...deltas).toFixed(2) + "층"), "range");
  assert.ok(doc.includes("확장 시뮬레이터 검증 수치가 아님"));
});
