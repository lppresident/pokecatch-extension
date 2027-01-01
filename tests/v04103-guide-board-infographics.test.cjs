const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.join(__dirname, "..");
const {loadSiteIndexHtml} = require("./helpers/guide-board-content.cjs");
const index = loadSiteIndexHtml(); // index.html + content/guide-board.json 카드를 브라우저처럼 렌더한 HTML
const boardJs = fs.readFileSync(path.join(root, "guide-board.js"), "utf8");
const boardCss = fs.readFileSync(path.join(root, "guide-board.css"), "utf8");
const iconData = JSON.parse(
  fs.readFileSync(path.join(root, "pokemon-icon-data.js"), "utf8")
    .replace(/^\s*globalThis\.pokemonIconData\s*=\s*/, "")
    .trim()
    .replace(/;$/, ""),
);

// v0.4.103: @destryyy 공략 카드 8종의 펼친 본문을 인포그래픽 HTML/CSS로 개편.
// 접힌 목록(summary)·id·분류·공유 버튼·출처·원본 접이식은 그대로 두고 본문만 리디자인한다.

const CARDS = [
  "guide-underground-top10",
  "guide-legendary-rank",
  "guide-mega-top20",
  "guide-rare-uncommon",
  "guide-underground-teams",
  "guide-mega-raids",
  "guide-arceus-boss",
  "guide-candy-rankup",
];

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

function resolveIcon(key) {
  if (typeof key === "number") return iconData.forms[String(key)] ?? (key <= 1025 ? key : null);
  const bare = key.replace(/^\s*✦\s*/, "").replace(/\s*\(.+\)$/, "");
  return iconData.named[key] ?? iconData.named[bare];
}

