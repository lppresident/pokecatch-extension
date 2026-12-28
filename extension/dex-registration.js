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
    [data-pkc-dex-empty][hidden] { display: none !important; }
    [data-pkc-dex-results][hidden] { display: none !important; }
    #dex-regions[data-pkc-dex-guide-view] { max-height: 0 !important; overflow: hidden !important; visibility: hidden !important; pointer-events: none !important; }
    [data-pkc-dex-results] { margin: 8px 0; opacity: 1; }
    [data-pkc-dex-results] h3 { margin: 12px 0 5px; font-size: 13px; }
    [data-pkc-dex-result-list] { display: grid; grid-template-columns: repeat(auto-fit, minmax(95px,1fr)); gap: 5px; }
    [data-pkc-dex-result-list] button { display: flex; flex-direction: column; align-items: flex-start; min-width: 0; gap: 3px; padding: 7px; background: #263348; border: 1px solid #45536c; border-radius: 6px; color: #e2e9f3; text-align: left; }
    [data-pkc-dex-result-list] small { color: #bac8dc; font-size: 10px; }
    [data-pkc-dex-result-list] strong { font-size: 12px; overflow-wrap: anywhere; }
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
  const resultPanel = doc.createElement("div");
  resultPanel.dataset.pkcDexResults = "";
  resultPanel.hidden = true;
  legend.append(resultPanel);
  let fallbackGrid;
  let fallbackKey;
  let openTimer;
  function clearFallback() {
    fallbackGrid?.removeAttribute("data-pkc-dex-guide-view");
    fallbackGrid = undefined;
    fallbackKey = undefined;
    resultPanel.hidden = true;
  }
  function showFallback(grid, ids, levels, breeding, evolving) {
    if (fallbackGrid !== grid) {
      clearFallback();
      fallbackGrid = grid;
      grid.setAttribute("data-pkc-dex-guide-view", "");
    }
    resultPanel.hidden = false;
    const rows = ids.map(id => {
      const gaps = (breeding ? breedingGaps : evolving ? evolutionGaps : null)?.get(id);
      return {id, name: pkcDexFilterNames[id] || "포켓몬", detail: gaps?.length
        ? `${evolving ? "진화" : "계열"} 미등록 ${gaps.length}종`
        : levels?.has(id) ? `최고 Lv.${levels.get(id)}` : "이로치 미등록"};
    });
    const signature = JSON.stringify([filter, rows]);
    if (signature === fallbackKey) return;
    fallbackKey = signature;
    resultPanel.replaceChildren();
    const header = doc.createElement("div");
    header.textContent = `가이드 결과 ${rows.length}종 · 게임 검색/필터와 별도`;
    resultPanel.append(header);
    const regions = ["관동","성도","호연","신오","하나","칼로스","기타"];
    const cutoffs = [151,251,386,493,649,721];
    const groups = new Map();
    for (const row of rows) {
      const base = shinyBonusBase(row.id);
      const index = cutoffs.findIndex(end => base <= end);
      const region = regions[index < 0 ? 6 : index];
      if (!groups.has(region)) groups.set(region, []);
      groups.get(region).push(row);
    }
    for (const region of regions) {
      const groupRows = groups.get(region);
      if (!groupRows) continue;
      const heading = doc.createElement("h3");
      heading.textContent = `${region} · ${groupRows.length}종`;
      const list = doc.createElement("div");
      list.dataset.pkcDexResultList = "";
      for (const row of groupRows) {
        const card = doc.createElement("button");
        card.type = "button";
        const name = doc.createElement("strong");
        name.textContent = row.name;
        const detail = doc.createElement("small");
        detail.textContent = `No.${shinyBonusBase(row.id)} · ${row.detail}`;
        card.append(name, detail);
        card.addEventListener("click", event => {
          event.stopPropagation();
          const id = row.id;
          setFilter("all");
          const search = doc.querySelector("#screen-pokedex.active #dex-search");
          if (!search) return;
          search.value = String(shinyBonusBase(id));
          search.dispatchEvent(new view.Event("input", {bubbles:true}));
          // Native search is debounced. Do not change other game filter settings.
          clearTimeout(openTimer);
          let tries = 0;
          const open = () => {
            if (filter !== "all" || !grid.isConnected || search.value !== String(shinyBonusBase(id)) ||
                !doc.querySelector("#screen-pokedex.active #dex-regions")) return;
            const cell = [...grid.querySelectorAll(".dex-cell[data-id]")].find(node => Number(node.dataset.id) === id && node.getClientRects().length);
            if (cell) { cell.click(); return; }
            if (++tries < 8) openTimer = setTimeout(open, 150);
          };
          openTimer = setTimeout(open, 200);
        });
        list.append(card);
      }
      resultPanel.append(heading, list);
    }
    if (!rows.length) {
      const empty = doc.createElement("p");
      empty.textContent = "일치하는 포켓몬이 없어요.";
      resultPanel.append(empty);
    }
  }

  const buttons = [];
  const badges = new WeakMap();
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
    clearFallback();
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
      const message = "가이드 압축 목록으로 표시합니다. 항목을 누르면 게임 도감에서 검색합니다.";
      showFallback(grid, ids, levels, breeding, evolving);
      if (notice.textContent !== message) notice.textContent = message;
      notice.hidden = false;
    } else {
      clearFallback();
    }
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
      // Nonmatches are omitted by the native bridge or the independent guide list.
    }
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
      clearTimeout(openTimer);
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
    clearTimeout(openTimer);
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
