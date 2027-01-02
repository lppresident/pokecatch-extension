const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.join(__dirname, "..");
const read = rel => fs.readFileSync(path.join(root, rel), "utf8");
const {loadContent, renderCards, loadSiteIndexHtml} = require("./helpers/guide-board-content.cjs");

// Game v0.6.41 (build 8d943327fc, app.b24eef4629.js): Elite V / shiny fights readjusted
// (ELITE_ADJ 71 of 89 attack down, ELITE_CHROMA 71 of 89 + new 64901, HP untouched),
// daycare supports 18 -> 17 (wish -> CONFIG.WISH), rank tables raised, per-support hold 4h,
// Ditto dedicated slot (sup:1 + lay:1), 8 form heights/weights fixed.
function loadConst(src, pattern, name) {
  const match = src.match(pattern);
  assert.ok(match, "not found: " + name);
  const context = vm.createContext({});
  vm.runInContext("globalThis.value = " + match[1], context);
  return JSON.parse(JSON.stringify(context.value));
}
const raidSrc = read("extension/raid-rules-data.js");
const knobs = loadConst(raidSrc, /const shinyEliteKnobs = (\{[\s\S]*?\});/, "shinyEliteKnobs");
const simulationData = loadConst(read("extension/simulation-data.js"), /const simulationData = (\{[\s\S]*?\});/, "simulationData");
const safari = read("downloads/pokecatch-guide-safari.user.js");
const content = loadContent();
const byId = Object.fromEntries(content.cards.map((c) => [c.id, c]));
const index = loadSiteIndexHtml();

function loadDaycare(extra = {}) {
  const context = vm.createContext({
    console, JSON, Math, Date, Intl, Number, String, Array, Object, Set, Map, RegExp, Error, Boolean, ...extra,
  });
  for (const name of ["pokemon-icon-data.js", "dex-species-data.js", "shiny-trade-data.js", "team-xp-progress.js", "daycare-xp.js"]) {
    vm.runInContext(read("extension/" + name), context, {filename: name});
  }
  return context;
}
const ctx = loadDaycare();
const run = (source) => vm.runInContext(source, ctx);

const ADJ_CHANGED = ["144", "145", "146", "150", "151", "243", "244", "245", "249", "250", "251", "377", "378", "379", "380", "381", "382",
  "383", "384", "385", "386", "480", "481", "482", "483", "484", "485", "486", "487", "488", "491", "492", "494", "638", "639", "640",
  "641", "642", "643", "644", "645", "646", "647", "648", "649", "716", "717", "718", "719", "720", "721", "38601", "38602", "38603",
  "48701", "49201", "64101", "64201", "64501", "64601", "64602", "64801", "71501", "71502", "72001", "73801", "73811", "73821", "73831",
  "73841", "77191"];
const ARCEUS_KEYS = ["493", ...Array.from({length: 17}, (_, i) => String(49301 + i))];

test("v0.6.41: ELITE_ADJ 89키 중 71키 공격력만 하향, HP·아르세우스 18키는 그대로", () => {
  const adj = simulationData.knobs;
  assert.equal(Object.keys(adj).length, 89);
  assert.equal(ADJ_CHANGED.length, 71);
  for (const id of ADJ_CHANGED) assert.ok(id in adj, "missing adj key " + id);
  for (const id of ARCEUS_KEYS) {
    const flat = adj[id][0];
    for (const tier of adj[id]) assert.deepEqual(tier, flat, "Arceus " + id + " must stay flat/unchanged");
  }
  assert.deepEqual(adj["151"][4], [0.716, 2.561], "뮤 T5 3.727 -> 2.561");
  assert.deepEqual(adj["480"][4], [0.673, 4.756]);
  assert.deepEqual(adj["144"][4], [1.452, 1.92], "프리져 T5 2.024 -> 1.92");
  assert.deepEqual(adj["144"][3], [1.613, 1.738], "T4 HP는 그대로");
  assert.deepEqual(adj["71501"][4], [0.641, 1.612]);
  assert.deepEqual(adj["73831"][4], [0.966, 0.721]);
  assert.deepEqual(adj["77191"][4], [1.272, 1.364]);
  assert.equal(raidSrc.split('"71501":[0.785,0.846]').length - 1, 1, "Safari/raid-rules knobs synced");
});

