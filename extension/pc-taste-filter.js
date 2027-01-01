"use strict";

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

// The game's virtual grid owns its cards, ordering, scrolling and clicks.
// Only decorate cells that the game has actually mounted.
function watchPcTasteBorder(doc, getBorder = () => "xp") {
  const marker = "data-pkc-taste";
  const highlight = "data-pkc-pc-taste-border";
  const style = doc.createElement("style");
  style.textContent = `
    #pc-grid[${highlight}] .pc-cell[${marker}="atk"] { border-color:#ff9e77 !important; }
    #pc-grid[${highlight}] .pc-cell[${marker}="spa"] { border-color:#4ea3ff !important; }
    #pc-grid[${highlight}] .pc-cell[${marker}="other"] { border-color:#6de6b7 !important; }
    #pc-grid[${highlight}] .pc-cell[${marker}="partial"] { border-color:#aab7cc !important; border-style:dashed !important; }
  `;
  doc.head.append(style);
  let lastSave, categories, activeGrid;
  const marked = new Set();
  function clear(cell) {
    cell.removeAttribute(marker);
  }
  function draw() {
    const screen = !doc.hidden ? doc.querySelector("#screen-team.active") : null;
    const grid = screen?.querySelector("#pc-grid");
    if (activeGrid !== grid) activeGrid?.removeAttribute(highlight);
    activeGrid = grid || null;
    if (!grid) {
      for (const cell of marked) clear(cell);
      marked.clear();
      return;
    }
    const borderTaste = getBorder() === "taste";
    if (grid.hasAttribute(highlight) !== borderTaste) grid.toggleAttribute(highlight, borderTaste);
    let raw = null;
    try { raw = doc.defaultView?.localStorage?.getItem("gachamon-save-v1") ?? localStorage.getItem("gachamon-save-v1"); } catch {
      try { raw = localStorage.getItem("gachamon-save-v1"); } catch {}
    }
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
      marked.add(cell);
    }
  }
  doc.addEventListener("visibilitychange", draw);
  doc.addEventListener("click", draw, true);
  const timer = setInterval(draw, 350);
  draw();
  return () => {
    clearInterval(timer);
    doc.removeEventListener?.("visibilitychange", draw);
    doc.removeEventListener?.("click", draw, true);
    style.remove();
    activeGrid?.removeAttribute(highlight);
    for (const cell of marked) clear(cell);
    marked.clear();
  };
}
