const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const {execFileSync} = require("node:child_process");
const {createDocument} = require("./helpers/mini-dom.cjs");
const {loadSiteIndexHtml} = require("./helpers/guide-board-content.cjs");
const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const index = loadSiteIndexHtml(); // index.html + content/guide-board.json 카드를 브라우저처럼 렌더한 HTML
const popupHtml = read("extension/popup.html");
const popupCss = read("extension/popup.css");
const popupJs = read("extension/popup.js");
const navSrc = read("extension/guide-navigation.js");
const dataSrc = read("extension/type-rankings-data.js");
const rankSrc = read("extension/type-rankings.js");
const siteRankSrc = read("type-rankings.js");
const siteRankCss = read("type-rankings.css");
const statData = JSON.parse(read("type-stat-top5-data.json"));
const safari = read("downloads/pokecatch-guide-safari.user.js");
const manifest = JSON.parse(read("extension/manifest.json"));

// v0.5.16: 확장 팝업 7번째 탭 '랭킹'(타입 랭킹: 공격 | 스탯) + 사이트 상단 탭 '18타입 랭킹'(#type-rankings).
// 데이터는 공략 게시판의 두 카드(#guide-type-top5 정적 216장 · type-stat-top5-data.json 432카드)와
// 같은 원본에서 나온다 — extension/type-rankings-data.js = scripts/build_type_rankings_data.js가 묶은 사본.

const TYPE_ORDER = ["normal", "fire", "water", "electric", "grass", "ice", "fighting", "poison", "ground",
  "flying", "psychic", "bug", "rock", "ghost", "dragon", "dark", "steel", "fairy"];
const CATS = ["all", "phys", "spec"];
const MEGA = ["include", "exclude"];
const LEGEND = ["include", "exclude"];
const AK = (t, cat, mega, legend) => [t, cat, mega, legend].join("|");
const SK = (t, cat, mega, legend, prok) => [t, cat, mega === "include" ? "inc" : "exc", legend === "include" ? "inc" : "exc", prok].join("|");

function loadData() {
  const context = vm.createContext({});
  vm.runInContext(dataSrc, context);
  return context.__PKC_TYPE_RANKINGS__;
}
const data = loadData();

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
function panelHtml() {
  const p0 = popupHtml.indexOf('<section id="panel-typerank"');
  const p1 = popupHtml.indexOf('<section id="lineup-editor"');
  assert.ok(p0 > 0 && p1 > p0);
  return popupHtml.slice(p0, p1);
}
function scanJsonString(text, start) {
  let i = start + 1, escaped = false;
  for (; i < text.length; i++) {
    const ch = text[i];
    if (escaped) { escaped = false; continue; }
    if (ch === "\\") { escaped = true; continue; }
    if (ch === '"') break;
  }
  return {value: JSON.parse(text.slice(start, i + 1)), end: i + 1};
}
function safariMount() {
  const i = safari.indexOf("mountSafariGuide({markup: ");
  assert.ok(i > 0);
  const m = safari.slice(i + "mountSafariGuide({".length);
  const j = m.indexOf('"', m.indexOf("markup: "));
  const markupString = scanJsonString(m, j);
  const rest = m.slice(markupString.end);
  const k = rest.indexOf('"', rest.indexOf("css: "));
  const css = scanJsonString(rest, k);
  return {markup: markupString.value, css: css.value};
}

