"use strict";
/*
 * Poke'Catch — 18타입 종합 스텟 TOP 5 (화력+내구 가중치) 데이터 생성 스크립트
 * 게임 v0.6.40 (build 4e68b45bee, app.89f6c77a6f.js) 도감 종족값에서 계산한다.
 * (v0.6.354 build 94ea9c5723 · app.a1d85fb417.js 까지 같은 스크립트로 계산한다 — CONFIG.BASE_STATS 포함)
 *
 * 공식: 전체 = HP + max(공격, 특수공격) + 방어×0.5 + 특수방어×0.5
 *       물리 = HP + 공격 + 방어×0.5 + 특수방어×0.5
 *       특수 = HP + 특수공격 + 방어×0.5 + 특수방어×0.5   (스피드 ×0)
 * 공포록 ON: 공격/특수공격 중 높은 쪽 ×1.2(올림), 낮은 쪽 ×0.8(버림). 공＝특공 동률이면 보고 있는 뷰의 스탯을 올림
 *            (전체·물리 뷰 = 공격↑·특공↓, 특수 뷰 = 특공↑·공격↓) — 게임 관측: +20% 올림 · -20% 버림 (v0.5.16)
 * 필터: 메가 제외 = entry.mega(50종), 전설 제외 = entry.legendary || entry.mythical(95개체)
 * 후보 풀: 번들 POKEDEX 910개체 중 types 에 해당 타입이 포함된 전부(기존 #guide-type-top5 와 같은 규칙)
 *
 * 사용법: POKECATCH_APP=app.89f6c77a6f.js POKECATCH_LANG=lang-ko.395d974855.js node scripts/audit_type_stat_top5_v06354.js
 *         (기본 출력: 저장소 루트 type-stat-top5-data.json, STAT_TOP5_OUT 으로 변경 가능)
 * 게임 번들·한국어 파일은 번들 배포본에서 받아 POKECATCH_APP / POKECATCH_LANG 으로 넘긴다.
 */
const fs = require("fs");
const path = require("path");

function pickFile(envValue, names) {
  const candidates = [envValue, ...names.flatMap((n) => [path.join(__dirname, n), path.join(__dirname, "..", n), path.join(process.cwd(), n)])].filter(Boolean);
  const found = candidates.find((f) => fs.existsSync(f));
  if (!found) throw new Error("file not found (" + names[0] + ") — set POKECATCH_APP / POKECATCH_LANG");
  return found;
}
const APP_PATH = pickFile(process.env.POKECATCH_APP, ["app.89f6c77a6f.js", "app-89f6c77a6f.js", "app.a1d85fb417.js"]);
const LANG_PATH = pickFile(process.env.POKECATCH_LANG, ["lang-ko.395d974855.js", "lang-ko-a1d85.js"]);
const src = fs.readFileSync(APP_PATH, "utf8");

