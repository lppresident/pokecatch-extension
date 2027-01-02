const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.join(__dirname, "..");
const read = rel => fs.readFileSync(path.join(root, rel), "utf8");
const {loadContent, renderCards, loadSiteIndexHtml} = require("./helpers/guide-board-content.cjs");

// Game v0.6.42 (build 25df107092, app.5af94fde34.js): trainer 200k event (CONFIG.FETE200, 14 days),
// optimiser rewrite (935 real battles), underground THEME_REROLL 20 (20/40/60… shards), guide button + 9 pages,
// shiny Ditto moved to a support slot. POKEDEX/MOVES/ELITE_ADJ/ELITE_CHROMA are unchanged from v0.6.41.
const content = loadContent();
const byId = Object.fromEntries(content.cards.map((c) => [c.id, c]));
const index = loadSiteIndexHtml();
const safari = read("downloads/pokecatch-guide-safari.user.js");
const native = read("extension/native-guide-data.js");
const snapshot = JSON.parse(native.slice(native.indexOf("const nativeGuideData = ") + "const nativeGuideData = ".length).trim().replace(/;\s*$/, ""));
const manifest = JSON.parse(read("extension/manifest.json"));
const version = JSON.parse(read("downloads/extension-version.json")).version;

function loadCalc(extra = {}) {
  const context = vm.createContext({console, JSON, Math, Date, Intl, Number, String, Array, Object, Set, Map, RegExp, Error, Boolean, ...extra});
  for (const name of ["pokemon-icon-data.js", "dex-species-data.js", "shiny-trade-data.js", "team-xp-progress.js", "daycare-xp.js", "expedition-loot.js"]) {
    vm.runInContext(read("extension/" + name), context, {filename: name});
  }
  return context;
}
const ctx = loadCalc();
const run = (source) => vm.runInContext(source, ctx);

const NEW_CARDS = [
  ["guide-shiny-diancie-0102", "mega-diancie-shiny-v0641.webp", 1200, 3546],
  ["guide-shiny-mewtwo-0102", "mega-mewtwo-y-shiny-v0641.webp", 1200, 3557],
  ["guide-shiny-latias-latios-0102", "mega-latias-shiny-v0641.webp", 1200, 3560],
  ["guide-shiny-kyogre-groudon-rayquaza-0102", "primal-kyogre-shiny-v0641.webp", 1200, 3526],
  ["guide-legendary-pity-0102", "legendary-pity-v0641.webp", 1200, 3268],
];

test("v0.6.42 패치 카드: #guide-update-notes 접이식 맨 위, 이벤트·최적화·테마 변경·가이드 9페이지", () => {
  const card = byId["guide-patch-0642"];
  assert.ok(card, "guide-patch-0642 missing");
  assert.equal(card.category, "patch");
  assert.equal(card.parent, "guide-update-notes");
  const siblings = content.cards.filter((c) => c.parent === "guide-update-notes").map((c) => c.id);
  assert.equal(siblings[0], "guide-patch-06421", "최신 패치 카드가 접이식 맨 위");
  assert.equal(siblings[1], "guide-patch-0642");
  assert.equal(siblings.length, 25);
  for (const text of ["25df107092", "app.5af94fde34.js", "FETE200", "935", "THEME_REROLL = 20", "가이드 버튼", "9개",
    "색다른 메타몽", "지방별로 따로", "0건 차이", "ELITE_ADJ", "18타입 최강 딜러 TOP 5", "docs/v0642-bundle-diff.md",
    "v0.6.42 · 2027-01-02 07:07"]) {
    assert.ok(card.html.includes(text), "patch card missing: " + text);
  }
  // 가독성: 한 문단 통짜 금지 — 요약 박스 + 소제목 + 불릿 + 접힌 개발자 상세
  assert.ok(card.html.includes('class="gb-key-points"'));
  assert.ok((card.html.match(/class="gb-patch-section"/g) || []).length >= 6);
  assert.ok((card.html.match(/<li>/g) || []).length >= 24);
  assert.ok(card.html.includes('class="fold gb-dev-fold"'));
  assert.ok(card.html.includes('class="gb-version"'));
});

