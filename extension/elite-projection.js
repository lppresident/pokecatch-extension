"use strict";

// Shared between the panel and worker; synthetic members never overwrite the
// roster or assume the player owns a stone/Pokémon.
const projectionTasteStats = ["atk", "def", "spa", "spd", "spe"];
const projectionTasteLabels = {atk:"공격", def:"방어", spa:"특공", spd:"특방", spe:"스피드"};

function projectionBase(id) {
  const direct = shinyDexData.megaBase[id] ?? dexSpeciesData.formBase[id];
  if (direct) return Number(direct);
  if (id === 90025 || id === 90225) return 25;
  const base = Math.floor(id / 100);
  return id > 721 && base >= 1 && base <= 721 && gameData.dex[base] ? base : Number(id);
}

function projectionIsFinal(id, profile = gameData.dex[id]) {
  return Boolean(profile && (profile.mega || !(shinyTradeData.evolutions[id] ??
    shinyTradeData.evolutions[projectionBase(id)])?.length));
}

function projectionDex(finalOnly = true) {
  return Object.entries(gameData.dex).map(([id, profile]) => ({id:Number(id), profile}))
    .filter(({id, profile}) => !finalOnly || projectionIsFinal(id, profile));
}

function projectionCanShiny(id) {
  return !dexSpeciesData.noShiny.includes(projectionBase(id)) && !shinyTradeData.noShiny.includes(projectionBase(id));
}

function projectionShinyBonus(id, registered) {
  if (!Array.isArray(registered)) return .1;
  const base = projectionBase(id);
  const region = shinyDexData.regionOf[base] ?? shinyDexData.regionOf[id];
  const members = shinyDexData.members[region];
  if (!members?.length) return .1;
  const seen = new Set(registered.map(projectionBase));
  return Math.floor(members.filter(key => seen.has(key)).length * 10 / members.length) * .02;
}

function projectionDefaultUp(id) {
  const stats = gameData.dex[id]?.stats ?? {};
  return Number(stats.spa) > Number(stats.atk) ? "spa" : "atk";
}

function projectionDefaultDown(id, up = projectionDefaultUp(id)) {
  if (up === "atk") return "spa";
  if (up === "spa") return "atk";
  return projectionDefaultUp(id) === "atk" ? "spa" : "atk";
}

// The game stores a training count, not a percentage: 25 counts gives +20%.
// A hypothetical taste can train exactly one stat and dislikes a different stat.
// Migrate older multi-stat presets to their strongest (offensive on a tie) stat.
function projectionNormalizeTaste(id, taste) {
  if (!taste) return null;
  const counts = Object.fromEntries(projectionTasteStats.map(key => [key, Math.max(0, Math.min(25, Number(taste.up?.[key]) || 0))]));
  const preferred = projectionDefaultUp(id);
  const up = [...projectionTasteStats].sort((a,b)=>counts[b]-counts[a] || Number(b===preferred)-Number(a===preferred))[0];
  const count = counts[up];
  if (!count) return projectionTasteStats.includes(taste.h) ? {h:taste.h,up:counts} : null;
  // Actual imported partial training can be retained; newly selected tastes are maximal.
  const chosen = up;
  const h = projectionTasteStats.includes(taste.h) && taste.h !== chosen ? taste.h : projectionDefaultDown(id,chosen);
  return {h, up:Object.fromEntries(projectionTasteStats.map(key=>[key,key===chosen ? count : 0]))};
}

function projectionSelectedTaste(id, up, down) {
  if (!projectionTasteStats.includes(up)) return null;
  const h = projectionTasteStats.includes(down) && down!==up ? down : projectionDefaultDown(id,up);
  return {h,up:Object.fromEntries(projectionTasteStats.map(key=>[key,key===up ? 25 : 0]))};
}

function projectionMaxTaste(id) {
  return projectionSelectedTaste(id, projectionDefaultUp(id), projectionDefaultDown(id));
}

function projectionMember(settings, index, registered) {
  const id = Number(settings.id);
  const profile = gameData.dex[id];
  if (!profile) return null;
  const shiny = Boolean(settings.shiny) && projectionCanShiny(id);
  return {id, profile, rosterIndex: -(index + 1), level:100,
    rank:Math.max(0, Math.min(5, Number.isInteger(Number(settings.rank)) ? Number(settings.rank) : 5)),
    shiny, shinyBonus:shiny ? projectionShinyBonus(id, registered) : undefined,
    statMult:1, taste:projectionNormalizeTaste(id, settings.taste), bannedMoves:[]};
}

function projectionAllMembers({shiny = false, maxTaste = false, registered} = {}) {
  return projectionDex(true).map(({id}, index) => projectionMember({id, rank:5, shiny,
    taste:maxTaste ? projectionMaxTaste(id) : null}, index, registered));
}

function projectionTeamError(members, requireFull = true) {
  if (requireFull && members.length !== 6) return "포켓몬 6마리를 선택해 주세요.";
  if (members.length > 6) return "최대 6마리까지 편성할 수 있어요.";
  for (const [index, mon] of members.entries()) {
    for (const other of members.slice(0, index)) {
      if (mon.profile.legendary && other.profile.legendary) return "전설·환상은 최대 1마리만 출전할 수 있어요.";
      if (mon.profile.mega && other.profile.mega) return "메가·원시폼은 최대 1마리만 출전할 수 있어요.";
      // Pokédex registration/evolution families are not team groups.
      // The client's battle group puts ordinary species and Megas in
      // distinct slots; alternate forms sharing a group stay exclusive.
      if ((mon.rosterIndex != null && mon.rosterIndex === other.rosterIndex) ||
          mon.id === other.id || mon.profile.group === other.profile.group || !expeditionCompatible(mon, other))
        return "같은 종·폼 또는 함께 출전할 수 없는 조합이 있어요.";
    }
  }
  return null;
}
