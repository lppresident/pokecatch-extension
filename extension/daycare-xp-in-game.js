"use strict";

// 키우미집 화면 게임 내 추천 표시 (읽기 전용 · 설정 '키우미집 배치 추천'을 켰을 때만 동작).
// - #pen-grid .pc-cell[data-uid] 중 추천 생산 후보에 테두리 + 한 줄 이유 배지
// - #pen-sum 아래에 요약 한 줄 (추천 배치 / 현재 유지 / 즐겨찾기 없음)
// 게임 저장·DOM 조작 없음(표시용 속성·배지·요약만). Lv.100 알림을 퇴소 권고로 바꾸지 않는다.
function watchDaycareXpRecommendation(doc) {
  const marker = "data-pkc-daycare";
  const style = doc.createElement("style");
  style.textContent = `
    #pen-grid .pc-cell[data-pkc-daycare="recommended"] { outline: 3px solid #e5b356 !important; outline-offset: -3px !important; }
    #pen-grid .pc-cell[data-pkc-daycare="keep"] { outline: 2px dashed #73d9cb !important; outline-offset: -2px !important; }
    [data-pkc-daycare-reason] {
      position: absolute; left: 0; right: 0; bottom: 0; z-index: 2; box-sizing: border-box;
      padding: 1px 2px; border-radius: 0 0 4px 4px; background: rgba(20, 24, 39, .88); color: #ffd187;
      font: 700 8.5px/1.15 system-ui, sans-serif; text-align: center; letter-spacing: -.02em;
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis; pointer-events: none;
    }
    [data-pkc-daycare-summary] {
      margin: 4px 0 2px; padding: 4px 7px; border: 1px solid #4e6684; border-radius: 7px;
      background: rgba(20, 24, 39, .85); color: #ffd187; font: 600 10.5px/1.35 system-ui, sans-serif;
      overflow-wrap: anywhere;
    }
    [data-pkc-daycare-summary] small { display: block; color: #b7c6df; font-weight: 500; font-size: 9px; margin-top: 1px; }
  `;
  doc.head.append(style);
  let lastRaw = null, lastResult = null, stopped = false;
  const marks = new Map();      // cell -> overlay state
  const keep = new Set();
  let summary = null;

  function readResult() {
    let raw;
    try { raw = localStorage.getItem("gachamon-save-v1"); } catch { return null; }
    if (!raw) return null;
    if (raw === lastRaw) return lastResult;
    lastRaw = raw;
    try {
      const save = JSON.parse(raw);
      const snapshot = daycareSnapshotFromSave(save);
      lastResult = daycareAnalyze(snapshot, {koPerHour: 300});
    } catch { lastResult = null; }
    return lastResult;
  }

  function removeMark(cell, {reason, originalTitle, addedTitle}) {
    cell.removeAttribute(marker);
    if (cell.title === addedTitle) cell.title = originalTitle;
    cell.removeAttribute("data-pkc-daycare-title");
    reason.remove();
    marks.delete(cell);
  }

  function clearMarks() {
    for (const [cell, mark] of marks) removeMark(cell, mark);
    marks.clear();
    for (const cell of keep) cell.removeAttribute(marker);
    keep.clear();
    summary?.remove();
    summary = null;
  }

  function draw() {
    if (stopped) return;
    const screen = doc.querySelector("#screen-pension.active");
    if (!screen || doc.hidden) { clearMarks(); return; }
    const result = readResult();
    if (!result) { clearMarks(); return; }
    const reasons = new Map();     // uid -> text
    const keeps = new Set();
    for (const plan of result.additionPlan ?? []) {
      for (const mon of plan.added) {
        reasons.set(mon.uid, `${mon.shiny ? "✦ " : ""}생산 추천 · ${plan.familyName} 가족 ${plan.label}`);
      }
    }
    if (!reasons.size && result.replacementPlan) {
      const {candidate, familyName, label} = result.replacementPlan;
      reasons.set(candidate.uid, `${candidate.shiny ? "✦ " : ""}교체 추천 · ${familyName} 가족 ${label}`);
    }
    // Lv.100(상한) 생산자는 "유지" 표시만 — 퇴소 권고 표시는 만들지 않는다.
    for (const mon of result.pension ?? []) {
      if (mon.level >= mon.ia && !mon.ditto) keeps.add(mon.uid);
    }
    const cells = [...doc.querySelectorAll("#pen-grid .pc-cell[data-uid]")];
    const visible = new Set(cells);
    for (const [cell, mark] of marks) {
      if (!visible.has(cell) || !reasons.has(cell.dataset.uid)) removeMark(cell, mark);
    }
    for (const cell of keep) {
      const uid = cell.dataset.uid;
      if (!visible.has(cell) || !keeps.has(uid) || reasons.has(uid)) {
        cell.removeAttribute(marker);
        keep.delete(cell);
      }
    }
    for (const cell of cells) {
      const uid = cell.dataset.uid;
      const reasonText = reasons.get(uid);
      if (reasonText) {
        let mark = marks.get(cell);
        if (!mark) {
          const reason = doc.createElement("span");
          reason.setAttribute("data-pkc-daycare-reason", "");
          cell.append(reason);
          mark = {reason, originalTitle: cell.title ?? "", addedTitle: null};
          marks.set(cell, mark);
        }
        if (cell.getAttribute(marker) !== "recommended") cell.setAttribute(marker, "recommended");
        if (mark.reason.textContent !== reasonText) mark.reason.textContent = reasonText;
        const title = `키우미집 추천: ${reasonText} · 코드상 기준(실측 일부 미확인)`;
        if (mark.addedTitle !== title) {
          cell.setAttribute("data-pkc-daycare-title", title);
          cell.title = title;
          mark.addedTitle = title;
        }
      } else if (keeps.has(uid)) {
        if (cell.getAttribute(marker) !== "keep") cell.setAttribute(marker, "keep");
        keep.add(cell);
      }
    }

    // 요약 한 줄 (#pen-sum 아래)
    const anchor = doc.querySelector("#pen-sum");
    if (anchor?.parentElement) {
      if (!summary || !summary.parentElement) {
        summary = doc.createElement("div");
        summary.setAttribute("data-pkc-daycare-summary", "");
        anchor.after(summary);
      }
      let mainText, subText;
      if (result.additionPlan?.length) {
        mainText = "키우미집 추천: " + result.additionPlan.map((plan) =>
          `${plan.added.map((mon) => `${mon.shiny ? "✦ " : ""}${mon.name} Lv.${mon.level}`).join(" + ")} → ${plan.familyName} 가족 ${plan.label}`).join(" · ");
        subText = `빈 자리 ${result.freeSlots}칸 · 즐겨찾기 대상 ${result.targetsCount}마리 · 입소 ${result.usedSlots}/${result.openSlots}`;
      } else if (result.replacementPlan) {
        const rep = result.replacementPlan;
        mainText = `키우미집 교체 추천: ${rep.occupant.name} 자리 → ${rep.candidate.shiny ? "✦ " : ""}${rep.candidate.name} (${rep.familyName} 가족 ${rep.label})` +
          (rep.metamon ? " · 메타몽 교체 시 알 생산 중단" : "");
        subText = `즐겨찾기 대상 ${result.targetsCount}마리 · 입소 ${result.usedSlots}/${result.openSlots}`;
      } else if (!result.targetsCount) {
        mainText = "키우미집 추천: 즐겨찾기(★)한 상한 미달 개체가 없어요.";
        subText = "게임에서 육성 대상에 ★를 켜면 가족별 배치 추천을 표시해요.";
      } else {
        mainText = "키우미집 추천: 현재 배치가 최선 — 바꿀 필요 없어요.";
        subText = `즐겨찾기 대상 ${result.targetsCount}마리 · 입소 ${result.usedSlots}/${result.openSlots}`;
      }
      const sub = subText + "\nLv.100 생산자도 그대로 생산 · 코드상 기준(실측 일부 미확인)";
      let small = summary.querySelector("small");
      if (!small) {
        summary.textContent = "";
        small = doc.createElement("small");
        summary.append(doc.createTextNode ? doc.createTextNode(mainText) : mainText, small);
      }
      if (summary.firstChild?.textContent !== mainText) summary.firstChild.textContent = mainText;
      if (small.textContent !== sub) small.textContent = sub;
    }
  }

  const timer = setInterval(draw, 1200);
  doc.addEventListener("visibilitychange", draw);
  draw();
  return () => {
    stopped = true;
    clearInterval(timer);
    doc.removeEventListener?.("visibilitychange", draw);
    clearMarks();
    style.remove();
  };
}
