"use strict";

// Read the selected Pokémon and balances from the same local save.
function readFarmMeterSnapshot(uid, requireAdventure = false) {
  if (requireAdventure && !document.querySelector("#screen-adventure.active")) {
    return {error: "모험 화면에서 다시 눌러 주세요."};
  }
  if (document.hidden || document.querySelector(".cu-veil")) {
    return {error: "게임 탭으로 돌아가 부재 정산을 마친 뒤 다시 눌러 주세요."};
  }
  const save = JSON.parse(localStorage.getItem("gachamon-save-v1") ?? "null");
  const packed = save?.fmt === 2;
  const roster = packed ? save?.mz?.m : save?.mons;
  if (!Array.isArray(roster)) return {error: "게임 저장을 읽지 못했어요. 잠시 뒤 다시 눌러 주세요."};
  const row = uid == null ? null : roster.find((entry) => (Array.isArray(entry) ? entry[0] : entry?.uid) === uid);
  const [level, xp, extras] = Array.isArray(row) ? [row[2], row[3], row[7]] : [row?.level, row?.xp, row];
  const progress = xp ?? 0;
  const valid = Number.isInteger(level) && level >= 1 && level <= 100 && Number.isSafeInteger(progress) && progress >= 0;
  const stash = save.link?.stash;
  const items = new Map();
  for (const bag of [save.items, stash?.items]) {
    for (const [key, count] of Object.entries(bag ?? {})) {
      if (Number.isSafeInteger(count) && count > 0) items.set(key, (items.get(key) ?? 0) + count);
    }
  }
  const rowsByUid = new Map(roster.filter(Boolean).map((entry) => [Array.isArray(entry) ? entry[0] : entry.uid, entry]));
  const team = (Array.isArray(save.team) ? save.team : []).flatMap((memberUid, slot) => {
    const entry = rowsByUid.get(memberUid);
    if (!entry) return [];
    const [id, memberLevel, info] = Array.isArray(entry) ? [entry[1], entry[2], entry[7]] : [entry.id, entry.level, entry];
    return Number.isInteger(id) && id > 0 && Number.isInteger(memberLevel) && memberLevel >= 1 && memberLevel <= 100
      ? [{id, level: memberLevel, rank: Math.min(5, Math.max(0, Math.floor(Number(info?.rank) || 0))),
        shiny: Boolean(info?.shiny), slot: slot + 1, uid: memberUid, xp: Array.isArray(entry) ? entry[3] ?? 0 : entry.xp ?? 0}] : [];
  });
  const adventure = save.adv;
  const view = document.querySelector("#screen-adventure.active");
  const header = view?.querySelector("#chapter-btn .ac-t");
  const special = Boolean(adventure?.event || adventure?.zone || adventure?.league || adventure?.tower);
  const location = adventure ? {
    chapter: adventure.chapter,
    title: header?.querySelector("b")?.textContent.trim() || "",
    context: special ? header?.querySelector("small")?.textContent.trim() || "" : "",
    place: view?.querySelector("#timeline .tl-node.current")?.title.split(" · ")[0] ||
      adventure.nodes?.[adventure.node]?.name || "",
  } : null;
  const profile = JSON.stringify([save.trainer?.id, save.trainer?.tag, save.trainer?.since]);
  return {mon: valid ? {level, xp: progress, rank: Math.min(5, Math.max(0, Math.floor(Number(extras?.rank) || 0)))} : null,
    money: (Number(save.money) || 0) + (Number(stash?.money) || 0), items: Object.fromEntries(items), profile,
    team, spent: save.stats?.spent ?? {}, location,
    knockouts: Number.isSafeInteger(save.stats?.ko) ? save.stats.ko : null,
    trainingLocation: adventure && !adventure.zone && !adventure.tower && !adventure.event && Number.isInteger(adventure.chapter)
      ? JSON.stringify([adventure.chapter, adventure.league?.reg ?? null, save.link?.to ? (save.link.side === "to" ? "to" : "from") : null, save.link?.to ?? null]) : null,
    unlocked: adventure?.unlocked, xpRegion: save.link?.side === "from" ? save.link.from : null,
    at: Date.now()};
}

function measuredFarmingXp(start, end) {
  if (!end || end.rank !== start.rank || end.level < start.level || end.level > start.level && start.region !== end.region) return null;
  if (start.level === 100) return 0;
  if (![start.xp, end.xp].every((xp) => Number.isSafeInteger(xp) && xp >= 0)) return null;
  const regionMultiplier = teamXpRegions.find(({key}) => key === start.region)?.multiplier;
  if (!regionMultiplier) return null;
  let xp = end.xp - start.xp;
  for (let level = start.level; level < end.level; level++) {
    xp += pokemonXpToNext(level, regionMultiplier, start.rank);
  }
  return xp >= 0 ? xp : null;
}

