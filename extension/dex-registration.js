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

// Use full save/data sets, not just the currently mounted VGrid cells.
function dexGuideFilterIds(filter, {registeredShinySpecies, shinyOwned, breedingGaps, evolutionGaps, levels}) {
  if (filter === "shiny") return [...shinyBonusSpecies].filter(id => !registeredShinySpecies.has(shinyBonusBase(id)));
  if (filter === "under100") return [...levels.keys()];
  const evolving = filter === "evolveOwned";
  const gaps = evolving ? evolutionGaps : breedingGaps;
  return [...gaps].filter(([id, missing]) => missing.length &&
    shinyOwned.has(id) === (filter !== "breedMissing")).map(([id]) => id);
}

function watchDexRegistration(doc) {
  const style = doc.createElement("style");
  style.textContent = `
    [data-pkc-dex-legend] { margin: 6px 0; font: 600 12px/1.35 system-ui, sans-serif; opacity: .85; }
    [data-pkc-dex-filters] .sf-tog, [data-pkc-dex-active] { display: flex; flex-wrap: wrap; gap: 4px; }
    [data-pkc-dex-active] { margin: 4px 0; align-items: center; }
    [data-pkc-dex-filters] button[aria-pressed="true"], [data-pkc-dex-active] button {
      border-color: #72d8ac; background: #244d3e; color: #d5ffeb;
    }
    [data-pkc-dex-active][hidden], [data-pkc-dex-active] button[hidden] { display: none !important; }
    [data-pkc-dex-empty] { margin: 4px 0 0; }
    /* Safe fallback if the native VGrid bridge is unavailable. */
    #dex-regions .dex-cell[data-pkc-dex-filtered] {
      opacity: .18; filter: grayscale(1); transition: opacity .12s linear;
    }
    #dex-regions .dex-cell[data-pkc-dex-filtered] > [data-pkc-dex-registration],
    #dex-regions .dex-cell[data-pkc-dex-filtered] > [data-pkc-dex-level] { opacity: .35; }
    [data-pkc-dex-empty][hidden] { display: none !important; }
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
    [data-pkc-dex-level] {
      position: absolute; left: 2px; top: 16px; z-index: 2; max-width: calc(100% - 4px);
      width: fit-content; padding: 1px 3px; border-radius: 4px;
      background: #263348; color: #dbe4ef;
      font: 700 8px/1.25 system-ui, sans-serif; pointer-events: none;
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
      box-shadow: 0 1px 2px rgba(0, 0, 0, .4);
    }
    @media (max-width: 640px) {
      [data-pkc-dex-registration] { right: auto; max-width: calc(100% - 20px); flex-direction: column; gap: 1px; }
      [data-pkc-dex-registration] > span { padding: 0 2px; }
      #dex-regions .dex-cell:has(> [data-pkc-dex-level]) > [data-pkc-dex-registration] { display: none; }
      [data-pkc-dex-level] {
        left: 0; right: 0; top: auto; bottom: 18px; max-width: none; width: auto;
        text-align: center; font-size: 7.5px; letter-spacing: -.02em; padding: 0 2px;
      }
    }
  `;
  doc.head.append(style);
  const legend = doc.createElement("div");
  legend.dataset.pkcDexLegend = "";
  const group = doc.createElement("div");
  group.dataset.pkcDexFilters = "";
  const label = doc.createElement("div");
  label.className = "sf-h";
  label.textContent = "가이드";
  const filters = doc.createElement("div");
  filters.className = "sf-tog";
  filters.setAttribute("role", "group");
  filters.setAttribute("aria-label", "도감 추가 필터");
  group.append(label, filters);
  const active = doc.createElement("div");
  active.dataset.pkcDexActive = "";
  active.hidden = true;
  const revoke = doc.createElement("button");
  revoke.type = "button";
  revoke.className = "chip btn small ghost";
  const notice = doc.createElement("p");
  notice.dataset.pkcDexEmpty = "";
  notice.setAttribute("role", "status");
  notice.hidden = true;
  active.append(revoke, notice);
  legend.textContent = "도감 등록 이력 · 교환하거나 진화한 포켓몬도 포함";
  const buttons = [];
  const badges = new WeakMap();
  const filtered = new Set();
  const levelBadges = new Map();
  let filter = "all";
  let lastRaw;
  let observer;
  let observedGrid;
  let frame;
  let registered;
  let registeredShinySpecies;
  let shinyOwned;
  let breedingGaps;
  let evolutionGaps;

  const view = doc.defaultView;
  const requestEvent = "pkcg-dex-vgrid-filter";
  const ackEvent = "pkcg-dex-vgrid-applied";
  let requestId = 0;
  let lastSignature;
  let lastSend = 0;
  let compact = false;
  function onVGridAck(event) {
    try {
      const reply = JSON.parse(event.detail);
      if (reply.requestId === requestId) compact = reply.compact === true;
    } catch {}
  }
  view.addEventListener(ackEvent, onVGridAck);
  function syncVGrid(ids) {
    const signature = JSON.stringify(ids);
    // Re-check occasionally for a late capture or a failed native render.
    if (signature === lastSignature && (ids === null || Date.now() - lastSend < 1000)) return compact;
    lastSignature = signature;
    lastSend = Date.now();
    compact = false;
    try {
      view.dispatchEvent(new view.CustomEvent(requestEvent, {detail: JSON.stringify({requestId: ++requestId, ids})}));
    } catch {}
    return compact;
  }
  function restoreNativeGrid() {
    if (lastSignature !== undefined && lastSignature !== "null") syncVGrid(null);
  }

  const options = [
    ["shiny", "이로치 미등록", "지방별 이로치 능력치 보너스에 아직 등록되지 않은 종"],
    ["breedOwned", "키우미집", "같은 계열(하위·분기) 이로치 미등록 · 현재 이로치 보유"],
    ["evolveOwned", "진화", "상위 진화 단계 이로치 미등록 · 현재 이로치 보유"],
    ["breedMissing", "교환", "같은 계열(하위·분기) 이로치 미등록 · 상위 이로치 등록 후 미보유"],
    ["under100", "Lv.100 미만 보유", "현재 보유한 개체 중 최고 레벨이 100 미만인 포켓몬"],
  ];
  for (const [key, label, description] of options) {
    const button = doc.createElement("button");
    button.type = "button";
    button.className = "sf-t";
    button.textContent = label;
    button.title = description;
    button.setAttribute("aria-pressed", String(key === filter));
    button.addEventListener("click", event => {
      event.stopPropagation();
      setFilter(filter === key ? "all" : key);
    });
    buttons.push([key, button]);
    filters.append(button);
  }
  revoke.addEventListener("click", event => {
    event.stopPropagation();
    setFilter("all");
  });

  function setFilter(key) {
    filter = key;
    for (const [mode, control] of buttons) {
      control.setAttribute("aria-pressed", String(mode === filter));
    }
    const option = options.find(([mode]) => mode === key);
    if (option) {
      revoke.textContent = option[1] + " ×";
      revoke.setAttribute("aria-label", option[1] + " 필터 해제");
    }
    active.hidden = !option;
    draw();
  }

  function clearFilter() {
    restoreNativeGrid();
    for (const cell of filtered) cell.removeAttribute("data-pkc-dex-filtered");
    filtered.clear();
    for (const badge of levelBadges.values()) badge.remove();
    levelBadges.clear();
  }

  function applyFilter(grid) {
    let levels;
    if (filter === "under100") {
      try {
        const rows = readGameRoster().tradeGuide?.rows;
        if (rows) levels = new Map(rows.filter(({maxLevel}) => maxLevel >= 1 && maxLevel < 100)
          .map(({id, maxLevel}) => [id, maxLevel]));
      } catch {}
      if (!levels) {
        clearFilter();
        if (notice.textContent !== "보유 포켓몬의 레벨을 확인하지 못했어요.") {
          notice.textContent = "보유 포켓몬의 레벨을 확인하지 못했어요.";
        }
        notice.hidden = false;
        return;
      }
    }
    const breeding = filter === "breedOwned" || filter === "breedMissing";
    const evolving = filter === "evolveOwned";
    if ((breeding || evolving) && !shinyOwned) {
      clearFilter();
      notice.textContent = "현재 이로치 보유 정보를 확인하지 못했어요.";
      notice.hidden = false;
      return;
    }
    notice.hidden = true;
    if (filter === "all") return clearFilter();
    const ids = dexGuideFilterIds(filter, {registeredShinySpecies, shinyOwned, breedingGaps, evolutionGaps, levels});
    const allowed = new Set(ids);
    const reflow = syncVGrid(ids.sort((a, b) => a - b));
    if (!reflow) {
      const message = "재정렬 연결을 확인하지 못했어요. 새로고침하면 복구될 수 있습니다. 지금은 일치 항목만 강조합니다.";
      if (notice.textContent !== message) notice.textContent = message;
      notice.hidden = false;
    }
    const next = new Set();
    const nextLevelCards = new Set();
    for (const cell of grid.querySelectorAll(".dex-cell[data-id]")) {
      const id = Number(cell.dataset.id);
      const level = levels?.get(id);
      const base = shinyBonusBase(id);
      const gaps = id !== base ? null
        : breeding ? breedingGaps.get(base) : evolving ? evolutionGaps.get(base) : null;
      const matches = allowed.has(id);
      if (matches) {
        if (level !== undefined || gaps?.length) {
          nextLevelCards.add(cell);
          let badge = levelBadges.get(cell);
          if (!badge) {
            badge = doc.createElement("span");
            badge.dataset.pkcDexLevel = "";
            levelBadges.set(cell, badge);
          }
          const text = gaps?.length ? `${evolving ? "진화" : "계열"} 미등록 ${gaps.length}종` : `최고 Lv.${level}`;
          if (badge.textContent !== text) badge.textContent = text;
          if (badge.parentNode !== cell) cell.append(badge);
        }
        continue;
      }
      if (!reflow) {
        next.add(cell);
        if (!cell.hasAttribute("data-pkc-dex-filtered")) cell.setAttribute("data-pkc-dex-filtered", "");
      }
    }
    for (const cell of filtered) if (!next.has(cell)) cell.removeAttribute("data-pkc-dex-filtered");
    filtered.clear();
    for (const cell of next) filtered.add(cell);
    for (const [cell, badge] of levelBadges) {
      if (nextLevelCards.has(cell)) continue;
      badge.remove();
      levelBadges.delete(cell);
    }
  }

  function draw() {
    if (doc.hidden) return;
    const grid = doc.querySelector("#screen-pokedex.active #dex-regions");
    if (!grid) {
      syncObserver(null);
      legend.remove();
      group.remove();
      active.remove();
      clearFilter();
      return;
    }
    let raw;
    try { raw = doc.defaultView.localStorage.getItem("gachamon-save-v1"); } catch { raw = null; }
    if (raw !== lastRaw) {
      lastRaw = raw;
      registered = readDexRegistration(raw);
      shinyOwned = null;
      try {
        const rows = readGameRoster().ownedDex;
        if (Array.isArray(rows)) shinyOwned = shinyDexOwnedSpecies(rows);
      } catch {}
      registeredShinySpecies = shinyDexSeen([...registered ?? []].filter(([, value]) => value & 2).map(([id]) => id), shinyOwned ?? new Map());
      breedingGaps = shinyDexBreedingGaps(registeredShinySpecies, shinyTradeData.evolutions);
      evolutionGaps = shinyDexEvolutionGaps(registeredShinySpecies, shinyTradeData.evolutions);
    }
    if (!registered) {
      syncObserver(null);
      legend.remove();
      group.remove();
      active.remove();
      clearFilter();
      for (const badge of grid.querySelectorAll("[data-pkc-dex-registration]")) badge.remove();
      return;
    }
    syncObserver(grid);
    if (legend.nextElementSibling !== grid) grid.before(legend);
    const screen = grid.closest("#screen-pokedex");
    const nativeOptions = screen.querySelector("#dex-sf .sf-fp > .sf-tog");
    const nativeActive = screen.querySelector("#dex-active");
    if (nativeOptions) {
      if (nativeOptions.nextElementSibling !== group) nativeOptions.after(group);
    } else if (group.parentNode !== legend) {
      legend.append(group);
    }
    if (nativeActive) {
      if (nativeActive.nextElementSibling !== active) nativeActive.after(active);
    } else if (active.parentNode !== legend) {
      legend.append(active);
    }
    applyFilter(grid);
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
    return node.nodeType === 1 && Boolean(node.matches?.("[data-pkc-dex-registration],[data-pkc-dex-level]"));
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
    const raf = view.requestAnimationFrame?.bind(view);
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
      const cancel = view.cancelAnimationFrame?.bind(view);
      if (cancel) cancel(frame); else clearTimeout(frame);
      frame = null;
    }
    doc.removeEventListener("click", queue, true);
    doc.removeEventListener("visibilitychange", draw);
    for (const badge of doc.querySelectorAll("[data-pkc-dex-registration]")) badge.remove();
    legend.remove();
    group.remove();
    active.remove();
    clearFilter();
    view.removeEventListener(ackEvent, onVGridAck);
    style.remove();
  };
}
