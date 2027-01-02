"use strict";

mountInGameSettings(document);
bindInGamePreferences(document, chrome.storage);
bindGameAlertSettings(document);

bindSupplementalInfo(document, chrome.storage, () => {
  renderEventRules();
  renderAdventureRewards(game?.adventureRewards);
});

const $ = (selector) => document.querySelector(selector);
const guideSettings = $("#guide-settings");
const dockParent = location.ancestorOrigins?.[0];
const docked = new URLSearchParams(location.search).has("dock") &&
  ["https://pokecatch-online.app", "https://pokecatch-online.netlify.app"].includes(dockParent);
if (docked) {
  document.body.dataset.docked = "";
  window.addEventListener("message", event => {
    if (event.source !== window.parent || event.origin !== dockParent || event.data?.type !== "pkc-dock-settings") return;
    guideSettings.open = event.data.open === true;
    if (guideSettings.open) guideSettings.querySelector(".guide-settings-sheet summary").focus();
  });
  guideSettings.addEventListener("toggle", () => {
    window.parent.postMessage({type: "pkc-dock-settings-state", open: guideSettings.open}, dockParent);
  });
}
document.addEventListener("pointerdown", event => {
  if (guideSettings.open && !guideSettings.contains(event.target)) guideSettings.open = false;
});
document.addEventListener("keydown", event => {
  if (event.key !== "Escape" || event.defaultPrevented || !guideSettings.open) return;
  event.preventDefault();
  guideSettings.open = false;
  if (!docked) guideSettings.querySelector("summary").focus();
  else window.parent.postMessage({type: "pkc-dock-settings-focus"}, dockParent);
});

// v0.5.0: guide header "접기" button (collapses the body, keeps header + tabs).
const collapseButton = $("#guide-collapse");
function applyCollapsed() {
  document.body.toggleAttribute("data-guide-collapsed", Boolean(simSettings.collapsed));
  if (collapseButton) {
    collapseButton.setAttribute("aria-expanded", String(!simSettings.collapsed));
    collapseButton.textContent = simSettings.collapsed ? "펼치기" : "접기";
  }
}
collapseButton?.addEventListener("click", () => {
  saveSimSettings({collapsed: !simSettings.collapsed});
  applyCollapsed();
});
applyCollapsed();

let game;
let candidates;
let mode;
let observedThreat;
let liveNext = null;

function addOption(select, label, value) {
  const option = document.createElement("option");
  option.value = value;
  option.textContent = label;
  select.append(option);
}

function message(text) {
  const p = document.createElement("p");
  p.textContent = text;
  $("#results").append(p);
}

let lastTrainingPreferences = null;
let trainingPreferencesReady = false;
let trainingXpEdited = false;
void chrome.storage.local.get([daycareTrainingPreference]).then(entries => {
  const saved = entries[daycareTrainingPreference];
  daycarePendingPlacement = saved?.pending ?? daycarePendingPlacement;
  const input = $("#daycare-adventure-xp");
  if (!trainingXpEdited && input && saved?.adventureXp > 0) input.value = String(saved.adventureXp / 10000);
}).catch(() => {}).finally(() => {
  trainingPreferencesReady = true;
  refreshDaycareXp({force: true});
});

// v0.5.x: 키우미집 경험치·배치 추천 패널 ('재화 실측' 탭 안 섹션, 새 탭 없음).
function refreshDaycareXp(options = {}) {
  if (typeof renderDaycareXpFromGame !== "function") return;
  if (!$("#daycare-xp-body")) return;
  const koPerHour = typeof farmMeter === "undefined" ? null : farmMeter.knockoutsPerHour(game?.daycare?.trainingLocation);
  renderDaycareXpFromGame(game, {...options, koPerHour, candyRatio: normalizeCandyRatio($("#candy-ratio")?.value),
    onPreferences(preferences) {
      const signature = JSON.stringify(preferences);
      if (!trainingPreferencesReady || signature === lastTrainingPreferences) return;
      lastTrainingPreferences = signature;
      void chrome.storage.local.set({[daycareTrainingPreference]: preferences}).catch(() => {
        if (lastTrainingPreferences === signature) lastTrainingPreferences = null;
      });
    },
  });
}

function placeDaycarePanel(tab = activeGuideTab) {
  const contextual = tab === "current" && Boolean(game?.daycareContext);
  const currentHost = $("#current-daycare-host");
  const meterHost = $("#meter-daycare-host");
  const simulationHost = $("#current-sim-host");
  const panel = $("#daycare-xp");
  if (!currentHost || !meterHost || !simulationHost || !panel) return false;
  const host = contextual ? currentHost : meterHost;
  if (panel.parentElement !== host) host.append(panel);
  currentHost.hidden = !contextual;
  simulationHost.hidden = contextual;
  if (contextual || tab === "meter") refreshDaycareXp();
  return contextual;
}

