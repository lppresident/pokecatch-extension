"use strict";

let simulationWorker;
let simulationTimer;
let expeditionAutoArmed = false;
let frozenExpedition = null;
let teamAtLevel100 = false;
const simulationViewPreference = "pokecatch-guide.simulation-view";
let selectedSimulationView = "team";
try {
  const stored = localStorage.getItem(simulationViewPreference);
  if (stored === "rank-five") selectedSimulationView = stored;
} catch {
  // Embedded panels can run even if the browser restricts their storage.
}
const expeditionViewPreference = "pokecatch-guide.expedition-view";
let expeditionView = null;
try {
  const storedExpedition = localStorage.getItem(expeditionViewPreference);
  if (storedExpedition === "current" || storedExpedition === "recommend") expeditionView = storedExpedition;
} catch {
  // Embedded panels can run even if the browser restricts their storage.
}
let growthUseCurrent = false;
let growthResult;
// Set only while the "빈 자리 조합 탐색" run reads its inputs.
let fillSearchRequested = false;
const opponentOverrides = new Map();
let renderedOpponentControl;

function simulationModeTitle(kind, screen = game.screen) {
  if (screen?.legendaryMega) return "전설 메가 레이드 · " + (kind === "elite" ? "엘리트" : screen.chroma ? "이로치 포획" : "일반 포획");
  if (kind === "capture" && screen?.worldBoss) return "아르세우스 포획전";
  if (kind === "capture" && screen?.timedMega) return "시간제 메가 레이드";
  return simulationModes[kind]?.title ?? "";
}

const optimizationResults = new Map();
const expeditionExcludePreference = "pokecatch-guide.expedition-excluded-themes";
let expeditionExcluded = [];
let syncExpeditionThemeExclusions = () => {};
function setExpeditionThemeExclusions(values) {
  expeditionExcluded = excludedExpeditionThemes(values);
  try { localStorage.setItem(expeditionExcludePreference, JSON.stringify(expeditionExcluded)); } catch {}
  syncExpeditionThemeExclusions();
  frozenExpedition = null; expeditionAutoArmed = false;
  if (mode==="expedition" && game?.screen) showCompactRecommendation("지하탐험",[],{screen:game.screen});
  resetSimulation();
}

function bindExpeditionThemeExclusions() {
  try { expeditionExcluded = excludedExpeditionThemes(JSON.parse(localStorage.getItem(expeditionExcludePreference))); } catch {}
  const list = $("#exp-exclude-list");
  const themeSelect = $("#theme");
  const specificThemes = $("#exp-specific-themes");
  // Initialization adds the game themes to the existing select. Group them without
  // changing the option values used by saved settings and the worker.
  if (specificThemes) {
    for (const option of [...themeSelect.options]) {
      if (Object.hasOwn(themes, option.value)) specificThemes.append(option);
    }
  }
  const options = [];
  for (const [key, theme] of Object.entries(themes)) {
    const label = document.createElement("label");
    const box = document.createElement("input");
    box.type = "checkbox"; box.value = key;
    const caption = document.createElement("span");
    caption.textContent = theme.name;
    label.append(box, caption);
    list.append(label); options.push(box);
    box.addEventListener("change", () => {
      setExpeditionThemeExclusions(options.filter(input=>input.checked).map(input=>input.value));
    });
  }
  function sync() {
    const excluded = new Set(expeditionExcluded);
    for (const box of options) {
      box.checked=excluded.has(box.value);
      box.disabled=!box.checked && excluded.size===Object.keys(themes).length-1;
    }
    const count=Object.keys(themes).length-excluded.size;
    $("#exp-theme-label").textContent = excluded.size ? `탐험 추천 · ${excluded.size}개 테마 제외` : "탐험 추천";
    for (const option of themeSelect.options) {
      if (option.value === "all-themes") option.textContent = `${count}개 테마 가상 배정 (${count * 3}마리)`;
      else if (option.value === "theme-peaks") option.textContent = `테마별 최고층 (${count}개)`;
      else if(Object.hasOwn(themes,option.value)) {
        option.disabled=excluded.has(option.value);
        if(option.disabled && $("#theme").value===option.value) $("#theme").value="auto";
      }
    }
  }
  syncExpeditionThemeExclusions=sync;
  sync();
}

function canCompareGrowth() {
  return ["expedition", "elite", "capture", "elite-league"].includes(mode) && !game?.screen?.worldBoss;
}

function canProjectRankFive() {
  return mode === "elite" || (mode === "capture" && Boolean(game?.screen?.legendaryMega));
}

function activeSimulationView() {
  if (selectedSimulationView === "growth" && canCompareGrowth()) return "growth";
  if (selectedSimulationView === "rank-five" && canProjectRankFive()) return "rank-five";
  return "team";
}

function showingGrowth() {
  return activeSimulationView() === "growth";
}

function rankFiveForecast() {
  return activeSimulationView() === "rank-five";
}

function canChooseSimulationLevel() {
  return optimizationModes.includes(mode) && mode !== "farm" && mode !== "tower" && activeSimulationView() === "team";
}

function usingLevel100() {
  return rankFiveForecast() || (canChooseSimulationLevel() && teamAtLevel100);
}

function teamComparisonKind() {
  if (rankFiveForecast()) return rankProjectionKind();
  if (mode === "expedition") {
    if ($("#theme").value === "daily") return "expedition-daily";
    if ($("#theme").value === "raid-aware") return "expedition-raid";
    if ($("#theme").value === "all-themes") return "expedition-themes";
    if ($("#theme").value === "theme-peaks") return "expedition-peaks";
    if ($("#theme").value === "theme-audit") return "expedition-audit";
  }
  return selectedRaidKind() ?? mode;
}

function simulationResultKey(kind = teamComparisonKind(), level100 = usingLevel100(),
    {frozen = false, trials = selectedSimulationTrials()} = {}) {
  const expedition = kind?.startsWith("expedition");
  const options = [kind, level100, trials, gameTab?.id, $("#sim-opponent-tier")?.value, simulationFilters];
  if (expedition) options.push($("#theme")?.value, $("#exp-objective")?.value, $("#exp-keep-bays")?.checked,
    $("#sim-start")?.value, [...expeditionExcluded].sort());
  if (frozen) return JSON.stringify(options);
  const roster = candidates.map(mon => [mon.guideUid, mon.id, mon.level, mon.rank, mon.shiny,
    mon.shinyBonus, mon.shinyBonusEstimated, mon.statMult, mon.taste, mon.bannedMoves, mon.lent,
    mon.lootBonus, mon.away, mon.usedToday, mon.raidActive, mon[simulatorEligibility(mode)]]);
  return JSON.stringify([options, game?.battleKey, game?.contextKey, roster]);
}

const maxSimulationCandidates = 300;
const simulationFilterKey = "pokecatch-guide.simulation-filters";
const simulationFilterDefaults = {rankedOnly: false, minimumsEnabled: false, minLevel: 100, minBst: 500, shinyOnly: false};
let simulationFilters = {...simulationFilterDefaults};

function bindSimulationFilters() {
  const ranked = $("#candidate-ranked-only");
  const enabled = $("#candidate-limits-enabled");
  const minimums = $("#candidate-minimums");
  const note = $("#candidate-minimums-note");
  const level = $("#candidate-level");
  const bst = $("#candidate-bst");
  const shiny = $("#candidate-shiny-only");
  const bounded = (value, fallback, min, max) => value == null || value === "" || !Number.isFinite(Number(value))
    ? fallback : Math.max(min, Math.min(max, Math.trunc(Number(value))));
  function normalize({rankedOnly, minimumsEnabled, minLevel, minBst, shinyOnly}) {
    const level = bounded(minLevel, 100, 1, 100);
    const bst = bounded(minBst, 500, 0, 1000);
    return {rankedOnly: Boolean(rankedOnly), minimumsEnabled: minimumsEnabled ?? (level !== 100 || bst !== 500),
      minLevel: level, minBst: bst, shinyOnly: Boolean(shinyOnly)};
  }
  function sync() {
    ranked.checked = simulationFilters.rankedOnly;
    enabled.checked = simulationFilters.minimumsEnabled;
    enabled.disabled = ranked.checked;
    if (shiny) shiny.checked = simulationFilters.shinyOnly;
    level.value = simulationFilters.minLevel;
    bst.value = simulationFilters.minBst;
    minimums.disabled = ranked.checked || !enabled.checked;
    note.textContent = (ranked.checked ? "랭크 I 이상만 후보에 포함돼요."
      : enabled.checked ? "최소 레벨과 종족값은 랭크 0 일반 포켓몬에 적용돼요."
      : "출전 가능한 포켓몬에서 추천해요.") + (simulationFilters.shinyOnly ? " 이로치 포켓몬만 후보에 포함돼요." : "");
  }
  try { simulationFilters = normalize(JSON.parse(localStorage.getItem(simulationFilterKey)) ?? {}); } catch {}
  sync();
  const filterInputs = shiny ? [ranked, enabled, level, bst, shiny] : [ranked, enabled, level, bst];
  for (const input of filterInputs) input.addEventListener("change", () => {
    simulationFilters = normalize({rankedOnly: ranked.checked, minimumsEnabled: enabled.checked,
      minLevel: level.value, minBst: bst.value, shinyOnly: shiny ? shiny.checked : simulationFilters.shinyOnly});
    sync();
    try { localStorage.setItem(simulationFilterKey, JSON.stringify(simulationFilters)); } catch {}
    if (game) resetSimulation();
  });
  // v0.4.62 (local): settings switch synced with the quick toggle on #friend-lend-summary.
  const excludeFriend = $("#candidate-exclude-friend");
  if (excludeFriend) {
    excludeFriend.checked = isFriendLendExcluded();
    excludeFriend.addEventListener("change", () => setFriendLendExcluded(excludeFriend.checked));
  }
}

function hasSimulationRestrictions() {
  return simulationFilters.rankedOnly || simulationFilters.minimumsEnabled || simulationFilters.shinyOnly || isFriendLendExcluded();
}

function matchesSimulationFilters(mon) {
  if (isFriendLendExcluded() && mon.lent) return false;
  if (simulationFilters.shinyOnly && !mon.shiny) return false;
  if (simulationFilters.rankedOnly) return mon.rank > 0;
  return !simulationFilters.minimumsEnabled || isPriorityCandidate(mon) || (mon.level >= simulationFilters.minLevel &&
    Object.values(mon.profile.stats).reduce((sum, stat) => sum + stat, 0) >= simulationFilters.minBst);
}

function rankFiveCandidatePool(roster) {
  const eligible = roster.filter(mon => mon.eliteProjection);
  const finalists = eligible.filter(({id, profile}) => projectionIsFinal(id, profile));
  const pool = simulationFilters.shinyOnly ? finalists.filter(mon => mon.shiny) : finalists;
  return {pool, excluded: eligible.length - finalists.length, shinyExcluded: finalists.length - pool.length};
}

function canChooseOpponentTier(forecast) {
  return forecast || (canProjectRankFive() && activeSimulationView() === "team");
}

function opponentControlKey(forecast) {
  return (fixedSimulationActive ? "fixed" : "live") + (forecast ? "-projection" : "-team");
}

function setOpponentTierOverride(value, forecast = rankFiveForecast()) {
  opponentOverrides.set(opponentControlKey(forecast), String(value ?? ""));
}

function resetFixedOpponentOverride() {
  opponentOverrides.delete("fixed-team");
  opponentOverrides.delete("fixed-projection");
}

function renderOpponentControls(forecast, megaTeam) {
  const control = $("#sim-opponent-control");
  const options = $("#sim-opponent-tier");
  const key = opponentControlKey(forecast);
  control.hidden = !canChooseOpponentTier(forecast);
  options.options[0].textContent = forecast ? "기본 비교 (V·이로치 V)"
    : game?.screen?.fixed ? "고정 단계 따르기" : "현재 게임 단계";
  const capture = [...options.options].find(option => option.value === "7");
  if (capture) capture.hidden = capture.disabled = !megaTeam;
  const shiny = [...options.options].find(option => option.value === "6");
  if (shiny) shiny.textContent = megaTeam ? "이로치 포획" : "이로치 V";
  const eliteV = [...options.options].find(option => option.value === "5");
  if (eliteV) eliteV.textContent = forecast ? "엘리트 V + 이로치 V" : "엘리트 V";

  const saved = opponentOverrides.get(key) ?? "";
  options.value = saved === "7" && !megaTeam ? "" : saved;
  if (!control.hidden && renderedOpponentControl !== key) {
    control.open = forecast || !game?.screen?.fixed || Boolean(options.value);
    renderedOpponentControl = key;
  }
  $("#sim-opponent-settings-label").textContent = forecast ? "가상 편성의 상대 단계"
    : options.value ? "이번 계산의 상대 단계 · 직접 지정" : "이번 계산의 상대 단계";
}

function renderFixedOpponentSummary(forecast, megaTeam, opponentTier) {
  const summary = $("#sim-opponent-summary");
  summary.hidden = !game?.screen?.fixed || !opponentTier;
  if (summary.hidden) return;
  const fixedTier = raidOpponentStage(game.screen);
  const fixed = raidOpponentLabel(fixedTier, game.screen.legendaryMega);
  const effective = forecast && opponentTier === 5 ? "엘리트 V + 이로치 V"
    : raidOpponentLabel(opponentTier, megaTeam);
  const reason = chosenOpponentTier(forecast) ? "상대 단계 직접 지정"
    : forecast ? "가상 편성 기본 비교" : "고정 단계 연동";
  $("#sim-opponent-base").textContent = "고정 기준 " + fixed +
    (forecast && rankProjectionSource !== "custom" ? " · 내 후보 Lv.100 / 랭크 V" : "");
  $("#sim-opponent-effective").textContent = "이번 계산 " + effective + " · " + reason;
}

function chosenOpponentTier(forecast) {
  if (!canChooseOpponentTier(forecast)) return null;
  const tier = Number($("#sim-opponent-tier").value);
  return eliteOpponentStageLabel(tier) || (!forecast && game?.screen?.legendaryMega && tier === 7) ? tier : null;
}

function selectedRaidKind() {
  if (!game?.screen?.legendaryMega || !["elite","capture"].includes(mode) || activeSimulationView() !== "team") return null;
  const stage = chosenOpponentTier(false);
  return stage ? (stage >= 6 ? "capture" : "elite") : null;
}

function raidOpponentStage(screen, kind = screen?.mode) {
  if (screen?.legendaryMega && kind === "capture") return screen.chroma ? 6 : 7;
  return kind === "elite" ? eliteOpponentStage(screen?.tier, screen?.chroma) : null;
}

function raidOpponentLabel(stage, mega = false) {
  return mega && stage === 6 ? "이로치 포획" : mega && stage === 7 ? "일반 포획" : eliteOpponentStageLabel(stage);
}

function raidResultScreen(screen, stage, kind) {
  if (!stage) return screen;
  return {...screen, mode:kind, tier:stage === 7 ? 1 : Math.min(stage,5),
    chroma:stage === 6 ? (screen.chroma || 2) : null};
}

function eligibleSimulationCandidates(roster, kind) {
  const eligibility = simulatorEligibility(kind);
  const priority = [];
  const regular = [];
  for (const mon of roster) {
    if (isFriendLendExcluded() && mon.lent) continue;
    if (!mon[eligibility] || !matchesSimulationFilters(mon)) continue;
    if (isPriorityCandidate(mon)) {
      priority.push(mon);
    } else {
      regular.push(mon);
    }
  }
  const regularLimit = Math.max(0, maxSimulationCandidates - priority.length);
  return priority.concat(regular.slice(0, regularLimit));
}

function selectedSimulationTrials() {
  if (rankFiveForecast() && rankProjectionSource === "custom")
    return simulatorTrials("elite-rank-five-custom", $("#sim-custom-depth").value);
  return simulatorTrials(mode, $("#sim-depth").value);
}

function simulationWinRate(result) {
  const count = result.trials ?? result.hours ?? 100;
  const precision = result.trials >= 10000 ? 3 : result.trials >= 2000 ? 2 : 1;
  return `${+(100 * result.wins / count).toFixed(precision)}%`;
}

function simulationButtonLabel(kind) {
  if (showingGrowth()) return "다시 비교";
  if (rankFiveForecast()) return rankProjectionSource === "custom" ? "이 편성으로 시뮬레이션"
    : rankProjectionSource === "all" ? "전체 도감 최적 편성 탐색" : "내 보유 랭크 V 추천";
  if (kind === "expedition" && $("#theme").value === "daily") return "오늘 전체 편성 추천";
  if (kind === "expedition" && $("#theme").value === "raid-aware") return "레이드 고려 편성 추천";
  if (kind === "expedition" && $("#theme").value === "all-themes") return (Object.keys(themes).length-expeditionExcluded.length)+"개 테마 편성 추천";
  if (kind === "expedition" && $("#theme").value === "theme-peaks") return "테마별 최고층 추천";
  if (kind === "expedition" && $("#theme").value === "theme-audit") return "제외 테마 점검 시작";
  return simulationModes[kind]?.compare ?? "팀·개체 비교";
}

function updateFillSearchButton() {
  const button = $("#sim-fill-search");
  if (!button) return;
  const custom = rankFiveForecast() && rankProjectionSource === "custom";
  const members = custom ? rankCustomMembers() : [];
  const fillable = custom && members.length >= 1 && members.length <= 5;
  button.hidden = !fillable;
  button.disabled = fillable && (Boolean(projectionTeamError(members, false)) || Boolean(simulationWorker));
  if (fillable) button.textContent = `빈 자리 조합 탐색 · ${6 - members.length}자리`;
}

async function simulateFillSearch() {
  if (simulationWorker || manualSimulationRequest) return;
  if (!rankFiveForecast() || rankProjectionSource !== "custom") return;
  const members = rankCustomMembers();
  if (members.length < 1 || members.length > 5 || projectionTeamError(members, false)) return;
  const requestedMode = mode;
  const requestedView = activeSimulationView();
  manualSimulationRequest = true;
  fillSearchRequested = true;
  try {
    if (await refreshGame(true) && mode === requestedMode && activeSimulationView() === requestedView && !simulationWorker)
      startSimulation(false);
  } finally {
    manualSimulationRequest = false;
    fillSearchRequested = false;
  }
}

function stopSimulation() {
  simulationWorker?.terminate();
  simulationWorker = null;
  clearInterval(simulationTimer);
}

function cancelFarmSimulation() {
  const {status, bar} = farmFeedback(farmWorking);
  stopSimulation();
  bar.hidden = true;
  setFarmWorking(null);
  status.textContent = "계산을 취소했어요.";
}