test("v0.6.42 공략 카드 5장이 #guide-update-notes 바로 아래 최신순으로 놓인다", () => {
  const top = content.cards.filter((c) => !c.parent).map((c) => c.id);
  assert.equal(top[0], "guide-update-notes");
  assert.deepEqual(top.slice(1, 6), NEW_CARDS.map(([id]) => id));
  assert.equal(top[6], "guide-rare-uncommon-1231", "기존 최신 공략은 새 카드 뒤로 밀린다");
  assert.equal(content.cards.length, 53);
  assert.equal(content.updatedAt, "2027-01-02T20:55:00+09:00");
});

test("디코 공략 카드: 3줄 요약 + 원본 인포그래픽 접이식 + 출처 링크, 이미지·썸네일 파일 존재", () => {
  const files = ["mega-diancie-shiny-v0641.webp", "mega-mewtwo-y-shiny-v0641.webp", "mega-mewtwo-x-shiny-v0641.webp",
    "mega-latias-shiny-v0641.webp", "mega-latios-shiny-v0641.webp", "primal-kyogre-shiny-v0641.webp",
    "primal-groudon-shiny-v0641.webp", "mega-rayquaza-shiny-v0641.webp", "legendary-pity-v0641.webp"];
  for (const [id] of NEW_CARDS) {
    const card = byId[id];
    assert.equal(card.category, "training");
    assert.ok(card.html.startsWith('<details class="gb-post" id="' + id + '" data-guide-category="training">'), id + " opener");
    assert.ok(card.html.includes('<time datetime="2027-01-02">01/02</time>') || card.html.includes('<time datetime="2027-01-01">01/01</time>'), id + " 날짜");
    assert.ok(card.html.includes('class="gv-banner"'), id + " 배너");
    const points = card.html.slice(card.html.indexOf('class="gb-key-points"'), card.html.indexOf('</ul></div>'));
    assert.ok((points.match(/<li>/g) || []).length >= 3 && (points.match(/<li>/g) || []).length <= 4, id + " 핵심 3~4줄");
    assert.ok(card.html.includes('class="fold gb-image-full gb-orig"'), id + " 원본 미리보기 접이식");
    assert.ok(card.html.includes("assets/source-thumbnails/"), id + " 썸네일 미리보기");
    assert.ok(card.html.includes("discord.com/channels/1558172928649207899/1572678629161443501/"), id + " 출처 링크");
    assert.ok(card.html.includes("@InsomniacPillow"), id + " 저자 표기");
    assert.ok(!/<p>[^<]{400,}<\/p>/.test(card.html), id + " 400자 넘는 통짜 문단 없음");
  }
  for (const file of files) {
    const full = path.join(root, "assets/guide-0102", file);
    assert.ok(fs.existsSync(full), "image missing: " + file);
    assert.ok(fs.statSync(full).size > 150000, "image too small: " + file);
    const thumb = path.join(root, "assets/source-thumbnails", file.replace(/\.webp$/, "-thumb.webp"));
    assert.ok(fs.existsSync(thumb), "thumbnail missing: " + file);
    assert.ok(fs.statSync(thumb).size > 1000, "thumbnail too small: " + file);
  }
});

