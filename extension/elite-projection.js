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
    statMult:1, godStat:(id === 493 || id >= 49301 && id <= 49317) && Number.isFinite(Number(settings.godStat)) ? Math.max(0, Math.min(.2, Number(settings.godStat))) : 0,
    taste:projectionNormalizeTaste(id, settings.taste), bannedMoves:[]};
}

function projectionAllMembers({shiny = false, maxTaste = false, registered, godStat = 0} = {}) {
  return projectionDex(true).map(({id}, index) => projectionMember({id, rank:5, shiny, godStat,
    taste:maxTaste ? projectionMaxTaste(id) : null}, index, registered));
}

function projectionTeamError(members, requireFull = true, context = null) {
  if (requireFull && members.length !== 6) return "포켓몬 6마리를 선택해 주세요.";
  if (members.length > 6) return "최대 6마리까지 편성할 수 있어요.";
  if (context?.worldBoss) {
    if (members.some(mon => mon.lent)) return "월드보스에는 친구 대여 포켓몬을 사용할 수 없어요.";
    // v0.6.40: Game.can(mon, "zone", 493) — no Arceus form can fight Arceus (capture, shield or elite).
    if (members.some(mon => arceusBaseOf(mon.id) === 493)) return "아르세우스는 아르세우스와 싸울 수 없어요.";
    for (const [index, mon] of members.entries()) {
      for (const other of members.slice(0, index)) {
        // World boss elite I~V / chroma are ordinary elite battles: one legendary/mega, species apart.
        if (context.mode === "elite" && mon.profile.legendary && other.profile.legendary) return "전설·환상은 최대 1마리만 출전할 수 있어요.";
        if (context.mode === "elite" && mon.profile.mega && other.profile.mega) return "메가·원시폼은 최대 1마리만 출전할 수 있어요.";
        if ((mon.rosterIndex != null && mon.rosterIndex === other.rosterIndex) || !expeditionCompatible(mon, other) ||
            context.mode === "elite" && !teamSpeciesCompatible(mon, other))
          return "같은 개체·폼 또는 함께 출전할 수 없는 조합이 있어요.";
      }
    }
    return null;
  }
  for (const [index, mon] of members.entries()) {
    for (const other of members.slice(0, index)) {
      if (mon.profile.legendary && other.profile.legendary) return "전설·환상은 최대 1마리만 출전할 수 있어요.";
      if (mon.profile.mega && other.profile.mega) return "메가·원시폼은 최대 1마리만 출전할 수 있어요.";
      // Elite rules (app.js v0.6.311 speciesOf + TEAM_APART + one legendary/Mega):
      // group is the client's species key (Mega = "mega", single forms = base id).
      if ((mon.rosterIndex != null && mon.rosterIndex === other.rosterIndex) ||
          mon.id === other.id || !teamSpeciesCompatible(mon, other))
        return "같은 종·폼 또는 함께 출전할 수 없는 조합이 있어요.";
    }
  }
  return null;
}

// v0.5.0 review #5: the game syncs a zone/elite/capture team with up to TEAM_SIZE
// members and lets fewer Pokémon enter (empty slots simply stay empty; the sim's own
// raidShortTeam already evaluates 5..1 member teams). Direct lineup calculation in
// those modes accepts 1..6 members including empty slots; modes that require a full
// six-member team keep the old 6-member rule. Fill-search (auto completion) stays a
// separate action with its own 1..5 fixed-member requirement.
function projectionTeamMinSize(context = null) {
  const mode = context?.mode;
  if (mode === "elite") return 1;
  if (mode === "capture" && (context?.legendaryMega || context?.worldBoss)) return 1;
  return 6;
}
function projectionLineupError(members, context = null) {
  const list = Array.isArray(members) ? members.filter(Boolean) : [];
  const min = projectionTeamMinSize(context);
  if (list.length > 6) return "최대 6마리까지 편성할 수 있어요.";
  if (list.length < min) return min >= 6 ? "포켓몬 6마리를 선택해 주세요." : "포켓몬을 1마리 이상 선택해 주세요.";
  return projectionTeamError(list, false, context);
}