function renderLegendHistory() {
  if (!game) return;
  const resultsRoot = $("#results");
  resultsRoot.replaceChildren();
  const summary = summarizeLegendHistory(game.captureHistory, game.pendingLegendTries);
  const format = new Intl.NumberFormat("ko-KR");
  const article = document.createElement("article");
  const heading = document.createElement("h2");
  heading.textContent = "전설·환상 포획 기록";
  const totals = document.createElement("dl");
  totals.className = "legend-totals";
  for (const [label, value, unit] of [
    ["직접 포획", summary.caught, "마리"],
    ["기록된 전체 시도", summary.caughtTries + summary.pendingTries, "회"],
  ]) {
    const card = document.createElement("div");
    const term = document.createElement("dt");
    const result = document.createElement("dd");
    term.textContent = label;
    result.textContent = `${format.format(value)}${unit}`;
    card.append(term, result);
    totals.append(card);
  }
  const breakdown = document.createElement("p");
  breakdown.textContent = `잡은 개체의 시도 ${format.format(summary.caughtTries)}회 · 진행 중 시도 ${format.format(summary.pendingTries)}회`;
  article.append(heading, totals, breakdown);

  const list = document.createElement("ul");
  for (const row of summary.species) {
    const item = document.createElement("li");
    const name = document.createElement("strong");
    const detail = document.createElement("span");
    const stats = [];
    if (row.caught) {
      stats.push(`포획 ${format.format(row.caught)}마리`);
      if (row.caughtTries) stats.push(`포획까지 ${format.format(row.caughtTries)}회`);
      if (row.missingTries) stats.push(row.caughtTries ? "일부 시도 기록 없음" : "시도 기록 없음");
    }
    if (row.pendingTries) stats.push(`진행 중 ${format.format(row.pendingTries)}회`);
    globalThis.pokemonIcons.label(name, row.id, gameData.dex[row.id].name);
    detail.textContent = stats.join(" · ");
    item.append(name, detail);
    list.append(item);
  }
  article.append(list);
  resultsRoot.append(article);
  if (!summary.species.length) message("저장된 전설·환상 포획 기록이 없어요.");
  message("세이브에 남아 있는 기록 기준이에요. 시도 횟수가 사라진 예전 포획이나 종료된 이벤트는 합계에 빠질 수 있어요.");
}

function renderExpeditionStatus() {
  if (mode !== "expedition" || !game) return;
  const status = `보유 ${game.captured.length}마리 · 탐험 ${game.remaining}회 남음`;
  if ($("#status").textContent !== status) $("#status").textContent = status;
}

function renderEventRules() {
  const line = $("#event-rules-live");
  const screen = game?.screen;
  const detail = mode === "capture" && screen?.megaStone && supplementalOptions.megaInfo ? megaStoneRatesLabel(screen.megaStone.rates) :
    mode === "capture" && screen?.worldBoss ? "포획전 · 승리당 볼 1개 · 1% (열매·게이지 미적용)" :
    mode === "elite" && screen?.worldBoss ? (screen.chroma ? "이로치 포획 · 볼당 1% · 열매·게이지 미적용"
      : "아르세우스 엘리트 " + (eliteTierNames[screen.tier] ?? "") + " · " + (screen.trio?.length === 3 ? "3타입 (HP 2/3·1/3에서 타입 전환)" : "3타입 미확인")) :
    mode === "capture" && screen?.legendaryMega ? legendMegaRaidRuleLine(screen, mode) :
    mode === "elite" && screen?.legendaryMega ? legendMegaRaidRuleLine(screen, mode) :
    mode === "elite" && screen?.chroma ? screen.chroma === 2 ? "이로치 포획 · 볼당 1% · 열매·게이지 미적용"
      : "이로치 엘리트전 · 승리 후 포획 레이드 해금" :
    dailyEventModes.includes(mode) && screen?.runs ? `오늘 사용 ${screen.runs.used}/${screen.runs.limit}회` : "";
  line.hidden = !detail;
  line.textContent = detail;
}

function friendLendResetLabel(minutes) {
  const total = Math.max(0, Math.round(Number(minutes) || 0));
  const hours = Math.floor(total / 60), mins = total % 60;
  return hours ? `${hours}시간 ${String(mins).padStart(2, "0")}분` : `${mins}분`;
}

// v0.4.62 (local): friend lending is not part of every content mode.
function modeUsesFriendLend() {
  if (typeof mode === "undefined") return true;
  if (["farm", "tower", "bloc", "candy"].includes(mode)) return false;
  const screen = typeof game !== "undefined" ? game?.screen : null;
  if (mode === "capture" && (screen?.worldBoss || screen?.encounter === "raid")) return false;
  if (mode === "expedition" && typeof expeditionTab === "function" && expeditionTab() === "current") return false;
  return true;
}

// v0.5.0: friend-lend inclusion lives in ⚙ 설정 → 시뮬레이션 (simSettings.includeFriendLend).
function isFriendLendExcluded() { return !simSettings.includeFriendLend; }
function syncFriendLendExclusionUi() {
  const box = $("#sim-include-friend-lend");
  if (box) box.checked = Boolean(simSettings.includeFriendLend);
}
function setFriendLendExcluded(flag) {
  saveSimSettings({includeFriendLend: !flag});
  try { localStorage.setItem("pokecatch-guide.exclude-friend-lend", flag ? "true" : "false"); } catch {}
  syncFriendLendExclusionUi();
  renderFriendLendSummary();
  if (game) resetSimulation();
}

