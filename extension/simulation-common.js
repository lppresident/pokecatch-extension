"use strict";

// One registry for panel eligibility, modes, labels and the worker protocol.
// Distinct combat engines still keep their own mechanics.
const simulationModes = Object.freeze({
  farm:{title:"모험", eligibility:"farmEligible", compare:"팀·개체 비교"},
  expedition:{title:"지하탐험", eligibility:"expedition", compare:"편성·시작 층 추천"},
  capture:{title:"일반 포획 레이드", eligibility:"captureEligible", compare:"팀·개체 비교", raid:true},
  elite:{title:"엘리트", eligibility:"elite", compare:"팀·개체 비교", raid:true},
  "elite-league":{title:"엘리트 리그", eligibility:"eliteLeague", compare:"리그 추천팀 계산"},
  "daily-raid":{title:"오늘의 레이드", eligibility:"eventEligible", compare:"내 팀·동료 추천", event:true, raid:true},
  bloc:{title:"포록 보스", eligibility:"eventEligible", compare:"추천팀 계산", event:true},
  candy:{title:"사탕공장", eligibility:"eventEligible", compare:"추천팀 계산", event:true},
  tower:{title:"배틀타워", eligibility:"tower", compare:"전체 포켓몬으로 예상 층수 계산"},
});
const optimizationModes = Object.keys(simulationModes);
const dailyEventModes = optimizationModes.filter(mode => simulationModes[mode].event);
const raidSimulationModes = optimizationModes.filter(mode => simulationModes[mode].raid);
const finalSimulationTrials = 100;
const directProjectionTrials = 20000;
function simulatorEligibility(mode) { return simulationModes[mode]?.eligibility ?? mode; }
function simulatorTrials(kind, requested) {
  // Farming has its own sample-time control. Battle modes share the selected
  // validation count and retain short samples during candidate search.
  const count = Number(requested);
  if (["elite-rank-five-custom", "elite-rank-five-fill", "lineup-exact", "lineup-fill"].includes(kind)) {
    return [100,200,300,400,500,2000,5000,10000,20000].includes(count) ? count : directProjectionTrials;
  }
  return [100,200,300,400,500].includes(count) ? count : finalSimulationTrials;
}

// v0.5.0 review #4: one normalized opponent input snapshot shared by team comparison,
// direct virtual lineup and empty-slot search. `stage` is the explicitly chosen stage
// (1-5 elite tier, 6 shiny V / shiny Mega capture, 7 normal Mega capture); when it is
// omitted the stage is derived from the raw screen/threat. The returned
// modeKind/threat.tier/screen.chroma are exactly what raidBenchmarksTask consumes,
// including the HP/ATK/DEF/SpA/SpD boss multipliers derived from them.
function raidOpponentSnapshot({kind = "elite", threat = null, screen = null, stage = null} = {}) {
  const baseThreat = {...(threat ?? {})};
  const baseScreen = {...(screen ?? {})};
  const legendaryMega = Boolean(baseScreen.legendaryMega);
  const worldBoss = Boolean(baseScreen.worldBoss);
  let requested = Number(stage);
  if (!Number.isInteger(requested) || requested < 1 || requested > 7) requested = null;
  if (requested === null) {
    const rawTier = Number(baseThreat.tier);
    const screenTier = Number(baseScreen.tier);
    requested = worldBoss
      // v0.6.40: the world boss also opens Arceus elite I~V (1~5) and the chroma capture (6).
      // Only the normal Lv.100 capture fight (stage 7) is the single-type battle.
      ? kind === "elite"
        ? (baseScreen.chroma ? 6 : rawTier >= 1 && rawTier <= 5 ? rawTier : screenTier >= 1 && screenTier <= 5 ? screenTier : null)
        : (baseScreen.chroma ? 6 : 7)
      : kind === "capture" && legendaryMega ? (baseScreen.chroma ? 6 : 7)
      : kind === "elite" ? (baseScreen.chroma ? 6 : rawTier >= 1 && rawTier <= 5 ? rawTier : null)
      : null;
  }
  if (requested === null) return {kind, stage: null, threat: baseThreat, screen: baseScreen};
  if (worldBoss) {
    const mode = requested === 7 ? "capture" : "elite";
    const tier = requested === 7 ? null : Math.min(requested, 5);
    const normalized = {...baseScreen, mode, tier, chroma: requested === 6 ? baseScreen.chroma || 2 : null};
    if (baseScreen.mode !== mode) {
      delete normalized.types;
      delete normalized.moves;
    }
    const rebuilt = typeof makeEliteThreat === "function" ? makeEliteThreat(normalized) : null;
    const nextThreat = {...(rebuilt ?? baseThreat), tier};
    if (mode === "capture") {
      for (const key of ["trio", "phases", "rages"]) delete nextThreat[key];
      if (nextThreat.target?.types) nextThreat.foeTypes = nextThreat.target.types;
      if (!rebuilt && baseScreen.mode !== mode) nextThreat.rage = null;
    }
    return {kind: mode, stage: requested, threat: nextThreat, screen: normalized};
  }
  if (requested <= 5) return {kind: "elite", stage: requested,
    threat: {...baseThreat, tier: requested}, screen: {...baseScreen, chroma: null}};
  if (requested === 6) return {kind: legendaryMega ? "capture" : "elite", stage: 6,
    threat: {...baseThreat, tier: 5}, screen: {...baseScreen, chroma: baseScreen.chroma || 2}};
  // Stage 7: normal Mega capture (rank I). The Arceus world boss is handled above.
  return {kind: legendaryMega ? "capture" : kind, stage: 7,
    threat: {...baseThreat, tier: legendaryMega ? 1 : baseThreat.tier}, screen: {...baseScreen, chroma: null}};
}
