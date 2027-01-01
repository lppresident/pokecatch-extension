"use strict";

// 키우미집 경험치·가족 배치·파트너 효율 계산기 — 팝업 패널 ('재화 실측' 탭 안의 섹션, 새 탭 없음).
// 계산은 daycare-xp.js(daycareAnalyze)가 하고, 여기서는 읽기 전용 결과만 그린다.
// 입소·퇴소·교체·사탕·파트너 지정·모험팀 변경을 자동 실행하지 않는다.
const daycareXpNumberFormat = new Intl.NumberFormat("ko-KR", {maximumFractionDigits: 0});
const daycareXpHourFormat = new Intl.NumberFormat("ko-KR", {minimumFractionDigits: 1, maximumFractionDigits: 1});
const daycareXpTwoFormat = new Intl.NumberFormat("ko-KR", {minimumFractionDigits: 2, maximumFractionDigits: 2});
const daycareXpRegionNames = {kanto: "관동", johto: "성도", hoenn: "호연", sinnoh: "신오", unova: "하나", kalos: "칼로스"};
const daycareXpPlaceNames = {pc: "PC", team: "모험팀", pension: "키우미집", under: "지하통로"};

function daycareXpFormatHours(hours) {
  if (hours == null) return "∞";
  if (Math.abs(hours) >= 1000) return daycareXpNumberFormat.format(Math.round(hours)) + "h";
  return daycareXpHourFormat.format(hours) + "h";
}
function daycareXpFormatXp(value) {
  return daycareXpNumberFormat.format(Math.round(Number(value) || 0));
}
function daycareXpMonLabel(mon) {
  return `${mon.shiny ? "✦ " : ""}${mon.name}${mon.level ? ` Lv.${mon.level}` : ""}`;
}
function daycareXpEl(doc, tag, props = {}, children = []) {
  const node = doc.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value == null || value === false) continue;
    if (key === "class") node.className = value;
    else if (key === "dataset") Object.assign(node.dataset, value);
    else if (key === "text") node.textContent = value;
    else node.setAttribute(key, value === true ? "" : String(value));
  }
  for (const child of children) if (child != null) node.append(child);
  return node;
}

function daycareXpLine(doc, text, className = "detail") {
  return daycareXpEl(doc, "p", {class: className, text});
}

function daycareEntryCandyText(hint) {
  return `먹이기 · ${daycareXpMonLabel(hint)} → 특대 경험치사탕 1개 (Lv.${hint.afterLevel}, Lv.${hint.ia}까지 −${daycareXpFormatHours(hint.savedH)})`;
}

function daycareXpPlanText(analysis) {
  const hints = new Map((analysis.entryCandy ?? []).map((hint) => [hint.uid, hint]));
  const lines = [];
  if (analysis.additionPlan?.length) {
    for (const plan of analysis.additionPlan) {
      const names = plan.added.map((mon) => `${daycareXpMonLabel(mon)}${mon.level >= 100 ? " (상한 생산자)" : ""}${mon.fav ? " ★" : ""}`).join(" + ");
      lines.push(`넣기 · ${names} (${plan.familyName} 가족)`);
      for (const mon of plan.added) {
        const hint = hints.get(mon.uid);
        if (hint) lines.push(daycareEntryCandyText(hint));
      }
    }
    return lines;
  }
  if (analysis.replacementPlan) {
    const {occupant, candidate, familyName} = analysis.replacementPlan;
    lines.push(`교체 · ${daycareXpMonLabel(occupant)} 자리 → ${daycareXpMonLabel(candidate)} (${familyName} 가족)`);
    const hint = hints.get(candidate.uid);
    if (hint) lines.push(daycareEntryCandyText(hint));
    return lines;
  }
  return lines;
}

const daycarePriorityStorageKey = "pokecatch-guide.daycare-priority-uids.v1";
const daycarePriorityStorageLimit = 500;

function loadDaycarePriorityUids(fallback = new Set()) {
  const uids = new Set();
  try {
    if (typeof localStorage === "undefined" || !localStorage) return fallback;
    const raw = localStorage.getItem(daycarePriorityStorageKey);
    if (!raw) return uids;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return uids;
    for (const uid of parsed) {
      if (typeof uid !== "string" || !uid) continue;
      if (uids.size >= daycarePriorityStorageLimit) break;
      uids.add(uid);
    }
  } catch {
    return fallback;
  }
  return uids;
}

let daycarePrioritySaved = true;
function saveDaycarePriorityUids() {
  try {
    if (typeof localStorage === "undefined" || !localStorage) return;
    localStorage.setItem(daycarePriorityStorageKey, JSON.stringify([...daycarePriorityUids].slice(0, daycarePriorityStorageLimit)));
    daycarePrioritySaved = true;
  } catch {
    daycarePrioritySaved = false;
  }
}

const daycarePriorityUids = loadDaycarePriorityUids();

function syncDaycarePriorityUids() {
  if (!daycarePrioritySaved) return;
  const saved = loadDaycarePriorityUids(daycarePriorityUids);
  if (saved === daycarePriorityUids) return;
  daycarePriorityUids.clear();
  for (const uid of saved) daycarePriorityUids.add(uid);
}