let friendLendOpen = false;
function renderFriendLendSummary() {
  const host = $("#simulation"), anchor = $("#sim-results");
  if (!host || !anchor) return;
  let section = $("#friend-lend-summary");
  if (!section) {
    section = document.createElement("section");
    section.id = "friend-lend-summary";
    section.setAttribute("aria-label", "친구 대여 포켓몬");
    host.insertBefore(section, anchor);
  }
  section.replaceChildren();
  const lend = game?.friendLend;
  if (!lend || !modeUsesFriendLend()) { section.hidden = true; return; }
  section.hidden = false;
  section.dataset.enabled = isFriendLendExcluded() ? "OFF" : "ON";
  const copies = Array.isArray(lend.copies) ? lend.copies : [];
  const liveCount = copies.filter((copy) => copy.live).length;
  const emptyHint = "게임에서 '친구가 빌려준 포켓몬' 탭을 한 번 열면 전체 목록이 자동 반영돼요.";
  if (!copies.length) {
    const hint = document.createElement("p");
    hint.className = "detail";
    hint.id = "friend-lend-hint";
    hint.textContent = emptyHint;
    section.append(hint);
    return;
  }
  const resetLabel = friendLendResetLabel(lend.resetMinutes);
  const modeNames = {expedition: "지하통로", "daily-raid": "오늘의 레이드", elite: "엘리트", capture: "포획", "elite-league": "엘리트 리그"};
  const usableForMode = (copy) => {
    if (copy.legendary || copy.usedToday || !copy.regionOk) return false;
    if (!simRecommendEligible({...copy, lent: true})) return false;
    const candidate = (candidates ?? []).find((entry) => entry.lent && entry.guideUid === copy.uid);
    if (mode === "expedition") return Boolean(candidate?.expedition);
    if (mode === "daily-raid") return Boolean(game.screen?.lentMons?.some((mon) => mon.uid === copy.uid));
    if (mode === "elite") return Boolean(candidate?.elite);
    if (mode === "elite-league") return Boolean(candidate?.eliteLeague);
    if (mode === "capture") return Boolean(candidate?.captureEligible);
    return true;
  };
  const statusText = (copy) => {
    if (copy.legendary) return "전설은 대여 불가";
    if (copy.usedToday) return `오늘 이미 사용함 · ${resetLabel} 후 복귀`;
    if (!copy.regionOk) return "지역 리그 미클리어";
    if (!simRecommendEligible({...copy, lent: true})) return simRankLabel(copy) + " · 자동 추천 제외";
    if (isFriendLendExcluded()) return "친구 대여 제외 설정 중";
    const label = modeNames[mode];
    if (!label) return "사용 가능";
    return usableForMode(copy) ? `${label} 대여 가능` : `${label}에는 사용 불가`;
  };
  const inline = Boolean(section.closest("#mobile-calc-details"));
  const details = document.createElement(inline ? "div" : "details");
  details.id = "friend-lend-details";
  if (!inline) {
    details.open = friendLendOpen;
    details.addEventListener("toggle", () => { friendLendOpen = details.open; });
  }
  const summary = document.createElement(inline ? "p" : "summary");
  if (inline) summary.className = "detail";
  summary.id = "friend-lend-toggle";
  const usableCount = copies.filter((copy) => usableForMode(copy)).length;
  const maxLoot = copies.reduce((best, copy) => Math.max(best, Number(copy.loot) || 0), 0);
  summary.textContent = `친구 대여 포함 ${isFriendLendExcluded() ? "OFF" : "ON"} · 사용 가능 ${usableCount} / 전체 ${copies.length}마리` +
    (maxLoot > 0 ? ` · 전리품 +${Math.round(maxLoot * 100)}%` : "");
  summary.title = "친구 대여 포함 ON/OFF는 ⚙ 설정 → 시뮬레이션에서 바꿔요.";
  details.append(summary);
  const unknownShiny = copies.filter(copy => copy.shinyBonusEstimated).length;
  if (unknownShiny) {
    const hint = document.createElement("p");
    hint.className = "detail";
    hint.textContent = `이로치 보정 미확인 ${unknownShiny}마리: +10%는 추정값입니다. 게임 친구 화면에서 ⟳(Actualiser) 버튼을 눌러 목록을 바로 갱신한 뒤 다시 계산하세요.`;
    details.append(hint);
  }
  if (!liveCount) {
    const hint = document.createElement("p");
    hint.className = "detail";
    hint.id = "friend-lend-hint";
    hint.textContent = emptyHint;
    details.append(hint);
  }
  const list = document.createElement("ul");
  list.id = "friend-lend-list";
  list.style.listStyle = "none";
  list.style.padding = "0";
  list.style.margin = "0";
  const ordered = copies.slice().sort((a, b) => Number(usableForMode(b)) - Number(usableForMode(a)) ||
    b.loot - a.loot || b.level - a.level || a.id - b.id);
  for (const copy of ordered) {
    const item = document.createElement("li");
    const rank = copy.rank ? ` · 랭크 ${["", "I", "II", "III", "IV", "V"][copy.rank]}` : " · 랭크 0";
    const levelName = copy.levelName ? ` · ${copy.levelName}` : "";
    const loot = copy.loot > 0 ? ` · 전리품 +${Math.round(copy.loot * 100)}%` : "";
    const bonus = copy.bonus > 1 ? ` · 레이드 능력치 +${Math.round((copy.bonus - 1) * 100)}%` : "";
    const shinyBonus = copy.shiny && copy.shinyBonus != null ? ` · 이로치 +${Math.round(copy.shinyBonus * 100)}%${copy.shinyBonusEstimated ? " (추정)" : ""}` : "";
    const text = `${copy.shiny ? "✦ " : ""}${gameData.dex[copy.id]?.name ?? `도감 #${copy.id}`} Lv.${copy.level}${rank}${shinyBonus}` +
      ` · ${copy.friendName || "친구"}의 대여${levelName}${loot}${bonus} — ${statusText(copy)}`;
    if (globalThis.pokemonIcons?.label) globalThis.pokemonIcons.label(item, copy.id, text, Boolean(copy.shiny));
    else item.textContent = text;
    list.append(item);
  }
  details.append(list);
  section.append(details);
}

