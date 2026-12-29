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
let game;
let candidates;
let mode;
let observedThreat;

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

function renderLegendHistory() {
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
  $("#results").append(article);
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
    mode === "capture" && screen?.legendaryMega ? "승리당 볼 1개 · 포획 확률 1%" :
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
  if (typeof showingGrowth === "function" && showingGrowth()) return false;
  if (typeof rankFiveForecast === "function" && rankFiveForecast()) return false;
  return true;
}

// v0.4.58: collected friend-lent Pokémon (live picker / friends list + saved copies).
// Lists friend name, rank, shiny, level, cooldown state and friendship loot bonus.
// v0.4.59: the list sits inside a <details> folded by default; the <summary> shows the
// usable/total count and the best friendship loot bonus. The user's expand choice is
// kept in friendLendOpen so the next render() does not snap it shut.
let friendLendOpen = false;
// v0.4.62 (local): keep friend-lent copies out of simulation/recommendation pools.
const friendLendExcludePreference = "pokecatch-guide.exclude-friend-lend";
let friendLendExcluded = false;
try { friendLendExcluded = typeof localStorage !== "undefined" && localStorage.getItem(friendLendExcludePreference) === "true"; } catch {}
function isFriendLendExcluded() { return friendLendExcluded; }
function syncFriendLendExclusionUi() {
  const box = $("#candidate-exclude-friend");
  if (box) box.checked = friendLendExcluded;
}
function setFriendLendExcluded(flag) {
  friendLendExcluded = Boolean(flag);
  try {
    if (typeof localStorage !== "undefined") localStorage.setItem(friendLendExcludePreference, friendLendExcluded ? "true" : "false");
  } catch {}
  syncFriendLendExclusionUi();
  renderFriendLendSummary();
  if (game) resetSimulation();
}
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
  if (!lend || !modeUsesFriendLend() || (mode === "expedition" && typeof expeditionTab === "function" && !showingGrowth() && expeditionTab() === "current")) { section.hidden = true; return; }
  section.hidden = false;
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
    const label = modeNames[mode];
    if (!label) return "사용 가능";
    return usableForMode(copy) ? `${label} 대여 가능` : `${label}에는 사용 불가`;
  };
  const details = document.createElement("details");
  details.id = "friend-lend-details";
  details.open = friendLendOpen;
  details.addEventListener("toggle", () => { friendLendOpen = details.open; });
  const summary = document.createElement("summary");
  summary.id = "friend-lend-toggle";
  const usableCount = copies.filter((copy) => usableForMode(copy)).length;
  const maxLoot = copies.reduce((best, copy) => Math.max(best, Number(copy.loot) || 0), 0);
  summary.textContent = `친구 대여 후보 · 사용 가능 ${usableCount} / 전체 ${copies.length}마리` +
    (maxLoot > 0 ? ` · 전리품 +${Math.round(maxLoot * 100)}%` : "");
  if (isFriendLendExcluded()) summary.textContent = `친구 대여 후보 · 제외 중 (전체 ${copies.length}마리)`;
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
    const rank = copy.rank ? ` · 랭크 ${["", "I", "II", "III", "IV", "V"][copy.rank]}` : "";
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
  // The toggle sits beside <summary> (not inside it), so pressing it never opens/closes <details>.
  const excludeToggle = document.createElement("button");
  excludeToggle.type = "button";
  excludeToggle.id = "friend-lend-exclude-toggle";
  excludeToggle.className = "friend-lend-exclude-toggle";
  excludeToggle.setAttribute("aria-pressed", String(isFriendLendExcluded()));
  excludeToggle.textContent = isFriendLendExcluded() ? "친구 다시 포함" : "친구 제안 제외";
  excludeToggle.addEventListener("click", () => setFriendLendExcluded(!isFriendLendExcluded()));
  section.append(excludeToggle);
}

