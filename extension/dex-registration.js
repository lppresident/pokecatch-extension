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
    [data-pkc-dex-filters] .sf-tog, [data-pkc-dex-active] { display: flex; flex-wrap: wrap; gap: 4px; }
    [data-pkc-dex-active] { margin: 4px 0; align-items: center; }
    [data-pkc-dex-filters] button[aria-pressed="true"], [data-pkc-dex-active] button {
      border-color: #72d8ac; background: #244d3e; color: #d5ffeb;
    }
    [data-pkc-dex-active][hidden], [data-pkc-dex-active] button[hidden] { display: none !important; }
    [data-pkc-dex-empty] { margin: 4px 0 0; }
    /* Guide filters no longer dim VGrid cells in place: the original VGrid is hidden and a compact grid is shown. */
    #dex-regions[data-pkc-dex-compact-source] { display: none !important; }
    [data-pkc-dex-compact] { margin: 8px 0 16px; }
    [data-pkc-dex-compact][hidden] { display: none !important; }
    [data-pkc-dex-compact-head] { margin: 0 0 6px; font: 600 12px/1.35 system-ui, sans-serif; opacity: .85; }
    .pkc-cg-dex-region { margin: 0 0 10px; }
    .pkc-cg-dex-region-head { display: flex; align-items: center; gap: 6px; margin: 4px 0; }
    .pkc-cg-dex-region-head h3 { margin: 0; font-size: 13px; color: var(--rc, inherit); }
    .pkc-cg-dex-count { font-size: 11px; opacity: .8; }
    .pkc-cg-dex-grid { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: var(--s1, 6px); isolation: isolate; }
    .pkc-cg-dex-cell {
      position: relative; min-width: 0; display: flex; flex-direction: column; align-items: center; justify-content: center;
      padding: 4px 2px 14px; background: var(--panel-2, #1c2338); border: 2px solid var(--line, #33405c);
      border-radius: 10px 10px 10px 24px; color: inherit; font: inherit; text-align: center; cursor: pointer; overflow: hidden;
    }
    .pkc-cg-dex-cell:hover { transform: translateY(-2px); border-color: var(--yellow, #ffcb05); }
    .pkc-cg-dex-spr { display: flex; align-items: center; justify-content: center; width: 100%; pointer-events: none; }
    .pkc-cg-dex-spr img { width: 56px; max-width: 86%; height: auto; aspect-ratio: 1; object-fit: contain; image-rendering: pixelated; pointer-events: none; }
    .pkc-cg-dex-name { max-width: 100%; font-size: 10.5px; line-height: 1.15; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .pkc-cg-dex-num { position: absolute; left: 0; right: 0; bottom: 3px; font-size: 9px; line-height: 1; color: var(--muted, #9aa4b1); }
    .pkc-cg-dex-cell.unknown .pkc-cg-dex-spr img { filter: brightness(0); opacity: .35; }
    .pkc-cg-dex-cell.unknown .pkc-cg-dex-name { color: var(--muted, #9aa4b1); }
    .pkc-cg-dex-cell.seen .pkc-cg-dex-spr img { filter: grayscale(1) brightness(.75); opacity: .5; }
    .pkc-cg-dex-empty { margin: 6px 0; }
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
      #dex-regions .dex-cell:has(> [data-pkc-dex-level]) > [data-pkc-dex-registration],
      .pkc-cg-dex-cell:has(> [data-pkc-dex-level]) > [data-pkc-dex-registration] { display: none; }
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
  let seenNormal;
  let seenShiny;
  let compact;
  let compactSignature = "";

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

  function clearFilter(grid) {
    compactSignature = "";
    if (compact) {
      compact.hidden = true;
      compact.replaceChildren();
    }
    grid?.removeAttribute("data-pkc-dex-compact-source");
  }

  function removeCompact() {
    compact?.remove();
    compact = null;
    compactSignature = "";
  }

  function openDexDetail(grid, region, id) {
    let dexGrid = region ? grid.querySelector(`.dex-region[data-region="${region}"] .dex-grid`) : null;
    if (!dexGrid) dexGrid = grid.querySelector(".dex-region .dex-grid");
    if (!dexGrid) return false;
    const proxy = doc.createElement("div");
    proxy.className = "dex-cell";
    proxy.dataset.id = String(id);
    proxy.setAttribute("aria-hidden", "true");
    dexGrid.append(proxy);
    const view = doc.defaultView;
    const Ctor = view?.MouseEvent || view?.Event ||
      (typeof MouseEvent !== "undefined" ? MouseEvent : null) ||
      (typeof Event !== "undefined" ? Event : null);
    let event = null;
    if (Ctor) {
      try { event = new Ctor("click", {bubbles: true, cancelable: true}); } catch {}
    }
    if (!event) event = {type: "click", bubbles: true, cancelable: true};
    proxy.dispatchEvent(event);
    proxy.remove();
    return true;
  }

  function dexCompactRegionKey(id) {
    const numeric = Number(id);
    const keys = ["kanto", "johto", "hoenn", "sinnoh", "unova", "kalos"];
    const ends = [151, 251, 386, 493, 649, 721];
    const index = ends.findIndex(end => numeric <= end);
    return index < 0 ? "other" : keys[index];
  }
  function dexRegionInfo(grid, key) {
    const section = grid.querySelector(`.dex-region[data-region="${key}"]`);
    const heading = section?.querySelector(".dex-region-head h3")?.textContent?.trim();
    const styleAttr = section?.getAttribute("style") || "";
    const color = /--rc:\s*([^;]+)/.exec(styleAttr)?.[1]?.trim() || "";
    const fallback = {kanto: "관동", johto: "성도", hoenn: "호연", sinnoh: "신오", unova: "하나", kalos: "칼로스", other: "기타"};
    return {name: heading || fallback[key] || key, color};
  }
  function dexCompactSprite(id, shiny) {
    return `assets/pokemon/${shiny ? "shiny/" : ""}${id}.png?i=2012`;
  }
  function makeRegistrationBadge(value) {
    const badge = doc.createElement("span");
    badge.dataset.pkcDexRegistration = String(value);
    badge.title = `일반 ${value & 1 ? "등록" : "미등록"} · 이로치 ${value & 2 ? "등록" : "미등록"}`;
    for (const [enabled, text, kind] of [[value & 1, "일반 등록", "normal"],
      [value & 2, "이로치 등록", "shiny"], [value === 0, "미등록", "none"]]) {
      if (!enabled) continue;
      const chip = doc.createElement("span");
      chip.className = "pkc-dex-" + kind;
      chip.textContent = text;
      badge.append(chip);
    }
    return badge;
  }
  function buildCompactCell(row, region, shinyMode) {
    const cell = doc.createElement("button");
    cell.type = "button";
    cell.className = "pkc-cg-dex-cell";
    cell.dataset.pkcCgDexId = String(row.id);
    cell.dataset.pkcCgRegion = region;
    const info = typeof gameData !== "undefined" ? gameData.dex?.[row.id] : null;
    const name = info?.name ? String(info.name) : "#" + row.id;
    const formBase = typeof dexSpeciesData !== "undefined" ? dexSpeciesData.formBase?.[row.id] : undefined;
    const num = String(formBase ?? row.id).padStart(3, "0");
    const registeredValue = row.value;
    const caught = shinyMode ? Boolean(registeredValue & 2) : Boolean(registeredValue & 3);
    let seen = false;
    try {
      const seenMap = shinyMode ? seenShiny : seenNormal;
      seen = Boolean(seenMap && (seenMap[row.id] ?? seenMap[String(row.id)]));
    } catch {}
    if (registeredValue) seen = true;
    cell.classList.add(caught ? "caught" : seen ? "seen" : "unknown");
    const description = `${name} · N° ${num}${row.detail ? " · " + row.detail : ""}`;
    cell.setAttribute("title", description);
    cell.setAttribute("aria-label", description);
    const spr = doc.createElement("span");
    spr.className = "pkc-cg-dex-spr";
    const img = doc.createElement("img");
    img.src = dexCompactSprite(row.id, shinyMode);
    img.alt = "";
    img.loading = "lazy";
    img.decoding = "async";
    spr.append(img);
    const nameEl = doc.createElement("span");
    nameEl.className = "pkc-cg-dex-name";
    nameEl.textContent = name;
    const numEl = doc.createElement("span");
    numEl.className = "pkc-cg-dex-num";
    numEl.textContent = `N° ${num}`;
    cell.append(spr, nameEl, numEl);
    cell.append(makeRegistrationBadge(registeredValue));
    if (row.detail) {
      const level = doc.createElement("span");
      level.dataset.pkcDexLevel = "";
      level.textContent = row.detail;
      cell.append(level);
    }
    return cell;
  }
  function ensureCompact(grid) {
    if (!compact) {
      compact = doc.createElement("div");
      compact.dataset.pkcDexCompact = "";
      compact.hidden = true;
      compact.addEventListener("click", event => {
        const card = event.target?.closest?.("[data-pkc-cg-dex-id]");
        if (!card) return;
        event.preventDefault?.();
        event.stopPropagation?.();
        const source = compact.__grid;
        if (source?.isConnected) openDexDetail(source, card.dataset.pkcCgRegion, card.dataset.pkcCgDexId);
      });
    }
    compact.__grid = grid;
    if (grid.nextElementSibling !== compact) grid.after(compact);
    return compact;
  }
  function renderCompact(grid, rows, shinyMode) {
    const wrap = ensureCompact(grid);
    wrap.hidden = false;
    wrap.replaceChildren();
    const head = doc.createElement("div");
    head.dataset.pkcDexCompactHead = "";
    head.textContent = `가이드 필터 · 도감 전체 ${rows.length}종 (게임 검색·필터와 별개)`;
    wrap.append(head);
    if (!rows.length) {
      const empty = doc.createElement("p");
      empty.className = "pkc-cg-dex-empty";
      empty.dataset.pkcCgDexEmpty = "";
      empty.textContent = "조건에 맞는 도감 포켓몬이 없습니다.";
      wrap.append(empty);
      return;
    }
    const order = ["kanto", "johto", "hoenn", "sinnoh", "unova", "kalos", "other"];
    const groups = new Map();
    for (const row of rows) {
      const key = dexCompactRegionKey(row.id);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(row);
    }
    for (const key of order) {
      const groupRows = groups.get(key);
      if (!groupRows?.length) continue;
      const info = dexRegionInfo(grid, key);
      const section = doc.createElement("section");
      section.className = "pkc-cg-dex-region";
      section.dataset.pkcCgRegionKey = key;
      if (info.color) section.setAttribute("style", `--rc:${info.color}`);
      const sectionHead = doc.createElement("div");
      sectionHead.className = "pkc-cg-dex-region-head";
      const heading = doc.createElement("h3");
      heading.textContent = info.name;
      const count = doc.createElement("span");
      count.className = "pkc-cg-dex-count";
      count.textContent = `${groupRows.length}종`;
      sectionHead.append(heading, count);
      const gridEl = doc.createElement("div");
      gridEl.className = "pkc-cg-dex-grid";
      for (const row of groupRows) gridEl.append(buildCompactCell(row, key, shinyMode));
      section.append(sectionHead, gridEl);
      wrap.append(section);
    }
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
        clearFilter(grid);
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
      clearFilter(grid);
      notice.textContent = "현재 이로치 보유 정보를 확인하지 못했어요.";
      notice.hidden = false;
      return;
    }
    notice.hidden = true;
    if (filter === "all") return clearFilter(grid);
    const ids = dexGuideFilterIds(filter, {registeredShinySpecies, shinyOwned, breedingGaps, evolutionGaps, levels});
    const rows = ids.map(id => ({id: Number(id)})).sort((a, b) => a.id - b.id).map(row => {
      const id = row.id;
      const base = shinyBonusBase(id);
      const gaps = id !== base ? null : breeding ? breedingGaps.get(base) : evolving ? evolutionGaps.get(base) : null;
      const level = levels?.get(id);
      const detail = gaps?.length ? `${evolving ? "진화" : "계열"} 미등록 ${gaps.length}종`
        : level !== undefined ? `최고 Lv.${level}` : "";
      return {id, value: registered?.get(String(id)) ?? registered?.get(id) ?? 0, detail};
    });
    const shinyMode = Boolean(doc.querySelector("#screen-pokedex.active #dex-shiny")?.classList.contains("on"));
    const signature = JSON.stringify([filter, shinyMode, rows]);
    if (signature !== compactSignature || compact?.hidden) {
      compactSignature = signature;
      renderCompact(grid, rows, shinyMode);
    } else if (compact && grid.nextElementSibling !== compact) {
      grid.after(compact);
    }
    grid.setAttribute("data-pkc-dex-compact-source", "");
  }

  function draw() {
    if (doc.hidden) return;
    const grid = doc.querySelector("#screen-pokedex.active #dex-regions");
    if (!grid) {
      syncObserver(null);
      legend.remove();
      group.remove();
      active.remove();
      removeCompact();
      return;
    }
    let raw;
    try { raw = doc.defaultView?.localStorage?.getItem("gachamon-save-v1") ?? localStorage.getItem("gachamon-save-v1"); } catch {
      try { raw = localStorage.getItem("gachamon-save-v1"); } catch { raw = null; }
    }
    if (raw !== lastRaw) {
      lastRaw = raw;
      registered = readDexRegistration(raw);
      seenNormal = null;
      seenShiny = null;
      try {
        const parsed = JSON.parse(raw);
        if (parsed?.seen && typeof parsed.seen === "object") seenNormal = parsed.seen;
        if (parsed?.seenShiny && typeof parsed.seenShiny === "object") seenShiny = parsed.seenShiny;
      } catch {}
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
      clearFilter(grid);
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
    group.remove();
    active.remove();
    removeCompact();
    doc.querySelector("#dex-regions")?.removeAttribute("data-pkc-dex-compact-source");
    style.remove();
  };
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