function render() {
  updateInGameSettingsForMode(mode, optimizationModes);
  const expedition = mode === "expedition";
  renderBossAnalysis();
  $("#status").textContent = "";
  if (placeDaycarePanel()) {
    $("#results").replaceChildren();
    resetSimulation({preserveExpedition: true});
    return;
  }
  renderExpeditionStatus();
  const raid = ["elite", "capture", "daily-raid"].includes(mode);
  const modeHeading = $("#mode-heading");
  modeHeading.hidden = !expedition && !raid && mode !== "tower" && mode !== "farm" && mode !== "elite-league" && !dailyEventModes.includes(mode);
  if (!game?.screen) {
    const target = $("#raid-target");
    target.hidden = true;
    $("#event-rules-live").hidden = true;
    $("#simulation").hidden = true;
    $("#sim-eligibility").textContent = "";
    message(activeGuideTab === "boss" ? "보스 분석에서 종류와 대상을 선택해 주세요." : "게임에서 화면을 열거나 보스 분석 탭에서 보스를 선택해 주세요.");
    return;
  }
  const modeTitle = simulationModeTitle(mode);
  const modeIcon = {tower: "medal-gold", expedition: "explorer-kit", elite: game.screen?.legendaryMega ? "mega-symbol" : "medal-gold",
    capture: game.screen?.timedMega || game.screen?.legendaryMega ? "mega-symbol" : "ultra-ball", farm: "coin-case",
    "elite-league": "medal-gold", bloc: "mystery-candy", candy: "rare-candy", "daily-raid": "ultra-ball"}[mode];
  modeHeading.replaceChildren();
  if (modeIcon) modeHeading.append(globalThis.guideArt.item(modeIcon));
  modeHeading.append(modeTitle);
  const target = $("#raid-target");
  target.hidden = !raid;
  if (raid) {
    const {level, size} = game.screen;
    const details = mode === "elite"
      ? `${game.screen.chroma ? "이로치 랭크 V" : "엘리트 " + (["", "I", "II", "III", "IV", "V"][observedThreat?.tier] ?? "")} · 6마리 · 전설·환상 최대 1마리`
      : mode === "daily-raid" ? "내 포켓몬 2마리 · 지원 2팀"
      : `${size}마리${level ? ` · 전투 레벨 상한 Lv.${level}` : ""}${game.screen.legendaryMega || game.screen.encounter === "raid" ? " · 전설·환상 최대 1마리" : ""}`;
    target.replaceChildren();
    if (observedThreat?.target) {
      const shiny = game.screen.megaShiny || game.screen.chroma || mode === "daily-raid";
      globalThis.pokemonIcons.label(target, game.screen.target ?? observedThreat.target.name,
        `${shiny ? "✦ " : ""}${observedThreat.target.name} · ${details}`, Boolean(shiny));
    } else target.textContent = activeGuideTab === "boss" ? "선택한 보스의 전투 데이터를 찾지 못했어요." : "게임에서 보스 상세 또는 팀 편성 화면을 열어 주세요.";
  }
  $("#open-legends").setAttribute("aria-pressed", activeGuideTab === "legends");
  if (activeGuideTab !== "legends") $("#results").replaceChildren();
  resetSimulation({preserveExpedition: true});
  if (expedition) restoreExpeditionSnapshot();
  renderExpeditionPreview(expedition ? game.expeditionPreview : null);
  renderAdventureRewards(game.adventureRewards);
  renderEventRules();
  renderFriendLendSummary();

  if (mode === "bloc" && gameData.dex[game.screen.target]) {
    const tastes = {atk: "공격", def: "방어", spa: "특수공격", spd: "특수방어", spe: "스피드"};
    const taste = tastes[game.screen.taste];
    message(`${gameData.dex[game.screen.target].name} · ${taste ? `보스 ${taste} +20%` : "모든 색 포록"} · 10마리`);
  }
  if (mode === "candy" && gameData.types[game.screen.type]) {
    message(`오늘의 타입 ${gameData.types[game.screen.type]} · ${game.screen.from}층 출발 · 6마리`);
  }
  if (game.screen?.worldBoss) message(game.screen.mode === "elite"
    ? (game.screen.chroma ? "아르세우스 이로치 포획 · 승리당 볼 1개 · 1% (4연속 판정, 피티 없음)"
      : "아르세우스 엘리트 " + (eliteTierNames[game.screen.tier] ?? "") + " · 3타입 순환 (HP 2/3·1/3에서 타입 전환)")
    : "아르세우스 · 보스를 쓰러뜨릴 때마다 포획 기회 · 볼당 1% (피티 없음)");
  if (mode === "tower" || mode === "farm" || mode === "elite-league" || dailyEventModes.includes(mode)) return;
  if (mode === "raid-lobby") return message("게임의 이벤트에서 오늘의 레이드, 포록 보스 또는 사탕공장을 열어 주세요.");
  if (!expedition && !raid) {
    return message(activeGuideTab === "boss"
      ? "보스 분석에서 종류를 선택하고 계산을 눌러 주세요."
      : "게임에서 배틀타워, 지하탐험, 엘리트 또는 포획 레이드 화면을 열어 주세요.");
  }
  if (expedition && !game.unlocked) message("신오 포리스트배지를 얻으면 지하탐험이 열려요.");
}

const panelParams = new URLSearchParams(globalThis.location?.search ?? "");
const inlineRunToken = panelParams.get("inlineRun");
const gameTabParam = panelParams.get("gameTab");
const attachedGameTab = gameTabParam && /^\d+$/.test(gameTabParam) ? Number(gameTabParam) : null;
const gameOrigins = new Set(["https://pokecatch-online.app", "https://pokecatch-online.netlify.app"]);
const zoneRegions = Object.fromEntries(Object.entries(eliteData.zones).map(([id, zone]) => [id, zone.region]));
let gameTab;
let refreshPending;
let manualSimulationRequest = false;
let updateDex;
let inlineDailyRegion;

