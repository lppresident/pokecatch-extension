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
  return !info.worldBoss;
}
function bossStageOptions(info, kind) {
  if (!info) return [];
  if (kind === "capture") {
    if (info.worldBoss) return [[7, "포획전"]];
    return [[6, "이로치 포획"], [7, "일반 포획"]];
  }
  if (info.worldBoss) return [[7, "포획전"]];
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
  return {mode: capture ? "capture" : "elite", target: info.id, zone: info.id,
    tier: info.worldBoss ? null : capture && stage === 7 ? 1 : Math.min(5, stage),
    chroma: !info.worldBoss && stage === 6 ? 2 : null,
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
  if (info.worldBoss) return 7;
  const stage = normalizeBossStage(state);
  if (state.kind === "capture") return stage === 7 ? 7 : 6;
  return stage;
}
function updateBossAnalysis(patch) {
  const next = {...simSettings.bossAnalysis, ...patch};
  if (patch.kind || patch.target !== undefined) {
    next.stage = normalizeBossStage(next);
    const info = fixedBossInfo(next.target);
    if (patch.kind && info && !bossKindCapable(info, next.kind)) next.target = null;
  }
  saveSimSettings({bossAnalysis: next});
  renderBossAnalysis();
}
let bossBossQuery = "";
let bossBossGroup = "";
function bossFilteredOptions(kind) {
  const bosses = fixedBossList().filter(boss => bossKindCapable(boss, kind));
  const normalize = value => value.normalize("NFKC").toLowerCase().replace(/\s+/g, "").replaceAll("져", "저");
  const phrase = normalize(bossBossQuery);
  return bosses.filter(boss => {
    const names = [boss.label, ...(gameData.dex[boss.id].aliases ?? [])];
    return (!bossBossGroup || bossBossGroup === boss.group) && names.some(name => normalize(name).includes(phrase));
  });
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
  if (targetControls) targetControls.hidden = league;
  if (leagueControls) leagueControls.hidden = !league;
  if (league) {
    const region = document.getElementById("boss-league-region");
    const tier = document.getElementById("boss-league-tier");
    if (region) region.value = state.region;
    if (tier) tier.value = String(state.tier);
    const note = document.getElementById("fixed-simulator-note");
    if (note) note.textContent = "리그 단계를 독립적으로 선택해요. 게임에서 같은 리그·단계의 편성을 열고 있으면 현재 팀도 함께 평가해요.";
    return;
  }
  const select = document.getElementById("fixed-boss");
  const query = document.getElementById("fixed-boss-query");
  const category = document.getElementById("fixed-boss-group");
  const count = document.getElementById("fixed-boss-count");
  if (!select) return;
  if (query && query.value !== bossBossQuery) query.value = bossBossQuery;
  const bosses = fixedBossList().filter(boss => bossKindCapable(boss, state.kind));
  const categories = [...new Set(bosses.map(boss => boss.group))];
  if (category) {
    const previous = bossBossGroup;
    category.replaceChildren();
    const all = document.createElement("option");
    all.value = ""; all.textContent = "전체";
    category.append(all);
    for (const label of categories) {
      const option = document.createElement("option");
      option.value = label; option.textContent = label;
      category.append(option);
    }
    category.value = categories.includes(previous) ? previous : "";
    if (!categories.includes(previous)) bossBossGroup = "";
  }
  const matching = bossFilteredOptions(state.kind);
  const option = (value, label) => Object.assign(document.createElement("option"), {value, textContent: label});
  const current = fixedBossInfo(state.target);
  select.replaceChildren(option("", "상대 보스 선택"));
  if (current && bossKindCapable(current, state.kind) && !matching.includes(current)) {
    select.append(option(current.id, current.label + " · 선택 중"));
  }
  for (const label of categories) {
    const entries = matching.filter(boss => boss.group === label);
    if (!entries.length) continue;
    const group = document.createElement("optgroup");
    group.label = label;
    for (const boss of entries) group.append(option(boss.id, boss.label));
    select.append(group);
  }
  select.value = current && bossKindCapable(current, state.kind) ? String(current.id) : "";
  if (count) count.textContent = matching.length ? matching.length + "종" : "검색 결과 없음";
  const stageSelect = document.getElementById("fixed-stage");
  const stageRow = document.getElementById("fixed-stage-row");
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
      : current.worldBoss ? "보호막 공격이 아닌 Lv.100 아르세우스 포획전만 계산해요."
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
  kind.addEventListener("change", () => { updateBossAnalysis({kind: kind.value}); void applyBossAnalysis(); });
  const query = document.getElementById("fixed-boss-query");
  const category = document.getElementById("fixed-boss-group");
  query?.addEventListener("input", () => { bossBossQuery = query.value; renderBossAnalysis(); });
  category?.addEventListener("change", () => { bossBossGroup = category.value; renderBossAnalysis(); });
  const select = document.getElementById("fixed-boss");
  select?.addEventListener("change", () => {
    updateBossAnalysis({target: Number(select.value) || null, stage: 5});
    void applyBossAnalysis();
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
