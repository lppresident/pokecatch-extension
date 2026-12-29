"use strict";

// v0.5.0: actual-roster auto recommendation policy (design §4.1).
// Automatic recommendations only use owned/lent Pokémon whose rank is known and at
// least I. The exact current team, directly pinned slots and explicitly virtual
// full-dex candidates are evaluated outside this pool. A rank-0 or unknown-rank
// member is never added back automatically to fill a short pool.
const SIM_POLICY_VERSION = 2;
const SIM_MIN_RECOMMEND_RANK = 1;
const SIM_RANK_NAMES = ["0", "I", "II", "III", "IV", "V"];

function simRankKnown(mon) {
  if (!mon) return false;
  if (mon.rankKnown === false) return false;
  const rank = Number(mon.rank);
  return Number.isFinite(rank) && rank >= 0 && rank <= 5;
}

function simRankState(mon) {
  if (!simRankKnown(mon)) return "unknown";
  return Math.floor(Number(mon.rank)) >= SIM_MIN_RECOMMEND_RANK ? "ranked" : "rank0";
}

function simRecommendEligible(mon) {
  return simRankKnown(mon) && Math.floor(Number(mon.rank)) >= SIM_MIN_RECOMMEND_RANK;
}

function simRankLabel(mon) {
  if (!simRankKnown(mon)) return "랭크 미확인";
  const rank = Math.max(0, Math.min(5, Math.floor(Number(mon.rank))));
  return "랭크 " + SIM_RANK_NAMES[rank];
}

// Partition an already eligibility-filtered roster. `pool` is the auto recommendation
// pool; `rank0` and `unknown` only feed the shortage notice.
function simRecommendationPool(roster, {eligibility = null, includeFriendLend = true} = {}) {
  const pool = [];
  const rank0 = [];
  const unknown = [];
  let friendExcluded = 0;
  for (const mon of roster ?? []) {
    if (!mon) continue;
    if (eligibility && !mon[eligibility]) continue;
    if (!includeFriendLend && mon.lent) { friendExcluded++; continue; }
    const state = simRankState(mon);
    if (state === "unknown") unknown.push(mon);
    else if (state === "rank0") rank0.push(mon);
    else pool.push(mon);
  }
  return {pool, rank0, unknown, friendExcluded};
}

function simShortageNote(poolSize, required, {rank0 = 0, unknown = 0} = {}) {
  if (!required || poolSize >= required) return "";
  const missing = required - poolSize;
  const excluded = [];
  if (rank0) excluded.push(`랭크 0 ${rank0}마리`);
  if (unknown) excluded.push(`랭크 미확인 ${unknown}마리`);
  return `현재 출전 가능한 랭크 I 이상 개체가 ${poolSize}마리예요. 현재 편성은 평가할 수 있지만 자동 추천팀을 ${required}마리로 완성하지 못했어요` +
    ` (${missing}자리 부족${excluded.length ? " · 제외: " + excluded.join(", ") : ""}). 랭크 0 개체는 자동으로 추가하지 않아요.`;
}
