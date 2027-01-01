"use strict";

const shinyTradePanel = (() => {
  const get = id => document.getElementById("shiny-trade-" + id);
  const panel = document.getElementById("shiny-trade");
  const run = document.getElementById("calculate-shiny-trade");
  const quota = get("quota");
  const bonus = get("bonus");
  const clearMark = get("clear");
  const display = get("display");
  const localMap = get("local");
  const includeRanked = get("include-ranked");
  const rankedOptions = includeRanked.closest("label");
  const levelMapOptions = localMap.closest("label");
  const levelMapNote = levelMapOptions.nextElementSibling;
  const objective = get("objective");
  const start = get("start");
  const query = get("query");
  const region = get("level-region");
  const dexRegion = document.getElementById("dex-region");
  const queryRow = get("query-row");
  const levelFilter = get("level-filter");
  const objectiveMode = () => objective.value === "target" ? "target" : "max";
  const activeRegion = () => goal === "level" ? region.value : objective.value.startsWith("max:") ? objective.value.slice(4) : "";
  const regionLabel = key => [...dexRegion.options].find(option => option.value === key)?.textContent ?? key;
  const shinyGoal = get("goal-shiny");
  const levelGoal = get("goal-level");
  const levelPanel = get("level");
  const levelTarget = get("level-target");
  const levelMark = get("level-mark");
  const levelStatus = get("level-status");
  const levelRoutes = get("level-routes");
  const planner = get("planner");
  const status = get("status");
  const progressBar = get("progress");
  let fraction = null, startedAt = 0, progressTimer = null;
  function paintProgress() {
    const detail = "교환 경로 비교 · " + (fraction == null ? "" : "전체 약 " + Math.floor(fraction * 100) + "% · ") + Math.floor((Date.now() - startedAt) / 1000) + "초 경과";
    status.textContent = detail;
    if (typeof setCalculationActivity === "function") setCalculationActivity("shiny-trade", detail, status);
  }
  const results = get("result");
  const controls = [objective, start, query, region, includeRanked, run];
  let goal = "shiny";
  let target = 0;
  let shinyQuery = "";
  let worker;
  let revision = 0;
  let selectedCard = null;
  let selectedLevelRoute = null;
  let lastGuide = null;
  const settingsKey = "pkc-guide-trade-display-v1";
  let showMarks = true;
  let showLevelMarks = false;
  let levelFocus = null;
  let levelPreferences = null;
  let migratedDisplayPreference = false;
  let changedShinyPreference = false;
  try {
    const saved = JSON.parse(localStorage.getItem(settingsKey) ?? "{}");
    migratedDisplayPreference = saved.displayVersion === 2;
    showMarks = saved.showMarks !== false;
    goal = saved.goal === "level" ? "level" : "shiny";
    showLevelMarks = saved.showLevelMarks === true;
    if (saved.levelPreferences && typeof saved.levelPreferences === "object") {
      const {target, region, query} = saved.levelPreferences;
      levelPreferences = {target: Number.isSafeInteger(target) && target > 0 ? target : 0,
        region: typeof region === "string" ? region : "", query: typeof query === "string" ? query : ""};
    }
    localMap.checked = saved.localMap !== false;
    includeRanked.checked = saved.includeRanked === true;
  } catch {
    localMap.checked = true;
    includeRanked.checked = false;
  }

  if (!migratedDisplayPreference) {
    void chrome.storage.local.get(["pokecatch-guide.in-game.tradeMarks"]).then(saved => {
      if (!changedShinyPreference && saved["pokecatch-guide.in-game.tradeMarks"] === false) showMarks = false;
      migratedDisplayPreference = true;
      saveSettings();
      updateDisplay();
    }).catch(() => {});
  }

  function saveSettings() {
    try {
      localStorage.setItem(settingsKey, JSON.stringify({showMarks, showLevelMarks, goal, levelPreferences, localMap: localMap.checked, includeRanked: includeRanked.checked, displayVersion: migratedDisplayPreference ? 2 : 1}));
    } catch {}
  }

  function updateDisplay() {
    const level = goal === "level";
    const enabled = level ? showLevelMarks : showMarks;
    display.hidden = level;
    levelMapOptions.hidden = !level;
    if (rankedOptions) rankedOptions.hidden = level;
    if (levelMapNote) levelMapNote.hidden = !level;
    display.setAttribute("aria-pressed", String(!level && enabled));
    display.textContent = showMarks ? "교환 화면 강조 켜짐" : "교환 화면 강조 꺼짐";
    levelMark.disabled = !game?.tradeGuide;
    levelMark.setAttribute("aria-pressed", String(level && enabled));
    levelMark.textContent = enabled && level ? "게임 표시 끄기" : "게임에 표시";
    clearMark.hidden = true;
    globalThis.publishTradeGuide?.(enabled ? lastGuide : null);
  }

  display.addEventListener("click", () => {
    changedShinyPreference = true;
    showMarks = !showMarks;
    saveSettings();
    updateDisplay();
  });
  function syncGoalControls() {
    const level = goal === "level";
    quota.hidden = level;
    shinyGoal.setAttribute("aria-pressed", String(!level));
    levelGoal.setAttribute("aria-pressed", String(level));
    planner.hidden = level;
    levelPanel.hidden = !level;
    display.hidden = level;
    levelMapOptions.hidden = !level;
    if (rankedOptions) rankedOptions.hidden = level;
    if (levelMapNote) levelMapNote.hidden = !level;
  }
  syncGoalControls();
  levelMark.setAttribute("aria-pressed", String(goal === "level" && showLevelMarks));
  levelMark.textContent = showLevelMarks ? "게임 표시 끄기" : "게임에 표시";
  function restoreLevelPreferences() {
    if (!levelPreferences) return;
    target = levelPreferences.target;
    if ([...region.options].some(option => option.value === levelPreferences.region)) region.value = levelPreferences.region;
    query.value = levelPreferences.query;
  }
  display.setAttribute("aria-pressed", String(showMarks));
  display.textContent = showMarks ? "교환 화면 강조 켜짐" : "교환 화면 강조 꺼짐";
  function publish(paths = [], card = null, routeKey = null) {
    selectedLevelRoute = routeKey;
    if (selectedCard) {
      selectedCard.setAttribute("aria-pressed", "false");
      selectedCard.textContent = "이 경로 선택";
    }
    selectedCard = card;
    if (card) {
      card.setAttribute("aria-pressed", "true");
      card.textContent = "선택됨";
    }
    lastGuide = {goal, region: activeRegion(), target, localMap: localMap.checked, paths, levelFocus};
    if (goal === "level") levelPreferences = {target, region: region.value, query: query.value};
    saveSettings();
    updateDisplay();
  }

  function clearDisplay() {
    if (selectedCard) selectedCard.setAttribute("aria-pressed", "false");
    selectedCard = null;
    selectedLevelRoute = null;
    lastGuide = null;
    updateDisplay();
  }
  clearMark.addEventListener("click", () => {
    if (goal === "level") showLevelMarks = false;
    saveSettings();
    clearDisplay();
  });

  const name = id => gameData.dex[id]?.name ?? "도감 #" + id;
  function renderLevel(data) {
    if (goal !== "level") return;
    const normalize = value => value.normalize("NFKC").toLowerCase().replace(/\s+/g, "");
    const term = normalize(query.value);
    const {regionOf} = globalThis.pokecatchDexFilters;
    const candidates = dexTradeReceiveCandidates(data, {normalOnly: true}).filter(row =>
      !row.growthOnly && (!region.value || regionOf(row.id) === region.value) &&
      (!term || normalize(row.name).includes(term)));
    levelFocus = term ? candidates.map(row => row.id) : null;
    levelTarget.replaceChildren(levelTarget.options[0]);
    for (const row of candidates) {
      const option = document.createElement("option");
      option.value = row.id;
      option.textContent = row.name + (row.quantity
        ? " · 최고 Lv." + row.maxLevel + " · " + row.quantity + "마리" + (row.shiny ? " · ✦ " + row.shiny : "")
        : " · 미보유");
      levelTarget.append(option);
    }
    levelTarget.value = candidates.some(row => row.id === target) ? String(target) : "";
    levelTarget.disabled = !data?.tradeGuide;
    levelMark.disabled = !data?.tradeGuide;
    const donorCount = typeof levelTradeDonors === "function"
      ? levelTradeDonors(data, {localOnly: localMap.checked}).length
      : data?.tradeGuide?.send.filter(mon => !mon.shiny && mon.level >= 100).length;
    quota.hidden = true;
    levelStatus.textContent = data?.tradeGuide
      ? "받을 후보 " + candidates.length + "종 · 일반 Lv.100 교환 후보 " + donorCount + "마리"
      : "교환 후보를 아직 읽지 못했어요.";
    renderLevelRoutes(data, candidates);
  }

  function renderLevelRoutes(data, candidates) {
    levelRoutes.replaceChildren();
    if (typeof levelTradeRoutes !== "function" || !data?.tradeGuide) return;
    const ids = candidates && query.value.trim() ? new Set(candidates.map(row => row.id)) : null;
    const routes = levelTradeRoutes(data, {region: region.value, target, localOnly: localMap.checked}).filter(route => !ids || ids.has(route.id));
    if (!routes.length) {
      line(levelRoutes, "현재 보유한 Lv.100 여분으로 찾은 경로가 없어요.").className = "detail";
      return;
    }
    line(levelRoutes, "교환은 같은 희귀도의 Lv.100 개체를 가정해요. 수요는 예상치이며, 실제 제안은 게임에서 확인해 주세요.").className = "detail";
    const counts = new Map();
    const overflow = new Map();
    for (const route of routes) {
      const card = document.createElement("details");
      card.className = "shiny-trade-option";
      const trades = route.steps.filter(step => step.type === "trade");
      const grade = route.grade ?? tradeGrade(route.id);
      const label = shinyTradeGrades[grade] ?? "등급 미확인";
      const count = (counts.get(grade) ?? 0) + 1;
      counts.set(grade, count);
      if (count === 4) {
        const alternatives = document.createElement("details");
        line(alternatives, label + " 경로 더 보기", "summary");
        overflow.set(grade, alternatives);
      }
      const path = route.steps.reduce((text, step) =>
        text + (step.type === "trade" ? " ⇄ " : " → ") + name(step.to), name(route.start));
      line(card, path + " · " + label + (trades.length ? " · 교환 " + trades.length + "회" : " · 진화만"), "summary");
      if (typeof levelTradeEvolutionSources === "function") {
        const sources = levelTradeEvolutionSources(data, route.start).filter(source => source.id === route.start);
        if (sources.length) line(card, "출발 개체 대체 육성 · " +
          sources.map(source => name(source.target ?? source.id) + "로 교체 " + source.count + "마리").join(" · ")).className = "detail";
      }
      renderPath(card, route, false, false);
      if (route.transient?.length) {
        line(card, "중간 개체 " + route.transient.map(name).join(" · ") +
          "를 이미 보유 중이면 교환 수령 시 경험치로 바뀔 수 있어요.").className = "detail";
      }
      const mark = line(card, "이 경로 선택", "button");
      mark.type = "button";
      const key = JSON.stringify([route.uid, route.steps.map(step => step.to)]);
      const active = key === selectedLevelRoute;
      mark.setAttribute("aria-pressed", String(active));
      if (active) {
        mark.textContent = "선택됨";
        selectedCard = mark;
        card.open = true;
      }
      mark.addEventListener("click", () => publish([route], mark, key));
      (count > 3 ? overflow.get(grade) : levelRoutes).append(card);
    }
    levelRoutes.append(...overflow.values());
  }

  const minutes = new Intl.NumberFormat("ko-KR", {maximumFractionDigits: 0});
  function line(parent, text, tag = "p") {
    const node = document.createElement(tag);
    node.textContent = text;
    parent.append(node);
    return node;
  }

  function updateQuota(snapshot) {
    quota.hidden = goal !== "shiny";
    if (!snapshot) {
      quota.textContent = "이로치 교환 횟수를 아직 읽지 못했어요.";
      quota.removeAttribute("title");
      return;
    }
    if (snapshot.market) {
      const counts = snapshot.market.quota;
      quota.textContent = Array.isArray(counts) ? "오늘 남은 실제 이로치 교환 · " +
        shinyTradeGrades.map((grade,i)=>grade+" "+counts[i].left+"/"+counts[i].cap).join(" · ")
        : "게임 교환 화면에서 이로치 쿼터를 확인해 주세요.";
      quota.removeAttribute("title");
      return;
    }
    // Keep calculated paths and their selection while live offers change.
    // The next explicit calculation reads the latest queue and inventory.
    const {left, caps, pending, used} = shinyTradeQuota(snapshot);
    let text = "오늘 남은 이로치 교환 · " + shinyTradeGrades.map((grade, i) => grade + " " + left[i] + "/" + caps[i]).join(" · ");
    if (pending.some(Boolean)) text += " · 진행 중인 이로치 제안 " + pending.reduce((a, b) => a + b, 0) + "건 반영";
    const queued = new Set(snapshot.pendingTargets ?? []).size;
    if (queued) text += " · 대기 중 " + queued + "종";
    if (snapshot.offers >= shinyTradeData.offers) text += " · 제안 슬롯 가득 참";
    if (quota.textContent !== text) quota.textContent = text;
    quota.title = "사용 완료 " + used.join("/") + "회 · 월드 트레이너 기준 · 파리 자정 초기화";
  }

  function updateBonus(data) {
    const members = shinyDexData.members[activeRegion()];
    bonus.hidden = goal !== "shiny" || !members?.length || !data?.registeredShinyDex;
    if (bonus.hidden) return;
    const registered = new Set(data.registeredShinyDex.filter(id => !gameData.dex[id]?.mega)
      .map(id => shinyDexData.formBase[id] ?? id));
    const caught = members.filter(id => registered.has(id)).length;
    const stage = Math.floor(caught * 10 / members.length);
    const next = Math.ceil((stage + 1) * members.length / 10);
    bonus.textContent = "지방 이로치 도감 " + caught + "/" + members.length + "종 · 보너스 +" + stage * 2 + "%" +
      (stage < 10 ? " · 다음 단계까지 " + (next - caught) + "종" : " · 최대");
  }

  function syncTradeRegions() {
    const previous = objective.value;
    const previousLevel = region.value;
    const available = [...dexRegion.options].filter(option => option.value);
    const signature = available.map(option => option.value).join("|");
    if (objective.dataset.regions === signature) return;
    objective.dataset.regions = signature;
    const all = Object.assign(document.createElement("option"), {value:"max",textContent:"전체 도감 채우기"});
    const specific = Object.assign(document.createElement("option"), {value:"target",textContent:"특정 포켓몬 등록"});
    objective.replaceChildren(all);
    region.replaceChildren(Object.assign(document.createElement("option"), {value:"",textContent:"전체 지방"}));
    for (const option of available) {
      objective.append(Object.assign(document.createElement("option"), {value:"max:"+option.value,textContent:option.textContent+" 지방 채우기"}));
      region.append(Object.assign(document.createElement("option"), {value:option.value,textContent:option.textContent}));
    }
    objective.append(specific);
    objective.value = [...objective.options].some(option => option.value === previous) ? previous : "max";
    region.value = [...region.options].some(option => option.value === previousLevel) ? previousLevel : "";
    updateObjective();
  }

  function update(data) {
    if (data) syncTradeRegions();
    const snapshot = data?.shinyTrade;
    updateQuota(snapshot);
    if (!data) {
      revision++;
      stop();
      clearDisplay();
      clearResults();
      return;
    }
    // Restore the selected mode and live highlighting after a full reload,
    // even if the guide itself is still closed. Rebuild from the current save;
    // never restore an old computed route or stale donor UID.
    if (goal === "level" && data.tradeGuide && !lastGuide) {
      restoreLevelPreferences();
      renderLevel(data);
      if (target && !levelTarget.value) target = 0;
      publish();
    }
    if (panel.hidden) return;
    updateBonus(data);
    renderLevel(data);
    if (!snapshot) {
      run.disabled = true;
      return;
    }
    if (!worker) run.disabled = false;
    const previous = start.value;
    const seeds = new Map();
    for (const {id, rank} of snapshot.pool) {
      const pokemon = gameData.dex[id];
      if (!pokemon || pokemon.legendary || pokemon.mega || shinyTradeData.noShiny.includes(tradeBase(id)) ||
          shinyTradeData.oneOnly.includes(id) || tradeGrade(id) == null || tradeGrade(id) > 2) continue;
      if (!includeRanked.checked && (Number(rank) || 0) > 0) continue;
      seeds.set(id, pokemon.name);
    }
    start.replaceChildren(start.options[0]);
    for (const [id, title] of [...seeds].sort((a, b) => a[1].localeCompare(b[1], "ko"))) {
      const option = document.createElement("option");
      option.value = id;
      option.textContent = title;
      start.append(option);
    }
    if (seeds.has(Number(previous))) start.value = previous;
  }

  function stop() {
    if (progressTimer != null) clearInterval(progressTimer);
    progressTimer = null;
    if (progressBar) { progressBar.hidden = true; progressBar.removeAttribute("value"); }
    if (typeof setCalculationActivity === "function") setCalculationActivity("shiny-trade", null);
    worker?.terminate();
    worker = null;
    for (const control of controls) control.disabled = false;
  }

  function renderPath(parent, path, showHeading, shiny = true) {
    const seed = ["시작 " + name(path.start) + " Lv." + path.startLevel, path.seedInCare && "키우미집에서 먼저 꺼내기",
      path.seedRank && "랭크 " + path.seedRank + " 개체를 보내는 경로"].filter(Boolean).join(" · ");
    line(parent, seed, showHeading ? "h4" : "p");
    const steps = document.createElement("ol");
    steps.className = "shiny-trade-graph";
    steps.setAttribute("aria-label", "진화와 교환 순서");
    for (const step of path.steps) {
      const edge = document.createElement("li");
      edge.dataset.action = step.type;
      line(edge, name(step.from) + " → " + name(step.to), "strong");
      if (step.type === "trade" && step.offerId) {
        const expiry = new Date(step.expires).toLocaleTimeString("ko-KR",{hour:"2-digit",minute:"2-digit"});
        line(edge, "확인된 매물 · " + shinyTradeGrades[step.grade] + " · 만료 " + expiry, "small");
      } else if (step.type === "trade" && !shiny) {
        const estimate = Number.isFinite(step.wait) ? "예상 " + minutes.format(step.wait) + "분" : "시간 추정 없음";
        const demandLevel = Number.isFinite(step.demand) ? step.demand : worldTradeDemandLevel(step.ratio);
        const demand = Number.isFinite(step.wait) ? shinyTradeDemand[demandLevel] + " · " : "";
        line(edge, "교환 · " + (shinyTradeGrades[step.grade] ?? "희귀도 미확인") + " · " + demand + estimate, "small");
      } else if (step.type === "trade") {
        const demandLevel = Number.isFinite(step.demand) ? step.demand : worldTradeDemandLevel(step.ratio);
        const demand = shinyTradeDemand[demandLevel];
        const estimate = "제안 약 " + minutes.format(step.wait) + "분";
        line(edge, "교환 · " + shinyTradeGrades[step.grade] + " · " + demand + " · " + estimate, "small");
      } else {
        const conditions = [
          step.automatic && "교환 시 자동",
          step.level && "Lv." + step.level,
          step.item && (farmMeterItemNames[step.item] ?? step.item) + (step.missing ? " 준비 필요" : " 사용"),
          step.party && name(step.party) + " 동행",
          step.weather && step.weather.map(key => adventureItemData.weather[key] ?? key).join("·"),
          step.time && (step.time === "day" ? "낮" : "밤"),
          step.flip && "기기를 뒤집어 진화",
        ].filter(Boolean);
        line(edge, "진화" + (conditions.length ? " · " + conditions.join(" · ") : ""), "small");
      }
      steps.append(edge);
    }
    parent.append(steps);
  }

  function renderOption(option, expanded, focus = "") {
    const card = document.createElement("details");
    card.className = "shiny-trade-option";
    card.open = expanded;
    const route = option.paths ? "시작 " + option.paths.length + "마리" : name(option.start) + " → " + name(option.id);
    const label = shinyTradeGainLabel(option.gain, focus, focus ? regionLabel(focus) : "", option.focusGain ?? null);
    line(card, label.text + " · 교환 " + option.tradeCount + "회 · " + route, "summary");
    const tradeSpend = option.spend.map((count, i) => count ? shinyTradeGrades[i] + " " + count + "회" : "").filter(Boolean);
    if (tradeSpend.length) line(card, tradeSpend.join(" · ")).className = "detail";
    const missing = Object.entries(option.missingItems ?? {}).map(([key, count]) => (farmMeterItemNames[key] ?? key) + " " + count + "개");
    if (missing.length) line(card, "추가로 준비할 도구 · " + missing.join(" · ")).className = "detail";
    for (const path of option.paths ?? [option]) {
      const section = document.createElement("div");
      section.className = "shiny-trade-path";
      renderPath(section, path, Boolean(option.paths));
      card.append(section);
    }
    line(card, "새로 등록 · " + shinyTradeGainNames(option.gain, focus, name, option.focusGain ?? null).join(" · "));
    const mark = line(card, "이 경로 선택", "button");
    mark.type = "button";
    mark.setAttribute("aria-pressed", "false");
    mark.addEventListener("click", () => {
      if (option.validUntil != null && option.validUntil <= Date.now()) {
        status.textContent = "매물 조회 시간이 지났어요. 다시 계산해 주세요.";
        clearDisplay();
        return;
      }
      publish(option.paths ?? [option], mark);
    });
    results.append(card);
    return mark;
  }

  function render({best, efficient, targetCount, queuedTargetCount, region:focus, live, coverage, reason}) {
    if (live) {
      const scope = "조회된 이로치 매물 " + coverage.loaded + "종" +
        (coverage.available == null ? "" : " / 집계 " + coverage.available + "종") +
        " · 탐색 가능 " + coverage.offers + "건";
      const reasons = {quota:"게임 교환 화면의 이로치 일일 횟수를 먼저 확인해 주세요.",
        "quota-empty":"오늘 남은 실제 이로치 교환 횟수가 없어요.", target:"검색어에 맞는 미등록 종이 없어요.",
        offers:"최근 5분간 조회된 유효 매물이 부족해요. 게임 교환장에서 받을 종을 열어 본 뒤 다시 계산해 주세요.",
        path:"확인된 매물 안에서 조건에 맞는 경로를 찾지 못했어요. 다른 매물을 열어 조회 범위를 넓혀 보세요."};
      const current = best.filter(option=>option.validUntil > Date.now());
      status.textContent = scope + " · " + (current.length ? "신규 최대 " + current[0].gain.length + "종" :
        reasons[reason] ?? "매물 조회 시간이 지났어요. 다시 계산해 주세요.");
      const marks = current.map((option,index)=>renderOption(option,index===0,focus));
      if (coverage.suggestions?.length && coverage.loaded < (coverage.available ?? Infinity)) {
        line(results,"매물 상세를 먼저 열어볼 미등록 후보(집계 기준) · " + coverage.suggestions.slice(0,8).map(name).join(" · ")).className = "detail";
      }
      line(results,"현재 게임이 조회한 매물 상세 캐시만 사용해요. 전체 시장을 확인한 결과가 아니며, 매물은 예약되지 않아요. 교환 전 실제 게임에서 조건과 남은 횟수를 확인하고 교환 후 다시 계산해 주세요." +
        (coverage.truncated ? " 탐색량 제한을 적용한 추천 결과예요." : "")).className = "detail";
      return marks[0];
    }
    if (!best.length) {
      status.textContent = objective.value === "target" && !targetCount
        ? (queuedTargetCount ? "이미 이로치 교환 대기열에 올린 종이라 추천에서 제외했어요." : "검색어에 맞는 미등록 종을 찾지 못했어요.")
        : "현재 보유몹과 남은 교환 횟수에 맞는 경로가 없어요.";
      return;
    }
    status.textContent = best.length ? (focus ? regionLabel(focus) + " · " : "") + "추천 " + best.length + "개" + (efficient.length
      ? " · " + efficient.map(row => row.tradeCount + "회 → " + (focus
        ? regionLabel(focus) + " " + row.count + "종" + (row.otherCount ? " + 타 지방 " + row.otherCount + "종" : "")
        : "신규 " + row.count + "종")).join(" · ") : "")
      : "월드 트레이너에게 제안할 수 있는 경로를 찾지 못했어요.";
    const bestMarks = best.map((option, index) => renderOption(option, index === 0, focus));
    if (best.some(option => option.tradeCount)) {
      line(results, "계산 시점 기준이며, 대기열이 바뀌어도 유지돼요. 다시 계산하면 최신 상태를 반영해요. 시장 매물 없이 희귀도와 수요를 계산해요. 받는 포켓몬의 이후 수요는 평균 개체값 기준이에요.").className = "detail";
    }
    return bestMarks[0];
  }

  function clearResults() {
    results.replaceChildren();
    status.textContent = "";
  }
  function resetPlan() {
    revision++;
    stop();
    clearResults();
    run.disabled = !game?.shinyTrade;
  }

  function updateObjective() {
    const targetMode = objectiveMode() === "target";
    start.closest("label").hidden = !targetMode;
    queryRow.hidden = goal === "shiny" && !targetMode;
    levelFilter.hidden = goal !== "level";
    if (goal === "level") {
      if (queryRow.nextElementSibling !== levelPanel) levelPanel.before(queryRow);
    } else if (queryRow.previousElementSibling !== objective.closest("label")) {
      objective.closest("label").after(queryRow);
    }
  }

  function setGoal(next, id = null) {
    const changed = goal !== next;
    if (goal === "shiny" && changed) shinyQuery = query.value;
    goal = next;
    if (goal === "level" && changed && id === null) {
      target = 0;
      query.value = "";
      region.value = "";
      restoreLevelPreferences();
    } else if (goal === "shiny" && changed) {
      query.value = shinyQuery;
    }
    if (id !== null) {
      query.value = name(id);
      target = id;
      if (goal === "level") region.value = "";
    } else if (goal !== "level") target = 0;
    syncGoalControls();
    updateObjective();
    resetPlan();
    updateBonus(game);
    renderLevel(game);
    publish();
  }

  function setTarget(next, id) {
    if (next === "shiny") {
      objective.value = "target";
      updateObjective();
    }
    setGoal(next, id);
  }

  function changeFilters() {
    if (panel.hidden || document.getElementById("dex-view").hidden) return;
    target = 0;
    resetPlan();
    updateBonus(game);
    renderLevel(game);
    publish();
  }

  localMap.addEventListener("change", () => {
    saveSettings();
    resetPlan();
    renderLevel(game);
    publish();
  });
  includeRanked.addEventListener("change", () => {
    saveSettings();
    resetPlan();
    if (game) update(game);
    publish();
  });
  shinyGoal.addEventListener("click", () => setGoal("shiny"));
  levelGoal.addEventListener("click", () => setGoal("level"));
  levelTarget.addEventListener("change", () => {
    target = Number(levelTarget.value);
    renderLevel(game);
    publish();
  });
  levelMark.addEventListener("click", () => {
    if (!game?.tradeGuide) return;
    showLevelMarks = !showLevelMarks;
    saveSettings();
    updateDisplay();
  });
  objective.addEventListener("change", () => {
    updateObjective();
    changeFilters();
  });
  for (const filter of [start, region]) filter.addEventListener("change", changeFilters);
  query.addEventListener("input", changeFilters);
  updateObjective();
  run.addEventListener("click", async () => {
    if (objective.value === "target" && !query.value.trim()) {
      status.textContent = "등록할 포켓몬 이름을 입력해 주세요.";
      query.focus();
      return;
    }
    const options = {objective: objectiveMode(), startId: objectiveMode() === "target" ? Number(start.value) : 0,
      query: objectiveMode() === "target" ? query.value : "", live: true,
      region: activeRegion(), includeRanked: includeRanked.checked};
    const attempt = ++revision;
    publish();
    for (const control of controls) control.disabled = true;
    results.replaceChildren();
    status.textContent = "오늘 남은 횟수와 보유 포켓몬을 읽는 중…";
    const refreshed = await refreshGame(true);
    if (attempt !== revision) return;
    if (!refreshed || !game?.shinyTrade) {
      stop();
      status.textContent = "게임 저장을 읽을 수 없어요.";
      return;
    }
    update(game);
    const snapshot = {...game.shinyTrade, held: game.ownedDex.filter(row => row.shiny > 0).map(row => row.id)};
    if (!options.live && shinyTradeQuota(snapshot).left.every(count => count === 0)) {
      stop();
      status.textContent = "오늘 남은 이로치 교환 횟수가 없어요.";
      return;
    }
    try {
      worker = new Worker("simulation-worker.js");
      const active = worker;
      fraction = null;
      startedAt = Date.now();
      if (progressBar) { progressBar.max = 1; progressBar.removeAttribute("value"); progressBar.hidden = false; }
      paintProgress();
      if (typeof setInterval === "function") progressTimer = setInterval(paintProgress, 1000);
      const fail = () => {
        if (worker !== active) return;
        stop();
        status.textContent = "교환 경로를 계산하지 못했어요. 다시 계산해 주세요.";
      };
      active.onerror = event => {
        console.warn("PokéCatch Guide / shiny trade worker", event?.message ?? event);
        fail();
      };
      active.onmessage = ({data}) => {
        if (worker !== active) return;
        if (data.searchProgress) {
          if (Number.isFinite(data.searchProgress.fraction)) {
            fraction = Math.max(fraction ?? 0, Math.min(.99, data.searchProgress.fraction));
            if (progressBar) progressBar.value = fraction;
          }
          paintProgress();
          return;
        }
        if (!data.result) {
          if (data.error) console.warn("PokéCatch Guide / shiny trade", data.message ?? data.error);
          return fail();
        }
        stop();
        const mark = render(data.result);
        const recommended = data.result.best[0];
        if (recommended && mark) publish(recommended.paths ?? [recommended], mark);
      };
      active.postMessage({kind: "shiny-trade", snapshot, options});
    } catch {
      stop();
      status.textContent = "교환 계산을 시작하지 못했어요.";
    }
  });
  query.addEventListener("keydown", event => {
    if (event.key === "Enter" && !panel.hidden && !document.getElementById("dex-view").hidden && goal === "shiny" && !run.disabled) {
      event.preventDefault();
      run.click();
    }
  });
  return {update, updateQuota, setTarget};
})();