function render() {
  updateInGameSettingsForMode(mode, optimizationModes);
  const expedition = mode === "expedition";
  renderFixedSimulator();
  $("#status").textContent = "";
  renderExpeditionStatus();
  const raid = ["elite", "capture", "daily-raid"].includes(mode);
  const modeHeading = $("#mode-heading");
  modeHeading.hidden = !expedition && !raid && mode !== "tower" && mode !== "farm" && mode !== "elite-league" && !dailyEventModes.includes(mode);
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
    } else target.textContent = "게임에서 보스 상세 또는 팀 편성 화면을 열어 주세요.";
  }
  $("#open-legends").setAttribute("aria-pressed", mode === "legends");
  $("#results").replaceChildren();
  resetSimulation();
  if (expedition) restoreExpeditionSnapshot();
  if (expedition && typeof maybeAutoStartExpeditionCurrent === "function") maybeAutoStartExpeditionCurrent();
  renderExpeditionPreview(expedition ? game.expeditionPreview : null);
  renderAdventureRewards(game.adventureRewards);
  renderEventRules();
  renderFriendLendSummary();

  if (mode === "legends") return renderLegendHistory();
  if (fixedSimulationActive && !fixedBoss) return message("고정할 보스를 선택해 주세요.");
  if (mode === "bloc" && gameData.dex[game.screen.target]) {
    const tastes = {atk: "공격", def: "방어", spa: "특수공격", spd: "특수방어", spe: "스피드"};
    const taste = tastes[game.screen.taste];
    message(`${gameData.dex[game.screen.target].name} · ${taste ? `보스 ${taste} +20%` : "모든 색 포록"} · 10마리`);
  }
  if (mode === "candy" && gameData.types[game.screen.type]) {
    message(`오늘의 타입 ${gameData.types[game.screen.type]} · ${game.screen.from}층 출발 · 6마리`);
  }
  if (game.screen?.worldBoss) message("아르세우스 · 보스를 쓰러뜨릴 때마다 포획 기회 · 볼당 1%");
  if (mode === "tower" || mode === "farm" || mode === "elite-league" || dailyEventModes.includes(mode)) return;
  if (mode === "raid-lobby") return message("게임의 이벤트에서 오늘의 레이드, 포록 보스 또는 사탕공장을 열어 주세요.");
  if (!expedition && !raid) return message("게임에서 배틀타워, 지하탐험, 엘리트 또는 포획 레이드 화면을 열어 주세요.");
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

function disconnectGame(message) {
  expeditionAutoArmed = false;
  frozenExpedition = null;
  shinyTradePanel.update(null);
  if (game) resetSimulation();
  game = null;
  gameTab = null;
  savedRaid = null;
  renderSavedRaid();
  $("#status").textContent = message;
  $("#main").hidden = true;
  showGuideView("game");
  $("#open-dex-view").disabled = true;
  $("#open-trade-view").disabled = true;
  $("#open-legends").disabled = true;
  syncFarmMeter(null);
  renderExpeditionStatus();
  renderExpeditionPreview(null);
  renderAdventureRewards(null);
  megaRotation.render(null);
  const friendLendSummary = $("#friend-lend-summary");
  if (friendLendSummary) { friendLendSummary.hidden = true; friendLendSummary.replaceChildren(); }
}

// Every chapter in a regular league uses the same full-run simulation context.
const farmLeagueStarts = Object.fromEntries(Object.values(farmData.leagues).flatMap(chapters =>
  chapters.map(chapter => [chapter, chapters[0]])));

