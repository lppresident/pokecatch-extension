"use strict";

function dexShinyRegionProgress(ids) {
  if (!Array.isArray(ids)) return new Map();
  const seen = new Set(ids.filter(id => !gameData.dex[id]?.mega).map(id => shinyDexData.formBase[id] ?? id));
  return new Map(Object.entries(shinyDexData.members ?? {}).filter(([, ids]) => ids.length).map(([key, members]) => {
    const caught = members.filter(id => seen.has(id)).length;
    const stage = Math.floor(caught * 10 / members.length);
    const left = stage < 10 ? Math.ceil((stage + 1) * members.length / 10) - caught : 0;
    return [key, {bonus: stage * 2, left}];
  }));
}
function dexShinyBonusLabel(progress) {
  return "+" + progress.bonus + "% · " + (progress.left ? progress.left + "종 남음" : "최대");
}

// The family's registered history and currently owned individuals are separate.
function dexFamilyStatus(data, target) {
  const {baseOf, familyOf, rarity, shinyUnavailable} = globalThis.pokecatchDexFilters;
  const base = baseOf(target);
  const family = familyOf(base);
  const normal = Array.isArray(data.registeredDex)
    ? new Set(data.registeredDex.filter(id => !gameData.dex[id]?.mega).map(baseOf)) : null;
  const owned = new Map();
  for (const row of data.ownedDex ?? []) {
    if (gameData.dex[row.id]?.mega) continue;
    const key = baseOf(row.id);
    const entry = owned.get(key) ?? {normal: 0, shiny: 0};
    const shiny = Math.max(0, Number(row.shiny ?? row.shinyCount) || 0);
    entry.normal += Math.max(0, (Number(row.quantity ?? row.count) || 0) - shiny);
    entry.shiny += shiny;
    owned.set(key, entry);
  }
  const shiny = Array.isArray(data.registeredShinyDex)
    ? shinyDexSeen(data.registeredShinyDex.filter(id => !gameData.dex[id]?.mega), new Map([...owned].filter(([, row]) => row.shiny > 0))) : null;
  const graph = shinyDexEvolutionGraph(shinyTradeData.evolutions);
  const members = Object.entries(gameData.dex).flatMap(([key, mon]) => {
    const id = Number(key);
    return id >= 1 && id <= 721 && !mon.mega && familyOf(id) === family ? [{id, name: mon.name}] : [];
  }).sort((a, b) => a.id - b.id);
  const ownedShinies = members.filter(row => (owned.get(row.id)?.shiny ?? 0) > 0);
  const reachable = new Map(ownedShinies.map(row => [row.id, shinyDexReachable(row.id, graph.children)]));
  return members.map(row => {
    const stock = owned.get(row.id) ?? {normal: 0, shiny: 0};
    const normalRegistered = normal ? normal.has(row.id) || stock.normal > 0 : stock.normal > 0 ? true : null;
    const shinyRegistered = shiny ? shiny.has(row.id) : stock.shiny > 0 ? true : null;
    // Bonus-dex membership is authoritative for shiny display; trade exclusions are separate.
    const available = shinyBonusSpecies.has(row.id) || !(shinyUnavailable?.has(row.id));
    const unlocked = !Number.isFinite(data.dexEnd) || row.id <= data.dexEnd;
    const evolution = shinyRegistered === false && available && ownedShinies.find(source => reachable.get(source.id).has(row.id));
    const breeding = shinyRegistered === false && available && !evolution && ownedShinies.find(source =>
      source.id !== row.id && shinyDexReachable(source.id, graph.family).has(row.id));
    const rawGrade = rarity[row.id];
    const grade = Number.isInteger(rawGrade) && rawGrade >= 0 && rawGrade <= 5 ? rawGrade : undefined;
    const tradable = shinyRegistered === false && available && !shinyUnavailable?.has(row.id) && unlocked && !gameData.dex[row.id]?.legendary
      && Number.isInteger(grade) && grade >= 0 && grade <= 2
      && !shinyTradeData.oneOnly?.includes(row.id)
      && (!shinyTradeData.quests?.includes(row.id) ||
        (data.shinyTrade?.normalDex ?? []).includes(row.id) ||
        (data.shinyTrade?.gifts ?? []).includes(shinyTradeData.questFlags?.[row.id] ?? shinyTradeData.questFlags?.[family]));
    return {...row, ...stock, normalRegistered, shinyRegistered, available, unlocked, grade,
      method: evolution ? "진화 경로 · " + evolution.name : breeding ? "키우미집 후보 · " + breeding.name : null,
      trade: tradable && !evolution && !breeding};
  });
}