function daycareFavoriteTargets(snapshot, analysis) {
  const scores = new Map();
  for (const family of analysis.families) {
    for (const mon of family.targets) {
      const saved = mon.afterH == null ? 0 : (mon.beforeH ?? analysis.maxH * 2) - mon.afterH;
      scores.set(mon.uid, {saved, slotGain: family.slotGain});
    }
  }
  return snapshot.mons.filter(mon => mon.fav && mon.level < 100).sort((a, b) =>
    Number(daycarePriorityUids.has(b.uid)) - Number(daycarePriorityUids.has(a.uid))
    || (scores.get(b.uid)?.saved ?? 0) - (scores.get(a.uid)?.saved ?? 0)
    || (scores.get(b.uid)?.slotGain ?? 0) - (scores.get(a.uid)?.slotGain ?? 0)
    || b.level - a.level || a.id - b.id || a.uid.localeCompare(b.uid));
}

function renderDaycareTargetPicker(doc, targets, onToggle, analysis, candyUid = null) {
  const forecasts = new Map(analysis.families.flatMap(family => family.targets.map(mon => [mon.uid, mon])));
  const section = daycareXpEl(doc, "section", {id: "daycare-target-picker"});
  const header = daycareXpEl(doc, "div", {class: "daycare-picker-header"});
  header.append(daycareXpEl(doc, "h3", {text: "즐겨찾기 육성 대상"}));
  section.append(header);
  if (!targets.length) {
    section.append(daycareXpLine(doc, "Lv.100 미만인 즐겨찾기 포켓몬이 없어요."));
    return section;
  }
  const selectedCount = targets.filter(mon => daycarePriorityUids.has(mon.uid)).length;
  section.append(daycareXpLine(doc, selectedCount ? `우선 육성 ${selectedCount}마리 · 다시 누르면 해제` : "개체를 눌러 우선 육성으로 지정하세요."));
  const list = daycareXpEl(doc, "div", {class: "daycare-target-grid"});
  for (const mon of targets) {
    const name = daycareDisplayName(mon.id);
    const rarity = globalThis.pokecatchDexFilters?.rarity?.[mon.id] ?? daycareTier(mon.id);
    const selected = daycarePriorityUids.has(mon.uid);
    const tile = daycareXpEl(doc, "button", {class: "daycare-target-tile dex-card", type: "button",
      "aria-pressed": String(selected), "data-daycare-uid": mon.uid, "data-rarity": rarity});
    if (mon.uid === candyUid) {
      tile.setAttribute("data-daycare-candy", "");
      tile.setAttribute("title", "이상한사탕 추천");
    }
    const body = daycareXpEl(doc, "span", {class: "dex-card-name"});
    const icons = daycareXpEl(doc, "span", {class: "dex-card-icons"});
    const icon = globalThis.pokemonIcons?.icon(mon.id, mon.shiny);
    if (icon) icons.append(icon);
    body.append(icons,
      daycareXpEl(doc, "small", {class: "dex-card-number", text: "No." + String(daycareBaseId(mon.id)).padStart(3, "0")}),
      daycareXpEl(doc, "strong", {class: "dex-card-label", text: (mon.shiny ? "✦ " : "") + name}));
    tile.append(body, daycareXpEl(doc, "small", {class: "dex-card-details", text: `Lv.${mon.level} · ${daycareXpPlaceNames[mon.place] ?? mon.place}`}));
    if (selected && mon.place === "pension") {
      const forecast = forecasts.get(mon.uid);
      const cap = forecast?.ia ?? daycareCapFor(mon.reg, analysis.unlocked, analysis.link, analysis.regionKey);
      const time = Number.isFinite(forecast?.beforeH) ? `약 ${daycareXpFormatHours(forecast.beforeH)}` : "시간 미확인";
      const text = mon.level >= cap ? `Lv.${cap} 상한 도달` : `Lv.${cap}${cap < 100 ? " 상한" : ""}까지 ${time}`;
      tile.append(daycareXpEl(doc, "small", {class: "dex-card-details daycare-current-eta", text,
        title: "현재 입소 배치의 가족 경험치 기준"}));
    }
    tile.addEventListener("click", () => onToggle(mon.uid));
    list.append(tile);
  }
  section.append(list);
  return section;
}

function daycarePlanStep(doc, title) {
  const section = daycareXpEl(doc, "section", {class: "daycare-plan-step"});
  section.append(daycareXpEl(doc, "h4", {text: title}));
  return section;
}

let daycarePendingPlacement = null;

function daycareXpRankLabel(grade) {
  return DAYCARE_RANK_LABELS[Math.max(0, Math.min(6, Number(grade) || 0))] ?? String(grade ?? 0);
}