function clearSimulation() {
  stopSimulation();
  const view = activeSimulationView();
  const growthView = view === "growth";
  const forecast = view === "rank-five";
  renderRankFiveControls(forecast);
  updateFillSearchButton();
  if (game?.screen?.fixed) $("#fixed-stage-row").hidden = forecast || Boolean(game.screen.worldBoss);
  const level100 = usingLevel100();
  const farm = mode === "farm";
  const tower = mode === "tower";
  $("#farm-analysis").hidden = !farm;
  $("#farm-analysis-progress").hidden = true;
  $("#farm-compare-progress").hidden = true;
  $("#farm-substitute-progress").hidden = true;
  $("#simulate").hidden = farm;
  const customProjection = forecast && rankProjectionSource === "custom";
  $("#sim-depth-controls").hidden = farm || !optimizationModes.includes(mode) || customProjection;
  $("#sim-custom-depth-controls").hidden = !customProjection;
  const tabs = $("#sim-view-tabs");
  tabs.hidden = !canProjectRankFive() && !growthView;
  $("#sim-view-growth").hidden = !canCompareGrowth() || growthView || forecast;
  $("#sim-view-rank-five").hidden = !canProjectRankFive();
  for (const tab of document.querySelectorAll("#sim-view-tabs [data-sim-view]")) {
    tab.setAttribute("aria-pressed", String(tab.dataset.simView === view));
  }
  const expeditionTeamView = mode === "expedition" && !growthView && !forecast;
  const expeditionCurrentTab = expeditionTeamView && expeditionTab() === "current";
  const expeditionTabs = $("#exp-view-tabs");
  if (expeditionTabs) {
    expeditionTabs.hidden = !expeditionTeamView;
    for (const tab of expeditionTabs.querySelectorAll("[data-exp-view]")) {
      tab.setAttribute("aria-pressed", String(tab.dataset.expView === expeditionTab()));
    }
  }
  if (!expeditionCurrentTab && expeditionCurrentWorker) cancelExpeditionCurrent();
  const depthControls = $("#sim-depth-controls");
  const depthHome = $("#sim-depth-home");
  const advancedSlot = $("#exp-advanced-slot");
  if (depthControls && depthHome && advancedSlot) {
    if (expeditionTeamView && !expeditionCurrentTab) advancedSlot.append(depthControls);
    else if (depthControls.parentElement !== depthHome) depthHome.append(depthControls);
  }
  $("#simulation").hidden = !optimizationModes.includes(mode);
  const dailyExpedition = mode === "expedition" && !growthView && ["daily", "raid-aware"].includes($("#theme").value);
  const allThemes = mode === "expedition" && !growthView && $("#theme").value === "all-themes";
  $("#sim-floors").hidden = mode !== "expedition" || !growthView || $("#sim-start").options.length <= 1;
  $("#exp-daily-note").hidden = !dailyExpedition;
  $("#exp-themes-note").hidden = !allThemes;
  $("#exp-peaks-note").hidden = !(mode === "expedition" && !growthView && $("#theme").value === "theme-peaks");
  $("#exp-audit-note").hidden = !(mode === "expedition" && !growthView && $("#theme").value === "theme-audit");
  $("#sim-levels").hidden = !canChooseSimulationLevel();
  $("#sim-level-basis").value = level100 ? "100" : "current";
  const megaTeam = Boolean(game?.screen?.legendaryMega) && view === "team";
  renderOpponentControls(forecast, megaTeam);
  renderFixedOpponentSummary(forecast, megaTeam, growthView ? null :
    chosenOpponentTier(forecast) ?? (forecast ? 5 : raidOpponentStage(game?.screen, mode)));
  $("#exp-controls").hidden = growthView || mode !== "expedition" || expeditionCurrentTab;
  $("#exp-assignment-settings").hidden = $("#theme").value !== "auto";
  $("#sim-growth-controls").hidden = !growthView;
  $("#growth-recommended").setAttribute("aria-pressed", String(!growthUseCurrent));
  $("#growth-current").setAttribute("aria-pressed", String(growthUseCurrent));
  $("#simulation-candidate-settings").hidden = farm || tower || forecast || growthView || !optimizationModes.includes(mode);
  const excludeFriendRow = $("#candidate-exclude-friend-row");
  if (excludeFriendRow) excludeFriendRow.hidden = !(typeof modeUsesFriendLend === "function" ? modeUsesFriendLend() : true);
  const rankEntryLibraryPanel = $("#rank-entry-library");
  if (rankEntryLibraryPanel) rankEntryLibraryPanel.hidden = !(["elite", "capture", "elite-league"].includes(mode) && !growthView);
  const simActions = $("#sim-actions");
  if (simActions) simActions.hidden = farm;
  $("#sim-eligibility").hidden = farm || growthView || expeditionCurrentTab;
  for (const element of document.querySelectorAll(".growth-bay")) element.hidden = mode !== "expedition";
  if (mode === "expedition") {
    const select = $("#sim-growth-bay");
    const previous = select.value;
    select.replaceChildren();
    for (const bay of game.bays.filter((bay) => !bay.busy && themes[bay.theme])) {
      addOption(select, `${bay.bay + 1}번 · ${themes[bay.theme].name}`, bay.bay);
    }
    if (!select.options.length) addOption(select, "빈 탐험 자리 없음", "");
    if ([...select.options].some(({value}) => value === previous)) select.value = previous;
  }
  $("#sim-progress").hidden = true;
  renderSavedRaid();
  if (expeditionCurrentTab) {
    for (const option of $("#sim-depth").options) option.textContent = option.value + "회";
    renderExpeditionCurrent();
    return;
  }
  $("#sim-status").textContent = "";
  $("#sim-results").replaceChildren();
  delete $("#sim-results").dataset.raidOutput;
  if (expeditionTeamView && typeof renderFriendLendSummary === "function") renderFriendLendSummary();
  if (farm) resetFarmAnalysis();
  else if (!growthView && optimizationModes.includes(mode)) {
    const rankFive = forecast && rankProjectionSource === "owned" ? rankFiveCandidatePool(candidates) : null;
    const pool = forecast && rankProjectionSource !== "owned" ? rankProjectionMembers() : rankFive ? rankFive.pool
      : tower ? candidates.filter(mon => mon.tower && (!simulationFilters.shinyOnly || mon.shiny))
      : dailyEventModes.includes(mode) ? candidates.filter(mon => mon.eventEligible && matchesSimulationFilters(mon))
      : eligibleSimulationCandidates(candidates, mode);
    const filters = tower ? " · 전체 보유 대상 · 종별 선별" + (simulationFilters.shinyOnly ? " · 이로치만" : "")
      : rankFive ? ` · 진화 전 ${rankFive.excluded}마리 제외` + (simulationFilters.shinyOnly ? ` · 이로치만(비이로치 ${rankFive.shinyExcluded}마리 제외)` : "")
      : forecast ? (simulationFilters.shinyOnly ? " · 이로치만" : "")
      : simulationFilters.rankedOnly ? " · 랭크 I 이상" + (simulationFilters.shinyOnly ? " · 이로치만" : "")
      : simulationFilters.minimumsEnabled ? ` · 일반 후보 Lv.${simulationFilters.minLevel} 이상 · 종족값 ${simulationFilters.minBst} 이상` + (simulationFilters.shinyOnly ? " · 이로치만" : "")
      : simulationFilters.shinyOnly ? " · 이로치만" : " · 후보 제한 꺼짐";
    const opponentTier = chosenOpponentTier(forecast) ?? (forecast ? 5 : raidOpponentStage(game.screen, mode));
    const opponent = opponentTier && !game.screen.fixed ? " · 상대 " + (forecast && opponentTier === 5
      ? "엘리트 V + 이로치 V" : raidOpponentLabel(opponentTier, megaTeam)) : "";
    const levels = level100 ? forecast || simulationFilters.rankedOnly ? " · Lv.100 가정"
      : " · 랭크 I 이상과 메가·원시폼 Lv.100 가정" : "";
    const customProjectionView = forecast && rankProjectionSource === "custom";
    const requiredSlots = {expedition: 3, elite: 6, capture: Number(game?.screen?.size) || 6, "elite-league": 6, "daily-raid": 2, bloc: 10, candy: 6}[mode] ?? (forecast ? 6 : 0);
    const shinyNote = simulationFilters.shinyOnly && !customProjectionView
      ? pool.length === 0
        ? " · 이로치만 추천: 조건에 맞는 이로치 후보가 없어요. '⚙ 설정 → 추천 후보 제한'에서 이로치만 추천을 끄거나 조건을 낮춰 주세요."
        : requiredSlots && pool.length < requiredSlots ? ` · 이로치 후보가 ${pool.length}마리뿐이라 최대 ${pool.length}자리까지만 채워질 수 있어요.` : ""
      : "";
    $("#sim-eligibility").textContent = customProjectionView
      ? `고정 ${pool.length}/6마리${pool.length > 0 && pool.length < 6 ? ` · 빈 자리 ${6 - pool.length}자리 자동 탐색 가능` : ""} · 개별 랭크·포록·이로치 적용${opponent}`
      : `${forecast && rankProjectionSource==="all" ? "전체 도감 후보" : "출전 후보"} ${pool.length}마리${filters}${levels}${opponent}${shinyNote}`;
  }
  for (const option of $("#sim-depth").options) option.textContent = option.value + "회";
  $("#simulate").textContent = simulationButtonLabel(mode);
}

// Preserve the completed, explicitly requested recommendation even if the
// player visits another game tab and returns. All member indices belong to its
// calculation roster, not necessarily the current save's row order.
function restoreExpeditionSnapshot() {
  const snapshot = frozenExpedition;
  if (typeof expeditionTab === "function" && !showingGrowth() && expeditionTab() === "current") return false;
  if (mode !== "expedition" || showingGrowth() || !snapshot || snapshot.tabId !== gameTab?.id ||
      snapshot.key !== simulationResultKey(undefined, undefined, {frozen:true})) return false;
  const liveRoster = candidates;
  try {
    candidates = snapshot.roster;
    renderSimulation(snapshot.kind, snapshot.result);
    $("#sim-status").textContent += " · 계산 시점 고정";
    expeditionAutoArmed = true;
  } finally { candidates = liveRoster; }
  return true;
}

function renderWithCalculationRoster(kind,result,roster) {
  const liveRoster=candidates;
  try { candidates=roster; renderSimulation(kind,result); }
  finally { candidates=liveRoster; }
}

function resetSimulation() {
  optimizationResults.clear();
  growthResult = null;
  clearSimulation();
}

function selectSimulationView(next) {
  if (activeSimulationView() === next) return;
  selectedSimulationView = next;
  try {
    localStorage.setItem(simulationViewPreference, next);
  } catch {
    // Keep the selected view for the current panel.
  }
  clearSimulation();
  if (showingGrowth()) {
    if (growthResult) renderGrowthGuide(growthResult);
  } else if (!restoreExpeditionSnapshot()) {
    const cached = optimizationResults.get(simulationResultKey());
    if (cached) renderWithCalculationRoster(teamComparisonKind(),cached.result,cached.roster);
  }
}

function activateSimulationControl(next) {
  if (next !== "growth") {
    selectSimulationView(next);
    return;
  }
  if (!canCompareGrowth() || manualSimulationRequest || showingGrowth()) return;
  selectSimulationView("growth");
  $("#simulate").focus({preventScroll: true});
  if (!growthResult) void simulateFromGame(true);
}

function selectGrowthBasis(useCurrent) {
  if (growthUseCurrent === useCurrent) return;
  growthUseCurrent = useCurrent;
  growthResult = null;
  clearSimulation();
  if (showingGrowth()) void simulateFromGame(true);
}

function setSimulationLevel(level100) {
  if (!canChooseSimulationLevel() || teamAtLevel100 === level100) return;
  const hasRun = simulationWorker || optimizationResults.has(simulationResultKey());
  teamAtLevel100 = level100;
  clearSimulation();
  if (restoreExpeditionSnapshot()) return;
  const cached = optimizationResults.get(simulationResultKey());
  if (cached) renderWithCalculationRoster(teamComparisonKind(),cached.result,cached.roster);
  else if (hasRun && mode !== "expedition") startSimulation();
}

function simulationInputs(growth = false) {
  if (mode === "tower") {
    const pool = candidates.filter(mon => mon.tower && (!simulationFilters.shinyOnly || mon.shiny));
    if (!pool.length) {
      $("#sim-status").textContent = simulationFilters.shinyOnly
        ? "이로치만 추천이 켜져 있어 타워에 출전할 이로치 포켓몬이 없어요. '⚙ 설정 → 추천 후보 제한'에서 이로치만 추천을 꺼 주세요."
        : "타워에 출전할 보유 포켓몬을 찾지 못했어요.";
      return null;
    }
    return {kind: mode, candidates: pool, screen: {...game.screen, autoSwitch: game.autoSwitch}};
  }
  if (dailyEventModes.includes(mode)) {
    const screen = game.screen;
    if (mode === "candy" ? !gameData.types[screen.type] : !gameData.dex[screen.target] || mode === "bloc" && !screen.taste) {
      $("#sim-status").textContent = "게임에 오늘의 보스나 타입이 표시되면 다시 눌러 주세요.";
      return null;
    }
    const eligible = candidates.filter(mon => mon.eventEligible);
    const pool = eligible.filter(mon => matchesSimulationFilters(mon));
    // Raid lent copies sit beside the MINE squad: keep the own-team baseline readable
    // even when the saved raid team also contains borrowed copies (selectedCount > size).
    const currentTeam = (screen.selected ?? []).map((id) => eligible.find((mon) => mon.rosterIndex === id)).filter(Boolean);
    const readable = currentTeam.length === Math.min(screen.selectedCount ?? currentTeam.length, screen.size ?? currentTeam.length)
      ? currentTeam : [];
    if (mode === "daily-raid") {
      const threat = observedThreat;
      if (!threat?.target) return null;
      const cached = game.dailyOffers;
      return {kind: mode, candidates: pool, threat, screen: {...screen, encounter: "raid",
        currentTeam: readable, availableHelpers: screen.offersOpen ? screen.availableHelpers : cached ?? [],
        lentMons: isFriendLendExcluded() ? [] : (simulationFilters.shinyOnly ? (screen.lentMons ?? []).filter(mon => mon.shiny) : screen.lentMons),
        sawChooser: screen.offersOpen || Boolean(cached), restrictCandidates: hasSimulationRestrictions()}};
    }
    return {kind: mode, candidates: pool, currentTeam: readable, screen: {...screen, dexEnd: game.dexEnd,
      autoSwitch: game.autoSwitch, restrictCandidates: hasSimulationRestrictions()}};
  }
  const projection = !growth && rankFiveForecast();
  const pool = projection ? rankProjectionMembers()
    : growth ? candidates.filter(mon => mon[simulatorEligibility(mode)] && !mon.lent && (!simulationFilters.shinyOnly || mon.shiny)) : eligibleSimulationCandidates(candidates, mode);
  const fillProjection = projection && rankProjectionSource === "custom" && fillSearchRequested;
  if (projection && rankProjectionSource === "custom") {
    const pairError = projectionTeamError(pool, false);
    if (pairError) { $("#sim-status").textContent = pairError; return null; }
    if (fillProjection) {
      if (pool.length < 1 || pool.length > 5) {
        $("#sim-status").textContent = "빈 자리 조합 탐색은 고정할 포켓몬을 1~5마리 채우면 사용할 수 있어요.";
        return null;
      }
    } else {
      const error = projectionTeamError(pool);
      if (error) { $("#sim-status").textContent = error; return null; }
    }
  }
  if (growth && mode === "expedition") {
    const bay = game.bays.find((bay) => String(bay.bay) === $("#sim-growth-bay").value && !bay.busy);
    if (!bay) {
      $("#sim-status").textContent = "육성 효과를 비교할 빈 탐험 자리가 없어요.";
      return null;
    }
    const available = pool.filter((mon) => !mon.reservedBays?.some((other) => other !== bay.bay));
    return {kind: mode, candidates: available, currentTeam: bay.team.map((id) =>
      available.find((mon) => mon.rosterIndex === id)).filter(Boolean), from: Number($("#sim-start").value), theme: bay.theme};
  }
  if (mode === "elite-league") {
    const {region, tier} = game.screen;
    const currentTeam = (game.screen.selected ?? []).map((id) => candidates.find((mon) => mon.rosterIndex === id && mon.eliteLeague)).filter(Boolean);
    return {kind: mode, candidates: pool, region, tier, currentTeam, autoSwitch: game.autoSwitch,
      restrictCandidates: hasSimulationRestrictions()};
  }
  if (mode === "elite" || mode === "capture") {
    const opponentTier = growth ? null : chosenOpponentTier(projection);
    const manualTier = !projection && opponentTier;
    const threat = manualTier ? {...observedThreat, tier: opponentTier === 7 ? 1 : Math.min(opponentTier, 5)} : observedThreat;
    const {zone, size} = game.screen;
    const level = Number(game.screen.level);
    if (mode === "elite" && !(threat?.target && (projection || threat.tier >= 1 && threat.tier <= 5))) {
      $("#sim-status").textContent = "게임 지도에서 엘리트 I~V 보스 상세 화면을 열어 주세요.";
      return null;
    }
    if (mode === "capture" && !threat?.target && game.screen.target) {
      $("#sim-status").textContent = `${game.screen.title || "이 보스"}의 전투 데이터가 아직 없어요.`;
      return null;
    }
    if (mode === "capture" && !(threat?.target && level >= 1 && level <= 100 && size > 0)) {
      $("#sim-status").textContent = "게임에서 포획 레이드의 팀 편성 화면을 열어 주세요.";
      return null;
    }
    const target = Number(Object.keys(gameData.dex).find((id) => gameData.dex[id] === threat.target));
    const selected = game.screen.selected ?? [];
    const currentTeam = selected.map((id) => candidates.find((mon) => mon.rosterIndex === id && !mon.away));
    const readableTeam = [];
    if (currentTeam.length === game.screen.selectedCount && currentTeam.every(Boolean)) {
      for (const mon of currentTeam) {
        if ((mode === "elite" || game.screen.legendaryMega) && game.screen.usesAdventureTeam && readableTeam.some((member) =>
          !eliteTeamCompatible(member, mon))) continue;
        readableTeam.push(mon);
      }
    }
    const pooled = new Set(pool.map(mon => mon.rosterIndex));
    const megaBases = new Set(Object.values(shinyDexData.megaBase));
    const formCandidates = growth || projection ? [] : candidates.filter(mon =>
      (mode === "elite" ? mon.elite : mon.captureEligible) && megaBases.has(mon.id) && !pooled.has(mon.rosterIndex) &&
      (!hasSimulationRestrictions() || matchesSimulationFilters(mon)));
    return {kind: fillProjection ? "elite-rank-five-fill" : (projection ? rankProjectionKind() : (growth ? mode : selectedRaidKind() ?? mode)), candidates: pool, threat, opponentTier, currentTeam: projection ? [] : readableTeam,
      ...(fillProjection ? {fillCandidates: rankFillCandidates(pool)} : {}),
      screen: {target, zone, level, size, night: game.screen.night, diagnosticCapture: !growth && !projection && mode === "elite",
      encounter: game.screen.encounter, worldBoss: game.screen.worldBoss, chroma: manualTier ? (opponentTier === 6 ? (game.screen.chroma || 2) : null) : game.screen.chroma,
      legendaryMega: game.screen.legendaryMega,
      restrictCandidates: !projection && !growth && hasSimulationRestrictions(),
      raidAllies: game.screen.raidAllies, raidWeather: game.screen.raidWeather,
      battleWeather: game.screen.battleWeather, battleWeatherKey: game.screen.battleWeatherKey,
      timedMega: game.screen.timedMega, megaShiny: game.screen.megaShiny, megaInChapter: game.screen.megaInChapter,
      megaInventory: projection ? null : {...game.growthInventory, owned: game.ownedDex}, formCandidates,
      currentTeam: projection ? [] : readableTeam}};
  }
  const theme = $("#theme").value;
  const excludedThemes = expeditionExcluded.slice();
  const excludedSet = new Set(excludedThemes);
  if (theme === "theme-audit") {
    if (!game.remaining) {
      $("#sim-status").textContent = "오늘 남은 탐험 횟수가 없어요.";
      return null;
    }
    return {kind:"expedition-audit", candidates:pool, excludedThemes, bays:game.bays,
      remaining:game.remaining, dailyObjective:"floors",
      undergroundBest:game.undergroundBest, undergroundPlates:game.undergroundPlates,
      dexEnd:game.dexEnd, autoSwitch:game.autoSwitch};
  }
  if (theme === "theme-peaks") {
    return {kind:"expedition-peaks", candidates:pool, excludedThemes,
      undergroundBest:game.undergroundBest, undergroundPlates:game.undergroundPlates,
      dexEnd:game.dexEnd, autoSwitch:game.autoSwitch};
  }
  if (theme === "all-themes") {
    return {kind:"expedition-themes", candidates:pool, excludedThemes,
      undergroundBest:game.undergroundBest, undergroundPlates:game.undergroundPlates,
      dexEnd:game.dexEnd, autoSwitch:game.autoSwitch};
  }
  if (theme === "daily" || theme === "raid-aware") {
    if (!game.remaining) {
      $("#sim-status").textContent = "오늘 남은 탐험 횟수가 없어요.";
      return null;
    }
    return {kind: theme === "raid-aware" ? "expedition-raid" : "expedition-daily", candidates: pool, bays: game.bays, remaining: game.remaining, excludedThemes,
      dailyObjective:"floors",
      restrictCandidates: hasSimulationRestrictions(),
      undergroundBest: game.undergroundBest,
      undergroundPlates: game.undergroundPlates, dexEnd: game.dexEnd, autoSwitch: game.autoSwitch};
  }
  const free = game.bays.filter((bay) => !bay.busy && themes[bay.theme] && !excludedSet.has(bay.theme));
  const skippedBays = game.bays.filter(bay=>!bay.busy && excludedSet.has(bay.theme)).map(({bay,theme})=>({bay,theme}));
  if (excludedSet.has(theme)) { $("#sim-status").textContent = "제외 설정에서 해당 테마를 먼저 해제해 주세요."; return null; }
  const byIndex = new Map(candidates.map((mon) => [mon.rosterIndex, mon]));
  function currentTeam({bay, team}) {
    const members = team.map((id) => byIndex.get(id));
    const reason = !members.length ? "empty"
      : members.length !== 3 ? "incomplete"
        : members.some((mon) => !mon) ? "unreadable"
          : members.some((mon) => !mon.expedition) ? "unavailable" : null;
    return {bay, reason, members: reason ? [] : members};
  }
  const requests = theme === "auto" ? free.map((slot) => ({
    theme: slot.theme, bay: slot.bay, currentTeams: [currentTeam(slot)],
  })) : [{theme, currentTeams: free.filter((slot) => slot.theme === theme).map(currentTeam)}];
  const limit = theme === "auto" ? Math.min(game.remaining, requests.length) : 1;
  if (!requests.length || (!limit && !requests.some(({currentTeams}) => currentTeams.some(({reason}) => !reason)))) {
    $("#sim-status").textContent = skippedBays.length && !requests.length ? "현재 빈 자리가 모두 제외 테마예요." : "예측할 빈 탐험 자리나 오늘 남은 출전 횟수가 없어요. 특정 테마를 고르면 따로 예측할 수 있어요.";
    return null;
  }
  return {kind: mode, candidates: pool, requests, limit, excludedThemes, skippedBays,
    restrictCandidates: hasSimulationRestrictions(),
    undergroundBest: game.undergroundBest, undergroundPlates: game.undergroundPlates,
    objective: theme === "auto" ? $("#exp-objective").value : "peak",
    reassign: theme === "auto" && !$("#exp-keep-bays").checked,
    dexEnd: game.dexEnd, autoSwitch: game.autoSwitch};
}

