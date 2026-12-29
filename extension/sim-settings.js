"use strict";

// v0.5.0: versioned simulation settings store and one-time migration (design §5).
// Legacy keys are never deleted so an older extension build can still roll back.
const simSettingsStorageKey = "pokecatch-guide.sim-settings.v2";
const simSettingsSchema = 2;
const simLegacyStorageKeys = Object.freeze({
  excludeFriendLend: "pokecatch-guide.exclude-friend-lend",
  candidateFilters: "pokecatch-guide.simulation-filters",
  view: "pokecatch-guide.simulation-view",
  customLineup: "pokecatch-guide.custom-elite-v",
  entriesV1: "pokecatch-guide.saved-entries.v1",
  legacyBossLock: "pokecatch-guide.boss-lock",
  collapsed: "pokecatch-guide.collapsed",
});
const simGeneralTrialChoices = [100, 200, 300, 400, 500];
const simDirectTrialChoices = [500, 2000, 5000, 10000, 20000];
const simFarmHourChoices = [100, 200, 300, 400, 500];
const simSettingsDefaults = Object.freeze({
  schema: simSettingsSchema,
  generalTrials: 500,
  directTrials: 20000,
  farmHours: 100,
  includeFriendLend: true,
  includeMega: true,
  minRecommendRank: 1,
  noviceCandidates: false,
  noviceMinLevel: 100,
  noviceMinIv: 80,
  collapsed: false,
  bossAnalysis: Object.freeze({active: false, kind: "elite", target: null, stage: 5, eliteStage: 5, captureStage: 6, region: "kanto", tier: 5}),
});
const simSettings = loadSimSettings();