// v0.6.40: 키우미집 레벨·포인트와 레벨 문턱으로 열리는 자리(맡긴 4 · 알 4 · 도우미 2).
function renderDaycareLevelCard(doc, analysis) {
  const P = DAYCARE_XP.pension;
  const card = daycareXpEl(doc, "article", {class: "daycare-card", id: "daycare-xp-level"});
  card.append(daycareXpEl(doc, "h3", {text: "키우미집 레벨·자리"}));
  const level = analysis.level ?? {lv: 1, pts: 0, from: 0, next: P.levels[0][0]};
  const progress = level.next != null
    ? `Lv.${level.lv} · ${daycareXpNumberFormat.format(level.pts)} / ${daycareXpNumberFormat.format(level.next)}점 (다음 Lv.${level.lv + 1})`
    : `Lv.${level.lv} (최대) · ${daycareXpNumberFormat.format(level.pts)}점`;
  card.append(daycareXpLine(doc, progress, "daycare-plan-line"));
  const eggCount = analysis.eggPlan?.count ?? 0;
  card.append(daycareXpLine(doc, `자리 · 맡긴 ${analysis.usedSlots}/${analysis.openSlots}(최대 ${P.slots}) · 알 ${eggCount}/${analysis.openEggs}(최대 ${P.incubator}) · 도우미 ${analysis.usedSupport}/${analysis.openSupport}(최대 ${P.support})`));
  card.append(daycareXpLine(doc, `포인트 수입 · 맡긴 ${analysis.usedSlots}마리 시간당 ${daycareXpFormatXp(analysis.pointsPerHour)}점(5분 사탕 1회 +${P.points.xp}) · 알 부화 +${P.points.egg}점 · 오프라인 상한 ${analysis.offlineHours ?? 8}시간`));
  const kindNames = {slots: "맡긴 자리", eggs: "알 자리", support: "도우미 자리"};
  card.append(daycareXpLine(doc, "레벨 문턱 · " + P.levels.map(([need, kind], index) => `Lv.${index + 2} ${daycareXpNumberFormat.format(need)}점 ${kindNames[kind]}`).join(" · ")));
  card.append(daycareXpLine(doc, "자리는 더 이상 사지 않아요 · 예전에 산 자리는 그대로 유지돼요."));
  return card;
}

// v0.6.40 CONFIG.PENSION.SUPPORTS 18효과 — 지금 도우미와 PC 도우미 후보.
function renderDaycareSupportCard(doc, analysis) {
  const card = daycareXpEl(doc, "article", {class: "daycare-card", id: "daycare-xp-support"});
  card.append(daycareXpEl(doc, "h3", {text: "도우미"}));
  const support = analysis.support;
  if (analysis.helpers.length) {
    for (const mon of analysis.helpers) {
      const lift = Number(mon.lift) || 0;
      const grade = mon.grade == null ? "" : lift
        ? ` · 랭크 ${daycareXpRankLabel(mon.grade - lift)} +${lift} (비크티니) = ${daycareXpRankLabel(mon.grade)}`
        : ` · 랭크 ${daycareXpRankLabel(mon.grade)}`;
      const hold = mon.holdRemainMs > 0 ? ` · 고정 ${daycareFormatMinutes(Math.ceil(mon.holdRemainMs / 60000))} 남음` : "";
      card.append(daycareXpLine(doc, `${daycareXpMonLabel(mon)} · ${mon.keyName ?? "효과 없음"}${grade}${mon.copied ? " (뮤 복제)" : ""}${mon.effect ? ` — ${mon.effect}` : ""}${hold}`, "daycare-plan-line"));
    }
  } else {
    card.append(daycareXpLine(doc, "도우미 자리에 놓인 포켓몬이 없어요. (도우미 자리 최대 2 · Lv.4에서 2번째 자리)"));
  }
  const bonusParts = [];
  if (support?.xpBase > 0) bonusParts.push(`모두 +${Math.round(support.xpBase * 100)}%`);
  for (const entry of support?.typexp ?? []) {
    const types = (DAYCARE_SUPPORTS.typexp.of[daycareBaseId(entry.id)] ?? []).map(type => DAYCARE_TYPE_KO[type] ?? type).join("·");
    bonusParts.push(`${types} +${Math.round(entry.value * 100)}%`);
  }
  if (bonusParts.length) {
    card.append(daycareXpLine(doc, `입소 개체 경험치 배율 · ${bonusParts.join(" · ")} — 색다른 입소 지급량에 곱해지고, 타입 도우미는 입소 개체 타입이 겹칠 때만 더해져요`));
  } else {
    card.append(daycareXpLine(doc, "경험치 도우미 없음 — 다부니(모두 +5~65%) · 슈쁘·요가랑·픽시·만타인·둔타·무우마(3타입 +8~100%)"));
  }
  const sideEffects = [];
  if (support?.hatchMinutes < DAYCARE_XP.pension.hatchMin) sideEffects.push(`부화 ${daycareFormatMinutes(support.hatchMinutes)}`);
  if (support?.twoPercent > 0) sideEffects.push(`두 알 ${support.twoPercent}%`);
  if (support?.babyLevel > 0) sideEffects.push(`아기 레벨 Lv.${support.babyLevel}`);
  if (support?.juiceBonus > 0) sideEffects.push(`열매 효과 +${Math.round(support.juiceBonus * 100)}%`);
  if (support?.moneyPerHour > 0) sideEffects.push(`돈 ${daycareXpNumberFormat.format(support.moneyPerHour)}₽/h`);
  if (support?.awayHours > 0) sideEffects.push(`오프라인 ${8 + support.awayHours}시간`);
  if (support?.hasDitto) sideEffects.push(`메타몽 ${support.dittoFromSlot ? "전용 자리" : "도우미"} → 알 낳기${support.dittoShiny ? ` (색다른 알 ×${support.shinyDittoMult})` : ""}`);
  if (support?.spare) sideEffects.push(`가방 열매 자동 ${support.spare.minutes}분마다`);
  if (support?.lift) sideEffects.push("비크티니 랭크 +1");
  if (support?.polish) sideEffects.push("디안시 원석 희귀도 +1단계");
  if (sideEffects.length) card.append(daycareXpLine(doc, `다른 효과 · ${sideEffects.join(" · ")}`));
  card.append(daycareXpLine(doc, "언제든 교체 가능(찾던 열매는 처음부터) · 색다른 메타몽·부화·아기 레벨·비크티니·디안시는 4시간 고정 · 같은 효과는 한 번만(경험치·돈·사탕류·원석·열매 찾기는 두 자리) · 도우미는 경험치를 받지 않아요."));
  card.append(daycareXpLine(doc, "메타몽은 도우미 자리가 아닌 전용 자리에서 알을 낳아요(도우미 자리를 쓰지 않음) · 지라치는 이제 도우미가 아니라 하루 1회 화면을 날아다니며 터치하면 소원을 들어줘요(랭크 IV+ 색다른 포켓몬 가능)."));
  if (analysis.helperCandidates?.length) {
    const details = daycareXpEl(doc, "details", {class: "daycare-candidates"});
    details.append(daycareXpEl(doc, "summary", {text: `PC 도우미 후보 ${analysis.helperCandidates.length}마리`}));
    for (const mon of analysis.helperCandidates.slice(0, 16)) {
      details.append(daycareXpLine(doc, `${daycareXpMonLabel(mon)} · ${mon.keyName} 랭크 ${daycareXpRankLabel(mon.grade)} — ${mon.effect}`));
    }
    card.append(details);
  }
  return card;
}