function gameTabAllowed(tab) {
  return Boolean(tab?.id && tab.url && gameOrigins.has(new URL(tab.url).origin));
}

function disconnectGame(statusText) {
  expeditionAutoArmed = false;
  if (!expeditionBackgroundRun) frozenExpedition = null;
  shinyTradePanel.update(null);
  if (game) resetSimulation({preserveExpedition: true});
  game = null;
  liveNext = null;
  gameTab = null;
  savedRaid = null;
  renderSavedRaid();
  $("#status").textContent = statusText;
  $("#main").hidden = true;
  showGuideView("game");
  if (typeof resetDaycareXpRender === "function") resetDaycareXpRender();
  placeDaycarePanel();
  refreshDaycareXp();
  $("#open-dex-view").disabled = true;
  $("#open-trade-view").disabled = true;
  $("#open-legends").disabled = true;
  syncFarmMeter(null);
  renderExpeditionStatus();
  renderExpeditionPreview(null);
  renderAdventureRewards(null);
  megaRotation.render(null);
  legendMegaRaidPanel.render(null);
  const friendLendSummary = $("#friend-lend-summary");
  if (friendLendSummary) { friendLendSummary.hidden = true; friendLendSummary.replaceChildren(); }
}

// Every chapter in a regular league uses the same full-run simulation context.
const farmLeagueStarts = Object.fromEntries(Object.values(farmData.leagues).flatMap(chapters =>
  chapters.map(chapter => [chapter, chapters[0]])));

// A running calculation only stops when the fight it simulates changes. Incidental
// refresh noise (friend-lend cache writes, throw counters, trade view, a transient
// re-read) must not tear down the worker and its button mid-run.
function simulationContinuesAcrossRefresh({sameTab, worker, previousBattleKey, nextBattleKey, previousMode, nextMode,
    previousTargetKey, nextTargetKey}) {
  if (!sameTab || !worker || previousMode !== nextMode) return false;
  if (previousBattleKey != null && previousBattleKey === nextBattleKey) return true;
  // The game's own auto-battle keeps moving the live roster/state part of battleKey
  // (level-ups, used flags, candy, party edits) while a slow run is still going. Keep
  // the worker when it is still the same fight target; the finished result is then
  // marked '계산 시점 고정' and refreshed once. Expedition/farm target keys are null.
  return previousTargetKey != null && previousTargetKey === nextTargetKey;
}
function battleTargetKeyFor(screen, kind) {
  return typeof simulationBattleTargetKey === "function" ? simulationBattleTargetKey(screen, kind) : null;
}

function bossLeagueCompose(next) {
  const state = simSettings.bossAnalysis;
  const live = next.screen;
  const sameLeague = live?.mode === "elite-league" && live.region === state.region && live.tier === state.tier;
  const key = `boss-league:${state.region}:${state.tier}`;
  return {...next,
    screen: {mode: "elite-league", region: state.region, tier: state.tier, fixed: true,
      selected: sameLeague ? live.selected ?? [] : [], selectedCount: sameLeague ? live.selectedCount ?? 0 : 0,
      title: `엘리트 리그 ${state.region}`, autoSwitch: next.autoSwitch, liveSameLeague: sameLeague},
    contextKey: `${next.contextKey}|${key}`, battleKey: `${next.battleKey}|${key}`};
}
function composeGuideGame(next) {
  if (activeGuideTab !== "boss") return next;
  const state = simSettings.bossAnalysis;
  if (state.kind === "elite-league") return bossLeagueCompose(next);
  if (!fixedBossInfo(state.target)) {
    return {...next, screen: null, contextKey: `${next.contextKey}|boss:none`, battleKey: `${next.battleKey}|boss:none`};
  }
  return next;
}
function activePinnedScreen() {
  return typeof bossAnalysisPinnedScreen === "function" ? bossAnalysisPinnedScreen() : null;
}

