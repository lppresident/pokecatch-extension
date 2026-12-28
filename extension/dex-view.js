"use strict";

function setupDexView(data) {
  const get = (id) => document.getElementById(id);
  const open = get("open-dex-view");
  const panel = get("dex-view");
  const tradeTab = get("open-trade-view");
  const sendButton = get("dex-send");
  const receiveButton = get("dex-receive");
  const level100Button = get("dex-level100");
  const ownedButton = get("dex-owned");
  const missingButton = get("dex-missing");
  const shinyButton = get("dex-shiny-missing");
  const breedOwnedButton = get("dex-breed-owned");
  const evolveOwnedButton = get("dex-evolve-owned");
  const breedMissingButton = get("dex-breed-missing");
  const completionButton = get("dex-completion");
  const help = get("dex-completion-help");
  const searchUrl = "https://lppresident.github.io/pokecatch-extension/";
  const query = get("dex-query");
  const region = get("dex-region");
  const copies = get("dex-copies");
  const tier = get("dex-tier");
  const list = get("dex-results");
  const count = get("dex-count");
  const more = get("dex-more");
  const {rarity, baseOf, familyOf, regionOf, fillRegions} = globalThis.pokecatchDexFilters;
  const species = Object.entries(gameData.dex).flatMap(([key, mon]) => {
    const id = Number(key);
    return id >= 1 && id <= 721 && !mon.mega ? [{id, name: mon.name}] : [];
  });
  const registerSet = (ids) => Array.isArray(ids)
    ? new Set(ids.filter((id) => !gameData.dex[id]?.mega).map(baseOf)) : null;
  const normalize = (value) => value.normalize("NFKC").replace(/\s+/g, "").toLowerCase();
  const families = new Map();
  for (const [id, mon] of Object.entries(gameData.dex)) {
    const key = familyOf(+id);
    if (!families.has(key)) families.set(key, []);
    families.get(key).push(normalize(mon.name));
  }
  const labels = ["흔함", "조금 드묾", "드묾", "전설", "유일", "지존"];
  const pageSize = 40;
  let mode = "normal";
  let sources = {};
  let matches = [];
  let shown = 0;
  const regionLabels = new Map([["kanto","관동"],["johto","성도"],["hoenn","호연"],["sinnoh","신오"],["unova","하나"],["kalos","칼로스"],["other","기타"]]);
  const closedRegions = new Set();
  const regionPageSize = 16;

  function createDexCard(row) {
      const li = document.createElement("li");
      li.className = "dex-card";
      const name = document.createElement("span");
      name.className = "dex-card-name";
      const grade = labels[rarity[row.id]];
      li.dataset.rarity = grade ? String(rarity[row.id]) : "unknown";
      li.title = [row.name, grade].filter(Boolean).join(" · ");
      const number = document.createElement("small");
      number.className = "dex-card-number";
      number.textContent = "No." + String(baseOf(row.id)).padStart(3, "0");
      const icons = document.createElement("span");
      icons.className = "dex-card-icons";
      const text = document.createElement("span");
      text.className = "dex-card-label";
      text.textContent = row.name;
      if (mode === "completion") {
        const link = document.createElement("a");
        link.href = searchUrl + "?pokemon=" + row.id + "#locations";
        link.target = "_blank";
        link.rel = "noopener";
        const icon = globalThis.pokemonIcons.icon(row.id);
        if (icon) icons.append(icon);
        link.className = "dex-card-link";
        link.append(icons, number, text);
        name.append(link);
      } else {
        const shinyOnly = ["shiny", "breedOwned", "evolveOwned", "breedMissing"].includes(mode) || (row.quantity > 0 && row.shiny === row.quantity);
        if (row.shiny > 0 && !shinyOnly) {
          const shinyIcon = globalThis.pokemonIcons.icon(row.id, true);
          if (shinyIcon) icons.append(shinyIcon);
        }
        const icon = globalThis.pokemonIcons.icon(row.id, shinyOnly);
        if (icon) icons.append(icon);
        name.append(icons, number, text);
      }
      const details = document.createElement("small");
      details.className = "dex-card-details";
      const quantity = row.quantity ? row.quantity + "마리" + (row.shiny ? " · ✦ " + row.shiny : "") : "";
      details.textContent = [
        row.quantity === 0 ? "미보유" : quantity,
        row.maxLevel > 0 && "최고 Lv." + row.maxLevel,
        mode === "send" && "보낼 수 있음 " + row.spare + "마리",
        row.growthOnly && "육성 전용",
      ].filter(Boolean).join(" · ");
      details.hidden = !details.textContent;
      if ((mode === "owned" || mode === "send" || mode === "level100") && row.count >= 2 && row.maxLevel >= 100) {
        li.classList.add("dex-level100-row");
        const badges = document.createElement("div");
        badges.className = "dex-level100-badges";
        const stockBadge = document.createElement("span");
        stockBadge.textContent = "Lv.100+ " + row.level100Count + "/" + row.count + "마리";
        badges.append(stockBadge);
        const spareBadge = document.createElement("strong");
        spareBadge.className = row.level100Spare > 0 ? "dex-level100-spare" : "dex-level100-retained";
        spareBadge.textContent = row.level100Spare > 0 ? "교환 가능 " + row.level100Spare + "마리" : "만렙 여분 없음";
        badges.append(spareBadge);
        const meta = document.createElement("div");
        meta.className = "dex-row-meta";
        meta.append(details, badges);
        li.append(name, meta);
      } else li.append(name, details);
      if (row.missingStages?.length) {
        const gap = document.createElement("small");
        gap.className = "dex-evolution-replacement";
        gap.textContent = (mode === "evolveOwned" ? "진화 이로치 미등록 · " : "계열 이로치 미등록 · ") + row.missingStages.map(id => gameData.dex[id]?.name ?? id).join(" · ");
        name.append(gap);
      }
      if (row.evolutionSources?.length && copies.value !== "shiny") {
        const replacement = document.createElement("small");
        replacement.className = "dex-evolution-replacement";
        replacement.textContent = row.evolutionSources.map(({target, count}) =>
          "진화 교체 · " + (gameData.dex[target]?.name ?? target) + " " + count + "마리").join(" · ");
        name.append(replacement);
      }
      if (mode === "shiny" || (mode === "receive" && !row.growthOnly)) {
        const action = document.createElement("button");
        action.type = "button";
        action.className = "dex-card-action";
        action.textContent = "↔";
        action.title = row.name + " 교환 목표";
        action.setAttribute("aria-label", row.name + " 교환 목표");
        action.addEventListener("click", () => {
          activateTab(true);
          shinyTradePanel.setTarget(mode === "shiny" ? "shiny" : "level", row.id);
        });
        li.append(action);
      }
      return li;
  }

  function appendRows() {
    for (const row of matches.slice(shown, shown + pageSize)) list.append(createDexCard(row));
    shown = Math.min(shown + pageSize, matches.length);
    more.hidden = shown >= matches.length;
  }

  // Keep the existing priority ordering inside each region; the overall view
  // shows every matching region immediately, with bounded per-region batches.
  function renderRegionGroups() {
    const groups = new Map();
    for (const row of matches) {
      const key = regionOf(row.id) || "other";
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(row);
    }
    for (const [key, title] of regionLabels) {
      const rows = groups.get(key);
      if (!rows?.length) continue;
      const section = document.createElement("li");
      section.className = "dex-region-section";
      const details = document.createElement("details");
      details.open = !closedRegions.has(key);
      const summary = document.createElement("summary");
      const label = document.createElement("strong");
      label.textContent = title;
      const total = document.createElement("small");
      total.textContent = rows.length + "종";
      summary.append(label, total);
      const cards = document.createElement("ul");
      cards.className = "dex-region-grid";
      const next = document.createElement("button");
      next.className = "dex-region-more";
      next.type = "button";
      let loaded = 0;
      function load() {
        const end = Math.min(loaded + regionPageSize, rows.length);
        for (const row of rows.slice(loaded, end)) cards.append(createDexCard(row));
        loaded = end;
        next.hidden = loaded >= rows.length;
        next.textContent = title + " 더 보기 (" + loaded + "/" + rows.length + ")";
      }
      details.addEventListener("toggle", () => {
        if (!details.isConnected) return;
        if (details.open) {
          closedRegions.delete(key);
          if (!loaded) load();
        } else closedRegions.add(key);
      });
      next.addEventListener("click", load);
      next.hidden = true;
      if (details.open) load();
      details.append(summary, cards, next);
      section.append(details);
      list.append(section);
    }
    more.hidden = true;
  }

  function shownCopies(row) {
    if (!copies.value) return row;
    const shiny = copies.value === "shiny";
    const quantity = shiny ? row.shinyCount ?? row.shiny : row.normalCount ?? row.quantity - row.shiny;
    const maxLevel = shiny ? row.shinyMaxLevel : row.normalMaxLevel;
    const level100Count = shiny ? row.shinyLevel100Count : row.normalLevel100Count;
    const eligible = data.tradeGuide?.send.filter(copy => copy.id === row.id && Boolean(copy.shiny) === shiny) ?? [];
    return {...row, quantity, count: quantity, shiny: shiny ? quantity : 0, maxLevel, level100Count,
      spare: eligible.length, level100Spare: eligible.filter(copy => copy.level >= 100).length};
  }

  function render() {
    const showMissing = mode !== "owned";
    ownedButton.setAttribute("aria-pressed", String(!showMissing));
    missingButton.setAttribute("aria-pressed", String(mode === "normal"));
    shinyButton.setAttribute("aria-pressed", String(mode === "shiny"));
    breedOwnedButton.setAttribute("aria-pressed", String(mode === "breedOwned"));
    evolveOwnedButton.setAttribute("aria-pressed", String(mode === "evolveOwned"));
    breedMissingButton.setAttribute("aria-pressed", String(mode === "breedMissing"));
    const completion = mode === "completion";
    completionButton.setAttribute("aria-pressed", String(completion));
    help.hidden = !completion;
    tier.hidden = completion;
    sendButton.setAttribute("aria-pressed", String(mode === "send"));
    level100Button.setAttribute("aria-pressed", String(mode === "level100"));
    receiveButton.setAttribute("aria-pressed", String(mode === "receive"));
    get("dex-receive-help").hidden = mode !== "receive";
    const copiesMode = ["owned", "send", "level100"].includes(mode);
    copies.hidden = !copiesMode;
    let regional = sources[mode].filter(({id}) => !region.value || regionOf(id) === region.value);
    if (copiesMode && copies.value) {
      regional = regional.map(shownCopies).filter(row => row.quantity > 0 &&
        (mode !== "send" || row.spare > 0) && (mode !== "level100" || row.count >= 2 && row.maxLevel >= 100));
    }
    const text = normalize(query.value);
    matches = regional.filter(({id, name, registered}) =>
      (completion ? !registered : !tier.value || rarity[id] === Number(tier.value)) &&
      (!text || normalize(name).includes(text) || families.get(familyOf(id))?.some(value => value.includes(text))))
      .sort((a, b) => {
        if (["owned", "send", "level100"].includes(mode)) {
          const priority = row => (row.level100Spare > 0 ? 2 : row.count >= 2 && row.maxLevel >= 100 ? 1 : 0);
          return priority(b) - priority(a) || (b.level100Spare || 0) - (a.level100Spare || 0) || a.id - b.id;
        }
        return a.id - b.id;
      });
    const scope = {owned: "현재 보유", normal: "일반 미등록", shiny: "이로치 미등록", breedOwned: "계열 미등록 · 이로치 보유", evolveOwned: "진화 미등록 · 이로치 보유", breedMissing: "계열 미등록 · 이로치 미보유", send: "보낼 후보", level100: "Lv.100 중복 보유", receive: "받을 후보 · Lv.100 미보유"}[mode];
    const total = showMissing ? "" : " · 총 " + matches.reduce((sum, row) => sum + row.quantity, 0) + "마리";
    if (completion) {
      const left = regional.filter(({registered}) => !registered).length;
      count.textContent = `${regional.length - left}/${regional.length}종 등록 · ${left ? "미등록 " + left + "종" : "이로치 확률 ×2 해금"}`;
    } else {
      const spareCount = matches.reduce((sum, row) => sum + (row.level100Spare || 0), 0);
      const spareTotal = ["owned", "send", "level100"].includes(mode) ? " · 만렙 여분 " + spareCount + "마리" : "";
      count.textContent = `${scope} · ${matches.length}종${total}${spareTotal}`;
    }
    list.dataset.mode = mode;
    list.dataset.grouped = String(!region.value);
    list.replaceChildren();
    shown = 0;
    if (!region.value) renderRegionGroups();
    else appendRows();
  }

  function activateTab(exchange) {
    showGuideView(exchange ? "trade" : "dex");
    panel.hidden = false;
    panel.setAttribute("aria-label", exchange ? "교환" : "내 도감");
    open.setAttribute("aria-expanded", String(!exchange));
    tradeTab.setAttribute("aria-expanded", String(exchange));
    get("dex-list").hidden = exchange;
    get("shiny-trade").hidden = !exchange;
    if (exchange) shinyTradePanel.update(data);
    else render();
  }
  sendButton.addEventListener("click", () => { mode = "send"; render(); });
  level100Button.addEventListener("click", () => { mode = "level100"; render(); });
  receiveButton.addEventListener("click", () => { mode = "receive"; render(); });
  for (const [button, exchange] of [[open, false], [tradeTab, true]]) {
    button.addEventListener("click", () => {
      if (button.getAttribute("aria-expanded") === "true") {
        showGuideView("game");
        return;
      }
      activateTab(exchange);
      void refreshGame(true);
    });
  }
  ownedButton.addEventListener("click", () => { mode = "owned"; render(); });
  missingButton.addEventListener("click", () => { mode = "normal"; render(); });
  shinyButton.addEventListener("click", () => { mode = "shiny"; render(); });
  breedOwnedButton.addEventListener("click", () => { mode = "breedOwned"; render(); });
  evolveOwnedButton.addEventListener("click", () => { mode = "evolveOwned"; render(); });
  breedMissingButton.addEventListener("click", () => { mode = "breedMissing"; render(); });
  completionButton.addEventListener("click", () => {
    mode = "completion";
    if (!region.value) region.value = region.options[region.options.length - 1].value;
    render();
  });
  query.addEventListener("input", render);
  copies.addEventListener("change", render);
  tier.addEventListener("change", render);
  region.addEventListener("change", render);
  more.addEventListener("click", appendRows);
  function setData(next) {
    data = next;
    const registered = registerSet(data.registeredDex);
    const shinyOwned = shinyDexOwnedSpecies(data.ownedDex);
    const registeredShiny = Array.isArray(data.registeredShinyDex)
      ? shinyDexSeen(data.registeredShinyDex, shinyOwned) : null;
    const stock = new Map((data.tradeGuide?.rows ?? []).map(row => [row.id, row]));
    const evolutionSources = new Map();
    if (typeof levelTradeEvolutionSources === "function") {
      for (const source of levelTradeEvolutionSources(data, 0)) {
        if (!evolutionSources.has(source.id)) evolutionSources.set(source.id, []);
        evolutionSources.get(source.id).push(source);
      }
    }
    const owned = data.ownedDex.map(row => ({
      ...row, ...stock.get(row.id), evolutionSources: evolutionSources.get(row.id), name: gameData.dex[row.id]?.name ?? "도감 #" + row.id,
    }));
    const send = owned.filter(row => row.spare > 0);
    const level100 = owned.filter(row => row.count >= 2 && row.maxLevel >= 100);
    level100Button.textContent = "Lv.100 중복 보유 · " + level100.length + "종";
    const receive = dexTradeReceiveCandidates(data);
    const missing = (shiny, seen) => seen ? species.filter(({id}) =>
      id <= data.dexEnd && !seen.has(id) && (!shiny || shinyBonusSpecies.has(id))) : [];
    const completionSet = new Set((data.registeredCompletion ?? []).filter(id => !gameData.dex[id]?.mega)
      .map(id => shinyDexData.formBase[id] ?? id));
    const dexLimit = Math.max(data.dexEnd, ...owned.map(({id}) => baseOf(id)).filter(id => id <= 721));
    const completion = Object.entries(gameData.dex).flatMap(([key, mon]) => {
      const id = Number(key);
      return id <= dexLimit && id <= 721 ? [{id, name: mon.name, registered: completionSet.has(id)}] : [];
    });
    const gaps = registeredShiny ? shinyDexBreedingGaps(registeredShiny, shinyTradeData.evolutions) : new Map();
    const breeding = species.flatMap(row => {
      const missingStages = gaps.get(row.id);
      if (!missingStages) return [];
      const quantity = shinyOwned.get(row.id) ?? 0;
      return [{...row, missingStages, quantity, shiny: quantity}];
    });
    const evolutionGaps = registeredShiny ? shinyDexEvolutionGaps(registeredShiny, shinyTradeData.evolutions) : new Map();
    const evolving = species.flatMap(row => {
      const missingStages = evolutionGaps.get(row.id);
      if (!missingStages) return [];
      const quantity = shinyOwned.get(row.id) ?? 0;
      return [{...row, missingStages, quantity, shiny: quantity}];
    });
    sources = {breedOwned: breeding.filter(row => row.shiny > 0),
      evolveOwned: evolving.filter(row => row.shiny > 0),
      breedMissing: breeding.filter(row => row.shiny === 0), owned, normal: missing(false, registered), shiny: missing(true, registeredShiny), completion, send, receive, level100};
    completionButton.disabled = !data.registeredCompletion;
    missingButton.disabled = !registered;
    shinyButton.disabled = !registeredShiny;
    breedOwnedButton.disabled = evolveOwnedButton.disabled = breedMissingButton.disabled = !registeredShiny;
    if ((mode === "normal" && !registered) || (["shiny", "breedOwned", "evolveOwned", "breedMissing"].includes(mode) && !registeredShiny)) mode = "owned";
    const selectedRegion = region.value;
    region.replaceChildren(region.options[0]);
    fillRegions(region, Math.max(data.dexEnd, ...owned.map(({id}) => baseOf(id)).filter((id) => id <= 721)));
    if ([...region.options].some(({value}) => value === selectedRegion)) region.value = selectedRegion;
    if (!panel.hidden) render();
  }
  setData(data);
  return setData;

}