test("공략 카드 수치: 원본에서 확인한 Safe·Fast 기록과 20% 최속만 적는다", () => {
  const diancie = byId["guide-shiny-diancie-0102"].html;
  for (const text of ["1m 08s", "1m 06s", "59s", "1m 01s", "55s", "53s", "방어 −20%", "가이오가", "메가 한카리아스", "거대코뿌리", "몰드류"]) {
    assert.ok(diancie.includes(text), "diancie missing: " + text);
  }
  const mewtwo = byId["guide-shiny-mewtwo-0102"].html;
  for (const text of ["1m 16s", "1m 05s", "57s", "58s", "50s", "48s", "1m 00s", "특수방어를 −20%", "후파", "메가 다크펫"]) {
    assert.ok(mewtwo.includes(text), "mewtwo missing: " + text);
  }
  const latias = byId["guide-shiny-latias-latios-0102"].html;
  for (const text of ["37초", "45초", "41s", "39s", "51s", "47s", "디아루가", "블랙큐레무"]) {
    assert.ok(latias.includes(text), "latias missing: " + text);
  }
  const primal = byId["guide-shiny-kyogre-groudon-rayquaza-0102"].html;
  for (const text of ["1m 19s", "1m 04s", "1m 05s", "51s", "43s", "1m 03s", "메가 눈설왕", "화이트큐레무"]) {
    assert.ok(primal.includes(text), "primal missing: " + text);
  }
  const pity = byId["guide-legendary-pity-0102"].html;
  for (const text of ["1.2%", "250", "839", "60%", "90%", "65명 중 1명", "던진 볼만", "아르세우스"]) {
    assert.ok(pity.includes(text), "pity missing: " + text);
  }
});

test("#sources에 새 원본 9건이 추가되고 썸네일이 이어진다", () => {
  const raw = read("index.html");
  assert.equal((raw.match(/<div class="source-entry">/g) || []).length, 32);
  for (const [, file] of NEW_CARDS) {
    assert.ok(raw.includes('src="assets/source-thumbnails/' + file.replace(/\.webp$/, "-thumb.webp") + '"'), "source thumb missing: " + file);
  }
  assert.ok(raw.includes("1월 2일 <strong>@InsomniacPillow 이로치 레이드·전설 보정 가이드 5종</strong>(9장)"));
});

test("v0.6.42 확장 동기화: 지하통로 테마 변경 비용 20/40/60…", () => {
  assert.equal(run("JSON.stringify(expeditionThemeReroll)"), '{"cost":20,"step":20,"reset":"daily"}');
  assert.equal(run("expeditionThemeRerollCost(0)"), 20);
  assert.equal(run("expeditionThemeRerollCost(1)"), 40);
  assert.equal(run("expeditionThemeRerollCost(2)"), 60);
  assert.equal(run("expeditionThemeRerollCost(-3)"), 20, "음수는 첫 회로 계산");
  const popup = read("extension/simulation-popup.js");
  assert.ok(popup.includes("expeditionThemeRerollCost(0)"));
  assert.ok(safari.includes("expeditionThemeRerollCost"), "Safari copy synced");
});

test("v0.6.42 색다른 메타몽: 전용 자리(lay:1)에서 도우미 자리로 옮기고, 자리가 없으면 PC로", () => {
  const save = (extraDitto, POINTS = 2500) => ({
    adv: {unlocked: 100, badges: ["Forêt"]}, items: {}, money: 0, team: [], buddy: {uid: null, ko: 0}, stats: {hatched: 0},
    mons: [],
    pension: {mons: [
      {mon: {uid: "sd", id: 132, level: 40, xp: 0, shiny: true, rank: 0, reg: "kalos"}, candy: 0, sup: 1, lay: 1},
      ...extraDitto,
    ], eggs: [], open: {slots: 2}, pts: POINTS, supIn: 1},
    under: {slots: []},
  });
  ctx.__save = save([]);
  const moved = JSON.parse(run(`(() => { const s = daycareSnapshotFromSave(__save, 1000);
    return JSON.stringify(s.pension.map(m => [m.uid, Boolean(m.sup), Boolean(m.lay), m.place])); })()`));
  assert.deepEqual(moved, [["sd", true, false, "pension"]], "색다른 메타몽은 도우미 자리로 이동");

  // 도우미 자리가 없으면(자리 1개를 다른 도우미가 사용) PC로 돌아온다.
  ctx.__save = save([{mon: {uid: "h1", id: 113, level: 50, xp: 0, shiny: false, rank: 0, reg: "kalos"}, candy: 0, sup: 1, at: 1}], 0);
  const back = JSON.parse(run(`(() => { const s = daycareSnapshotFromSave(__save, 1000);
    return JSON.stringify({entry: s.pension.filter(m => m.uid === "sd").map(m => [Boolean(m.sup), Boolean(m.lay), m.place]),
      pc: s.mons.filter(m => m.uid === "sd").map(m => m.place)}); })()`));
  assert.deepEqual(back.entry, [], "자리가 없으면 도우미 목록에서 빠진다");
  assert.deepEqual(back.pc, ["pc"], "PC로 복귀");
  for (const [id, shiny, expected] of [[151,false,"pc"], [719,false,"pc"], [132,true,"pc"], [494,false,"pension"], [113,false,"pension"]]) {
    ctx.__save = save([{mon:{uid:"helper",id,level:50,xp:0,shiny,reg:"kalos"},sup:1}]);
    ctx.__save.pension.open.support = 2;
    const row = JSON.parse(run('JSON.stringify(daycareSnapshotFromSave(__save,1000).mons.find(m=>m.uid==="sd"))'));
    assert.equal(row.place,expected,"support compatibility: "+id);
  }
});