test("v0.6.41: ELITE_CHROMA 90키 — 71키 공격력 하향 + 64901(게노세크트 아쿠아카세트) 추가", () => {
  assert.equal(Object.keys(knobs).length, 90);
  assert.deepEqual(knobs["64901"], [0.807, 0.429]);
  assert.match(raidSrc, /"64801":\[0\.816,0\.82\],"64901":\[0\.807,0\.429\],"71501"/);
  assert.deepEqual(knobs["144"], [0.843, 0.778]);
  assert.deepEqual(knobs["386"], [0.822, 0.789]);
  assert.deepEqual(knobs["381"], [0.78, 0.86]);
  assert.deepEqual(knobs["492"], [0.784, 0.842]);
  assert.deepEqual(knobs["49201"], [0.812, 0.816]);
  assert.deepEqual(knobs["493"], [0.79, 0.889], "아르세우스는 그대로");
  assert.deepEqual(knobs["49301"], [0.769, 0.933]);
  assert.equal(safari.split('"64901":[0.807,0.429]').length - 1, 1, "Safari engine has 64901");
  // 게노세크트 카세트 4종 색다른 레이드: 이제 최적화·승률이 표시된다 (64901 이 배율표에 들어감)
  assert.ok(read("extension/simulation-worker.js").includes("const eliteBase = genesectDriveZones.includes(screen.zone) ? 649 : screen.zone;"));
});

test("v0.6.41 키우미집 도우미 17효과 — 소원(wish)은 빠지고 CONFIG.WISH로 이동", () => {
  assert.equal(run("Object.keys(DAYCARE_SUPPORTS).length"), 17);
  assert.equal(run("typeof DAYCARE_SUPPORTS.wish"), "undefined");
  assert.equal(run("typeof DAYCARE_WISH"), "object");
  assert.equal(run("DAYCARE_WISH.mon"), 385);
  assert.deepEqual(run("JSON.stringify(DAYCARE_WISH.gifts['starf-berry'].n)"), "[1,2,2,3,4,5]");
  assert.equal(run("DAYCARE_WISH.gifts.money.n.length"), 6, "랭크 0~V 6단계");
  assert.equal(run("DAYCARE_WISH.gifts.egg.w.slice(4).join(',')"), "3,5", "랭크 IV+ 색다른 포켓몬");
  // 새 수치
  assert.deepEqual(run("JSON.stringify(DAYCARE_SUPPORTS.eggs.v)"), "[1.05,1.08,1.1,1.15,1.2,1.25,1.3]");
  assert.deepEqual(run("JSON.stringify(DAYCARE_SUPPORTS.money.v)"), "[6000,12000,25000,40000,60000,80000,100000]");
  assert.deepEqual(run("JSON.stringify(DAYCARE_SUPPORTS.sweet.v)"), "[12,8,6,4,2,1,0.75]");
  assert.deepEqual(run("JSON.stringify(DAYCARE_SUPPORTS.geode.v)"), "[12,10,8,6,5,3.5,3]");
  assert.deepEqual(run("JSON.stringify(DAYCARE_SUPPORTS.juice.v)"), "[0.5,0.75,1,1.25,1.5,2,2.5]");
  assert.deepEqual(run("JSON.stringify(DAYCARE_SUPPORTS.typexp.v)"), "[0.15,0.25,0.35,0.45,0.6,0.8,1]");
  assert.deepEqual(run("JSON.stringify(DAYCARE_SUPPORTS.candy.size)"), '["xl","xl","xl","xl","big","big","big"]');
});