function dexTradeReceiveCandidates(data, {normalOnly = false} = {}) {
  if (!data?.tradeGuide) return [];
  const {baseOf} = globalThis.pokecatchDexFilters;
  const stock = new Map();
  for (const row of data.tradeGuide.rows) {
    if (gameData.dex[row.id]?.mega) continue;
    const id = baseOf(row.id);
    const total = stock.get(id) ?? {quantity: 0, maxLevel: 0, shiny: 0};
    total.quantity += normalOnly ? row.normalCount ?? row.count - row.shinyCount : row.count;
    const maxLevel = normalOnly ? row.normalMaxLevel ?? (row.shinyCount ? 0 : row.maxLevel) : row.maxLevel;
    total.maxLevel = Math.max(total.maxLevel, maxLevel);
    if (!normalOnly) total.shiny += row.shinyCount;
    stock.set(id, total);
  }
  return Object.entries(gameData.dex).flatMap(([key, mon]) => {
    const id = Number(key);
    if (id < 1 || id > data.dexEnd || mon.mega || baseOf(id) !== id) return [];
    const row = stock.get(id) ?? {quantity: 0, maxLevel: 0, shiny: 0};
    return row.maxLevel < 100 ? [{id, name: mon.name, growthOnly: !!mon.legendary || tradeGrade(id) > 2, ...row}] : [];
  });
}