test("v0.6.42 Safari 스냅숏·버전: 새 카드 6장과 공략 이미지 사이트 URL, 아이콘 내장, 0.5.44", () => {
  assert.equal(snapshot.updatedAt, content.updatedAt);
  assert.deepEqual(snapshot.cards.map((c) => c.id), content.cards.map((c) => c.id));
  for (const [id] of NEW_CARDS) {
    assert.ok(native.includes('"id":"' + id + '"'), "snapshot missing: " + id);
  }
  assert.ok(native.includes('"id":"guide-patch-0642"'));
  // v0.5.44 용량 다이어트: 큰 공략 이미지는 art에 내장하지 않고 사이트 절대 URL로 연결한다.
  for (const file of ["mega-diancie-shiny-v0641.webp", "legendary-pity-v0641.webp"]) {
    assert.equal(snapshot.art["assets/guide-0102/" + file], undefined, "full guide art must not be embedded: " + file);
    assert.match(snapshot.fallbackArt["assets/guide-0102/" + file], /^data:image\/webp;base64,/);
    assert.ok(snapshot.cards.some((c) => (c.header + c.body).includes('data-native-guide-full="https://lppresident.github.io/pokecatch-extension/assets/guide-0102/' + file + '"')), "absolute guide image url: " + file);
  }
  assert.ok(Object.keys(snapshot.art).every((key) => !key.startsWith("assets/guide-")), "art has no large guide artwork");
  assert.match(snapshot.art["assets/item-icons/vs-recorder.png"], /^data:image\/png;base64,/, "small icons stay embedded");
  assert.equal(snapshot.cards.length, 53);
  assert.equal(version, "0.5.44");
  assert.equal(manifest.version, "0.5.44");
  assert.match(safari, /^\/\/ @version\s+0\.5\.44$/m);
  assert.ok(safari.includes('version: "0.5.44", site: "https://lppresident.github.io/pokecatch-extension"'));
  assert.ok(safari.includes("// v0.6.42: 색다른 메타몽은 도우미 자리에 둔다"), "daycare module synced into Safari");
});

test("사이트 버전은 날짜로 따로 오른다 (2027.01.02) · 확장 버전 표기는 0.5.44", () => {
  const raw = read("index.html");
  assert.equal(JSON.parse(read("site-version.json")).version, "2027.01.02");
  assert.ok(raw.includes('data-site-version title="사이트(페이지·스크립트) 버전 — 확장 프로그램 버전과 별개">v2027.01.02<'));
  assert.ok(raw.includes('aria-label="최신 버전">v0.5.44<'));
  assert.ok(raw.includes("v0.5.44 · v0.6.421 호환"));
  assert.ok(raw.includes("docs/v0642-bundle-diff.md") || fs.existsSync(path.join(root, "docs/v0642-bundle-diff.md")));
  assert.equal(renderCards(content), renderCards(loadContent()));
  assert.ok(index.includes('id="guide-patch-0642"'));
});