test("v0.6.41 고정 4시간 — eggs·hatch·level·lift·polish만 고정, 나머지는 자유 교체", () => {
  const keys = JSON.parse(run("JSON.stringify(Object.keys(DAYCARE_SUPPORTS))"));
  assert.deepEqual(keys.filter(k => run(`Boolean(DAYCARE_SUPPORTS[${JSON.stringify(k)}].hold)`)), ["eggs", "hatch", "level", "lift", "polish"]);
  for (const k of ["eggs", "hatch", "level", "lift", "polish"]) assert.equal(run(`DAYCARE_SUPPORTS[${JSON.stringify(k)}].hold`), 4);
  assert.equal(run("daycareSupportHoldMs('eggs')"), 4 * 3600 * 1000);
  assert.equal(run("daycareSupportHoldMs('money')"), 0);
  assert.equal(run("daycareSupportHoldMs('xp')"), 0);
});

test("v0.6.41 메타몽 전용 자리(lay:1) — 도우미 자리를 쓰지 않고 알을 낳는다", () => {
  const snapshot = {
    takenAt: 1000000, unlocked: 100, badges: 1, badgeList: ["Forêt"], roaming: false, link: null,
    openSlots: 2, openEggs: 2, openSupport: 2, pts: 2500, level: {lv: 4, pts: 2500, from: 2500, next: 6000},
    eggs: [], hatched: 0, team: [], buddy: {uid: null, ko: 0},
    items: {s: 0, m: 0, xl: 0, big: 0, rare: 0}, money: 0, tick: 0,
    mons: [
      {uid: "d1", id: 132, level: 30, xp: 0, shiny: false, rank: 0, reg: "kalos", place: "pension", sup: true, lay: true, candy: 0, at: 0, hold: 0},
      {uid: "t1", id: 25, level: 50, xp: 0, shiny: false, rank: 0, reg: "kalos", place: "pc"},
    ],
    pension: [
      {uid: "d1", id: 132, level: 30, xp: 0, shiny: false, rank: 0, reg: "kalos", place: "pension", sup: true, lay: true, candy: 0, at: 0, hold: 0},
    ],
  };
  ctx.__snap = snapshot;
  const out = JSON.parse(run(`(() => {
    const a = daycareAnalyze(__snap, {});
    return JSON.stringify({usedSupport: a.usedSupport, helpers: a.helpers.length, ditto: a.eggPlan.ditto,
      fromSlot: a.support.dittoFromSlot, shiny: a.support.dittoShiny, mult: a.eggPlan.shinyDittoMult,
      layPerDay: a.eggPlan.layPerDay, entries: a.support.entries.length});
  })()`));
  assert.equal(out.usedSupport, 0, "전용 자리는 도우미 자리를 쓰지 않는다");
  assert.equal(out.helpers, 0);
  assert.equal(out.entries, 0, "도우미 효과 목록에 없다");
  assert.equal(out.ditto, true, "알은 낳는다");
  assert.equal(out.fromSlot, true);
  assert.equal(out.shiny, false);
  assert.equal(out.mult, 1);
  assert.equal(out.layPerDay, 6, "하루 6개(240분마다)");
});

test("v0.6.41 이관: 도우미 자리의 일반 메타몽은 lay:1로 옮기고 at을 지운다", () => {
  ctx.__save = {
    adv: {unlocked: 100, badges: ["Forêt"]}, items: {}, money: 0, team: [], buddy: {uid: null, ko: 0}, stats: {hatched: 0},
    mons: [{uid: "d1", id: 132, level: 30, xp: 0, shiny: false, rank: 0, reg: "kalos"}],
    pension: {mons: [{mon: {uid: "d1", id: 132, level: 30, xp: 0, shiny: false, rank: 0, reg: "kalos"}, candy: 0, sup: 1, at: 500}],
      eggs: [], open: {slots: 2}, pts: 2500},
    under: {slots: []},
  };
  const out = JSON.parse(run(`(() => { const s = daycareSnapshotFromSave(__save, 1000);
    return JSON.stringify({entry: s.pension.map(m => [m.uid, Boolean(m.sup), Boolean(m.lay), m.at ?? null]), openSupport: s.openSupport}); })()`));
  assert.deepEqual(out.entry, [["d1", true, true, null]]);
  assert.equal(out.openSupport, 2, "전용 자리는 도우미 자리 수에 세지 않는다 (used 0 → 레벨 문턱 2자리 그대로)");
});

