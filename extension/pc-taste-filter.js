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

const pcCompactRegions = [
  ["kanto", "관동", 151], ["johto", "성도", 251], ["hoenn", "호연", 386],
  ["sinnoh", "신오", 493], ["unova", "하나", 649], ["kalos", "칼로스", 721],
];
const pcCompactTierLabels = {common: "일반", uncommon: "조금 드묾", rare: "드묾", legendary: "전설", mega: "메가"};
const pcCompactRanks = ["", "I", "II", "III", "IV", "V"];

function pcCompactBase(id) {
  const numeric = Number(id);
  const formBase = typeof dexSpeciesData !== "undefined" ? dexSpeciesData.formBase?.[id] ?? dexSpeciesData.formBase?.[numeric] : undefined;
  if (formBase != null) return Number(formBase);
  if (numeric === 90025 || numeric === 90225) return 25;
  return numeric > 721 ? Math.floor(numeric / 100) : numeric;
}
function pcCompactRegion(id) {
  const base = pcCompactBase(id);
  return pcCompactRegions.find(([, , max]) => base <= max)?.[0] ?? null;
}
function pcCompactTier(id) {
  const dex = typeof gameData !== "undefined" ? gameData.dex?.[id] : null;
  if (dex?.mega) return "mega";
  const base = pcCompactBase(id);
  const baseDex = base !== Number(id) && typeof gameData !== "undefined" ? gameData.dex?.[base] : null;
  if (dex?.legendary || dex?.mythical || baseDex?.legendary || baseDex?.mythical) return "legendary";
  const rarityValue = typeof shinyTradeData !== "undefined"
    ? shinyTradeData.rarity?.[id] ?? shinyTradeData.rarity?.[base] : undefined;
  const rarity = Number(rarityValue);
  if (rarityValue == null || !Number.isFinite(rarity)) return null;
  return ["common", "uncommon", "rare"][Math.max(0, Math.min(2, rarity))];
}
function pcCompactSpeciesName(id) {
  const dex = typeof gameData !== "undefined" ? gameData.dex?.[id] : null;
  return dex?.name ? String(dex.name) : "#" + id;
}
function pcCompactFamilyNames(id) {
  const dex = typeof gameData !== "undefined" ? gameData.dex : null;
  if (!dex) return [pcCompactSpeciesName(id)];
  const names = [];
  const base = pcCompactBase(id);
  const family = typeof dexSpeciesData !== "undefined" ? dexSpeciesData.family : null;
  const root = family?.[base] ?? family?.[String(base)] ?? base;
  for (const key of Object.keys(dex)) {
    const numeric = Number(key);
    if (numeric > 721) continue;
    if ((family?.[numeric] ?? family?.[key] ?? numeric) === root && dex[key]?.name) names.push(String(dex[key].name));
  }
  const own = dex[id]?.name;
  if (own && !names.includes(String(own))) names.push(String(own));
  return names.length ? names : [pcCompactSpeciesName(id)];
}
function pcCompactSprite(id, shiny) {
  const rev = "?i=2012";
  return `assets/pokemon/${shiny ? "shiny/" : ""}${id}.png${rev}`;
}

// The PC screen shows every owned Pokémon outside the active team (pcMons()),
// plus the away copies (daycare, underground, trade) the game also lists there.
function pcCompactMons(save) {
  const list = [];
  if (!save || typeof save !== "object") return list;
  const packed = save.fmt === 2;
  const rows = packed ? save.mz?.m : save.mons;
  const team = new Set((Array.isArray(save.team) ? save.team : []).map(String));
  const seen = new Set();
  const push = (row, away) => {
    if (!row || typeof row !== "object") return;
    const isPacked = Array.isArray(row);
    const rawUid = isPacked ? row[0] : row.uid;
    if (rawUid == null) return;
    const uid = String(rawUid);
    if (seen.has(uid)) return;
    const extras = isPacked ? row[7] ?? {} : row;
    const id = Number(isPacked ? row[1] : row.id);
    if (!id) return;
    const level = Number(isPacked ? row[2] : row.level);
    seen.add(uid);
    list.push({
      uid, id, level: Number.isFinite(level) && level > 0 ? level : 1,
      shiny: Boolean(extras.shiny), fav: Boolean(extras.fav),
      rank: Math.max(0, Math.min(5, Math.floor(Number(extras.rank) || 0))),
      taste: extras.taste ?? row.taste ?? null,
      away: Boolean(away),
    });
  };
  if (Array.isArray(rows)) for (const row of rows) {
    const isPacked = Array.isArray(row);
    const uid = String(isPacked ? row[0] : row?.uid);
    if (team.has(uid)) continue;
    push(row, false);
  }
  for (const entry of save.pension?.mons ?? []) push(entry?.mon ?? entry, true);
  for (const slot of save.under?.slots ?? []) for (const mon of slot?.mons ?? []) if (!mon?.lent) push(mon, true);
  return list;
}

