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

function daycareXpPlanText(analysis) {
  if (analysis.additionPlan?.length) {
    return analysis.additionPlan.map((plan) => {
      const names = plan.added.map((mon) => `${daycareXpMonLabel(mon)}${mon.level >= 100 ? " (상한 생산자)" : ""}${mon.fav ? " ★" : ""}`).join(" + ");
      return `넣기 · ${names} (${plan.familyName} 가족)`;
    });
  }
  if (analysis.replacementPlan) {
    const {occupant, candidate, familyName, metamon} = analysis.replacementPlan;
    return [`교체 · ${daycareXpMonLabel(occupant)} 자리 → ${daycareXpMonLabel(candidate)} (${familyName} 가족)` +
      (metamon ? " · 메타몽은 알 생산 전용이라 교체 시 알 생산이 멈춰요" : "")];
  }
  return [];
}

function parseDaycareAdventureXp(value) {
  const amount = Math.round(Number(value) * 10000);
  return Number.isSafeInteger(amount) && amount > 0 ? amount : null;
}

const daycarePriorityUids = new Set();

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

function renderDaycareTargetPicker(doc, targets, onToggle) {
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
    const tile = daycareXpEl(doc, "button", {class: "daycare-target-tile dex-card", type: "button",
      "aria-pressed": String(daycarePriorityUids.has(mon.uid)), "data-daycare-uid": mon.uid, "data-rarity": rarity});
    const body = daycareXpEl(doc, "span", {class: "dex-card-name"});
    const icons = daycareXpEl(doc, "span", {class: "dex-card-icons"});
    const icon = globalThis.pokemonIcons?.icon(mon.id, mon.shiny);
    if (icon) icons.append(icon);
    body.append(icons,
      daycareXpEl(doc, "small", {class: "dex-card-number", text: "No." + String(daycareBaseId(mon.id)).padStart(3, "0")}),
      daycareXpEl(doc, "strong", {class: "dex-card-label", text: (mon.shiny ? "✦ " : "") + name}));
    tile.append(body, daycareXpEl(doc, "small", {class: "dex-card-details", text: `Lv.${mon.level} · ${daycareXpPlaceNames[mon.place] ?? mon.place}`}));
    tile.addEventListener("click", () => onToggle(mon.uid));
    list.append(tile);
  }
  section.append(list);
  return section;
}

function daycareAdventureRemaining(target, regionKey) {
  let remaining = -target.xp;
  for (let level = target.level; level < target.ia; level++) remaining += daycareXpToNext(level, regionKey, target.rank);
  return Math.max(0, remaining);
}

function daycareAdventurePlan(snapshot, analysis, priorityUids, adventureXp) {
  const assigned = new Set(analysis.families.flatMap(family => family.planProducers.map(mon => mon.uid)));
  const byUid = new Map(snapshot.mons.map(mon => [mon.uid, {...mon, name: daycareDisplayName(mon.id)}]));
  const current = (snapshot.team ?? []).map(uid => byUid.get(uid)).filter(mon => mon?.place === "team");
  const team = current.filter(mon => !assigned.has(mon.uid));
  const activeSide = analysis.link?.side ?? "all";
  const targets = analysis.families.flatMap(family => family.targets)
    .filter(mon => (mon.place === "pc" || mon.place === "team") && !assigned.has(mon.uid) &&
      byUid.has(mon.uid) && daycareSideFor(byUid.get(mon.uid).reg, analysis.link) === activeSide)
    .map(mon => ({...mon, remaining: daycareAdventureRemaining(mon, analysis.regionKey)}))
    .filter(mon => priorityUids.size ? priorityUids.has(mon.uid) : !adventureXp || mon.afterH == null || mon.remaining / adventureXp < mon.afterH)
    .sort((a, b) => Number(a.afterH != null) - Number(b.afterH != null) ||
      a.remaining - b.remaining || Number(b.place === "team") - Number(a.place === "team") || a.uid.localeCompare(b.uid));
  const targetUids = new Set(targets.map(mon => mon.uid));
  const changes = [];
  const trainees = [];
  for (const mon of targets) {
    if (team.some(member => member.uid === mon.uid)) {
      trainees.push(mon);
      continue;
    }
    const compatible = (member) => typeof expeditionCompatible === "function"
      ? expeditionCompatible(mon, member) : daycareBaseId(mon.id) !== daycareBaseId(member.id);
    if (team.length < 6 && team.every(compatible)) {
      team.push(mon);
      changes.push({mon, out: null});
      trainees.push(mon);
      continue;
    }
    // Keep the lead and the other trainees. Replace an unselected rear slot.
    const slot = team.findLastIndex((member, index) => index > 0 && !targetUids.has(member.uid) &&
      team.every((other, otherIndex) => index === otherIndex || compatible(other)));
    if (slot < 0) continue;
    changes.push({mon, out: team[slot]});
    team[slot] = mon;
    trainees.push(mon);
  }
  return {team, trainees, changes, buddy: trainees[0] ?? null};
}