test("v0.6.41 공략 카드: #guide-patch-0641 + 새 인포그래픽 2장 + #sources 23건", () => {
  assert.equal(content.cards.length, 53);
  assert.equal(content.updatedAt, "2027-01-02T20:55:00+09:00");
  const topIds = content.cards.filter((c) => !c.parent).map((c) => c.id);
  assert.equal(topIds[0], "guide-update-notes");
  assert.deepEqual(topIds.slice(6, 8), ["guide-rare-uncommon-1231", "guide-daycare-supports-1231"]);
  const patch = byId["guide-patch-0641"];
  assert.equal(patch.category, "patch");
  assert.equal(patch.parent, "guide-update-notes");
  const siblings = content.cards.filter((c) => c.parent === "guide-update-notes").map((c) => c.id);
  assert.equal(siblings[0], "guide-patch-06421", "최신 패치 카드가 맨 위");
  assert.equal(siblings[1], "guide-patch-0642");
  assert.equal(siblings[2], "guide-patch-0641");
  assert.equal(siblings.length, 25);
  for (const text of ["ELITE_ADJ", "ELITE_CHROMA", "64901", "71종", "4시간 고정", "전용 자리", "지라치", "8d943327fc", "app.b24eef4629.js",
    "6.9m·650kg", "0.4m·5.2kg", "2.561", "4.756", "80,000", "0건 차이"]) {
    assert.ok(patch.html.includes(text), "patch card missing: " + text);
  }
  assert.ok(patch.html.includes('class="gb-key-points"'));
  assert.ok(patch.html.includes('class="gb-patch-section"'));
  assert.ok(!/<script/i.test(patch.html));
  assert.ok(byId["guide-update-notes"].html.includes("패치 카드 25건 · v0.6.421(01/02)까지"));
  for (const [id, cat, file] of [["guide-rare-uncommon-1231", "ranking", "rare-uncommon-tiers-v0641.webp"], ["guide-daycare-supports-1231", "training", "daycare-supports-v0641.webp"]]) {
    const card = byId[id];
    assert.equal(card.category, cat);
    assert.equal(card.parent, undefined);
    assert.ok(card.html.includes('src="assets/guide-0101/' + file + '"'));
    assert.ok(card.html.includes('class="fold gb-image-full gb-orig"'));
    assert.ok(card.html.includes("https://discord.com/channels/1558172928649207899/1572678629161443501/"));
    assert.ok(fs.existsSync(path.join(root, "assets/guide-0101", file)) && fs.statSync(path.join(root, "assets/guide-0101", file)).size > 100000);
    assert.ok(fs.existsSync(path.join(root, "assets/source-thumbnails", file.replace(/\.webp$/, "-thumb.webp"))));
  }
  const rare = byId["guide-rare-uncommon-1231"].html;
  for (const text of ["메타그로스", "한카리아스", "마기라스", "잠만보", "워글", "핫삼", "불카모스", "갸라도스", "램펄드", "견고라스", "염무왕",
    "보스로라", "아케오스", "헤라크로스", "번치코", "슈바르고", "불비달마", "너트령", "노보청", "샹델라", "씨카이저", "자포코일", "거대코뿌리",
    "버섯모", "포푸니라", "딱구리", "돈크로우", "독개굴", "골루그", "꼬지모", "113종", "140종", "1588316103644291136"]) assert.ok(rare.includes(text), "rare card missing: " + text);
  const dc = byId["guide-daycare-supports-1231"].html;
  for (const text of ["전용 자리", "Lv.4(2,500점)", "지그제구리", "+1개/일", "+5개/일", "핑복", "4시간 20분", "3시간 30분", "쌍둥이 10% → 20%",
    "요가랑·둔타·무우마", "+15%", "+80%", "꼴깍몬", "2개/일", "24개/일", "바닐프티 또는 세꿀버리", "18분마다", "나옹", "6,000₽/h", "80,000₽/h",
    "4시간 고정", "지라치", "색다른 포켓몬", "진화 금지", "1588235655555850394"]) assert.ok(dc.includes(text), "daycare card missing: " + text);
  // 12/30 키우미집 카드는 구버전 표시
  assert.ok(byId["guide-daycare-supports-1230"].html.includes("구버전(v0.6.40)"));
  assert.ok(byId["guide-daycare-supports-1230"].html.includes("#guide-daycare-supports-1231"));
  // v0.6.40 큰 카드에도 v0.6.41 안내
  assert.ok(byId["guide-daycare-v0640"].html.includes("v0.6.40 기준"));
  assert.ok(byId["guide-daycare-v0640"].html.includes("#guide-patch-0641"));
  const srcStart = index.indexOf('<section id="sources"');
  const src = index.slice(srcStart, index.indexOf("</section>", srcStart));
  assert.equal((src.match(/<div class="source-entry">/g) || []).length, 32);
  assert.ok(src.includes("assets/source-thumbnails/rare-uncommon-tiers-v0641-thumb.webp"));
  assert.ok(src.includes("assets/source-thumbnails/daycare-supports-v0641-thumb.webp"));
  assert.ok(src.includes('href="#guide-rare-uncommon-1231"') && src.includes('href="#guide-daycare-supports-1231"'));
  const rendered = renderCards(content);
  for (const id of ["guide-patch-0641", "guide-rare-uncommon-1231", "guide-daycare-supports-1231"]) assert.ok(rendered.includes('id="' + id + '"'));
});