function simulationCard(title, parent = $("#sim-results")) {
  const article = document.createElement("article");
  const heading = document.createElement("h2");
  heading.textContent = title;
  article.append(heading);
  parent.append(article);
  return article;
}

function simulationLine(parent, value) {
  const line = document.createElement("p");
  line.textContent = value;
  parent.append(line);
}

function simulationRosterLabel(container, id, text) {
  const mon = candidates.find((entry) => entry.rosterIndex === id);
  return globalThis.pokemonIcons.label(container, mon?.id, text, mon?.shiny);
}

function simulationTeamLine(parent, title, team) {
  const line = document.createElement("p");
  line.textContent = title;
  const lineup = document.createElement("div");
  lineup.className = "pokemon-preview";
  for (const id of team) {
    const item = document.createElement("span");
    item.className = "pokemon-label";
    simulationRosterLabel(item, id, simulationName(id));
    lineup.append(item);
  }
  parent.append(line, lineup);
}

function simulationName(id, roster = candidates) {
  const mon = roster.find((entry) => entry.rosterIndex === id);
  return `${mon.shiny ? "✦ " : ""}${mon.profile.name}${mon.lent ? " · 대여" + (mon.friendName ? `(${mon.friendName})` : "") : ""}`;
}

function raidFormAction(formFrom) {
  return gameData.dex[formFrom]?.mega ? "메가 해제" : "메가진화";
}

function simulationMember({id, level, speciesId, formFrom}, roster = candidates) {
  const mon = roster.find((entry) => entry.rosterIndex === id);
  const label = level === mon.level ? `Lv.${level}` : `Lv.${mon.level} → Lv.${level}`;
  const rank = mon.rank ? ` · 랭크 ${["", "I", "II", "III", "IV", "V"][mon.rank]}` : "";
  const shiny = mon.shiny && mon.shinyBonus != null ? ` · 이로치 +${Math.round(mon.shinyBonus * 100)}%${mon.shinyBonusEstimated ? " (추정)" : ""}` : "";
  const baseName = `${mon.shiny ? "✦ " : ""}${mon.profile.name}`;
  const name = formFrom ? (mon.shiny ? "✦ " : "") + gameData.dex[speciesId].name + " (" + raidFormAction(formFrom) + ")"
    : baseName;
  const lent = mon.lent ? ` · 대여${mon.friendName ? "(" + mon.friendName + ")" : ""}` : "";
  return `${name} · ${label}${rank}${shiny}${lent}`;
}

const raidTimingNote = "클리어 시간은 보스를 쓰러뜨린 판의 평균입니다. 1배속은 2.8초/행동, 오프라인은 1.12초/행동으로 환산하며 화면 연출은 제외한 비교용 추정치예요.";

function battleTime(seconds) {
  if (!Number.isFinite(seconds)) return "";
  const rounded = Math.max(1, Math.round(seconds));
  const minutes = Math.floor(rounded / 60);
  return `약 ${minutes ? `${minutes}분 ` : ""}${rounded % 60}초`;
}

function clearTimeLabel(result, basePace = false) {
  const time = battleTime(result.clearSeconds);
  return time ? ` · 예상 클리어${basePace ? "(1배속)" : ""} ${time}` : "";
}

// Offline raid/zone replay uses at least 2.5x pace (ACTION_MS 2800 / OFFLINE_STEP_MS 1120).
// This is boss combat only, not the duration of a capture attempt or a full zone loop.
function offlineBossTimeLabel(result) {
  const seconds = Number.isFinite(result?.clearActions) ? result.clearActions * 1.12 : null;
  const time = battleTime(seconds);
  return time ? ` · 오프라인 보스전 ${time}` : "";
}

// Special zone and event.raid offline loops share the same action clock.
// Chapter mega and world boss are not verified special-zone loops.
function hasOfflineBossTiming(kind, screen, stage) {
  return !screen?.worldBoss && !screen?.megaInChapter &&
    (kind === "daily-raid" || kind === "capture" || kind === "elite" && stage === 6);
}

function regionalRaidNote(allyCount) {
  return allyCount ? `게임에서 읽은 동료 ${allyCount}마리와 함께 계산했습니다.`
    : "동료 정보가 없어 내 포켓몬만 출전하는 경우로 계산했어요.";
}

function renderRaidClones(rows, size, parent, labelMember) {
  const card = simulationCard(`동일 개체 ${size}마리 비교`, parent);
  simulationLine(card, "각 행은 같은 개체로 모든 자리를 채웠을 때의 결과예요. 추천팀은 실제 출전 가능한 편성끼리 비교합니다.");
  const region = document.createElement("div");
  region.className = "sim-table";
  region.tabIndex = 0;
  region.setAttribute("role", "region");
  region.setAttribute("aria-label", "동일 개체 시뮬레이션 결과");
  const table = document.createElement("table");
  const header = table.createTHead().insertRow();
  for (const label of ["포켓몬", "승률", "클리어(1배속)", "패배(1배속)", "피해"]) {
    const cell = document.createElement("th");
    cell.scope = "col";
    cell.textContent = label;
    header.append(cell);
  }
  const body = table.createTBody();
  // Rows are already ranked. Keep each species' strongest row visible and
  // reveal the remaining owned/lent copies on demand without running battles.
  const species = new Map(candidates.map(mon => [mon.rosterIndex, mon.id]));
  const groups = new Map();
  for (const row of rows) {
    const key = species.get(row.id) ?? "unknown:" + row.id;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  function addRow(row) {
    const line = body.insertRow();
    const cell = line.insertCell();
    labelMember(cell, row);
    line.insertCell().textContent = `${simulationWinRate(row)}`;
    for (const value of [row.clearSeconds, row.lossSeconds]) {
      line.insertCell().textContent = battleTime(value) || "—";
    }
    line.insertCell().textContent = `${Math.round(row.damage * 100)}%`;
    return {line, cell};
  }
  for (const group of groups.values()) {
    const {cell} = addRow(group[0]);
    if (group.length < 2) continue;
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = `다른 개체 ${group.length - 1}마리 ▾`;
    button.setAttribute("aria-expanded", "false");
    const details = group.slice(1).map(row => {
      const {line} = addRow(row);
      line.style.display = "none";
      return line;
    });
    button.addEventListener("click", () => {
      const open = button.getAttribute("aria-expanded") !== "true";
      button.setAttribute("aria-expanded", String(open));
      button.textContent = `다른 개체 ${group.length - 1}마리 ${open ? "▴" : "▾"}`;
      for (const line of details) line.style.display = open ? "" : "none";
    });
    cell.append(document.createTextNode(" "), button);
  }
  region.append(table);
  card.append(region);
}

function floorSummary(row) {
  return `평균 ${row.mean.toFixed(1)}층 · ${row.trials ?? 100}회 결과의 가운데 80% ${row.low}–${row.high}층`;
}

function expeditionLootCount(expected) {
  return expected > 0 && expected < .01 ? "0.01개 미만" : `${+expected.toFixed(2)}개`;
}

function miningTime(ms) {
  if (!Number.isFinite(ms) || ms < 0) return "—";
  if (ms === 0) return "0초";
  return ms < 1000 ? "1초 미만" : battleTime(ms / 1000);
}

function renderExpeditionLoot(parent, forecasts) {
  if (!forecasts?.length) return;
  const withMining = forecasts.some(({miningMs}) => Number.isFinite(miningMs));
  const grades = ["uncommon", "rare", "legendary", "mega"];
  const maxima = grades.map(grade => Math.max(...forecasts.map(row => Number((row[grade] ?? 0).toFixed(2)))));
  const region = document.createElement("div");
  region.className = "sim-table";
  const table = document.createElement("table");
  table.setAttribute("aria-label", withMining ? "출발층별 평균 원석과 예상 채굴 시간" : "출발층별 평균 원석 획득량");
  const header = table.createTHead().insertRow();
  const labels = ["출발", "조금 드묾", "드묾", "전설", "지존"];
  if (withMining) labels.push("예상 채굴");
  for (const label of labels) {
    const column = document.createElement("th");
    column.scope = "col";
    column.textContent = label;
    if (label === "지존") column.title = "지존의 원석";
    header.append(column);
  }
  const body = table.createTBody();
  for (const forecast of forecasts) {
    const row = body.insertRow();
    const start = document.createElement("th");
    start.scope = "row";
    start.textContent = forecast.from + "층";
    row.append(start);
    for (const [index, grade] of grades.entries()) {
      const cell = row.insertCell();
      const value = Number(forecast[grade] ?? 0);
      cell.textContent = expeditionLootCount(value);
      if (maxima[index] > 0 && Number(value.toFixed(2)) === maxima[index]) {
        cell.className = "exp-loot-max " + grade;
        cell.title = "이 원석의 최고 기댓값";
      }
    }
    if (withMining) row.insertCell().textContent = miningTime(forecast.miningMs);
  }
  region.append(table);
  parent.append(region);
  if (withMining) simulationLine(parent, "예상 채굴은 1층 전투 표본에서 출발층 이후의 바위 시간을 합산한 값이에요. 전투·이동 시간은 포함되지 않아요.");
}

function renderExpeditionOrderComparison(parent, comparison) {
  const rows = comparison?.rows;
  if (!Array.isArray(rows) || rows.length < 2) return;
  const [baseline, ...alternatives] = rows;
  const improved = alternatives.filter(row => row.mean >= baseline.mean + 1);
  if (!improved.length) return;
  const detail = document.createElement("details");
  const summary = document.createElement("summary");
  summary.textContent = `팀원 순서 대안 · +${(improved[0].mean - baseline.mean).toFixed(1)}층`;
  detail.append(summary);
  for (const [index, row] of [baseline, ...improved].entries()) {
    const names = row.team.map(id => simulationName(id));
    simulationLine(detail, `${index ? "대안" : "기준 편성"} · ${names.join(" → ")} · ${floorSummary(row)}`);
  }
  if (comparison.trials) simulationLine(detail, `각 ${comparison.trials / 2}회씩 두 번 검증해 모두 1층 이상 개선됐어요. 순서를 바꾸려면 게임에서 직접 편성하세요.`);
  parent.append(detail);
}

function renderExpeditionHistory(parent, theme, plan) {
  const records = game?.expeditionHistory?.[theme];
  if (!records?.length) return;
  const best = records.reduce((a, b) => b.floor > a.floor ? b : a);
  const latest = records.reduce((a, b) => b.at > a.at ? b : a);
  const entries = best === latest ? [["최고·최근 기록", best]] : [["최고 기록", best], ["최근 기록", latest]];
  const current = new Map((game?.captured ?? []).map(mon => [mon.guideUid, mon]));
  const detail = document.createElement("details");
  const summary = document.createElement("summary");
  summary.textContent = "탐험 일지";
  detail.append(summary);
  for (const [title, record] of entries) {
    const names = record.members.map(({id, shiny}) => (shiny ? "✦ " : "") + (gameData.dex[id]?.name ?? `도감 #${id}`));
    simulationLine(detail, `${title} · ${record.from}층 출발 · ${record.floor}층 도달`);
    simulationLine(detail, names.join(" → "));
    const lineup = record.members.map(({uid, id, shiny}) => {
      const mon = current.get(uid);
      return mon?.id === id && Boolean(mon.shiny) === shiny
        ? {...mon, profile:gameData.dex[id]} : null;
    });
    const ready = game.remaining > 0 && lineup.every((mon, i) => mon?.expedition && !mon.away && !mon.usedToday &&
      lineup.slice(0, i).every(other => other && expeditionCompatible(other, mon)));
    simulationLine(detail, ready ? "기록 팀 · 현재 출전 가능" : "기록 팀 · 현재 출전 불가 또는 개체 정보 없음");
  }
  if (Number.isFinite(plan?.mean)) simulationLine(detail, `추천 팀 평균 ${plan.mean.toFixed(1)}층 · 일지는 과거 1회 결과예요.`);
  parent.append(detail);
}

function renderEstimatedFriendBonus(parent, team) {
  const ids = new Set((team ?? []).map(member => typeof member === "object" ? member.id : member));
  const estimated = candidates.filter(mon => ids.has(mon.rosterIndex) && mon.lent && mon.shinyBonusEstimated);
  if (!estimated.length) return;
  const names = estimated.map(mon => mon.profile.name).join(", ");
  simulationLine(parent, `${names}의 대여 이로치 보정은 추정값이에요. 실제 보정이 다르면 추천 결과도 바뀔 수 있어요.`);
}

function renderExpeditionCopyComparison(parent, plan, baseline = plan) {
  const {groups, multi} = plan?.copyComparison ?? {};
  if (!groups?.length) return;
  const details = document.createElement("details");
  const summary = document.createElement("summary");
  summary.textContent = "내 개체 · 친구 대여 교체 비교";
  details.append(summary);
  simulationLine(details,"같은 종·폼에서 순서를 고정하고 이미 계산한 결과만 표시해요. 다른 추천팀에 배정된 개체는 제외돼요.");
  const label = member => {
    const rank=member.rank ? " · 랭크 "+["","I","II","III","IV","V"][member.rank] : "";
    const shiny=member.shiny ? " · 이로치"+(member.shinyBonus!=null?" +"+Math.round(member.shinyBonus*100)+"%"+(member.shinyBonusEstimated?" (추정)":""):"") : "";
    return member.name+" · "+(member.lent ? "대여"+(member.friendName?"("+member.friendName+")":"") : "내 개체")+
      " · Lv."+member.level+rank+shiny;
  };
  function metric(result) {
    if (!result) return "미계산 · 이 편성으로 출전 가능";
    const delta=result.mean-baseline.mean;
    const diff=(delta>=0?"+":"")+delta.toFixed(1);
    return floorSummary(result)+" · 기준 대비 "+diff+"층 · 대여 보너스 +"+Math.round((result.lootBonus??0)*100)+"%"+
      (result.trials < (baseline.trials??100) ? " (적은 표본 · 참고용)" : "");
  }
  for (const group of groups) {
    simulationLine(details,"기준: "+label(group.member));
    for (const row of group.alternatives) {
      simulationLine(details,label(row.member));
      simulationLine(details,row.legal ? metric(row.result) : "이 자리만 교체하면 출전 불가");
    }
  }
  if(groups.length>1) {
    simulationLine(details,"여러 자리 함께 바꾸기 · 기존 계산 결과만");
    const selects=groups.map(group=>{
      const select=document.createElement("select");
      addOption(select,label(group.member),String(group.member.id));
      for(const {member} of group.alternatives) addOption(select,label(member),String(member.id));
      details.append(select);
      return {group,select};
    });
    const line=document.createElement("p");
    const cache = new Map((multi ?? []).map(row => [row.key, row.result]));
    const lineup = plan.team ?? baseline.team ?? [];
    const byIndex = new Map(candidates.map(mon => [mon.rosterIndex, mon]));
    const refresh = () => {
      const changes = selects.flatMap(({group, select}) => {
        if (String(group.member.id) === select.value) return [];
        const option = group.alternatives.find(({member}) => String(member.id) === select.value);
        return option ? [{slot:group.slot, ...option}] : [];
      });
      if (!changes.length) { line.textContent = metric(baseline); return; }
      const result = changes.length === 1 ? changes[0].result
        : cache.get(changes.map(({slot, member}) => `${slot}:${member.id}`).join(","));
      const replacements = new Map(changes.map(({slot, member}) => [slot, member.id]));
      const picked = lineup.map((id, slot) => byIndex.get(replacements.get(slot) ?? id));
      const canCheck = picked.length === 3 && picked.every(Boolean);
      const illegal = changes.length === 1 && changes[0].legal === false ||
        canCheck && picked.some((mon, index) => picked.slice(0, index).some(other => !expeditionCompatible(mon, other)));
      line.textContent = illegal ? "출전 불가 · 팀 편성 조건에 맞지 않아요."
        : result || canCheck || changes.length === 1 ? metric(result)
          : "미계산 · 이 조합의 출전 여부는 확인되지 않았어요.";
    };
    for(const {select} of selects) select.addEventListener("change",refresh);
    details.append(line); refresh();
  }
  parent.append(details);
}

function renderExpeditionCurrentTeams(parent, teams, automatic) {
  const reasons = {empty: "저장된 편성 없음", incomplete: "편성에 3마리가 필요해요",
    unreadable: "일부 개체의 전투 데이터를 읽지 못했어요", unavailable: "편성에 출전할 수 없는 개체가 있어요"};
  for (const current of teams) {
    const heading = automatic ? "현재 팀" : `${current.bay + 1}번 현재 팀`;
    if (current.reason) {
      simulationLine(parent, `${heading} · ${reasons[current.reason]}`);
      continue;
    }
    simulationTeamLine(parent, heading, current.team);
    simulationLine(parent, floorSummary(current));
    renderExpeditionLoot(parent, current.loot);
    renderExpeditionCopyComparison(parent,current);
  }
  if (!teams.length) simulationLine(parent, "현재 팀 · 이 테마의 빈 슬롯에 저장된 편성 없음");
}

function renderRaidTeam(title, result, note, parent, labelMember, offline = false) {
  const card = simulationCard(title, parent);
  if (note) simulationLine(card, note);
  if (!result) return card;
  for (const member of result.team) {
    const line = document.createElement("p");
    card.append(labelMember(line, member));
  }
  const wins = result.trials >= 2000 ? ` (${result.wins.toLocaleString("ko-KR")}/${result.trials.toLocaleString("ko-KR")}승)` : "";
  simulationLine(card, `승률 ${simulationWinRate(result)}${wins}${clearTimeLabel(result, true)}${offline ? offlineBossTimeLabel(result) : ""} · 평균 보스 HP ${Math.round(result.damage * 100)}% 피해`);
  if (result.bossHp) simulationLine(card, `보스 최대 HP ${result.bossHp.toLocaleString("ko-KR")}`);
  if (result.lossSeconds !== null) simulationLine(card, `패배 평균(1배속) ${battleTime(result.lossSeconds)}`);
  return card;
}

function renderRaidCachedCopies(card, groups, labelMember, baseline, offline, multi = [], compatible) {
  if (!groups?.length) return;
  const details = document.createElement("details");
  const summary = document.createElement("summary");
  summary.textContent = "같은 종 개체 교체 비교";
  details.append(summary);
  simulationLine(details, "나머지 팀원과 순서를 고정한 기존 계산 결과만 표시합니다. 추가 계산은 없어요.");
  for (const {member, alternatives} of groups) {
    const heading = document.createElement("p");
    heading.append("기준: ");
    labelMember(heading, member);
    details.append(heading);
    for (const {member: copy, result} of alternatives) {
      const row = document.createElement("p");
      labelMember(row, copy);
      const metric = document.createElement("small");
      metric.style.display = "block";
      metric.textContent = result
        ? `${result.trials}회 · 승률 ${simulationWinRate(result)}${clearTimeLabel(result, true)}${offline ? offlineBossTimeLabel(result) : ""} · 피해 ${Math.round(result.damage * 100)}%${result.trials < baseline.trials ? " (기준보다 적은 표본)" : ""}`
        : "미계산 · 이 자리로 교체 가능";
      row.append(metric);
      details.append(row);
    }
  }
  if (groups.length > 1) {
    const controls = document.createElement("div");
    simulationLine(controls, "여러 자리 함께 바꾸기 · 기존 계산 결과만");
    const selects = groups.map(group => {
      const label = document.createElement("label");
      const select = document.createElement("select");
      addOption(select, simulationMember(group.member), String(group.member.id));
      for (const {member} of group.alternatives) addOption(select, simulationMember(member), String(member.id));
      label.append(select);
      controls.append(label);
      return {group,select};
    });
    const metric = document.createElement("p");
    const cached = new Map(multi.map(row => [row.key,row.result]));
    const byIndex = new Map(candidates.map(mon => [mon.rosterIndex, mon]));
    function refresh() {
      const changes = selects.flatMap(({group, select}) => {
        if (String(group.member.id) === select.value) return [];
        const option = group.alternatives.find(({member}) => String(member.id) === select.value);
        return option ? [{slot:group.slot, ...option}] : [];
      });
      const result = changes.length === 0 ? baseline : changes.length === 1 ? changes[0].result
        : cached.get(changes.map(({slot, member}) => `${slot}:${member.id}`).join(","));
      if (result) {
        metric.textContent = `${result.trials}회 · 승률 ${simulationWinRate(result)}${clearTimeLabel(result,true)}${offline ? offlineBossTimeLabel(result) : ""} · 피해 ${Math.round(result.damage*100)}%`;
        return;
      }
      const replacements = new Map(changes.map(({slot, member}) => [slot, member]));
      const picked = (baseline?.team ?? []).map((before, slot) => {
        const member = replacements.get(slot) ?? before;
        const mon = byIndex.get(member.id);
        return mon && member.speciesId != null ? {...mon, id:member.speciesId, profile:gameData.dex[member.speciesId]} : mon;
      });
      const canCheck = Boolean(compatible && picked.length && picked.every(Boolean));
      const illegal = canCheck && (new Set(picked.map(mon => mon.rosterIndex)).size !== picked.length ||
        picked.some((mon, index) => picked.slice(0,index).some(other => !compatible(mon,other))));
      metric.textContent = illegal ? "출전 불가 · 팀 편성 조건에 맞지 않아요."
        : canCheck ? "미계산 · 이 편성으로 출전 가능" : "미계산 · 이 조합의 출전 여부는 확인되지 않았어요.";
    }
    for (const {select} of selects) select.addEventListener("change",refresh);
    controls.append(metric);
    refresh();
    details.append(controls);
  }
  card.append(details);
}

function raidComparisonSummary(current, recommended) {
  if (!current?.trials || !recommended?.trials) return null;
  const delta = 100 * (recommended.wins / recommended.trials - current.wins / current.trials);
  const parts = [
    `승률 ${simulationWinRate(current)} → ${simulationWinRate(recommended)} (${delta > 0 ? "+" : ""}${+delta.toFixed(2)}%p)`,
    `내 팀 ${current.trials.toLocaleString("ko-KR")}회 · 추천팀 ${recommended.trials.toLocaleString("ko-KR")}회`,
  ];
  if (Number.isFinite(current.clearSeconds) && Number.isFinite(recommended.clearSeconds)) {
    const seconds = +(recommended.clearSeconds - current.clearSeconds).toFixed(2);
    parts.push(`클리어 시간(1배속) ${battleTime(current.clearSeconds)} → ${battleTime(recommended.clearSeconds)} (${seconds > 0 ? "+" : ""}${seconds}초)`);
  } else {
    parts.push("클리어 시간 차이 —");
  }
  return parts;
}

function renderRaidDiagnostics(parent, diagnostics) {
  if (!diagnostics) return;
  const detail = document.createElement("details");
  const summary = document.createElement("summary");
  summary.textContent = "전투 진단 · 디버그 데이터";
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = "진단 데이터 복사";
  const info = document.createElement("p");
  info.textContent = "계산 당시의 능력치·보정·기술·첫 번째 모의 전투 기록입니다. 계정 및 친구 식별 정보는 포함하지 않습니다.";
  const area = document.createElement("textarea");
  area.readOnly = true;
  area.rows = 6;
  area.style.width = "100%";
  area.style.boxSizing = "border-box";
  area.value = JSON.stringify({extensionVersion:chrome.runtime?.getManifest?.()?.version ?? null,...diagnostics},null,2);
  area.hidden = true;
  button.addEventListener("click", async () => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error("clipboard unavailable");
      await navigator.clipboard.writeText(area.value);
      button.textContent = "복사 완료";
    } catch {
      area.hidden = false;
      area.focus();
      area.select();
      button.textContent = "직접 복사해 주세요";
    }
  });
  detail.append(summary, info, button, area);
  parent.append(detail);
}

