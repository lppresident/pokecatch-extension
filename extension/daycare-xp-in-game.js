"use strict";

// 키우미집 입소 추천 대상에만 기존 시뮬레이터와 같은 테두리를 표시한다.
function watchDaycareXpRecommendation(doc) {
  const marker = "data-pkc-daycare";
  const style = doc.createElement("style");
  style.textContent = `
    #pen-grid .pc-cell[data-pkc-daycare="recommended"] {
      outline: 2px solid #e9b94f !important;
      outline-offset: -2px;
      box-shadow: inset 0 0 0 1px #fff0b2 !important;
    }
  `;
  doc.head.append(style);
  let lastRaw = null, lastResult = null;
  const marked = new Set();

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
    const next = new Set();
    if (!doc.hidden && doc.querySelector("#screen-pension.active")) {
      const result = readResult();
      const additions = result?.additionPlan?.flatMap(plan => plan.added) ?? [];
      const candidate = result?.replacementPlan?.candidate;
      const recommendations = additions.length ? additions : candidate ? [candidate] : [];
      const ids = new Set(recommendations.map(mon => mon.uid));
      for (const cell of doc.querySelectorAll("#pen-grid .pc-cell[data-uid]")) {
        if (ids.has(cell.dataset.uid)) next.add(cell);
      }
    }
    for (const cell of marked) {
      if (next.has(cell)) continue;
      cell.removeAttribute(marker);
      marked.delete(cell);
    }
    for (const cell of next) {
      if (cell.getAttribute(marker) !== "recommended") cell.setAttribute(marker, "recommended");
      marked.add(cell);
    }
  }

  const timer = setInterval(draw, 1200);
  doc.addEventListener("visibilitychange", draw);
  draw();
  return () => {
    clearInterval(timer);
    doc.removeEventListener?.("visibilitychange", draw);
    for (const cell of marked) cell.removeAttribute(marker);
    marked.clear();
    style.remove();
  };
}