// v0.6.40: 알 낳기는 도우미 메타몽, 부화 270분, 두 알·색다른 알 확률.
function renderDaycareEggCard(doc, analysis) {
  const P = DAYCARE_XP.pension;
  const egg = analysis.eggPlan;
  const card = daycareXpEl(doc, "article", {class: "daycare-card", id: "daycare-xp-eggs"});
  card.append(daycareXpEl(doc, "h3", {text: "알 · 부화"}));
  if (!egg) return card;
  card.append(daycareXpLine(doc, `알 자리 ${egg.count}/${egg.capacity} · 알 낳기 ` + (egg.ditto
    ? `메타몽 O → ${egg.layMinutes}분마다 1개(하루 최대 ${daycareXpFormatXp(egg.layPerDay)}개, 알 자리가 남아 있을 때만)`
    : "메타몽 전용 자리에 메타몽을 둬야 해요"), "daycare-plan-line"));
  card.append(daycareXpLine(doc, `부화 ${daycareFormatMinutes(egg.hatchMinutes)}${egg.hatchMinutes < P.hatchMin ? " (부화 도우미)" : ""} · 두 알 ${egg.twoPercent}%`));
  if (egg.babyLevel > 0) card.append(daycareXpLine(doc, `아기 부화 레벨 Lv.${egg.babyLevel} (기본 Lv.${P.eggLevel})`));
  const parts = ["기본 1/512", "색다른 부모 1/16"];
  if (egg.shinyDittoMult > 1) parts.push(`색다른 메타몽 ×${egg.shinyDittoMult}`);
  parts.push("루베열매 알당 ×2(최대 4)");
  card.append(daycareXpLine(doc, `색다른 알 확률 · ${parts.join(" × ")}`));
  if (egg.juiceBonus > 0) card.append(daycareXpLine(doc, `나무열매 효과 +${Math.round(egg.juiceBonus * 100)}% (충전 20분마다 1칸·최대 48칸)`));
  for (const item of egg.eggs) {
    const status = item.ready ? " — 부화 완료" : item.remainMin != null ? ` — ${daycareFormatMinutes(Math.ceil(item.remainMin))} 남음` : "";
    card.append(daycareXpLine(doc, `알 · ${item.name ?? "알"}${status}`, "daycare-plan-line"));
  }
  return card;
}

