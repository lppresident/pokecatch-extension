"use strict";

function compactRosterMembers(team) {
  const byIndex = new Map(candidates.map((member) => [member.rosterIndex, member]));
  return (team ?? []).flatMap(member => {
    const mon = member?.uid ? candidates.find(candidate => candidate.guideUid === member.uid) :
      byIndex.get(typeof member === "number" ? member : member.id);
    if (!mon) return [];
    if (!member.formFrom) return [mon];
    const profile = gameData.dex[member.speciesId];
    return [{...mon, id: member.speciesId, profile, level: member.level,
      name: profile.name + " (" + raidFormAction(member.formFrom) + ")"}];
  });
}

function showCompactRecommendation(title, groups, {restore = false, screen = game?.screen, summary = "", supportKeys = []} = {}) {
  // Publishing is independent of optional extension-panel markup. The native
  // game still has a picker even when the old compact panel has been removed.
  if (!restore && gameTab?.id != null && screen && !screen.fixed) {
    const key = recommendationDisplayKey(screen);
    if (key) {
      const tabId = gameTab.id;
      const message = {
        type: "pkc-recommendation-hints",
        result: {key, title, summary, groups: recommendationHintGroups(groups), supportKeys},
        config: {zoneRegions, timedMegaRaids, leagueStarts: farmLeagueStarts,
          dailyRegion: screen.mode === "daily-raid" ? screen.region : null},
      };
      chrome.tabs.sendMessage(tabId, message, {frameId: 0}).catch(async () => {
        // Extension reloads may leave an already-open game tab without a receiver.
        // Inject only local presentation scripts, then retry once.
        try {
          await chrome.scripting.executeScript({target: {tabId},
            files: ["roster.js", "recommendation-hints.js", "recommendation-hints-content.js"]});
          await chrome.tabs.sendMessage(tabId, message, {frameId: 0});
        } catch { /* Game tab was closed or is no longer accessible. */ }
      }).then(() => {
        if (typeof reportInlineRun === "function") {
          const found = Boolean(message.result.groups.length || summary);
          reportInlineRun(found, found ? "" : "이 화면에서 표시할 추천팀을 찾지 못했어요.");
        }
      });
    }
  }
  const container = document.getElementById("compact-recommendation");
  if (!container || (restore && container.dataset.ready)) return;
  container.dataset.ready = "true";
  const heading = document.createElement("h2");
  heading.textContent = title;
  container.replaceChildren(heading);

  for (const {label, members} of groups) {
    if (!members.length) continue;
    const block = document.createElement("div");
    block.className = "compact-group";
    if (label) {
      const caption = document.createElement("h3");
      caption.textContent = label;
      block.append(caption);
    }
    const list = document.createElement("ol");
    for (const mon of members) {
      const item = document.createElement("li");
      const name = document.createElement("span");
      name.className = "compact-member-name";
      name.textContent = (mon.shiny ? "✦ " : "") + (mon.name ?? mon.profile?.name ?? `도감 #${mon.id}`);
      const details = document.createElement("small");
      const rank = ["", "I", "II", "III", "IV", "V"][mon.rank];
      details.textContent = [mon.level && `Lv.${mon.level}`, rank].filter(Boolean).join(" ");
      item.append(name);
      if (details.textContent) item.append(" ", details);
      list.append(item);
    }
    block.append(list);
    container.append(block);
  }

  if (container.children.length === 1) {
    const empty = document.createElement("p");
    empty.textContent = "표시할 추천 포켓몬이 없어요.";
    container.append(empty);
  }
}