function simStorageGet(key) {
  try { return typeof localStorage !== "undefined" ? localStorage.getItem(key) : null; } catch { return null; }
}
function simStorageSet(key, value) {
  try { if (typeof localStorage !== "undefined") localStorage.setItem(key, value); return true; } catch { return false; }
}
function simJson(raw) {
  if (raw == null || raw === "") return null;
  try { return JSON.parse(raw); } catch { return null; }
}
function simChoice(value, choices, fallback) {
  const number = Number(value);
  return choices.includes(number) ? number : fallback;
}
function simInteger(value, min, max, fallback) {
  const number = Number(value);
  return value != null && value !== "" && Number.isInteger(number) && number >= min && number <= max ? number : fallback;
}
function simNormalizeCandidateSettings(settings) {
  return {
    minRecommendRank: simInteger(settings.minRecommendRank, 0, 5, simSettingsDefaults.minRecommendRank),
    noviceCandidates: settings.noviceCandidates === true,
    noviceMinLevel: simInteger(settings.noviceMinLevel, 1, 100, simSettingsDefaults.noviceMinLevel),
    noviceMinIv: simInteger(settings.noviceMinIv, 0, 100, simSettingsDefaults.noviceMinIv),
  };
}
function simBoolean(value, fallback) {
  return typeof value === "boolean" ? value : fallback;
}
function simNormalizeBossAnalysis(value, fallback) {
  const base = {...fallback};
  if (!value || typeof value !== "object") return base;
  const stage = Number(value.stage);
  const tier = Number(value.tier);
  return {
    active: value.active === true,
    kind: ["elite", "capture", "elite-league"].includes(value.kind) ? value.kind : base.kind,
    target: Number.isFinite(Number(value.target)) && Number(value.target) > 0 ? Number(value.target) : null,
    stage: Number.isFinite(stage) && stage >= 1 && stage <= 7 ? Math.floor(stage) : base.stage,
    // Keep last explicitly chosen values separately: temporary unsupported
    // stages (e.g. a mega without shiny V) must not overwrite preferences.
    eliteStage: simChoice(value.eliteStage, [1,2,3,4,5,6],
      value.kind !== "capture" ? simChoice(value.stage, [1,2,3,4,5,6], base.eliteStage) : base.eliteStage),
    captureStage: simChoice(value.captureStage, [6,7],
      value.kind === "capture" ? simChoice(value.stage, [6,7], base.captureStage) : base.captureStage),
    region: typeof value.region === "string" && value.region ? value.region : base.region,
    tier: Number.isFinite(tier) && tier >= 1 && tier <= 5 ? Math.floor(tier) : base.tier,
  };
}
function loadSimSettings() {
  const stored = simJson(simStorageGet(simSettingsStorageKey));
  const base = {...simSettingsDefaults, bossAnalysis: {...simSettingsDefaults.bossAnalysis}};
  const legacyExclude = simStorageGet(simLegacyStorageKeys.excludeFriendLend);
  const legacyView = simStorageGet(simLegacyStorageKeys.view);
  const legacyFilters = simJson(simStorageGet(simLegacyStorageKeys.candidateFilters));
  const legacyCustom = simJson(simStorageGet(simLegacyStorageKeys.customLineup));
  const legacyEntries = simJson(simStorageGet(simLegacyStorageKeys.entriesV1));
  const legacyBoss = simJson(simStorageGet(simLegacyStorageKeys.legacyBossLock));
  const legacyCollapsed = simStorageGet(simLegacyStorageKeys.collapsed);
  if (stored && typeof stored === "object") {
    base.schema = simSettingsSchema;
    Object.assign(base, simNormalizeCandidateSettings(stored));
    base.generalTrials = simChoice(stored.generalTrials, simGeneralTrialChoices, simSettingsDefaults.generalTrials);
    base.directTrials = simChoice(stored.directTrials, simDirectTrialChoices, simSettingsDefaults.directTrials);
    base.farmHours = simChoice(stored.farmHours, simFarmHourChoices, simSettingsDefaults.farmHours);
    base.includeFriendLend = simBoolean(stored.includeFriendLend, legacyExclude === "true" ? false : true);
    // v0.5.6 (issue #76): 메가진화 추천 허용 토글. 없던 저장값은 기본 ON이다.
    base.includeMega = simBoolean(stored.includeMega, true);
    base.collapsed = simBoolean(stored.collapsed, legacyCollapsed === "true");
    base.bossAnalysis = simNormalizeBossAnalysis(stored.bossAnalysis, simSettingsDefaults.bossAnalysis);
    if (stored.migration && typeof stored.migration === "object") base.migration = stored.migration;
    return base;
  }
  // First run after v0.4.118 → schema 2. Convert once; old keys stay for rollback.
  base.includeFriendLend = legacyExclude === "true" ? false : true;
  base.includeMega = true;
  base.collapsed = legacyCollapsed === "true";
  const legacyViewName = legacyView === "growth" ? "team" : legacyView === "rank-five" ? "team" : legacyView === "team" ? "team" : null;
  const draftPreserved = legacyView === "rank-five" || (Array.isArray(legacyCustom) && legacyCustom.some(row => row && row.id));
  base.bossAnalysis = simNormalizeBossAnalysis(legacyBoss, simSettingsDefaults.bossAnalysis);
  base.migration = {
    from: 1,
    migratedAt: Date.now(),
    legacyView: legacyView ?? null,
    view: legacyViewName ?? "team",
    rankFiveDraftPreserved: draftPreserved,
    candidateFiltersIgnored: Boolean(legacyFilters && typeof legacyFilters === "object"),
    candidateFilters: legacyFilters && typeof legacyFilters === "object" ? legacyFilters : null,
    entriesV1Count: Array.isArray(legacyEntries) ? legacyEntries.length : 0,
  };
  return base;
}
function saveSimSettings(patch = {}) {
  Object.assign(simSettings, patch);
  simSettings.includeMega = simSettings.includeMega !== false;
  Object.assign(simSettings, simNormalizeCandidateSettings(simSettings));
  simSettings.schema = simSettingsSchema;
  simSettings.bossAnalysis = simNormalizeBossAnalysis(simSettings.bossAnalysis, simSettingsDefaults.bossAnalysis);
  simStorageSet(simSettingsStorageKey, JSON.stringify(simSettings));
  return simSettings;
}
function simSettingsMigrationNote() {
  const migration = simSettings.migration;
  if (!migration) return "";
  const notes = [];
  if (migration.candidateFiltersIgnored) notes.push("예전 추천 후보 제한은 새 정책(랭크 I 이상)으로 대체됐어요");
  if (migration.legacyView === "growth") notes.push("제거된 육성 비교 보기는 팀 비교로 이동했어요");
  if (migration.rankFiveDraftPreserved) notes.push("예전 가상 편성 초안·저장 엔트리는 보존돼 있어요");
  return notes.length ? "설정을 v2로 변환했어요. " + notes.join(" · ") + "." : "";
}