function renderRaidOutput(kind, result, parent, usesAdventureTeam, labelMember) {
  renderRaidDiagnostics(parent, result.diagnostics);
  const {rows, size, best, compared, current} = result;
  const stage = result.opponentStage ?? chosenOpponentTier(false) ?? raidOpponentStage(game.screen, kind);
  const offline = hasOfflineBossTiming(kind, game.screen, stage);
  const compatible = kind === "elite" || result.legendaryMega ? eliteTeamCompatible
    : result.regional ? teamRaidCompatible : expeditionCompatible;
  const comparison = raidComparisonSummary(current, best);
  if (comparison) {
    const overview = simulationCard("내 팀 → 추천팀", parent);
    for (const line of comparison) simulationLine(overview, line);
    if (result.currentVerification?.trials) {
      simulationLine(overview, "두 편성의 차이가 작아 같은 조건으로 다시 검증했어요.");
    }
    const sensitivity = result.shinySensitivity;
    if (sensitivity?.outcomes?.length) {
      const details = document.createElement("details");
      const summary = document.createElement("summary");
      summary.textContent = "대여 이로치 보정에 따라 유리한 편성이 바뀌어요";
      details.append(summary);
      if (sensitivity.challenger?.length) {
        simulationLine(details, `비교 후보 · ${sensitivity.challenger.map(member => simulationMember(member)).join(" / ")}`);
      }
      const preferred = {current:"내 팀", recommended:"비교 후보", tie:"동률"};
      simulationLine(details, sensitivity.outcomes.map(({bonus, preferred: key}) =>
        `+${Math.round(bonus * 100)}% 가정 · ${preferred[key]}`).join(" / "));
      simulationLine(details, `가정별 ${sensitivity.trials}회 비교. 대여 보정을 확인하려면 친구 목록을 갱신하세요.`);
      overview.append(details);
    }
    const labelKey = member => member ? `${member.id}:${member.speciesId ?? ""}` : "";
    const changed = Array.from({length:Math.max(current.team.length, best.team.length)}, (_,slot) => slot)
      .filter(slot => labelKey(current.team[slot]) !== labelKey(best.team[slot]));
    if (changed.length) {
      const detail = document.createElement("details");
      const summary = document.createElement("summary");
      summary.textContent = `바뀌는 자리 ${changed.length}곳`;
      detail.append(summary);
      for (const slot of changed) {
        const before = current.team[slot], after = best.team[slot];
        simulationLine(detail, `${slot + 1}번 · ${before ? simulationMember(before) : "빈자리"} → ${after ? simulationMember(after) : "빈자리"}`);
      }
      overview.append(detail);
    }
  }
  const currentCard = renderRaidTeam("내 팀", current, current ?
    `${usesAdventureTeam ? "모험 팀 기준" : "계산 당시 편성"} · ${current.team.length}/${size}마리` :
    "팀 편성 화면을 열고 다시 비교하면 내 팀 결과도 볼 수 있어요.", parent, labelMember, offline);
  renderEstimatedFriendBonus(currentCard, current?.team);
  renderRaidCachedCopies(currentCard, result.currentCopies, labelMember, current, offline, result.currentMultiCopies, compatible);
  const legendaryCap = kind === "elite" || result.legendaryMega || result.regional || kind === "daily-raid";
  const rules = `${legendaryCap ? "전설·환상 최대 1마리 · " : ""}메가·원시 최대 1마리`;
  const hasLent = Boolean(best?.team?.some((member) => candidates.find((entry) => entry.rosterIndex === member.id)?.lent));
  const note = best ? `${rules} · 후보 편성 ${compared}개를 각각 ${result.searchTrials ?? best.trials ?? 100}회 비교` +
    (best.team.length < size ? ` · 출전 가능 ${best.team.length}/${size}마리` : "") +
    (hasLent ? " · 대여 1마리 포함(대여 능력치 보너스 없음)" : "") +
    (!best.wins ? " · 비교한 편성 중 승리 없음" : "") : "추천할 후보가 없어요.";
  if (hasLent) simulationLine(parent, "대여 포켓몬은 한 팀에 1마리까지이며, 승리하면 친구 우정 +1(지역당 1회)을 줍니다. 엘리트·구역·리그 대여에는 레이드 능력치 보너스가 없어요.");
  if (result.keepCurrent) {
    const card = simulationCard("현재 팀 유지", parent);
    simulationLine(card, `비교한 후보 ${compared}개 중 계산 당시 편성이 가장 좋았어요. 승률 ${simulationWinRate(best)}${clearTimeLabel(best, true)}${offline ? offlineBossTimeLabel(best) : ""}`);
  } else {
    const card = renderRaidTeam("추천팀", best, note, parent, labelMember, offline);
    renderEstimatedFriendBonus(card, best?.team);
    renderRaidCachedCopies(card, result.bestCopies, labelMember, best, offline, result.bestMultiCopies, compatible);
  }
  if (result.copyVerification) simulationLine(parent, `같은 종 근소한 후보 ${result.copyVerification.checked}편성을 각각 ${result.copyVerification.trials.toLocaleString("ko-KR")}회 재검증했어요. 교체 보기 자체는 추가 계산하지 않습니다.`);
  if (result.shortTeam?.better?.team) {
    const {better} = result.shortTeam;
    const card = renderRaidTeam(`인원 줄인 추천팀 · ${better.team.length}마리`, better,
      `${better.trials ?? 100}전 전승 유지 · 1배속 평균 ${battleTime(best.clearSeconds - better.clearSeconds)} 단축`, parent, labelMember, offline);
    for (const member of better.removed) {
      const label = labelMember(document.createElement("p"), member);
      label.append(" 제외");
      card.append(label);
    }
  }
  const megaAlternatives = result.megaAlternatives?.filter((option) => best &&
    (option.wins / option.trials > best.wins / best.trials || option.wins / option.trials === best.wins / best.trials &&
      option.clearSeconds != null && best.clearSeconds != null && option.clearSeconds < best.clearSeconds) &&
    option.changes.some(({from, to}) => gameData.dex[from].name !== gameData.dex[to].name));
  if (megaAlternatives?.length) {
    const card = simulationCard("메가 편성 대안", parent);
    simulationLine(card, `기준 편성 승률 ${simulationWinRate(best)}${clearTimeLabel(best, true)}${offline ? offlineBossTimeLabel(best) : ""} · 대안도 각 ${megaAlternatives[0].trials ?? 100}회 비교`);
    for (const option of megaAlternatives) {
      const line = document.createElement("p");
      const names = option.changes.map(({from, to}) => gameData.dex[from].name + " → " + gameData.dex[to].name);
      line.append(names.join(" · "));
      const detail = document.createElement("small");
      detail.textContent = `승률 ${simulationWinRate(option)}${clearTimeLabel(option, true)}${offline ? offlineBossTimeLabel(option) : ""}`;
      detail.style.display = "block";
      line.append(detail);
      card.append(line);
    }
  }
  if (result.regional) simulationLine(parent, regionalRaidNote(result.allyCount));
  if (rows.length) renderRaidClones(rows, size, parent, labelMember);
  simulationLine(parent, raidTimingNote);
  if (offline) simulationLine(parent, "오프라인 보스전은 1.12초/행동 기준의 승리 전투만 환산한 값이며, 진입·재시도·포획 및 구역 이동 시간은 제외합니다.");
  simulationLine(parent, kind === "elite"
    ? "게임의 기술 선택과 상태이상, 지형 날씨를 반영한 추정치입니다. 엘리트 단계 초과 랭크는 10%만 반영됩니다."
    : result.timedMega ? "레이드별 날씨와 보스 배율, 아군에 따른 보스 강화를 반영한 추정치입니다. 승률은 보스를 쓰러뜨린 비율입니다."
      : "보스별 HP와 기술을 반영합니다. 승률은 보스를 쓰러뜨린 비율입니다.");
}

/* v0.4.118: 지하통로 시뮬레이터 개편 — [현재 편성] [팀 추천] 탭, 현재 편성 스냅샷,
   전용 expedition-current 요청, 모든 추천 모드가 공유하는 결과 카드. */
const expeditionReasonLabels = {
  empty: "저장된 편성 없음",
  incomplete: "3마리 미만",
  duplicate: "중복된 개체",
  excess: "3마리 초과",
  conflict: "편성 데이터가 서로 달라요",
  unreadable: "개체 정보를 읽을 수 없어요",
  "order-unknown": "편성 순서를 알 수 없어요",
  "no-theme": "테마 정보 없음",
  "unknown-theme": "알 수 없는 테마",
  missing: "개체 정보를 찾지 못했어요",
  "no-profile": "도감 정보가 없어요",
};
const expeditionCardOpen = new Map();
function createSimulationWorker() {
  return new Worker("simulation-worker.js");
}
const expeditionCurrentState = {
  requestId: 0,
  calcKey: null,
  rows: new Map(),
  expanded: new Set(),
  failed: new Set(),
  progress: null,
  running: false,
};
let expeditionCurrentWorker = null;

