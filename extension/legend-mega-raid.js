"use strict";

// v0.6.40 전설 메가 레이드 안내 — 게임 번들 hs.MegaRaid(빌드 4e68b45bee) 미러.
//   · 매주 화요일 24시간(프랑스 자정 기준 = 겨울 화 08:00 ~ 수 08:00 KST, 서머타임 화 07:00 ~ 수 07:00 KST)
//   · 8종 선택제: 4개 포스터 묶음이 매주 순환(2026-12-01 화요일 = 1번 포스터)
//   · 포획: 볼당 기본 1%, 250개를 놓친 뒤부터 볼마다 +0.1%p(CONFIG.MEGA_RAID.PITY {FROM:250, STEP:.001}) · 일반/색이 다른 각각 누적
//   · 순서: 일반 포획 → 엘리트 I~V → 색이 다른 포획 · 보상은 티어당 1회(지존의 주얼 4개 + 프레임) · 진행은 주간 초기화 없음
const LEGEND_MEGA_RAID = Object.freeze({
  BOSSES: [71501, 71502, 73801, 73811, 73821, 73831, 73841, 77191],
  POSTERS: [[71501, 71502], [77191], [73801, 73811], [73821, 73831, 73841]],
  ROTATION_START: "2026-12-01",
  PITY: {BASE: 0.01, FROM: 250, STEP: 0.001},
  REWARDS: {1: "gem", 2: "gem", 3: "frame", 4: "gem", 5: "gem"},
  TEAM_LIMIT: "전설·환상 1마리 + 메가 1마리",
});

const legendMegaRaidFallbackNames = {
  71501: "메가뮤츠X", 71502: "메가뮤츠Y", 73801: "메가라티아스", 73811: "메가라티오스",
  73821: "원시가이오가", 73831: "원시그란돈", 73841: "메가레쿠쟈", 77191: "메가디안시",
};
const legendMegaRaidStepNames = {7: "일반 포획", 6: "색이 다른 포획"};
const legendMegaRaidRoman = ["I", "II", "III", "IV", "V"];

function legendMegaRaidName(id) {
  const key = Number(id);
  return (typeof gameData !== "undefined" && gameData.dex?.[key]?.name) ||
    legendMegaRaidFallbackNames[key] || "도감 #" + key;
}

function legendMegaRaidStepLabel(nextStep) {
  if (nextStep === 0) return "완료";
  if (nextStep >= 1 && nextStep <= 5) return "엘리트 " + legendMegaRaidRoman[nextStep - 1];
  return legendMegaRaidStepNames[nextStep] || "";
}

const legendMegaRaidParisFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit",
});

