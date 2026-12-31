"use strict";

// 키우미집 입소 추천 대상은 금색, 교체로 빠지는 입소 개체는 빨간 테두리로 표시한다.
function watchDaycareXpRecommendation(doc, getCandyRatio = () => 5, getPreferences = () => ({})) {
  const marker = "data-pkc-daycare";
  const candyMarker = "data-pkc-daycare-candy";
  const style = doc.createElement("style");
  style.textContent = `
    #pen-grid .pc-cell[data-pkc-daycare="recommended"],
    #pc-grid:not([data-pkc-pc-taste-border]) .pc-cell[data-pkc-daycare="recommended"],
    .slot[data-pkc-daycare="recommended"] {
      outline: 2px solid #e9b94f !important;
      outline-offset: -2px;
      box-shadow: inset 0 0 0 1px #fff0b2 !important;
    }
    .slot[data-pkc-daycare="replace"],
    #pen-grid .pc-cell[data-pkc-daycare="replace"],
    #pen-res .pen-guest[data-pkc-daycare="replace"],
    #pen-sup .pen-guest[data-pkc-daycare="replace"],
    #pen-mini .pen-list[data-src="pen-res"] button[data-pkc-daycare="replace"],
    #pen-mini .pen-list[data-src="pen-sup"] button[data-pkc-daycare="replace"] {
      outline: 2px solid #e5484d !important;
      outline-offset: -2px;
      box-shadow: inset 0 0 0 1px #ffd1d1 !important;
    }
    [data-pkc-daycare-candy]:not([data-pkc-daycare], #pc-grid[data-pkc-pc-taste-border] *) {
      outline: 2px solid #6cafff !important;
      outline-offset: -2px;
      box-shadow: inset 0 0 0 1px #bde0ff !important;
    }
    [data-pkc-daycare-candy][data-pkc-daycare]:not(#pc-grid[data-pkc-pc-taste-border] *) {
      box-shadow: inset 0 0 0 4px #6cafff !important;
    }
  `;
  doc.head.append(style);
  let lastRaw = null, lastSettings = null, lastResult = null, pending = null;
  const marked = new Map();
  let candyMarked = new Set();

  function readResult() {
    let raw;
    try { raw = localStorage.getItem("gachamon-save-v1"); } catch { return null; }
    if (!raw) return null;
    const candyRatio = getCandyRatio();
    const preferences = getPreferences();
    const signatures = JSON.stringify([candyRatio, preferences]);
    if (raw === lastRaw && signatures === lastSettings) return lastResult;
    lastRaw = raw;
    lastSettings = signatures;
    try {
      const save = JSON.parse(raw);
      const snapshot = daycareSnapshotFromSave(save);
      lastResult = daycareTrainingPlan(snapshot, {...preferences, candyRatio, pending: preferences.pending ?? pending,
        koPerHour: snapshot?.trainingLocation && snapshot.trainingLocation === preferences.trainingLocation ? preferences.koPerHour : null});
      pending = lastResult?.pending ?? null;
    } catch { lastResult = null; }
    return lastResult;
  }

  function draw() {
    const next = new Map();
    const nextCandy = new Set();
    const pension = !doc.hidden && doc.querySelector("#screen-pension.active");
    const team = !doc.hidden && doc.querySelector("#screen-team.active");
    if (pension || team) {
      const result = readResult();
      const additions = pension ? result?.added : result?.adventure.changes.map(change => change.mon).filter(Boolean);
      const removals = pension ? result?.removed : result?.adventure.changes.map(change => change.out).filter(Boolean);
      const recommendedUids = new Set(additions?.map(mon => mon.uid));
      const replaceUids = new Set(removals?.map(mon => mon.uid));
      const selector = pension ? "#pen-grid .pc-cell[data-uid], #pen-res .pen-guest[data-uid], #pen-sup .pen-guest[data-uid], #pen-mini .pen-list[data-src=\"pen-res\"] button[data-uid], #pen-mini .pen-list[data-src=\"pen-sup\"] button[data-uid]"
        : "#screen-team #pc-grid .pc-cell[data-uid]:not(.ghost):not(.ug-out), #screen-team #team-slots .slot[data-team-uid], #team-mini.show .slot[data-team-uid]";
      const cells = [...doc.querySelectorAll(selector)];
      const uidOf = cell => cell.dataset.uid ?? cell.dataset.teamUid;
      const candy = result?.rareCandy;
      for (const cell of cells) {
        const uid = uidOf(cell);
        if (candy?.mon.uid === uid) nextCandy.add(cell);
        if (recommendedUids.has(uid)) next.set(cell, "recommended");
        else if (replaceUids.has(uid)) next.set(cell, "replace");
      }
    }
    for (const cell of candyMarked) if (!nextCandy.has(cell)) cell.removeAttribute(candyMarker);
    for (const cell of nextCandy) if (!cell.hasAttribute(candyMarker)) cell.setAttribute(candyMarker, "");
    candyMarked = nextCandy;
    for (const [cell, state] of marked) {
      if (next.get(cell) === state) continue;
      cell.removeAttribute(marker);
      marked.delete(cell);
    }
    for (const [cell, state] of next) {
      if (cell.getAttribute(marker) !== state) cell.setAttribute(marker, state);
      marked.set(cell, state);
    }
  }

  const timer = setInterval(draw, 1200);
  doc.addEventListener("visibilitychange", draw);
  draw();
  return () => {
    clearInterval(timer);
    doc.removeEventListener?.("visibilitychange", draw);
    for (const cell of marked.keys()) cell.removeAttribute(marker);
    marked.clear();
    for (const cell of candyMarked) cell.removeAttribute(candyMarker);
    candyMarked.clear();
    style.remove();
  };
}