// One ability-bonus dex family with no currently owned shiny individual per card.
function dexMissingFamilies(data, species, dexLimit) {
  if (!Array.isArray(data.ownedDex)) return [];
  const {familyOf} = globalThis.pokecatchDexFilters;
  const familyKey = id => familyOf(shinyDexData.formBase[id] ?? id);
  const ownedFamilies = new Set(data.ownedDex
    .filter(row => Number(row.shiny ?? row.shinyCount) > 0)
    .map(row => familyKey(Number(row.id))));
  const representatives = new Map();
  for (const row of species) {
    if (row.id > dexLimit || !shinyBonusSpecies.has(row.id)) continue;
    const key = familyKey(row.id);
    if (ownedFamilies.has(key)) continue;
    const previous = representatives.get(key);
    // Family keys are the first evolutionary stage, not the smallest dex ID
    // (e.g. Pichu 172 → Pikachu 25). Until that region unlocks use the lowest
    // available stage; all current cross-region baby families are ordered by ID
    // after the baby. Ties (Tyrogue branches) use the smaller number.
    if (!previous || row.id === key || (previous.id !== key && row.id < previous.id)) {
      representatives.set(key, row);
    }
  }
  return [...representatives.values()].map(row => ({...row, quantity: 0, shiny: 0}));
}