// The game keeps its PC filters (search, types, region, rarity, shiny, fav, …) in
// private state, so read the active filter chips and search box it renders.
function pcReadGameFilter(doc, screen) {
  const filter = {q: "", types: new Set(), regions: new Set(), tiers: new Set(),
    shiny: false, fav: false, evo: false, rank: false, mega: false};
  const active = screen?.querySelector("#pc-active");
  if (active) for (const pill of active.querySelectorAll("[data-clear]")) {
    const [key, value] = String(pill.dataset?.clear ?? pill.getAttribute("data-clear") ?? "").split(":");
    if (key === "q") filter.q = String(pill.textContent ?? "").replace(/[«»✕]/g, "").trim();
    else if (key === "type" && value) filter.types.add(value);
    else if (key === "region" && value) filter.regions.add(value);
    else if (key === "tier" && value) filter.tiers.add(value);
    else if (key === "shiny") filter.shiny = true;
    else if (key === "fav") filter.fav = true;
    else if (key === "evo") filter.evo = true;
    else if (key === "rank") filter.rank = true;
    else if (key === "mega") filter.mega = true;
  }
  const search = screen?.querySelector("#pc-search");
  if (search && typeof search.value === "string" && search.value.trim()) filter.q = search.value.trim();
  return filter;
}

function pcMatchGameFilter(mon, filter) {
  const dex = typeof gameData !== "undefined" ? gameData.dex?.[mon.id] : null;
  if (filter.q) {
    const query = String(filter.q).trim().toLowerCase();
    if (query) {
      const names = pcCompactFamilyNames(mon.id).map(name => String(name).toLowerCase());
      const numbers = [String(mon.id), String(pcCompactBase(mon.id))];
      if (!names.some(name => name.includes(query)) && !numbers.includes(query)) return false;
    }
  }
  if (filter.types.size && !(dex?.types ?? []).some(type => filter.types.has(type))) return false;
  if (filter.regions.size && !filter.regions.has(pcCompactRegion(mon.id))) return false;
  if (filter.tiers.size && !filter.tiers.has(pcCompactTier(mon.id))) return false;
  if (filter.shiny && !mon.shiny) return false;
  if (filter.fav && !mon.fav) return false;
  if (filter.mega && !dex?.mega) return false;
  return true;
}

function pcFilterSummary(filter) {
  const labels = [];
  if (filter.q) labels.push(`검색 «${filter.q}»`);
  for (const type of filter.types) labels.push(type);
  for (const region of filter.regions) {
    labels.push(pcCompactRegions.find(([key]) => key === region)?.[1] ?? region);
  }
  for (const tier of filter.tiers) labels.push(pcCompactTierLabels[tier] ?? tier);
  if (filter.shiny) labels.push("이로치");
  if (filter.fav) labels.push("즐겨찾기");
  if (filter.mega) labels.push("메가");
  if (filter.evo || filter.rank) labels.push("진화·랭크 필터 미반영");
  return labels;
}

function pcDispatchClick(doc, target) {
  const view = doc.defaultView;
  const Ctor = view?.MouseEvent || view?.Event ||
    (typeof MouseEvent !== "undefined" ? MouseEvent : null) ||
    (typeof Event !== "undefined" ? Event : null);
  let event = null;
  if (Ctor) {
    try { event = new Ctor("click", {bubbles: true, cancelable: true}); } catch {}
  }
  if (!event) event = {type: "click", bubbles: true, cancelable: true};
  target.dispatchEvent(event);
}

// Reuse the game's own #pc-grid click handler (monDetail) by dispatching a click
// through a temporary .pc-cell in the (hidden) original grid. The handler reads
// only the element's dataset.uid, so the detail card opens for mons whose real
// cell is outside the mounted VGrid blocks too.
function pcOpenDetail(doc, grid, uid) {
  const proxy = doc.createElement("div");
  proxy.className = "pc-cell";
  proxy.dataset.uid = uid;
  proxy.setAttribute("aria-hidden", "true");
  grid.append(proxy);
  pcDispatchClick(doc, proxy);
  proxy.remove();
}