function expeditionViewPreferenceValue() {
  try { return localStorage.getItem(expeditionViewPreference); } catch { return null; }
}
function expeditionSnapshot() {
  const snapshot = game?.currentExpedition;
  return snapshot && Array.isArray(snapshot.bays) ? snapshot : null;
}
function expeditionThemeName(themeKey) {
  return themes[themeKey]?.name ?? "알 수 없는 테마";
}
function expeditionCurrentRow(raw) {
  const members = Array.isArray(raw?.members) ? raw.members : [];
  let reason = raw?.reason ?? null;
  if (!reason) {
    if (!raw?.theme || !Object.hasOwn(themes, raw.theme)) reason = raw?.theme ? "unknown-theme" : "no-theme";
    else if (members.some((mon) => !gameData.dex[mon.id])) reason = "no-profile";
  }
  const enriched = members.map((mon) => ({...mon, profile: gameData.dex[mon.id]}));
  return {...raw, reason, members: enriched, complete: !reason && enriched.length === 3};
}
function expeditionRows() {
  const snapshot = expeditionSnapshot();
  return snapshot ? snapshot.bays.map(expeditionCurrentRow) : [];
}
function hasReadableCurrentLineup() {
  return expeditionRows().some((row) => row.complete);
}
function expeditionTab() {
  if (expeditionView === "current" || expeditionView === "recommend") return expeditionView;
  return hasReadableCurrentLineup() ? "current" : "recommend";
}
function setExpeditionView(next) {
  if (next !== "current" && next !== "recommend") return;
  if (expeditionTab() === next && expeditionView === next) return;
  expeditionView = next;
  try { localStorage.setItem(expeditionViewPreference, next); } catch {}
  if (expeditionCurrentWorker) cancelExpeditionCurrent();
  if (next === "recommend" && mode === "expedition") frozenExpedition = null;
  clearSimulation();
  if (next === "current") maybeAutoStartExpeditionCurrent();
}
function maybeAutoStartExpeditionCurrent() {
  if (mode !== "expedition" || showingGrowth() || rankFiveForecast() || expeditionTab() !== "current") return false;
  if (expeditionCurrentState.autoStarted || expeditionCurrentWorker) return false;
  if (!hasReadableCurrentLineup()) return false;
  expeditionCurrentState.autoStarted = true;
  return startExpeditionCurrent();
}
function expeditionRowSignature(row) {
  return JSON.stringify([row.bay, row.busy, row.theme, row.reason ?? null,
    row.members.map((mon) => [mon.guideUid, mon.id, mon.level, mon.rank, Boolean(mon.shiny),
      mon.shinyBonus ?? null, Boolean(mon.shinyBonusEstimated), mon.statMult ?? 1, mon.taste ?? null,
      mon.bannedMoves ?? [], Boolean(mon.lent), mon.lootBonus ?? 0]),
    game?.dexEnd ?? expeditionSnapshot()?.dexEnd ?? null,
    game?.autoSwitch !== false, usingLevel100(), selectedSimulationTrials()]);
}
function expeditionCurrentCalcKey() {
  const snapshot = expeditionSnapshot();
  return snapshot ? JSON.stringify([snapshot.key, game?.dexEnd ?? snapshot.dexEnd ?? null, game?.autoSwitch !== false, usingLevel100(), selectedSimulationTrials()]) : null;
}
function expeditionCurrentMemberPayload(mon) {
  return {key: mon.guideUid, uid: mon.guideUid, rosterIndex: mon.rosterIndex ?? null, id: mon.id, level: mon.level,
    rank: mon.rank ?? 0, shiny: Boolean(mon.shiny), shinyBonus: mon.shinyBonus, shinyBonusEstimated: Boolean(mon.shinyBonusEstimated),
    statMult: mon.statMult ?? 1, taste: mon.taste ?? null, bannedMoves: mon.bannedMoves ?? [], lent: Boolean(mon.lent),
    lootBonus: mon.lootBonus ?? 0, profile: mon.profile};
}
function cancelExpeditionCurrent() {
  expeditionCurrentState.requestId++;
  if (expeditionCurrentWorker) {
    const worker = expeditionCurrentWorker;
    expeditionCurrentWorker = null;
    try { worker.terminate(); } catch {}
  }
  // No worker is left to complete pending cards. Keep completed measurements,
  // but return unfinished rows to the uncalculated state.
  for (const [bay, stored] of expeditionCurrentState.rows) {
    if (stored.status === "pending") expeditionCurrentState.rows.delete(bay);
  }
  expeditionCurrentState.running = false;
  expeditionCurrentState.progress = null;
}
function reconcileExpeditionCurrent() {
  const snapshot = expeditionSnapshot();
  if (!snapshot) {
    if (expeditionCurrentWorker) cancelExpeditionCurrent();
    expeditionCurrentState.rows.clear();
    expeditionCurrentState.failed.clear();
    expeditionCurrentState.calcKey = null;
    return;
  }
  const rows = snapshot.bays.map(expeditionCurrentRow);
  const valid = new Set();
  let invalidated = false;
  for (const row of rows) {
    valid.add(row.bay);
    if (!row.complete) {
      expeditionCurrentState.rows.delete(row.bay);
      expeditionCurrentState.failed.delete(row.bay);
      continue;
    }
    const signature = expeditionRowSignature(row);
    const stored = expeditionCurrentState.rows.get(row.bay);
    if (stored && stored.signature !== signature) {
      if (stored.status === "pending") invalidated = true;
      expeditionCurrentState.rows.delete(row.bay);
      expeditionCurrentState.failed.delete(row.bay);
    }
  }
  for (const bay of [...expeditionCurrentState.rows.keys()]) {
    if (!valid.has(bay)) { expeditionCurrentState.rows.delete(bay); expeditionCurrentState.failed.delete(bay); }
  }
  const calcKey = expeditionCurrentCalcKey();
  // A snapshot change cancels the in-flight request, but completed rows with
  // identical individual signatures remain valid. Global battle settings are
  // included in each row signature so a real rules change invalidates every row.
  if (expeditionCurrentState.calcKey && expeditionCurrentState.calcKey !== calcKey &&
      expeditionCurrentState.running) invalidated = true;
  expeditionCurrentState.calcKey = calcKey;
  if (invalidated && expeditionCurrentWorker) cancelExpeditionCurrent();
}
function onExpeditionSnapshotChange() {
  if (mode !== "expedition") {
    if (expeditionCurrentWorker) cancelExpeditionCurrent();
    return;
  }
  reconcileExpeditionCurrent();
  if (!showingGrowth() && !rankFiveForecast() && expeditionTab() === "current") renderExpeditionCurrent();
}
function hasCurrentResults() {
  for (const stored of expeditionCurrentState.rows.values()) if (stored.status === "done") return true;
  return false;
}
function expeditionCurrentMember(mon, index) {
  return {id: mon.id, shiny: Boolean(mon.shiny), name: mon.profile?.name ?? `도감 #${mon.id}`,
    lent: Boolean(mon.lent), friendName: mon.friendName, order: index + 1};
}
function expeditionMemberFromId(id) {
  const mon = candidates.find((entry) => entry.rosterIndex === id);
  if (!mon) return {id: null, shiny: false, name: "개체 정보 없음", order: 0};
  return {id: mon.id, shiny: Boolean(mon.shiny), name: mon.profile?.name ?? `도감 #${mon.id}`,
    lent: Boolean(mon.lent), friendName: mon.friendName};
}
function expeditionSpriteCell(member, index) {
  const cell = document.createElement("span");
  cell.className = "exp-sprite";
  const order = index + 1;
  if (!member || member.id == null) {
    cell.classList.add("exp-sprite-empty");
    cell.setAttribute("role", "img");
    cell.setAttribute("aria-label", `${order}번 자리 빈 슬롯`);
    cell.textContent = "빈";
    return cell;
  }
  const label = `${order}번 ${member.shiny ? "이로치 " : ""}${member.name}${member.lent ? " 대여" : ""}`;
  cell.setAttribute("role", "img");
  cell.setAttribute("aria-label", label);
  cell.title = label;
  const well = document.createElement("span");
  well.className = "exp-sprite-icon";
  const icon = globalThis.pokemonIcons?.icon ? globalThis.pokemonIcons.icon(member.id, member.shiny) : null;
  if (icon) {
    if (icon.tagName === "IMG") { icon.alt = label; icon.width = 40; icon.height = 30; }
    well.append(icon);
  } else {
    const fallback = document.createElement("span");
    fallback.className = "exp-sprite-fallback";
    fallback.textContent = member.name.slice(0, 1);
    well.append(fallback);
  }
  cell.append(well);
  if (member.shiny) {
    const star = document.createElement("span");
    star.className = "exp-sprite-shiny";
    star.setAttribute("aria-hidden", "true");
    star.textContent = "✦";
    cell.append(star);
  }
  return cell;
}
function expeditionCard(parent, spec) {
  const article = document.createElement("article");
  article.className = ["exp-card", spec.className ?? ""].filter(Boolean).join(" ");
  if (spec.bay != null) article.dataset.bay = String(spec.bay);
  if (spec.key != null) article.dataset.expCard = String(spec.key);
  const head = document.createElement("div");
  head.className = "exp-card-head";
  const main = document.createElement("div");
  main.className = "exp-card-main";
  const titleLine = document.createElement("p");
  titleLine.className = "exp-card-title";
  if (spec.bay != null) {
    const num = document.createElement("span");
    num.className = "exp-card-num";
    num.textContent = `${spec.bay + 1}.`;
    titleLine.append(num, " ");
  }
  const themeName = document.createElement("span");
  themeName.className = "exp-card-theme";
  themeName.textContent = spec.title ?? "지하통로";
  titleLine.append(themeName);
  main.append(titleLine);
  if (spec.stateLabel) {
    const state = document.createElement("p");
    state.className = "exp-card-state" + (spec.stateTone ? " " + spec.stateTone : "");
    state.textContent = spec.stateLabel;
    main.append(state);
  }
  head.append(main);
  if (spec.members) {
    const sprites = document.createElement("div");
    sprites.className = "exp-card-sprites";
    sprites.setAttribute("role", "group");
    sprites.setAttribute("aria-label", "편성 순서");
    for (let index = 0; index < 3; index++) sprites.append(expeditionSpriteCell(spec.members[index] ?? null, index));
    head.append(sprites);
  } else {
    head.classList.add("exp-card-head-plain");
  }
  const metricBox = document.createElement("div");
  metricBox.className = "exp-card-metric";
  const floor = document.createElement("p");
  floor.className = "exp-card-floor";
  if (Number.isFinite(spec.metric)) {
    const strong = document.createElement("strong");
    strong.textContent = spec.metric.toFixed(1);
    const unit = document.createElement("span");
    unit.textContent = "층";
    floor.append(strong, unit);
  } else if (spec.metricText) {
    floor.textContent = spec.metricText;
    floor.classList.add("exp-card-floor-text");
  } else {
    floor.textContent = spec.metricLabel ?? "계산 불가";
    floor.classList.add("exp-card-floor-none");
  }
  metricBox.append(floor);
  let detailBox = null, toggle = null, detailId = null;
  if (typeof spec.detail === "function") {
    detailId = "exp-card-detail-" + String(spec.key ?? String(expeditionCardOpen.size + 1)).replace(/[^\w-]/g, "-");
    toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "exp-card-toggle";
    toggle.setAttribute("aria-expanded", "false");
    toggle.setAttribute("aria-controls", detailId);
    toggle.textContent = "상세 ▾";
    metricBox.append(toggle);
  }
  head.append(metricBox);
  article.append(head);
  if (spec.compare && Number.isFinite(spec.compare.current) && Number.isFinite(spec.compare.recommended)) {
    const line = document.createElement("p");
    line.className = "exp-card-compare";
    const delta = spec.compare.recommended - spec.compare.current;
    const sign = delta > 0 ? "+" : delta < 0 ? "−" : "";
    line.append(`현재 ${spec.compare.current.toFixed(1)} → 추천 ${spec.compare.recommended.toFixed(1)} `);
    const strong = document.createElement("strong");
    strong.className = delta > 0 ? "exp-delta-up" : "exp-delta-flat";
    strong.textContent = `${sign}${Math.abs(delta).toFixed(1)}층`;
    line.append(strong);
    article.append(line);
  } else if (spec.compareLine) {
    const line = document.createElement("p");
    line.className = "exp-card-compare";
    line.textContent = spec.compareLine;
    article.append(line);
  }
  if (spec.orderLine) {
    const line = document.createElement("p");
    line.className = "exp-card-order";
    line.textContent = spec.orderLine;
    article.append(line);
  }
  for (const text of spec.lines ?? []) {
    if (!text) continue;
    const line = document.createElement("p");
    line.className = "exp-card-line";
    line.textContent = text;
    article.append(line);
  }
  if (spec.actions) article.append(spec.actions);
  if (toggle) {
    detailBox = document.createElement("div");
    detailBox.className = "exp-card-detail";
    detailBox.id = detailId;
    detailBox.hidden = true;
    spec.detail(detailBox);
    article.append(detailBox);
    const open = spec.key != null && expeditionCardOpen.get(spec.key) === true;
    const apply = (value) => {
      detailBox.hidden = !value;
      toggle.setAttribute("aria-expanded", String(value));
      toggle.textContent = value ? "상세 ▴" : "상세 ▾";
    };
    toggle.addEventListener("click", () => {
      const next = detailBox.hidden;
      apply(next);
      if (spec.key != null) expeditionCardOpen.set(spec.key, next);
    });
    apply(open);
  }
  parent.append(article);
  return article;
}
function expeditionOrderSummary(comparison) {
  if (!comparison) return null;
  if (Number.isFinite(comparison.improvement) && Array.isArray(comparison.alternative)) {
    if (comparison.improvement < 1 - 1e-9) return null;
    return {improvement: comparison.improvement, team: comparison.team ?? [], alternative: comparison.alternative, comparison};
  }
  const rows = comparison.rows;
  if (!Array.isArray(rows) || rows.length < 2) return null;
  const [base, ...alternatives] = rows;
  const best = alternatives.filter((row) => row.mean >= base.mean + 1 - 1e-9).sort((a, b) => b.mean - a.mean)[0];
  if (!best) return null;
  return {improvement: best.mean - base.mean, team: base.team, alternative: best.team, comparison};
}
function expeditionOrderNames(ids) {
  return ids.map((id) => {
    const mon = candidates.find((entry) => entry.rosterIndex === id) ?? candidates.find((entry) => entry.guideUid === id);
    if (mon) return mon.profile?.name ?? gameData.dex[mon.id]?.name ?? "개체";
    for (const raw of expeditionSnapshot()?.bays ?? []) {
      for (const member of raw.members ?? []) {
        if (member.guideUid === id) return gameData.dex[member.id]?.name ?? `도감 #${member.id}`;
      }
    }
    return "개체";
  }).join(" → ");
}
function expeditionOrderLine(comparison, busy = false) {
  const summary = expeditionOrderSummary(comparison);
  if (!summary) return null;
  const suffix = busy ? " · 다음 출전 참고" : "";
  return `순서 변경 시 +${summary.improvement.toFixed(1)}층${suffix}`;
}
function renderExpeditionOrderDetail(detail, comparison, busy = false) {
  const summary = expeditionOrderSummary(comparison);
  if (!summary) return;
  const {comparison: raw} = summary;
  simulationLine(detail, `현재 순서 ${expeditionOrderNames(summary.team)}`);
  simulationLine(detail, `대안 순서 ${expeditionOrderNames(summary.alternative)} · +${summary.improvement.toFixed(1)}층`);
  if (Array.isArray(raw.ranges)) {
    for (const range of raw.ranges) {
      simulationLine(detail, `${range.current.mean.toFixed(1)} → ${range.alternative.mean.toFixed(1)}층 (+${range.difference.toFixed(1)}) · ${range.trials}회 검증 · 가운데 80% ${range.current.low}–${range.current.high} → ${range.alternative.low}–${range.alternative.high}`);
    }
    simulationLine(detail, `같은 3마리의 순서만 ${raw.searchTrials}회 탐색으로 고른 뒤, 겹치지 않는 두 시드 구간에서 현재 순서와 대안 순서를 각 ${raw.trials}회 짝지어 비교해 두 구간 모두 1.0층 이상일 때만 보여요.`);
  } else {
    for (const [index, row] of (raw.rows ?? []).entries()) {
      simulationLine(detail, `${index ? "대안" : "기준"} · ${row.team.map((id) => simulationName(id)).join(" → ")} · ${floorSummary(row)}`);
    }
  }
  simulationLine(detail, busy ? "이미 출발한 팀은 편성·탐험을 바꾸지 않아요. 다음 출전 때 참고하세요."
    : "순서를 바꾸려면 게임에서 직접 편성하세요. 편성을 자동으로 바꾸지 않아요.");
}
function expeditionMemberMeta(mon, order) {
  const rank = ["0", "I", "II", "III", "IV", "V"][mon.rank ?? 0] ?? "0";
  const shiny = mon.shiny
    ? ` · 이로치${mon.shinyBonus != null ? " +" + Math.round(mon.shinyBonus * 100) + "%" + (mon.shinyBonusEstimated ? "(추정)" : "") : ""}`
    : "";
  const lent = mon.lent ? ` · 대여${mon.friendName ? "(" + mon.friendName + ")" : ""}${mon.lootBonus ? " 전리품 +" + Math.round(mon.lootBonus * 100) + "%" : ""}` : "";
  return `${order}. ${mon.shiny ? "✦ " : ""}${mon.profile?.name ?? `도감 #${mon.id}`} · Lv.${mon.level} · 랭크 ${rank}${shiny}${lent}`;
}
function expeditionCurrentMeanForTheme(themeKey, trials, bay = null) {
  const snapshot = expeditionSnapshot();
  if (!snapshot || !themeKey || expeditionCurrentState.calcKey !== expeditionCurrentCalcKey()) return null;
  const matching = snapshot.bays.map(expeditionCurrentRow).filter((row) =>
    row.theme === themeKey && (bay == null || row.bay === bay));
  // A theme-only result has no unambiguous baseline if more than one bay uses
  // that theme. Never substitute a different bay, even if its result is ready.
  if (matching.length !== 1 || !matching[0].complete) return null;
  const row = matching[0];
  const stored = expeditionCurrentState.rows.get(row.bay);
  if (!stored || stored.status !== "done" || !stored.row ||
      stored.signature !== expeditionRowSignature(row) ||
      (Number.isFinite(trials) && stored.row.trials !== trials)) return null;
  return Number.isFinite(stored.row.mean) ? stored.row.mean : null;
}
function expeditionSlotCurrentMean(slot) {
  const matching = (slot?.currentTeams ?? []).filter((team) =>
    slot.bay == null || team.bay === slot.bay);
  if (matching.length !== 1) return null;
  const current = matching[0];
  return !current.reason && Array.isArray(current.team) && current.team.length === 3 &&
    Number.isFinite(current.mean) ? current.mean : null;
}
function expeditionCurrentCard(row, parent) {
  const stored = expeditionCurrentState.rows.get(row.bay);
  let stateLabel = row.busy ? "탐험 중" : "출발 가능", stateTone = row.busy ? "is-exploring" : "is-ready";
  let metric = null, metricLabel = null;
  if (row.reason && row.reason !== "empty" && row.reason !== "incomplete") {
    stateLabel = `계산 불가 · ${expeditionReasonLabels[row.reason] ?? row.reason}`;
    stateTone = "is-error";
    metricLabel = "계산 불가";
  } else if (!row.complete) {
    stateLabel = `${row.members.length}/3 편성${row.reason === "empty" ? " · 저장된 팀 없음" : ""}`;
    stateTone = "is-partial";
    metricLabel = "계산 불가";
  } else if (stored?.status === "done" && stored.row) {
    metric = stored.row.mean;
  } else if (stored?.status === "error") {
    metricLabel = "계산 실패";
    stateTone = "is-error";
  } else if (stored?.status === "pending") {
    metricLabel = "계산 중";
    stateTone = "is-pending";
  } else {
    metricLabel = "미계산";
  }
  const orderLine = expeditionOrderSummary(stored?.order) ? expeditionOrderLine(stored.order, row.busy) : null;
  const members = row.members.map((mon, index) => expeditionCurrentMember(mon, index));
  const detail = (box) => {
    for (const [index, mon] of row.members.entries()) simulationLine(box, expeditionMemberMeta(mon, index + 1));
    if (row.complete) {
      const measured = stored?.status === "done" ? stored.row : null;
      if (measured) simulationLine(box, `평균 ${measured.mean.toFixed(1)}층 · 가운데 80% ${measured.low}–${measured.high}층 · ${measured.trials}회 · 1층 출발 · 자동 교체 ${game?.autoSwitch === false ? "꺼짐" : "켜짐"} · ${usingLevel100() ? "Lv.100 가정" : "현재 레벨"}`);
      else simulationLine(box, `1층 출발 · 자동 교체 ${game?.autoSwitch === false ? "꺼짐" : "켜짐"} · ${usingLevel100() ? "Lv.100 가정" : "현재 레벨"}`);
      if (stored?.order) renderExpeditionOrderDetail(box, stored.order, row.busy);
    }
    if (row.busy) simulationLine(box, "탐험 중인 팀은 지금 능력치와 현재 순서로 1층부터 다시 계산한 값이에요. 실제 남은 탐험 결과가 아니며 편성이나 탐험을 바꾸지 않아요.");
    else if (!row.complete) simulationLine(box, row.reason === "no-theme" ? "게임에서 테마가 정해지면 계산할 수 있어요." : "게임에서 이 자리에 3마리를 저장하면 계산할 수 있어요.");
  };
  return expeditionCard(parent, {
    key: `current:${row.bay}`, className: "exp-current-card", bay: row.bay,
    title: expeditionThemeName(row.theme),
    stateLabel, stateTone, members, metric, metricLabel, orderLine, detail,
  });
}
function updateExpeditionCurrentButton() {
  const button = $("#simulate");
  if (!button) return;
  if (mode === "expedition" && !showingGrowth() && !rankFiveForecast() && expeditionTab() === "current") {
    button.textContent = expeditionCurrentWorker ? "계산 취소" : hasCurrentResults() ? "다시 계산" : "전체 계산";
  } else button.textContent = simulationButtonLabel(mode);
}
function updateExpeditionCurrentStatus() {
  if (mode !== "expedition" || showingGrowth() || rankFiveForecast() || expeditionTab() !== "current") return;
  const status = $("#sim-status");
  if (!status) return;
  const rows = expeditionRows();
  const complete = rows.filter((row) => row.complete);
  const state = expeditionCurrentState;
  updateExpeditionCurrentButton();
  if (!complete.length) {
    status.textContent = "완성된 3마리 편성이 없어 계산할 수 없어요. 게임에서 팀을 저장하거나 채우면 계산할 수 있어요.";
    return;
  }
  const done = complete.filter((row) => state.rows.get(row.bay)?.status === "done").length;
  if (state.running && state.progress) {
    const phase = state.progress.phase === "order" ? "순서 검증" : "현재 편성 계산";
    status.textContent = state.progress.phase === "order"
      ? `${phase} ${state.progress.done}/${state.progress.total} 완료 · 기본 결과 먼저 표시`
      : `${phase} ${done}/${complete.length} 완료`;
    return;
  }
  if (state.failed.size) {
    status.textContent = `${state.failed.size}개 편성을 계산하지 못했어요. 실패한 항목만 다시 시도할 수 있어요.`;
    return;
  }
  if (done && done === complete.length) {
    status.textContent = `편성별 1층 출발 재시뮬레이션 · ${selectedSimulationTrials()}회 · 현재 순서 기준`;
    return;
  }
  if (done) { status.textContent = "일부 편성만 계산됐어요. 다시 계산할 수 있어요."; return; }
  status.textContent = "전체 계산을 누르면 편성별 평균 도달층을 계산해요.";
}
function renderExpeditionCurrent() {
  const parent = $("#sim-results");
  if (!parent) return;
  const scroller = document.scrollingElement ?? document.documentElement;
  const scrollTop = scroller?.scrollTop ?? 0;
  reconcileExpeditionCurrent();
  parent.replaceChildren();
  delete parent.dataset.raidOutput;
  const rows = expeditionRows();
  if (!expeditionSnapshot()) {
    simulationLine(parent, "게임에서 지하통로 화면을 열어 주세요.");
    updateExpeditionCurrentStatus();
    return;
  }
  const summary = document.createElement("p");
  summary.className = "exp-current-summary detail";
  summary.textContent = `현재 능력치 · 1층부터 · ${usingLevel100() ? "Lv.100 가정" : "현재 레벨"} · ${selectedSimulationTrials()}회`;
  parent.append(summary);
  if (expeditionCurrentState.failed.size) {
    const retry = document.createElement("button");
    retry.type = "button";
    retry.id = "exp-current-retry";
    retry.className = "exp-current-retry";
    retry.textContent = `실패한 편성만 다시 계산 (${expeditionCurrentState.failed.size})`;
    retry.addEventListener("click", () => startExpeditionCurrent({onlyFailed: true}));
    parent.append(retry);
  }
  const list = document.createElement("div");
  list.className = "exp-card-list";
  for (const row of rows) expeditionCurrentCard(row, list);
  parent.append(list);
  const note = document.createElement("p");
  note.className = "detail exp-current-note";
  note.textContent = "평균 도달층은 현재 능력치와 현재 순서로 1층부터 다시 계산한 재시뮬레이션 값이에요. 탐험 중인 팀도 같은 기준으로 비교하며, 편성 수정·탐험 중단·게임 저장 변경은 하지 않아요.";
  parent.append(note);
  updateExpeditionCurrentStatus();
  if (scroller) scroller.scrollTop = scrollTop;
}
function startExpeditionCurrent({onlyFailed = false} = {}) {
  if (mode !== "expedition" || showingGrowth() || rankFiveForecast() || expeditionTab() !== "current") return false;
  const snapshot = expeditionSnapshot();
  if (!snapshot) return false;
  reconcileExpeditionCurrent();
  const rows = snapshot.bays.map(expeditionCurrentRow).filter((row) => row.complete);
  const missing = rows.filter((row) => expeditionCurrentState.rows.get(row.bay)?.status !== "done");
  const targets = onlyFailed ? rows.filter((row) => expeditionCurrentState.failed.has(row.bay))
    : missing.length ? missing : rows;
  if (!targets.length) {
    if (!rows.length) renderExpeditionCurrent();
    return false;
  }
  if (expeditionCurrentWorker) cancelExpeditionCurrent();
  let worker;
  try { worker = createSimulationWorker(); } catch {
    $("#sim-status").textContent = "시뮬레이션을 시작하지 못했어요.";
    return false;
  }
  const requestId = ++expeditionCurrentState.requestId;
  const trials = selectedSimulationTrials();
  expeditionCurrentWorker = worker;
  expeditionCurrentState.running = true;
  expeditionCurrentState.progress = {phase: "base", done: 0, total: targets.length};
  expeditionCurrentState.calcKey = expeditionCurrentCalcKey();
  for (const row of targets) expeditionCurrentState.failed.delete(row.bay);
  for (const row of targets) {
    expeditionCurrentState.rows.set(row.bay, {signature: expeditionRowSignature(row), status: "pending", row: null, order: null, error: null});
  }
  const payload = {
    kind: "expedition-current", requestId, trials,
    level100: usingLevel100(), dexEnd: game.dexEnd, autoSwitch: game.autoSwitch !== false, orderCheck: true,
    bays: targets.map((row) => ({bay: row.bay, theme: row.theme, members: row.members.map(expeditionCurrentMemberPayload)})),
  };
  worker.onmessage = ({data}) => handleExpeditionCurrentMessage(worker, data);
  worker.onerror = event => {
    if (worker !== expeditionCurrentWorker) return;
    console.warn("PokéCatch Guide / expedition-current worker", event?.message ?? event);
    failExpeditionCurrent("현재 편성 계산을 마치지 못했어요. 잠시 후 다시 시도해 주세요.");
  };
  worker.postMessage(payload);
  renderExpeditionCurrent();
  return true;
}
function failExpeditionCurrent(message) {
  const state = expeditionCurrentState;
  for (const [bay, stored] of state.rows) {
    if (stored.status === "pending") { stored.status = "error"; stored.error = "failed"; state.failed.add(bay); }
  }
  state.running = false;
  state.progress = null;
  if (expeditionCurrentWorker) {
    const worker = expeditionCurrentWorker;
    expeditionCurrentWorker = null;
    try { worker.terminate(); } catch {}
  }
  if (mode === "expedition" && expeditionTab() === "current" && !showingGrowth()) renderExpeditionCurrent();
  if (message) $("#sim-status").textContent = message;
}
function handleExpeditionCurrentMessage(worker, data) {
  if (worker !== expeditionCurrentWorker) return;
  if (data.requestId != null && data.requestId !== expeditionCurrentState.requestId) return;
  reconcileExpeditionCurrent();
  if (worker !== expeditionCurrentWorker) return;
  const state = expeditionCurrentState;
  if (data.expeditionCurrentProgress) {
    state.progress = {...state.progress, ...data.expeditionCurrentProgress};
    updateExpeditionCurrentStatus();
    return;
  }
  if (data.expeditionCurrentBaseDone) {
    state.progress = {phase: "order", done: 0, total: data.expeditionCurrentBaseDone.total};
    updateExpeditionCurrentStatus();
    return;
  }
  if (data.expeditionCurrent) {
    const {bay, row} = data.expeditionCurrent;
    const stored = state.rows.get(bay);
    if (!stored) return;
    stored.status = "done";
    stored.row = row;
    stored.error = null;
    state.failed.delete(bay);
    renderExpeditionCurrent();
    return;
  }
  if (data.expeditionCurrentOrder) {
    const {bay, comparison} = data.expeditionCurrentOrder;
    const stored = state.rows.get(bay);
    if (stored) stored.order = comparison ?? null;
    renderExpeditionCurrent();
    return;
  }
  if (data.expeditionCurrentError) {
    const {bay, message} = data.expeditionCurrentError;
    const stored = state.rows.get(bay);
    if (stored) { stored.status = "error"; stored.error = message ?? "failed"; }
    state.failed.add(bay);
    renderExpeditionCurrent();
    return;
  }
  if (data.error) { failExpeditionCurrent(); return; }
  if (data.result) {
    for (const row of data.result.bays ?? []) {
      const stored = state.rows.get(row.bay);
      if (stored) { stored.status = "done"; stored.row = row; stored.error = null; state.failed.delete(row.bay); }
    }
    for (const [bay, comparison] of Object.entries(data.result.order ?? {})) {
      const stored = state.rows.get(Number(bay));
      if (stored) stored.order = comparison;
    }
    for (const failed of data.result.failed ?? []) {
      const stored = state.rows.get(failed.bay);
      if (stored && stored.status === "pending") { stored.status = "error"; stored.error = failed.message ?? "failed"; }
      state.failed.add(failed.bay);
    }
    state.running = false;
    state.progress = null;
    if (expeditionCurrentWorker === worker) {
      expeditionCurrentWorker = null;
      try { worker.terminate(); } catch {}
    }
    renderExpeditionCurrent();
  }
}

