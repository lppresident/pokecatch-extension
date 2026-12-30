"use strict";

const pcTasteFilters = {
  all: "전체",
  atk: "공격 +20%",
  spa: "특공 +20%",
  other: "기타 +20%",
  partial: "20% 미완성",
  none: "포록 없음",
};
const pcTasteStats = ["atk", "spa", "def", "spd", "spe"];
function pcTasteCategory(taste) {
  const stat = pcTasteStats.find(key => Number(taste?.up?.[key]) >= 25);
  if (stat) return stat === "atk" || stat === "spa" ? stat : "other";
  return pcTasteStats.includes(taste?.h) || pcTasteStats.some(key => Number(taste?.up?.[key]) > 0) ? "partial" : null;
}

function pcTasteByUid(save) {
  const rows = save?.fmt === 2 ? save.mz?.m : save?.mons;
  if (!Array.isArray(rows)) return null;
  const categories = new Map();
  for (const row of rows) {
    const packed = Array.isArray(row);
    const uid = packed ? row[0] : row?.uid;
    if (uid == null) continue;
    categories.set(String(uid), pcTasteCategory(packed ? row[7]?.taste : row.taste) ?? "none");
  }
  return categories;
}

function watchPcTasteFilter(doc, getBorder = () => "xp") {
  const marker = "data-pkc-taste";
  const hidden = "data-pkc-taste-hidden";
  const highlight = "data-pkc-pc-taste-border";
  const style = doc.createElement("style");
  style.textContent = `
    #screen-team .pc-sticky > .pkc-taste-filter { display:flex; align-items:center; gap:.5rem; margin:.3rem 0 0; font-size:.85rem; }
    .pkc-taste-filter select { max-width:100%; color:inherit; background:#202a3c; border:1px solid #59647a; border-radius:.4rem; padding:.25rem .4rem; font:inherit; }
    #pc-grid [${hidden}] { display:none !important; }
    #pc-grid[${highlight}] [${marker}="atk"] { border-color:#ff9e77 !important; }
    #pc-grid[${highlight}] [${marker}="spa"] { border-color:#4ea3ff !important; }
    #pc-grid[${highlight}] [${marker}="other"] { border-color:#6de6b7 !important; }
    #pc-grid[${highlight}] [${marker}="partial"] { border-color:#aab7cc !important; border-style:dashed !important; }
  `;
  doc.head.append(style);
  const filter = doc.createElement("label");
  filter.className = "pkc-taste-filter";
  filter.textContent = "포록";
  const select = doc.createElement("select");
  for (const [value, label] of Object.entries(pcTasteFilters)) {
    const option = doc.createElement("option");
    option.value = value;
    option.textContent = label;
    select.append(option);
  }
  filter.append(select);
  let lastSave, categories, activeGrid;
  const marked = new Set();
  function clear(cell) {
    cell.removeAttribute(marker);
    cell.removeAttribute(hidden);
  }
  function draw() {
    const grid = !doc.hidden && doc.querySelector("#screen-team.active #pc-grid");
    if (activeGrid !== grid) activeGrid?.removeAttribute(highlight);
    activeGrid = grid || null;
    const toolbar = grid && doc.querySelector("#screen-team.active .pc-sticky > .pc-filters");
    if (!grid) {
      filter.remove();
      for (const cell of marked) clear(cell);
      marked.clear();
      return;
    }
    if (toolbar && toolbar.nextElementSibling !== filter) toolbar.after(filter);
    if (!toolbar) filter.remove();
    if (grid.hasAttribute(highlight) !== (getBorder() === "taste")) {
      grid.toggleAttribute(highlight, getBorder() === "taste");
    }
    let raw = null;
    try { raw = localStorage.getItem("gachamon-save-v1"); } catch {}
    if (raw !== lastSave) {
      lastSave = raw;
      try { categories = pcTasteByUid(JSON.parse(raw)); } catch { categories = null; }
    }
    const cells = new Set(grid.querySelectorAll(".pc-cell[data-uid]:not(.ghost):not(.ug-out)"));
    for (const cell of marked) if (!cells.has(cell)) {
      clear(cell);
      marked.delete(cell);
    }
    for (const cell of cells) {
      const category = categories?.get(cell.dataset.uid);
      const markerValue = category === "none" ? null : category ?? null;
      if (cell.getAttribute(marker) !== markerValue) {
        if (markerValue) cell.setAttribute(marker, markerValue);
        else cell.removeAttribute(marker);
      }
      cell.toggleAttribute(hidden, Boolean(toolbar && categories && select.value !== "all" && category !== select.value));
      marked.add(cell);
    }
  }
  select.addEventListener("change", draw);
  doc.addEventListener("visibilitychange", draw);
  const timer = setInterval(draw, 350);
  draw();
  return () => {
    clearInterval(timer);
    doc.removeEventListener?.("visibilitychange", draw);
    filter.remove();
    style.remove();
    activeGrid?.removeAttribute(highlight);
    for (const cell of marked) clear(cell);
    marked.clear();
  };
}
