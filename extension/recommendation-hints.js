"use strict";

// Presentation only: never dispatch game input, write its save, or request its API.
function recommendationDisplayKey(screen) {
  if (!screen?.mode || screen.fixed) return null;
  return JSON.stringify([screen.mode, screen.target ?? screen.zone ?? screen.title ?? null,
    Boolean(screen.worldBoss), Boolean(screen.timedMega), screen.tier ?? null, screen.chroma ?? null,
    Boolean(screen.legendaryMega), screen.region ?? null, screen.leagueStart ?? screen.chapter ?? null,
    screen.day ?? null, screen.type ?? null, screen.taste ?? null, screen.from ?? null,
    Boolean(screen.running), screen.week ?? null, screen.encounter ?? null]);
}

// Keep the calculated stage in the exact key, but display the latest
// requested plan for the same elite boss across all of its stages.
function recommendationScopeKey(key) {
  if (!key) return null;
  try {
    const fields = JSON.parse(key);
    if (!Array.isArray(fields) || (fields[0] !== "elite" && !(fields[0] === "capture" && fields[6]))) return key;
    if (fields[6]) fields[0] = "elite"; // Same legendary Mega boss, regardless of capture/elite phase.
    fields[4] = fields[5] = null;
    return JSON.stringify(fields);
  } catch { return null; }
}

function recommendationStageLabel(key) {
  try {
    const fields = JSON.parse(key);
    if (fields?.[0] === "capture" && fields[6]) return fields[5] ? "상대 이로치 포획" : "상대 일반 포획";
    if (fields?.[0] !== "elite") return "";
    if (fields[5]) return "상대 이로치 V";
    const stage = ["", "I", "II", "III", "IV", "V"][fields[4]];
    return stage ? "상대 엘리트 " + stage : "";
  } catch { return ""; }
}

function inlineCalculationKey(screen) {
  return recommendationDisplayKey(screen?.mode === "farm" ? {...screen, leagueStart: null} : screen);
}

function recommendationHintGroups(groups) {
  return (groups ?? []).map(({label, metric, bay, theme, members, partial, removeUids}) => {
    const seen = new Set();
    return {label: String(label ?? ""), metric: String(metric ?? ""), bay, theme, partial: Boolean(partial), removeUids: (removeUids ?? []).filter(uid=>typeof uid === "string" && uid), members: (members ?? []).flatMap(mon => {
      // Friend-lent raid members may arrive with only their f: friend uid until
      // the caller fills guideUid; keep them so #evt-lend and the lent slots match.
      const uid = typeof mon?.guideUid === "string" && mon.guideUid ? mon.guideUid
        : mon?.lent && typeof mon?.uid === "string" && mon.uid ? mon.uid : null;
      if (!uid || seen.has(uid)) return [];
      seen.add(uid);
      // id/friend*/lent let the in-game highlighter match a friend-lent tile by
      // friend + species when its data-uid differs from the saved copy uid.
      return [{uid, id: Number(mon.id) || null, name: String(mon.name ?? mon.profile?.name ?? `도감 #${mon.id}`),
        shiny: Boolean(mon.shiny), level: Number(mon.level) || null, rank: Number(mon.rank) || 0,
        lent: Boolean(mon.lent),
        friendUid: typeof mon.lentFrom === "string" ? mon.lentFrom : typeof mon.friendUid === "string" ? mon.friendUid : "",
        friendName: typeof mon.friendName === "string" ? mon.friendName : ""}];
    })};
  }).filter(group => group.members.length);
}

// A picker is scoped to its actual bay, not the entire underground plan.
function recommendationPickerGroups(screen, groups) {
  if (screen?.mode !== "expedition") return groups;
  if (!Number.isInteger(screen.pickerBay)) return [];
  return groups.filter(group =>
    (group.bay === screen.pickerBay || (group.bay == null && group.theme && group.theme === screen.pickerTheme))
    && (!group.theme || !screen.pickerTheme || group.theme === screen.pickerTheme));
}

