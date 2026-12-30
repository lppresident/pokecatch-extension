#!/usr/bin/env node
"use strict";
/*
 * Poke'Catch — 확장 팝업 '타입 랭킹' 탭 데이터 묶음 생성 스크립트 (v0.5.16)
 *
 * 두 랭킹을 한 파일 `extension/type-rankings-data.js`로 묶는다.
 *   - 공격(18개 타입별 최강 딜러 TOP 5) : 공략 카드 #guide-type-top5 정적 카드 216장
 *                                       — 콘텐츠는 content/guide-board.json (cards[id=guide-type-top5].html)에 있다.
 *                                       (18타입 × 전체/물리/특수 × 메가 포함/제외 × 전설 포함/제외, 각 1~8위)
 *                                       — 사이트 생성 스크립트(타입별 최강 딜러 재검증)가 갱신하면 그대로 따라온다.
 *   - 스탯(18타입 종합 스텟 TOP 5)      : type-stat-top5-data.json (432카드 = 18×3×2×2×2, 게임 v0.6.354)
 *                                       — scripts/audit_type_stat_top5_v06354.js 가 만든다.
 *
 * 사용법: node scripts/build_type_rankings_data.js [--check]
 *   출력: extension/type-rankings-data.js → `globalThis.__PKC_TYPE_RANKINGS__ = {...};`
 *   --check: 파일을 쓰지 않고 현재 파일이 최신인지만 확인(다르면 exit 1).
 *
 * 향후 패치 시: ① 공략 게시판의 #guide-type-top5·type-stat-top5-data.json 이 갱신된 뒤
 *              ② 이 스크립트를 다시 실행하고 ③ downloads/pokecatch-guide-extension.zip 과
 *              Safari 유저스크립트(내장 사본)를 재빌드한다. (README '타입 랭킹 데이터 갱신' 참고)
 */
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const CONTENT = path.join(ROOT, "content", "guide-board.json");
const STAT_JSON = path.join(ROOT, "type-stat-top5-data.json");
const OUT = path.join(ROOT, "extension", "type-rankings-data.js");

const TYPES = ["normal", "fire", "water", "electric", "grass", "ice", "fighting", "poison", "ground",
  "flying", "psychic", "bug", "rock", "ghost", "dragon", "dark", "steel", "fairy"];
const CATS = ["all", "phys", "spec"];
const MEGA = ["include", "exclude"];
const LEGEND = ["include", "exclude"];