function renderDaycareXp(snapshot, options = {}) {
  const doc = options.document ?? (typeof document !== "undefined" ? document : null);
  const host = doc?.getElementById("daycare-xp-body");
  if (!doc || !host) return null;
  const xpInput = doc.getElementById("daycare-adventure-xp");
  const xpText = xpInput?.value?.trim() ?? "";
  const adventureXp = parseDaycareAdventureXp(xpText || daycareDefaultAdventureXpMan);
  const favorites = new Set((snapshot?.mons ?? []).filter(mon => mon.fav && mon.level < 100).map(mon => mon.uid));
  syncDaycarePriorityUids();
  let priorityPruned = false;
  if (snapshot) for (const uid of daycarePriorityUids) {
    if (!favorites.has(uid)) {
      daycarePriorityUids.delete(uid);
      priorityPruned = true;
    }
  }
  if (priorityPruned) saveDaycarePriorityUids();
  const preferences = {adventureXp, priorities: [...daycarePriorityUids], koPerHour: options.koPerHour ?? null,
    trainingLocation: snapshot?.trainingLocation ?? null};
  const training = daycareTrainingPlan(snapshot, {...preferences, candyRatio: options.candyRatio, pending: daycarePendingPlacement});
  daycarePendingPlacement = training?.pending ?? null;
  const analysis = training?.analysis;
  if (training) options.onPreferences?.({...preferences, pending: daycarePendingPlacement});
  host.replaceChildren();
  xpInput?.setAttribute("aria-invalid", String(Boolean(xpText && !adventureXp)));
  if (xpText && !adventureXp) {
    host.append(daycareXpLine(doc, "시간당 XP를 만 단위 숫자로 입력해 주세요. 예: 800"));
  }
  if (!analysis) {
    host.append(daycareXpLine(doc, "게임 저장 데이터를 읽으면 키우미집 경험치·배치 추천을 계산해요. 포케캐치 게임 탭을 열어 주세요."));
    return null;
  }
  const regionName = daycareXpRegionNames[analysis.regionKey] ?? analysis.regionKey;
  const head = daycareXpEl(doc, "p", {class: "detail", id: "daycare-xp-status", role: "status"});
  head.textContent = `${regionName} ×${daycareXpMultiplierLabel(analysis.multiplier)} · 입소 ${analysis.usedSlots}/${analysis.openSlots}자리` +
    ` · 도우미 ${analysis.usedSupport}/${analysis.openSupport}자리 · 키우미집 Lv.${analysis.level?.lv ?? 1}`;
  host.append(head);
  const {adventure, rareCandy} = training;
  const targets = daycareFavoriteTargets(snapshot, analysis);
  host.append(renderDaycareTargetPicker(doc, targets, (uid) => {
    const wasSelected = daycarePriorityUids.has(uid);
    syncDaycarePriorityUids();
    if (wasSelected) daycarePriorityUids.delete(uid);
    else if (daycarePriorityUids.size < daycarePriorityStorageLimit) daycarePriorityUids.add(uid);
    saveDaycarePriorityUids();
    renderDaycareXp(snapshot, {...options, focusedUid: uid});
  }, analysis, rareCandy?.mon.uid));
  if (options.focusedUid != null) {
    [...host.querySelectorAll("[data-daycare-uid]")].find(node => node.dataset.daycareUid === options.focusedUid)?.focus?.({preventScroll: true});
  }

  // 1) 추천 배치
  const planCard = daycareXpEl(doc, "article", {class: "daycare-card", id: "daycare-xp-plan"});
  const hasPriority = daycarePriorityUids.size > 0;
  planCard.append(daycareXpEl(doc, "h3", {text: hasPriority ? "우선 육성 계획" : "효율순 추천 배치"}));
  const pensionStep = daycarePlanStep(doc, "키우미집");
  const planLines = adventureXp ? [] : daycareXpPlanText(analysis);
  if (adventureXp) {
    const {removed, added} = training;
    const entryCandy = new Map((analysis.entryCandy ?? []).map(hint => [hint.uid, hint]));
    for (const mon of removed) planLines.push(`빼기 · ${daycareXpMonLabel(mon)}`);
    for (const mon of added) {
      planLines.push(`넣기 · ${daycareXpMonLabel(mon)}`);
      const hint = entryCandy.get(mon.uid);
      if (hint) planLines.push(daycareEntryCandyText(hint));
    }
  }
  if (planLines.length) {
    for (const line of planLines) pensionStep.append(daycareXpLine(doc, line, line.startsWith("먹이기 · ") ? "daycare-candy-line" : "daycare-plan-line"));
  } else pensionStep.append(daycareXpLine(doc, "입소 변경 추천 없음"));
  planCard.append(pensionStep);

  const teamStep = daycarePlanStep(doc, `모험팀 ${adventure.team.length}/6`);
  for (const {mon, out} of adventure.changes) {
    teamStep.append(daycareXpLine(doc, !mon ? `빼기 · ${daycareXpMonLabel(out)}` : out
      ? `교체 · ${daycareXpMonLabel(out)} → ${daycareXpMonLabel(mon)}`
      : `빈자리 · ${daycareXpMonLabel(mon)} 넣기`, "daycare-plan-line"));
  }
  if (!adventure.changes.length) teamStep.append(daycareXpLine(doc, adventureXp ? "편성 변경 추천 없음" : "시간당 모험 XP를 입력하면 배치를 비교해요."));
  if (adventure.team.length) {
    const lineup = daycareXpEl(doc, "details", {class: "daycare-candidates"});
    lineup.append(daycareXpEl(doc, "summary", {text: "추천 모험팀 보기"}));
    lineup.append(daycareXpLine(doc, adventure.team.map(daycareXpMonLabel).join(" · ")));
    teamStep.append(lineup);
  }
  planCard.append(teamStep);

  const partnerStep = daycarePlanStep(doc, "파트너");
  if (adventure.buddy) {
    const mon = adventure.buddy;
    const action = analysis.buddy.uid === mon.uid ? "유지" : "지정";
    const eta = adventure.eta.get(mon.uid);
    partnerStep.append(daycareXpLine(doc, `${action} · ${daycareXpMonLabel(mon)}${eta == null ? "" : ` · Lv.${mon.ia}까지 약 ${daycareXpFormatHours(eta)}`}`, "daycare-plan-line"));
    const tier = daycareTier(mon.id);
    partnerStep.append(daycareXpLine(doc, `${DAYCARE_XP.tierNames[tier]} · ${daycareBuddyGoal(tier, mon.level)}마리 처치마다 보너스 XP`));
    if (analysis.buddyCandy) partnerStep.append(daycareXpLine(doc, daycareEntryCandyText(analysis.buddyCandy), "daycare-candy-line"));
  } else partnerStep.append(daycareXpLine(doc, "파트너 변경 추천 없음"));
  if (adventureXp && options.koPerHour == null) {
    partnerStep.append(daycareXpLine(doc, "파트너 보너스를 예상 시간에 반영하려면 평소 사냥하는 곳에서 ‘측정 시작’을 누르고 5분 이상 지난 뒤 ‘측정 종료’를 눌러 주세요."));
  }
  planCard.append(partnerStep);
  if (adventureXp && adventure.eta.size) {
    const comparison = daycareXpEl(doc, "details", {class:"daycare-candidates"});
    comparison.append(daycareXpEl(doc, "summary", {text:"키우미집과 모험 비교"}));
    if (Number.isFinite(options.koPerHour)) comparison.append(daycareXpLine(doc, `모험 실측 · 시간당 처치 ${daycareXpFormatXp(options.koPerHour)}회 기준`));
    for (const family of analysis.families) for (const mon of family.targets) {
      if (!adventure.eta.has(mon.uid)) continue;
      const hours = value => value == null ? "도달 시간 미확인" : daycareXpFormatHours(value);
      const {familyXp, directXp, partnerXp} = adventure.hourly.get(mon.uid);
      comparison.append(daycareXpLine(doc, `${daycareXpMonLabel(mon)} · 키우미집 ${hours(adventure.passive.get(mon.uid))} → 추천 배치 ${hours(adventure.eta.get(mon.uid))}`));
      comparison.append(daycareXpLine(doc, `현재 레벨 XP/h · 가족 ${daycareXpFormatXp(familyXp)} · 모험 ${daycareXpFormatXp(directXp)} · 파트너 +${daycareXpFormatXp(partnerXp)}`));
    }
    planCard.append(comparison);
  }
  if (hasPriority && !analysis.families.some(family => family.targets.some(mon => daycarePriorityUids.has(mon.uid)))) {
    planCard.append(daycareXpLine(doc, "선택한 개체는 현재 레벨 상한에 도달했어요."));
  }
  if (rareCandy) {
    const candyStep = daycarePlanStep(doc, "이상한사탕");
    candyStep.append(daycareXpLine(doc, `${daycareXpMonLabel(rareCandy.mon)} · 다음 레벨 ${daycareXpFormatXp(rareCandy.remaining)} XP 남음`, "daycare-candy-line"));
    planCard.append(candyStep);
  }
  planCard.append(daycareXpLine(doc, "읽기 전용 · 게임에서 직접 적용"));
  host.append(planCard);

  // 1-2) 키우미집 레벨·자리 카드 (v0.6.40)
  host.append(renderDaycareLevelCard(doc, analysis));

  // 1-3) 도우미 카드 (v0.6.40 CONFIG.PENSION.SUPPORTS 18효과)
  host.append(renderDaycareSupportCard(doc, analysis));

  // 1-4) 알 · 부화 카드 (v0.6.40)
  host.append(renderDaycareEggCard(doc, analysis));

  // 2) 가족별 카드
  if (analysis.families.length) {
    const details = daycareXpEl(doc, "details", {class: "daycare-notes"});
    details.append(daycareXpEl(doc, "summary", {text: "키우미집 계산 상세"}));
    const wrap = daycareXpEl(doc, "div", {id: "daycare-xp-families"});
    for (const family of analysis.families) {
      const afterHours = family.targets.map(target => target.afterH);
      const allHaveEta = afterHours.length > 0 && afterHours.every(Number.isFinite);
      const completion = allHaveEta
        ? `추천 배치로 모두 완료까지 약 ${daycareXpFormatHours(Math.max(...afterHours))}`
        : "추천 배치 완료 시간 미확인";
      const summaryTitle = `${family.name} 가족 · 육성 ${family.targetCount}마리 · ${completion}`;
      const card = daycareXpEl(doc, "details", {class: "daycare-family", open: true});
      card.append(daycareXpEl(doc, "summary", {text: summaryTitle}));
      const producerLabel = (mon) => {
        const bonus = analysis.support?.bonusFor?.(mon.id) ?? 0;
        return daycareXpMonLabel(mon) + (mon.shiny ? ` ×${DAYCARE_XP.shinyCandyMult}` : "") + (bonus > 0 ? ` (경험치 +${Math.round(bonus * 100)}%)` : "");
      };
      const producers = family.planProducers.length
        ? family.planProducers.map(producerLabel).join(", ")
        : "없음";
      const currentProducerText = family.currentProducers.length
        ? family.currentProducers.map(producerLabel).join(", ")
        : "없음";
      card.append(daycareXpLine(doc, `현재 입소: ${currentProducerText} · 추천 입소: ${producers}`));
      const list = daycareXpEl(doc, "ul", {class: "daycare-targets"});
      for (const target of family.targets) {
        const item = daycareXpEl(doc, "li");
        const title = daycareXpEl(doc, "strong", {
          text: `${target.shiny ? "✦ " : ""}${target.name} Lv.${target.level}★ · 랭크 ${["0", "I", "II", "III", "IV", "V"][target.rank]} · ${daycareXpPlaceNames[target.place] ?? target.place}`,
        });
        const eta = daycareXpEl(doc, "span", {
          text: `Lv.${target.ia}까지 ${target.beforeH == null ? (family.currentProducers.length ? "시간 미확인" : "입소 없음") : daycareXpFormatHours(target.beforeH)} → ${target.afterH == null ? "시간 미확인" : daycareXpFormatHours(target.afterH)}` +
            (target.savedH != null ? ` (−${daycareXpHourFormat.format(target.savedH)}h)` : ""),
        });
        const xp = daycareXpEl(doc, "span", {
          text: `적용 XP/h ${daycareXpFormatXp(target.xpBeforeH)} → ${daycareXpFormatXp(target.xpAfterH)}`,
        });
        item.append(title, eta, xp);
        const extras = [];
        if (target.candy.hint) {
          const kindName = {rare: "이상한사탕", big: "특대 경험사탕(BIG)", xl: "XL 경험사탕"}[target.candy.hint.kind] ?? target.candy.hint.kind;
          extras.push(`사탕 추천: ${kindName} (${target.candy.hint.count}개 보유 · 기준 특대 ${target.candy.hint.ratio}개)`);
        }
        if (target.candy.big && target.candy.big.savedH != null) {
          extras.push(`BIG ${target.candy.big.count}개 전량(1마리 기준) → −${daycareXpHourFormat.format(target.candy.big.savedH)}h`);
        }
        if (target.candy.rare && target.candy.rare.savedH != null) {
          extras.push(`이상한사탕 ${target.candy.rare.count}개(1마리 기준) → −${daycareXpHourFormat.format(target.candy.rare.savedH)}h`);
        }
        if (extras.length) item.append(daycareXpEl(doc, "span", {text: extras.join(" · ")}));
        list.append(item);
      }
      card.append(list);
      card.append(daycareXpLine(doc, `XP를 나눠 받는 가족 ${family.N}마리 · 시간당 합계 ${daycareXpFormatXp(family.xpAfterTotal)} XP` +
        (family.bigCandyPerHour ? ` = BIG ${daycareXpTwoFormat.format(family.bigCandyPerHour)}개(${daycareXpFormatXp(family.goldPerHour)}₽)/h 상당` : "")));
      const candidateParts = [];
      if (family.candidatesShiny.length) candidateParts.push("이로치: " + family.candidatesShiny.map(daycareXpMonLabel).join(", "));
      if (candidateParts.length) {
        const more = daycareXpEl(doc, "details", {class: "daycare-candidates"});
        more.append(daycareXpEl(doc, "summary", {text: `생산 후보 ${family.candidatesShiny.length}마리 (이로치 · Lv.100 포함)`}));
        more.append(daycareXpLine(doc, candidateParts.join(" / ")));
        card.append(more);
      }
      wrap.append(card);
    }
    details.append(wrap);
    host.append(details);
  }

  // 3) 파트너(버디)
  const buddy = analysis.buddy;
  const buddyCard = daycareXpEl(doc, "article", {class: "daycare-card", id: "daycare-xp-buddy"});
  buddyCard.append(daycareXpEl(doc, "h3", {text: "파트너(버디) — 전투 K.O. 마일스톤"}));
  if (buddy.uid && buddy.id) {
    buddyCard.append(daycareXpLine(doc, `${buddy.shiny ? "✦ " : ""}${buddy.name} Lv.${buddy.level} · ${daycareXpPlaceNames[buddy.place] ?? buddy.place} · 등급 ${buddy.tierName} (KO 목표 ${buddy.goal}마리) · 진행 ${buddy.ko}/${buddy.goal} · 남은 ${buddy.remaining}마리`, "daycare-plan-line"));
    if (buddy.active) {
      if (buddy.inTeam && adventureXp) {
        buddyCard.append(daycareXpLine(doc, `모험 시간당 XP ${daycareXpFormatXp(adventureXp)} · 입력값`));
      }
      if (buddy.familyXpH > 0) buddyCard.append(daycareXpLine(doc, `가족사탕 ${daycareXpFormatXp(buddy.familyXpH)} XP/h`));
    } else {
      buddyCard.append(daycareXpLine(doc, `파트너 효과 꺼짐 — ${buddy.notes[0] ?? "PC·모험팀에 있을 때만 동작"} (퇴소 권고 아님)`));
    }
  } else {
    buddyCard.append(daycareXpLine(doc, "저장된 파트너가 없어요. 게임 상세 카드에서 파트너를 지정하면 효율을 계산해요."));
  }
  host.append(buddyCard);

  // 4) 사탕
  const candy = analysis.candy;
  const candyCard = daycareXpEl(doc, "article", {class: "daycare-card", id: "daycare-xp-candy"});
  candyCard.append(daycareXpEl(doc, "h3", {text: "보유 사탕"}));
  candyCard.append(daycareXpLine(doc, `보유: 특대(BIG) ${candy.stock.big}개 · XL ${candy.stock.xl}개 · 이상한사탕 ${candy.stock.rare}개 · M ${candy.stock.m}개 · S ${candy.stock.s}개`, "daycare-plan-line"));
  host.append(candyCard);

  // 5) 근거 · 미확인
  const notes = daycareXpEl(doc, "details", {class: "daycare-notes", id: "daycare-xp-notes"});
  notes.append(daycareXpEl(doc, "summary", {text: "계산 상세"}));
  const noteList = daycareXpEl(doc, "ul");
  for (const text of [
    `1개당 ${regionName} 기준: BIG ${daycareXpFormatXp(candy.bigXp)} XP (${daycareXpNumberFormat.format(candy.bigPrice)}₽) · XL ${daycareXpFormatXp(candy.xlXp)} XP (${daycareXpNumberFormat.format(candy.xlPrice)}₽) · M ${daycareXpFormatXp(candy.mXp)} · S ${daycareXpFormatXp(candy.sXp)}`,
    "이상한사탕 1개로 1레벨이 올라요.",
    ...(analysis.pension.length ? ["현재 입소 · " + analysis.pension.map(daycareXpMonLabel).join(", ")] : []),
    ...(analysis.additionPlan?.length && analysis.replacementPlan ? [
      `빈자리 입소와 별개인 교체안 · ${daycareXpMonLabel(analysis.replacementPlan.occupant)} → ${daycareXpMonLabel(analysis.replacementPlan.candidate)}${analysis.replacementPlan.metamon ? " · 교체 시 알 생산 중단" : ""}`,
    ] : []),
    ...(buddy.uid && buddy.id ? [`파트너 마일스톤 1회당 ${daycareXpFormatXp(buddy.milestoneXp)} XP`] : []),
    ...(buddy.active && buddy.pcWaiting ? ["PC 대기 파트너의 KO 마일스톤 지급은 코드상 기준이며 실측 전이에요."] : []),
    "지급 공식(v0.6.40): 맡긴 자리 1개가 5분마다 정산 1회 → 같은 가족·상한 미달 수신자 N명에게 round(3·B(수신자 L)·z·(1+도우미 경험치 배율)/N) XP. z는 색다른 입소 5, 일반 1 (10→5로 변경). 받는 개체가 색다른 것은 지급량에 영향 없어요.",
    "도우미(sup:1)는 맡긴 자리와 별개인 도우미 자리(최대 2)를 써요. 도우미는 경험치를 받지 않아요. v0.6.41: 언제든 교체할 수 있고(찾던 열매는 처음부터 다시), 색다른 메타몽·부화·아기 레벨·비크티니·디안시만 4시간 고정이에요. 메타몽은 전용 자리(lay:1)에 둬요 — 도우미 자리를 쓰지 않아요. 경험치 도우미 합계는 색다른 입소 지급량에 곱하고, 타입 도우미는 입소 개체 타입이 겹칠 때만 적용돼요.",
    "키우미집 레벨 포인트: 맡긴 포켓몬 5분 사탕 1회당 +1(한 마리 시간당 12) · 나무열매 주기×4(오랭 20·복슝 60·자뭉 120) · 알 부화 +250. 문턱 60/800/2,500/6,000/13,000/25,000/44,000점에서 자리가 열려요(맡긴 4·알 4·도우미 2). 첫 실행 때 지금까지 부화한 알×500과 예전에 산 자리가 일괄 반영돼요.",
    "알 낳기는 메타몽 전용 자리에 메타몽이 있을 때(또는 색다른 메타몽이 도우미일 때) 240분(4시간)마다 1개(알 자리가 남아 있을 때). 부화 270분(4h30m), 럭키·핑복·해피너스 도우미면 210~260분. 같은 도우미로 두 알 확률 10~25%.",
    "색다른 알 확률 = 기본 1/512 → 색다른 부모 1/16 → ×루베열매(알당 ×2, 최대 4) → ×색다른 메타몽(1.05~1.30). 오프라인 상한은 8시간, 세레비 도우미가 있으면 16시간이에요.",
    "PC→키우미집 이동은 수신 인원 N을 바꾸지 않아요 (이미 수신 풀 PC+모험팀+키우미집+지하통로에 포함). 입소로 달라지는 건 생산자가 되는 것과 팀·사탕 사용에서 빠지는 것.",
    "새 입소와 교체는 이로치만 추천해요. 기존 입소 개체는 현재 경험치 계산에 반영해요.",
    "특대 사탕 추천은 입소할 개체나 추천 파트너가 Lv.40 미만이고, 특대 경험치사탕 1개로 레벨 상한 도달 시간이 0.5시간 이상 줄 때만 표시해요.",
    "입소한 이로치 사탕 ×5와 도우미 경험치 배율은 v0.6.40 코드값 그대로예요(실기기 추가 실측은 안 함).",
    "레벨 상한은 확장 teamXpCaps 표, 가족 뿌리·등급은 확장 진화/등급 데이터 기준(지역폼·특수폼 일부 미검증).",
    "입력한 모험 XP/h는 파트너와 가족 경험치를 제외한 전투 XP예요. 같은 사냥 속도를 가정하며 가족·마일스톤 XP와 다음 레벨 요구량은 레벨업할 때 다시 계산해요.",
    ...analysis.notes.filter(note => !note.includes("모험 KO/h")),
  ]) noteList.append(daycareXpEl(doc, "li", {text}));
  notes.append(noteList);
  host.append(notes);
  globalThis.daycareXpLastResult = analysis;
  return analysis;
}