test("eight cards keep their summaries, ids, categories and source links while gaining infographic bodies", () => {
  const expected = {
    "guide-underground-top10": ["underground", "지하통로 12개 구역 TOP 10"],
    "guide-legendary-rank": ["ranking", "전설 랭크업 티어표 (S~F)"],
    "guide-mega-top20": ["ranking", "메가 TOP 20 — 지하통로·엘리트 V"],
    "guide-rare-uncommon": ["ranking", "조금 드묾·드묾 랭크업 TOP 10"],
    "guide-underground-teams": ["underground", "지하통로 테마별 베스트 팀 (v0.6.33)"],
    "guide-mega-raids": ["training", "메가 레이드 10종 — 메가스톤 획득처"],
    "guide-arceus-boss": ["training", "아르세우스 월드보스 가이드 (v0.6.401)"],
    "guide-candy-rankup": ["training", "랭크업 사탕 선택 — 경험사탕 특대 vs 이상한사탕"],
  };
  for (const id of CARDS) {
    const block = cardBlock(id);
    const [category, title] = expected[id];
    assert.ok(block.startsWith('<details class="gb-post" id="' + id + '" data-guide-category="' + category + '"'), id + " opener unchanged");
    const summary = block.slice(0, block.indexOf("</summary>") + 10);
    assert.ok(summary.includes("<strong>" + title + "</strong>"), id + " summary title unchanged");
    assert.ok(summary.includes('<time datetime="2026-12-28">12/28</time>') || summary.includes('<time datetime="2026-12-31">12/31</time>'), id + " date");
    assert.ok(summary.includes('<span class="gb-expand"'), id + " expand arrow kept");
    const body = block.slice(block.indexOf('<div class="gb-body">'));
    assert.ok(body.includes('class="gv-banner"'), id + " banner");
    assert.ok(body.includes('class="gb-key-points"'), id + " at-a-glance box");
    assert.ok(body.includes('<details class="fold gb-image-full gb-orig">'), id + " original infographic fold");
    assert.ok(body.includes("assets/guide-1228/"), id + " original image link");
    assert.ok(body.includes('loading="lazy"'), id + " lazy image");
    assert.ok(body.includes('class="gb-source"'), id + " source line");
    assert.ok(body.includes("@destryyy"), id + " credit");
    assert.ok(/https:\/\/discord\.com\/channels\/1558172928649207899\/1572678629161443501\/\d+/.test(body), id + " discord source");
    assert.ok(!/<script/i.test(body), id + " no script inside card body");
    assert.ok(!/src="https?:\/\//.test(body), id + " no hotlinked images inside card body");
  }
  const allIds = [...index.matchAll(/<details[^>]*\bid="(guide-[^"]+)"/g)].map((m) => m[1]);
  assert.equal(new Set(allIds).size, allIds.length, "duplicate guide ids");
});

test("underground top10 renders 12 themed zone cards with 1-10 rankings, gold top 3, type pills and a 6-mon strip", () => {
  const block = cardBlock("guide-underground-top10");
  assert.equal(count(block, 'class="gv-zone"'), 12, "12 zone cards");
  assert.equal(count(block, 'class="gv-zone-head"'), 12);
  assert.equal(count(block, 'class="gv-rank-list"'), 12);
  assert.equal(count(block, 'class="gv-floor"'), 120, "10 ranked mons per zone");
  assert.equal(count(block, '<li class="is-top">'), 36, "gold top 3 per zone");
  assert.equal(count(block, 'class="gv-type"'), 36, "3 foe type pills per zone");
  assert.equal(count(block, '<span class="gv-six-rank">'), 6, "six-to-max strip");
  for (const zone of ["침수", "화산", "수정", "어둠", "고대", "갱도", "수풀", "공업", "빙결", "유골", "아지트", "운석"]) {
    assert.ok(block.includes("<h4>" + zone + "</h4>"), "missing zone: " + zone);
  }
  for (const [name, floor] of [["디아루가", "376"], ["칠색조", "389"], ["원시그란돈", "351"], ["메가한카리아스", "358"], ["메가갸라도스", "358"]]) {
    assert.ok(block.includes("<span class=\"gv-name\">" + name) && block.includes(floor + "<small>층</small>"), name + " " + floor);
  }
  assert.equal(count(block, 'class="gv-plate"'), 11, "Arceus plate badges in top10");
  assert.ok(block.includes("금색 1~3위 = 베스트 팀"));
  assert.ok(block.includes('href="#guide-underground-teams"'));
  assert.ok(block.includes("v0.6.35"));
  // 1위 침수 = 디아루가 376, 10위 운석 = 메가한카리아스 358
  const firstZone = block.slice(block.indexOf('<article class="gv-zone"'), block.indexOf("</article>"));
  assert.ok(firstZone.includes('<span class="gv-ranknum">1</span>') && firstZone.includes("data-guide-pokemon=\"디아루가\""));
  assert.ok(firstZone.includes('<span class="gv-ranknum">10</span>') && firstZone.includes("data-guide-pokemon=\"메가전룡\""));
});

test("legendary tier list ships S/A/B/C/D/F colour tiers with 66 chips and the legendary/combo callouts", () => {
  const block = cardBlock("guide-legendary-rank");
  for (const tier of ["s", "a", "b", "c", "d", "f"]) {
    assert.ok(block.includes('class="gv-tier gv-tier--' + tier + '"'), "tier " + tier);
  }
  assert.equal(count(block, 'class="gv-tier gv-tier--'), 6);
  assert.equal(count(block, 'class="gv-chip"'), 66, "3+8+17+11+17+10 chips");
  const tierB = block.slice(block.indexOf("gv-tier--b"), block.indexOf("gv-tier--c"));
  assert.equal(count(tierB, 'class="gv-chip"'), 17);
  assert.ok(tierB.includes("랜드로스") && tierB.includes("영물폼") && tierB.includes('data-guide-pokemon="랜드로스 (landorus-therian)"'));
  assert.ok(block.includes("굴레를 벗어남") && block.includes('data-guide-pokemon="후파 (hoopa-unbound)"'));
  assert.ok(block.includes("페어리 플레이트"));
  assert.ok(block.includes("전설 1마리만"));
  assert.ok(block.includes("화이트큐레무 ↔ 블랙큐레무·레시라무"));
  assert.ok(block.includes("12/26 @destryyy 최신판 v0.6.33"));
});

test("mega top 20 has two five-rank panels with legendary stars and a combined S/A/B tier table", () => {
  const block = cardBlock("guide-mega-top20");
  assert.equal(count(block, 'class="gv-rank-panel"'), 2);
  const panels = block.split('class="gv-top5"').slice(1).map((x) => x.slice(0, x.indexOf("</ol>")));
  assert.equal(panels.length, 2);
  assert.equal(count(panels[0], "<li>"), 5);
  assert.equal(count(panels[1], "<li>"), 5);
  assert.ok(panels[0].includes("원시그란돈") && panels[0].includes("<b>1</b>") === false && panels[0].indexOf("원시그란돈") < panels[0].indexOf("메가뮤츠X"));
  assert.ok(panels[1].includes("메가헤라크로스") && panels[1].includes("메가다크펫"));
  assert.ok(block.includes('title="전설"'), "legendary star marker");
  assert.equal(count(block, 'class="gv-star"'), 5, "3 stars in top5 + 2 in tiers");
  assert.equal(count(block, 'class="gv-chip"'), 20, "S4+A7+B9 combined tiers");
  assert.ok(block.includes("메가뮤츠X(지하통로 2위)와 메가다크펫(엘리트 V 5위)"));
});

test("rare & uncommon top 10 grid shows both 10-mon rankings with podium highlights", () => {
  const block = cardBlock("guide-rare-uncommon");
  assert.equal(count(block, 'class="gv-top10-section '), 2);
  assert.equal(count(block, 'class="gv-top-tile'), 20);
  assert.equal(count(block, "is-podium"), 6, "top 3 podium in each list");
  const uncommon = block.slice(block.indexOf("gv-top10-section--uncommon"), block.indexOf("gv-top10-section--rare"));
  const rare = block.slice(block.indexOf("gv-top10-section--rare"));
  assert.ok(uncommon.includes("불비달마") && uncommon.includes("달마모드") && uncommon.includes("하리뭉"));
  assert.ok(rare.includes("게을킹") && rare.includes("브리가론"));
  assert.ok(uncommon.includes("data-guide-pokemon=\"불비달마 (darmanitan-zen)\""));
  assert.ok(block.includes("12/26 @destryyy 최신판 v0.6.33"));
});

test("underground teams shows 6 theme cards with megas/no-mega rows, attack/sp-atk badges, floors and v0.6.35 warning", () => {
  const block = cardBlock("guide-underground-teams");
  assert.equal(count(block, 'class="gv-zone gv-teamcard"'), 6);
  assert.equal(count(block, 'class="gv-team-row'), 12);
  assert.equal(count(block, 'class="gv-team-floor"'), 12);
  assert.equal(count(block, 'class="gv-member"'), 36);
  assert.equal(count(block, 'class="gv-member"'), count(block, 'class="gv-taste is-'));
  assert.equal(count(block, '<em class="gv-best">best</em>'), 3, "침수·화산·고대 best");
  assert.ok(block.includes('class="gv-warn"') && block.includes("현재 게임은 v0.6.401"));
  assert.ok(block.includes("v0.6.33 기준 <strong>6개 테마</strong>"));
  assert.ok(block.includes("v0.6.40 보상 변경"));
  assert.ok(block.includes("수풀·공업·빙결·유골·아지트·운석"));
  assert.ok(block.includes("12개 구역") && block.includes('href="#guide-underground-top10"'));
  assert.ok(block.includes("<b>375</b>") && block.includes("<b>352</b>") && block.includes("<b>355</b>"));
  assert.ok(block.includes('<small class="gv-plate-name">고스트</small>') && block.includes('<small class="gv-plate-name">독</small>') && block.includes('<small class="gv-plate-name">얼음</small>'));
  assert.equal(count(block, '<span class="gv-six-rank">'), 6, "v0.6.33 six-to-max strip");
  assert.ok(block.includes("<strong>블랙큐레무</strong>"));
});

test("mega raids card has a 5-KPI strip, 10 raid cards with weather badges, extra-open tags and the Lucario tip", () => {
  const block = cardBlock("guide-mega-raids");
  assert.equal(count(block, 'class="gv-kpi"'), 5);
  assert.equal(count(block, '<article class="gv-raid"'), 10);
  assert.equal(count(block, 'class="gv-weather '), 10);
  assert.equal(count(block, 'class="gv-raid-extra"'), 3, "야도란·얼음귀신·샤크니아 weather open");
  assert.equal(count(block, 'class="gv-raid-extra is-gold"'), 1, "메가루카리오");
  assert.ok(block.includes("3시간 중 1시간 열림") && block.includes("12시간 중 1시간 열림") && block.includes("4시간 중 1시간 열림"));
  assert.ok(block.includes("칼로스 리그 클리어") && block.includes("약 25승") && block.includes("약 15승"));
  assert.ok(block.includes("항상 이로치") && block.includes("메가루카리오"));
  assert.ok(block.includes("애터열매"));
  assert.ok(block.includes('data-guide-pokemon="메가얼음귀신"'));
});

test("arceus world boss splits first shield, catch, second shield and Elite I-V, with six first attackers and 24/25/26s fighting teams", () => {
  const block = cardBlock("guide-arceus-boss");
  assert.equal(count(block, 'class="gv-kpi"'), 10, "6 top KPIs + 4 Arceus-team KPIs");
  assert.equal(count(block, 'class="gv-phase"'), 4);
  assert.equal(count(block, 'class="gv-stepnum"'), 4);
  for (const text of ["2차 방패", "3줄", "×1.5", "4연속", "지존의 주얼", "색이 다른 아르세우스", "godStat", "+20%", "적응", "신들의 신", "심판의뭉치", "11,867", "12,970"]) {
    assert.ok(block.includes(text), "v0.6.401 arceus rule missing: " + text);
  }
  assert.equal(count(block, 'class="gv-arceus-team '), 3);
  assert.equal(count(block, 'class="gv-team6"'), 3);
  const teams = block.split('class="gv-team6"').slice(1).map((x) => x.slice(0, x.indexOf("</ol>")));
  assert.equal(teams.length, 3);
  for (const t of teams) assert.equal(count(t, "<li>"), 6, "6 mons per capture team");
  assert.ok(block.includes("<b>24초</b>") && block.includes("<b>25초</b>") && block.includes("<b>26초</b>"));
  assert.ok(block.includes("메가뮤츠Y") && block.includes("테오키스(어택폼)") && block.includes("굴레를 벗어난 후파"));
  assert.ok(block.includes('data-guide-pokemon="테오키스 (deoxys-attack)"'));
  assert.ok(block.includes('data-guide-pokemon="메로엣타 (meloetta-pirouette)"'));
  assert.ok(block.includes("매주 금요일 18시") && block.includes("18마리") && block.includes("24시간"));
  assert.equal(count(block, 'class="gv-six-rank">'), 6, "first six attackers");
});

test("candy rank-up card ships rank I-V bars, a rare-candy worth table and the full threshold table", () => {
  const block = cardBlock("guide-candy-rankup");
  assert.equal(count(block, 'class="gv-rankbar"'), 5);
  assert.equal(count(block, 'class="gv-rank-track"'), 5);
  assert.equal(count(block, 'class="gv-best"'), 0);
  for (const style of ["--ga:81.05%;--gb:97.89%;--go:89.47%", "--ga:74.74%;--gb:90.53%;--go:83.16%", "--ga:56.84%;--gb:71.58%;--go:64.21%"]) {
    assert.ok(block.includes(style), "bar position " + style);
  }
  for (const lv of ["Lv.82 ~ Lv.98", "Lv.76 ~ Lv.91", "Lv.70 ~ Lv.85", "Lv.65 ~ Lv.79", "Lv.59 ~ Lv.73"]) {
    assert.ok(block.includes(lv), lv);
  }
  assert.ok(block.includes("최적 Lv.90") && block.includes("최적 Lv.66"));
  assert.equal(count(block, 'class="gv-worth-table"'), 1);
  assert.equal(count(block, "v-total"), 5);
  assert.ok(count(block, "v-mid") >= 8 && count(block, "v-high") >= 8 && count(block, "v-low") >= 8);
  assert.equal(count(block, 'class="gv-thresh-table"'), 1);
  assert.equal(count(block, 'class="highlight"'), 1, "5 이상 row highlighted");
  assert.ok(block.includes("5 이상 <small>(최적)</small>"));
  assert.ok(block.includes("1,828") && block.includes("110") && block.includes("338"));
  assert.ok(block.includes("12월 18일 게임 코드 기준"));
  assert.ok(block.includes('href="#guide-rank-candies"'));
  assert.ok(block.includes("관동") && block.includes("성도·호연") && block.includes("신오·우노바·칼로스"));
});

test("every data-guide-pokemon slot resolves to a local sprite sheet icon and the slot renderer supports Korean form keys", () => {
  const infographicHtml = CARDS.map(cardBlock).join("\n");
  const keys = [...infographicHtml.matchAll(/data-guide-pokemon="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(keys.length > 300, "infographic cards use many sprites: " + keys.length);
  for (const key of new Set(keys)) {
    assert.ok(!/^[a-z0-9-]+$/.test(key), "infographic cards should use local sheet keys, not mega slugs: " + key);
    const id = Number(key);
    const resolved = Number.isInteger(id) && key.trim() !== "" ? iconData.forms[String(id)] ?? (id <= 1025 ? id : null) : resolveIcon(key);
    assert.ok(Number.isInteger(resolved) && resolved >= 1 && resolved < 1644, "unresolved sprite key: " + key + " -> " + resolved);
  }
  // 기존 카드의 영문 메가 슬러그가 가리키는 mega-sprites 파일도 실제로 있어야 한다.
  for (const slug of new Set([...index.matchAll(/data-guide-pokemon="([a-z][a-z0-9-]+)"/g)].map((m) => m[1]))) {
    assert.ok(fs.existsSync(path.join(root, "assets/mega-sprites", slug + "-mega.png")), "missing mega sprite: " + slug);
  }
  assert.ok(iconData.named["메가뮤츠 X"] && iconData.named["테오키스 (deoxys-attack)"] && iconData.named["후파 (hoopa-unbound)"]);
  // 가짜 DOM으로 guide-board.js의 슬롯 렌더링 경로 확인: 숫자·한국어 이름·영문 메가 슬러그
  const calls = [];
  function makeSlot(value) {
    return {
      dataset: {guidePokemon: value}, child: null, classes: new Set(),
      replaceChildren(node) { this.child = node; }, append(node) { this.child = node; },
      classList: {add(n) { this._s.add(n); }, remove(n) { this._s.delete(n); }},
    };
  }
  const slots = [makeSlot("483"), makeSlot("메가뮤츠 X"), makeSlot("venusaur")].map((s) => { s.classList._s = s.classes; return s; });
  const filtersWrap = {hidden: true};
  const board = {
    querySelector(sel) {
      if (sel === ".gb-filters") return filtersWrap;
      return null;
    },
    querySelectorAll(sel) {
      if (sel === "[data-guide-pokemon]") return slots;
      return [];
    },
    parentElement: {querySelector: () => null},
  };
  class FakeImage { constructor(w, h) { this.width = w; this.height = h; } addEventListener() {} remove() {} }
  const context = vm.createContext({
    document: {querySelector: (s) => (s === "[data-guide-board]" ? board : null), createElement: () => ({}), title: "t", body: {append() {}}},
    window: {addEventListener() {}},
    location: {hash: "", origin: "https://lppresident.github.io", pathname: "/pokecatch-extension/"},
    Image: FakeImage,
    pokemonIcons: {icon: (v) => { calls.push(v); return v === 483 || v === "메가뮤츠 X" ? {kind: "pokemon-icon", key: v} : null; }},
    console, setTimeout, clearTimeout,
  });
  vm.runInContext(boardJs, context);
  assert.deepEqual(calls, [483, "메가뮤츠 X", "venusaur"]);
  assert.equal(slots[0].child.kind, "pokemon-icon");
  assert.equal(slots[0].classes.has("has-icon"), true);
  assert.equal(slots[1].child.key, "메가뮤츠 X");
  assert.equal(slots[2].child instanceof FakeImage, true);
  assert.equal(slots[2].child.src, "assets/mega-sprites/venusaur-mega.png");
  assert.ok(boardCss.includes(".gv-zone-grid") && boardCss.includes(".gv-tier--s") && boardCss.includes(".gv-rank-track"));
  assert.ok(boardCss.includes(".gv-worth-table td.v-mid") && boardCss.includes(".gv-teamcard .gv-team-row"));
  assert.equal(JSON.parse(fs.readFileSync(path.join(root, "downloads/extension-version.json"), "utf8")).version, "0.5.34");
});
