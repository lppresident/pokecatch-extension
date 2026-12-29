"use strict";

let savedRaid;
let renderedRaid;

function raidStorage() {
  return chrome.storage?.session ?? chrome.storage?.local;
}

function raidMemberLabelKey({id, level, speciesId}) {
  return speciesId ? `${id}:${level}:${speciesId}` : `${id}:${level}`;
}

function renderSavedRaid() {
  const panel = $("#saved-raid-result");
  const hasLiveRaid = $("#sim-results").dataset.raidOutput === "true";
  const raidView = mode == null || ["elite", "capture", "raid-lobby"].includes(mode);
  const show = Boolean(gameTab && savedRaid && raidView && !hasLiveRaid);
  if (show && panel.hidden) panel.open = true;
  panel.hidden = !show;
  // The saved card keeps its own calculation-time lineup snapshot (v0.5.0 review #1).
  if (show && typeof setSimulationLineupCapture === "function") setSimulationLineupCapture(savedRaid.lineupSnapshot ?? null);
  if (!show || renderedRaid === savedRaid) return;

  const {kind, boss, tier, timedMega, worldBoss, level100, result, usesAdventureTeam, labels} = savedRaid;
  const rules = kind === "elite" || result.legendaryMega ? raidOpponentLabel(savedRaid.stage ?? result.opponentStage ?? (kind === "capture" ? (result.chroma ? 6 : 7) : eliteOpponentStage(tier,result.chroma)), result.legendaryMega)
    : worldBoss ? "아르세우스 포획전" : timedMega ? "시간제 메가 레이드" : "포획 레이드";
  panel.querySelector("summary").textContent = `최근 레이드 비교 · ${boss} · ${rules}`;
  const best = result.shortTeam?.better ?? result.best ?? result.current;
  const members = (best?.team ?? []).map((member) => {
    const saved = labels[raidMemberLabelKey(member)];
    if (!saved) return null;
    const rank = saved.rank ?? ["", "I", "II", "III", "IV", "V"].indexOf(saved.text?.split(" · 랭크 ")[1]?.split(" · ")[0]);
    return {id: saved.id, profile: gameData.dex[saved.id], level: saved.level ?? member.level, rank, name: saved.name,
      shiny: saved.shiny ?? saved.text?.startsWith("✦ ")};
  }).filter(Boolean);
  showCompactRecommendation(`${rules} · ${boss}`, [{members}], {restore: true});
  const content = $("#saved-raid-content");
  content.replaceChildren();
  simulationLine(content, `${level100 ? "Lv.100 가정" : "현재 레벨 기준"} · 마지막으로 계산한 편성`);
  renderRaidOutput(kind, result, content, usesAdventureTeam, (node, member) => {
    const label = labels[raidMemberLabelKey(member)];
    return globalThis.pokemonIcons.label(node, label?.id, label?.text ?? "포켓몬",
      label?.shiny ?? label?.text?.startsWith("✦ "));
  });
  renderedRaid = savedRaid;
}

function saveRaidResult(run, result) {
  const {tabId, roster, context, ...metadata} = run;
  const labels = {};
  for (const member of [...result.rows, ...(result.current?.team ?? []), ...(result.best?.team ?? []),
    ...(result.shortTeam?.better?.team ?? []), ...(result.shortTeam?.better?.removed ?? [])]) {
    const mon = roster.find(({rosterIndex}) => rosterIndex === member.id);
    const key = raidMemberLabelKey(member);
    if (mon && !Object.hasOwn(labels, key)) {
      const id = member.speciesId ?? mon.id;
      labels[key] = {id, level: member.formFrom ? member.level : mon.level, rank: mon.rank, shiny: mon.shiny,
        name: member.formFrom ? gameData.dex[id].name + " (" + raidFormAction(member.formFrom) + ")" : undefined,
        text: simulationMember(member, roster)};
    }
  }
  const lineupSnapshot = typeof buildSavedRaidLineupSnapshot === "function" ? buildSavedRaidLineupSnapshot(run, result) : null;
  const snapshot = {...metadata, result, labels, megaBonusUsesBaseRegion: true, permanentMega: true,
    ...(lineupSnapshot ? {lineupSnapshot} : {})};
  if (gameTab?.id === tabId) {
    savedRaid = snapshot;
    renderSavedRaid();
  }
  raidStorage()?.set({[`raid-result:${tabId}`]: snapshot})?.catch(() => {});
}

async function loadSavedRaid(tab) {
  const key = `raid-result:${tab.id}`;
  const stored = await raidStorage()?.get(key)?.catch(() => null);
  const snapshot = stored?.[key];
  if (snapshot && !snapshot.permanentMega) {
    const {best, shortTeam, megaAlternatives} = snapshot.result;
    if ([...(best?.team ?? []), ...(shortTeam?.better?.team ?? [])].some(({formFrom}) => gameData.dex[formFrom]?.mega) ||
      megaAlternatives?.some(({changes}) => changes.some(({from, to}) => {
        const base = shinyDexData.megaBase[from];
        return base && (base === to || base === shinyDexData.megaBase[to]);
      }))) return;
  }
  if (snapshot && !snapshot.megaBonusUsesBaseRegion && Object.values(snapshot.labels ?? {}).some(({id, shiny, text}) => {
    const base = shinyDexData.megaBase[id];
    return base && (shiny ?? text?.startsWith("✦ ")) && shinyDexData.regionOf[base] !== shinyDexData.regionOf[id];
  })) return;
  if (gameTab?.id === tab.id && !savedRaid && snapshot?.origin === new URL(tab.url).origin) {
    savedRaid = snapshot;
    renderSavedRaid();
  }
}
