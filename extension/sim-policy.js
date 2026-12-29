"use strict";

// v0.5.0: actual-roster auto recommendation policy (design §4.1).
// Automatic recommendations use the configured rank, plus optional verified
// level and IV thresholds for owned Pokémon. Current teams and explicit slots
// are evaluated separately.
const SIM_POLICY_VERSION = 3;
const SIM_MIN_RECOMMEND_RANK = 1;
const SIM_RANK_NAMES = ["0", "I", "II", "III", "IV", "V"];

function simRankKnown(mon) {
  if (!mon) return false;
  if (mon.rankKnown === false || mon.rank == null || mon.rank === "") return false;
  const rank = Number(mon.rank);
  return Number.isFinite(rank) && rank >= 0 && rank <= 5;
}

function simRankState(mon) {
  if (!simRankKnown(mon)) return "unknown";
  return Math.floor(Number(mon.rank)) >= SIM_MIN_RECOMMEND_RANK ? "ranked" : "rank0";
}

function simCandidateRules(settings = typeof simSettings === "undefined" ? {} : simSettings) {
  return {
    minRecommendRank: settings.minRecommendRank ?? SIM_MIN_RECOMMEND_RANK,
    noviceCandidates: settings.noviceCandidates === true,
    noviceMinLevel: settings.noviceMinLevel ?? 100,
    noviceMinIv: settings.noviceMinIv ?? 80,
    // v0.5.6 (issue #76): OFF면 탐색·자동 추천에서 메가·원시폼(profile.mega)과
    // 보유 개체의 메가진화 후보를 제외한다. 캐시 키(candidateRules)에도 함께 들어간다.
    includeMega: settings.includeMega !== false,
  };
}

function simRecommendEligible(mon, rules = simCandidateRules()) {
  if (simRankKnown(mon) && Math.floor(Number(mon.rank)) >= rules.minRecommendRank) return true;
  return Boolean(rules.noviceCandidates && mon && !mon.lent && mon.level >= rules.noviceMinLevel &&
    Number.isFinite(mon.ivPercent) && mon.ivPercent >= rules.noviceMinIv);
}

function simRecommendationRankLabel(rules = simCandidateRules()) {
  const label = `랭크 ${SIM_RANK_NAMES[rules.minRecommendRank]} 이상`;
  return rules.noviceCandidates ? label + ` 또는 Lv.${rules.noviceMinLevel}·개체값 ${rules.noviceMinIv}% 이상` : label;
}

function simCandidateShortageHint(rules = simCandidateRules()) {
  return rules.noviceCandidates ? "최소 랭크·레벨·개체값 조건을 확인해 주세요."
    : "랭크 개체가 부족하면 설정 → 시뮬레이션 → 고급에서 초보자 후보 추가를 켤 수 있어요.";
}

function simRankLabel(mon) {
  if (!simRankKnown(mon)) return "랭크 미확인";
  const rank = Math.max(0, Math.min(5, Math.floor(Number(mon.rank))));
  return "랭크 " + SIM_RANK_NAMES[rank];
}

// Partition an already eligibility-filtered roster. `pool` is the auto recommendation
// pool; `belowMin` and `unknown` only feed the shortage notice.
function simRecommendationPool(roster, {eligibility = null, includeFriendLend = true, rules = simCandidateRules()} = {}) {
  const pool = [];
  const belowMin = [];
  const unknown = [];
  let friendExcluded = 0;
  for (const mon of roster ?? []) {
    if (!mon) continue;
    if (eligibility && !mon[eligibility]) continue;
    if (!includeFriendLend && mon.lent) { friendExcluded++; continue; }
    if (simRecommendEligible(mon, rules)) pool.push(mon);
    else if (!simRankKnown(mon)) unknown.push(mon);
    else belowMin.push(mon);
  }
  return {pool, belowMin, unknown, friendExcluded};
}

function simShortageNote(poolSize, required, {belowMin = 0, unknown = 0, rules = simCandidateRules()} = {}) {
  if (!required || poolSize >= required) return "";
  const missing = required - poolSize;
  const excluded = [];
  if (belowMin) excluded.push(`기준 미달 ${belowMin}마리`);
  if (unknown) excluded.push(`랭크 미확인 ${unknown}마리`);
  return `현재 조건에 맞는 개체가 ${poolSize}마리예요. 현재 편성은 평가할 수 있지만 자동 추천팀을 ${required}마리로 완성하지 못했어요` +
    ` (${missing}자리 부족${excluded.length ? " · 제외: " + excluded.join(", ") : ""}). ${simCandidateShortageHint(rules)}`;
}