function build() {
  const board = JSON.parse(fs.readFileSync(CONTENT, "utf8"));
  const card = (board.cards || []).find((entry) => entry.id === "guide-type-top5");
  if (!card) throw new Error("#guide-type-top5 card not found in content/guide-board.json");
  const index = card.html;
  const stat = JSON.parse(fs.readFileSync(STAT_JSON, "utf8"));

  const start = index.indexOf('id="guide-type-top5"');
  if (start < 0) throw new Error("#guide-type-top5 card id not found in content/guide-board.json");
  const gridAt = index.indexOf("data-t5-grid", start);
  if (gridAt < 0) throw new Error("data-t5-grid not found in #guide-type-top5");
  const gridEnd = index.indexOf("data-t5-empty", gridAt);
  const grid = index.slice(gridAt, gridEnd);

  const typeKo = stat.typeKo;
  const typeByKo = Object.fromEntries(Object.entries(typeKo).map(([k, v]) => [v, k]));
  const typeColor = {};
  for (const [k, v] of Object.entries(stat.typeColor)) typeColor[k] = String(v).toUpperCase();

  const articles = [...grid.matchAll(/<article class="t5-card"([^>]*)>([\s\S]*?)<\/article>/g)];
  if (articles.length !== 216) throw new Error(`expected 216 t5 cards, found ${articles.length}`);

  // 공용 기술 이름 표: 공격 카드의 주력 기술 + 스탯 JSON의 자속 상위 기술(moveNames)
  const moves = [];
  const moveIndex = new Map();
  const moveId = (name) => {
    if (!moveIndex.has(name)) { moveIndex.set(name, moves.length); moves.push(name); }
    return moveIndex.get(name);
  };
  const statMoveNames = stat.moveNames || [];
  const statMoveRemap = statMoveNames.map((name) => moveId(name));
  const signatureMoves = stat.signatureMoves || {};

  const pokemon = {};
  for (const [id, p] of Object.entries(stat.pokemon)) pokemon[id] = {...p};
  // 자속 상위 기술(센 기술): [moveNameIdx, typeIdx, cat, 위력, 명중×10, ...] — 이동된 기술 표 색인으로 바꿔 pokemon.mv에 담는다.
  const attachMoves = (id) => {
    const raw = signatureMoves[id];
    if (!raw || !raw.length) return;
    const out = [];
    for (let i = 0; i < raw.length; i += 5) {
      out.push(statMoveRemap[raw[i]], raw[i + 1], raw[i + 2], raw[i + 3], raw[i + 4]);
    }
    pokemon[id].mv = out;
  };

  const attack = {};
  const attackTypes = {};
  const unescape = (s) => s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'");

  for (const [, attrText, body] of articles) {
    const attr = (name) => (new RegExp(`${name}="([^"]*)"`).exec(attrText) || [])[1];
    const type = attr("data-t5-type");
    const cat = attr("data-t5-cat");
    const mega = attr("data-t5-mega");
    const legend = attr("data-t5-legend");
    if (!TYPES.includes(type) || !CATS.includes(cat) || !MEGA.includes(mega) || !LEGEND.includes(legend)) {
      throw new Error(`bad t5 card attributes: ${attrText}`);
    }
    const key = `${type}|${cat}|${mega}|${legend}`;
    if (attack[key]) throw new Error(`duplicate t5 card: ${key}`);

    const rows = [];
    for (const m of body.matchAll(/<li class="t5-row[^"]*"[^>]*>[\s\S]*?<\/li>/g)) {
      const r = m[0];
      const id = (/data-t5-id="(\d+)"/.exec(r) || [])[1];
      const fallback = (/data-t5-fallback="(\d+)"/.exec(r) || [])[1];
      const rank = Number((/data-rank="(\d+)"/.exec(r) || [])[1]);
      const name = unescape((/class="t5-name">([^<]+)</.exec(r) || [])[1] || "");
      const moveM = /class="t5-move">([\s\S]*?) <small>\(([\d.]+) \/ ([\d.]+)%\)<\/small>/.exec(r);
      const scoreM = /<span class="t5-score"><b>([\d,]+)<\/b><small>((?:공|특공) \d+)<\/small><\/span>/.exec(r);
      const dots = [...r.matchAll(/class="type-dot"[^>]*title="([^"]+)"/g)].map((d) => d[1]);
      if (!id || !fallback || !rank || !name || !moveM || !scoreM) throw new Error(`bad t5 row in ${key}: ${r.slice(0, 220)}`);
      const move = unescape(moveM[1]).trim();
      const power = Number(moveM[2]);
      const acc = Number(moveM[3]);
      const [kindKo, atkValText] = scoreM[2].split(" ");
      const kind = kindKo === "특공" ? 1 : 0;
      const atkVal = Number(atkValText);
      const score = Number(scoreM[1].replace(/,/g, ""));
      const tie = r.includes("t5-tie") ? 1 : 0;
      const types = dots.map((ko) => {
        if (!typeByKo[ko]) throw new Error(`unknown type title: ${ko}`);
        return typeByKo[ko];
      });
      if (!pokemon[id]) {
        pokemon[id] = {n: name, num: Number(fallback), t: types};
      } else {
        const p = pokemon[id];
        // 공격 카드와 스탯 데이터의 같은 개체는 이름이 같아야 한다.
        if (p.n !== name) throw new Error(`name mismatch for ${id}: ${p.n} vs ${name}`);
      }
      attachMoves(id);
      attackTypes[id] = types;
      rows.push([Number(id), rank, score, moveId(move), power, acc, kind, atkVal, tie]);
    }
    if (!rows.length) throw new Error(`empty t5 card: ${key}`);
    attack[key] = {rows};
  }

  // 216 = 18 × 3 × 2 × 2 조합이 모두 있고 1~8위가 점수 내림차순인지 확인
  for (const t of TYPES) for (const cat of CATS) for (const mega of MEGA) for (const legend of LEGEND) {
    const key = `${t}|${cat}|${mega}|${legend}`;
    const card = attack[key];
    if (!card) throw new Error(`missing t5 card: ${key}`);
    let prev = Infinity;
    for (let i = 0; i < card.rows.length; i++) {
      if (card.rows[i][1] !== i + 1) throw new Error(`bad rank in ${key} row ${i + 1}`);
      if (card.rows[i][2] > prev) throw new Error(`unsorted score in ${key} row ${i + 1}`);
      prev = card.rows[i][2];
    }
  }

  // 스탯 데이터: 432카드 구조 그대로(필드 이름 최소화 없이 이미 압축된 형태)
  const statCards = {};
  for (const [key, card] of Object.entries(stat.cards)) {
    statCards[key] = {count: card.count, rows: card.rows};
  }
  if (Object.keys(statCards).length !== 432) throw new Error(`expected 432 stat cards, got ${Object.keys(statCards).length}`);

  // 공격 카드에만 나오는 개체도 스탯 JSON의 자속 상위 기술 표에서 mv를 받는다(stat.pokemon에 없던 id).
  for (const id of Object.keys(pokemon)) if (pokemon[id].mv === undefined) attachMoves(id);

  const meta = {
    gameVersion: stat.meta.gameVersion,
    build: stat.meta.build,
    bundle: stat.meta.bundle,
    attackSource: "index.html #guide-type-top5 (216 static cards)",
    statSource: "type-stat-top5-data.json (scripts/audit_type_stat_top5_v06354.js)",
    moveSource: "type-stat-top5-data.json signatureMoves (v0.6.354 MOVES/learn 자속 상위 기술)",
    generatedBy: "scripts/build_type_rankings_data.js",
  };

  const payload = {
    meta,
    typeOrder: TYPES,
    typeKo,
    typeColor,
    moves,
    pokemon,
    attack,
    stat: statCards,
  };

  const body = JSON.stringify(payload).replace(/[\u2028\u2029]/g, (c) => "\\u" + c.charCodeAt(0).toString(16));
  return `/* 자동 생성 — scripts/build_type_rankings_data.js · 직접 고치지 마세요. */\n` +
    `globalThis.__PKC_TYPE_RANKINGS__ = ${body};\n`;
}

const out = build();
if (process.argv.includes("--check")) {
  if (!fs.existsSync(OUT)) throw new Error("extension/type-rankings-data.js missing");
  const current = fs.readFileSync(OUT, "utf8");
  if (current !== out) { console.error("extension/type-rankings-data.js is out of date — run node scripts/build_type_rankings_data.js"); process.exit(1); }
  const data = JSON.parse(out.slice(out.indexOf("= ") + 2).trim().replace(/;$/, ""));
  console.log(`type-rankings-data.js up to date: ${Object.keys(data.attack).length} attack cards, ${Object.keys(data.stat).length} stat cards, ${data.moves.length} moves, ${Object.keys(data.pokemon).length} pokemon, ${(out.length / 1024).toFixed(1)} KB`);
} else {
  fs.writeFileSync(OUT, out);
  const data = JSON.parse(out.slice(out.indexOf("= ") + 2).trim().replace(/;$/, ""));
  console.log(`Wrote extension/type-rankings-data.js — ${Object.keys(data.attack).length} attack cards, ${Object.keys(data.stat).length} stat cards, ${data.moves.length} moves, ${Object.keys(data.pokemon).length} pokemon, ${(out.length / 1024).toFixed(1)} KB`);
}
