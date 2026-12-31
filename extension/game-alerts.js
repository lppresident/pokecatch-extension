"use strict";

// Pure, read-only notification model. The game save is never changed.
const gameAlertPrefsKey = "pkc-alert-prefs-v1";
const gameAlertStateKey = "pkc-alert-state-v1";
const gameAlertKinds = ["pension100", "expeditionDone", "tradeEnding", "tradeSuccess", "adventure100"];
const gameAlertDefaults = Object.fromEntries(gameAlertKinds.map(kind => [kind, false]));
const gameAlertAlarmPrefix = "pkc-alert:";
const gameAlertOrigins = ["https://pokecatch-online.app", "https://pokecatch-online.netlify.app"];

function gameAlertPrefs(raw) {
  return Object.fromEntries(gameAlertKinds.map(kind => [kind, raw?.[kind] === true]));
}
function gameAlertMon(row) {
  if (!row) return null;
  const packed = Array.isArray(row);
  const uid = packed ? row[0] : row.uid;
  const id = Number(packed ? row[1] : row.id);
  const level = Number(packed ? row[2] : row.level);
  if (typeof uid !== "string" || !uid || uid.length > 160 || !Number.isSafeInteger(id) || id < 1 ||
      !Number.isInteger(level) || level < 1 || level > 100) return null;
  return {uid, id, level, shiny: Boolean(packed ? row[7]?.shiny : row.shiny)};
}
function gameAlertTime(value) {
  return typeof value === "number" && Number.isFinite(value) && value >= 1e12 && value < 1e14 ? value : null;
}
function readGameAlertSnapshot(state, origin, now = Date.now()) {
  if (!gameAlertOrigins.includes(origin) || !state || typeof state !== "object") return null;
  const roster = state.fmt === 2 ? state.mz?.m : state.mons;
  if (!Array.isArray(roster)) return null;
  const trainer = state.trainer ?? {};
  // The trainer key separates accounts without storing cloud credentials or the save.
  const account = [origin, String(trainer.id ?? trainer.name ?? "").slice(0,120), String(trainer.tag ?? "").slice(0,40)].join("|");
  const pension = Array.isArray(state.pension?.mons) ? state.pension.mons.flatMap(entry => {
    // v0.6.40: daycare helpers are stored in the same list with sup:1 and do not gain XP or levels.
    if (entry?.sup) return [];
    const mon = gameAlertMon(entry?.mon);
    return mon ? [mon] : [];
  }) : [];
  const byUid = new Map(roster.map(gameAlertMon).filter(Boolean).map(mon => [mon.uid, mon]));
  const adventure = Array.isArray(state.team) ? state.team.slice(0,6).flatMap((uid, index) => {
    const mon = byUid.get(uid);
    return mon ? [{...mon, slot:index + 1}] : [];
  }) : [];
  const expeditions = Array.isArray(state.under?.slots) ? state.under.slots.flatMap((slot, index) => {
    const end = gameAlertTime(slot?.end);
    if (!end || Number.isFinite(slot?.recalled)) return [];
    const bay = Number.isInteger(slot.bay) && slot.bay >= 0 ? slot.bay : index;
    const start = gameAlertTime(slot.start) ?? end;
    return [{key:JSON.stringify([bay, start, end]), bay, end,
      theme: typeof slot.theme === "string" && /^[a-z]{1,24}$/.test(slot.theme) ? slot.theme : null}];
  }) : [];
  const offers = [...(Array.isArray(state.worldOuts) ? state.worldOuts : []), state.tradeOut].flatMap(offer => {
    const expires = gameAlertTime(offer?.expires), id = Number(offer?.mon?.id);
    if (!expires || !Number.isSafeInteger(id) || id < 1 || typeof offer.id !== "string" ||
        !offer.id || offer.id.length > 160) return [];
    const want = Number(offer.want);
    return [{key:offer.id, expires, from:id, to:Number.isSafeInteger(want) && want > 0 ? want : null,
      pending: Boolean(offer.sending)}];
  });
  // The game appends an out-done entry when a player's outgoing offer is actually
  // collected. Unlike no/ready flags this is a receipt, not a prediction.
  const counts = new Map();
  const tradeReceipts = (Array.isArray(state.tradeLog) ? state.tradeLog : []).flatMap(entry => {
    const at = gameAlertTime(entry?.at), id = Number(entry?.id);
    if (entry?.step !== "out-done" || !at || !Number.isSafeInteger(id) || id < 1) return [];
    const identity = JSON.stringify([at,id,Boolean(entry.shiny)]);
    const occurrence = (counts.get(identity) ?? 0) + 1;
    counts.set(identity,occurrence);
    return [{key:JSON.stringify([identity,occurrence]),at,id,shiny:Boolean(entry.shiny)}];
  });
  return {origin, account, at:now, pension, adventure, expeditions, offers, tradeReceipts};
}

function gameAlertEvents(previous, current, prefs) {
  if (!previous || previous.account !== current.account) return [];
  const events = [];
  for (const [kind, field] of [["pension100","pension"],["adventure100","adventure"]]) {
    if (!prefs[kind]) continue;
    const before = new Map(previous[field].map(mon => [mon.uid, mon]));
    for (const mon of current[field]) {
      const old = before.get(mon.uid);
      if (mon.level === 100 && old && old.level < 100)
        events.push({kind, key:JSON.stringify([kind,mon.uid]), mon});
    }
  }
  if (prefs.tradeSuccess) {
    const before = new Set((previous.tradeReceipts ?? []).map(r => r.key));
    for (const receipt of current.tradeReceipts ?? []) {
      if (!before.has(receipt.key)) events.push({kind:"tradeSuccess", key:JSON.stringify(["tradeSuccess",receipt.key]), receipt});
    }
  }
  return events;
}

function gameAlertSchedule(snapshot, prefs, now, previous = null) {
  if (!snapshot) return [];
  const events = [];
  if (prefs.expeditionDone) for (const expedition of snapshot.expeditions) {
    // On first use, do not announce an already-finished expedition.
    // A known run can still be due when a poll or sleeping alarm arrives late.
    const known = previous?.account === snapshot.account && previous.expeditions.some(x => x.key === expedition.key && x.end > previous.at);
    if (expedition.end > now || known && now - expedition.end <= 5*60e3)
      events.push({kind:"expeditionDone", key:JSON.stringify(["expeditionDone",expedition.key]), when:expedition.end, expedition});
  }
  if (prefs.tradeEnding) for (const offer of snapshot.offers) {
    if (!offer.pending && offer.expires > now)
      events.push({kind:"tradeEnding", key:JSON.stringify(["tradeEnding",offer.key,offer.expires]), when:offer.expires - 60e3, offer});
  }
  return events;
}
