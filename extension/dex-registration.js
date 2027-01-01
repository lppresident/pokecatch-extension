"use strict";

function readDexRegistration(raw) {
  try {
    const dex = JSON.parse(raw)?.dex;
    if (!dex || typeof dex !== "object") return null;
    const registered = new Map();
    for (const [id, entry] of Object.entries(dex)) {
      if (!entry) continue;
      const packed = Array.isArray(entry);
      const shiny = Boolean(packed ? entry[3] : entry.shiny);
      const normal = packed ? entry[4] : entry.n;
      const caught = packed ? entry[0] : entry.caught;
      const ordinary = normal == null ? !shiny && Number(caught) > 0 : Boolean(normal);
      if (ordinary || shiny) registered.set(id, Number(ordinary) + 2 * Number(shiny));
    }
    return registered;
  } catch {
    return null;
  }
}

function watchDexRegistration(doc) {
  const style = doc.createElement("style");
  style.textContent = `
    [data-pkc-dex-legend] { margin: 6px 0; font: 600 12px/1.35 system-ui, sans-serif; opacity: .85; }
    #dex-regions .dex-cell[data-id] { overflow: hidden; }
    /* Overlay badges: absolute so the cell keeps the height VGrid measured for its row tops. */
    [data-pkc-dex-registration] {
      position: absolute; left: 2px; top: 2px; right: 24px; z-index: 2;
      display: flex; flex-wrap: wrap; justify-content: flex-start; align-items: flex-start; gap: 2px;
      font: 700 8px/1.25 system-ui, sans-serif; pointer-events: none;
    }
    [data-pkc-dex-registration] > span {
      padding: 1px 3px; border-radius: 4px; background: #263348; color: #dbe4ef; white-space: nowrap;
      box-shadow: 0 1px 2px rgba(0, 0, 0, .4);
    }
    [data-pkc-dex-registration] > .pkc-dex-normal { color: #cdfbf1; background: #15574f; }
    [data-pkc-dex-registration] > .pkc-dex-shiny { color: #ffe38f; background: #514018; }
    [data-pkc-dex-registration] > .pkc-dex-none { color: #c9d2e2; background: #333c52; }
    @media (max-width: 640px) {
      [data-pkc-dex-registration] { right: auto; max-width: calc(100% - 20px); flex-direction: column; gap: 1px; }
      [data-pkc-dex-registration] > span { padding: 0 2px; }
    }
  `;
  doc.head.append(style);
  const legend = doc.createElement("div");
  legend.dataset.pkcDexLegend = "";
  legend.textContent = "도감 등록 이력 · 교환하거나 진화한 포켓몬도 포함";
  const badges = new WeakMap();
  let lastRaw;
  let observer;
  let observedGrid;
  let frame;
  let registered;

  function draw() {
    if (doc.hidden) return;
    const grid = doc.querySelector("#screen-pokedex.active #dex-regions");
    if (!grid) {
      syncObserver(null);
      legend.remove();
      return;
    }
    let raw;
    try { raw = doc.defaultView?.localStorage?.getItem("gachamon-save-v1") ?? localStorage.getItem("gachamon-save-v1"); } catch {
      try { raw = localStorage.getItem("gachamon-save-v1"); } catch { raw = null; }
    }
    if (raw !== lastRaw) {
      lastRaw = raw;
      registered = readDexRegistration(raw);
    }
    if (!registered) {
      syncObserver(null);
      legend.remove();
      for (const badge of grid.querySelectorAll("[data-pkc-dex-registration]")) badge.remove();
      return;
    }
    syncObserver(grid);
    if (legend.nextElementSibling !== grid) grid.before(legend);
    for (const cell of grid.querySelectorAll(".dex-region:not(.folded) .dex-cell[data-id]:not([hidden])")) {
      const value = registered.get(cell.dataset.id) ?? 0;
      let badge = badges.get(cell);
      if (badge?.parentNode === cell && badge.dataset.pkcDexRegistration === String(value)) continue;
      if (!badge) {
        badge = doc.createElement("span");
        badges.set(cell, badge);
      }
      badge.dataset.pkcDexRegistration = String(value);
      badge.title = `일반 ${value & 1 ? "등록" : "미등록"} · 이로치 ${value & 2 ? "등록" : "미등록"}`;
      badge.replaceChildren();
      for (const [enabled, label, kind] of [[value & 1, "일반 등록", "normal"],
        [value & 2, "이로치 등록", "shiny"], [value === 0, "미등록", "none"]]) {
        if (!enabled) continue;
        const chip = doc.createElement("span");
        chip.className = "pkc-dex-" + kind;
        chip.textContent = label;
        badge.append(chip);
      }
      if (badge.parentNode !== cell) cell.append(badge);
    }
  }

  function isBadgeNode(node) {
    return node.nodeType === 1 && Boolean(node.matches?.("[data-pkc-dex-registration]"));
  }

  function onDexMutations(records) {
    if (doc.hidden) return;
    for (const record of records) {
      for (const node of record.addedNodes) {
        if (node.nodeType === 1 && !isBadgeNode(node)) { schedule(); return; }
      }
      for (const node of record.removedNodes) {
        if (node.nodeType === 1 && !isBadgeNode(node)) { schedule(); return; }
      }
    }
  }

  // Watch VGrid's mounted blocks only while the Pokedex screen is active.
  function syncObserver(grid) {
    if (!grid) {
      if (observer) { observer.disconnect(); observer = null; observedGrid = null; }
      return;
    }
    if (observer && observedGrid === grid) return;
    if (observer) observer.disconnect();
    observedGrid = grid;
    observer = new MutationObserver(onDexMutations);
    observer.observe(grid, {childList: true, subtree: true});
  }

  function schedule() {
    if (frame != null || doc.hidden) return;
    const view = doc.defaultView;
    const raf = view?.requestAnimationFrame?.bind(view);
    if (raf) {
      frame = raf(() => {
        frame = null;
        draw();
      });
    } else {
      frame = setTimeout(() => {
        frame = null;
        draw();
      }, 16);
    }
  }

  let pending;
  function queue() {
    if (pending != null) return;
    pending = setTimeout(() => {
      pending = null;
      draw();
    }, 60);
  }

  doc.addEventListener("click", queue, true);
  doc.addEventListener("visibilitychange", draw);
  const timer = setInterval(draw, 1000);
  draw();
  return () => {
    clearInterval(timer);
    clearTimeout(pending);
    if (observer) { observer.disconnect(); observer = null; observedGrid = null; }
    if (frame != null) {
      const view = doc.defaultView;
      const cancel = view?.cancelAnimationFrame?.bind(view);
      if (cancel) cancel(frame); else clearTimeout(frame);
      frame = null;
    }
    doc.removeEventListener("click", queue, true);
    doc.removeEventListener("visibilitychange", draw);
    for (const badge of doc.querySelectorAll("[data-pkc-dex-registration]")) badge.remove();
    legend.remove();
    style.remove();
  };
}