test("v0.6.41 오프라인 Safari 공략 스냅숏: 새 카드 3장과 사이트 URL 이미지, 버전은 0.5.44", () => {
  const native = read("extension/native-guide-data.js");
  const snapshot = JSON.parse(native.split("const nativeGuideData = ")[1].trim().replace(/;$/, ""));
  for (const id of ["guide-patch-0641", "guide-rare-uncommon-1231", "guide-daycare-supports-1231"]) {
    assert.ok(snapshot.cards.some(c => c.id === id), "offline snapshot missing: " + id);
  }
  for (const file of ["rare-uncommon-tiers-v0641.webp", "daycare-supports-v0641.webp"]) {
    assert.equal(snapshot.art["assets/guide-0101/" + file], undefined, "full guide art must not be embedded: " + file);
    assert.match(snapshot.fallbackArt["assets/guide-0101/" + file], /^data:image\/webp;base64,/);
    assert.ok(snapshot.cards.some(c => (c.header + c.body).includes('data-native-guide-full="https://lppresident.github.io/pokecatch-extension/assets/guide-0101/' + file + '"')), "absolute guide image url: " + file);
  }
  assert.ok(safari.includes(native), "Safari native guide snapshot out of sync");
  assert.ok(safari.includes("// @version      0.5.44"));
  assert.equal(JSON.parse(read("extension/manifest.json")).version, "0.5.44");
  assert.equal(JSON.parse(read("downloads/extension-version.json")).version, "0.5.44");
});

test("v0.6.41 문서: docs/v0641-bundle-diff.md에 빌드·배율·키우미집 근거가 있다", () => {
  const doc = read("docs/v0641-bundle-diff.md");
  for (const text of ["8d943327fc", "app.b24eef4629.js", "facbf5cb7b", "ELITE_ADJ", "ELITE_CHROMA", "64901", "PENSION.SUPPORTS", "CONFIG.WISH", "lay:1", "48701", "72001"]) {
    assert.ok(doc.includes(text), "doc missing: " + text);
  }
});
