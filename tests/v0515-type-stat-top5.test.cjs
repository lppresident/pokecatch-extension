const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const {createDocument} = require("./helpers/mini-dom.cjs");
const root = path.join(__dirname, "..");
const {loadSiteIndexHtml} = require("./helpers/guide-board-content.cjs");
const index = loadSiteIndexHtml(); // index.html + content/guide-board.json 카드를 브라우저처럼 렌더한 HTML
const scriptSrc = fs.readFileSync(path.join(root, "type-stat-top5.js"), "utf8");
const cssSrc = fs.readFileSync(path.join(root, "type-stat-top5.css"), "utf8");
const data = JSON.parse(fs.readFileSync(path.join(root, "type-stat-top5-data.json"), "utf8"));

// v0.5.16: 두 번째 18타입 랭킹 카드 #guide-type-stat-top5 — "18타입 종합 스텟 TOP 5 (화력+내구 가중치)".
// 전체 = HP + max(공, 특공) + 방×0.5 + 특방×0.5 / 물리 = HP + 공 + … / 특수 = HP + 특공 + … (스피드 ×0).
// 공포록 ON = 각 개체의 공/특공 중 높은 쪽 ×1.2, 낮은 쪽 ×0.8 (같으면 1.0 유지).
// 432카드(18타입 × 3 × 2 × 2 × 2)는 type-stat-top5-data.json + type-stat-top5.js 동적 렌더링.

const TYPE_ORDER = ["normal", "fire", "water", "electric", "grass", "ice", "fighting", "poison", "ground",
  "flying", "psychic", "bug", "rock", "ghost", "dragon", "dark", "steel", "fairy"];
const CATS = ["all", "phys", "spec"];
const MEGAS = ["inc", "exc"];
const LEGENDS = ["inc", "exc"];
const PROKS = ["off", "on"];
const K = (t, cat, mega, legend, prok) => [t, cat, mega, legend, prok].join("|");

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
const stat = cardBlock(index, "guide-type-stat-top5");