function daycarePlanStep(doc, title) {
  const section = daycareXpEl(doc, "section", {class: "daycare-plan-step"});
  section.append(daycareXpEl(doc, "h4", {text: title}));
  return section;
}

function renderDaycareXp(snapshot, options = {}) {
  const doc = options.document ?? (typeof document !== "undefined" ? document : null);
  const host = doc?.getElementById("daycare-xp-body");
  if (!doc || !host) return null;
  const xpInput = doc.getElementById("daycare-adventure-xp");
  const xpText = xpInput?.value?.trim() ?? "";
  const adventureXp = parseDaycareAdventureXp(xpText);
  const favorites = new Set((snapshot?.mons ?? []).filter(mon => mon.fav && mon.level < 100).map(mon => mon.uid));
  if (snapshot) for (const uid of daycarePriorityUids) {
    if (!favorites.has(uid)) daycarePriorityUids.delete(uid);
  }
  const analysis = daycareAnalyze(snapshot, {candyRatio: options.candyRatio ?? 5, priorityUids: daycarePriorityUids});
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
  head.textContent = `${regionName} ×${daycareXpMultiplierLabel(analysis.multiplier)} · 입소 ${analysis.usedSlots}/${analysis.openSlots}자리`;
  host.append(head);
  const targets = daycareFavoriteTargets(snapshot, analysis);
  host.append(renderDaycareTargetPicker(doc, targets, (uid) => {
    if (daycarePriorityUids.has(uid)) daycarePriorityUids.delete(uid);
    else daycarePriorityUids.add(uid);
    renderDaycareXp(snapshot, {...options, focusedUid: uid});
  }));
  if (options.focusedUid != null) {
    [...host.querySelectorAll("[data-daycare-uid]")].find(node => node.dataset.daycareUid === options.focusedUid)?.focus?.({preventScroll: true});
  }

  // 1) 추천 배치
  const planCard = daycareXpEl(doc, "article", {class: "daycare-card", id: "daycare-xp-plan"});
  const hasPriority = daycarePriorityUids.size > 0;
  planCard.append(daycareXpEl(doc, "h3", {text: hasPriority ? "우선 육성 계획" : "효율순 추천 배치"}));
  const pensionStep = daycarePlanStep(doc, "키우미집");
  const planLines = daycareXpPlanText(analysis);
  if (planLines.length) {
    for (const line of planLines) pensionStep.append(daycareXpLine(doc, line, "daycare-plan-line"));
  } else pensionStep.append(daycareXpLine(doc, "입소 변경 추천 없음"));
  planCard.append(pensionStep);

  const adventure = daycareAdventurePlan(snapshot, analysis, daycarePriorityUids, adventureXp);
  const teamStep = daycarePlanStep(doc, `모험팀 ${adventure.team.length}/6`);
  for (const {mon, out} of adventure.changes) {
    teamStep.append(daycareXpLine(doc, out
      ? `교체 · ${daycareXpMonLabel(out)} → ${daycareXpMonLabel(mon)}`
      : `빈자리 · ${daycareXpMonLabel(mon)} 넣기`, "daycare-plan-line"));
  }
  if (!adventure.changes.length) teamStep.append(daycareXpLine(doc, "편성 변경 추천 없음"));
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
    const eta = adventureXp ? ` · Lv.${mon.ia}까지 약 ${daycareXpFormatHours(mon.remaining / adventureXp)}` : "";
    partnerStep.append(daycareXpLine(doc, `${action} · ${daycareXpMonLabel(mon)}${eta}`, "daycare-plan-line"));
  } else partnerStep.append(daycareXpLine(doc, "파트너 변경 추천 없음"));
  planCard.append(partnerStep);
  if (hasPriority && !analysis.families.some(family => family.targets.some(mon => daycarePriorityUids.has(mon.uid)))) {
    planCard.append(daycareXpLine(doc, "선택한 개체는 현재 레벨 상한에 도달했어요."));
  }
  planCard.append(daycareXpLine(doc, "읽기 전용 · 게임에서 직접 적용"));
  host.append(planCard);

  // 2) 가족별 카드
  if (analysis.families.length) {
    const details = daycareXpEl(doc, "details", {class: "daycare-notes"});
    details.append(daycareXpEl(doc, "summary", {text: "육성 계산 상세"}));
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
      const producers = family.planProducers.length
        ? family.planProducers.map((mon) => daycareXpMonLabel(mon) + (mon.shiny ? " ×10" : "")).join(", ")
        : "없음";
      const currentProducerText = family.currentProducers.length
        ? family.currentProducers.map((mon) => daycareXpMonLabel(mon) + (mon.shiny ? " ×10" : "")).join(", ")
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
        if (adventureXp) {
          const hours = daycareAdventureRemaining(target, analysis.regionKey) / adventureXp;
          item.append(daycareXpEl(doc, "span", {
            text: `모험 Lv.${target.ia}까지 약 ${daycareXpFormatHours(hours)} · 입력값 기준`,
          }));
        }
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
    "지급 공식: 입소 슬롯 1개가 5분마다 정산 1회 → 같은 가족·상한 미달 수신자 N명에게 round(3·B(수신자 L)·z/N) XP. z는 입소 개체가 이로치일 때 10 (이벤트 횟수는 그대로, 받는 개체가 이로치여도 ×10 없음).",
    "PC→키우미집 이동은 수신 인원 N을 바꾸지 않아요 (이미 수신 풀 PC+모험팀+키우미집+지하통로에 포함). 입소로 달라지는 건 생산자가 되는 것과 팀·사탕 사용에서 빠지는 것.",
    "새 입소와 교체는 이로치만 추천해요. 기존 입소 개체는 현재 경험치 계산에 반영해요.",
    "Lv.100 생산·수신은 사용자 실전 관찰(정성 확인)이며, 이로치 ×10 수치까지 독립 실측한 것은 아니에요.",
    "레벨 상한은 확장 teamXpCaps 표, 가족 뿌리·등급은 확장 진화/등급 데이터 기준(지역폼·특수폼 일부 미검증).",
    "모험 예상 시간은 대상 한 마리에 입력한 XP/h가 계속 적용된다는 가정이에요. 전투에서 이미 얻은 XP에 파트너 마일스톤을 다시 더하지 않아요.",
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
  const signature = snapshot ? JSON.stringify([snapshot.mons?.length, snapshot.pension?.length, snapshot.link, snapshot.badges, snapshot.team,
    snapshot.mons?.map((m) => [m.uid, m.level, m.xp, m.rank, m.fav, m.shiny, m.place]).join(";"), snapshot.openSlots, snapshot.unlocked,
    snapshot.items, snapshot.buddy, snapshot.pension?.map((p) => [p.uid, p.candy]).join(";"),
    document.getElementById("daycare-adventure-xp")?.value ?? "", options.candyRatio ?? ""]) : "null";
  if (signature === daycareXpLastSignature && !options.force) return globalThis.daycareXpLastResult ?? null;
  daycareXpLastSignature = signature;
  return renderDaycareXp(snapshot, options);
}
function resetDaycareXpRender() {
  daycareXpLastSignature = null;
}