function renderDailyExpedition(result) {
  const {plans, remaining, from, trials, reserve={}, objective="floors"} = result;
  const parent=$("#sim-results");
  const now=plans.filter(plan=>plan.stage==="now" && !plan.waitRaid);
  const waiting=plans.filter(plan=>plan.stage==="now" && plan.waitRaid);
  const next=plans.filter(plan=>plan.stage==="next");
  const unknown=reserve.count??0;
  const expectedRuns=reserve.expectedRuns??0;
  const candidateIds=reserve.candidateIds??[];
  const shortlistIds=reserve.shortlistIds??[];
  const objectiveNames={floors:"도달층 합계",totalLoot:"전체 원석",uncommon:"조금 드묾 원석",rare:"드묾 원석",legendary:"전설 원석"};
  const fixed=now.length+waiting.length+next.length;
  const skipped=result.skippedBays??[];
  const total=Number(result.expectedFloors??plans.reduce((sum,plan)=>sum+plan.mean,0));
  $("#sim-status").textContent=`${remaining}회 남음 · 즉시 ${now.length}팀${result.raidAware ? ` · 레이드 종료 후 ${waiting.length}팀` : ""} · 다음 ${next.length}팀 · 테마 미정 ${unknown}회`;
  if (skipped.length) simulationLine(parent, "제외 자리 · "+skipped.map(row=>(row.bay+1)+"번 "+themes[row.theme].name).join(" · "));
  if (result.excludedThemes?.length) simulationLine(parent, "제외: "+result.excludedThemes.map(key=>themes[key].name).join(", ")+" · 미정 테마도 제외 등장 시 출발하지 않는 가정");
  if (fixed || expectedRuns>0) {
    simulationLine(parent,`${objectiveNames[objective]??"도달층 합계"} 우선 · 하루 예상 도달층 합계 ${total.toFixed(1)}층`);
    if (objective!=="floors" && Number.isFinite(result.expectedValue)) simulationLine(parent,`하루 예상 목표 원석 ${expeditionLootCount(result.expectedValue)}`);
  }
  if (fixed+expectedRuns<remaining-.01) simulationLine(parent,`예상 배정 가능 ${+(fixed+expectedRuns).toFixed(1)}/${remaining}회 · ${result.excludedThemes?.length ? "제외 테마 또는 후보 부족으로 미배정" : "일부 출전 조합이 부족해요."}`);
  if (result.raidAware) simulationLine(parent, `레이드 출전 후보 ${result.raidCount??0}마리 · 레이드 종료 시 재사용 가능 가정`);
  for (const plan of [...now,...waiting,...next]) {
    const scenario=plan.scenarios[0];
    const mean=scenario?.mean ?? plan.mean;
    const currentMean=expeditionCurrentMeanForTheme(plan.theme, trials, plan.bay);
    const orderComparison=plan.orderComparison ?? scenario?.orderComparison;
    const lines=[];
    if (objective!=="floors" && plan.bestFrom) lines.push(`${objectiveNames[objective]} 기준 추천 출발 · ${plan.bestFrom}층`);
    if (plan.lootBonus > 0) lines.push(`대여 보너스 · 전리품 +${Math.round(plan.lootBonus * 100)}% (팀 내 최대값)`);
    if(plan.waitRaid) lines.push("레이드 종료 후 출전 가능 여부를 확인하세요.");
    if(plan.stage==="next") lines.push("현재 출전하지 말고 다음 테마가 확정되면 확인하세요.");
    expeditionCard(parent, {
      key:`rec:daily:${plan.bay}:${plan.theme}:${trials}`, className:"exp-recommend-card",
      bay:plan.bay, title:themes[plan.theme].name,
      stateLabel:plan.stage==="now"?(plan.waitRaid?"레이드 종료 후":result.raidAware?"즉시 출발":"지금 출전"):"다음(저장됨)",
      members:plan.team.map(expeditionMemberFromId), metric:mean,
      compare:currentMean!=null ? {current:currentMean,recommended:mean} : null,
      orderLine:expeditionOrderLine(orderComparison), lines,
      detail:(detail)=>{
        if (scenario) simulationLine(detail, floorSummary(scenario));
        renderExpeditionOrderDetail(detail, orderComparison);
        renderExpeditionLoot(detail, plan.loot);
        renderExpeditionHistory(detail, plan.theme, plan);
        renderEstimatedFriendBonus(detail, plan.team);
        if (scenario) renderExpeditionCopyComparison(detail, plan, scenario);
      },
    });
  }
  if (unknown>0) {
    const conflicts=reserve.conflicts??[];
    const lines=[];
    if(conflicts.length) lines.push(`${conflicts.map(row=>`${row.bay+1}번 ${themes[row.theme]?.name??"미정"}`).join(" · ")} · 겹침으로 재추첨 가능 (확정 후 재추천)`);
    lines.push(`후보 ${candidateIds.length}마리 · ${Math.min(unknown*3,candidateIds.length)}마리까지 사용 예정 · 팀 미고정`);
    if (expectedRuns>0) lines.push(`예상 도달층 합계 ${Number(reserve.expectedFloors??0).toFixed(1)}층 · ${reserve.scenarioCount??0}개 테마 순서 비교`);
    expeditionCard(parent, {
      key:`rec:daily:unknown:${unknown}:${trials}`, className:"exp-recommend-card",
      title:`테마 미정 · ${unknown}회`, stateLabel:"팀 미정", members:null, metricLabel:`${unknown}회`,
      lines,
      detail:(detail)=>{
        if(reserve.loot?.length){simulationLine(detail,"미정 탐험 전체의 예상 보상 합계");renderExpeditionLoot(detail,reserve.loot);}
        if(shortlistIds.length) simulationTeamLine(detail,"자주 선택되는 후보 (팀 고정 아님)",shortlistIds.slice(0,Math.max(18,unknown*3)));
        for(const row of reserve.nextByTheme??[])if(themes[row.theme]&&Number.isFinite(row.mean))simulationLine(detail,`${themes[row.theme].name} · 평균 ${row.mean.toFixed(1)}층`);
        simulationLine(detail,"새 테마가 나오면 남은 후보들끼리 자유롭게 다시 조합하세요.");
      },
    });
  }
  if(result.loot?.length) {
    const detail=document.createElement("details");const summary=document.createElement("summary");summary.textContent="남은 탐험 전체의 시작층별 보상 합계";detail.append(summary);
    renderExpeditionLoot(detail,result.loot);parent.append(detail);
  }
  if(fixed || unknown) simulationLine(parent,`도달층은 1층 전투 기준. 표는 시작층별 예상 원석이며, 전체 합계는 모든 팀 같은 시작층 가정이에요. 현재·저장된 다음 팀은 ${trials}회 검증, 미정 경로는 저장 테마의 중복 방지와 이후 균등 추첨을 반영한 추정치이며 실제 등장 순서는 알 수 없어요.`);
  const liveRaidUids = result.raidAware && typeof game !== "undefined"
    ? new Set((game?.captured??[]).filter(mon=>mon.raidActive).map(mon=>mon.guideUid)) : new Set();
  showCompactRecommendation("지하탐험 · 현재 출발 추천", now.filter(plan => !compactRosterMembers(plan.team).some(mon=>liveRaidUids.has(mon.guideUid))).map(plan => ({
    bay: plan.bay, theme: plan.theme, label: `${plan.bay + 1}번 · ${themes[plan.theme].name}`,
    metric: expeditionRecommendationMean(plan.mean), members: compactRosterMembers(plan.team),
  })));
}

function expeditionRecommendationMean(mean) {
  return Number.isFinite(mean) ? `예상 평균 ${mean.toFixed(1)}층` : "";
}

function renderThemeExpedition(result) {
  const independent = result.independent === true;
  const {plans,from,trials} = result;
  const excluded = new Set(result.excludedThemes??[]);
  const included = Object.entries(themes).filter(([key])=>!excluded.has(key));
  const count=included.length;
  const byTheme = new Map(plans.map(plan=>[plan.theme,plan]));
  const parent = $("#sim-results");
  $("#sim-status").textContent = independent
    ? `테마별 독립 추천 · ${plans.length}/${count}팀 · ${from}층 전투 기준 · 팀당 ${trials}회`
    : `${count}개 테마 · ${plans.length}/${count}팀 · ${plans.length*3}마리 · ${from}층 전투 기준 · 팀당 ${trials}회`;
  const ordered = independent ? [...plans].sort((a,b)=>b.mean-a.mean) : plans;
  if (independent && ordered.length) {
    simulationLine(parent,`가장 높은 예상 도달층 · ${themes[ordered[0].theme].name} 평균 ${ordered[0].mean.toFixed(1)}층`);
    simulationLine(parent,"각 팀은 독립 후보예요. 다음에 뜨는 테마에 맞는 팀 하나를 선택하세요.");
  } else if (plans.length) simulationLine(parent, `예상 평균 도달층 합계 ${plans.reduce((sum,plan)=>sum+plan.mean,0).toFixed(1)}층`);
  if (excluded.size) simulationLine(parent,"제외: "+[...excluded].map(key=>themes[key].name).join(", "));
  if (plans.length<count) simulationLine(parent,"오늘 남은 출전 가능 개체 부족으로 일부 테마에 추천하지 못했어요.");
  const rows = independent ? [...ordered.map(plan=>[plan.theme,themes[plan.theme]]),
    ...included.filter(([theme])=>!byTheme.has(theme))] : included;
  for (const [theme,profile] of rows) {
    const plan=byTheme.get(theme);
    const top = independent && ordered[0]?.theme===theme;
    if (!plan) {
      expeditionCard(parent, {key:`rec:themes:${independent?"peaks":"all"}:${theme}:${trials}`,
        className:"exp-recommend-card", title:profile.name, stateLabel:"추천 불가", members:[], metricLabel:"계산 불가",
        lines:["추천 가능한 3마리 없음"],
        detail:(detail)=>{renderExpeditionHistory(detail, theme);}});
      continue;
    }
    const orderComparison=plan.orderComparison ?? plan.scenarios[0]?.orderComparison;
    const currentMean=expeditionCurrentMeanForTheme(theme, trials);
    const lines=[];
    if (plan.lootBonus > 0) lines.push(`대여 보너스 · 전리품 +${Math.round(plan.lootBonus * 100)}% (팀 내 최대값)`);
    expeditionCard(parent, {key:`rec:themes:${independent?"peaks":"all"}:${theme}:${trials}`,
      className:"exp-recommend-card", title:profile.name + (top ? " · 최고 예상층" : ""),
      stateLabel:independent?"추천팀 (독립)":"추천팀",
      members:plan.team.map(expeditionMemberFromId), metric:plan.scenarios[0]?.mean ?? plan.mean,
      compare:currentMean!=null ? {current:currentMean,recommended:plan.scenarios[0]?.mean ?? plan.mean} : null,
      orderLine:expeditionOrderLine(orderComparison), lines,
      detail:(detail)=>{
        simulationLine(detail,floorSummary(plan.scenarios[0]));
        renderExpeditionOrderDetail(detail, orderComparison);
        renderExpeditionLoot(detail,plan.loot);
        renderExpeditionHistory(detail, theme, plan);
        renderEstimatedFriendBonus(detail, plan.team);
        renderExpeditionCopyComparison(detail,plan,plan.scenarios[0]);
      }});
  }
  showCompactRecommendation(independent ? "지하탐험 · 테마별 최고층 추천" : "지하탐험 · 테마별 추천", plans.map(plan => ({
    theme: plan.theme, label: themes[plan.theme].name,
    metric: expeditionRecommendationMean(plan.mean), members: compactRosterMembers(plan.team),
  })));
  simulationLine(parent,independent
    ? "미사용 개체만으로 각 테마의 평균 도달층을 높이는 탐색 결과예요. 모든 조합의 완전탐색은 아니에요. 도달층은 1층 기준, 원석은 각 해금 시작층 이후의 평균이에요."
    : "오늘 미사용 개체로 합산 효율을 높이는 탐색 결과예요. 도달층은 1층 기준, 원석은 각 해금 시작층 이후의 평균이에요. 실제 잔여 횟수와 별개입니다.");
}

