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
  const input = String(value ?? "").trim().normalize("NFKC");
  const match = /^(\d+(?:\.\d+)?|\d{1,3}(?:,\d{3})+)(?:\s*(만|억))?$/.exec(input);
  if (!match) return null;
  const amount = Number(match[1].replaceAll(",", "")) * (match[2] === "만" ? 10000 : match[2] === "억" ? 100000000 : 1);
  return Number.isSafeInteger(amount) && amount > 0 ? amount : null;
}

const daycarePriorityFamilies = new Set();

function daycareFavoriteFamilies(snapshot, analysis) {
  const families = new Map();
  for (const mon of snapshot.mons) {
    if (!mon.fav || mon.level >= 100) continue;
    const family = daycareFamilyRoot(mon.id);
    if (!families.has(family)) families.set(family, {family, members: [], gain: 0});
  }
  for (const mon of snapshot.mons) {
    families.get(daycareFamilyRoot(mon.id))?.members.push(mon);
  }
  for (const result of analysis?.families ?? []) {
    const group = families.get(result.family);
    if (group) group.gain = Math.max(group.gain, result.slotGain ?? 0, result.baseValue - result.planValue);
  }
  for (const group of families.values()) {
    group.members.sort((a, b) => Number(b.fav && b.level < 100) - Number(a.fav && a.level < 100)
      || a.id - b.id || b.level - a.level || a.uid.localeCompare(b.uid));
  }
  return [...families.values()].sort((a, b) => Number(daycarePriorityFamilies.has(b.family)) - Number(daycarePriorityFamilies.has(a.family))
    || b.gain - a.gain || a.family - b.family);
}

function renderDaycareFamilyPicker(doc, groups, onToggle) {
  const section = daycareXpEl(doc, "section", {id: "daycare-family-picker"});
  section.append(daycareXpEl(doc, "h3", {text: "즐겨찾기 육성 가족"}));
  if (!groups.length) {
    section.append(daycareXpLine(doc, "Lv.100 미만인 즐겨찾기 포켓몬이 없어요."));
    return section;
  }
  section.append(daycareXpLine(doc, "가족을 누르면 우선 육성으로 지정돼요. 선택이 없으면 키우미집 배치 효율순으로 표시해요."));
  for (const {family, members} of groups) {
    const active = daycarePriorityFamilies.has(family);
    const button = daycareXpEl(doc, "button", {class: "daycare-family-choice", type: "button",
      "aria-pressed": String(active), "data-daycare-family": family});
    const title = daycareXpEl(doc, "span", {class: "daycare-family-choice-title"});
    title.append(daycareXpEl(doc, "strong", {text: daycareDisplayName(family) + " 가족"}));
    if (active) title.append(daycareXpEl(doc, "span", {text: "우선 육성"}));
    button.append(title);
    const grid = daycareXpEl(doc, "span", {class: "daycare-family-members"});
    for (const mon of members) {
      const tile = daycareXpEl(doc, "span", {class: "daycare-family-mon", "data-daycare-favorite": String(mon.fav && mon.level < 100)});
      const icon = globalThis.pokemonIcons?.icon(mon.id, mon.shiny);
      if (icon) tile.append(icon);
      tile.append(daycareXpEl(doc, "strong", {text: (mon.fav ? "★ " : "") + daycareDisplayName(mon.id)}));
      tile.append(daycareXpEl(doc, "small", {text: (mon.shiny ? "✦ " : "") + "Lv." + mon.level}));
      grid.append(tile);
    }
    button.append(grid);
    button.addEventListener("click", () => onToggle(family));
    section.append(button);
  }
  return section;
}

function daycarePriorityAdventureTarget(analysis) {
  const assigned = new Set(analysis.families.flatMap(family => family.planProducers.map(mon => mon.uid)));
  return analysis.families
    .filter(family => daycarePriorityFamilies.has(family.family))
    .flatMap(family => family.targets)
    .filter(mon => (mon.place === "pc" || mon.place === "team") && !assigned.has(mon.uid))
    .sort((a, b) => (b.afterH ?? Infinity) - (a.afterH ?? Infinity)
      || Number(b.place === "team") - Number(a.place === "team") || b.level - a.level)[0] ?? null;
}