async function readGame(force) {
  try {
    const [active] = await chrome.tabs.query({active: true, currentWindow: true});
    let tab = attachedGameTab === null ? active : await chrome.tabs.get(attachedGameTab).catch(() => null);
    if (attachedGameTab === null && !gameTabAllowed(tab) && gameTab?.windowId === active?.windowId) {
      tab = await chrome.tabs.get(gameTab.id).catch(() => null);
    }
    if (attachedGameTab === null && !gameTabAllowed(tab)) {
      const tabs = await chrome.tabs.query({currentWindow: true, url: [...gameOrigins].map((origin) => origin + "/*")});
      tab = tabs.find(gameTabAllowed);
    }
    if (!gameTabAllowed(tab)) {
      disconnectGame("포케캐치 게임 탭을 열면 자동으로 연결돼요.");
      return false;
    }
    const sameTab = gameTab?.id === tab.id;
    const knownContext = !force && sameTab ? game?.contextKey : null;
    const [result] = await chrome.scripting.executeScript({
      target: {tabId: tab.id}, func: readGameRoster,
      args: [zoneRegions, simulationData.progress, shinyDexData, timedMegaRaids, knownContext ?? null,
        $("#expedition-preview").open && mode === "expedition", inlineDailyRegion ??
          (sameTab && game?.screen?.mode === "daily-raid" ? game.screen.region : null),
        farmLeagueStarts, adventureItemData, megaRotation.enabled(), false, activePinnedScreen(), false, !$("#dex-view").hidden],
    });
    const next = result?.result;
    if (!next || next.error) {
      disconnectGame(next?.error ? next.error + " 포케캐치 게임 페이지를 새로고침해 주세요."
        : "게임 데이터를 찾지 못했어요. 포케캐치 게임 페이지를 새로고침해 주세요.");
      return false;
    }
    liveNext = next;
    syncFarmMeter(tab);
    megaRotation.render(next.megaRotation);
    if ((next.unchanged ? game?.screen : next.screen)?.legendaryMega) await legendMegaRaidPanel.refresh(tab);
    else if (legendMegaRaidPanel.model()) legendMegaRaidPanel.render(null);
    if (next.unchanged) {
      const floorChanged = JSON.stringify(game.expeditionPreview?.currentFloors) !== JSON.stringify(next.expeditionPreview?.currentFloors);
      game.expeditionPreview = next.expeditionPreview;
      if (floorChanged && mode === "expedition" && expeditionTab() === "current") renderExpeditionCurrent();
      Object.assign(game, {expeditionUsed: next.expeditionUsed, usedCount: next.usedCount, remaining: next.remaining});
      renderExpeditionStatus();
      game.adventureRewards = next.adventureRewards;
      if (game.screen) {
        game.screen.megaStone = next.megaStone;
        game.screen.runs = next.runs;
      }
      renderEventRules();
      if (next.dailyOffers) game.dailyOffers = next.dailyOffers;
      if (next.tradeStatus && game.shinyTrade) Object.assign(game.shinyTrade, next.tradeStatus);
      shinyTradePanel.updateQuota(game.shinyTrade);
      renderExpeditionPreview(mode === "expedition" ? next.expeditionPreview : null);
      renderAdventureRewards(next.adventureRewards);
      renderEventRules();
      if (activeGuideTab === "legends" && $("main")?.hidden === false) renderLegendHistory();
      game.daycare = next.daycare;
      game.daycareContext = next.daycareContext;
      placeDaycarePanel();
      return true;
    }
    const previousMode = mode;
    const previousBattleKey = game?.battleKey;
    const previousScreen = game?.screen ?? null;
    const changed = !sameTab || next.contextKey !== game?.contextKey;
    if (!sameTab) { savedRaid = null; expeditionAutoArmed = false; if (frozenExpedition?.tabId !== tab.id) frozenExpedition = null; }
    gameTab = tab;
    if (!sameTab) void loadSavedRaid(tab);
    if (next.screen?.mode === "daily-raid") {
      next.dailyOffers = next.screen.offersOpen ? next.screen.availableHelpers : changed ? null : game?.dailyOffers;
    }
    game = composeGuideGame(next);
    placeDaycarePanel();
    candidates = game.captured.map((mon, rosterIndex) => ({...mon, rosterIndex, profile: gameData.dex[mon.id]}))
      .filter(({profile}) => profile);
    observedThreat = makeEliteThreat(game.screen);

    if (updateDex) updateDex(game);
    else updateDex = setupDexView(game);
    shinyTradePanel.update(game);
    $("#open-dex-view").disabled = false;
    $("#open-trade-view").disabled = false;
    $("#open-legends").disabled = false;

    const floorSelect = $("#sim-start");
    const selectedFloor = floorSelect.value;
    floorSelect.replaceChildren(floorSelect.options[0]);
    for (const floor of unlockedExpeditionStarts(game.undergroundBest).slice(1)) {
      addOption(floorSelect, `${floor}층`, floor);
    }
    if ([...floorSelect.options].some(({value}) => value === selectedFloor)) floorSelect.value = selectedFloor;

    if (activeGuideTab === "current" || activeGuideTab === "boss") {
      const nextMode = activeGuideTab === "boss" ? (typeof bossAnalysisMode === "function" ? bossAnalysisMode() : null) : game.screen?.mode ?? null;
      if (changed) {
        mode = nextMode;
        $("#main").hidden = false;
        // Keep the player's requested expedition plan (and in-flight calculation)
        // intact while they fill or dispatch the recommended teams.
        if (sameTab && previousMode === "expedition" && mode === "expedition" && expeditionAutoArmed) {
          renderExpeditionStatus();
          renderExpeditionPreview(next.expeditionPreview);
          renderEventRules();
        } else if (simulationContinuesAcrossRefresh({sameTab, worker: simulationWorker, previousBattleKey,
            nextBattleKey: next.battleKey, previousMode, nextMode,
            previousTargetKey: battleTargetKeyFor(previousScreen, previousMode),
            nextTargetKey: battleTargetKeyFor(game.screen, nextMode)})) {
          renderExpeditionStatus();
          renderExpeditionPreview(mode === "expedition" ? next.expeditionPreview : null);
          renderAdventureRewards(next.adventureRewards);
          renderEventRules();
          renderFriendLendSummary();
        } else if (typeof keepFrozenSimulationResult === "function" &&
            keepFrozenSimulationResult({sameTab, mode: nextMode, battleKey: game.battleKey ?? next.battleKey,
              targetKey: battleTargetKeyFor(game.screen, nextMode)})) {
          renderExpeditionStatus();
          renderExpeditionPreview(mode === "expedition" ? next.expeditionPreview : null);
          renderAdventureRewards(next.adventureRewards);
          renderEventRules();
          renderFriendLendSummary();
        } else {
          render();
        }
      } else if (mode !== nextMode) {
        mode = nextMode;
        render();
      } else {
        renderExpeditionStatus();
        renderExpeditionPreview(mode === "expedition" ? next.expeditionPreview : null);
        renderAdventureRewards(next.adventureRewards);
        renderFriendLendSummary();
      }
    } else if (activeGuideTab === "legends") {
      $("#main").hidden = false;
      renderLegendHistory();
    } else if (activeGuideTab === "typerank") {
      // v0.5.16: 타입 랭킹은 게임 연결·#main과 무관하게 항상 보이는 탭이다(패널은 #main 밖).
    } else if (activeGuideTab === "guides") {
      // 공략 게시판 탭도 #main과 무관하다(패널은 #main 밖, iframe 웹뷰는 사이트가 스스로 그린다).
    } else {
      $("#main").hidden = false;
      if (activeGuideTab === "dex" || activeGuideTab === "trade") {
        if (updateDex?.show) updateDex.show(activeGuideTab === "trade");
        if (activeGuideTab === "trade") shinyTradePanel.update(game);
      }
    }
    if (typeof onExpeditionSnapshotChange === "function") onExpeditionSnapshotChange();
    return true;
  } catch {
    disconnectGame("게임 데이터를 읽지 못했어요. 게임 탭을 새로고침해 주세요.");
    return false;
  }
}

