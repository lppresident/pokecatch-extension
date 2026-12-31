"use strict";

// v0.5.0: independent 보스 분석 tab state (design §3.1). Replaces the old
// 화면 연동 / 보스 고정 mode toggle. Selection is stored in simSettings.bossAnalysis
// so another game screen never changes it.
const megaLegendaryBossIds = [71501,71502,73801,73811,73821,73831,73841,77191];
let fixedBossOptions;
let bossAnalysisUpdating = false;
let bossAnalysisQueued = false;
const bossLeagueRegions = {kanto:"관동",johto:"성도",hoenn:"호연",sinnoh:"신오",unova:"하나",kalos:"칼로스"};

function fixedBossList() {
  if (fixedBossOptions) return fixedBossOptions;
  const regions = {kanto:"관동",johto:"성도",hoenn:"호연",sinnoh:"신오",unova:"하나",kalos:"칼로스"};
  return fixedBossOptions = Object.entries(eliteData.zones).flatMap(([id, zone]) => {
    id = Number(id);
    const profile = gameData.dex[id];
    const mega = megaLegendaryBossIds.includes(id);
    const drive = id>=64901 && id<=64904;
    const worldBoss = id===493;
    if (!profile || (!mega && !simulationData.knobs[id] && !drive && !worldBoss)) return [];
    return [{id, label:worldBoss?profile.name+" · 포획전":profile.name, region:zone.region,
      group:worldBoss?"월드보스":mega?"전설 메가 · 원시":regions[zone.region]??"기타", mega, worldBoss}];
  });
}
function fixedBossInfo(id = simSettings.bossAnalysis.target) {
  return fixedBossList().find(entry => entry.id === Number(id));
}
function bossAnalysisState() { return simSettings.bossAnalysis; }
function bossAnalysisActive() { return typeof currentGuideTab === "function" && currentGuideTab() === "boss"; }
function bossKindCapable(info, kind) {
  if (!info) return false;
  if (kind === "capture") return Boolean(info.mega || info.worldBoss);
  // v0.6.40: the Arceus world boss opens elite I~V and the chroma capture after the second shield.
  return true;
}
function bossStageOptions(info, kind) {
  if (!info) return [];
  if (kind === "capture") {
    if (info.worldBoss) return [[7, "포획전"]];
    return [[6, "이로치 포획"], [7, "일반 포획"]];
  }
  if (info.worldBoss) return [[1,"엘리트 I"],[2,"엘리트 II"],[3,"엘리트 III"],[4,"엘리트 IV"],[5,"엘리트 V"],[6,"이로치 V"]];
  return info.mega
    ? [[1,"엘리트 I"],[2,"엘리트 II"],[3,"엘리트 III"],[4,"엘리트 IV"],[5,"엘리트 V"]]
    : [[1,"엘리트 I"],[2,"엘리트 II"],[3,"엘리트 III"],[4,"엘리트 IV"],[5,"엘리트 V"],[6,"이로치 V"]];
}
function normalizeBossStage(state) {
  const info = fixedBossInfo(state.target);
  const options = bossStageOptions(info, state.kind).map(([key]) => key);
  if (!options.length) return state.stage;
  return options.includes(Number(state.stage)) ? Number(state.stage) : (state.kind === "capture" ? options[0] : 5);
}
function bossAnalysisPinnedScreen() {
  if (!bossAnalysisActive()) return null;
  const state = simSettings.bossAnalysis;
  if (state.kind === "elite-league") return null;
  const info = fixedBossInfo(state.target);
  if (!info) return null;
  const stage = normalizeBossStage(state);
  const capture = state.kind === "capture";
  // v0.6.40: world boss elite I~V (stage 1~5) and chroma (6) are elite battles; capture (7) is
  // the single-type Lv.100 capture fight.
  return {mode: capture ? "capture" : "elite", target: info.id, zone: info.id,
    tier: info.worldBoss ? (capture ? null : stage === 6 ? 5 : Math.min(5, stage))
      : capture && stage === 7 ? 1 : Math.min(5, stage),
    chroma: stage === 6 ? 2 : null,
    legendaryMega: info.mega, worldBoss: info.worldBoss, region: info.region, title: info.label};
}
function bossAnalysisMode() {
  if (!bossAnalysisActive()) return null;
  const state = simSettings.bossAnalysis;
  if (state.kind === "elite-league") return "elite-league";
  if (!fixedBossInfo(state.target)) return null;
  return state.kind === "capture" ? "capture" : "elite";
}
function bossAnalysisOpponentTier(forecast = false) {
  if (!bossAnalysisActive()) return null;
  const state = simSettings.bossAnalysis;
  if (state.kind === "elite-league") return null;
  const info = fixedBossInfo(state.target);
  if (!info) return null;
  if (info.worldBoss) return state.kind === "capture" ? 7 : normalizeBossStage(state);
  const stage = normalizeBossStage(state);
  if (state.kind === "capture") return stage === 7 ? 7 : 6;
  return stage;
}
function updateBossAnalysis(patch) {
  const previous = simSettings.bossAnalysis;
  const next = {...previous, ...patch};
  const info = fixedBossInfo(next.target);
  if (patch.kind && info && !bossKindCapable(info, next.kind)) next.target = null;
  // Explicit choices are remembered per challenge type. A temporary fallback
  // for an incompatible boss does not replace the user's preferred stage.
  const preference = next.kind === "capture" ? "captureStage" : "eliteStage";
  if (next.kind !== "elite-league") {
    const fallback = next.kind === "capture" ? 6 : 5;
    const choices = bossStageOptions(fixedBossInfo(next.target), next.kind).map(([key]) => key);
    if (patch.stage !== undefined && choices.includes(Number(patch.stage))) {
      next[preference] = Number(patch.stage);
    }
    if (patch.kind || patch.target !== undefined || patch.stage !== undefined) {
      next.stage = next[preference] ?? (previous.kind === next.kind ? previous.stage : fallback);
      next.stage = normalizeBossStage(next);
    }
  }
  saveSimSettings({bossAnalysis: next});
  renderBossAnalysis();
}
let bossBossQuery = "";
let bossPickerOpen = false;
function bossChoices() {
  return [
    ...fixedBossList().flatMap(boss => ["elite", "capture"].filter(kind => bossKindCapable(boss, kind))
      .map(kind => ({...boss, kind, key: kind + ":" + boss.id,
        label: gameData.dex[boss.id].name + (kind === "capture" ? " · 포획전" : " · 엘리트")}))),
    {id: null, kind: "elite-league", key: "elite-league", label: "엘리트 리그"},
  ];
}
function bossFilteredOptions() {
  const normalize = value => value.normalize("NFKC").toLowerCase().replace(/\s+/g, "").replaceAll("져", "저");
  const phrase = normalize(bossBossQuery);
  return bossChoices().filter(boss => {
    const names = [boss.label, ...(gameData.dex[boss.id]?.aliases ?? [])];
    return names.some(name => normalize(name).includes(phrase));
  }).sort((a, b) => Number(normalize(b.label).startsWith(phrase)) - Number(normalize(a.label).startsWith(phrase))
    || a.label.localeCompare(b.label, "ko"));
}
function setBossPickerOpen(open) {
  bossPickerOpen = open;
  bossBossQuery = "";
  renderBossAnalysis();
}
function chooseBoss(id, kind = simSettings.bossAnalysis.kind) {
  bossPickerOpen = false;
  bossBossQuery = "";
  updateBossAnalysis({kind, target: kind === "elite-league" ? null : Number(id) || null});
  void applyBossAnalysis();
}
function renderBossPicker(matching, current) {
  const picker = document.getElementById("boss-picker-results");
  const query = document.getElementById("fixed-boss-query");
  const toggle = document.getElementById("boss-picker-toggle");
  if (!picker || !query) return;
  const text = bossPickerOpen ? bossBossQuery : current?.label ?? "";
  if (query.value !== text) query.value = text;
  query.setAttribute("aria-expanded", String(bossPickerOpen));
  if (toggle) {
    toggle.setAttribute("aria-expanded", String(bossPickerOpen));
    toggle.textContent = bossPickerOpen ? "닫기" : "⌄";
  }
  picker.hidden = !bossPickerOpen;
  picker.replaceChildren();
  if (!bossPickerOpen) return;
  if (!matching.length) {
    const message = document.createElement("p");
    message.className = "detail";
    message.textContent = "검색 결과가 없어요.";
    picker.append(message);
  }
  for (const boss of matching) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = boss.label;
    button.setAttribute("role", "option");
    button.setAttribute("aria-selected", String(boss.key === current?.key));
    button.addEventListener("click", () => chooseBoss(boss.id, boss.kind));
    button.addEventListener("keydown", event => {
      if (event.key === "Escape") { event.preventDefault(); setBossPickerOpen(false); }
      if (event.key === "ArrowDown") { event.preventDefault(); button.nextElementSibling?.focus(); }
      if (event.key === "ArrowUp") { event.preventDefault(); button.previousElementSibling?.focus(); }
    });
    picker.append(button);
  }
}
// v0.6.40: the game's own recommended 12 species for an elite or legendary Mega boss
// (LegendZones.ELITE_TIPS / MEGA_ZONES[].tips). Shown only in the boss analysis panel.
function renderBossGameTips(current) {
  const note = document.getElementById("fixed-simulator-note");
  if (!note?.parentNode) return;
  let line = document.getElementById("boss-game-tips");
  if (!line) {
    line = document.createElement("p");
    line.id = "boss-game-tips";
    line.className = "detail";
    note.parentNode.insertBefore(line, note.nextSibling);
  }
  const names = current?.id && typeof eliteTipNames === "function" ? eliteTipNames(current.id) : [];
  line.hidden = !names.length;
  line.textContent = names.length ? "게임 추천 12마리: " + names.join(", ") : "";
}
function renderBossAnalysis() {
  const root = document.getElementById("fixed-simulator");
  if (!root) return;
  const state = simSettings.bossAnalysis;
  const kind = document.getElementById("boss-kind");
  if (kind) kind.value = state.kind;
  const league = state.kind === "elite-league";
  const targetControls = document.getElementById("boss-target-controls");
  const leagueControls = document.getElementById("boss-league-controls");
  if (targetControls) targetControls.hidden = false;
  if (leagueControls) leagueControls.hidden = !league;
  const select = document.getElementById("fixed-boss");
  const query = document.getElementById("fixed-boss-query");
  const count = document.getElementById("fixed-boss-count");
  if (!select) return;
  const matching = bossFilteredOptions();
  const option = (value, label) => Object.assign(document.createElement("option"), {value, textContent: label});
  const key = league ? "elite-league" : state.kind + ":" + state.target;
  const current = bossChoices().find(boss => boss.key === key) ?? null;
  select.replaceChildren(option("", "상대 보스 선택"));
  if (current && !matching.some(boss => boss.key === key)) select.append(option(key, current.label));
  for (const boss of matching) select.append(option(boss.key, boss.label));
  select.value = current ? key : "";
  if (count) {
    count.textContent = matching.length + "건";
    count.hidden = !bossPickerOpen;
  }
  renderBossPicker(matching, current);
  renderBossGameTips(current);
  const stageSelect = document.getElementById("fixed-stage");
  const stageRow = document.getElementById("fixed-stage-row");
  if (stageRow) stageRow.hidden = league;
  if (league) {
    const region = document.getElementById("boss-league-region");
    const tier = document.getElementById("boss-league-tier");
    if (region) region.value = state.region;
    if (tier) tier.value = String(state.tier);
    const note = document.getElementById("fixed-simulator-note");
    if (note) note.textContent = "리그 단계를 독립적으로 선택해요. 게임에서 같은 리그·단계의 편성을 열고 있으면 현재 팀도 함께 평가해요.";
    return;
  }
  const stageOptions = bossStageOptions(current, state.kind);
  if (stageSelect) {
    const stage = normalizeBossStage(state);
    stageSelect.replaceChildren();
    for (const [key, label] of stageOptions) stageSelect.append(option(key, label));
    stageSelect.value = String(stage);
  }
  if (stageRow) stageRow.hidden = !current || stageOptions.length <= 1;
  const note = document.getElementById("fixed-simulator-note");
  if (note) {
    note.textContent = !current
      ? (state.kind === "capture" ? "전설 메가·원시 또는 월드보스를 선택해 주세요." : "목록에서 분석할 보스를 선택해 주세요.")
      : current.worldBoss ? (state.kind === "capture" ? "보호막 공격이 아닌 Lv.100 아르세우스 포획전만 계산해요." : "3타입 아르세우스 엘리트 I~V·이로치 V를 계산해요. 보호막 공격은 계산하지 않아요.")
      : current.mega ? "공개된 보스 데이터로 미리 계산해요. 실제 예정 레이드 안내는 아니에요."
      : "게임 화면과 별개로 이 보스의 계산을 유지해요.";
  }
}
async function applyBossAnalysis() {
  renderBossAnalysis();
  if (typeof refreshGame !== "function") return;
  if (bossAnalysisUpdating) { bossAnalysisQueued = true; return; }
  bossAnalysisUpdating = true;
  try {
    do {
      bossAnalysisQueued = false;
      await refreshGame(true);
    } while (bossAnalysisQueued);
  } finally { bossAnalysisUpdating = false; }
}
function bindFixedSimulator() {
  renderBossAnalysis();
  const kind = document.getElementById("boss-kind");
  if (!kind) return;
  kind.addEventListener("change", () => {
    bossPickerOpen = false; bossBossQuery = "";
    updateBossAnalysis({kind: kind.value}); void applyBossAnalysis();
  });
  const query = document.getElementById("fixed-boss-query");
  query?.addEventListener("focus", () => { if (!bossPickerOpen) setBossPickerOpen(true); });
  query?.addEventListener("click", () => { if (!bossPickerOpen) setBossPickerOpen(true); });
  query?.addEventListener("input", () => { bossPickerOpen = true; bossBossQuery = query.value; renderBossAnalysis(); });
  query?.addEventListener("keydown", event => {
    if (event.key === "Escape") { event.preventDefault(); setBossPickerOpen(false); }
    if (event.key === "ArrowDown" && bossPickerOpen) {
      event.preventDefault(); document.getElementById("boss-picker-results")?.querySelector("button")?.focus();
    }
    if (event.key === "Enter" && bossPickerOpen) {
      const first = bossFilteredOptions()[0];
      if (first) { event.preventDefault(); chooseBoss(first.id, first.kind); }
    }
  });
  document.getElementById("boss-picker-toggle")?.addEventListener("click", () => setBossPickerOpen(!bossPickerOpen));
  const select = document.getElementById("fixed-boss");
  select?.addEventListener("change", () => {
    const choice = bossChoices().find(boss => boss.key === select.value);
    if (choice) chooseBoss(choice.id, choice.kind);
  });
  document.getElementById("fixed-stage")?.addEventListener("change", ({target}) => {
    updateBossAnalysis({stage: Number(target.value) || 5});
    void applyBossAnalysis();
  });
  document.getElementById("boss-league-region")?.addEventListener("change", ({target}) => {
    updateBossAnalysis({region: target.value}); void applyBossAnalysis();
  });
  document.getElementById("boss-league-tier")?.addEventListener("change", ({target}) => {
    updateBossAnalysis({tier: Number(target.value) || 5}); void applyBossAnalysis();
  });
}