// A running calculation only stops when the fight it simulates changes. Incidental
// refresh noise (friend-lend cache writes, throw counters, trade view, a transient
// re-read) must not tear down the worker and its button mid-run.
function simulationContinuesAcrossRefresh({sameTab, worker, previousBattleKey, nextBattleKey, previousMode, nextMode}) {
  return Boolean(sameTab && worker && previousBattleKey != null && previousBattleKey === nextBattleKey &&
    previousMode === nextMode);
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
        farmLeagueStarts, adventureItemData, megaRotation.enabled(), false, fixedSimulationScreen(), false, !$("#dex-view").hidden],
    });
    const next = result?.result;
    if (!next || next.error) {
      disconnectGame(next?.error ? next.error + " 포케캐치 게임 페이지를 새로고침해 주세요."
        : "게임 데이터를 찾지 못했어요. 포케캐치 게임 페이지를 새로고침해 주세요.");
      return false;
    }
    syncFarmMeter(tab);
    megaRotation.render(next.megaRotation);
    if (next.unchanged) {
      game.expeditionPreview = next.expeditionPreview;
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
      return true;
    }
    const previousMode = mode;
    const previousBattleKey = game?.battleKey;
    const changed = !sameTab || next.contextKey !== game?.contextKey;
    if (!sameTab) { savedRaid = null; expeditionAutoArmed = false; frozenExpedition = null; }
    gameTab = tab;
    if (!sameTab) void loadSavedRaid(tab);
    if (next.screen?.mode === "daily-raid") {
      next.dailyOffers = next.screen.offersOpen ? next.screen.availableHelpers : changed ? null : game?.dailyOffers;
    }
    game = next;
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
    if (changed) {
      if (!sameTab || mode !== "legends") mode = fixedSimulationActive && !fixedBoss ? null : game.screen?.mode;
      $("#main").hidden = false;
      // Keep the player's requested expedition plan (and in-flight calculation)
      // intact while they fill or dispatch the recommended teams.
      if (sameTab && previousMode === "expedition" && mode === "expedition" && expeditionAutoArmed && !showingGrowth()) {
        renderExpeditionStatus();
        renderExpeditionPreview(next.expeditionPreview);
        renderEventRules();
      } else if (simulationContinuesAcrossRefresh({sameTab, worker: simulationWorker, previousBattleKey,
          nextBattleKey: next.battleKey, previousMode, nextMode: mode})) {
        // Only incidental data changed while the same boss calculation is running.
        renderExpeditionStatus();
        renderExpeditionPreview(mode === "expedition" ? next.expeditionPreview : null);
        renderAdventureRewards(next.adventureRewards);
        renderEventRules();
        renderFriendLendSummary();
      } else {
        render();
      }
    } else {
      renderExpeditionStatus();
      renderExpeditionPreview(mode === "expedition" ? next.expeditionPreview : null);
      renderAdventureRewards(next.adventureRewards);
      if (force && mode === "legends") {
        $("#results").replaceChildren();
        renderLegendHistory();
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
  if (!growth && mode === "expedition" && typeof expeditionTab === "function" && expeditionTab() === "current" &&
      !showingGrowth() && !rankFiveForecast()) {
    if (expeditionCurrentWorker) {
      cancelExpeditionCurrent();
      renderExpeditionCurrent();
      return;
    }
    if (manualSimulationRequest) return;
    manualSimulationRequest = true;
    try {
      if (await refreshGame(true) && mode === "expedition" && expeditionTab() === "current" &&
          !showingGrowth() && !rankFiveForecast() && !expeditionCurrentWorker) startExpeditionCurrent();
    } finally {
      manualSimulationRequest = false;
    }
    return;
  }
  if (simulationWorker) {
    if (mode === "expedition") expeditionAutoArmed = false;
    return clearSimulation();
  }
  if (manualSimulationRequest) return;
  const requestedMode = mode;
  const requestedView = activeSimulationView();
  manualSimulationRequest = true;
  try {
    if (await refreshGame(true) && mode === requestedMode && activeSimulationView() === requestedView &&
        showingGrowth() === growth && !simulationWorker) startSimulation(growth);
  } finally {
    manualSimulationRequest = false;
  }
}

for (const [key, theme] of Object.entries(themes)) addOption($("#theme"), theme.name, key);
$("#open-legends").addEventListener("click", async () => {
  if (!await refreshGame(true)) return;
  const open = mode !== "legends";
  showGuideView(open ? "legends" : "game");
  if (open) {
    mode = "legends";
    render();
  }
});
$("#expedition-preview").addEventListener("toggle", () => {
  renderExpeditionPreview(mode === "expedition" ? game?.expeditionPreview : null);
  if ($("#expedition-preview").open) void refreshGame(true);
});
$("#theme").addEventListener("change", resetSimulation);
$("#exp-objective").addEventListener("change", resetSimulation);
$("#exp-keep-bays").addEventListener("change", resetSimulation);
$("#sim-level-basis").addEventListener("change", ({target}) => setSimulationLevel(target.value === "100"));
$("#simulate").addEventListener("click", () => simulateFromGame(showingGrowth()));
$("#sim-fill-search").addEventListener("click", () => { void simulateFillSearch(); });
for (const tab of document.querySelectorAll("[data-sim-view]")) {
  tab.addEventListener("click", () => activateSimulationControl(tab.dataset.simView));
}
for (const tab of document.querySelectorAll("#exp-view-tabs [data-exp-view]")) {
  tab.addEventListener("click", () => {
    if (mode === "expedition") setExpeditionView(tab.dataset.expView);
  });
}
$("#exp-advanced-settings-open")?.addEventListener("click", () => {
  $("#exp-exclude-shortcut")?.click();
});
$("#growth-recommended").addEventListener("click", () => selectGrowthBasis(false));
$("#growth-current").addEventListener("click", () => selectGrowthBasis(true));
$("#sim-start").addEventListener("change", resetSimulation);
$("#sim-growth-bay").addEventListener("change", resetSimulation);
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
    selectedSimulationView = "team";
    if (!await refreshGame(true) || inlineCalculationKey(game?.screen) !== ticket.key ||
        !optimizationModes.includes(mode)) {
      return reportInlineRun(false, "계산할 보스나 지하통로 화면이 바뀌었어요.");
    }
    const farm = mode === "farm";
    if (canChooseSimulationLevel()) setSimulationLevel(ticket.level100 === true);
    if (!farm) $("#sim-depth").value = ticket.trials === 500 ? "500" : "100";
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
    if (!document.hidden) void refreshGame();
  }, 1500);
}