function renderExpeditionThemeAudit(result) {
  const {baseline, alternatives, excludedThemes, recommendation, trials} = result;
  const parent = $("#sim-results");
  const fmt = n => Number.isFinite(n) ? n.toFixed(1) : "—";
  const signed = n => Number.isFinite(n) ? (n > 0 ? "+" : "") + fmt(n) : "—";
  const expectedRuns = row => row.expectedRuns ?? row.teamCount;
  const metrics = row => `예상 ${fmt(expectedRuns(row))}/${row.targetCount}회 · 평균 ${fmt(row.average)}층 · 합계 ${fmt(row.total)}층`;
  const stages = row => `현재 출발 ${row.currentCount ?? 0}팀 · 현재 ${fmt(row.currentFloors)}층 · 후속 ${fmt(row.futureFloors)}층`;
  $("#sim-status").textContent = `오늘 ${baseline.targetCount}회 남음 · ${alternatives.length}개 테마 비교 · 팀당 ${trials}회 검증`;
  if (excludedThemes.length) simulationLine(parent, "이미 제외 · " + excludedThemes.map(key => themes[key].name).join(", "));
  const baseLines = [metrics(baseline)];
  if (Number.isFinite(baseline.currentFloors)) baseLines.push(stages(baseline));
  expeditionCard(parent, {key:`rec:audit:${trials}:base`, className:"exp-recommend-card", title:"현재 설정",
    stateLabel:"기준", members:null, metricText:`${fmt(baseline.total)}층`, lines:baseLines});
  if (recommendation) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = `${themes[recommendation.theme].name} 제외하고 오늘 전체 보기`;
    button.addEventListener("click", () => {
      $("#theme").value = "daily";
      setExpeditionThemeExclusions([...excludedThemes, recommendation.theme]);
    });
    expeditionCard(parent, {key:`rec:audit:${trials}:recommend:${recommendation.theme}`, className:"exp-recommend-card",
      title:`제외 추천 · ${themes[recommendation.theme].name}`, stateLabel:"제외 추천", members:null,
      metricText:`${fmt(recommendation.total)}층`,
      lines:[metrics(recommendation), `합계 ${signed(recommendation.totalDelta)}층 · 현재 ${signed(recommendation.currentDelta)}층 · 후속 ${signed(recommendation.futureDelta)}층`],
      actions:button});
  } else {
    simulationLine(parent, !alternatives.length ? "비교할 테마가 없어요." : !expectedRuns(baseline)
      ? "오늘 출전할 수 있는 팀이 부족해요." : "출발팀과 예상 횟수를 유지하면서 합계가 오르는 제외안은 없어요.");
  }
  for (const row of alternatives) {
    expeditionCard(parent, {key:`rec:audit:${trials}:alt:${row.theme}`, className:"exp-recommend-card",
      title:`${themes[row.theme].name} 제외`, stateLabel:"제외안", members:null,
      metricText:`${fmt(row.total)}층`,
      lines:[metrics(row), `기준 대비 ${signed(row.totalDelta)}층 · ${signed(row.runDelta)}회`, Number.isFinite(row.currentFloors) ? stages(row) : null].filter(Boolean),
      detail:row.plans.length ? ((detail)=>{
        simulationLine(detail, "확정 테마 재배정 팀");
        for (const plan of row.plans) {
          const bay = Number.isInteger(plan.bay) ? `${plan.bay + 1}번 · ` : "";
          simulationTeamLine(detail, `${bay}${themes[plan.theme].name} · ${fmt(plan.mean)}층`, plan.team);
        }
      }) : null});
  }
  simulationLine(parent, "같은 남은 탐험 횟수에서 비교했어요. 후속 테마와 도달층은 추정치예요.");
}

function renderProjectionAlternatives(card,list,lookup) {
  if(!list?.length)return;
  // v0.4.60: no longer folded — list every alternative lineup inline.
  const section=document.createElement("div");section.className="rank-alternatives";
  const heading=document.createElement("p");heading.className="rank-alternatives-title";
  heading.textContent=`대체 추천 ${list.length}마리`;section.append(heading);
  for(const alt of list){
    const from=lookup(alt.from.id),to=lookup(alt.to.id);
    if(!from||!to)continue;
    const row=document.createElement("div");row.className="rank-alternative-row";
    const name=document.createElement("span");
    name.textContent=gameData.dex[from.id].name+" → "+gameData.dex[to.id].name;
    row.append(name,rankButton("이 조합 편집",()=>rankImportTeam(alt.team,lookup)));section.append(row);
    simulationLine(section,`승률 ${simulationWinRate(alt)}${clearTimeLabel(alt)} · ${alt.trials}회`);
  }
  card.append(section);
}

function renderHypotheticalRaid(result) {
  const parent = $("#sim-results");
  const byId = new Map(result.members.map(mon => [mon.rosterIndex, mon]));
  const all = result.source === "all";
  const count = result.trials ?? result.scenarios.find(({best})=>best)?.best.trials ?? selectedSimulationTrials();
  $("#sim-status").textContent = all
    ? `${result.count}마리 전체 개체 평가 · 최종 후보 ${count}회 검증`
    : `직접 편성 그대로 · 상대 단계별 ${count.toLocaleString("ko-KR")}회 전투`;
  simulationLine(parent, all
    ? "모든 게임 도감 후보를 비교한 탐색 결과예요. 보유 여부·메가스톤 재고와 관계없는 가정이며 모든 조합의 완전탐색은 아니에요."
    : "선택한 Lv.100 포켓몬·랭크·이로치·포록만 적용했어요. 실제 보유 개체나 게임 편성은 변경하지 않아요.");
  for (const {label,stage,best,alternatives} of result.scenarios) {
    const card = renderRaidTeam(label, best, best ? (best.wins ? "최종 검증 결과" : `${best.trials}회 중 승리 없음`) : "적합한 편성을 찾지 못했어요.", parent, (node, member) => {
      const mon = byId.get(member.id);
      const name = gameData.dex[mon.id].name;
      const rank = ["0","I","II","III","IV","V"][mon.rank];
      const label = `${mon.shiny?"✦ ":""}${name} · 랭크 ${rank}${mon.taste?" · "+rankTasteSummary(mon.id,mon.taste):""}`;
      globalThis.pokemonIcons.label(node,mon.id,label,mon.shiny);
      if (all) {
        const button=rankButton(rankProjectionExcluded.has(mon.id)?"제외됨":"제외",()=>toggleRankExclusion(mon.id));
        button.className="rank-exclude-button";button.dataset.excludedId=String(mon.id);
        button.setAttribute("aria-pressed",String(rankProjectionExcluded.has(mon.id)));
        node.append(button);
      }
      return node;
    });
    if (best) {
      const lookup=id=>byId.get(id);
      const actions=document.createElement("div");actions.className="rank-result-actions";
      if(all)actions.append(rankButton("제외 후 다시 탐색",()=>{resetSimulation();void simulateFromGame();}),
        rankButton("직접 편성으로 가져오기",()=>rankImportTeam(best.team,lookup,stage)));
      actions.append(rankButton("엔트리 저장",()=>rankSaveEntry(label,best,lookup,{tier:stage})));
      card.append(actions);
      renderProjectionAlternatives(card,alternatives,lookup);
    }
  }
}

function renderRankFillResult(result) {
  const parent = $("#sim-results");
  const byId = new Map(result.members.map(mon => [mon.rosterIndex, mon]));
  const fillCount = result.fillSlots?.length ?? 0;
  const fixedCount = result.fixedSlots?.length ?? 0;
  const count = result.trials ?? selectedSimulationTrials();
  $("#sim-status").textContent = `빈 자리 ${fillCount}자리 조합 탐색 · 고정 ${fixedCount}마리 · 조합당 ${Number(count).toLocaleString("ko-KR")}회 검증`;
  simulationLine(parent, `직접 편성에서 채운 자리는 고정하고 빈 자리는 전체 도감 후보(랭크 V·Lv.100·${simulationFilters.shinyOnly ? "이로치만" : "기본 일반"}·포록 없음)에서 골라 조합을 찾았어요. 실제 보유 개체나 게임 편성은 변경하지 않아요.`);
  if (rankFillExcluded.size) simulationLine(parent, `제외한 후보 ${rankFillExcluded.size}종은 다음 탐색부터 빠져요.`);
  const labelMember = (node, member) => {
    const mon = byId.get(member.id);
    if (!mon || !gameData.dex[mon.id]) return node;
    const rank = ["0", "I", "II", "III", "IV", "V"][mon.rank];
    const text = mon.fixed
      ? `${mon.shiny ? "✦ " : ""}${gameData.dex[mon.id].name} · 랭크 ${rank}${mon.taste ? " · " + rankTasteSummary(mon.id, mon.taste) : ""} · 고정`
      : `${mon.shiny ? "✦ " : ""}${gameData.dex[mon.id].name} · 랭크 ${rank} · 자동`;
    globalThis.pokemonIcons.label(node, mon.id, text, mon.shiny);
    return node;
  };
  for (const {label, stage, combos, compared} of result.scenarios) {
    simulationLine(parent, `${label} · 조합 ${Number(compared ?? 0).toLocaleString("ko-KR")}개 비교 · 상위 ${combos.length}개`);
    if (!combos.length) {
      simulationLine(parent, "조건에 맞는 빈 자리 조합을 찾지 못했어요. 제외 목록을 초기화하거나 고정 포켓몬을 바꿔 보세요.");
      continue;
    }
    for (const [index, combo] of combos.entries()) {
      const card = renderRaidTeam(`${index + 1}순위 · 빈 자리 ${fillCount}자리 조합`, combo,
        `${combo.trials.toLocaleString("ko-KR")}회 전투`, parent, labelMember);
      const lookup = id => byId.get(id);
      const actions = document.createElement("div"); actions.className = "rank-result-actions";
      actions.append(rankButton("이 편성 불러오기", () => rankImportTeam(combo.team, lookup, stage)),
        rankButton("이 조합 제외하고 다시 찾기", () => {
          for (const member of combo.team) {
            const mon = byId.get(member.id);
            if (mon && !mon.fixed) rankFillExcluded.add(mon.id);
          }
          renderRankFillExclusions();
          resetSimulation();
          void simulateFillSearch();
        }));
      card.append(actions);
    }
  }
  simulationLine(parent, "빈 자리 후보는 개별 평가와 조합 교체 탐색으로 고른 뒤 같은 횟수로 다시 검증한 결과예요. 모든 조합의 완전탐색은 아니에요. 순위에 든 편성은 '이 편성으로 시뮬레이션'에서 선택한 전투 횟수로 다시 확인할 수 있어요.");
}

function renderSimulation(kind, result) {
  // Every member id in a cached result is a rosterIndex of the roster that was simulated.
  // Callbacks created below (saving entries, importing lineups) must resolve against that
  // same roster even after a poll replaced the live `candidates` order or list.
  const resultRoster = candidates;
  if (kind === "elite-rank-five-fill") return renderRankFillResult(result);
  if (kind === "elite-rank-five-all" || kind === "elite-rank-five-custom") return renderHypotheticalRaid(result);
  if (kind === "expedition-daily" || kind === "expedition-raid") return renderDailyExpedition(result);
  if (kind === "expedition-themes") return renderThemeExpedition(result);
  if (kind === "expedition-peaks") return renderThemeExpedition(result);
  if (kind === "expedition-audit") return renderExpeditionThemeAudit(result);
  if (kind === "elite-rank-five") {
    const parent = $("#sim-results");
    $("#sim-status").textContent = `${observedThreat.target.name} · 후보 전원 Lv.100·랭크 V · 상대 ${result.map(row=>row.label).join(" + ")}`;
    for (const {label, stage, best, alternatives} of result) {
      const note = !best ? "출전 후보가 없어요." : best.wins
        ? `${best.wins}/${best.trials}회 승리 · 추천 편성` : `검증 ${best.trials}회에서 승리한 추천 편성을 찾지 못했어요.`;
      const card = renderRaidTeam(label, best, note, parent, (node, member) => {
        const mon = resultRoster.find(entry => entry.rosterIndex === member.id);
        const rank = mon.rank < 5 ? `${["0", "I", "II", "III", "IV"][mon.rank]} → V` : "V";
        return simulationRosterLabel(node, member.id, `${simulationName(member.id)} · Lv.${member.level} · 랭크 ${rank}`);
      });
      if (best) {
        const lookup=id=>{const mon=resultRoster.find(entry=>entry.rosterIndex===id);return mon&&{...mon,rank:5,level:100};};
        const actions=document.createElement("div");actions.className="rank-result-actions";
        actions.append(rankButton("직접 편성으로 가져오기",()=>rankImportTeam(best.team,lookup,stage)),
          rankButton("엔트리 저장",()=>rankSaveEntry(label,best,lookup,{tier:stage})));
        card.append(actions);renderProjectionAlternatives(card,alternatives,lookup);
      }
    }
    return;
  }
  if (dailyEventModes.includes(kind)) return renderDailyEvent(kind, result);
  if (kind === "tower") {
    const {trials, total, mean, low, high, median, ceilingHits, limit, week, next} = result;
    showCompactRecommendation("배틀타워", [], {
      summary: `1층 출발 · 예상 평균 ${mean.toFixed(1)}층 · 중앙 ${median}층 · 80% ${low}~${high}층`,
    });
    $("#sim-status").textContent = `${week} 주차 · 전체 출전 명단 ${total}마리 · ${trials}회`;
    const forecast = simulationCard("예상 마지막 클리어 층");
    simulationLine(forecast, `평균 ${mean.toFixed(1)}층 · 중앙값 ${median}층 · 가운데 80% ${low}~${high}층`);
    if (ceilingHits) simulationLine(forecast, `${ceilingHits}회는 계산 범위인 ${limit}층까지 완주했어요.`);
    const milestones = simulationCard("주요 층 클리어율");
    for (const {floor, clears} of result.milestones) {
      simulationLine(milestones, `${floor}층 · ${simulationWinRate({wins: clears, trials})}`);
    }
    if (median < limit) {
      const hurdle = simulationCard(`중앙값 다음 ${next.floor}층 상대`);
      for (const [id, level, rank] of next.team) {
        const line = document.createElement("p");
        hurdle.append(globalThis.pokemonIcons.label(line, id, `${gameData.dex[id]?.name ?? id} · Lv.${level}${rank ? " · 랭크 " + rank : ""}`));
      }
    }
    simulationLine($("#sim-results"), "이번 주 1층 재출발 기준이에요. 전체 보유 목록에 종·폼 제한과 층별 레벨 조건을 적용했어요. 층 사이 HP와 상태이상(화상·독·마비·수면·얼음·혼란)을 이월하는 간이 전투 모델이며, 상태이상기·1/8 도트 피해·행동 불가는 실게임 규칙대로 반영하고 특수 기술 효과는 생략했어요.");
    return;
  }
  if (kind === "elite-league") {
    const {best, current, compared, bouts, keepCurrent} = result;
    const tier = ["", "I", "II", "III", "IV", "V"][game.screen.tier];
    $("#sim-status").textContent = `엘리트 ${tier} · ${bouts.length}연전 · 후보 편성 ${compared}개 최종 비교`;
    showCompactRecommendation(`엘리트 리그 ${tier}`, [{
      metric: best ? `예상 완주율 ${simulationWinRate(best)}${clearTimeLabel(best)}${usingLevel100() ? " · Lv.100 가정" : ""}` : "",
      members: compactRosterMembers(best?.team),
    }]);
    if (!best) {
      simulationLine($("#sim-results"), "출전 가능한 리그 편성을 찾지 못했어요.");
      return;
    }
    if (current && !keepCurrent) {
      const card = simulationCard("내 팀");
      simulationLine(card, `완주율 ${simulationWinRate(current)}${clearTimeLabel(current)}`);
      for (const member of current.team) {
        const line = document.createElement("p");
        card.append(simulationRosterLabel(line, member.id, simulationMember(member)));
      }
    }
    const card = simulationCard(keepCurrent ? "현재 팀 유지" : best.wins ? "추천 출전팀" : "완주한 편성 없음");
    simulationLine(card, `완주율 ${simulationWinRate(best)}${clearTimeLabel(best)}`);
    simulationLine(card, "전설·환상 최대 1마리 · 메가·원시 최대 1마리");
    if (best.team.length < 6) simulationLine(card, `출전 가능한 후보 ${best.team.length}/6마리`);
    for (const member of best.team) {
      const line = document.createElement("p");
      card.append(simulationRosterLabel(line, member.id, simulationMember(member)));
    }
    card.append(rankButton("엔트리 저장",()=>rankSaveEntry("엘리트 리그 "+tier,best,id=>resultRoster.find(mon=>mon.rosterIndex===id),{boss:game.screen.region,tier:game.screen.tier})));
    const progress = simulationCard("상대별 누적 돌파");
    bouts.forEach((name, index) => simulationLine(progress, `${name} · ${best.stageWins[index]}/${result.trials ?? 100}회`));
    simulationLine($("#sim-results"), "리그 순서와 회복 지점, 초과 랭크 보정을 적용한 추정치입니다. 상태이상은 반영하지 않습니다.");
    return;
  }
  if (kind === "elite" || kind === "capture") {
    const parent = $("#sim-results");
    parent.dataset.raidOutput = "true";
    const boss = observedThreat?.target?.name;
    const best = result.shortTeam?.better ?? result.best ?? result.current;
    const stage = result.opponentStage ?? chosenOpponentTier(false) ?? raidOpponentStage(game.screen, kind);
    const opponent = stage ? "상대 " + raidOpponentLabel(stage, game.screen.legendaryMega) : "";
    // Preserve the simulated mode as well as stage, including Mega capture vs elite.
    const recommendationScreen = raidResultScreen({...game.screen, chroma:result.chroma ?? game.screen.chroma}, stage, kind);
    const title = [simulationModeTitle(kind, recommendationScreen), boss, opponent].filter(Boolean).join(" · ");
    showCompactRecommendation(title, [{
      metric: best ? `예상 승률 ${simulationWinRate(best)}${clearTimeLabel(best, true)}${hasOfflineBossTiming(kind, game.screen, stage) ? offlineBossTimeLabel(best) : ""}${usingLevel100() ? " · Lv.100 가정" : ""}` : "",
      members: compactRosterMembers(best?.team),
    }], {screen:recommendationScreen});
    $("#sim-status").textContent = [opponent,
      `후보 ${result.rows.length}마리 · 개체당 ${result.searchTrials ?? result.best?.trials ?? selectedSimulationTrials()}회 · 승률순`].filter(Boolean).join(" · ");
    renderRaidOutput(kind, result, parent, game.screen.usesAdventureTeam, (node, member) =>
      member.formFrom ? globalThis.pokemonIcons.label(node, member.speciesId, simulationMember(member),
        resultRoster.find(mon => mon.rosterIndex === member.id)?.shiny) : simulationRosterLabel(node, member.id, simulationMember(member)));
    if(best) {
      const action=document.createElement("div");action.className="rank-result-actions";
      action.append(rankButton("추천 엔트리 저장",()=>rankSaveEntry(title,best,id=>resultRoster.find(mon=>mon.rosterIndex===id),{tier:stage})));
      parent.append(action);
    }
    if (game.screen.worldBoss) {
      const card = simulationCard("아르세우스 포획 확률", parent);
      simulationLine(card, "보스 격파 후 볼당 1% · 열매와 포획 게이지 보정 없이 계산");
      if (game.screen.throws) simulationLine(card, `이번 에디션 시도 ${game.screen.throws}회`);
      for (const throws of [10, 50, 100]) {
        simulationLine(card, `${throws}번 던졌을 때 누적 ${((1 - .99 ** throws) * 100).toFixed(1)}%`);
      }
    }
    renderSavedRaid();
    return;
  }
  const {objective, slots, trials} = result;
  $("#sim-status").textContent = `편성별 1층 출발 ${trials}회 · 보상은 탐험 1회당 평균`;
  if (result.skippedBays?.length) simulationLine($("#sim-results"), "제외 자리 · "+result.skippedBays.map(row=>(row.bay+1)+"번 "+themes[row.theme].name).join(" · "));
  const assigned = slots.filter((slot) => slot.plan);
  showCompactRecommendation("지하탐험", assigned.map(({bay, theme, plan}) => ({
    bay, theme,
    label: `${bay === undefined ? "" : `${bay + 1}번 · `}${themes[theme].name}`,
    metric: expeditionRecommendationMean(plan.mean),
    members: compactRosterMembers(plan.team),
  })));
  const deepest = assigned.reduce((a, b) => !a || b.plan.mean > a.plan.mean ? b : a, null);
  const automatic = slots[0]?.bay !== undefined;
  const previousBays = new Map();
  if (automatic) {
    const goal = objective === "sum" ? "전체 합계 우선" : "한 자리 최고층 우선";
    simulationLine($("#sim-results"), `${goal} · 빈 자리 ${slots.length}개 · 탐험 ${game.remaining}회 남음 · ${assigned.length}팀 배정`);
    if (assigned.length) {
      const sum = assigned.reduce((total, slot) => total + slot.plan.mean, 0);
      const currents = assigned.map(({currentTeams}) => currentTeams.find(({reason}) => !reason));
      const currentIds = currents.flatMap((team) => team?.team ?? []);
      const canCompare = currents.every(Boolean) && new Set(currentIds).size === currentIds.length;
      const previous = canCompare ? `${currents.reduce((total, team) => total + team.mean, 0).toFixed(1)} → ` : "";
      simulationLine($("#sim-results"), `평균층 합계 ${previous}${sum.toFixed(1)}층 · 한 자리 최고 ${deepest.plan.mean.toFixed(1)}층`);
    }
    for (const {bay, team} of game.bays.filter(({busy}) => !busy)) {
      for (const id of team) previousBays.set(id, bay);
    }
  }
  for (const slot of slots) {
    const priority = objective === "peak" && slot === deepest && assigned.length > 1 ? " · 최고층 우선" : "";
    const title = `${themes[slot.theme].name}${priority}`;
    const cardKey = `rec:slot:${trials}:${slot.bay ?? ""}:${slot.theme}`;
    if (!slot.plan) {
      const reason = slot.reason === "daily-limit" ? "남은 일일 탐험 횟수로 배정할 수 없어요"
        : "겹치지 않는 출전 가능 개체 3마리를 찾지 못했어요";
      expeditionCard($("#sim-results"), {key:cardKey, className:"exp-recommend-card", bay:slot.bay, title,
        stateLabel:"추천 불가", members:[], metricLabel:"계산 불가", lines:[`추천팀 · ${reason}`],
        detail:(detail)=>{renderExpeditionCurrentTeams(detail, slot.currentTeams, automatic);renderExpeditionHistory(detail, slot.theme);}});
      continue;
    }
    const current = slot.currentTeams.length === 1 && !slot.currentTeams[0].reason ? slot.currentTeams[0] : null;
    const keepCurrent = current && slot.plan.team.length === current.team.length &&
      slot.plan.team.every((id, position) => id === current.team[position]);
    const moves = slot.plan.team.flatMap((id) => {
      const previous = previousBays.get(id);
      return previous === undefined || previous === slot.bay ? []
        : [`${simulationName(id)} ${previous + 1}번 → ${slot.bay + 1}번`];
    });
    const lines=[];
    if (moves.length) lines.push(moves.join(" · "));
    if (slot.plan.lootBonus > 0) lines.push(`대여 보너스 · 전리품 +${Math.round(slot.plan.lootBonus * 100)}% (팀 내 최대값)`);
    const compareMean = keepCurrent ? null : (expeditionSlotCurrentMean(slot) ?? expeditionCurrentMeanForTheme(slot.theme, trials, slot.bay));
    expeditionCard($("#sim-results"), {key:cardKey, className:"exp-recommend-card", bay:slot.bay, title,
      stateLabel:keepCurrent ? "현재 팀 유지" : assigned.length > 1 ? "갱도 전체 배정" : "추천팀",
      members:slot.plan.team.map(expeditionMemberFromId), metric:slot.plan.mean,
      compare:compareMean!=null ? {current:compareMean,recommended:slot.plan.mean} : null,
      orderLine:expeditionOrderLine(slot.plan.orderComparison), lines,
      detail:(detail)=>{
        simulationLine(detail, floorSummary(slot.plan));
        renderExpeditionOrderDetail(detail, slot.plan.orderComparison);
        renderExpeditionLoot(detail, slot.plan.loot);
        renderExpeditionHistory(detail, slot.theme, slot.plan);
        renderEstimatedFriendBonus(detail, slot.plan.team);
        renderExpeditionCopyComparison(detail, slot.plan);
        if (!keepCurrent && slot.currentTeams.some(({reason}) => !reason)) {
          simulationLine(detail, "현재 팀 비교");
          renderExpeditionCurrentTeams(detail, slot.currentTeams, automatic);
          if (current) {
            const delta = Math.round((slot.plan.mean - current.mean) * 10) / 10;
            simulationLine(detail, `평균 도달 층 차이 · ${delta > 0 ? "+" : ""}${delta.toFixed(1)}층`);
          }
        }
      }});
  }
  if (assigned.length) {
    simulationLine($("#sim-results"), "예상 도달층은 1층 출발 전투 기준이에요. 원석 표는 각 시작 층 이후의 탐험 1회당 평균을 보여줘요.");
  }
  for (const slot of slots) {
    const detail = document.createElement("details");
    const summary = document.createElement("summary");
    summary.textContent = `${themes[slot.theme].name} · 동일 개체 3마리 비교 (${slot.tested}개체)`;
    detail.append(summary);
    for (const row of slot.clones) {
      const line = document.createElement("p");
      detail.append(simulationRosterLabel(line, row.id, `${simulationName(row.id)} · ${floorSummary(row)}`));
    }
    $("#sim-results").append(detail);
  }
}

