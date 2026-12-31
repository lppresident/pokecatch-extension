"use strict";

function readExpeditionDetailSave(raw) {
  const state = JSON.parse(raw);
  const roster = state?.fmt === 2 ? state.mz?.m : state?.mons;
  if (!Array.isArray(roster)) return null;

  const members = new Map();
  const rows = [
    ...roster,
    ...(state.under?.slots ?? []).flatMap(slot => slot?.mons ?? []),
    ...(state.pension?.mons ?? []).map(entry => entry?.mon),
    ...(state.mktOut ?? []).map(entry => entry?.mon),
    state.tradeOut?.mon,
    state.tradeIn?.mon,
  ];
  for (const row of rows) {
    if (!row) continue;
    const packed = Array.isArray(row);
    const uid = packed ? row[0] : row.uid;
    if (uid == null || members.has(String(uid))) continue;
    const id = Number(packed ? row[1] : row.id);
    const level = Number(packed ? row[2] : row.level);
    const shiny = Boolean(packed ? row[7]?.shiny : row.shiny);
    if (id && level) members.set(String(uid), {id, level, shiny});
  }
  return {members, under: state.under};
}

function expeditionDetailParticipation(save, identity, uid, today) {
  if (!save || !identity) return null;
  const matches = mon => mon?.id === identity.id && mon.shiny === identity.shiny && mon.level === identity.level;
  // v0.6.40: 아르세우스는 같은 색이면 어느 폼 하나만 오늘 원정을 다녀와도 전 폼이 사용 처리된다.
  const arceus = id => id === 493 || (id >= 49301 && id <= 49317);
  const used = save.under?.day === today ? save.under.used ?? {} : {};
  const participated = key => Object.hasOwn(used, key) && Boolean(used[key]);
  const sameColourUsed = () => arceus(identity.id) && Object.keys(used).some(key => {
    const mon = save.members.get(key);
    return participated(key) && mon && arceus(mon.id) && mon.shiny === identity.shiny;
  });
  if (matches(save.members.get(uid))) return participated(uid) || sameColourUsed();
  if (sameColourUsed()) return true;

  const statuses = new Set();
  for (const [key, mon] of save.members) {
    if (matches(mon)) statuses.add(participated(key));
  }
  return statuses.size === 1 ? statuses.values().next().value : null;
}

function watchExpeditionDetail(doc) {
  const dayFormat = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit",
  });
  const cardSelector = "#modal-root.open .mon-modal .mon-card";
  const cardUids = new WeakMap();
  const badge = doc.createElement("div");
  badge.setAttribute("role", "status");
  badge.dataset.pkcExpeditionDetail = "";
  badge.style.cssText = "display:block; margin-top:5px; padding:3px 6px; width:fit-content; " +
    "max-width:100%; font-size:11px; line-height:1.35; overflow-wrap:anywhere; border-radius:5px; " +
    "font-weight:600; background:#182433";
  let pending;
  let scheduled = false;
  let modalRoot;
  let lastRaw;
  let save;
  let stopped = false;

  function update() {
    scheduled = false;
    if (stopped) return;
    const root = doc.getElementById("modal-root");
    if (root !== modalRoot) {
      observer.disconnect();
      modalRoot = root;
      if (root) observer.observe(root, {subtree: true, childList: true, attributes: true, attributeFilter: ["class", "src"]});
    }
    const card = doc.querySelector(cardSelector);
    const details = card?.querySelector(".dc-id");
    if (!details) {
      badge.remove();
      return;
    }
    const src = card.querySelector(".dc-hero .w img")?.getAttribute("src") ?? "";
    const sprite = src.match(/(?:^|\/)pokemon\/(?:art\/|anim\/)?(shiny\/)?(?:still\/)?(\d+)\.(?:png|gif)(?:[?#].*)?$/);
    const level = Number(card.querySelector(".dc-facts b.lvl")?.textContent.match(/\d+/)?.[0]);
    const identity = sprite && level ? {id: Number(sprite[2]), shiny: Boolean(sprite[1]), level} : null;
    try {
      const raw = localStorage.getItem("gachamon-save-v1");
      if (raw !== lastRaw) {
        save = null;
        lastRaw = raw;
        save = readExpeditionDetailSave(raw);
      }
    } catch {
      save = null;
    }
    if (pending && performance.now() > pending.expires) pending = null;
    if (pending && card !== pending.previous && identity) {
      const mon = save?.members.get(pending.uid);
      if (mon?.id === identity.id && mon.shiny === identity.shiny && mon.level === identity.level) {
        cardUids.set(card, pending.uid);
        pending = null;
      }
    }
    const parts = Object.fromEntries(dayFormat.formatToParts().map(({type, value}) => [type, value]));
    const today = `${parts.year}-${parts.month}-${parts.day}`;
    const result = expeditionDetailParticipation(save, identity, cardUids.get(card), today);
    const label = "오늘 지하탐험 · " + (result === true ? "참여함" : result === false ? "미참여" : "참여 여부 확인 불가");
    if (badge.textContent !== label) {
      badge.textContent = label;
      badge.style.color = result === true ? "#a4ecc0" : "#d0d9e9";
    }
    if (badge.parentNode !== details) details.append(badge);
  }

  function schedule() {
    if (scheduled) return;
    scheduled = true;
    queueMicrotask(update);
  }

  const observer = new MutationObserver(schedule);
  function capture(event) {
    const tile = event.target.closest?.("[data-uid], [data-team-uid]");
    if (!tile) return;
    const uid = tile.dataset.uid ?? tile.dataset.teamUid;
    if (uid) pending = {uid, previous: doc.querySelector(cardSelector), expires: performance.now() + 2000};
    schedule();
  }

  doc.addEventListener("click", capture, true);
  doc.addEventListener("contextmenu", capture, true);
  doc.addEventListener("visibilitychange", schedule);
  const timer = setInterval(() => { if (!doc.hidden) schedule(); }, 1000);
  schedule();
  return () => {
    stopped = true;
    clearInterval(timer);
    observer.disconnect();
    doc.removeEventListener("click", capture, true);
    doc.removeEventListener("contextmenu", capture, true);
    doc.removeEventListener("visibilitychange", schedule);
    badge.remove();
  };
}

