"use strict";

// Friend & friend-lend rules from the live PokéCatch client (build 3d4b31f6fd, v0.6.311):
// a.CONFIG.FRIENDS, a.FriendGifts and a.FriendLend.
//   LEVELS [1,15,40,80] -> BONUS [1.03,1.06,1.1,1.15] (FriendGifts.bonus: raid statMult)
//                       -> LOOT  [0.03,0.06,0.1,0.15] (FriendLend.lootBonus: underground loot)
//   Underground loot multiplier takes MAX among the lent mons in the team, not the sum.
const friendLendRules = Object.freeze({
  LEVELS: [1, 15, 40, 80], BONUS: [1.03, 1.06, 1.1, 1.15], LOOT: [0.03, 0.06, 0.1, 0.15],
  SHINY_EGG: 0.01, MAX_LENT: 4, RAID_OWN: 2, RAID_LENT: 4, UNDERGROUND_TEAM: 3,
  // a.FriendLend.MAX (qt = 3, game v0.6.401): st() locks every lend of a friend once
  // 3 of that friend's `f:<friendUid>:<monUid>` keys are in S.fl.used today.
  MAX_PER_FRIEND: 3,
});
// a.FriendLend resets day locks at Europe/Paris midnight (08:00 KST).
const friendLendDayKey = (time = Date.now()) => new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit",
}).format(time);
// Live friend-lend roster collected read-only from the game (v0.4.58).
// localStorage["pkcg-friend-lend-v1"] = {v:1, updatedAt, source, offers:[...], friends:{uid:{name,level,levelName,lootHint,points}}}
const friendLendCacheKey = "pkcg-friend-lend-v1";
const friendLendResetMinutes = (time = Date.now()) => {
  const clock = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).format(time).split(":").map(Number);
  return Math.max(0, 24 * 60 - (clock[0] * 60 + clock[1]));
};
function friendLendLevel(points) {
  const value = Math.max(0, Math.floor(Number(points) || 0));
  let level = 0;
  for (const need of friendLendRules.LEVELS) if (value >= need) level++;
  return level;
}
function friendLendBonus(points) {
  const level = friendLendLevel(points);
  return level ? friendLendRules.BONUS[level - 1] : 1;
}
function friendLendLoot(points) {
  const level = friendLendLevel(points);
  return level ? friendLendRules.LOOT[level - 1] : 0;
}
// Game: const fb = Math.max(0, ...team.map(m => FriendLend.lootBonus(m) || 0));
function friendLootBonus(mons) {
  return Math.max(0, ...(Array.isArray(mons) ? mons : []).map((mon) =>
    Number(mon?.lootBonus ?? mon?.friendLoot ?? 0) || 0));
}
// Game: FriendLend.lock(mon) -> null when borrowable ("region" | "used" otherwise).
function friendLendLock(mon, used = {}) {
  if (!mon?.lent) return null;
  if (!mon.regionOk) return "region";
  if (used[mon.uid]) return "used";
  const friendUid = mon.lentFrom ?? mon.lent?.from ?? String(mon.uid ?? "").split(":")[1] ?? "";
  if (friendUid) {
    const prefix = `f:${friendUid}:`;
    const count = Object.keys(used).filter((key) => key.startsWith(prefix)).length;
    if (count >= friendLendRules.MAX_PER_FRIEND) return "used";
  }
  return null;
}
// Game: FriendLend.hereLock(region) -> borrow is blocked until this region's Ligue is won.
function friendHereLock(region, regionDone) {
  return regionDone ? (regionDone(region) ? null : "here") : "here";
}