function setupDexView(data) {
  const get = (id) => document.getElementById(id);
  const open = get("open-dex-view");
  const panel = get("dex-view");
  const tradeTab = get("open-trade-view");
  const shinyButton = get("dex-shiny-missing");
  const breedOwnedButton = get("dex-breed-owned");
  const evolveOwnedButton = get("dex-evolve-owned");
  const breedMissingButton = get("dex-breed-missing");
  const familyMissingButton = get("dex-family-missing");
  const completionButton = get("dex-completion");
  const help = get("dex-completion-help");
  const searchUrl = "https://lppresident.github.io/pokecatch-extension/";
  const query = get("dex-query");
  const region = get("dex-region");
  const copies = get("dex-copies");
  const tier = get("dex-tier");
  const list = get("dex-results");
  const count = get("dex-count");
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
  let mode = "shiny";
  const selectedTiers = new Set();
  let sources = {};
  let matches = [];
  let renderedSignature;
  let regionalShinyProgress = new Map();
  const regionLabels = new Map([["kanto","관동"],["johto","성도"],["hoenn","호연"],["sinnoh","신오"],["unova","하나"],["kalos","칼로스"],["other","기타"]]);
  const closedRegions = new Set();
  let familyOverlay, familyContent, familyClose, familyTitle, familyTrigger, familyTarget, familySignature;
  function closeFamily(restoreFocus = true) {
    if (!familyOverlay || familyOverlay.hidden) return;
    familyOverlay.hidden = true;
    familyTarget = null;
    familySignature = null;
    if (restoreFocus && familyTrigger?.isConnected) familyTrigger.focus?.();
    familyTrigger = null;
  }
  function renderFamily() {
    if (familyTarget == null) return;
    const rows = dexFamilyStatus(data, familyTarget);
    const signature = JSON.stringify([familyTarget, rows]);
    if (signature === familySignature) return;
    const name = gameData.dex[baseOf(familyTarget)]?.name ?? gameData.dex[familyTarget]?.name ?? "포켓몬";
    familyTitle.textContent = name + " 계열";
    familyContent.replaceChildren();
    const eligible = rows.filter(row => row.available && row.unlocked);
    const progress = document.createElement("p");
    progress.className = "dex-family-progress";
    const known = eligible.every(row => row.shinyRegistered !== null);
    progress.textContent = known
      ? "이로치 등록 " + eligible.filter(row => row.shinyRegistered).length + "/" + eligible.length + "종"
      : "이로치 등록 이력 확인 필요";
    familyContent.append(progress);
    const grid = document.createElement("ul");
    grid.className = "dex-family-grid";
    for (const row of rows) {
      const card = document.createElement("li");
      card.className = "dex-family-card";
      card.dataset.registered = row.shinyRegistered === true ? "yes" : row.shinyRegistered === false ? "no" : "unknown";
      if (row.id === baseOf(familyTarget)) card.dataset.selected = "true";
      const icon = globalThis.pokemonIcons.icon(row.id, row.available);
      if (icon) card.append(icon);
      const number = document.createElement("small");
      number.textContent = "No." + String(row.id).padStart(3, "0");
      const name = document.createElement("strong");
      name.textContent = row.name;
      const rarityLabel = Number.isInteger(row.grade) ? labels[row.grade] : null;
      card.dataset.rarity = rarityLabel ? String(row.grade) : "unknown";
      const badge = document.createElement("small");
      badge.className = "dex-family-rarity";
      badge.dataset.rarity = rarityLabel ? String(row.grade) : "unknown";
      badge.textContent = rarityLabel ?? "등급 확인 필요";
      const regular = document.createElement("small");
      regular.textContent = row.normalRegistered === true ? "일반 등록" : row.normalRegistered === false ? "일반 미등록" : "일반 확인 필요";
      const shiny = document.createElement("small");
      shiny.className = "dex-family-shiny";
      shiny.textContent = !row.available ? "이로치 대상 아님" : row.shinyRegistered === true ? "✓ 이로치 등록" : row.shinyRegistered === false ? "이로치 미등록" : "이로치 확인 필요";
      const stock = document.createElement("small");
      stock.textContent = "보유 " + row.normal + " · ✦ " + row.shiny;
      card.append(number, name, badge, regular, shiny, stock);
      if (!row.unlocked) {
        const lock = document.createElement("small");
        lock.textContent = "지역 미해금";
        card.append(lock);
      } else if (row.method) {
        const method = document.createElement("small");
        method.className = "dex-family-method";
        method.textContent = row.method;
        card.append(method);
      } else if (row.trade) {
        const trade = document.createElement("button");
        trade.type = "button";
        trade.textContent = "교환 목표";
        trade.setAttribute("aria-label", row.name + " 교환 목표");
        trade.addEventListener("click", () => {
          closeFamily(false);
          if (typeof setGuideTab === "function") setGuideTab("trade");
          activateTab(true);
          shinyTradePanel.setTarget("shiny", row.id);
        });
        card.append(trade);
      }
      grid.append(card);
    }
    familyContent.append(grid);
    const link = document.createElement("a");
    link.className = "dex-family-location";
    link.href = searchUrl + "?pokemon=" + baseOf(familyTarget) + "#locations";
    link.target = "_blank";
    link.rel = "noopener";
    link.textContent = "선택 포켓몬 출현 위치 ↗";
    familyContent.append(link);
    familySignature = signature;
  }
  function openFamily(id, trigger) {
    if (!familyOverlay) {
      familyOverlay = document.createElement("div");
      familyOverlay.className = "dex-family-overlay";
      familyOverlay.hidden = true;
      const dialog = document.createElement("section");
      dialog.className = "dex-family-dialog";
      dialog.setAttribute("role", "dialog");
      dialog.setAttribute("aria-modal", "true");
      dialog.setAttribute("aria-labelledby", "dex-family-title");
      const header = document.createElement("div");
      header.className = "dex-family-header";
      familyTitle = document.createElement("h3");
      familyTitle.id = "dex-family-title";
      familyClose = document.createElement("button");
      familyClose.type = "button";
      familyClose.textContent = "닫기";
      familyClose.addEventListener("click", () => closeFamily());
      header.append(familyTitle, familyClose);
      familyContent = document.createElement("div");
      familyContent.className = "dex-family-content";
      dialog.append(header, familyContent);
      familyOverlay.append(dialog);
      familyOverlay.addEventListener("click", event => { if (event.target === familyOverlay) closeFamily(); });
      familyOverlay.addEventListener("keydown", event => {
        if (event.key === "Escape") { event.preventDefault(); closeFamily(); }
        if (event.key === "Tab") {
          const focusable = [...dialog.querySelectorAll("button:not([disabled]), a[href]")];
          if (!focusable.length) return;
          const first = focusable[0], last = focusable[focusable.length - 1];
          if (event.shiftKey && event.target === first) { event.preventDefault(); last.focus(); }
          else if (!event.shiftKey && event.target === last) { event.preventDefault(); first.focus(); }
        }
      });
      panel.append(familyOverlay);
    }
    familyTarget = id;
    familyTrigger = trigger;
    familyOverlay.hidden = false;
    renderFamily();
    familyClose.focus?.();
  }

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
      const shinyOnly = ["shiny", "breedOwned", "evolveOwned", "breedMissing", "familyMissing"].includes(mode) || (row.quantity > 0 && row.shiny === row.quantity);
      if (row.shiny > 0 && !shinyOnly) {
        const shinyIcon = globalThis.pokemonIcons.icon(row.id, true);
        if (shinyIcon) icons.append(shinyIcon);
      }
      const icon = globalThis.pokemonIcons.icon(row.id, shinyOnly);
      if (icon) icons.append(icon);
      name.append(icons, number, text);
      const compactCard = ["shiny", "breedOwned", "evolveOwned", "breedMissing", "familyMissing", "completion"].includes(mode);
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
      } else if (compactCard) li.append(name);
      else li.append(name, details);
      if (!compactCard && row.missingStages?.length) {
        const gap = document.createElement("small");
        gap.className = "dex-evolution-replacement";
        gap.textContent = (mode === "evolveOwned" ? "진화 이로치 미등록 · " : "계열 이로치 미등록 · ") + row.missingStages.map(id => gameData.dex[id]?.name ?? id).join(" · ");
        name.append(gap);
      }
      if (!compactCard && row.evolutionSources?.length && copies.value !== "shiny") {
        const replacement = document.createElement("small");
        replacement.className = "dex-evolution-replacement";
        replacement.textContent = row.evolutionSources.map(({target, count}) =>
          "진화 교체 · " + (gameData.dex[target]?.name ?? target) + " " + count + "마리").join(" · ");
        name.append(replacement);
      }
      const action = document.createElement("button");
      action.type = "button";
      action.className = "dex-card-action";
      action.title = row.name + " 계열 보기";
      action.setAttribute("aria-label", row.name + " 계열 보기");
      action.setAttribute("aria-haspopup", "dialog");
      action.addEventListener("click", () => openFamily(row.id, action));
      li.append(action);
      return li;
  }

  function appendRows() {
    const batch = document.createDocumentFragment();
    for (const row of matches) batch.append(createDexCard(row));
    list.append(batch);
  }

  // Every open region shows all matches; closed regions defer card construction
  // until opened. Preserve the existing priority ordering inside each region.
  function renderRegionGroups(showRegionProgress = false, unlockedRegions = new Set()) {
    const groups = new Map();
    for (const row of matches) {
      const key = regionOf(row.id) || "other";
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(row);
    }
    for (const [key, title] of regionLabels) {
      const rows = groups.get(key) ?? [];
      const progress = regionalShinyProgress.get(key);
      const empty = !rows.length;
      const showEmpty = showRegionProgress && progress && unlockedRegions.has(key);
      const completed = empty && showEmpty && progress.bonus === 20;
      if (empty && !showEmpty) continue;
      const section = document.createElement("li");
      section.className = "dex-region-section";
      section.dataset.region = key;
      const details = document.createElement("details");
      details.open = !closedRegions.has(key);
      const summary = document.createElement(empty ? "div" : "summary");
      if (empty) summary.className = completed ? "dex-region-completed" : "dex-region-empty";
      const label = document.createElement("strong");
      label.textContent = title;
      const total = document.createElement("small");
      total.textContent = rows.length + "종";
      summary.append(label);
      if (progress) {
        const bonus = document.createElement("small");
        bonus.className = "dex-region-bonus";
        bonus.textContent = completed ? "+20% · 완료 ✓" : dexShinyBonusLabel(progress);
        bonus.title = "이로치 도감 능력치 보너스 · 다음 단계까지 남은 종";
        summary.append(bonus);
      }
      if (empty) {
        if (!completed) summary.append(total);
        section.append(summary);
        list.append(section);
        continue;
      }
      summary.append(total);
      const cards = document.createElement("ul");
      cards.className = "dex-region-grid";
      let loaded = false;
      function load() {
        if (loaded) return;
        const batch = document.createDocumentFragment();
        for (const row of rows) batch.append(createDexCard(row));
        cards.append(batch);
        loaded = true;
      }
      details.addEventListener("toggle", () => {
        if (!details.isConnected) return;
        if (details.open) {
          closedRegions.delete(key);
          load();
        } else closedRegions.add(key);
      });
      if (details.open) load();
      details.append(summary, cards);
      section.append(details);
      list.append(section);
    }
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
    shinyButton.setAttribute("aria-pressed", String(mode === "shiny"));
    breedOwnedButton.setAttribute("aria-pressed", String(mode === "breedOwned"));
    evolveOwnedButton.setAttribute("aria-pressed", String(mode === "evolveOwned"));
    breedMissingButton.setAttribute("aria-pressed", String(mode === "breedMissing"));
    familyMissingButton.setAttribute("aria-pressed", String(mode === "familyMissing"));
    const completion = mode === "completion";
    completionButton.setAttribute("aria-pressed", String(completion));
    help.hidden = !completion;
    tier.hidden = completion;
    for (const button of tier.querySelectorAll("[data-dex-tier]")) {
      button.setAttribute("aria-pressed", String(selectedTiers.has(Number(button.dataset.dexTier))));
    }
    get("dex-tier-status").textContent = selectedTiers.size ? "희귀도 · " + selectedTiers.size + "개 선택" : "희귀도 · 전체";
    const copiesMode = ["owned", "send", "level100"].includes(mode);
    copies.hidden = !copiesMode;
    let regional = sources[mode].filter(({id}) => !region.value || regionOf(id) === region.value);
    if (copiesMode && copies.value) {
      regional = regional.map(shownCopies).filter(row => row.quantity > 0 &&
        (mode !== "send" || row.spare > 0) && (mode !== "level100" || row.count >= 2 && row.maxLevel >= 100));
    }
    const text = normalize(query.value);
    matches = regional.filter(({id, name, registered}) =>
      (completion ? !registered : !selectedTiers.size || selectedTiers.has(Number(rarity[id]))) &&
      (!text || normalize(name).includes(text) || families.get(familyOf(id))?.some(value => value.includes(text))))
      .sort((a, b) => {
        if (["owned", "send", "level100"].includes(mode)) {
          const priority = row => (row.level100Spare > 0 ? 2 : row.count >= 2 && row.maxLevel >= 100 ? 1 : 0);
          return priority(b) - priority(a) || (b.level100Spare || 0) - (a.level100Spare || 0) || a.id - b.id;
        }
        return a.id - b.id;
      });
    const scope = {owned: "현재 보유", normal: "일반 미등록", shiny: "이로치 미등록", breedOwned: "계열 미등록 · 이로치 보유", evolveOwned: "진화 미등록 · 이로치 보유", breedMissing: "계열 미등록 · 이로치 미보유", familyMissing: "이로치 가족 미보유", send: "보낼 후보", level100: "Lv.100 중복 보유", receive: "받을 후보 · Lv.100 미보유"}[mode];
    const total = showMissing ? "" : " · 총 " + matches.reduce((sum, row) => sum + row.quantity, 0) + "마리";
    if (completion) {
      const left = regional.filter(({registered}) => !registered).length;
      count.textContent = `${regional.length - left}/${regional.length}종 등록 · ${left ? "미등록 " + left + "종" : "이로치 확률 ×2 해금"}`;
    } else {
      const spareCount = matches.reduce((sum, row) => sum + (row.level100Spare || 0), 0);
      const spareTotal = ["owned", "send", "level100"].includes(mode) ? " · 만렙 여분 " + spareCount + "마리" : "";
      count.textContent = `${scope} · ${matches.length}종${total}${spareTotal}`;
    }
    // Full lists can contain hundreds of cards. Do not rebuild identical results
    // on the game's periodic roster refresh (preserve scroll and open sections).
    const progress = regionalShinyProgress.get(region.value);
    if (progress) count.textContent += " · 능력치 " + dexShinyBonusLabel(progress);
    const showRegionProgress = mode === "shiny" && !text;
    const unlockedRegions = new Set([...region.options].map(option => option.value).filter(Boolean));
    for (const row of sources.shiny) unlockedRegions.add(regionOf(row.id));
    const signature = JSON.stringify([mode, region.value, copies.value, [...selectedTiers].sort(), matches, [...regionalShinyProgress], showRegionProgress, [...unlockedRegions]]);
    if (signature === renderedSignature && (!matches.length || list.childElementCount)) return;
    list.dataset.mode = mode;
    list.dataset.grouped = String(!region.value);
    list.replaceChildren();
    if (!region.value) renderRegionGroups(showRegionProgress, unlockedRegions);
    else appendRows();
    // Only cache a successful render so a transient failure can be retried.
    renderedSignature = signature;
  }

  // v0.5.0: 내 도감 / 교환 are equal top-level tabs controlled by guide-navigation.js.
  function activateTab(exchange) {
    closeFamily(false);
    panel.hidden = false;
    panel.setAttribute("aria-label", exchange ? "교환" : "내 도감");
    open.setAttribute("aria-expanded", String(!exchange));
    tradeTab.setAttribute("aria-expanded", String(exchange));
    get("dex-list").hidden = exchange;
    query.parentElement.hidden = exchange;
    get("shiny-trade").hidden = !exchange;
    if (exchange) shinyTradePanel.update(data);
    else render();
  }
  shinyButton.addEventListener("click", () => { mode = "shiny"; render(); });
  breedOwnedButton.addEventListener("click", () => { mode = "breedOwned"; render(); });
  evolveOwnedButton.addEventListener("click", () => { mode = "evolveOwned"; render(); });
  breedMissingButton.addEventListener("click", () => { mode = "breedMissing"; render(); });
  familyMissingButton.addEventListener("click", () => { mode = "familyMissing"; render(); });
  completionButton.addEventListener("click", () => {
    mode = "completion";
    if (!region.value) region.value = region.options[region.options.length - 1].value;
    render();
  });
  query.addEventListener("input", render);
  copies.addEventListener("change", render);
  for (const button of tier.querySelectorAll("[data-dex-tier]")) {
    button.addEventListener("click", () => {
      const value = Number(button.dataset.dexTier);
      if (selectedTiers.has(value)) selectedTiers.delete(value);
      else selectedTiers.add(value);
      render();
    });
  }
  region.addEventListener("change", render);
  function setData(next) {
    data = next;
    regionalShinyProgress = dexShinyRegionProgress(data.registeredShinyDex);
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
      breedMissing: breeding.filter(row => row.shiny === 0), familyMissing: dexMissingFamilies(data, species, data.dexEnd), owned, normal: missing(false, registered), shiny: missing(true, registeredShiny), completion, send, receive, level100};
    familyMissingButton.disabled = !Array.isArray(data.ownedDex);
    completionButton.disabled = !data.registeredCompletion;
    shinyButton.disabled = !registeredShiny;
    breedOwnedButton.disabled = evolveOwnedButton.disabled = breedMissingButton.disabled = !registeredShiny;
    if (!registeredShiny && mode !== "completion" && mode !== "familyMissing") mode = data.registeredCompletion ? "completion" : "shiny";
    if (mode === "completion" && !data.registeredCompletion) mode = "shiny";
    const selectedRegion = region.value;
    region.replaceChildren(region.options[0]);
    fillRegions(region, Math.max(data.dexEnd, ...owned.map(({id}) => baseOf(id)).filter((id) => id <= 721)));
    if ([...region.options].some(({value}) => value === selectedRegion)) region.value = selectedRegion;
    if (!panel.hidden) render();
    if (familyOverlay && !familyOverlay.hidden) renderFamily();
  }
  setData(data);
  setData.show = activateTab;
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