function watchPcTasteFilter(doc, getBorder = () => "xp") {
  const marker = "data-pkc-taste";
  const compactHidden = "data-pkc-taste-compact-hidden";
  const wrapAttr = "data-pkc-cg-pc-wrap";
  const highlight = "data-pkc-pc-taste-border";
  const style = doc.createElement("style");
  style.textContent = `
    #screen-team .pc-sticky > .pkc-taste-filter { display:flex; align-items:center; flex-wrap:wrap; gap:.5rem; margin:.3rem 0 0; font-size:.85rem; }
    .pkc-taste-filter select { max-width:100%; color:inherit; background:#202a3c; border:1px solid #59647a; border-radius:.4rem; padding:.25rem .4rem; font:inherit; }
    .pkc-taste-summary { font-size:.75rem; opacity:.82; }
    .pkc-taste-summary[hidden] { display:none !important; }
    #pc-grid[${compactHidden}] { display:none !important; }
    [${wrapAttr}][hidden] { display:none !important; }
    /* Compact PC grid shown only while a Pokéblock filter is active. 5 columns like #pc-grid. */
    .pkc-cg-pc {
      display:grid; grid-template-columns:repeat(5,minmax(0,1fr)); gap:var(--s1, 6px); padding:var(--s2, 8px);
      align-content:start; background:#141a2e;
      background-image:linear-gradient(rgba(255,255,255,.04) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.04) 1px,transparent 1px);
      background-size:20px 20px; border-radius:var(--radius, 12px); border:2px solid var(--line, #2c3550); min-height:120px;
    }
    .pkc-cg-cell {
      position:relative; aspect-ratio:1; min-width:0; display:flex; flex-direction:column; align-items:center; justify-content:center;
      gap:1px; padding:2px 2px 14px; background:#ffffff0f; border:2px solid #33405c; border-radius:7px 7px 7px 16px;
      color:inherit; font:inherit; cursor:pointer; overflow:hidden;
    }
    .pkc-cg-cell:hover { transform:translateY(-2px); border-color:#ffffff4d; }
    .pkc-cg-spr { display:flex; align-items:center; justify-content:center; width:100%; pointer-events:none; }
    .pkc-cg-spr img { width:min(56px, 86%); height:auto; aspect-ratio:1; object-fit:contain; image-rendering:pixelated; pointer-events:none; }
    .pkc-cg-name { max-width:100%; font-size:10.5px; line-height:1.15; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
    .pkc-cg-meta {
      position:absolute; left:0; right:0; bottom:2px; display:flex; align-items:center; justify-content:center; gap:3px;
      font-size:10px; font-weight:700; line-height:1.1; text-shadow:0 1px 2px #000;
    }
    .pkc-cg-rank { padding:0 3px; border-radius:4px; background:#263348; font-size:9px; }
    .pkc-cg-empty { margin:10px; padding:12px; text-align:center; opacity:.85; }
    [${highlight}] [${marker}="atk"] { border-color:#ff9e77 !important; }
    [${highlight}] [${marker}="spa"] { border-color:#4ea3ff !important; }
    [${highlight}] [${marker}="other"] { border-color:#6de6b7 !important; }
    [${highlight}] [${marker}="partial"] { border-color:#aab7cc !important; border-style:dashed !important; }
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
  select.value = "all";
  const summary = doc.createElement("span");
  summary.className = "pkc-taste-summary";
  summary.dataset.pkcTasteSummary = "";
  summary.hidden = true;
  filter.append(select, summary);
  let lastSave, categories, lastSaveState, activeGrid, compact, compactSignature = "";
  const marked = new Set();
  function clear(cell) {
    cell.removeAttribute(marker);
  }
  function ensureCompact(grid) {
    if (!compact) {
      compact = doc.createElement("div");
      compact.dataset.pkcCgPcWrap = "";
      compact.hidden = true;
      compact.addEventListener("click", event => {
        const cell = event.target?.closest?.("[data-pkc-cg-uid]");
        if (!cell) return;
        event.preventDefault?.();
        event.stopPropagation?.();
        const source = compact.__grid;
        if (source?.isConnected) pcOpenDetail(doc, source, cell.dataset.pkcCgUid);
      });
    }
    compact.__grid = grid;
    if (grid.nextElementSibling !== compact) grid.after(compact);
    return compact;
  }
  function buildCell(mon) {
    const category = pcTasteCategory(mon.taste) ?? "none";
    const name = pcCompactSpeciesName(mon.id);
    const cell = doc.createElement("button");
    cell.type = "button";
    cell.className = "pkc-cg-cell";
    cell.dataset.pkcCgUid = mon.uid;
    if (category !== "none") cell.dataset.pkcTaste = category;
    const parts = [name, `Lv.${mon.level}`];
    if (mon.rank > 0) parts.push(`랭크 ${pcCompactRanks[mon.rank] ?? mon.rank}`);
    parts.push(category === "none" ? "포록 없음" : pcTasteFilters[category] ?? category);
    cell.setAttribute("title", parts.join(" · "));
    cell.setAttribute("aria-label", parts.join(" · "));
    const spr = doc.createElement("span");
    spr.className = "pkc-cg-spr";
    const img = doc.createElement("img");
    img.src = pcCompactSprite(mon.id, mon.shiny);
    img.alt = "";
    img.loading = "lazy";
    img.decoding = "async";
    spr.append(img);
    const nameEl = doc.createElement("span");
    nameEl.className = "pkc-cg-name";
    nameEl.textContent = name;
    const meta = doc.createElement("span");
    meta.className = "pkc-cg-meta";
    const level = doc.createElement("span");
    level.className = "pkc-cg-lv";
    level.textContent = `Lv.${mon.level}`;
    meta.append(level);
    if (mon.rank > 0) {
      const rank = doc.createElement("span");
      rank.className = "pkc-cg-rank";
      rank.textContent = pcCompactRanks[mon.rank] ?? String(mon.rank);
      meta.append(rank);
    }
    cell.append(spr, nameEl, meta);
    return cell;
  }
  function renderCompact(grid, active, mons, category, gameFilter, borderTaste) {
    const wrap = ensureCompact(grid);
    if (!active) {
      wrap.hidden = true;
      wrap.removeAttribute(highlight);
      if (compactSignature !== "") {
        compactSignature = "";
        wrap.replaceChildren();
      }
      return 0;
    }
    const matched = mons.filter(mon => (pcTasteCategory(mon.taste) ?? "none") === category &&
      pcMatchGameFilter(mon, gameFilter));
    const labels = pcFilterSummary(gameFilter);
    const signature = JSON.stringify([category, borderTaste, labels, matched.map(mon =>
      [mon.uid, mon.id, mon.level, mon.shiny, mon.rank, mon.fav, pcTasteCategory(mon.taste) ?? "none"])]);
    wrap.hidden = false;
    wrap.toggleAttribute(highlight, borderTaste);
    if (signature !== compactSignature) {
      compactSignature = signature;
      wrap.replaceChildren();
      if (!matched.length) {
        const empty = doc.createElement("p");
        empty.className = "pkc-cg-empty";
        empty.dataset.pkcCgEmpty = "";
        empty.textContent = "해당하는 포켓몬이 없습니다.";
        wrap.append(empty);
      } else {
        const list = doc.createElement("div");
        list.className = "pkc-cg-pc";
        list.dataset.pkcCgPc = "";
        for (const mon of matched) list.append(buildCell(mon));
        wrap.append(list);
      }
    }
    return matched.length;
  }
  function draw() {
    const screen = !doc.hidden ? doc.querySelector("#screen-team.active") : null;
    const grid = screen?.querySelector("#pc-grid");
    if (activeGrid !== grid) activeGrid?.removeAttribute(highlight);
    activeGrid = grid || null;
    const toolbar = grid && screen.querySelector(".pc-sticky > .pc-filters");
    if (!grid) {
      filter.remove();
      compact?.remove();
      compact = null;
      compactSignature = "";
      for (const cell of marked) clear(cell);
      marked.clear();
      return;
    }
    if (toolbar && toolbar.nextElementSibling !== filter) toolbar.after(filter);
    if (!toolbar) filter.remove();
    const borderTaste = getBorder() === "taste";
    if (grid.hasAttribute(highlight) !== borderTaste) {
      grid.toggleAttribute(highlight, borderTaste);
    }
    let raw = null;
    try { raw = localStorage.getItem("gachamon-save-v1"); } catch {}
    if (raw !== lastSave) {
      lastSave = raw;
      lastSaveState = null;
      categories = null;
      try {
        lastSaveState = JSON.parse(raw);
        categories = pcTasteByUid(lastSaveState);
      } catch { lastSaveState = null; categories = null; }
    }
    if (!Object.hasOwn(pcTasteFilters, select.value)) select.value = "all";
    const selected = select.value;
    const compactActive = Boolean(toolbar && categories && selected !== "all" && lastSaveState);
    if (compactActive && lastSaveState) {
      const gameFilter = pcReadGameFilter(doc, screen);
      const mons = pcCompactMons(lastSaveState);
      const count = renderCompact(grid, true, mons, selected, gameFilter, borderTaste);
      const labels = pcFilterSummary(gameFilter);
      const text = [`PC ${count}마리`, ...labels].join(" · ");
      if (summary.textContent !== text) summary.textContent = text;
      summary.hidden = false;
    } else {
      renderCompact(grid, false, [], selected, null, borderTaste);
      if (summary.textContent) summary.textContent = "";
      summary.hidden = true;
    }
    grid.toggleAttribute(compactHidden, compactActive);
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
  select.addEventListener("change", draw);
  doc.addEventListener("visibilitychange", draw);
  doc.addEventListener("click", draw, true);
  const timer = setInterval(draw, 350);
  draw();
  return () => {
    clearInterval(timer);
    doc.removeEventListener?.("visibilitychange", draw);
    doc.removeEventListener?.("click", draw, true);
    filter.remove();
    style.remove();
    compact?.remove();
    compact = null;
    activeGrid?.removeAttribute(highlight);
    activeGrid?.removeAttribute(compactHidden);
    for (const cell of marked) clear(cell);
    marked.clear();
  };
}