function daycareXpMultiplierLabel(value) {
  return (Number(value) || 1).toFixed(2).replace(/0$/, "");
}

// 팝업에서 게임 데이터 갱신 때마다 호출. 마지막 스냅샷과 같으면 다시 그리지 않는다.
let daycareXpLastSignature = null;
function renderDaycareXpFromGame(game, options = {}) {
  const snapshot = game?.daycare ?? null;
  const signature = snapshot ? JSON.stringify([snapshot.mons?.length, snapshot.pension?.length, snapshot.link, snapshot.badges, snapshot.badgeList, snapshot.team,
    snapshot.mons?.map((m) => [m.uid, m.level, m.xp, m.rank, m.fav, m.shiny, m.place]).join(";"),
    snapshot.openSlots, snapshot.openSupport, snapshot.openEggs, snapshot.pts, snapshot.unlocked,
    snapshot.eggs?.map((egg) => [egg.uid, egg.hatchAt]).join(";"),
    snapshot.items, snapshot.buddy, snapshot.pension?.map((p) => [p.uid, p.candy, p.sup, p.lay, p.at, p.hold]).join(";"),
    document.getElementById("daycare-adventure-xp")?.value ?? "", options.candyRatio ?? "", options.koPerHour ?? null]) : "null";
  if (signature === daycareXpLastSignature && !options.force) return globalThis.daycareXpLastResult ?? null;
  daycareXpLastSignature = signature;
  return renderDaycareXp(snapshot, options);
}
function resetDaycareXpRender() {
  daycareXpLastSignature = null;
}