async function refreshGame(force = false) {
  if (refreshPending) {
    await refreshPending;
    if (!force) return Boolean(game);
    if (refreshPending) return refreshGame(force);
  }
  refreshPending = readGame(force);
  try {
    return await refreshPending;
  } finally {
    refreshPending = null;
  }
}

async function simulateFromGame(growth = false) {
  if (mode === "expedition" && expeditionTab() === "current") {
    if (expeditionCurrentWorker) {
      cancelExpeditionCurrent();
      renderExpeditionCurrent();
      return;
    }
    if (manualSimulationRequest) return;
    manualSimulationRequest = true;
    try {
      if (await refreshGame(true)) startExpeditionCurrent();
    } finally {
      manualSimulationRequest = false;
    }
    return;
  }
  if (simulationWorker) {
    if (expeditionBackgroundRun && !expeditionRunVisible()) return;
    if (mode === "expedition") expeditionAutoArmed = false;
    return clearSimulation();
  }
  if (manualSimulationRequest) return;
  const requestedMode = mode;
  manualSimulationRequest = true;
  try {
    // Do not mix a previous tab's boss context with a new calculation.
    if (await refreshGame(true) && mode === requestedMode && !simulationWorker) startSimulation(false);
  } finally {
    manualSimulationRequest = false;
  }
}

/* ---------- tabs / contexts ---------- */
// The simulator block (#sim-context-head + #simulation) is shared by the 현재 화면 and
// 보스 분석 tabs: it moves into the active tab's host so each tab shows only its own
// context and never leaks another activity's controls into the other four tabs.
function placeSimulationHost(tab = activeGuideTab) {
  const host = document.getElementById(tab === "boss" ? "boss-sim-host" : "current-sim-host");
  if (!host) return;
  for (const id of ["sim-context-head", "simulation"]) {
    const node = document.getElementById(id);
    if (node && node.parentElement !== host) host.append(node);
  }
}
placeSimulationHost();

/* ---------- 공략 게시판 탭 (Chrome 웹뷰 / Safari 내장 공략) ---------- */
// 크롬 확장은 사이트 공략 게시판을 iframe 웹뷰로 띄운다 — 사이트는 content/guide-board.json을
// 런타임에 읽으므로 새 공략 카드가 확장 업데이트 없이 따라온다.
// Safari 유저스크립트는 외부 iframe 대신 내장 공략을 자체 렌더링한다.
const GUIDES_BOARD_URL = "https://lppresident.github.io/pokecatch-extension/guides/";
const guidesWebviewSupported = typeof chrome !== "undefined" && typeof chrome?.tabs?.create === "function";

function openGuidesBoard() {
  if (guidesWebviewSupported) chrome.tabs.create({url: GUIDES_BOARD_URL});
  else window.open(GUIDES_BOARD_URL, "_blank", "noopener");
}

// 탭을 처음 열 때 한 번만 iframe을 만든다(팝업을 열 때마다 매번 사이트를 불러오지 않게).
function loadGuidesWebview() {
  const host = document.getElementById("guides-webview-host");
  if (!guidesWebviewSupported) {
    if (typeof mountNativeGuide === "function") mountNativeGuide(host);
    return;
  }
  if (!host || host.querySelector("#guides-webview-frame")) return;
  const frame = document.createElement("iframe");
  frame.id = "guides-webview-frame";
  frame.className = "gv-frame";
  frame.src = GUIDES_BOARD_URL;
  frame.title = "포케캐치 공략 게시판";
  frame.loading = "lazy";
  frame.referrerPolicy = "no-referrer";
  host.append(frame);
  host.dataset.guidesWebview = "loaded";
}

function initGuidesTab() {
  document.getElementById("open-guides-site")?.addEventListener("click", openGuidesBoard);

}
initGuidesTab();

function syncGuideContext(tab) {
  placeSimulationHost(tab);
  placeDaycarePanel(tab);
  if (tab === "current" || tab === "boss") {
    void (async () => {
      const ok = await refreshGame(true);
      if (!ok || activeGuideTab !== tab) return;
      const nextMode = tab === "boss" ? (typeof bossAnalysisMode === "function" ? bossAnalysisMode() : null) : game?.screen?.mode ?? null;
      if (mode !== nextMode) mode = nextMode;
      render();
    })();
    return;
  }
  if (tab === "dex" || tab === "trade") {
    if (game) {
      if (updateDex) updateDex(game);
      if (updateDex?.show) updateDex.show(tab === "trade");
      if (tab === "trade") shinyTradePanel.update(game);
    }
    void refreshGame(true).then(() => {
      if (activeGuideTab === tab && updateDex?.show) {
        updateDex.show(tab === "trade");
        if (tab === "trade") shinyTradePanel.update(game);
      }
    });
    return;
  }
  if (tab === "legends") {
    void refreshGame(true).then(() => {
      if (activeGuideTab === "legends" && game) renderLegendHistory();
    });
  }
  if (tab === "typerank") {
    // v0.5.16: 랭킹 탭은 게임 데이터를 읽지 않는다(정적 데이터로 이미 렌더링됨).
    return;
  }
  if (tab === "guides") {
    // 공략 게시판 탭은 게임 데이터를 읽지 않고, 처음 열 때 웹뷰 iframe을 만든다.
    loadGuidesWebview();
    return;
  }
  if (tab === "meter") {
    void refreshGame(true).then(() => {
      if (activeGuideTab === "meter") refreshDaycareXp({force: true});
    });
  }
}

