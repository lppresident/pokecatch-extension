"use strict";

const pcTasteFilters = {
  all: "전체",
  atk: "공격 +20%",
  spa: "특공 +20%",
  other: "기타 +20%",
  partial: "20% 미완성",
};
const pcTasteStats = ["atk", "spa", "def", "spd", "spe"];
function pcTasteCategory(taste) {
  const stat = pcTasteStats.find(key => Number(taste?.up?.[key]) >= 25);
  if (stat) return stat === "atk" || stat === "spa" ? stat : "other";
  return pcTasteStats.includes(taste?.h) || pcTasteStats.some(key => Number(taste?.up?.[key]) > 0) ? "partial" : null;
}

function pcTasteByUid(save) {
  const rows = save?.fmt === 2 ? save.mz?.m : save?.mons;
  const categories = new Map();
  if (Array.isArray(rows)) for (const row of rows) {
    const packed = Array.isArray(row);
    const category = pcTasteCategory(packed ? row[7]?.taste : row?.taste);
    if (category) categories.set(String(packed ? row[0] : row.uid), category);
  }
  return categories;
}

function watchPcTasteFilter(doc) {
  const marker = "data-pkc-taste";
  const hidden = "data-pkc-taste-hidden";
  const style = doc.createElement("style");
  style.textContent = `
    .pkc-taste-filter { display:flex; align-items:center; gap:.5rem; margin:.3rem 0; font-size:.85rem; }
    .pkc-taste-filter select { max-width:100%; color:inherit; background:#202a3c; border:1px solid #59647a; border-radius:.4rem; padding:.25rem .4rem; font:inherit; }
    #pc-grid [${hidden}] { display:none !important; }
    #pc-grid [${marker}="atk"] { border-color:#ff9e77 !important; }
    #pc-grid [${marker}="spa"] { border-color:#c5a0ff !important; }
    #pc-grid [${marker}="other"] { border-color:#6de6b7 !important; }
    #pc-grid [${marker}="partial"] { border-color:#aab7cc !important; border-style:dashed !important; }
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
  let lastSave, categories;
  const marked = new Set();
  function clear(cell) {
    cell.removeAttribute(marker);
    cell.removeAttribute(hidden);
  }
  function draw() {
    const grid = !doc.hidden && doc.querySelector("#screen-team.active #pc-grid");
    if (!grid) {
      filter.remove();
      for (const cell of marked) clear(cell);
      marked.clear();
      return;
    }
    if (filter.nextElementSibling !== grid) grid.before(filter);
    let raw = null;
    try { raw = localStorage.getItem("gachamon-save-v1"); } catch {}
    if (raw !== lastSave) {
      lastSave = raw;
      try { categories = pcTasteByUid(JSON.parse(raw)); } catch { categories = new Map(); }
    }
    const cells = new Set(grid.querySelectorAll(".pc-cell[data-uid]:not(.ghost):not(.ug-out)"));
    for (const cell of marked) if (!cells.has(cell)) {
      clear(cell);
      marked.delete(cell);
    }
    for (const cell of cells) {
      const category = categories.get(cell.dataset.uid);
      if (category) cell.setAttribute(marker, category);
      else cell.removeAttribute(marker);
      cell.toggleAttribute(hidden, Boolean(raw) && select.value !== "all" && category !== select.value);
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
    for (const cell of marked) clear(cell);
    marked.clear();
  };
}