function legendMegaRaidParisDate(time = Date.now()) {
  const parts = Object.fromEntries(legendMegaRaidParisFormat.formatToParts(time).map(({type, value}) => [type, value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function legendMegaRaidDayOfWeek(dateString) {
  return new Date(dateString + "T12:00:00Z").getUTCDay();
}

function legendMegaRaidAddDays(dateString, days) {
  return new Date(Date.parse(dateString + "T12:00:00Z") + days * 864e5).toISOString().slice(0, 10);
}

// 파리 자정(그 날짜가 처음 시작되는 시각) — 게임 na()와 같은 경계. CET(-1h)/CEST(-2h)를 먼저 확인하고 이분 탐색으로 보완한다.
function legendMegaRaidParisMidnight(dateString) {
  const utcMidnight = Date.parse(dateString + "T00:00:00Z");
  for (const offset of [1 * 36e5, 2 * 36e5]) {
    const candidate = utcMidnight - offset;
    if (legendMegaRaidParisDate(candidate) === dateString && legendMegaRaidParisDate(candidate - 1) !== dateString) return candidate;
  }
  let lo = utcMidnight - 3 * 36e5, hi = utcMidnight + 3 * 36e5;
  while (hi - lo > 1e3) {
    const mid = Math.floor((lo + hi) / 2);
    if (legendMegaRaidParisDate(mid) === dateString) hi = mid; else lo = mid;
  }
  return hi;
}

// 그 주의 화요일(파리 날짜 YYYY-MM-DD) = 게임 weekKey(t).
function legendMegaRaidWeekKey(time = Date.now()) {
  const today = legendMegaRaidParisDate(time);
  const back = (legendMegaRaidDayOfWeek(today) - 2 + 7) % 7;
  return legendMegaRaidAddDays(today, -back);
}

// 열림 창. 열려 있으면 closesAt(파리 자정 = 수 08:00 KST)이, 닫혀 있으면 nextOpensAt/nextWeek(다음 화요일)가 있다.
function legendMegaRaidWindow(time = Date.now()) {
  const today = legendMegaRaidParisDate(time);
  const week = legendMegaRaidWeekKey(time);
  if (legendMegaRaidDayOfWeek(today) === 2) {
    return {open: true, week, opensAt: legendMegaRaidParisMidnight(today),
      closesAt: legendMegaRaidParisMidnight(legendMegaRaidAddDays(today, 1)), nextOpensAt: null, nextWeek: null};
  }
  let next = today;
  for (let i = 0; i < 8; i++) {
    next = legendMegaRaidAddDays(next, 1);
    if (legendMegaRaidDayOfWeek(next) === 2) break;
  }
  return {open: false, week, opensAt: null, closesAt: null,
    nextOpensAt: legendMegaRaidParisMidnight(next), nextWeek: next};
}

function legendMegaRaidPosterIndex(week) {
  const weeks = Math.round((Date.parse(week + "T00:00:00Z") - Date.parse(LEGEND_MEGA_RAID.ROTATION_START + "T00:00:00Z")) / (7 * 864e5));
  const count = LEGEND_MEGA_RAID.POSTERS.length;
  return ((weeks % count) + count) % count;
}

function legendMegaRaidPoster(week) {
  return LEGEND_MEGA_RAID.POSTERS[legendMegaRaidPosterIndex(week)];
}

function legendMegaRaidPosterIndexOfBoss(id) {
  return LEGEND_MEGA_RAID.POSTERS.findIndex(poster => poster.includes(Number(id)));
}

// 게임 MegaRaid.odds: min(1, 0.01 + max(0, tries - 250 + 1) * 0.001). tries = 지금까지 놓친 볼 수.
function legendMegaRaidOdds(tries) {
  const {BASE, FROM, STEP} = LEGEND_MEGA_RAID.PITY;
  const count = Math.max(0, Math.floor(Number(tries) || 0));
  const chance = Math.min(1, BASE + Math.max(0, count - FROM + 1) * STEP);
  const guaranteedTries = FROM - 1 + Math.ceil((1 - BASE) / STEP); // 1239회 놓치면 다음 볼(1240번째)은 100%
  return {tries: count, chance, base: BASE, boosted: chance > BASE, guaranteed: chance >= 1,
    guaranteedTries, guaranteedBall: guaranteedTries + 1, untilBoost: Math.max(0, FROM - count)};
}

// S.elite[보스id] 레코드 → 다음 단계·일반/색이 다른 포획 확률. 게임 MegaRaid.nextStep·capDone 미러.
function legendMegaRaidProgress(record) {
  const mc = record?.mc ?? null;
  const cx = record?.cx ?? null;
  const best = Math.max(0, Math.min(5, Math.floor(Number(record?.best ?? record?.r?.t ?? record?.t) || 0)));
  const capDone = Boolean(mc?.caught) || Boolean(record?.gotCapture);
  const chromaStage = cx?.caught ? 3 : best >= 5 && capDone ? 2 : 0;
  const nextStep = !capDone ? 7 : best < 5 ? best + 1 : chromaStage === 2 ? 6 : 0;
  return {best, capDone, chromaStage, nextStep, done: nextStep === 0,
    normal: {...legendMegaRaidOdds(mc?.tries ?? 0), caught: Boolean(mc?.caught)},
    shiny: {...legendMegaRaidOdds(cx?.tries ?? 0), caught: Boolean(cx?.caught)}};
}

// 게임 페이지에서 실행(chrome.scripting.executeScript func) — 바깥 변수를 참조하면 안 된다.
function readLegendMegaRaidState() {
  const origins = ["https://pokecatch-online.app", "https://pokecatch-online.netlify.app"];
  if (!origins.includes(location.origin)) return null;
  const readJson = key => {
    try { return JSON.parse(localStorage.getItem(key) || "null"); } catch { return null; }
  };
  const state = readJson("gachamon-save-v1");
  const dayfile = readJson("pokecatch.dayfile");
  const ids = [71501, 71502, 73801, 73811, 73821, 73831, 73841, 77191];
  const elite = {};
  for (const id of ids) {
    const record = state?.elite?.[id];
    if (!record || typeof record !== "object") continue;
    const odds = value => value && typeof value === "object"
      ? {tries: Math.max(0, Math.floor(Number(value.tries) || 0)), caught: Boolean(value.caught)} : null;
    elite[id] = {
      mc: odds(record.mc), cx: odds(record.cx),
      best: Math.max(0, Math.min(5, Math.floor(Number(record.r?.t ?? record.t) || 0))),
      gotCapture: record.got?.[1] === "capture",
      got: Object.keys(record.got && typeof record.got === "object" ? record.got : {})
        .filter(key => record.got[key]).map(Number).filter(Number.isFinite),
    };
  }
  const pick = state?.megaRaid?.pick && typeof state.megaRaid.pick === "object"
    ? {week: String(state.megaRaid.pick.w || ""), id: Number(state.megaRaid.pick.id) || null} : null;
  const megaNext = dayfile?.megaNext && typeof dayfile.megaNext === "object"
    ? {week: String(dayfile.megaNext.week || ""), boss: Number(dayfile.megaNext.boss) || null} : null;
  let shown = null;
  const card = document.querySelector("#screen-raid.active .mr-card");
  if (card) {
    const action = card.querySelector("[data-mr-go], [data-mr-team]");
    const boss = Number(action?.dataset.mrGo ?? action?.dataset.mrTeam) || null;
    const tabs = Array.from(card.querySelectorAll("[data-mr-see]"), node => Number(node.dataset.mrSee))
      .filter(id => ids.includes(id));
    const bosses = tabs.length ? tabs : ids.includes(boss) ? [boss] : [];
    shown = {boss: ids.includes(boss) ? boss : null, bosses};
  }
  return {elite, pick, megaNext, shown};
}

function legendMegaRaidPercent(value) {
  return new Intl.NumberFormat("ko-KR", {style: "percent", maximumFractionDigits: 1}).format(value);
}

const legendMegaRaidWeekdayKo = ["일", "월", "화", "수", "목", "금", "토"];

function legendMegaRaidKstLabel(time) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(time).map(({type, value}) => [type, value]));
  const dow = new Date(`${parts.year}-${parts.month}-${parts.day}T12:00:00Z`).getUTCDay();
  return `${Number(parts.month)}월 ${Number(parts.day)}일 (${legendMegaRaidWeekdayKo[dow]}) ${parts.hour}:${parts.minute}`;
}

function legendMegaRaidDateLabel(dateString) {
  const date = new Date(dateString + "T12:00:00Z");
  return `${date.getUTCMonth() + 1}월 ${date.getUTCDate()}일 (${legendMegaRaidWeekdayKo[date.getUTCDay()]})`;
}

function legendMegaRaidDuration(ms) {
  const total = Math.max(0, Math.ceil(Number(ms) / 60000));
  const days = Math.floor(total / 1440), hours = Math.floor((total % 1440) / 60), minutes = total % 60;
  if (days) return `${days}일 ${hours}시간`;
  if (hours) return `${hours}시간 ${minutes}분`;
  return `${minutes}분`;
}

function legendMegaRaidOddsText(name, odds) {
  if (odds.caught) return `${name} 포획 완료`;
  const change = odds.guaranteed ? "확정" : odds.boosted ? "↑" : "";
  return `${name} ${legendMegaRaidPercent(odds.chance)}${change} (시도 ${odds.tries}회)`;
}

// 판독 결과 + 시각 → 이번(또는 다음) 레이드의 포스터·보스별 진행.
// 포스터 근거: 열림=이번 주 pick → 게임 화면 → 로컬 순환 / 닫힘=dayfile.megaNext → 게임 화면 → 로컬 순환.
function legendMegaRaidModel(read, time = Date.now()) {
  const window = legendMegaRaidWindow(time);
  const week = window.open ? window.week : window.nextWeek;
  const bossIn = id => LEGEND_MEGA_RAID.BOSSES.includes(Number(id));
  const canonicalPoster = ids => LEGEND_MEGA_RAID.POSTERS.find(poster =>
    poster.length === ids.length && poster.every(id => ids.includes(id))) || null;
  const pick = window.open && read?.pick?.week === week && bossIn(read.pick.id) ? read.pick : null;
  const megaNext = !window.open && read?.megaNext?.week === week && bossIn(read.megaNext.boss) ? read.megaNext : null;
  const shownPoster = canonicalPoster((read?.shown?.bosses ?? []).map(Number).filter(bossIn));
  let poster = null, posterSource = "rotation";
  if (pick) { poster = LEGEND_MEGA_RAID.POSTERS[legendMegaRaidPosterIndexOfBoss(pick.id)]; posterSource = "pick"; }
  else if (megaNext) { poster = LEGEND_MEGA_RAID.POSTERS[legendMegaRaidPosterIndexOfBoss(megaNext.boss)]; posterSource = "megaNext"; }
  else if (shownPoster) { poster = shownPoster; posterSource = "shown"; }
  const posterIndex = poster ? LEGEND_MEGA_RAID.POSTERS.indexOf(poster) : legendMegaRaidPosterIndex(week);
  if (!poster) poster = LEGEND_MEGA_RAID.POSTERS[posterIndex];
  const elite = read?.elite ?? {};
  const byId = {};
  for (const id of LEGEND_MEGA_RAID.BOSSES) byId[id] = {id, name: legendMegaRaidName(id), ...legendMegaRaidProgress(elite[id] ?? null)};
  return {time, window, week, open: window.open, poster, posterIndex, posterSource,
    bosses: poster.map(id => byId[id]),
    cycle: LEGEND_MEGA_RAID.POSTERS.map((ids, index) => ({index, ids, names: ids.map(legendMegaRaidName), current: index === posterIndex})),
    byId};
}

const legendMegaRaidPanel = (() => {
  const panel = document.getElementById("legend-mega-raid");
  const summary = document.getElementById("legend-mega-raid-summary");
  const content = document.getElementById("legend-mega-raid-content");
  const title = "전설 메가 레이드";
  let previous = "";
  let latest = null;

  function line(parent, text, className) {
    const element = document.createElement("p");
    element.textContent = text;
    if (className) element.className = className;
    parent.append(element);
    return element;
  }
  function heading(parent, text) {
    const element = document.createElement("h3");
    element.textContent = text;
    parent.append(element);
    return element;
  }
  function list(parent, ordered = false) {
    const element = document.createElement(ordered ? "ol" : "ul");
    parent.append(element);
    return element;
  }
  function item(parent, name, detail) {
    const element = document.createElement("li");
    if (name) {
      const strong = document.createElement("strong");
      strong.textContent = name;
      element.append(strong);
    }
    if (detail) {
      const small = document.createElement("small");
      small.textContent = detail;
      element.append(small);
    }
    parent.append(element);
    return element;
  }

  function render(read) {
    const model = read ? legendMegaRaidModel(read, Date.now()) : null;
    latest = model;
    if (!panel) return model;
    panel.hidden = !model;
    if (!model) {
      content?.replaceChildren();
      previous = "";
      if (summary) summary.textContent = title;
      return null;
    }
    const posterNames = model.bosses.map(boss => boss.name).join("·");
    const sourceNote = model.posterSource === "rotation" ? " · 로컬 순환 예상(서버가 정해요)" : "";
    const status = model.open
      ? `지금 열림 · ${legendMegaRaidKstLabel(model.window.closesAt)} KST까지 ${legendMegaRaidDuration(model.window.closesAt - model.time)} 남음`
      : `지금 닫힘 · 다음 레이드 ${legendMegaRaidKstLabel(model.window.nextOpensAt)} KST (${legendMegaRaidDuration(model.window.nextOpensAt - model.time)} 후)`;
    const signature = JSON.stringify([model.week, model.open, posterNames, model.posterIndex, model.posterSource, status,
      model.bosses.map(boss => [boss.id, boss.nextStep, boss.normal.tries, boss.normal.caught, boss.shiny.tries, boss.shiny.caught])]);
    if (summary) summary.textContent = `${title} · ${model.open ? "열림" : "닫힘"} · ${model.open ? "이번 주 " : "다음 "}${posterNames}`;
    if (signature === previous) return model;
    previous = signature;
    content.replaceChildren();

    line(content, status, "legend-mega-raid-status");
    line(content, "매주 화요일 24시간 · 파리 자정 기준(겨울 08:00 ~ 수 08:00 KST, 서머타임 07:00 ~ 07:00 KST) · 칼로스 리그 클리어 후 열림");
    heading(content, `${model.open ? "이번 주" : "다음 레이드"} (${legendMegaRaidDateLabel(model.week)}) · ${posterNames}${sourceNote}`);
    const bosses = list(content);
    for (const boss of model.bosses) {
      const state = boss.done ? "완료" : "다음: " + legendMegaRaidStepLabel(boss.nextStep);
      const row = item(bosses, boss.name, " · " + state);
      const path = document.createElement("p");
      path.className = "legend-mega-raid-path";
      path.textContent = `${legendMegaRaidOddsText("일반 포획", boss.normal)} · ${legendMegaRaidOddsText("색이 다른 포획", boss.shiny)}`;
      row.append(path);
    }
    heading(content, "주간 선택제 · 4주 포스터 순환 (8종)");
    const cycle = list(content, true);
    for (const group of model.cycle) item(cycle, group.names.join("·"), group.current ? " ← 이번 순서" : "");
    heading(content, "PITY · 진행 저장");
    const pity = list(content);
    item(pity, "", "볼 하나당 기본 1% · 250회 놓친 뒤부터 볼마다 +0.1%p (251번째 볼 1.1% → 늦어도 1240번째 볼 100%)");
    item(pity, "", "일반 포획과 색이 다른 포획은 시도 횟수를 각각 따로 셈 — 위 보스별 현재 확률 참고");
    item(pity, "", "포획 시도·엘리트 단계·보상은 보스별로 저장되고 주간 초기화 없음 — 못 끝낸 건 다음 화요일에 이어서");
    item(pity, "", "여럿이 뜨면 언제든 바꿔 가며 도전, 보스마다 진행이 따로 유지돼");
    heading(content, "순서 · 보상");
    const rules = list(content);
    item(rules, "", "일반 포획(승리할 때마다 볼 1개) → 엘리트 I~V → 색이 다른 포획(랭크 V 배율)");
    item(rules, "", "단계 보상(티어당 1회): I 지존의 주얼 · II 지존의 주얼 · III 프레임 · IV 지존의 주얼 · V 지존의 주얼");
    item(rules, "", `팀: ${LEGEND_MEGA_RAID.TEAM_LIMIT}`);
    return model;
  }

  async function refresh(tab) {
    try {
      const [entry] = await chrome.scripting.executeScript({target: {tabId: tab.id}, func: readLegendMegaRaidState, args: []});
      return render(entry?.result ?? null);
    } catch {
      return render(null);
    }
  }

  return {render, refresh, model: () => latest};
})();

// 팝업 '현재 화면'의 규칙 줄 (#event-rules-live) — 전설 메가 레이드 포획·엘리트.
function legendMegaRaidRuleLine(screen, mode) {
  const boss = legendMegaRaidPanel.model()?.byId?.[Number(screen?.target)] ?? null;
  if (mode === "elite") {
    const stage = legendMegaRaidRoman[(Number(screen?.tier) || 1) - 1] ?? "I";
    const next = boss && !boss.done ? ` · 다음: ${legendMegaRaidStepLabel(boss.nextStep)}` : "";
    return `전설 메가 레이드 엘리트 ${stage} · 단계 보상 1회${next}`;
  }
  if (!boss) return "승리당 볼 1개 · 포획 확률 1% · 250회부터 볼마다 +0.1%p (일반·색이 다른 각각)";
  return `승리당 볼 1개 · ${legendMegaRaidOddsText("일반", boss.normal)} · ${legendMegaRaidOddsText("색이 다른", boss.shiny)} · 250회부터 +0.1%p`;
}