onGuideTabChange((tab, previous) => {
  placeSimulationHost(tab);
  refreshCalculationNotice();
  if (guideTabHooksReady()) {
    if (tab !== "current" && tab !== "boss" && previous === "boss") {
      // Leaving the boss analysis tab keeps the selection; the current screen
      // resumes its own live context on return.
    }
    syncGuideContext(tab);
  }
});

for (const button of document.querySelectorAll("#guide-tabs [data-guide-tab]")) {
  button.addEventListener("click", () => {
    if (button.disabled) return;
    if (button.dataset.guideTab === activeGuideTab) return;
    setGuideTab(button.dataset.guideTab);
  });
}

for (const [key, theme] of Object.entries(themes)) addOption($("#theme"), theme.name, key);
$("#expedition-preview").addEventListener("toggle", () => {
  renderExpeditionPreview(mode === "expedition" ? game?.expeditionPreview : null);
  if ($("#expedition-preview").open) void refreshGame(true);
});
$("#exp-objective").addEventListener("change", resetSimulation);
$("#exp-keep-bays").addEventListener("change", resetSimulation);
$("#simulate").addEventListener("click", () => simulateFromGame(false));
$("#sim-exp-cache-clear")?.addEventListener("click", () => {
  if (typeof clearExpeditionCache === "function") clearExpeditionCache({recalculate: true});
});
for (const tab of document.querySelectorAll("#exp-view-tabs [data-exp-view]")) {
  tab.addEventListener("click", () => {
    if (mode === "expedition") setExpeditionView(tab.dataset.expView);
  });
}
$("#exp-advanced-settings-open")?.addEventListener("click", () => {
  $("#exp-exclude-shortcut")?.click();
});
$("#sim-start").addEventListener("change", resetSimulation);
$("#sim-opponent-tier").addEventListener("change", ({target}) => {
  setOpponentTierOverride(target.value);
  const hadComparison = simulationWorker || optimizationResults.size > 0;
  resetSimulation();
  if (hadComparison) void simulateFromGame();
});
bindSimulationFilters();
bindExpeditionThemeExclusions();
bindRankProjectionPanel();
bindFixedSimulator();
let daycareInputRefresh;
$("#daycare-adventure-xp")?.addEventListener("input", () => {
  trainingXpEdited = true;
  clearTimeout(daycareInputRefresh);
  daycareInputRefresh = setTimeout(() => refreshDaycareXp({force: true}), 200);
});

$("#daycare-adventure-xp")?.addEventListener("blur", ({target}) => {
  if (!target.value.trim()) target.value = String(daycareDefaultAdventureXpMan);
});

function reportInlineRun(ok, detail = "") {
  if (inlineRunToken && attachedGameTab !== null) {
    void chrome.tabs.sendMessage(attachedGameTab,
      {type: "pkc-inline-calc-finished", token: inlineRunToken, ok, detail}, {frameId: 0}).catch(() => {});
  }
}

function reportInlineProgress(stage, fraction, seconds) {
  if (!inlineRunToken || attachedGameTab === null) return;
  void chrome.tabs.sendMessage(attachedGameTab, {
    type: "pkc-inline-calc-progress", token: inlineRunToken, stage, fraction, seconds,
  }, {frameId: 0}).catch(() => {});
}

async function runInlineCalculation() {
  try {
    const ticket = await chrome.runtime.sendMessage({type: "pkc-inline-calc-claim", token: inlineRunToken});
    if (!ticket?.key) return reportInlineRun(false, "계산 연결이 끊겼어요. 다시 눌러 주세요.");
    inlineDailyRegion = ticket.dailyRegion;
    if (!await refreshGame(true) || inlineCalculationKey(game?.screen) !== ticket.key ||
        !optimizationModes.includes(mode)) {
      return reportInlineRun(false, "계산할 보스나 지하통로 화면이 바뀌었어요.");
    }
    const farm = mode === "farm";
    if (!farm) saveSimSettings({generalTrials: ticket.trials === 500 ? 500 : 100});
    syncSimSettingsUi();
    if (mode === "daily-raid" && game.screen.offersOpen && !game.screen.availableHelpers.length) {
      return reportInlineRun(false, "동료 후보의 포켓몬 목록을 아직 읽지 못했어요. 목록이 표시되면 다시 눌러 주세요.");
    }
    startSimulation(false, farm ? "analysis" : null);
    if (!simulationWorker) reportInlineRun(false, $(farm ? "#farm-analysis-status" : "#sim-status").textContent);
  } catch {
    reportInlineRun(false, "팀 추천을 시작하지 못했어요.");
  }
}

if (inlineRunToken) {
  void runInlineCalculation();
} else {
  void refreshGame();
  setInterval(() => {
    if (!document.hidden) {
      tickExpeditionReturnTimes();
      void refreshGame();
    }
  }, 1500);
}
