"use strict";

// 키우미집 입소 추천 대상은 금색, 교체로 빠지는 입소 개체는 빨간 테두리로 표시한다.
function watchDaycareXpRecommendation(doc) {
  const marker = "data-pkc-daycare";
  const candyMarker = "data-pkc-daycare-candy";
  const style = doc.createElement("style");
  style.textContent = `
    #pen-grid .pc-cell[data-pkc-daycare="recommended"] {
      outline: 2px solid #e9b94f !important;
      outline-offset: -2px;
      box-shadow: inset 0 0 0 1px #fff0b2 !important;
    }
    #pen-grid .pc-cell[data-pkc-daycare="replace"],
    #pen-res .pen-res[data-pkc-daycare="replace"],
    #pen-mini .pen-res[data-pkc-daycare="replace"] {
      outline: 2px solid #e5484d !important;
      outline-offset: -2px;
      box-shadow: inset 0 0 0 1px #ffd1d1 !important;
    }
    [data-pkc-daycare-candy]:not([data-pkc-daycare]) {
      outline: 2px solid #6cafff !important;
      outline-offset: -2px;
      box-shadow: inset 0 0 0 1px #bde0ff !important;
    }
    [data-pkc-daycare-candy][data-pkc-daycare] {
      box-shadow: inset 0 0 0 4px #6cafff !important;
    }
  `;
  doc.head.append(style);
  let lastRaw = null, lastResult = null;
  const marked = new Map();
  let candyMarked = new Set();

  function readResult() {
    let raw;
    try { raw = localStorage.getItem("gachamon-save-v1"); } catch { return null; }
    if (!raw) return null;
    if (raw === lastRaw) return lastResult;
    lastRaw = raw;
    try {
      const save = JSON.parse(raw);
      const snapshot = daycareSnapshotFromSave(save);
      lastResult = daycareAnalyze(snapshot);
    } catch { lastResult = null; }
    return lastResult;
  }

  function draw() {
    const next = new Map();
    const nextCandy = new Set();
    if (!doc.hidden && doc.querySelector("#screen-pension.active")) {
      const result = readResult();
      const additions = result?.additionPlan?.flatMap(plan => plan.added) ?? [];
      const replacement = result?.replacementPlan ?? null;
      const recommendations = replacement?.candidate ? [...additions, replacement.candidate] : additions;
      const recommendedUids = new Set(recommendations.map(mon => mon.uid));
      const replaceUids = new Set(replacement?.occupant?.uid ? [replacement.occupant.uid] : []);
      const cells = [...doc.querySelectorAll("#pen-grid .pc-cell[data-uid], #pen-res .pen-res[data-uid], #pen-mini .pen-res[data-uid]")];
      const candy = daycareRareCandyTarget(result, null, null, new Set(cells.map(cell => cell.dataset.uid)));
      for (const cell of cells) {
        const uid = cell.dataset.uid;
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