// 테스트용 독립 공식 구현 (brief: 전체=HP+max(공,특공)+방×0.5+특방×0.5)
// v0.5.16 공포록 ON: 높은 쪽 ×1.2(올림) · 낮은 쪽 ×0.8(버림), 공＝특공 동률이면 보는 뷰의 스탯을 올림
//   (전체·물리 뷰 = 공격↑, 특수 뷰 = 특공↑) — 예: 97 → 117 / 77
const r1 = (x) => Math.round(x * 10) / 10;
const up = (n) => Math.ceil(n * 12 / 10), down = (n) => Math.floor(n * 8 / 10);
function expectedScore(stats, cat, prok) {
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
const rowsOf = (t, cat = "all", mega = "inc", legend = "inc", prok = "off") => data.cards[K(t, cat, mega, legend, prok)].rows;
const pct = (id) => data.pokemon[String(id)];
const topLabel = (t, cat, mega, legend, prok) => rowsOf(t, cat, mega, legend, prok)[0];

test("새 카드가 #guide-update-notes 바로 뒤·#guide-type-top5 바로 위에 있고 뼈대와 4세트 토글·칩·검색을 갖춘다", () => {
  const updateAt = index.indexOf('id="guide-update-notes"');
  const statAt = index.indexOf('id="guide-type-stat-top5"');
  const top5At = index.indexOf('id="guide-type-top5"');
  const formsAt = index.indexOf('id="guide-battle-tower-forms"');
  assert.ok(updateAt > 0 && updateAt < statAt && statAt < top5At && top5At < formsAt, "stat-top5 must sit between update-notes and type-top5");
  // update-notes 접이식이 닫힌 뒤 곧바로 새 카드가 온다
  const before = index.slice(updateAt, statAt);
  assert.ok(before.lastIndexOf("</details>") > before.lastIndexOf('<details class="gb-post"'));
  // 기존 #guide-type-top5 카드(216장)는 그대로 남아 있다
  const top5 = cardBlock(index, "guide-type-top5");
  assert.equal((top5.match(/<article class="t5-card"/g) || []).length, 216);

  assert.ok(stat.startsWith('<details class="gb-post ts-post" id="guide-type-stat-top5" data-guide-category="ranking">'));
  assert.ok(stat.includes('<span class="gb-post-meta"><span>랭킹</span><time datetime="2026-12-31">12/31</time></span>'));
  assert.ok(stat.includes("<strong>18타입 종합 스텟 TOP 5</strong>"));
  assert.ok(stat.includes('<span class="gb-sub">실게임 v0.6.40 기준 (v0.6.401 동일) · 18타입 × 5위 · 화력+내구 가중치 · 공포록 ON/OFF</span>'));
  assert.ok(stat.includes('<span class="gb-impact">v0.6.40</span>'));
  assert.ok(stat.includes("https://pokecatch-online.app/bundle/app.89f6c77a6f.js"));
  assert.ok(stat.includes("https://pokecatch-online.app/bundle/app.95b6422fe0.js") && stat.includes("facbf5cb7b"));
  assert.ok(stat.includes("변경 0건") && stat.includes("순위·점수는 v0.6.40과 같습니다"));
  assert.ok(stat.includes("4e68b45bee") && stat.includes("2026년 12월 31일 확인"));
  assert.ok(stat.includes("<code>type-stat-top5-data.json</code>") && stat.includes("<code>scripts/audit_type_stat_top5_v06354.js</code>"));
  assert.ok(index.includes('type-stat-top5.css?v=2026.12.30') && index.includes('type-stat-top5.js?v=2026.12.30'));
  // 카드 본문은 뼈대만 두고 그리드는 비어 있다(동적 렌더링)
  assert.ok(stat.includes('<div class="ts-grid" data-ts-grid></div>'));
  assert.ok(!stat.includes("<article class=\"ts-card\""));
  assert.ok(stat.includes("<noscript>"));

  // 1줄: 전체 | 물리 (공격) | 특수 (특공)
  assert.ok(stat.includes('role="group" aria-label="공격 능력치 선택"'));
  assert.ok(stat.includes('data-ts-cat-filter="all" aria-pressed="true">전체</button>'));
  assert.ok(stat.includes('data-ts-cat-filter="phys" aria-pressed="false">물리 (공격)</button>'));
  assert.ok(stat.includes('data-ts-cat-filter="spec" aria-pressed="false">특수 (특공)</button>'));
  // 2줄: 메가 포함 | 메가 제외
  assert.ok(stat.includes('data-ts-mega-filter="include" aria-pressed="true">메가 포함</button>'));
  assert.ok(stat.includes('data-ts-mega-filter="exclude" aria-pressed="false" title="메가진화 48 + 원시 가이오가·원시 그란돈 = 50종 제외">메가 제외</button>'));
  // 3줄: 전설 포함 | 전설 제외
  assert.ok(stat.includes('data-ts-legend-filter="include" aria-pressed="true">전설 포함</button>'));
  assert.ok(stat.includes('data-ts-legend-filter="exclude" aria-pressed="false" title="전설 51 + 환상 44 = 95개체 제외">전설 제외</button>'));
  // 4줄: 공포록 OFF | 공포록 ON
  assert.ok(stat.includes('role="group" aria-label="공포록 보정 OFF/ON"'));
  assert.ok(stat.includes('data-ts-prok-filter="off" aria-pressed="true" title="종족값 그대로">공포록 OFF</button>'));
  assert.ok(stat.includes('data-ts-prok-filter="on" aria-pressed="false" title="공/특공 중 높은 쪽 ×1.2 · 낮은 쪽 ×0.8">공포록 ON</button>'));
  // 타입 칩 18개 + 전체, 검색창, 상태 문구
  const chips = [...stat.matchAll(/data-ts-type-filter="([a-z]+)"/g)].map((m) => m[1]);
  assert.equal(chips.length, 19);
  assert.deepEqual(chips, ["all", ...TYPE_ORDER]);
  assert.ok(stat.includes('placeholder="포켓몬 이름 검색 (예: 리자몽, 게을킹)"'));
  assert.ok(stat.includes('data-ts-status>18개 타입 · 전체 · 144마리 표시 중</p>'));
  assert.ok(stat.includes('data-ts-empty hidden>검색 결과가 없어요'));
  // 본문 설명·계산식: 공식·공포록·메가 50종·전설+환상 95개체·후보 풀·동점
  assert.ok(stat.includes("<strong>공포록 OFF / ON</strong>"));
  assert.ok(stat.includes("공격·특수공격 중 높은 쪽 ×1.2(올림), 낮은 쪽 ×0.8(버림)"));
  assert.ok(stat.includes("보고 있는 뷰의 스탯을 올립니다"));
  assert.ok(!stat.includes("1.0을 유지") && !stat.includes("1.0 그대로"), "동률 1.0 유지 문구는 v0.5.17에서 없어졌다");
  assert.ok(stat.includes("mega</code> 플래그가 붙은 <strong>50종</strong>"));
  assert.ok(stat.includes("legendary || mythical</code>이 참인 <strong>95개체</strong>(전설 51 + 환상 44)"));
  assert.ok(stat.includes("<strong>진화 전 개체·폼·메가를 모두 포함</strong>"));
  assert.ok(stat.includes("럭키(노말 특수 3위 등)"));
  assert.ok(stat.includes("<strong>동점</strong>"));
});

test("데이터 JSON: 432카드(18타입×3×2×2×2)·메타 수치·후보 풀·정렬/순위/동점 구조", () => {
  assert.equal(data.meta.gameVersion, "v0.6.40");
  assert.equal(data.meta.build, "4e68b45bee");
  assert.equal(data.meta.bundle, "app.89f6c77a6f.js");
  assert.equal(data.meta.dexCount, 910);
  assert.equal(data.meta.megaCount, 50);
  assert.equal(data.meta.legendaryCount, 51);
  assert.equal(data.meta.mythicalCount, 44);
  assert.equal(data.meta.legendaryOrMythicalCount, 95);
  assert.equal(data.meta.legendaryPlusMythicalOverlap, 0);
  assert.equal(data.meta.cardCount, 432);
  assert.deepEqual(data.typeOrder, TYPE_ORDER);
  assert.deepEqual(data.meta.typePool, {normal: 119, fire: 67, water: 132, electric: 55, grass: 103, ice: 41, fighting: 53,
    poison: 63, ground: 69, flying: 122, psychic: 118, bug: 98, rock: 59, ghost: 49, dragon: 51, dark: 52, steel: 54, fairy: 53});

  const keys = [];
  for (const t of TYPE_ORDER) for (const cat of CATS) for (const mega of MEGAS) for (const legend of LEGENDS) for (const prok of PROKS) keys.push(K(t, cat, mega, legend, prok));
  assert.equal(keys.length, 432);
  assert.deepEqual(Object.keys(data.cards).sort(), keys.sort());
  for (const key of keys) {
    const card = data.cards[key];
    const [t, cat, mega, legend] = key.split("|");
    // 후보 수는 필터 전(메가·전설 포함) 타입 풀과 같거나 작다
    assert.ok(card.count > 0 && card.count <= data.meta.typePool[t], key + " count");
    if (mega === "inc" && legend === "inc") assert.equal(card.count, data.meta.typePool[t], key + " unfiltered pool");
    assert.equal(card.rows.length, Math.min(8, card.count), key + " rows length");
    let prev = Infinity;
    for (let i = 0; i < card.rows.length; i++) {
      const [id, rank, score, tie] = card.rows[i];
      assert.ok(data.pokemon[String(id)], "pokemon missing: " + id);
      assert.ok(pct(id).t.includes(t), `${id} is not ${t} type (${key})`);
      assert.equal(rank, i + 1, key + " rank");
      assert.ok(score <= prev, key + " must be sorted desc");
      prev = score;
      // 점수는 소수 1자리
      assert.equal(Math.round(score * 10) / 10, score, key + " one decimal");
    }
    // 동점 배지: 같은 점수인 행만 tie=1
    for (let i = 0; i < card.rows.length; i++) {
      const same = card.rows.filter((r) => r[2] === card.rows[i][2]).length > 1;
      assert.equal(Boolean(card.rows[i][3]), same, `${key} tie flag row ${i + 1}`);
    }
  }
  assert.ok(Object.keys(data.pokemon).length > 300);
});

test("공식 검증: 전체/물리/특수 × 공포록 OFF/ON 점수가 HP+공/특공+방×0.5+특방×0.5 와 일치한다", () => {
  // 알려진 종족값으로 손계산 값
  assert.deepEqual(pct(242).s, [255, 10, 10, 75, 135, 55]); // 해피너스
  assert.deepEqual(pct(289).s, [150, 100, 100, 60, 65, 60]); // 게을킹 (v0.6.40: 공 100 · 특공 60 · 스피드 60)
  assert.deepEqual(pct(73821).s, [100, 150, 90, 180, 160, 90]); // 원시 가이오가
  assert.deepEqual(pct(71301).s, [95, 155, 109, 70, 130, 81]); // 메가 갸라도스
  assert.deepEqual(pct(49306).s, [120, 120, 120, 120, 120, 120]); // 아르세우스 (격투)

  assert.equal(expectedScore(pct(242).s, "all", "off"), 402.5);
  assert.equal(expectedScore(pct(242).s, "all", "on"), 417.5);   // 특공 90, 공 8
  assert.equal(expectedScore(pct(289).s, "all", "off"), 332.5);
  assert.equal(expectedScore(pct(289).s, "all", "on"), 352.5);   // 공 120, 특공 48
  assert.equal(expectedScore(pct(73821).s, "phys", "off"), 375.0);
  assert.equal(expectedScore(pct(73821).s, "phys", "on"), 345.0); // 공격 150→120 (특수형이라 -20%)
  assert.equal(expectedScore(pct(73821).s, "spec", "on"), 441.0); // 특공 180→216
  assert.equal(expectedScore(pct(71301).s, "phys", "on"), 400.5); // 공 155→186, 특공 70→56
  // 아르세우스 (격투) 120/120 동률 → 전체·물리 뷰는 공격↑ 144·특공↓ 96, 특수 뷰는 특공↑ 144·공격↓ 96 → 모두 384.0
  assert.equal(expectedScore(pct(49306).s, "all", "on"), 384.0);
  assert.equal(expectedScore(pct(49306).s, "phys", "on"), 384.0);
  assert.equal(expectedScore(pct(49306).s, "spec", "on"), 384.0);
  // 기라티나 100/100 동률 → 공 120↑·특공 80↓, 150 + 120 + 60 + 60 = 390.0 (전체·물리·특수 뷰 모두)
  assert.deepEqual(pct(487).s, [150, 100, 120, 100, 120, 90]); // 기라티나
  assert.equal(expectedScore(pct(487).s, "all", "on"), 390.0);
  assert.equal(expectedScore(pct(487).s, "phys", "on"), 390.0);
  assert.equal(expectedScore(pct(487).s, "spec", "on"), 390.0);
  // 올림/버림 (97 → 117 / 77): 고고트 [123,100,62,97,81,68] → 공 100→120, 특공 97→77
  assert.equal(expectedScore([123, 100, 62, 97, 81, 68], "all", "on"), 314.5);
  assert.equal(expectedScore([123, 50, 62, 97, 81, 68], "spec", "on"), 123 + 117 + 31 + 40.5); // 97×1.2=116.4 → 117
  assert.equal(expectedScore([123, 97, 62, 50, 81, 68], "phys", "on"), 123 + 117 + 31 + 40.5);
  assert.equal(expectedScore([123, 97, 62, 50, 81, 68], "all", "on") - 0, 123 + 117 + 31 + 40.5); // 97×1.2=116.4→117, 50×0.8=40
  assert.equal(expectedScore([123, 100, 62, 97, 81, 68], "all", "on") - 0, 314.5); // 특공 97×0.8=77.6 → 77 (버림, 반올림 78 아님)

  // 타입별 1위 값이 손계산·공식과 같다
  assert.deepEqual(topLabel("normal", "all", "inc", "inc", "off").slice(0, 3), [242, 1, 402.5]);
  assert.deepEqual(topLabel("normal", "all", "inc", "inc", "on").slice(0, 3), [242, 1, 417.5]);
  assert.deepEqual(topLabel("water", "phys", "inc", "inc", "off").slice(0, 3), [73821, 1, 375.0]);
  assert.deepEqual(topLabel("water", "phys", "inc", "inc", "on").slice(0, 3), [71301, 1, 400.5]);
  assert.equal(pct(topLabel("fire", "spec", "inc", "inc", "off")[0]).n, "원시 그란돈");
  assert.equal(topLabel("fire", "spec", "inc", "inc", "off")[2], 375.0);
  assert.equal(pct(topLabel("fire", "spec", "inc", "inc", "on")[0]).n, "레시라무");
  assert.equal(topLabel("fire", "spec", "inc", "inc", "on")[2], 390.0);
  // 페어리 전체: OFF 아르세우스 (페어리) 360.0 → ON 아르세우스 (페어리) 384.0 (1위 유지, 메가 가디안 366.0은 3위)
  assert.equal(pct(topLabel("fairy", "all", "inc", "inc", "on")[0]).n, "아르세우스 (페어리)");
  assert.equal(topLabel("fairy", "all", "inc", "inc", "on")[2], 384.0);
  // 격투 특수: OFF는 메가 뮤츠 X·아르세우스 (격투) 공동 1위 360.0 → ON은 아르세우스 (격투) 단독 1위 384.0 (동률 → 특공↑ 144)
  const fightSpecOff = rowsOf("fighting", "spec", "inc", "inc", "off").slice(0, 2);
  assert.deepEqual(fightSpecOff.map((r) => [pct(r[0]).n, r[2], r[3]]), [["메가 뮤츠 X", 360.0, 1], ["아르세우스 (격투)", 360.0, 1]]);
  const fightSpecOn = rowsOf("fighting", "spec", "inc", "inc", "on").slice(0, 3);
  assert.deepEqual(fightSpecOn[0].slice(0, 4), [49306, 1, 384.0, 0]);
  assert.equal(pct(fightSpecOn[2][0]).n, "메가 뮤츠 X");
  assert.equal(fightSpecOn[2][2], 329.0); // 특공 154×0.8=123.2 → 버림 123 → 106+123+50+50
  // 고스트 1위: OFF 기라티나·기라티나 (오리진폼) 공동 370.0 → ON 기라티나 (오리진폼) 394.0·기라티나 390.0
  const ghostOff = rowsOf("ghost", "all", "inc", "inc", "off").slice(0, 2);
  assert.deepEqual(ghostOff.map((r) => [pct(r[0]).n, r[2], r[3]]), [["기라티나", 370.0, 1], ["기라티나 (오리진폼)", 370.0, 1]]);
  const ghostOn = rowsOf("ghost", "all", "inc", "inc", "on").slice(0, 2);
  assert.deepEqual(ghostOn.map((r) => [pct(r[0]).n, r[2], r[3]]), [["기라티나 (오리진폼)", 394.0, 0], ["기라티나", 390.0, 0]]);
  // 기라티나는 물리·특수 두 필터 모두에서 120↑으로 반영된다(동률이면 보는 뷰의 스탯을 올림)
  for (const cat of ["all", "phys", "spec"]) {
    assert.ok(rowsOf("ghost", cat, "inc", "inc", "on").some((r) => r[0] === 487), "기라티나 in " + cat);
    assert.equal(expectedScore(pct(487).s, cat, "on"), 390.0);
    assert.ok(rowsOf("ghost", cat, "inc", "inc", "on").some((r) => r[0] === 48701), "기라티나 (오리진폼) in " + cat);
  }

  // 여러 카드의 모든 행을 JSON의 종족값에서 독립 재계산해 일치 확인
  for (const [t, cat, mega, legend, prok] of [
    ["normal", "all", "inc", "inc", "off"], ["normal", "all", "inc", "inc", "on"],
    ["water", "phys", "inc", "inc", "on"], ["fire", "spec", "inc", "inc", "on"],
    ["fairy", "all", "inc", "inc", "on"], ["flying", "all", "exc", "exc", "off"],
    ["flying", "all", "exc", "exc", "on"], ["fighting", "spec", "inc", "inc", "on"],
    ["ground", "spec", "inc", "inc", "on"], ["dark", "spec", "inc", "inc", "on"],
    ["ice", "all", "inc", "inc", "off"], ["dragon", "all", "inc", "inc", "on"],
  ]) {
    for (const [id, , score] of rowsOf(t, cat, mega, legend, prok)) {
      assert.equal(score, expectedScore(pct(id).s, cat, prok), `${t}/${cat}/${mega}/${legend}/${prok} id ${id}`);
    }
  }

  // 공포록 ON으로 1위가 바뀌는 타입 목록 (메가·전설 포함 / 메가·전설 제외)
  const changed = (cat, mega, legend) => TYPE_ORDER.filter((t) => rowsOf(t, cat, mega, legend, "off")[0][0] !== rowsOf(t, cat, mega, legend, "on")[0][0]);
  assert.deepEqual(changed("all", "inc", "inc"), ["ghost"]);
  assert.deepEqual(changed("phys", "inc", "inc"), ["water", "electric", "ghost"]);
  assert.deepEqual(changed("spec", "inc", "inc"), ["fire", "fighting", "ground", "ghost"]);
  assert.deepEqual(changed("all", "exc", "exc"), []);
  assert.deepEqual(changed("phys", "exc", "exc"), ["electric"]);
  assert.deepEqual(changed("spec", "exc", "exc"), ["fighting", "poison"]);
  // 메가·전설 제외 기준 일반 1위 예시
  assert.equal(pct(topLabel("electric", "phys", "exc", "exc", "off")[0]).n, "저리더프");
  assert.equal(rowsOf("electric", "phys", "exc", "exc", "off")[0][2], 280.0);
  assert.deepEqual(rowsOf("electric", "phys", "exc", "exc", "on").slice(0, 2).map((r) => pct(r[0]).n).sort(), ["렌트라", "저리더프"]);
  assert.equal(rowsOf("electric", "phys", "exc", "exc", "on")[0][2], 303.0);
});

test("메가·전설 제외: 제외 카드에 mega/legendary/mythical 개체가 한 마리도 없다", () => {
  // 데이터의 메가·전설·환상 플래그
  const mons = Object.values(data.pokemon);
  assert.ok(mons.some((p) => p.m === 1) && mons.some((p) => p.l === 1) && mons.some((p) => p.y === 1));
  // 메가·전설인 8개체(메가 뮤츠 X·Y, 메가 라티아스·라티오스, 원시 가이오가·원시 그란돈, 메가 레쿠쟈, 메가 디안시)
  const MEGA_AND_LEGEND = [71501, 71502, 73801, 73811, 73821, 73831, 73841, 77191];
  let checkedMega = 0, checkedLegend = 0;
  for (const t of TYPE_ORDER) for (const cat of CATS) for (const prok of PROKS) {
    for (const mega of ["inc", "exc"]) for (const legend of ["inc", "exc"]) {
      const rows = rowsOf(t, cat, mega, legend, prok);
      if (mega === "exc") {
        checkedMega++;
        for (const [id] of rows) assert.equal(pct(id).m, 0, `mega leaked: ${id} in ${K(t, cat, mega, legend, prok)}`);
      }
      if (legend === "exc") {
        checkedLegend++;
        for (const [id] of rows) assert.ok(pct(id).l === 0 && pct(id).y === 0, `legend/myth leaked: ${id} in ${K(t, cat, mega, legend, prok)}`);
      }
    }
  }
  assert.equal(checkedMega, 18 * 3 * 2 * 2);
  assert.equal(checkedLegend, 18 * 3 * 2 * 2);
  // 메가 포함 + 전설 제외에서도 메가이자 전설인 8개체는 빠진다
  for (const t of TYPE_ORDER) for (const cat of CATS) for (const prok of PROKS) {
    const ids = rowsOf(t, cat, "inc", "exc", prok).map((r) => r[0]);
    for (const id of MEGA_AND_LEGEND) assert.ok(!ids.includes(id), `${id} must not appear in ${K(t, cat, "inc", "exc", prok)}`);
  }
  // 메가·전설 포함 기준 비행 1위는 메가 레쿠쟈 385.0 (공포록 OFF), 제외하면 빠진다
  assert.equal(topLabel("flying", "all", "inc", "inc", "off")[0], 73841);
  assert.equal(topLabel("flying", "all", "inc", "inc", "off")[2], 385.0);
  assert.equal(rowsOf("flying", "all", "inc", "inc", "off").filter((r) => r[0] === 73841).length, 1);
  for (const prok of PROKS) {
    assert.ok(rowsOf("flying", "all", "inc", "inc", prok).some((r) => r[0] === 73841), "메가 레쿠쟈 appears when mega+legend included");
    assert.ok(!rowsOf("flying", "all", "inc", "exc", prok).some((r) => r[0] === 73841), "메가 레쿠쟈 is legendary → excluded when legend=exc");
    assert.ok(!rowsOf("flying", "all", "exc", "inc", prok).some((r) => r[0] === 73841), "메가 레쿠쟈 is mega → excluded when mega=exc");
    assert.ok(!rowsOf("flying", "all", "exc", "exc", prok).some((r) => r[0] === 73841), "메가 레쿠쟈 excluded when both excluded");
  }
  // 메가·전설 모두 제외한 비행 전체 1위(공포록 OFF)는 망나뇽 322.5
  assert.equal(pct(topLabel("flying", "all", "exc", "exc", "off")[0]).n, "망나뇽");
  assert.equal(topLabel("flying", "all", "exc", "exc", "off")[2], 322.5);
  assert.equal(topLabel("flying", "all", "exc", "exc", "on")[2], 349.5); // 망나뇽 공 134×1.2=160.8→161, 특공 100×0.8=80
});

test("type-stat-top5.css: 4세트 토글·공포록 강조·모바일 390px 세로 배치", () => {
  assert.ok(cssSrc.includes(".ts-toggles { display: flex;"));
  assert.ok(cssSrc.includes(".ts-cats.ts-megas button[aria-pressed=\"true\"]"));
  assert.ok(cssSrc.includes(".ts-cats.ts-legends button[aria-pressed=\"true\"]"));
  assert.ok(cssSrc.includes(".ts-cats.ts-proks button[aria-pressed=\"true\"]"));
  assert.ok(cssSrc.includes("var(--rose, #ffa3b5)"));
  assert.ok(cssSrc.includes(".ts-stats {"));
  assert.ok(cssSrc.includes(".ts-stat.ts-up"));
  assert.ok(cssSrc.includes(".ts-stat.ts-down"));
  assert.ok(cssSrc.includes("@media (max-width: 560px)"));
  assert.ok(cssSrc.includes(".ts-toggles { flex: 1 1 100%; gap: 6px; }"));
  assert.ok(cssSrc.includes(".ts-cats { flex: 1 1 100%; display: flex; }"));
  assert.ok(cssSrc.includes(".ts-grid { grid-template-columns: 1fr; }"));
});

test("type-stat-top5.js: 동적 렌더링·4세트 토글 조합·검색·6~8위 자동 펼침 (mini-DOM)", async () => {
  const doc = createDocument(stat);
  let fetchedUrl = null;
  const context = vm.createContext({
    document: doc,
    fetch: (url) => { fetchedUrl = url; return Promise.resolve({ok: true, json: () => Promise.resolve(data)}); },
  });
  vm.runInContext(scriptSrc, context);
  await new Promise((resolve) => setTimeout(resolve, 0));

  assert.equal(fetchedUrl, "type-stat-top5-data.json");
  assert.equal(doc.querySelector("#guide-type-stat-top5").getAttribute("data-ts-ready"), "true");
  const status = () => doc.querySelector("#guide-type-stat-top5 [data-ts-status]").textContent.trim();
  const empty = () => doc.querySelector("#guide-type-stat-top5 [data-ts-empty]");
  const cards = () => doc.querySelectorAll("#guide-type-stat-top5 .ts-card");
  const visibleCards = () => cards().filter((c) => !c.hidden);
  const cat = (v) => doc.querySelector(`#guide-type-stat-top5 [data-ts-cat-filter="${v}"]`);
  const mega = (v) => doc.querySelector(`#guide-type-stat-top5 [data-ts-mega-filter="${v}"]`);
  const legend = (v) => doc.querySelector(`#guide-type-stat-top5 [data-ts-legend-filter="${v}"]`);
  const prok = (v) => doc.querySelector(`#guide-type-stat-top5 [data-ts-prok-filter="${v}"]`);
  const chip = (type) => doc.querySelector(`#guide-type-stat-top5 [data-ts-type-filter="${type}"]`);
  const search = doc.querySelector("#guide-type-stat-top5 [data-ts-search]");
  const setQuery = (value) => {
    search.value = value;
    search.dispatchEvent({type: "input", target: search});
  };
  const firstRow = (card) => card.querySelector(".ts-row");
  const rowNames = (card, extra = false) => card.querySelectorAll(".ts-row")
    .filter((r) => r.classList.contains("ts-row-extra") === extra)
    .map((r) => r.querySelector(".ts-name").textContent.trim());

  // 초기: 18타입 · 전체 · 메가 포함 · 전설 포함 · 공포록 OFF — 18장 · 144마리
  assert.equal(visibleCards().length, 18);
  assert.equal(cards().reduce((n, c) => n + c.querySelectorAll(".ts-row").length, 0), 144);
  assert.equal(status(), "18개 타입 · 전체 · 144마리 표시 중");
  assert.equal(prok("off").getAttribute("aria-pressed"), "true");
  const normalOff = visibleCards()[0];
  assert.equal(normalOff.getAttribute("data-ts-type"), "normal");
  assert.equal(normalOff.getAttribute("data-ts-prok"), "off");
  assert.ok(firstRow(normalOff).textContent.includes("해피너스"));
  assert.ok(firstRow(normalOff).textContent.includes("402.5"));
  assert.ok(firstRow(normalOff).textContent.includes("HP 255"));
  assert.ok(firstRow(normalOff).textContent.includes("특공 75"));
  assert.ok(firstRow(normalOff).textContent.includes("방 10"));
  assert.ok(firstRow(normalOff).textContent.includes("특방 135"));
  assert.ok(normalOff.textContent.includes("6~8위"));
  // v0.5.16: 행 안에 자속 상위 기술(센 기술) 2개 — 해피너스 「에코보이스 40 특 · 비장의무기 140 물」
  const normalMoves = firstRow(normalOff).querySelector(".ts-moves");
  assert.ok(normalMoves, "move chips missing");
  assert.equal(normalMoves.querySelectorAll(".ts-mv").length, 2);
  assert.ok(normalMoves.textContent.includes("에코보이스") && normalMoves.textContent.includes("40"));
  assert.ok(normalMoves.textContent.includes("비장의무기") && normalMoves.textContent.includes("140"));
  assert.equal(cards().reduce((n, c) => n + c.querySelectorAll(".ts-moves").length, 0), 144);

  // 공포록 ON: 게을킹 하락으로 노말 1위는 해피너스 417.5 유지(특공 75→90↑), 보정 수치가 ↑/↓로 보인다
  prok("on").click();
  assert.equal(prok("on").getAttribute("aria-pressed"), "true");
  assert.equal(prok("off").getAttribute("aria-pressed"), "false");
  assert.equal(status(), "18개 타입 · 전체 · 공포록 ON · 144마리 표시 중");
  const normalOn = visibleCards()[0];
  assert.equal(normalOn.getAttribute("data-ts-prok"), "on");
  assert.ok(firstRow(normalOn).textContent.includes("해피너스"));
  assert.ok(firstRow(normalOn).textContent.includes("417.5"));
  assert.ok(firstRow(normalOn).textContent.includes("특공 90↑"));
  assert.ok(firstRow(normalOn).textContent.includes("공 8↓"));
  assert.ok(firstRow(normalOn).textContent.includes("HP 255"));
  assert.ok(normalOn.textContent.includes("공포록 ON"));

  // 메가 제외 + 전설 제외까지 켜면 '일반만' 조합
  mega("exclude").click();
  legend("exclude").click();
  assert.equal(status(), "18개 타입 · 전체 · 메가 제외 · 전설 제외 · 공포록 ON · 144마리 표시 중");
  assert.ok(visibleCards().every((c) => c.getAttribute("data-ts-mega") === "exclude" && c.getAttribute("data-ts-legend") === "exclude"));

  // 비행 칩: 전설·메가·이벨타르 등이 빠지고 망나뇽 1위 349.5 (공 134×1.2=160.8→161, 특공 100×0.8=80)
  chip("flying").click();
  assert.equal(visibleCards().length, 1);
  const fly = visibleCards()[0];
  assert.equal(fly.getAttribute("data-ts-type"), "flying");
  assert.equal(status(), "비행 · 전체 · 메가 제외 · 전설 제외 · 공포록 ON · 8마리 표시 중");
  assert.ok(firstRow(fly).textContent.includes("망나뇽"));
  assert.ok(firstRow(fly).textContent.includes("349.5"));
  assert.ok(firstRow(fly).textContent.includes("공 161↑") && firstRow(fly).textContent.includes("특공 80↓"));
  assert.ok(fly.textContent.includes("후보 101마리") && fly.textContent.includes("최고 349.5"));
  assert.ok(!fly.textContent.includes("메가 레쿠쟈") && !fly.textContent.includes("이벨타르") && !fly.textContent.includes("메가 쁘사이저"));
  assert.deepEqual(rowNames(fly).slice(0, 5), ["망나뇽", "보만다", "갸라도스", "토게키스", "워글"]);
  assert.deepEqual(rowNames(fly, true), ["아케오스", "둥실라이드", "돈크로우"]);

  // 분류 물리까지 조합: 비행 · 물리 · 메가 제외 · 전설 제외 · 공포록 ON
  cat("phys").click();
  assert.equal(visibleCards().length, 1);
  assert.equal(visibleCards()[0].getAttribute("data-ts-cat"), "phys");
  assert.equal(status(), "비행 · 물리 · 메가 제외 · 전설 제외 · 공포록 ON · 8마리 표시 중");
  assert.deepEqual(rowNames(visibleCards()[0], true), ["돈크로우", "찌르호크", "글라이온"]);
  assert.ok(firstRow(visibleCards()[0]).textContent.includes("망나뇽"));

  // 일반만 상태에서 전설 검색은 0마리 + 두 토글 안내
  setQuery("이벨타르");
  assert.equal(visibleCards().length, 0);
  assert.equal(empty().hidden, false);
  assert.equal(status(), '비행 · 물리 · 메가 제외 · 전설 제외 · 공포록 ON · "이벨타르" 검색 결과 0마리');
  assert.ok(empty().textContent.includes("'메가 제외'·'전설 제외' 중이라"));
  assert.ok(empty().textContent.includes("'메가 포함'·'전설 포함'으로 바꾸거나"));

  // 메가만 포함으로 바꾸면 전설 제외 단독 안내
  mega("include").click();
  assert.equal(visibleCards().length, 0);
  assert.ok(empty().textContent.includes("'전설 제외' 중이라 전설·환상 포켓몬(95개체)은 빠져 있어요"));
  assert.ok(!empty().textContent.includes("'메가 제외' 중이라"));

  // 전설 포함으로 바꾸면 이벨타르(4위)가 검색돼 1마리 + 접이식 자동 펼침 없음
  legend("include").click();
  assert.equal(visibleCards().length, 1);
  assert.equal(visibleCards()[0].querySelector(".ts-more").open, false);
  assert.equal(empty().hidden, true);
  assert.equal(status(), '비행 · 물리 · 공포록 ON · "이벨타르" 검색 결과 1마리');
  assert.ok(visibleCards()[0].textContent.includes("이벨타르"));
  assert.equal(visibleCards()[0].getAttribute("data-ts-prok"), "on");

  // 공포록 OFF로 돌리고 검색어를 지우면 비행·물리 8마리
  prok("off").click();
  setQuery("");
  assert.equal(status(), "비행 · 물리 · 8마리 표시 중");
  const flyPhysOff = visibleCards()[0];
  assert.deepEqual(rowNames(flyPhysOff).slice(0, 5), ["메가 레쿠쟈", "아르세우스 (비행)", "칠색조", "이벨타르", "메가 보만다"]);
  assert.equal(flyPhysOff.querySelector(".ts-more").open, false);
  // 6~8위에서만 검색되는 루기아(7위) → 접이식 자동 펼침
  setQuery("루기아");
  assert.equal(visibleCards().length, 1);
  assert.equal(visibleCards()[0].querySelector(".ts-more").open, true);
  assert.equal(status(), '비행 · 물리 · "루기아" 검색 결과 1마리');
  setQuery("");

  // 전체·전체·OFF·포함으로 복귀 후 6~8위에서만 검색되는 게을킹(노말 6위) 자동 펼침
  cat("all").click();
  chip("all").click();
  assert.equal(visibleCards().length, 18);
  assert.equal(status(), "18개 타입 · 전체 · 144마리 표시 중");
  const rowsBefore = visibleCards()[0].querySelector(".ts-more").open;
  assert.equal(rowsBefore, false);
  setQuery("게을킹");
  assert.equal(visibleCards().length, 1);
  assert.equal(visibleCards()[0].getAttribute("data-ts-type"), "normal");
  assert.equal(visibleCards()[0].querySelector(".ts-more").open, true);
  assert.equal(status(), '18개 타입 · 전체 · "게을킹" 검색 결과 1마리');
  assert.ok(visibleCards()[0].textContent.includes("332.5"));

  // 검색어 지우면 18장 복귀
  setQuery("");
  assert.equal(visibleCards().length, 18);
  assert.equal(status(), "18개 타입 · 전체 · 144마리 표시 중");
  assert.equal(empty().hidden, true);
});

test("type-stat-top5.js: 내보낸 점수 함수가 JSON 값과 같다", async () => {
  const doc = createDocument(stat);
  const context = vm.createContext({
    document: doc,
    fetch: () => Promise.resolve({ok: true, json: () => Promise.resolve(data)}),
  });
  vm.runInContext(scriptSrc, context);
  await new Promise((resolve) => setTimeout(resolve, 0));
  const api = context.typeStatTop5;
  assert.ok(api && typeof api.scoreOf === "function" && typeof api.adjustStats === "function" && typeof api.signatureFor === "function");
  const stats = {hp: 100, atk: 150, def: 90, spa: 180, spd: 160};
  assert.equal(api.scoreOf(stats, "all", "off"), 405.0);
  assert.equal(api.scoreOf(stats, "phys", "off"), 375.0);
  assert.equal(api.scoreOf(stats, "spec", "off"), 405.0);
  assert.equal(api.scoreOf(stats, "all", "on"), 441.0);
  assert.equal(api.scoreOf(stats, "phys", "on"), 345.0); // 공 150→floor(120)=120, 특공 180→ceil(216)=216
  assert.equal(api.scoreOf(stats, "spec", "on"), 441.0);
  // v0.5.16 동률: 아르세우스 120/120 — 전체·물리 뷰는 공격↑ 144, 특수 뷰는 특공↑ 144 (둘 다 384.0)
  const tie = {hp: 120, atk: 120, def: 120, spa: 120, spd: 120};
  for (const cat of ["all", "phys", "spec"]) assert.equal(api.scoreOf(tie, cat, "on"), 384.0);
  assert.equal(JSON.stringify(api.adjustStats(tie, "all", "on")), JSON.stringify({hp: 120, atk: 144, spa: 96, def: 120, spd: 120}));
  assert.equal(JSON.stringify(api.adjustStats(tie, "phys", "on")), JSON.stringify({hp: 120, atk: 144, spa: 96, def: 120, spd: 120}));
  assert.equal(JSON.stringify(api.adjustStats(tie, "spec", "on")), JSON.stringify({hp: 120, atk: 96, spa: 144, def: 120, spd: 120}));
  // 기라티나 100/100 → 공 120↑·특공 80↓
  assert.equal(JSON.stringify(api.adjustStats({hp: 150, atk: 100, def: 120, spa: 100, spd: 120}, "all", "on")), JSON.stringify({hp: 150, atk: 120, spa: 80, def: 120, spd: 120}));
  assert.equal(api.scoreOf({hp: 150, atk: 100, def: 120, spa: 100, spd: 120}, "all", "on"), 390.0);
  // 올림/버림: 97 → 117 / 77 (부동소수 97×1.2=116.4→117, 97×0.8=77.6→77)
  assert.equal(JSON.stringify(api.adjustStats({hp: 100, atk: 97, def: 50, spa: 50, spd: 50}, "all", "on")), JSON.stringify({hp: 100, atk: 117, spa: 40, def: 50, spd: 50}));
  assert.equal(JSON.stringify(api.adjustStats({hp: 100, atk: 50, def: 50, spa: 97, spd: 50}, "all", "on")), JSON.stringify({hp: 100, atk: 40, spa: 117, def: 50, spd: 50}));
  assert.equal(JSON.stringify(api.adjustStats({hp: 150, atk: 160, def: 100, spa: 95, spd: 65}, "all", "on")), JSON.stringify({hp: 150, atk: 192, spa: 76, def: 100, spd: 65}));
  // 95는 5의 배수라 올림·버림 경계가 정확해야 한다(95×1.2=114, 95×0.8=76)
  assert.equal(JSON.stringify(api.adjustStats({hp: 100, atk: 95, def: 50, spa: 50, spd: 50}, "all", "on")), JSON.stringify({hp: 100, atk: 114, spa: 40, def: 50, spd: 50}));
  // signatureFor: 보는 뷰에 맞춰 최대 2개 (전체=점수순, 물리=물리 기술만, 특수=특수 기술만)
  assert.equal(api.signatureFor(data, 289, "all").map((m) => m.name).join(","), "메가톤킥,탐내다");
  assert.equal(api.signatureFor(data, 289, "spec").length, 0, "게을킹은 특수 자속 기술이 없다");
  assert.equal(api.signatureFor(data, 487, "spec")[0].name, "용성군");
  assert.ok(api.signatureFor(data, 487, "phys").every((m) => m.cat === 0));
  assert.equal(api.signatureFor(data, 999999, "all").length, 0);
});