function startSimulation(growth = false, farmTask = null, automatic = false) {
  if (simulationWorker) return;
  const request = farmTask ? farmAnalysisRequest(farmTask) : null;
  const inputs = farmTask ? request?.detail : simulationInputs(growth);
  if (!inputs) return;
  const level100 = !growth && !farmTask && usingLevel100();
  const {status, bar} = farmTask ? farmFeedback(farmTask) : {status: $("#sim-status"), bar: $("#sim-progress")};
  if (growth && !farmTask) {
    const useCurrent = growthUseCurrent;
    const size = mode === "expedition" ? 3 : mode === "capture" ? inputs.screen.size : 6;
    const currentTeam = inputs.currentTeam ?? [];
    if (useCurrent && currentTeam.length !== size) {
      status.textContent = `게임에서 출전팀 ${size}자리를 채워 주세요.`;
      return;
    }
    inputs.mode = mode;
    inputs.kind = "growth";
    inputs.growthSettings = {...game.growthInventory, currentTeam, owned: game.ownedDex, dexEnd: game.dexEnd, autoSwitch: game.autoSwitch, useCurrent};
  }
  if (!inputs.candidates.length && !inputs.screen?.currentTeam?.length && !inputs.currentTeam?.length &&
      !inputs.requests?.some(({currentTeams}) => currentTeams.some(({reason}) => !reason))) {
    status.textContent = simulationFilters.shinyOnly
      ? inputs.kind?.startsWith("elite-rank-five")
        ? "이로치만 추천이 켜져 있어 랭크 V 이로치 최종진화체 후보가 없어요. '⚙ 설정 → 추천 후보 제한'에서 이로치만 추천을 끄거나 조건을 낮춰 주세요."
        : "이로치만 추천이 켜져 있어 조건에 맞는 이로치 포켓몬이 없어요. '⚙ 설정 → 추천 후보 제한'에서 이로치만 추천을 끄거나 조건을 낮춰 주세요."
      : inputs.kind === "elite-rank-five" ? "출전 가능한 최종진화체나 진화가 없는 포켓몬이 없어요."
      : "시뮬레이션에 넣을 수 있는 포켓몬이 없어요.";
    return;
  }
  if (farmTask) {
    setFarmWorking(farmTask);
  } else {
    $("#sim-results").replaceChildren();
    delete $("#sim-results").dataset.raidOutput;
    renderSavedRaid();
    $("#simulate").textContent = "계산 취소";
  }
  let worker;
  try {
    worker = new Worker("simulation-worker.js");
  } catch {
    if (farmTask) setFarmWorking(null);
    else resetSimulation();
    status.textContent = "시뮬레이션을 시작하지 못했어요.";
    return;
  }
  simulationWorker = worker;
  updateFillSearchButton();
  if (mode === "expedition" && !growth && !farmTask) { expeditionAutoArmed = true; frozenExpedition = null; }
  const calculationRoster = candidates;
  const startedAt = performance.now();
  const raidRun = ["elite", "capture"].includes(inputs.kind) && !game.screen?.fixed ? {
    tabId: gameTab.id,
    origin: new URL(gameTab.url).origin,
    roster: candidates,
    kind: inputs.kind,
    boss: inputs.threat.target.name,
    tier: inputs.kind === "elite" ? inputs.threat.tier : null,
    stage: raidOpponentStage({...inputs.screen, tier:inputs.threat.tier}, inputs.kind),
    legendaryMega: Boolean(inputs.screen.legendaryMega),
    timedMega: Boolean(inputs.screen.timedMega),
    worldBoss: Boolean(inputs.screen.worldBoss),
    level100,
    usesAdventureTeam: game.screen.usesAdventureTeam,
  } : null;
  const trials = farmTask ? Number($("#farm-trials").value) : automatic ? 100 : selectedSimulationTrials();
  const resultKey = !farmTask && !growth ? simulationResultKey(inputs.kind, level100, {trials}) : null;
  const expeditionSnapshotKey = mode === "expedition" && resultKey
    ? simulationResultKey(inputs.kind, level100, {frozen:true}) : null;
  const calculationTabId = gameTab?.id;
  let progressLabel = "계산 준비 중";
  let progressFraction = null, lastInlineUpdate = -Infinity;
  let opponentProgress = "";
  function showElapsed() {
    const now = performance.now();
    const seconds = Math.floor((now - startedAt) / 1000);
    const operation = automatic ? "자동 갱신" : inputs.kind === "elite-rank-five-fill" ? "빈 자리 조합 탐색"
      : inputs.kind === "elite-rank-five-custom" ? "직접 편성" : "심층 탐색";
    const percent = progressFraction === null ? "" : "전체 약 " + Math.min(99, Math.floor(progressFraction * 100)) + "%";
    status.textContent = [opponentProgress || operation, progressLabel, percent, seconds + "초 경과"].filter(Boolean).join(" · ");
    if (typeof inlineRunToken !== "undefined" && inlineRunToken && now - lastInlineUpdate >= 350) {
      lastInlineUpdate = now;
      reportInlineProgress(progressLabel, progressFraction, seconds);
    }
  }
  bar.max = 1;
  bar.removeAttribute("value");
  bar.hidden = false;
  showElapsed();
  simulationTimer = setInterval(showElapsed, 1000);
  function finish() {
    stopSimulation();
    bar.hidden = true;
    if (farmTask) setFarmWorking(null);
    else $("#simulate").textContent = simulationButtonLabel(mode);
    updateFillSearchButton();
  }
  function fail() {
    finish();
    status.textContent = "시뮬레이션을 마치지 못했어요. 포케캐치 게임 페이지를 새로고침하고 다시 시도해 주세요.";
    if (typeof reportInlineRun === "function") reportInlineRun(false, status.textContent);
  }
  worker.onmessage = ({data}) => {
    if (worker !== simulationWorker) return;
    if (data.error) {
      console.warn("PokéCatch Guide / simulation worker", data.message ?? data.error);
      return fail();
    }
    if (data.searchProgress) {
      const {stage, done, total, fraction, segment, segments} = data.searchProgress;
      if (inputs.kind.startsWith("elite-rank-five") && segments > 1) {
        opponentProgress = "상대 " + (segment + 1) + "/" + segments;
      }
      if (Number.isFinite(fraction)) {
        progressFraction = Math.max(progressFraction ?? 0, Math.min(1, fraction));
        bar.value = progressFraction;
      }
      const completed = inputs.kind === "elite-rank-five-custom" ? done : Math.min(done + 1, total);
      progressLabel = total ? `${stage} ${completed.toLocaleString("ko-KR")}/${total.toLocaleString("ko-KR")}` : stage;
      showElapsed();
      return;
    }
    if (data.growthStage) {
      progressLabel = data.growthStage + " 중";
      showElapsed();
      return;
    }
    if (data.farmBaseline && farmTask === "analysis") {
      renderFarmBaseline(data.farmBaseline, request.context);
      progressLabel = "대체 편성 비교 중";
      showElapsed();
      return;
    }
    finish();
    if (farmTask) {
      status.textContent = "";
      renderFarmTask(farmTask, data.result, request, status);
      return;
    }
    if (growth) {
      growthResult = data.result;
      return renderGrowthGuide(growthResult);
    }
    optimizationResults.set(resultKey, {result:data.result,roster:calculationRoster});
    // Context-aware keys may accumulate while the save is changing.
    if (optimizationResults.size > 8) optimizationResults.delete(optimizationResults.keys().next().value);
    if (mode === "expedition" && expeditionSnapshotKey) frozenExpedition = {kind:inputs.kind,key:expeditionSnapshotKey,
      roster:calculationRoster,result:data.result,tabId:calculationTabId};
    const liveRoster = candidates;
    try { candidates = calculationRoster; renderSimulation(inputs.kind, data.result); }
    catch (error) {
      if (typeof inlineRunToken !== "undefined" && inlineRunToken) return fail();
      throw error;
    }
    finally { candidates = liveRoster; }
    if (mode === "expedition") status.textContent += " · 계산 시점 고정";
    if (raidRun) saveRaidResult(raidRun, data.result);
  };
  worker.onerror = event => {
    console.warn("PokéCatch Guide / simulation worker", event?.message ?? event);
    if (worker === simulationWorker) fail();
  };
  worker.postMessage({...inputs, level100, deep: !automatic, quickRefresh: automatic, trials});
}

function farmClearTime(seconds) {
  return seconds === null ? "완주 없음" : `${Math.floor(seconds / 60)}분 ${Math.floor(seconds % 60)}초`;
}

document.getElementById("sim-depth").addEventListener("change", resetSimulation);
document.getElementById("sim-custom-depth").addEventListener("change", resetSimulation);

function renderDailyEvent(kind, result) {
  const {best, current, compared, keepCurrent} = result;
  const parent = $("#sim-results");
  $("#sim-status").textContent = kind === "daily-raid"
    ? `지원 조합 ${result.pairCount}개 · 내 팀과 교차 비교 ${compared}개 · 유력 팀 ${result.trials}판 검증`
    : `후보 편성 ${compared}개 탐색 · 유력 편성 ${result.finalists}개 각 ${result.trials}회 비교`;
  const boss = gameData.dex[game.screen.target]?.name;
  const title = [simulationModeTitle(kind), boss].filter(Boolean).join(" · ");
  const groups = [{label: kind === "daily-raid" ? "내 팀" : "", members: compactRosterMembers(best?.team)}];
  if (kind === "daily-raid") {
    for (const ally of best?.support ?? []) {
      // Lent copies carry their f: friend uid; keep it as guideUid so the in-game
      // highlighter can mark #evt-lend and the lent #evt-team slots.
      groups.push({label: ally.lent ? `대여 ${ally.mons.length}/${friendLendRules.RAID_LENT}` : ally.name,
        members: ally.mons.map((mon) => ({...mon, guideUid: mon.guideUid ?? mon.uid, profile: gameData.dex[mon.id]}))});
    }
  }
  if (!best) {
    showCompactRecommendation(title, groups);
    simulationLine(parent, "출전 가능한 포켓몬을 찾지 못했어요.");
    return;
  }
  const number = new Intl.NumberFormat("ko-KR", {maximumFractionDigits: 1});
  const format = (value) => number.format(value);
  const floor = (value) => value >= result.ceiling ? `${result.ceiling}층 이상` : `${format(value)}층`;
  function metric(row) {
    if (kind === "bloc") return `평균 ${format(row.step)}단계 돌파 · 포록 ${format(row.blocks)}개 · 무지개 포록 ${format(row.candy)}개`;
    if (kind === "candy") return `중앙값 ${floor(row.median)} · 가운데 80% ${floor(row.lower)}~${floor(row.upper)} · 이상한사탕 ${format(row.candy)}개`;
    const retry = row.wins < result.trials && row.wins > 0 && row.support.length === 2
      ? ` · 재시도 포함(1배속) ${battleTime(row.expectedSeconds)}` : "";
    return `${row.wins}/${result.trials}회 승리${clearTimeLabel(row, true)}${offlineBossTimeLabel(row)}${retry} · 평균 HP ${Math.round(row.damage * 100)}% 피해`;
  }
  const support = kind === "daily-raid" ? best.support ?? [] : [];
  showCompactRecommendation(title, groups, {
    summary: [metric(best), support.length && "추천 동료 " + support.map(ally => ally.name).join(" · ")].filter(Boolean).join(" · "),
    supportKeys: support.map(ally => ally.key).filter(Boolean),
  });
  function renderSupport(card, support) {
    for (const ally of support ?? []) {
      const name = document.createElement("p");
      const heading = document.createElement("strong");
      heading.textContent = ally.lent ? `대여 슬롯 ${ally.mons.length}/${friendLendRules.RAID_LENT}`
        : `${ally.name} · ${ally.bot ? "NPC" : "친구"}`;
      name.append(heading);
      card.append(name);
      for (const mon of ally.mons) {
        const line = document.createElement("p");
        const rank = mon.rank ? ` · 랭크 ${["", "I", "II", "III", "IV", "V"][mon.rank]}` : "";
        const borrowed = ally.lent || mon.lent
          ? ` · 대여${mon.friendName ? "(" + mon.friendName + ")" : ""}${(mon.statMult ?? 1) > 1
            ? " +" + Math.round((mon.statMult - 1) * 100) + "%" : ""}`
          : "";
        card.append(globalThis.pokemonIcons.label(line, mon.id,
          `${mon.shiny ? "✦ " : ""}${gameData.dex[mon.id]?.name ?? `도감 #${mon.id}`} · Lv.${mon.level}${rank}${borrowed}`, mon.shiny));
      }
    }
  }
  function show(title, row) {
    const card = simulationCard(title);
    simulationLine(card, metric(row));
    for (const member of row.team) {
      const line = document.createElement("p");
      card.append(simulationRosterLabel(line, member.id, simulationMember(member)));
    }
    if (kind === "daily-raid") renderSupport(card, row.support);
  }
  const hasLentSupport = (row) => (row?.support ?? []).some((ally) => ally.lent);
  const resultTitle = keepCurrent ? "현재 편성 유지"
    : kind === "daily-raid" ? best.support.length === 2 || hasLentSupport(best) ? "추천 출전팀과 동료" : "출전팀 미리보기"
      : "추천 출전팀";
  show(resultTitle, best);
  if (current && !keepCurrent) {
    const currentTitle = kind === "daily-raid" ? hasLentSupport(current) ? "내 현재 편성" : `내 현재 편성 · 지원 ${current.support.length}/2팀`
      : kind === "candy" && game.screen.running ? "내 팀 · 시작 기준" : "내 현재 편성";
    show(currentTitle, current);
  }
  if (kind === "daily-raid") {
    for (const [index, option] of result.alternatives.entries()) {
      const card = simulationCard(`다른 지원 조합 ${index + 1}`);
      simulationLine(card, metric(option));
      simulationLine(card, `내 팀 · ${option.team.map((member) => simulationName(member.id)).join(" / ")}`);
      renderSupport(card, option.support);
    }
    if (!result.sawChooser) simulationLine(parent, "게임에서 동료 선택 창을 열면 친구와 NPC를 함께 비교할 수 있어요. NPC도 랭크 I~III의 실제 능력치를 사용해요.");
    if (!hasLentSupport(best) && best.support.length < 2) simulationLine(parent, `비교 가능한 지원 후보가 ${result.supportCount}팀이에요. 2팀 이상을 읽으면 출전 조합을 추천할 수 있어요.`);
    if ((best.support ?? []).some((ally) => ally.lent)) simulationLine(parent, "대여 슬롯은 내 출전 2마리(MINE 2) 옆 최대 4마리(LENT 4)이며, 친구 우정 등급만큼 능력치 보너스(+3/6/10/15%)가 붙습니다. 오늘 이미 쓴 대여와 지역 미클리어 대여는 제외했어요.");
    simulationLine(parent, "보스별 HP·공격 배율과 날씨, 동료의 전투 능력치를 반영해 재시도까지 포함한 예상 시간이 짧은 편성을 고릅니다. 시간은 화면 연출 제외 기준이며 오프라인 보스전은 승리 판의 행동 시간만 표시합니다.");
  } else if (kind === "bloc") {
    simulationLine(parent, `150초 기준 · 팀 평균 누적 피해 ${format(best.damage)} · 보스 반격과 단계별 보상을 반영한 추정치입니다.`);
  } else {
    simulationLine(parent, `${game.screen.from}층 출발 · 5층마다 회복 · 30층까지 10층마다·이후 20층마다 이상한사탕 5개 · 이로치 도감 능력치 보너스 반영`);
    simulationLine(parent, "1회 도전 기준입니다. 일부 기술과 상태이상은 추정 범위에 포함되지 않아요.");
    if (game.screen.running) simulationLine(parent, "진행 중이어도 출발 층에서 팀 전원의 HP가 가득 찬 상태로 비교해요.");
  }
}