function sliceBalanced(s, start, open, close) {
  let i = start, depth = 0; const n = s.length; let lastSig = "", lastWord = "";
  const regexAfter = new Set(["(,=:[!&|?{};", "return", "typeof", "case", "in", "of", "new", "delete", "void", "do", "else", "yield", "await"]);
  while (i < n) {
    const c = s[i];
    if (c === '"' || c === "'") {
      const q = c; i++;
      while (i < n) { if (s[i] === "\\") { i += 2; continue; } if (s[i] === q) { i++; break; } i++; }
      lastSig = "str"; lastWord = ""; continue;
    }
    if (c === "`") {
      i++;
      while (i < n) {
        if (s[i] === "\\") { i += 2; continue; }
        if (s[i] === "`") { i++; break; }
        if (s[i] === "$" && s[i + 1] === "{") {
          let j = i + 2, d = 1;
          while (j < n && d) {
            if (s[j] === "\\") { j += 2; continue; }
            if (s[j] === "{") d++; else if (s[j] === "}") d--;
            else if (s[j] === '"' || s[j] === "'") { const q = s[j]; j++; while (j < n) { if (s[j] === "\\") { j += 2; continue; } if (s[j] === q) break; j++; } }
            j++;
          }
          i = j; continue;
        }
        i++;
      }
      lastSig = "str"; lastWord = ""; continue;
    }
    if (c === "/" && (lastSig === "" || regexAfter.has(lastSig) || regexAfter.has(lastWord)) && !(s[i + 1] === "/" || s[i + 1] === "*")) {
      i++; let incls = false;
      while (i < n) { if (s[i] === "\\") { i += 2; continue; } else if (s[i] === "[") incls = true; else if (s[i] === "]") incls = false; else if (s[i] === "/" && !incls) { i++; break; } i++; }
      while (i < n && /[a-z]/i.test(s[i])) i++;
      lastSig = "regex"; lastWord = ""; continue;
    }
    if (c === "/" && s[i + 1] === "/") { const j = s.indexOf("\n", i); i = j < 0 ? n : j + 1; continue; }
    if (c === "/" && s[i + 1] === "*") { const j = s.indexOf("*/", i); i = j < 0 ? n : j + 2; continue; }
    if (c === open) depth++;
    else if (c === close) { depth--; if (depth === 0) return { text: s.slice(start, i + 1), end: i + 1 }; }
    if (/[A-Za-z0-9_$]/.test(c)) { let j = i; while (j < n && /[A-Za-z0-9_$]/.test(s[j])) j++; lastWord = s.slice(i, j); lastSig = "id"; i = j; continue; }
    if (!/\s/.test(c)) { lastSig = c; lastWord = ""; }
    i++;
  }
  throw new Error("sliceBalanced: no matching close at " + start);
}
// 번들 접두어 자동 감지 (v0.6.331: t. / v0.6.354: s.)
const preMatch = /([A-Za-z_$][\w$]*)\.UNOWN=function\(\)\{/.exec(src);
if (!preMatch) throw new Error("UNOWN factory prefix not found");
const PREFIX = preMatch[1] + ".";

function cut(marker, open, close, from) {
  const idx = src.indexOf(marker, from || 0);
  if (idx < 0) throw new Error("marker not found: " + marker);
  const st = idx + marker.length - 1;
  return sliceBalanced(src, st, open, close);
}
const lit = (name, open, close) => cut(PREFIX + name + "=" + open, open, close).text;

const dexLit = lit("POKEDEX", "[", "]");
const evoLit = lit("EVOLUTIONS", "{", "}");
const movesLit = lit("MOVES", "{", "}");
const baseExpLit = lit("BASE_EXP", "{", "}");
const kalosLit = lit("KALOS", "{", "}");
const cfgLit = lit("CONFIG", "{", "}");
const typesLit = lit("TYPES", "{", "}");

function sliceFactory(marker) {
  const idx = src.indexOf(marker);
  if (idx < 0) throw new Error("factory not found: " + marker);
  const st = idx + marker.indexOf("function");
  const body = sliceBalanced(src, st, "{", "}");
  return body.text;
}

const e = (msg, vars) => String(msg).replace(/\{(\w+)\}/g, (m, k) => (vars && k in vars ? vars[k] : m));
const a = {};
a.POKEDEX = eval("(" + dexLit + ")");
a.EVOLUTIONS = eval("(" + evoLit + ")");
a.MOVES = eval("(" + movesLit + ")");
a.BASE_EXP = eval("(" + baseExpLit + ")");
a.TYPES = eval("(" + typesLit + ")");
a.KALOS = eval("(" + kalosLit + ")");
a.CONFIG = eval("(" + cfgLit + ")");

const P0 = PREFIX.slice(0, -1);
const mkFactory = (marker) => new Function(P0, "t", "e", "return (" + sliceFactory(marker) + ")")(a, a, e);
a.UNOWN = mkFactory(PREFIX + "UNOWN=function(){")();
a.SPECIALS = mkFactory(PREFIX + "SPECIALS=function(){")();
a.FORMS = mkFactory(PREFIX + "FORMS=function(){")();
a.STATUS = mkFactory(PREFIX + "STATUS=function(){")();

let POWER_FN = null;
let bStart = -1;
// v0.6.40: 빌더 첫 줄 뒤가 `;`가 아니라 `,n.BASE_STATS?...` 라 `[,;]`로 받는다(빌더가 BASE_STATS 종족값 오버레이도 적용한다).
const builderRe = /function\(\)\{const ([A-Za-z_$][\w$]*)=t\.CONFIG,([A-Za-z_$][\w$]*)=\{\};for\(const ([A-Za-z_$][\w$]*) of t\.POKEDEX\)\2\[\3\.id\]=\3[,;]/;
const bm = builderRe.exec(src);
if (bm) bStart = bm.index;
if (bStart < 0) throw new Error("learnAll builder start not found");
const bBody = sliceBalanced(src, bStart, "{", "}");
const pnameMatch = bBody.text.match(/MOVE_POWER_OVERRIDES\[[A-Za-z_$][\w$]*\]\?\?([A-Za-z_$][\w$]*)\(/);
if (!pnameMatch) throw new Error("move power function name not found in builder");
const pname = pnameMatch[1];
const pIdx = src.indexOf("function " + pname + "(");
if (pIdx < 0) throw new Error("move power function not found: " + pname);
const pFnBody = sliceBalanced(src, src.indexOf("{", pIdx), "{", "}");
const pFnText = src.slice(pIdx, pFnBody.end);
// v0.6.40: 위력함수(ya)가 CONFIG를 `n`으로 참조한다 -> new Function("n","t",…) 로 바인딩.
if (/n\.SIGNATURE_POWER/.test(pFnText)) POWER_FN = new Function("n", "t", "return (" + pFnText + ")")(a.CONFIG, a);
else if (/a\.SIGNATURE_POWER/.test(pFnText)) POWER_FN = new Function("a", "t", "return (" + pFnText + ")")(a.CONFIG, a);
else POWER_FN = new Function("t", "a", "return (" + pFnText + ")")(a, a.CONFIG);
new Function(P0, "t", "e", pname, "return (" + bBody.text + ")")(a, a, e, POWER_FN)();
const It = (m, we) => POWER_FN(m, we);


// ---------- ranking ----------
const TYPES = ["normal", "fire", "water", "electric", "grass", "ice", "fighting", "poison", "ground", "flying", "psychic", "bug", "rock", "ghost", "dragon", "dark", "steel", "fairy"];
const TYPE_KO = {normal: "노말", fire: "불꽃", water: "물", electric: "전기", grass: "풀", ice: "얼음", fighting: "격투", poison: "독", ground: "땅", flying: "비행", psychic: "에스퍼", bug: "벌레", rock: "바위", ghost: "고스트", dragon: "드래곤", dark: "악", steel: "강철", fairy: "페어리"};
const LEVEL = 100;

function kn(moveKey, mon) {
  const p = It(moveKey, mon), [lo, hi, floor] = a.CONFIG.ACC_CURVE;
  return p <= 0 ? a.MOVES[moveKey]?.acc || 100 : 100 - (100 - floor) * Math.min(1, Math.max(0, p - lo) / (hi - lo));
}

const KO = (() => {
  try {
    const w = {};
    new Function("window", fs.readFileSync(LANG_PATH, "utf8"))(w);
    return w.I18N_DATA && w.I18N_DATA.ko;
  } catch (err) { return null; }
})();
const KO_FORM_BY_ID = {
  38601: "테오키스 (어택폼)", 38602: "테오키스 (디펜스폼)", 38603: "테오키스 (스피드폼)",
  64601: "블랙큐레무", 64602: "화이트큐레무", 72001: "굴레를 벗어난 후파",
  64101: "토네로스 (영물폼)", 64201: "볼트로스 (영물폼)", 64501: "랜드로스 (영물폼)",
  48701: "기라티나 (오리진폼)", 49201: "쉐이미 (스카이폼)", 64801: "메로엣타 (스텝폼)",
  55501: "불비달마 (달마모드)", 68101: "킬가르도 (블레이드폼)",
  47901: "로토무 (히트)", 47902: "로토무 (워시)", 47903: "로토무 (프로스트)", 47904: "로토무 (스핀)", 47905: "로토무 (커트)",
  35101: "캐스퐁 (태양의 모습)", 35102: "캐스퐁 (빗방울의 모습)", 35103: "캐스퐁 (눈구름의 모습)",
  49301: "아르세우스 (불꽃)", 49302: "아르세우스 (물)", 49303: "아르세우스 (풀)", 49304: "아르세우스 (전기)",
  49305: "아르세우스 (얼음)", 49306: "아르세우스 (격투)", 49307: "아르세우스 (독)", 49308: "아르세우스 (땅)",
  49309: "아르세우스 (비행)", 49310: "아르세우스 (에스퍼)", 49311: "아르세우스 (벌레)", 49312: "아르세우스 (바위)",
  49313: "아르세우스 (고스트)", 49314: "아르세우스 (드래곤)", 49315: "아르세우스 (악)", 49316: "아르세우스 (강철)",
  49317: "아르세우스 (페어리)"
};
function slugOf(entry) {
  const f = (a.FORMS && a.FORMS.LIST || []).find(x => x.id === entry.id);
  return (f && f.slug) || entry.key || entry.slug || null;
}
function koMoveName(key) { if (key.startsWith("judgment-")) return "심판의뭉치"; return (KO && KO.moves && KO.moves[key]) || key; }
function koPokemonDisplay(entry) {
  if (KO_FORM_BY_ID[entry.id]) return KO_FORM_BY_ID[entry.id];
  const raw = KO && KO.pokemon && KO.pokemon[entry.num ?? entry.id];
  const rawKo = Array.isArray(raw) ? raw[0] : raw;
  const baseKo = rawKo || entry.name;
  const slug = slugOf(entry) || "";
  if (entry.mega) {
    if (/primal$/.test(slug) || /\bPrimo\b/.test(entry.form || "")) return "원시 " + baseKo;
    let tag = "";
    const m = /-mega-([xy])$/.exec(slug);
    if (m) tag = " " + m[1].toUpperCase();
    return "메가 " + baseKo + tag;
  }
  if (entry.form) return baseKo + " (" + entry.form + ")";
  return baseKo;
}

// ==========================================================================
// 18타입 종합 스텟 TOP 5 (화력+내구 가중치) — v0.6.354 / v0.5.16 (공포록 ON 올림·버림 + 동률 뷰별 보정)
// 공식: 전체 = HP + max(공, 특공) + 방어×0.5 + 특방×0.5 (스피드 ×0)
//       물리 = HP + 공격 + 방어×0.5 + 특방×0.5
//       특수 = HP + 특수공격 + 방어×0.5 + 특방×0.5
// 공포록 ON: 각 개체의 공격/특수공격 중 높은 쪽 ×1.2(올림), 낮은 쪽 ×0.8(버림)
//            게임에서 관측한 표시 규칙: +20%는 올림, -20%는 버림 (예: 97 → 117 / 77)
//            공격 === 특수공격 동률이면 보고 있는 뷰의 스탯을 올림 — 전체·물리 뷰는 공격↑·특공↓, 특수 뷰는 특공↑·공격↓
//            (그래야 동률 개체가 물리·특수 두 필터 모두에 제대로 노출된다)
// 후보 풀: 기존 #guide-type-top5 와 같은 규칙 — 번들 POKEDEX 910개체 중 types 에 해당 타입이 포함된 개체 전부
//          (진화 전 개체·폼·메가 포함. learnAll 은 빌더 실행 후 910개체 모두 보유)
// 필터: 메가 제외 = entry.mega (50종: 메가진화 48 + 원시 가이오가·원시 그란돈)
//       전설 제외 = entry.legendary || entry.mythical (95개체: 전설 51 + 환상 44)
// ==========================================================================

const CATS = ["all", "phys", "spec"];
const MEGAS = ["inc", "exc"];
const LEGENDS = ["inc", "exc"];
const PROKS = ["off", "on"];
const TYPE_COLOR = {normal: "#A8A77A", fire: "#EE8130", water: "#6390F0", grass: "#7AC74C", electric: "#F7D02C",
  ice: "#96D9D6", fighting: "#C22E28", poison: "#A33EA1", ground: "#E2BF65", flying: "#A98FF3",
  psychic: "#F95587", bug: "#A6B91A", rock: "#B6A136", ghost: "#735797", dragon: "#6F35FC",
  dark: "#705746", steel: "#B7B7CE", fairy: "#D685AD"};

const round1 = (x) => Math.round(x * 10) / 10;
// 공포록 보정: +20%는 올림, −20%는 버림 (×12/10·×8/10을 정수 곱셈 뒤 나눈 값으로 계산해 부동소수 오차를 피한다)
const prokUp = (n) => Math.ceil(n * 12 / 10);
const prokDown = (n) => Math.floor(n * 8 / 10);

function adjustedStats(stats, cat, prok) {
  let atk = stats.atk, spa = stats.spa;
  if (prok === "on") {
    if (atk > spa) { atk = prokUp(atk); spa = prokDown(spa); }
    else if (spa > atk) { atk = prokDown(atk); spa = prokUp(spa); }
    else if (cat === "spec") { atk = prokDown(atk); spa = prokUp(spa); } // 동률: 특수 뷰는 특공↑
    else { atk = prokUp(atk); spa = prokDown(spa); }                      // 동률: 전체·물리 뷰는 공격↑
  }
  return { hp: stats.hp, atk, spa, def: stats.def, spd: stats.spd };
}

function scoreOf(stats, cat, prok) {
  const s = adjustedStats(stats, cat, prok);
  const attack = cat === "phys" ? s.atk : cat === "spec" ? s.spa : Math.max(s.atk, s.spa);
  return { score: round1(s.hp + attack + s.def * 0.5 + s.spd * 0.5), atk: s.atk, spa: s.spa, used: cat === "phys" ? "atk" : cat === "spec" ? "spa" : (s.spa > s.atk ? "spa" : "atk") };
}

const viewKey = (type, cat, mega, legend, prok) => [type, cat, mega, legend, prok].join("|");

// 이름 캐시 (정렬·표시용)
const DISPLAY_NAME = new Map();
for (const entry of a.POKEDEX) DISPLAY_NAME.set(entry.id, koPokemonDisplay(entry));
const ENTRY_BY_ID = new Map(a.POKEDEX.map((entry) => [entry.id, entry]));

// ---------- 자속 상위 기술(센 기술) ----------
// 각 개체가 배우는 기술(MOVES/learn, v0.6.354) 중 자속(type ∈ entry.types)인 물리·특수 기술만 —
// 공격(최강 딜러) 랭킹과 같은 공식(유효위력 × 명중률÷100 × 자속 1.5 × 공격 또는 특수공격)으로 점수를 매겨
//   · 전체 뷰: 점수 높은 순,
//   · 물리 뷰: 물리 기술만 점수순,  · 특수 뷰: 특수 기술만 점수순
// 으로 각각 상위 2개씩 필요한 만큼(전체 2 + 물리 2 + 특수 2, 중복 제거, 최대 6)을 점수순으로 담는다.
//   [moveNameIdx, typeIdx, cat(0=물리·1=특수), 위력, 명중×10] 튜플을 이어 붙인 배열.
const MOVE_NAMES = [];
const MOVE_NAME_IDX = new Map();
function moveNameIdx(name) {
  if (!MOVE_NAME_IDX.has(name)) { MOVE_NAME_IDX.set(name, MOVE_NAMES.length); MOVE_NAMES.push(name); }
  return MOVE_NAME_IDX.get(name);
}
function signatureMoves(entry) {
  const seen = new Map();
  for (const [, key] of entry.learn || []) {
    const m = a.MOVES[key];
    if (!m || !entry.types.includes(m.type)) continue;
    if (m.cat !== "phys" && m.cat !== "spec") continue;
    const power = It(key, entry);
    if (!(power > 0)) continue;
    const acc = kn(key, entry);
    const atk = m.cat === "phys" ? entry.stats.atk : entry.stats.spa;
    const score = power * acc / 100 * 1.5 * atk;
    if (!seen.has(key)) seen.set(key, {name: koMoveName(key), type: m.type, cat: m.cat === "phys" ? 0 : 1, power, acc, score});
  }
  const list = [...seen.values()].sort((x, y) => y.score - x.score || x.name.localeCompare(y.name));
  const chosen = new Set([...list.slice(0, 2), ...list.filter((m) => m.cat === 0).slice(0, 2), ...list.filter((m) => m.cat === 1).slice(0, 2)]);
  return list.filter((m) => chosen.has(m)).flatMap((m) => [moveNameIdx(m.name), TYPES.indexOf(m.type), m.cat, m.power, Math.round(m.acc * 10)]);
}

const signatureByEntryId = new Map();
for (const entry of a.POKEDEX) {
  const mv = signatureMoves(entry);
  if (mv.length) signatureByEntryId.set(entry.id, mv);
}

const cards = {};
const pokemon = {};
let tieGroups = 0;

for (const type of TYPES) {
  const pool = a.POKEDEX.filter((entry) => entry.types.includes(type));
  for (const cat of CATS) for (const mega of MEGAS) for (const legend of LEGENDS) for (const prok of PROKS) {
    const rows = [];
    for (const entry of pool) {
      if (mega === "exc" && entry.mega) continue;
      if (legend === "exc" && (entry.legendary || entry.mythical)) continue;
      const r = scoreOf(entry.stats, cat, prok);
      rows.push({ id: entry.id, score: r.score, name: DISPLAY_NAME.get(entry.id) || entry.name });
    }
    rows.sort((x, y) => y.score - x.score || x.name.localeCompare(y.name) || x.id - y.id);
    const top = rows.slice(0, 8);
    const out = [];
    for (let i = 0; i < top.length;) {
      let j = i;
      while (j + 1 < top.length && top[j + 1].score === top[i].score) j++;
      const tied = j > i;
      if (tied) tieGroups++;
      for (let k = i; k <= j; k++) {
        const r = top[k];
        if (!pokemon[r.id]) {
          const entry = ENTRY_BY_ID.get(r.id);
          pokemon[r.id] = { n: r.name, num: entry.num ?? entry.id, t: entry.types,
            s: [entry.stats.hp, entry.stats.atk, entry.stats.def, entry.stats.spa, entry.stats.spd, entry.stats.spe],
            m: entry.mega ? 1 : 0, l: entry.legendary ? 1 : 0, y: entry.mythical ? 1 : 0 };
        }
        out.push([r.id, k + 1, r.score, tied ? 1 : 0]);
      }
      i = j + 1;
    }
    cards[viewKey(type, cat, mega, legend, prok)] = { count: rows.length, rows: out };
  }
}

const meta = {
  gameVersion: process.env.STAT_GAME_VERSION || "v0.6.40",
  // v0.6.40 번들에는 빌드 id 리터럴이 없다(boot.js의 4e68b45bee) -> 기본값을 이번 패치 빌드로 둔다.
  build: process.env.STAT_BUILD || (() => { const m = src.match(/BUILD="([0-9a-f]+)"/); return m ? m[1] : "4e68b45bee"; })(),
  bundle: process.env.STAT_BUNDLE || "app.89f6c77a6f.js",
  dexCount: a.POKEDEX.length,
  megaCount: a.POKEDEX.filter((p) => p.mega).length,
  legendaryCount: a.POKEDEX.filter((p) => p.legendary).length,
  mythicalCount: a.POKEDEX.filter((p) => p.mythical).length,
  legendaryOrMythicalCount: a.POKEDEX.filter((p) => p.legendary || p.mythical).length,
  legendaryPlusMythicalOverlap: a.POKEDEX.filter((p) => p.legendary && p.mythical).length,
  typePool: Object.fromEntries(TYPES.map((t) => [t, a.POKEDEX.filter((p) => p.types.includes(t)).length])),
  cardCount: Object.keys(cards).length,
  tieGroupsTotal: tieGroups,
  formula: {
    all: "HP + max(공격, 특수공격) + 방어×0.5 + 특수방어×0.5",
    phys: "HP + 공격 + 방어×0.5 + 특수방어×0.5",
    spec: "HP + 특수공격 + 방어×0.5 + 특수방어×0.5",
    speedWeight: 0,
    prokOn: "공격/특수공격 중 높은 쪽 ×1.2(올림), 낮은 쪽 ×0.8(버림) · 동률이면 보고 있는 뷰의 스탯을 올림(전체·물리=공격↑, 특수=특공↑)",
  },
  generatedBy: "audit_type_stat_top5_v06354.js",
};

// 출력: 리포 루트에 커밋할 최종 JSON (type-stat-top5-data.json)
// signatureMoves: id → [moveNameIdx, typeIdx, cat, 위력, 명중×10, ...] (moveNames 표 공용) — 랭킹 행의 '센 기술' 표시용 (v0.5.16)
const signatureMovesOut = Object.fromEntries(signatureByEntryId);
const data = { meta, typeOrder: TYPES, typeKo: TYPE_KO, typeColor: TYPE_COLOR, moveNames: MOVE_NAMES, signatureMoves: signatureMovesOut, pokemon, cards };
const outJson = process.env.STAT_TOP5_OUT || (path.basename(__dirname) === "scripts" ? path.join(__dirname, "..", "type-stat-top5-data.json") : path.join(__dirname, "type-stat-top5-data.json"));
fs.writeFileSync(outJson, JSON.stringify(data));
console.log("wrote", outJson, fs.statSync(outJson).size, "bytes; pokemon", Object.keys(pokemon).length, "cards", Object.keys(cards).length, "tieGroups", tieGroups, "signatureMoves", Object.keys(signatureMovesOut).length, "moveNames", MOVE_NAMES.length);

// ---------- 콘솔 요약 ----------
const MEGA_KO = {};
const fmtRow = (type, cat, mega, legend, prok, n = 5) => cards[viewKey(type, cat, mega, legend, prok)].rows.slice(0, n)
  .map(([id, rank, score, tie]) => `${rank}${tie ? "=" : ""}.${pokemon[id].n} ${score.toFixed(1)}`).join(" | ");

for (const prok of PROKS) {
  console.log("\n=== 전체(all) · 메가 포함 · 전설 포함 · 공포록 " + prok.toUpperCase() + " ===");
  for (const type of TYPES) console.log("[" + TYPE_KO[type] + "] " + fmtRow(type, "all", "inc", "inc", prok));
}
for (const cat of CATS) {
  const diff = TYPES.filter((t) => cards[viewKey(t, cat, "inc", "inc", "off")].rows[0][0] !== cards[viewKey(t, cat, "inc", "inc", "on")].rows[0][0]);
  const diffExc = TYPES.filter((t) => cards[viewKey(t, cat, "exc", "exc", "off")].rows[0][0] !== cards[viewKey(t, cat, "exc", "exc", "on")].rows[0][0]);
  console.log(`\n공포록 ON으로 1위 변경 (${cat}, 메가+전설 포함): ${diff.length}/18 — ${diff.map((t) => TYPE_KO[t]).join(", ")}`);
  console.log(`공포록 ON으로 1위 변경 (${cat}, 메가+전설 제외): ${diffExc.length}/18 — ${diffExc.map((t) => TYPE_KO[t]).join(", ")}`);
}
console.log("\n=== 일반(메가 제외 + 전설 제외) · 전체 · 공포록 OFF/ON ===");
for (const type of TYPES) console.log("[" + TYPE_KO[type] + "] OFF: " + fmtRow(type, "all", "exc", "exc", "off", 3) + "\n           ON: " + fmtRow(type, "all", "exc", "exc", "on", 3));
console.log("\nmeta", JSON.stringify(meta));