function renderDaycareXp(snapshot, options = {}) {
  const doc = options.document ?? (typeof document !== "undefined" ? document : null);
  const host = doc?.getElementById("daycare-xp-body");
  if (!doc || !host) return null;
  const xpInput = doc.getElementById("daycare-adventure-xp");
  const xpText = xpInput?.value?.trim() ?? "";
  const adventureXp = parseDaycareAdventureXp(xpText);
  const visibleFamilies = new Set((snapshot?.mons ?? []).filter(mon => mon.fav && mon.level < 100).map(mon => daycareFamilyRoot(mon.id)));
  if (snapshot) for (const family of daycarePriorityFamilies) {
    if (!visibleFamilies.has(family)) daycarePriorityFamilies.delete(family);
  }
  const analysis = daycareAnalyze(snapshot, {candyRatio: options.candyRatio ?? 5, priorityFamilies: daycarePriorityFamilies});
  host.replaceChildren();
  xpInput?.setAttribute("aria-invalid", String(Boolean(xpText && !adventureXp)));
  if (xpText && !adventureXp) {
    host.append(daycareXpLine(doc, "시간당 XP를 800만 또는 8,000,000처럼 입력해 주세요."));
  }
  if (!analysis) {
    host.append(daycareXpLine(doc, "게임 저장 데이터를 읽으면 키우미집 경험치·배치 추천을 계산해요. 포케캐치 게임 탭을 열어 주세요."));
    return null;
  }
  const regionName = daycareXpRegionNames[analysis.regionKey] ?? analysis.regionKey;
  const head = daycareXpEl(doc, "p", {class: "detail", id: "daycare-xp-status", role: "status"});
  head.textContent = `${regionName} ×${daycareXpMultiplierLabel(analysis.multiplier)} · 입소 ${analysis.usedSlots}/${analysis.openSlots}자리` +
    ` (빈 자리 ${analysis.freeSlots}) · 즐겨찾기 육성 대상 ${analysis.targetsCount}마리 · 가족 ${analysis.families.length}개` +
    (analysis.link ? ` · 링크 모드(${daycareXpRegionNames[analysis.link.from] ?? analysis.link.from ?? "?"}→${daycareXpRegionNames[analysis.link.to] ?? analysis.link.to} 분리)` : "");
  host.append(head);
  const groups = daycareFavoriteFamilies(snapshot, analysis);
  host.append(renderDaycareFamilyPicker(doc, groups, (family) => {
    if (daycarePriorityFamilies.has(family)) daycarePriorityFamilies.delete(family);
    else daycarePriorityFamilies.add(family);
    renderDaycareXp(snapshot, {...options, focusedFamily: family});
  }));
  if (options.focusedFamily != null) {
    host.querySelector(`[data-daycare-family="${options.focusedFamily}"]`)?.focus?.({preventScroll: true});
  }

  // 1) 추천 배치
  const planCard = daycareXpEl(doc, "article", {class: "daycare-card", id: "daycare-xp-plan"});
  const hasPriority = daycarePriorityFamilies.size > 0;
  planCard.append(daycareXpEl(doc, "h3", {text: hasPriority ? "우선 육성 계획" : "효율순 추천 배치"}));
  const planLines = daycareXpPlanText(analysis);
  if (planLines.length) for (const line of planLines) planCard.append(daycareXpLine(doc, line, "daycare-plan-line"));
  else planCard.append(daycareXpLine(doc, analysis.targetsCount ? "현재 배치가 최선 — 바꿀 필요 없어요." : "즐겨찾기(★)한 상한 미달 개체가 없어 배치 최적화를 건너뛰었어요."));
  if (analysis.additionPlan?.length && analysis.replacementPlan) {
    planCard.append(daycareXpLine(doc, `빈 자리 외 교체안: ${daycareXpMonLabel(analysis.replacementPlan.occupant)} → ${daycareXpMonLabel(analysis.replacementPlan.candidate)} (${analysis.replacementPlan.familyName} 가족)${analysis.replacementPlan.metamon ? " · 메타몽 교체 시 알 생산 중단" : ""}`));
  }
  if (analysis.pension.length) {
    planCard.append(daycareXpLine(doc, "현재 입소: " + analysis.pension.map((mon) =>
      `${mon.ditto ? "메타몽(생산 제외 · 알 전용)" : daycareXpMonLabel(mon) + (mon.z > 1 ? " ×10" : "") + (mon.level >= mon.ia ? " · 상한 생산자" : "")}`).join(", ")));
  }
  if (hasPriority) {
    const target = daycarePriorityAdventureTarget(analysis);
    if (target) {
      const name = daycareXpMonLabel(target);
      planCard.append(daycareXpLine(doc, target.place === "team" ? `모험팀 유지 · ${name}` : `모험팀에 넣기 · ${name}`, "daycare-plan-line"));
      planCard.append(daycareXpLine(doc, analysis.buddy.uid === target.uid ? `파트너 유지 · ${name}` : `파트너 지정 · ${name}`));
    }
    if (!analysis.families.some(family => daycarePriorityFamilies.has(family.family))) {
      planCard.append(daycareXpLine(doc, "선택한 가족은 현재 레벨 상한에 도달했어요. 진행도를 올린 뒤 다시 계산할 수 있어요."));
    }
  }
  planCard.append(daycareXpLine(doc, "읽기 전용 — 입소·퇴소·교체·사탕·파트너·모험팀을 자동으로 바꾸지 않아요."));
  host.append(planCard);

  // 2) 가족별 카드
  if (analysis.families.length) {
    const wrap = daycareXpEl(doc, "div", {id: "daycare-xp-families"});
    const groupOrder = new Map(groups.map((group, index) => [group.family, index]));
    for (const family of [...analysis.families].sort((a, b) => groupOrder.get(a.family) - groupOrder.get(b.family))) {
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
          let remaining = -target.xp;
          for (let level = target.level; level < target.ia; level++) {
            remaining += daycareXpToNext(level, analysis.regionKey, target.rank);
          }
          const hours = Math.max(0, remaining) / adventureXp;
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
      if (family.candidatesNormal.length) candidateParts.push("일반: " + family.candidatesNormal.map(daycareXpMonLabel).join(", "));
      if (candidateParts.length) {
        const more = daycareXpEl(doc, "details", {class: "daycare-candidates"});
        more.append(daycareXpEl(doc, "summary", {text: `생산 후보 ${family.candidatesShiny.length + family.candidatesNormal.length}마리 (Lv.100 포함 · 즐겨찾기 무관)`}));
        more.append(daycareXpLine(doc, candidateParts.join(" / ")));
        card.append(more);
      }
      wrap.append(card);
    }
    host.append(wrap);
  }

  // 3) 파트너(버디)
  const buddy = analysis.buddy;
  const buddyCard = daycareXpEl(doc, "article", {class: "daycare-card", id: "daycare-xp-buddy"});
  buddyCard.append(daycareXpEl(doc, "h3", {text: "파트너(버디) — 전투 K.O. 마일스톤"}));
  if (buddy.uid && buddy.id) {
    buddyCard.append(daycareXpLine(doc, `${buddy.shiny ? "✦ " : ""}${buddy.name} Lv.${buddy.level} · ${daycareXpPlaceNames[buddy.place] ?? buddy.place} · 등급 ${buddy.tierName} (KO 목표 ${buddy.goal}마리) · 진행 ${buddy.ko}/${buddy.goal} · 남은 ${buddy.remaining}마리`, "daycare-plan-line"));
    buddyCard.append(daycareXpLine(doc, `마일스톤 1회 = ${daycareXpFormatXp(buddy.milestoneXp)} XP (3·B(L) = 일반 입소 1자리 5분 정산 1회분과 같은 양 · 이로치·랭크·지역 보정 없음)`));
    if (buddy.active) {
      if (buddy.inTeam && adventureXp) {
        buddyCard.append(daycareXpLine(doc, `모험 시간당 XP ${daycareXpFormatXp(adventureXp)} · 입력값`));
      }
      buddyCard.append(daycareXpLine(doc, `가족사탕 ${daycareXpFormatXp(buddy.familyXpH)} XP/h`));
      if (buddy.pcWaiting) buddyCard.append(daycareXpLine(doc, "코드상 기준 · 실측 미확인: PC 대기 파트너의 KO 마일스톤 지급"));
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
  candyCard.append(daycareXpEl(doc, "h3", {text: "사탕 환산·보유"}));
  candyCard.append(daycareXpLine(doc, `보유: 특대(BIG) ${candy.stock.big}개 · XL ${candy.stock.xl}개 · 이상한사탕 ${candy.stock.rare}개 · M ${candy.stock.m}개 · S ${candy.stock.s}개`, "daycare-plan-line"));
  candyCard.append(daycareXpLine(doc, `1개당 ${regionName} 기준: BIG ${daycareXpFormatXp(candy.bigXp)} XP (${daycareXpNumberFormat.format(candy.bigPrice)}₽) · XL ${daycareXpFormatXp(candy.xlXp)} XP (${daycareXpNumberFormat.format(candy.xlPrice)}₽) · M ${daycareXpFormatXp(candy.mXp)} · S ${daycareXpFormatXp(candy.sXp)}`));
  candyCard.append(daycareXpLine(doc, "게임의 이상한사탕은 XP 고정량이 아니라 정확히 1레벨업이에요. 확장의 '4,050,000 XP 기준'은 5×BIG 휴리스틱(게임 수치 아님)이라 여기서는 대상 레벨의 요구량(Gt)으로 계산해요."));
  host.append(candyCard);

  // 5) 근거 · 미확인
  const notes = daycareXpEl(doc, "details", {class: "daycare-notes", id: "daycare-xp-notes"});
  notes.append(daycareXpEl(doc, "summary", {text: "근거 · 코드상 기준 / 실측 미확인"}));
  const noteList = daycareXpEl(doc, "ul");
  for (const text of [
    "지급 공식: 입소 슬롯 1개가 5분마다 정산 1회 → 같은 가족·상한 미달 수신자 N명에게 round(3·B(수신자 L)·z/N) XP. z는 입소 개체가 이로치일 때 10 (이벤트 횟수는 그대로, 받는 개체가 이로치여도 ×10 없음).",
    "PC→키우미집 이동은 수신 인원 N을 바꾸지 않아요 (이미 수신 풀 PC+모험팀+키우미집+지하통로에 포함). 입소로 달라지는 건 생산자가 되는 것과 팀·사탕 사용에서 빠지는 것.",
    "Lv.100(상한) 개체도 생산 후보에서 제외하지 않으며, 상한 생산자는 수신 풀에서 빠져 N을 줄여 유리해요. 자동 퇴소를 권하지 않아요.",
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