const esc = (s) => String(s).replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
  .replace(/&quot;/g, '"').replace(/&#39;/g, "'");

test("extension/type-rankings-data.js: 생성 스크립트와 동일하고 216 공격 카드·432 스탯 카드·공용 포켓몬 표를 갖춘다", () => {
  const out = execFileSync(process.execPath, [path.join(root, "scripts", "build_type_rankings_data.js"), "--check"], {encoding: "utf8"});
  assert.match(out, /216 attack cards, 432 stat cards/);
  assert.match(dataSrc, /^\/\* 자동 생성 — scripts\/build_type_rankings_data\.js/);
  assert.ok(dataSrc.includes("globalThis.__PKC_TYPE_RANKINGS__ = {"));
  assert.ok(Buffer.byteLength(dataSrc) < 300 * 1024, "data file must stay in the hundreds of KB");
  assert.deepEqual([...data.typeOrder], TYPE_ORDER);
  for (const [k, v] of Object.entries(statData.typeColor)) assert.equal(data.typeColor[k], String(v).toUpperCase());
  assert.equal(JSON.stringify(data.typeKo), JSON.stringify(statData.typeKo));
  assert.equal(data.meta.gameVersion, "v0.6.40");
  assert.equal(data.meta.build, "4e68b45bee");
  assert.equal(data.meta.bundle, "app.89f6c77a6f.js");
  assert.match(statData.meta.formula.prokOn, /×1\.2\(올림\).*×0\.8\(버림\).*동률이면 보고 있는 뷰의 스탯을 올림/);
  assert.equal(Object.keys(data.attack).length, 216);
  assert.equal(Object.keys(data.stat).length, 432);
  assert.ok(data.moves.length > 50 && data.moves.every((m) => typeof m === "string" && m.length));
  // 모든 공격·스탯 행이 가리키는 개체가 있고, 스탯 개체는 type-stat-top5-data.json과 같다.
  for (const [id, p] of Object.entries(statData.pokemon)) {
    const q = data.pokemon[id];
    for (const f of ["n", "num", "t", "s", "m", "l", "y"]) {
      const copy = (v) => (Array.isArray(v) ? [...v] : v);
      assert.deepEqual(copy(q[f]), copy(p[f]), `stat pokemon ${id}.${f}`);
    }
  }
  // 자속 상위 기술(센 기술): moveNames + signatureMoves(866개체) · 확장 데이터의 pokemon.mv
  assert.ok(Array.isArray(statData.moveNames) && statData.moveNames.length > 100);
  assert.ok(statData.signatureMoves && Object.keys(statData.signatureMoves).length > 800);
  let withMv = 0;
  for (const [id, p] of Object.entries(data.pokemon)) {
    if (p.mv === undefined) continue;
    withMv += 1;
    assert.equal(p.mv.length % 5, 0, "mv tuple length " + id);
    assert.ok(p.mv.length / 5 >= 1 && p.mv.length / 5 <= 6, "mv count " + id);
    for (let i = 0; i < p.mv.length; i += 5) {
      assert.equal(typeof data.moves[p.mv[i]], "string", `mv move ${id}`);
      assert.ok(p.mv[i + 1] >= 0 && p.mv[i + 1] < 18, `mv type ${id}`);
      assert.ok(p.mv[i + 2] === 0 || p.mv[i + 2] === 1, `mv cat ${id}`);
      assert.ok(p.mv[i + 3] > 0 && p.mv[i + 4] > 0 && p.mv[i + 4] <= 1000, `mv power/acc ${id}`);
      // 자속 기술: 기술 타입이 그 개체의 타입 중 하나
      assert.ok(p.t.includes(data.typeOrder[p.mv[i + 1]]), `mv not STAB ${id}`);
    }
  }
  assert.ok(withMv > 380, "most pokemon carry signature moves: " + withMv);
  // 공격 행 주력 기술 인덱스도 공용 moves 표에 있다
  assert.equal(data.moves[data.attack[AK("normal", "all", "include", "include")].rows[0][3]], "묵사발");
  for (const card of Object.values(data.attack)) {
    for (const [id, rank, score, moveIdx, power, acc, kind, atkVal, tie] of card.rows) {
      const p = data.pokemon[String(id)];
      assert.ok(p && p.n && p.num && p.t.length, "pokemon missing: " + id);
      assert.ok(Number.isInteger(data.moves[moveIdx]) === false && typeof data.moves[moveIdx] === "string");
      assert.ok(power > 0 && acc > 0 && acc <= 100);
      assert.ok(kind === 0 || kind === 1);
      assert.ok(Number.isInteger(atkVal) && atkVal > 0);
      assert.ok(score > 0 && Number.isInteger(rank) && (tie === 0 || tie === 1));
    }
  }
});

test("공격 데이터: index.html #guide-type-top5 정적 카드 216장과 모든 행(이름·순위·점수·기술·위력·명중·공/특공·동점)이 같다", () => {
  const block = cardBlock(index, "guide-type-top5");
  const grid = block.slice(block.indexOf("data-t5-grid"), block.indexOf("data-t5-empty"));
  const articles = [...grid.matchAll(/<article class="t5-card"([^>]*)>([\s\S]*?)<\/article>/g)];
  assert.equal(articles.length, 216);
  assert.equal((block.match(/<article class="t5-card"/g) || []).length, 216, "기존 최강 딜러 카드는 그대로 남아 있다");
  let totalRows = 0;
  for (const [, attrText, body] of articles) {
    const attr = (name) => new RegExp(`${name}="([^"]*)"`).exec(attrText)[1];
    const key = AK(attr("data-t5-type"), attr("data-t5-cat"), attr("data-t5-mega"), attr("data-t5-legend"));
    const card = data.attack[key];
    assert.ok(card, "missing attack card " + key);
    const rows = [...body.matchAll(/<li class="t5-row[^"]*"[^>]*>[\s\S]*?<\/li>/g)].map((m) => m[0]);
    assert.equal(card.rows.length, rows.length, key + " row count");
    rows.forEach((r, i) => {
      const [id, rank, score, moveIdx, power, acc, kind, atkVal, tie] = card.rows[i];
      assert.equal(String(id), /data-t5-id="(\d+)"/.exec(r)[1], key + " id");
      assert.equal(rank, Number(/data-rank="(\d+)"/.exec(r)[1]), key + " rank");
      assert.equal(String(data.pokemon[id].num), /data-t5-fallback="(\d+)"/.exec(r)[1], key + " fallback");
      assert.equal(data.pokemon[id].n, esc(/class="t5-name">([^<]+)</.exec(r)[1]), key + " name");
      const moveM = /class="t5-move">([\s\S]*?) <small>\(([\d.]+) \/ ([\d.]+)%\)<\/small>/.exec(r);
      assert.equal(data.moves[moveIdx], esc(moveM[1]).trim(), key + " move");
      assert.equal(power, Number(moveM[2]), key + " power");
      assert.equal(acc, Number(moveM[3]), key + " acc");
      const scoreM = /<span class="t5-score"><b>([\d,]+)<\/b><small>((?:공|특공) \d+)<\/small><\/span>/.exec(r);
      assert.equal(score, Number(scoreM[1].replace(/,/g, "")), key + " score");
      assert.equal(`${kind ? "특공" : "공"} ${atkVal}`, scoreM[2], key + " atk label");
      assert.equal(Boolean(tie), r.includes("t5-tie"), key + " tie");
      assert.ok(card.rows[i][1] === i + 1);
      if (i > 0) assert.ok(score <= card.rows[i - 1][2], key + " sorted desc");
      // 카드의 타입 도트(개체 타입)도 데이터와 같다.
      const dots = [...r.matchAll(/class="type-dot"[^>]*title="([^"]+)"/g)].map((d) => d[1]);
      assert.deepEqual([...data.pokemon[id].t].map((t) => data.typeKo[t]), dots, key + " types");
    });
    totalRows += rows.length;
  }
  assert.equal(totalRows, 1718);
  // 알려진 값: 사이트 카드와 같은 결과 — v0.6.40 노말 전체 1위 레지기가스 묵사발 24,611(공 160) (게을킹 하락), 비행 전체·메가 제외·전설 제외 1위 켄호로우 19,759 공동 1위
  const normal = data.attack[AK("normal", "all", "include", "include")];
  assert.deepEqual([...normal.rows[0]], [486, 1, 24611, normal.rows[0][3], 120, 85.5, 0, 160, 0]);
  assert.equal(data.pokemon[normal.rows[0][0]].n, "레지기가스");
  assert.equal(data.moves[normal.rows[0][3]], "묵사발");
  const fly = data.attack[AK("flying", "all", "exclude", "exclude")];
  assert.equal(data.pokemon[fly.rows[0][0]].n, "켄호로우");
  assert.equal(fly.rows[0][2], 19759);
  assert.equal(fly.rows[0][8], 1, "켄호로우 공동 1위");
  assert.equal(fly.rows[1][8], 1);
  assert.equal(data.pokemon[fly.rows[1][0]].n, "켄호로우 (Femelle)");
  // 칠색조(비행 · 전체 · 메가 포함 · 전설 포함) 7위
  const flyAll = data.attack[AK("flying", "all", "include", "include")];
  assert.equal(data.pokemon[flyAll.rows[6][0]].n, "칠색조");
  assert.equal(flyAll.rows[6][1], 7);
  assert.equal(flyAll.rows[6][2], 22336);
  assert.equal(data.moves[flyAll.rows[6][3]], "불새");
});

test("스탯 데이터: type-stat-top5-data.json 432카드와 같고 공식(HP+max(공,특공)+방×0.5+특방×0.5·공포록 ×1.2/×0.8)과 일치한다", () => {
  const r1 = (x) => Math.round(x * 10) / 10;
  const up = (n) => Math.ceil(n * 12 / 10), down = (n) => Math.floor(n * 8 / 10);
  // v0.5.16 공포록 ON: 높은 쪽 ×1.2(올림)·낮은 쪽 ×0.8(버림), 공＝특공 동률이면 보는 뷰의 스탯을 올림
  function expected(stats, cat, prok) {
    const [hp, atk, def, spa, spd] = stats;
    let a = atk, s = spa;
    if (prok === "on") {
      if (atk > spa) { a = up(atk); s = down(spa); }
      else if (spa > atk) { a = down(atk); s = up(spa); }
      else if (cat === "spec") { a = down(atk); s = up(spa); }
      else { a = up(atk); s = down(spa); }
    }
    const attack = cat === "phys" ? a : cat === "spec" ? s : Math.max(a, s);
    return r1(hp + attack + def * 0.5 + spd * 0.5);
  }
  for (const t of TYPE_ORDER) for (const cat of CATS) for (const mega of MEGA) for (const legend of LEGEND) for (const prok of ["off", "on"]) {
    const key = SK(t, cat, mega, legend, prok);
    assert.equal(JSON.stringify(data.stat[key]), JSON.stringify(statData.cards[key]), "stat card differs: " + key);
    for (const [id, rank, score, tie] of data.stat[key].rows) {
      assert.equal(score, expected(data.pokemon[String(id)].s, cat, prok), `${key} id ${id}`);
      assert.equal(rank, data.stat[key].rows.indexOf(data.stat[key].rows.find((r) => r[0] === id)) + 1);
      assert.equal(Boolean(tie), data.stat[key].rows.filter((r) => r[2] === score).length > 1);
    }
  }
  // 알려진 값: 스탯 전체·공포록 OFF 노말 1위 해피너스 402.5 → 공포록 ON 해피너스 417.5 (v0.6.40 게을킹 공·특공 하락으로 1위 유지)
  const off = data.stat[SK("normal", "all", "include", "include", "off")];
  assert.equal(data.pokemon[off.rows[0][0]].n, "해피너스");
  assert.equal(off.rows[0][2], 402.5);
  const on = data.stat[SK("normal", "all", "include", "include", "on")];
  assert.equal(data.pokemon[on.rows[0][0]].n, "해피너스");
  assert.equal(on.rows[0][2], 417.5);
  // 메가·전설 제외 비행 공포록 ON 1위 망나뇽 349.5 (공 134→161↑, 특공 100→80↓)
  const fly = data.stat[SK("flying", "all", "exclude", "exclude", "on")];
  assert.equal(data.pokemon[fly.rows[0][0]].n, "망나뇽");
  assert.equal(fly.rows[0][2], 349.5);
  // v0.5.16 동률: 기라티나 100/100 — 전체·물리 뷰는 공 120↑·특공 80↓, 특수 뷰는 특공 120↑·공 80↓, 모두 390.0
  assert.deepEqual([...data.pokemon["487"].s], [150, 100, 120, 100, 120, 90]);
  for (const cat of ["all", "phys", "spec"]) {
    assert.equal(expected(data.pokemon["487"].s, cat, "on"), 390.0);
    assert.ok(data.stat[SK("ghost", cat, "include", "include", "on")].rows.some((r) => r[0] === 487), "기라티나 in ghost/" + cat);
    assert.ok(data.stat[SK("ghost", cat, "include", "include", "on")].rows.some((r) => r[0] === 48701), "기라티나 (오리진폼) in ghost/" + cat);
  }
  // 올림/버림: 97 → 117 / 77 (5의 배수가 아닌 종족값)
  assert.equal(expected([123, 100, 62, 97, 81, 68], "all", "on"), 314.5); // 공 100→120, 특공 97→77
  assert.equal(expected([123, 50, 62, 97, 81, 68], "spec", "on"), 123 + 117 + 31 + 40.5); // 97×1.2=116.4→117
  assert.equal(expected([123, 97, 62, 50, 81, 68], "phys", "on"), 123 + 117 + 31 + 40.5);
  assert.equal(expected([123, 95, 62, 95, 81, 68], "all", "on"), 308.5); // 동률 95/95 → 공 114↑(정확히)·특공 76↓ → 123+114+31+40.5
  // 동률 개체가 프로크 ON으로 순위가 바뀐 대표 타입: 고스트(OFF 기라티나·오리진폼 공동 370.0 → ON 오리진폼 394.0·기라티나 390.0)
  const ghostOff = data.stat[SK("ghost", "all", "include", "include", "off")].rows.slice(0, 2);
  assert.deepEqual(JSON.parse(JSON.stringify(ghostOff.map((r) => [data.pokemon[r[0]].n, r[2], r[3]]))), [["기라티나", 370.0, 1], ["기라티나 (오리진폼)", 370.0, 1]]);
  const ghostOn = data.stat[SK("ghost", "all", "include", "include", "on")].rows.slice(0, 2);
  assert.deepEqual(JSON.parse(JSON.stringify(ghostOn.map((r) => [data.pokemon[r[0]].n, r[2], r[3]]))), [["기라티나 (오리진폼)", 394.0, 0], ["기라티나", 390.0, 0]]);
});

test("popup.html: 7번째 탭 '랭킹'(data-guide-tab=typerank)과 타입 랭킹 패널 — 짧은 라벨 + 풀 이름 aria-label/title, 항상 활성", () => {
  const bar = popupHtml.slice(popupHtml.indexOf('id="guide-tabs"'), popupHtml.indexOf("</nav>", popupHtml.indexOf('id="guide-tabs"')));
  const buttons = [...bar.matchAll(/<button[^>]*data-guide-tab="([a-z]+)"[^>]*>([\s\S]*?)<\/button>/g)];
  assert.deepEqual(buttons.map((b) => b[1]), ["current", "boss", "dex", "trade", "legends", "meter", "typerank", "guides"]);
  const labelOf = (m) => (/^\s*<span>([^<]+)<\/span>/.exec(m[2]) ? /^\s*<span>([^<]+)<\/span>/.exec(m[2])[1] : m[2].replace(/<[^>]+>/g, "").trim());
  const expectLabels = {current: ["화면", "현재 화면"], boss: ["보스", "보스 분석"], dex: ["도감", "내 도감"],
    trade: ["교환", "교환"], legends: ["전설", "전설 기록"], meter: ["육성", "측정·육성"], typerank: ["랭킹", "타입 랭킹"], guides: ["공략", "공략 게시판"]};
  for (const m of buttons) {
    const [short, full] = expectLabels[m[1]];
    assert.equal(labelOf(m), short, m[1] + " visible label");
    assert.ok(m[0].includes(`aria-label="${full}"`), m[1] + " aria-label keeps the full name");
    assert.ok(m[0].includes(`title="${full}"`), m[1] + " title keeps the full name");
  }
  const rankBtn = buttons[6][0];
  assert.ok(rankBtn.includes('id="open-type-rankings"'));
  assert.ok(rankBtn.includes('role="tab"'));
  assert.ok(rankBtn.includes('aria-selected="false"'));
  assert.ok(rankBtn.includes('aria-controls="panel-typerank"'));
  assert.ok(!rankBtn.includes("disabled"), "타입 랭킹 탭은 항상 활성(disabled 아님)");

  const panel = panelHtml();
  assert.ok(panel.startsWith('<section id="panel-typerank" class="guide-panel" role="tabpanel" aria-labelledby="open-type-rankings" data-guide-panel="typerank" hidden>'));
  // 패널은 #main 밖(게임이 연결되지 않아도 보이는 자리) — panel-meter 다음·lineup-editor 앞
  const mainClose = popupHtml.indexOf("</main>");
  const p0 = popupHtml.indexOf('<section id="panel-typerank"');
  assert.ok(p0 > mainClose, "panel-typerank must sit outside #main");
  assert.ok(p0 > popupHtml.indexOf('<section id="panel-meter"'));
  // 세그먼트 공격 | 스탯
  assert.ok(panel.includes('role="tablist" aria-label="랭킹 종류"'));
  assert.ok(panel.includes('<button type="button" role="tab" id="tr-mode-attack" data-tr-mode="attack" aria-selected="true" aria-controls="tr-grid">공격</button>'));
  assert.ok(panel.includes('<button type="button" role="tab" id="tr-mode-stat" data-tr-mode="stat" aria-selected="false" aria-controls="tr-grid">스탯</button>'));
  // 타입 칩 18개 + 전체
  const chips = [...panel.matchAll(/data-tr-type="([a-z]+)"/g)].map((m) => m[1]);
  assert.deepEqual(chips, ["all", ...TYPE_ORDER]);
  // 옵션 접이식: 요약 + 4세트 토글(전체/물리/특수 · 메가 · 전설 · 스탯의 공포록 OFF/ON)
  assert.ok(panel.includes('<details id="tr-options" class="tr-options">'));
  assert.ok(panel.includes('<span class="tr-options-title">옵션</span><span id="tr-options-summary">전체 · 메가 포함 · 전설 포함</span>'));
  assert.deepEqual([...panel.matchAll(/data-tr-cat="([a-z]+)"/g)].map((m) => m[1]), ["all", "phys", "spec"]);
  assert.deepEqual([...panel.matchAll(/data-tr-mega="([a-z]+)"/g)].map((m) => m[1]), ["include", "exclude"]);
  assert.deepEqual([...panel.matchAll(/data-tr-legend="([a-z]+)"/g)].map((m) => m[1]), ["include", "exclude"]);
  assert.deepEqual([...panel.matchAll(/data-tr-prok="([a-z]+)"/g)].map((m) => m[1]), ["off", "on"]);
  assert.ok(panel.includes('<div class="tr-opt-group tr-proks" id="tr-prok-group" role="group" aria-label="공포록 보정 OFF/ON" hidden>'));
  assert.ok(panel.includes('<p id="tr-status" class="tr-status" role="status">18개 타입 · 전체 · 144마리 표시 중</p>'));
  assert.ok(panel.includes('<div id="tr-grid" class="tr-grid"></div>'));
  assert.ok(panel.includes("https://lppresident.github.io/pokecatch-extension/#type-rankings"));
  // 스크립트: 데이터 → 렌더러 → popup.js 순서
  const iData = popupHtml.indexOf('<script src="type-rankings-data.js" defer></script>');
  const iRank = popupHtml.indexOf('<script src="type-rankings.js" defer></script>');
  const iPopup = popupHtml.indexOf('<script src="popup.js" defer></script>');
  assert.ok(iData > 0 && iRank > iData && iPopup > iRank);
  // 8탭: CSS 그리드 8열, 가로 스크롤 없음
  assert.match(popupCss, /#guide-tabs\s*\{[^}]*grid-template-columns:\s*repeat\(8,\s*minmax\(0,\s*1fr\)\)/);
  assert.match(popupCss, /#guide-tabs\s*\{[^}]*overflow:\s*hidden/);
  assert.ok(popupCss.includes(".tr-root { display: grid;"));
  assert.ok(popupCss.includes("#tr-options-summary {"));
});

test("popup.js·guide-navigation: typerank는 게임 연결과 무관하게 stays — disconnectGame이 화면으로 되돌리지 않고 readGame도 #main을 건드리지 않는다", () => {
  assert.match(navSrc, /const guideTabOrder = \["current", "boss", "dex", "trade", "legends", "meter", "typerank", "guides"\];/);
  assert.ok(navSrc.includes('if (activeGuideTab !== "current" && activeGuideTab !== "boss" && activeGuideTab !== "typerank" && activeGuideTab !== "guides") setGuideTab("current");'));
  assert.ok(popupJs.includes('} else if (activeGuideTab === "typerank") {'));
  assert.ok(popupJs.includes('if (tab === "typerank") {'));
  // 탭 버튼 클릭 바인딩은 data-guide-tab 전체를 돌아 typerank도 포함한다.
  assert.ok(popupJs.includes('for (const button of document.querySelectorAll("#guide-tabs [data-guide-tab]"))'));
  assert.ok(!popupJs.includes('$("#open-type-rankings").disabled'), "게임 연결/해제 코드가 랭킹 탭을 비활성화하지 않는다");
});

test("extension/type-rankings.js: mini-DOM에서 공격/스탯 전환·옵션 접이식 요약·토글 조합·6~8위 접이식이 사이트와 같은 결과를 낸다", () => {
  const doc = createDocument(panelHtml());
  const context = vm.createContext({
    document: doc,
    pokemonIcons: {icon: (id) => { const el = doc.createElement("span"); el.className = "pokemon-icon"; el.dataset.iconFor = String(id); return el; }},
  });
  vm.runInContext(dataSrc, context);
  vm.runInContext(rankSrc, context);
  const q = (sel) => doc.querySelector("#type-rankings " + sel);
  const status = () => q("#tr-status").textContent;
  const summary = () => q("#tr-options-summary").textContent;
  const cards = () => doc.querySelectorAll("#tr-grid .tr-card");
  const rows = () => doc.querySelectorAll("#tr-grid .tr-row");
  const rowText = (row) => row.textContent.replace(/\s+/g, " ").trim();

  // 기본값: 공격 · 전체 · 메가 포함 · 전설 포함 — 사이트와 같은 18카드·144마리
  assert.equal(cards().length, 18);
  assert.equal(rows().length, 144);
  assert.equal(status(), "18개 타입 · 전체 · 144마리 표시 중");
  assert.equal(summary(), "전체 · 메가 포함 · 전설 포함");
  assert.equal(q("#tr-prok-group").hidden, true);
  assert.equal(q("#tr-top-note").textContent, "최강 딜러 TOP 5");
  assert.ok(rowText(rows()[0]).includes("레지기가스") && rowText(rows()[0]).includes("24,611") && rowText(rows()[0]).includes("공 160"));
  assert.ok(rowText(rows()[0]).includes("묵사발") && rowText(rows()[0]).includes("(120 / 85.5%)"));
  assert.equal(doc.querySelectorAll("#tr-grid .tr-icon .pokemon-icon").length, 144, "아이콘은 폼 id→기본 종 폴백으로 채운다");

  // v0.5.16: 공격 행에도 자속 상위 기술 칩 — 레지기가스의 주력 묵사발 옆에 기가임팩트 90
  const firstAtkRow = rows()[0];
  const atkChips = firstAtkRow.querySelectorAll(".tr-moves .tr-mv");
  assert.equal(atkChips.length, 1);
  assert.ok(atkChips[0].textContent.includes("기가임팩트") && atkChips[0].textContent.includes("90"));
  assert.ok(atkChips[0].getAttribute("title").includes("위력 90") && atkChips[0].getAttribute("title").includes("명중 90.9%"));
  assert.ok(atkChips[0].getAttribute("title").includes("물리") && atkChips[0].getAttribute("title").includes("노말"));

  // 스탯: 전체·공포록 OFF → 노말 1위 해피너스 402.5, 옵션 요약에 공포록 OFF
  q('[data-tr-mode="stat"]').click();
  assert.equal(cards().length, 18);
  assert.equal(rows().length, 144);
  assert.equal(summary(), "전체 · 메가 포함 · 전설 포함 · 공포록 OFF");
  assert.equal(q("#tr-top-note").textContent, "종합 스텟 TOP 5");
  assert.equal(q("#tr-prok-group").hidden, false);
  assert.equal(q('[data-tr-mode="stat"]').getAttribute("aria-selected"), "true");
  assert.equal(q('[data-tr-mode="attack"]').getAttribute("aria-selected"), "false");
  assert.ok(rowText(rows()[0]).includes("해피너스") && rowText(rows()[0]).includes("402.5"));
  assert.ok(rowText(rows()[0]).includes("HP 255") && rowText(rows()[0]).includes("특공 75") && rowText(rows()[0]).includes("방 10") && rowText(rows()[0]).includes("특방 135"));
  // 스탯 행에도 자속 상위 기술 2개 — 해피너스 「에코보이스 40 특 · 비장의무기 140 물」
  const healChips = rows()[0].querySelectorAll(".tr-moves .tr-mv");
  assert.equal(healChips.length, 2);
  assert.ok(healChips[0].textContent.includes("에코보이스") && healChips[0].textContent.includes("40"));
  assert.ok(healChips[1].textContent.includes("비장의무기") && healChips[1].textContent.includes("140"));

  // 공포록 ON: 노말 1위 해피너스 417.5, ↑/↓ 보정 표시 (특공 75→90↑·공 10→8↓)
  q('[data-tr-prok="on"]').click();
  assert.equal(status(), "18개 타입 · 전체 · 공포록 ON · 144마리 표시 중");
  assert.equal(summary(), "전체 · 메가 포함 · 전설 포함 · 공포록 ON");
  assert.ok(rowText(rows()[0]).includes("해피너스") && rowText(rows()[0]).includes("417.5"));
  assert.ok(rowText(rows()[0]).includes("특공 90↑") && rowText(rows()[0]).includes("공 8↓"));
  assert.ok(rows()[0].textContent.includes("특공 90↑"));

  // 비행 + 메가 제외 + 전설 제외 + 공포록 ON → 1카드 8마리, 망나뇽 349.5 (공 161↑·특공 80↓)
  q('[data-tr-type="flying"]').click();
  q('[data-tr-mega="exclude"]').click();
  q('[data-tr-legend="exclude"]').click();
  assert.equal(cards().length, 1);
  assert.equal(status(), "비행 · 전체 · 메가 제외 · 전설 제외 · 공포록 ON · 8마리 표시 중");
  assert.equal(summary(), "전체 · 메가 제외 · 전설 제외 · 공포록 ON");
  const flyNames = rows().map((r) => r.querySelector(".tr-name").textContent.trim());
  assert.deepEqual(flyNames, ["망나뇽", "보만다", "갸라도스", "토게키스", "워글", "아케오스", "둥실라이드", "돈크로우"]);
  assert.ok(rowText(rows()[0]).includes("349.5"));
  assert.ok(rowText(rows()[0]).includes("공 161↑") && rowText(rows()[0]).includes("특공 80↓"));
  assert.equal(q(".tr-more summary").textContent, "6~8위");
  assert.equal(q(".tr-more").open, false);
  assert.ok(!rows().some((r) => r.textContent.includes("메가 레쿠쟈") || r.textContent.includes("이벨타르")));

  // 물리로 바꾸면 비행·물리·메가 제외·전설 제외·공포록 ON 6~8위가 돈크로우·찌르호크·글라이온
  q('[data-tr-cat="phys"]').click();
  assert.equal(rows().slice(5).map((r) => r.querySelector(".tr-name").textContent.trim()).join(","), "돈크로우,찌르호크,글라이온");
  assert.equal(status(), "비행 · 물리 · 메가 제외 · 전설 제외 · 공포록 ON · 8마리 표시 중");

  // 공격으로 돌아가면 공포록 그룹은 숨고 요약에도 공포록이 빠진다 — 공격 랭킹에는 공포록 토글이 없다
  q('[data-tr-mode="attack"]').click();
  assert.equal(q("#tr-prok-group").hidden, true);
  assert.equal(summary(), "물리 · 메가 제외 · 전설 제외");
  assert.equal(status(), "비행 · 물리 · 메가 제외 · 전설 제외 · 8마리 표시 중");
  const atk = rows().map((r) => r.querySelector(".tr-name").textContent.trim());
  assert.deepEqual(atk.slice(0, 3), ["켄호로우", "켄호로우 (Femelle)", "돈크로우"]);
  assert.ok(rowText(rows()[0]).includes("19,759"));
  assert.ok(rows()[0].querySelector(".tr-tie"), "공동 1위 배지");

  // 전체·전체로 되돌리면 공격 18카드 144마리
  q('[data-tr-cat="all"]').click();
  q('[data-tr-type="all"]').click();
  q('[data-tr-mega="include"]').click();
  q('[data-tr-legend="include"]').click();
  assert.equal(cards().length, 18);
  assert.equal(rows().length, 144);
  assert.equal(status(), "18개 타입 · 전체 · 144마리 표시 중");

  // 점수 함수(스탯)도 사이트 공식과 같다 — v0.5.16: ×1.2 올림·×0.8 버림, 동률이면 보는 뷰의 스탯을 올림
  const api = context.typeRankings;
  assert.equal(api.statScore({hp: 150, atk: 160, def: 100, spa: 95, spd: 65}, "all", "on"), 424.5);
  assert.equal(api.statScore({hp: 255, atk: 10, def: 10, spa: 75, spd: 135}, "all", "off"), 402.5);
  assert.equal(api.statScore({hp: 100, atk: 150, def: 90, spa: 180, spd: 160}, "all", "on"), 441.0);
  assert.equal(api.statScore({hp: 100, atk: 150, def: 90, spa: 180, spd: 160}, "phys", "on"), 345.0);
  // 기라티나 100/100 → 공 120↑·특공 80↓, 390.0 (전체·물리·특수 모두)
  const giratina = {hp: 150, atk: 100, def: 120, spa: 100, spd: 120};
  for (const cat of ["all", "phys", "spec"]) assert.equal(api.statScore(giratina, cat, "on"), 390.0);
  assert.equal(JSON.stringify(api.adjustStats(giratina, "all", "on")), JSON.stringify({hp: 150, atk: 120, spa: 80, def: 120, spd: 120}));
  assert.equal(JSON.stringify(api.adjustStats(giratina, "spec", "on")), JSON.stringify({hp: 150, atk: 80, spa: 120, def: 120, spd: 120}));
  // 올림/버림: 97 → 117 / 77
  assert.equal(JSON.stringify(api.adjustStats({hp: 100, atk: 97, def: 50, spa: 50, spd: 50}, "all", "on")), JSON.stringify({hp: 100, atk: 117, spa: 40, def: 50, spd: 50}));
  assert.equal(JSON.stringify(api.adjustStats({hp: 100, atk: 50, def: 50, spa: 97, spd: 50}, "all", "on")), JSON.stringify({hp: 100, atk: 40, spa: 117, def: 50, spd: 50}));
});

test("extension/type-rankings.js: 스탯 공포록 ON에서 동률 개체(기라티나)가 물리·특수 두 뷰 모두에 120으로 나온다", () => {
  const doc = createDocument(panelHtml());
  const context = vm.createContext({document: doc, pokemonIcons: {icon: () => null}});
  vm.runInContext(dataSrc, context);
  vm.runInContext(rankSrc, context);
  const q = (sel) => doc.querySelector("#type-rankings " + sel);
  q('[data-tr-mode="stat"]').click();
  q('[data-tr-prok="on"]').click();
  q('[data-tr-type="ghost"]').click();
  // 전체: 기라티나 (오리진폼) 394.0 · 기라티나 390.0 (공 120↑·특공 80↓)
  const allRows = doc.querySelectorAll("#tr-grid .tr-row").map((r) => r.textContent.replace(/\s+/g, " ").trim());
  assert.ok(allRows[0].includes("기라티나 (오리진폼)") && allRows[0].includes("394.0"));
  assert.ok(allRows[1].includes("기라티나") && allRows[1].includes("390.0"));
  assert.ok(allRows[1].includes("공 120↑") && allRows[1].includes("특공 80↓"));
  // 물리: 1·2위 모두 기라티나 (오리진폼)·기라티나, 공 120↑
  q('[data-tr-cat="phys"]').click();
  const physRows = doc.querySelectorAll("#tr-grid .tr-row").map((r) => r.textContent.replace(/\s+/g, " ").trim());
  assert.ok(physRows.some((t) => t.includes("기라티나") && t.includes("공 120↑") && t.includes("390.0")));
  assert.ok(physRows.some((t) => t.includes("기라티나 (오리진폼)") && t.includes("394.0")));
  // 특수: 특공 120↑로 역시 기라티나·오리진폼이 나온다(공 80↓)
  q('[data-tr-cat="spec"]').click();
  const specRows = doc.querySelectorAll("#tr-grid .tr-row").map((r) => r.textContent.replace(/\s+/g, " ").trim());
  assert.ok(specRows.some((t) => t.includes("기라티나") && t.includes("특공 120↑") && t.includes("공 80↓") && t.includes("390.0")));
  // 특수 뷰의 이동 칩은 특수 기술만 — 기라티나 「용성군 · 용의파동」
  const gmv = specRows.find((t) => t.includes("기라티나") && !t.includes("오리진폼"));
  assert.ok(gmv.includes("용성군") && gmv.includes("130") && gmv.includes("용의파동"));
});

test("사이트 index.html: 상단 nav '18타입 랭킹' → #type-rankings, main 안 새 섹션 + 같은 데이터 재사용, 기존 카드 2장 유지", () => {
  const nav = index.slice(index.indexOf('<nav class="guide-nav"'), index.indexOf("</nav>", index.indexOf('<nav class="guide-nav"')));
  const links = [...nav.matchAll(/<a href="#([a-z-]+)"[^>]*>([^<]+)/g)].map((m) => [m[1], m[2].replace(/<[^>]+>/g, "").trim()]);
  const hrefs = links.map(([h]) => h);
  assert.ok(hrefs.includes("type-rankings"));
  assert.ok(hrefs.indexOf("mega-tiers") < hrefs.indexOf("type-rankings") && hrefs.indexOf("type-rankings") < hrefs.indexOf("guides"));
  assert.ok(nav.includes('<a href="#type-rankings">18타입 랭킹</a>'));
  assert.ok(index.includes('<link rel="stylesheet" href="type-rankings.css?v=2026.12.30">'));
  assert.ok(index.includes('<script src="type-rankings.js?v=2026.12.30" defer></script>'));
  assert.ok(index.includes('type-stat-top5.js') && index.indexOf('type-rankings.js') > index.indexOf('type-stat-top5.js'));

  // main > section[id] (navigation.js의 guideSections가 잡는 자리) — #guides 앞·#mega-tiers 뒤
  const sec0 = index.indexOf('<section id="type-rankings" aria-labelledby="type-rankings-title">');
  assert.ok(sec0 > index.indexOf('<section id="mega-tiers"'));
  assert.ok(sec0 < index.indexOf('<section id="guides" aria-labelledby="guides-title">'));
  assert.ok(sec0 > index.indexOf('<main class="wrap">') && sec0 < index.indexOf("</main>"));
  const sec = index.slice(sec0, index.indexOf('<section id="guides" aria-labelledby="guides-title">'));
  assert.ok(sec.includes('<div class="section-head"><h2 id="type-rankings-title">18타입 랭킹</h2></div>'));
  assert.ok(sec.includes('role="tablist" aria-label="랭킹 종류"'));
  assert.ok(sec.includes('id="trs-mode-attack" data-trs-mode="attack" aria-selected="true"'));
  assert.ok(sec.includes('id="trs-mode-stat" data-trs-mode="stat" aria-selected="false"'));
  const chips = [...sec.matchAll(/data-trs-type="([a-z]+)"/g)].map((m) => m[1]);
  assert.deepEqual(chips, ["all", ...TYPE_ORDER]);
  assert.deepEqual([...sec.matchAll(/data-trs-cat="([a-z]+)"/g)].map((m) => m[1]), ["all", "phys", "spec"]);
  assert.deepEqual([...sec.matchAll(/data-trs-mega="([a-z]+)"/g)].map((m) => m[1]), ["include", "exclude"]);
  assert.deepEqual([...sec.matchAll(/data-trs-legend="([a-z]+)"/g)].map((m) => m[1]), ["include", "exclude"]);
  assert.deepEqual([...sec.matchAll(/data-trs-prok="([a-z]+)"/g)].map((m) => m[1]), ["off", "on"]);
  assert.ok(sec.includes('id="trs-prok-group" role="group" aria-label="공포록 보정 OFF/ON" hidden'));
  assert.ok(sec.includes('id="trs-view"'));
  assert.ok(sec.includes('id="trs-status"'));
  assert.ok(sec.includes('href="#guide-type-top5"') && sec.includes('href="#guide-type-stat-top5"'));

  // 기존 공략 카드 2장은 그대로 남아 있다(중복 삭제 금지)
  assert.equal((cardBlock(index, "guide-type-top5").match(/<article class="t5-card"/g) || []).length, 216);
  assert.ok(cardBlock(index, "guide-type-stat-top5").includes('<div class="ts-grid" data-ts-grid></div>'));
  // 새 섹션은 같은 데이터/렌더러를 재사용 — 수치를 따로 박지 않는다
  assert.ok(siteRankSrc.includes('document.querySelector("#guide-type-top5 [data-t5-grid]")'));
  assert.ok(siteRankSrc.includes("type-stat-top5-data.json"));
  assert.ok(!/24,611|402\.5|424\.5|349\.3/.test(siteRankSrc), "사이트 랭킹 스크립트는 수치를 복제하지 않는다");
  assert.ok(siteRankSrc.includes("globalThis.typeRankingsSite = {adjustStats, scoreOf};"));
  // CSS: #type-rankings 안에서 guide-board 변수를 재정의하고, '전체' 칩 대비를 고정한다
  assert.ok(siteRankCss.includes("#type-rankings {\n  --gb-bg: #111827;"));
  assert.ok(siteRankCss.includes('.t5-chips button[data-trs-type="all"][aria-pressed="true"]'));
  assert.ok(siteRankCss.includes(".trs-root { display: grid; gap: 12px; min-width: 0;"));
  assert.ok(siteRankCss.includes("#type-rankings #trs-prok-group[hidden] { display: none; }"));
  // v0.5.16: 공포록 규칙 문구(올림·버림, 동률이면 보는 뷰의 스탯을 올림)와 센 기술 칩
  assert.ok(sec.includes("공포록 ON은 높은 쪽 ×1.2(올림)·낮은 쪽 ×0.8(버림)이고, 공＝특공 동률이면 보는 뷰의 스탯을 올립니다"));
  assert.ok(sec.includes("자속 상위 기술(센 기술) 2개"));
  const statCard = cardBlock(index, "guide-type-stat-top5");
  assert.ok(statCard.includes("×1.2(올림)") && statCard.includes("×0.8(버림)"));
  assert.ok(statCard.includes("보고 있는 뷰의 스탯을 올립니다") && !statCard.includes("1.0 그대로") && !statCard.includes("1.0을 유지"));
  // 센 기술: 사이트 공격 카드(type-top5.js)와 스탯 카드(type-stat-top5.js) 모두 같은 JSON의 signatureMoves를 쓴다
  const siteAttackSrc = read("type-top5.js");
  const siteStatSrc = read("type-stat-top5.js");
  assert.ok(siteAttackSrc.includes("appendMoveChips") && siteAttackSrc.includes("json.signatureMoves") && siteAttackSrc.includes('class="t5-moves"'));
  assert.ok(siteStatSrc.includes("signatureFor") && siteStatSrc.includes("json.signatureMoves") && siteStatSrc.includes('class="ts-moves"'));
  assert.ok(siteStatSrc.includes("Math.ceil(n * 12 / 10)") && siteStatSrc.includes("Math.floor(n * 8 / 10)"));
  assert.ok(siteRankSrc.includes("Math.ceil(n * 12 / 10)") && siteRankSrc.includes("Math.floor(n * 8 / 10)"));
  assert.ok(rankSrc.includes("Math.ceil(n * 12 / 10)") && rankSrc.includes("Math.floor(n * 8 / 10)"));
  assert.ok(read("type-top5.css").includes(".t5-moves {") && read("type-top5.css").includes(".t5-mv {"));
  assert.ok(read("type-stat-top5.css").includes(".ts-moves {") && read("type-stat-top5.css").includes(".ts-mv {"));
  assert.ok(popupCss.includes(".tr-moves {") && popupCss.includes(".tr-mv {"));
  assert.ok(read("scripts/audit_type_stat_top5_v06354.js").includes("prokUp") && read("scripts/audit_type_stat_top5_v06354.js").includes("Math.ceil(n * 12 / 10)"));
});

test("Safari 유저스크립트: 새 탭·패널 마크업, 8열 탭 CSS, 랭킹 데이터·렌더러 내장, guideTabOrder·showGuideView 갱신", () => {
  const {markup, css} = safariMount();
  // 탭 바: 짧은 라벨 8개 + 풀 이름 aria-label/title
  assert.ok(markup.includes('<button type="button" role="tab" id="open-type-rankings" data-guide-tab="typerank" aria-selected="false" aria-controls="panel-typerank" aria-label="타입 랭킹" title="타입 랭킹">랭킹</button>'));
  assert.ok(markup.includes('<button type="button" role="tab" id="open-guides" data-guide-tab="guides" aria-selected="false" aria-controls="panel-guides" aria-label="공략 게시판" title="공략 게시판">공략</button>'));
  assert.ok(markup.includes('aria-label="측정·육성" title="측정·육성">\n      <span>육성</span>'));
  assert.ok(markup.includes('aria-label="현재 화면" title="현재 화면">화면</button>'));
  assert.ok(!markup.includes(">현재 화면</button>"), "탭 표시 라벨은 짧은 이름");
  // 패널
  assert.ok(markup.includes('<section id="panel-typerank" class="guide-panel" role="tabpanel" aria-labelledby="open-type-rankings" data-guide-panel="typerank" hidden>'));
  assert.ok(markup.includes('<div id="tr-grid" class="tr-grid"></div>'));
  assert.ok(markup.includes('id="tr-prok-group"'));
  assert.ok(markup.indexOf('id="panel-typerank"') < markup.indexOf('<section id="lineup-editor"'));
  // CSS
  assert.ok(css.includes("#guide-tabs {\n  display: grid; grid-template-columns: repeat(8, minmax(0, 1fr)); gap: 3px;"));
  assert.ok(css.includes(".tr-root { display: grid; gap: 8px; min-width: 0; }"));
  assert.ok(css.includes("#tr-options-summary {"));
  assert.ok(css.includes(".tr-moves {") && css.includes(".tr-mv {"));
  // 스크립트 내장(바이트 동일)
  assert.ok(safari.includes(dataSrc.replace(/\n+$/, "")), "type-rankings-data.js must be embedded verbatim");
  assert.ok(safari.includes(rankSrc.replace(/\n+$/, "")), "type-rankings.js must be embedded verbatim");
  assert.ok(safari.includes('const guideTabOrder = ["current", "boss", "dex", "trade", "legends", "meter", "typerank", "guides"];'));
  assert.ok(safari.includes('if (activeGuideTab !== "current" && activeGuideTab !== "boss" && activeGuideTab !== "typerank" && activeGuideTab !== "guides") setGuideTab("current");'));
  assert.ok(safari.indexOf("globalThis.__PKC_TYPE_RANKINGS__") < safari.lastIndexOf('bindSupplementalInfo(document, chrome.storage'));
  // Full-size artwork remains on the site; compressed offline previews are intentionally packaged.
  const zip = fs.statSync(path.join(root, "downloads", "pokecatch-guide-extension.zip")).size;
  assert.ok(zip < 5 * 1024 * 1024, "ZIP size: " + zip);
  // Limit the offline preview snapshot separately from the embedded engine.
  const guideBytes = fs.statSync(path.join(root, "extension", "native-guide-data.js")).size;
  assert.ok(guideBytes < 7 * 1024 * 1024, "native guide snapshot size: " + guideBytes);
  assert.ok(fs.statSync(path.join(root, "downloads", "pokecatch-guide-safari.user.js")).size - guideBytes < 6.5 * 1024 * 1024);
  assert.equal(manifest.version, JSON.parse(read("downloads/extension-version.json")).version);
});