function recommendationHintPlan(groups, selected) {
  const chosen = new Set(selected);
  const tags = new Map();
  const rows = groups.map(group => {
    const members = group.members.map((mon, index) => {
      const label = groups.length > 1 ? `${group.label || "추천"} · ${index + 1}` : `추천 ${index + 1}`;
      if (!tags.has(mon.uid)) tags.set(mon.uid, label);
      return {...mon, number: index + 1, selected: chosen.has(mon.uid)};
    });
    return {...group, members, count: members.filter(mon => mon.selected).length};
  });
  // A full suggested team is authoritative. Advice that names only a
  // training target or substitute must not label unrelated teammates wrong.
  const complete = groups.some(group => !group.partial && group.members.length);
  const remove = new Set(groups.flatMap(group => group.removeUids ?? []));
  const extras = new Set([...chosen].filter(uid => !tags.has(uid) && (complete || remove.has(uid))));
  return {rows, tags, extras};
}

function createRecommendationHints(doc, {compact = false} = {}) {
  let card, style, lastSignature, lastAnchor;
  let detailKey;
  let previouslyOpen = false;
  const highlighted = new Set();

  function unmark(node) {
    [...node.children].filter(child => child.hasAttribute("data-pkc-rec-badge")).forEach(child => child.remove());
    node.removeAttribute("data-pkc-rec-hint");
    node.removeAttribute("data-pkc-rec-extra");
    node.removeAttribute("data-pkc-rec-static");
    node.removeAttribute("data-pkc-rec-compact");
  }
  function clear() {
    for (const node of highlighted) unmark(node);
    highlighted.clear();
    card?.remove();
    card = lastAnchor = lastSignature = detailKey = undefined;
    previouslyOpen = false;
  }
  function canMarkCell(cell) {
    return !cell.matches?.(".away, .ug-out, .disabled, [disabled], [aria-disabled='true'], [inert]");
  }

  function pickerFor(screen) {
    const picker = doc.querySelector("#evt-pick.open");
    if (picker && ["elite", "capture", "elite-league", "expedition", "bloc", "candy", "daily-raid"].includes(screen?.mode)) {
      const header = picker.querySelector("#evt-pick-head");
      const team = picker.querySelector("#evt-team");
      const slots = [...(team?.querySelectorAll(".slot") ?? [])];
      // Do not decorate unrelated event pickers (e.g. friend support selection).
      // Daily shiny raid: app.js EventTeam.open({size: RAID.MINE + RAID.LENT = 2 + 4}) → 6 slots.
      // Regional/fete raid capture keeps its 2 own slots (app.js RAID.MINE).
      const expected = screen.mode === "daily-raid" ? 6 : (screen.mode === "capture" && screen.encounter === "raid") ? 2 :
        screen.mode === "bloc" ? 10 : screen.mode === "expedition" ? 3 : 6;
      if (header && slots.length === expected) return {anchor: team, slots,
        cells: [...picker.querySelectorAll("#evt-pc .pc-cell[data-uid]")],
        lendCells: [...picker.querySelectorAll("#evt-lend .pc-cell[data-uid]")]};
    }
    if (screen?.mode === "farm" && !picker) {
      const team = doc.querySelector("#screen-team.active #team-slots");
      const container = doc.querySelector("#screen-team.active");
      if (team && container) return {anchor: team, slots: [...team.querySelectorAll(".slot")],
        cells: [...container.querySelectorAll(".pc-cell[data-uid], .pc-cell[data-team-uid], .pc-cell[data-pc-uid]")]};
    }
    return null;
  }
  function ensureStyle() {
    if (style?.isConnected) return;
    style = doc.createElement("style");
    style.textContent = `
      [data-pkc-rec-hint] {outline:2px solid #e9b94f!important;outline-offset:-2px;box-shadow:inset 0 0 0 1px #fff0b2!important;}
      [data-pkc-rec-extra] {outline:2px solid #ff6969!important;outline-offset:-2px;box-shadow:inset 0 0 0 1px #ffb7b7!important;}
      [data-pkc-rec-static] {position:relative!important;}
      [data-pkc-rec-badge] {display:block!important;position:absolute!important;
        left:3px!important;top:3px!important;max-width:calc(100% - 6px)!important;overflow:hidden!important;text-overflow:ellipsis!important;
        white-space:nowrap!important;border-radius:4px!important;background:#f6ca69!important;color:#231500!important;
        font:bold 10px/1.3 system-ui,sans-serif!important;padding:2px 4px!important;z-index:2!important;pointer-events:none!important;}
      /* Picker/PC tiles already show the game's rank/team mark at the top-left and the level
         strip along the bottom. Keep the recommendation badge in the free strip between
         them (top:21px, before the 16px-tall level row) so neither is covered. */
      [data-pkc-rec-hint]:not([data-pkc-rec-compact]) > [data-pkc-rec-badge] {
        left:auto!important;right:2px!important;top:21px!important;bottom:auto!important;
        max-width:calc(100% - 4px)!important;padding:1px 3px!important;
        font:bold 8px/1 system-ui,sans-serif!important;border-radius:3px!important;}
      /* Friend-lent tiles put the trainer face at the top-right, so use the left of the same strip. */
      #evt-lend .pc-cell[data-pkc-rec-hint]:not([data-pkc-rec-compact]) > [data-pkc-rec-badge] {
        left:2px!important;right:auto!important;}
      [data-pkc-rec-extra] > [data-pkc-rec-badge] {left:auto!important;right:2px!important;top:2px!important;
        min-width:14px!important;text-align:center!important;padding:0 2px!important;
        background:#d3273d!important;color:white!important;font:bold 12px/1.2 system-ui,sans-serif!important;}
      [data-pkc-rec-summary] {
        grid-column:1/-1;flex-basis:100%;min-width:0;margin:4px 0;
        color:var(--text,#e7edf6);font-size:.86em;text-align:left;
      }
      /* Desktop picker: #evt-fuse turns into a CSS grid when the game shows the run log
         (.rp-fuse.rp-log: minmax(0,1fr) 2px minmax(0,1fr)) or the side preview
         (.rp-fuse.rp-right: auto 2px minmax(0,1fr)). The summary is inserted right after
         #evt-team, which added a 4th grid item and pushed .rp-div (background: var(--line))
         into the 1fr right column as a tall blank slate box while #evt-pop-side fell into the
         2px divider column. Pin the summary to its own full-width row below the slots so the
         game's three items stay in the first row and the native columns are kept. */
      .evt-pick .rp-fuse:is(.rp-log, .rp-right) > [data-pkc-rec-summary] { grid-row:2; }
      [data-pkc-rec-summary] > summary {
        cursor:pointer;border-radius:5px;padding:3px 5px;color:inherit;
        overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
      }
      [data-pkc-rec-summary] > summary::marker {color:#d4b467;}
      [data-pkc-rec-summary] > div {padding:2px 5px 6px;}
      [data-pkc-rec-summary] p {margin:4px 0;color:var(--muted,#b9c7dc);font-weight:600;}
      [data-pkc-rec-summary] ul {
        display:flex;flex-wrap:wrap;gap:4px;list-style:none;margin:0;padding:0;
      }
      [data-pkc-rec-summary] li {
        min-width:0;max-width:100%;padding:3px 6px;border:1px solid var(--line,#41506a);
        border-radius:5px;background:var(--panel,#202b3d);overflow-wrap:anywhere;
      }
      [data-pkc-rec-summary] li[data-selected] {border-color:#4f9d78;color:#c3efd8;}
      [data-pkc-rec-summary] small {display:block;opacity:.85;}
      [data-pkc-rec-summary][data-compact] {margin:1px 0!important;padding:0!important;font:500 10px/1.2 system-ui,sans-serif!important;-webkit-text-size-adjust:100%}
      [data-pkc-rec-summary][data-compact] > summary {display:list-item!important;min-height:0!important;
        margin:0!important;padding:1px 3px!important;font:inherit!important;line-height:12px!important;box-shadow:none!important;}
      [data-pkc-rec-summary][data-compact] > div {padding:1px 3px 2px;}
      [data-pkc-rec-summary][data-compact] li {padding:1px 3px;font-weight:500;}
      [data-pkc-rec-compact] > [data-pkc-rec-badge] {left:auto!important;right:3px!important;
        min-width:14px;text-align:center;padding:0 2px!important;}
    `;
    (doc.head ?? doc.documentElement).append(style);
  }
  function createCard() {
    const host = doc.createElement("details");
    host.dataset.pkcRecSummary = "";
    if (compact) host.dataset.compact = "";
    host.open = previouslyOpen;
    host.append(doc.createElement("summary"), doc.createElement("div"));
    host.addEventListener("toggle", () => {
      if (card === host) previouslyOpen = host.open;
    });
    host.addEventListener("click", event => event.stopPropagation());
    return host;
  }

  function renderCard(title, plan, basis) {
    const [summary, panel] = card.children;
    if (plan.rows.length === 1) {
      const [{count, metric, members}] = plan.rows;
      const remaining = members.filter(mon => !mon.selected).map(mon => mon.name);
      const progress = `추천 ${count}/${members.length}`;
      summary.textContent = compact ? progress + " 선택" : [metric, progress,
        remaining.length ? "남은 " + remaining.join(", ") : "편성 완료"].filter(Boolean).join(" · ");
    } else {
      const count = new Set(plan.rows.flatMap(group => group.members.map(mon => mon.uid))).size;
      summary.textContent = `추천 후보 ${count}마리 · ${plan.rows.length}안`;
    }
    if (plan.extras.size) summary.textContent += ` · 제거 ${plan.extras.size}`;
    if (basis) summary.textContent = basis + " · " + summary.textContent;
    summary.title = title + " · " + summary.textContent;
    panel.replaceChildren();
    for (const group of plan.rows) {
      if (plan.rows.length > 1 || group.label) {
        const caption = doc.createElement("p");
        caption.textContent = (group.label ? group.label + " · " : "") + `${group.count}/${group.members.length} 편성`;
        panel.append(caption);
      }
      const list = doc.createElement("ul");
      for (const mon of group.members) {
        const item = doc.createElement("li");
        item.toggleAttribute("data-selected", mon.selected);
        const name = doc.createElement("strong");
        name.textContent = (mon.selected ? "✓ " : mon.number + ". ") + (mon.shiny ? "✦ " : "") + mon.name;
        const meta = doc.createElement("small");
        meta.textContent = [mon.selected && "편성됨", mon.shiny ? "이로치" : "일반", mon.level && "Lv." + mon.level,
          mon.rank > 0 && "랭크 " + ["","I","II","III","IV","V"][mon.rank]].filter(Boolean).join(" · ");
        if (compact) item.append(name);
        else item.append(name, meta);
        list.append(item);
      }
      panel.append(list);
    }
  }
  function lendCellInfo(cell) {
    const uid = String(cell.dataset?.uid ?? "");
    const parts = uid.split(":");
    const friendUid = parts.length >= 3 && parts[0] === "f" ? parts[1] : "";
    const image = cell.querySelector?.(".sprbox img") || cell.querySelector?.("img[data-id]");
    const source = image?.getAttribute?.("src") ?? "";
    const sprite = source.match(/(?:^|\/)pokemon\/(?:art\/|anim\/)?(shiny\/)?(?:still\/)?(\d+)\.(?:png|gif|webp)(?:[?#].*)?$/);
    const id = Number(image?.dataset?.id) || (sprite ? Number(sprite[2]) : 0);
    const shiny = Boolean(sprite?.[1]) || Boolean(cell.querySelector?.(".mon-sh, .shiny-ico"));
    const title = cell.getAttribute?.("title") ?? "";
    const tail = title.includes(" · ") ? title.slice(title.indexOf(" · ") + 3).trim() : "";
    const nameMatch = tail.match(/^(.+?)\s*의\s*대여$/) ||
      tail.match(/^(?:Lent by|Prêté par|Prestado por|Geliehen von|Verliehen von)\s+(.+)$/i);
    return {friendUid, friendName: nameMatch ? nameMatch[1].trim() : "", id, shiny,
      species: title.split(/\s*(?:Lv\.?|Nv\.?)\s*\d+/i)[0].trim()};
  }
  function lendCellTag(cell, plan) {
    const info = lendCellInfo(cell);
    const members = plan.rows.flatMap(row => row.members.map(mon => ({mon, tag: plan.tags.get(mon.uid)})));
    const sameSpecies = mon => (mon.id && info.id ? Number(mon.id) === info.id :
      Boolean(mon.name && info.species && String(mon.name) === info.species)) && Boolean(mon.shiny) === info.shiny;
    const friendUidOf = mon => typeof mon.friendUid === "string" && mon.friendUid ? mon.friendUid :
      typeof mon.uid === "string" && mon.uid.startsWith("f:") ? mon.uid.split(":")[1] ?? "" : "";
    const friendNameOf = mon => String(mon.friendName ?? "").split("#")[0].trim();
    const sameFriend = mon => {
      const friendUid = friendUidOf(mon);
      if (friendUid && info.friendUid && friendUid === info.friendUid) return true;
      const friendName = friendNameOf(mon);
      return Boolean(friendName && info.friendName && friendName === info.friendName);
    };
    const exact = members.find(({mon}) => sameSpecies(mon) && sameFriend(mon));
    if (exact) return exact.tag;
    // A lent hint with no friend identity still matches when every species+shiny
    // candidate agrees on one tag.
    const loose = members.filter(({mon}) => sameSpecies(mon) && (mon.lent || String(mon.uid ?? "").startsWith("f:")) &&
      !friendUidOf(mon) && !friendNameOf(mon));
    const tags = new Set(loose.map(entry => entry.tag));
    return loose.length && tags.size === 1 && members.filter(({mon}) => sameSpecies(mon)).length === loose.length ? loose[0].tag : null;
  }
  // A team slot holding a lent copy whose data-uid differs from the saved copy
  // still matches a lent hint by friend uid + species + shiny state.
  function slotLendTag(slot, plan) {
    const uid = String(slot.dataset?.uid ?? "");
    const parts = uid.split(":");
    const friendUid = parts.length >= 3 && parts[0] === "f" ? parts[1] : "";
    if (!friendUid) return null;
    const image = slot.querySelector?.(".sprbox img") || slot.querySelector?.("img[data-id]");
    const source = image?.getAttribute?.("src") ?? "";
    const sprite = source.match(/(?:^|\/)pokemon\/(?:art\/|anim\/)?(shiny\/)?(?:still\/)?(\d+)\.(?:png|gif|webp)(?:[?#].*)?$/);
    const id = Number(image?.dataset?.id) || (sprite ? Number(sprite[2]) : 0);
    const shiny = Boolean(sprite?.[1]) || Boolean(slot.querySelector?.(".mon-sh, .shiny-ico"));
    if (!id) return null;
    const members = plan.rows.flatMap(row => row.members.map(mon => ({mon, tag: plan.tags.get(mon.uid)})));
    const match = members.find(({mon}) => {
      if (!(mon.lent || String(mon.uid ?? "").startsWith("f:"))) return false;
      const monFriendUid = typeof mon.friendUid === "string" && mon.friendUid ? mon.friendUid :
        String(mon.uid ?? "").startsWith("f:") ? mon.uid.split(":")[1] ?? "" : "";
      return Boolean(monFriendUid) && monFriendUid === friendUid && Number(mon.id) === id && Boolean(mon.shiny) === shiny;
    });
    return match?.tag ?? null;
  }
  function sync(screen, result) {
    const key = recommendationDisplayKey(screen);
    const picker = key && result && recommendationScopeKey(result.key) === recommendationScopeKey(key) ? pickerFor(screen) : null;
    if (!picker || !result.groups.length) { clear(); return false; }
    const uidOf = node => node.dataset.uid || node.dataset.teamUid || node.dataset.pcUid ||
      node.querySelector?.("[data-uid], [data-team-uid], [data-pc-uid]")?.dataset.uid ||
      node.querySelector?.("[data-team-uid]")?.dataset.teamUid ||
      node.querySelector?.("[data-pc-uid]")?.dataset.pcUid;
    const groups = recommendationPickerGroups(screen, result.groups);
    if (!groups.length) { clear(); return false; }
    const plan = recommendationHintPlan(groups, picker.slots.map(uidOf).filter(Boolean));
    // v0.4.63: a recommended lent mon already standing in a #evt-team slot must
    // not be painted as an extra “×” just because its slot uid differs from the
    // saved copy uid (match friend uid + species + shiny instead).
    for (const slot of picker.slots) {
      const uid = uidOf(slot);
      if (uid && plan.extras.has(uid) && slotLendTag(slot, plan)) plan.extras.delete(uid);
    }
    ensureStyle();
    const next = new Set();
    const markCell = (cell, tag) => {
      next.add(cell);
      if (cell.getAttribute("data-pkc-rec-hint") !== tag) cell.setAttribute("data-pkc-rec-hint", tag);
      let badge = [...cell.children].find(child => child.hasAttribute("data-pkc-rec-badge"));
      if (!badge) {
        badge = doc.createElement("span");
        badge.setAttribute("data-pkc-rec-badge", "");
        badge.setAttribute("aria-hidden", "true");
        cell.append(badge);
      }
      const badgeText = compact ? tag.match(/\d+$/)?.[0] ?? tag : tag;
      if (compact && !cell.hasAttribute("data-pkc-rec-compact")) cell.setAttribute("data-pkc-rec-compact", "");
      if (badge.textContent !== badgeText) badge.textContent = badgeText;
      if (doc.defaultView?.getComputedStyle(cell).position === "static") cell.setAttribute("data-pkc-rec-static", "");
    };
    for (const cell of picker.cells) {
      if (!canMarkCell(cell)) continue;
      const tag = plan.tags.get(uidOf(cell));
      if (tag) markCell(cell, tag);
    }
    // v0.4.59: the friend-lend tab (#evt-lend) lists borrowed offers with the same
    // .pc-cell tiles. Match by uid first, then by friend + species for offers whose
    // data-uid differs from the saved copy uid (or a DOM-scraped friend/species pair).
    for (const cell of picker.lendCells ?? []) {
      if (!canMarkCell(cell)) continue;
      const tag = plan.tags.get(uidOf(cell)) || lendCellTag(cell, plan);
      if (tag) markCell(cell, tag);
    }
    // Mark only actually occupied, identifiable team slots, never empty
    // slots or unrecommended Pokémon in the storage grid.
    for (const slot of picker.slots) {
      if (!plan.extras.has(uidOf(slot))) continue;
      next.add(slot);
      if (!slot.hasAttribute("data-pkc-rec-extra")) slot.setAttribute("data-pkc-rec-extra", "");
      let badge = [...slot.children].find(child => child.hasAttribute("data-pkc-rec-badge"));
      if (!badge) {
        badge = doc.createElement("span");
        badge.setAttribute("data-pkc-rec-badge", "");
        badge.setAttribute("aria-label", "추천 외 포켓몬 · 제거 대상");
        badge.setAttribute("title", "추천 외 포켓몬 · 제거 대상");
        slot.append(badge);
      }
      if (badge.textContent !== "×") badge.textContent = "×";
      if (doc.defaultView?.getComputedStyle(slot).position === "static") slot.setAttribute("data-pkc-rec-static", "");
    }
    for (const cell of highlighted) if (!next.has(cell)) unmark(cell);
    highlighted.clear();
    for (const cell of next) highlighted.add(cell);
    const signature = JSON.stringify([result.key, result.title, plan.rows, [...plan.extras]]);
    const nextDetailKey = JSON.stringify([result.key, screen.pickerBay, screen.pickerTheme,
      groups.map(group => group.members.map(mon => mon.uid))]);
    if (nextDetailKey !== detailKey) {
      previouslyOpen = false;
      if (card) card.open = false;
      detailKey = nextDetailKey;
    }
    if (!card) card = createCard();
    if (signature !== lastSignature) renderCard(result.title, plan, recommendationStageLabel(result.key));
    if (picker.anchor !== lastAnchor || !card.isConnected) {
      picker.anchor.insertAdjacentElement(screen.mode === "farm" ? "beforebegin" : "afterend", card);
    }
    lastAnchor = picker.anchor;
    lastSignature = signature;
    return true;
  }
  return {sync, clear};
}