function measuredTeamXp(start, end) {
  const remaining = new Map(end.team.map((mon) => [mon.uid, mon]));
  const describe = ({id, level, rank, slot, shiny}) => ({id, level, rank, slot, shiny});
  const rows = start.team.map((mon) => {
    const after = remaining.get(mon.uid);
    remaining.delete(mon.uid);
    return {before: describe(mon), after: after ? describe(after) : null,
      xp: after ? measuredFarmingXp({...mon, region: start.region}, {...after, region: end.region}) : null};
  });
  for (const mon of remaining.values()) rows.push({before: null, after: describe(mon), xp: null});
  return rows;
}

function measuredFarmingItems(start, end) {
  const keys = new Set([...Object.keys(start), ...Object.keys(end)]);
  const count = (bag, key) => Object.hasOwn(bag, key) ? bag[key] : 0;
  return [...keys].map((key) => [key, count(end, key) - count(start, key)])
    .filter(([, change]) => change !== 0)
    .sort(([a, first], [b, second]) => Math.abs(second) - Math.abs(first) || a.localeCompare(b));
}

const farmMeterHistoryLimit = 10;

function farmMeterHistory(saved) {
  if (Array.isArray(saved.history)) return saved.history;
  // Older versions kept only the most recent completed measurement.
  return saved.result ? [{...saved.result, id: "previous"}] : [];
}

function farmMeterLocation(place) {
  if (!place) return null;
  const regions = {kanto: "관동", johto: "성도", hoenn: "호연", sinnoh: "신오", unova: "하나", kalos: "칼로스"};
  const route = farmData.routes[place.chapter];
  const map = String(place.place || "").replace(/^Route (\d+)(.*)$/, "$1번도로$2");
  if (place.context) return [place.context, place.title || map].filter(Boolean).join(" · ");
  const chapter = route?.league ? "리그" : route?.name || place.title;
  return [regions[route?.region], chapter, map && map !== chapter ? map : ""].filter(Boolean).join(" · ") || null;
}

async function readFarmMeterTabSnapshot(id, uid = null, requireAdventure = false) {
  const [result] = await chrome.scripting.executeScript({
    target: {tabId: id}, func: readFarmMeterSnapshot, args: [uid, requireAdventure],
  });
  const progress = result?.result;
  if (!progress || progress.error) throw new Error(progress?.error ?? "게임 저장을 읽지 못했어요.");
  const region = progress.xpRegion ?? farmData.routes[progress.unlocked]?.region ?? "kanto";
  return {...progress, region, map: farmMeterLocation(progress.location), mon: progress.mon && {
    ...progress.mon, region,
  }};
}
async function advanceFarmMeter(saved, expectedAt, snapshot) {
  const start = saved.start;
  if (expectedAt !== start?.at) throw new Error("측정 기록이 바뀌었어요. 버튼을 다시 눌러 주세요.");
  if (start) {
    const end = await snapshot(start.uid);
    const elapsed = end.at - start.at;
    if (start.profile !== end.profile) throw new Error("측정을 시작한 저장과 달라요. 같은 저장에서 종료해 주세요.");
    if (elapsed <= 0) throw new Error("측정 시간이 너무 짧아요. 잠시 뒤 다시 눌러 주세요.");
    const lineup = (team) => team?.map(({slot, id, rank, shiny}) => [slot, id, rank, shiny]);
    const publicTeam = (team) => team?.map(({uid, xp, ...mon}) => mon) ?? null;
    const result = {id: String(start.at), name: start.name ?? "모험 팀 XP·재화", elapsed, endedAt: end.at,
      map: start.map ?? null, endMap: end.map, team: publicTeam(start.team),
      endTeam: start.team && JSON.stringify(lineup(start.team)) !== JSON.stringify(lineup(end.team)) ? publicTeam(end.team) : null,
      xp: start.mon ? measuredFarmingXp(start.mon, end.mon) : null,
      startLevel: start.mon?.level ?? null, endLevel: end.mon?.level ?? null,
      money: end.money - start.money, items: measuredFarmingItems(start.items, end.items)};
    if (start.trackTeamXp) result.teamXp = measuredTeamXp(start, end);
    if (start.trainingLocation && start.trainingLocation === end.trainingLocation &&
        Number.isSafeInteger(start.knockouts) && Number.isSafeInteger(end.knockouts) && end.knockouts >= start.knockouts) {
      result.trainingLocation = start.trainingLocation;
      result.knockouts = end.knockouts - start.knockouts;
    }
    result.balances = [start.money, end.money];
    if (start.spent && end.spent) result.goldSpent = measuredFarmingItems(start.spent, end.spent).filter(([, delta]) => delta > 0);
    return {history: [result, ...farmMeterHistory(saved)].slice(0, farmMeterHistoryLimit)};
  }
  const beginning = await snapshot();
  return {history: farmMeterHistory(saved), start: {...beginning, trackTeamXp: true}};
}
