"use strict";

// Read-only MAIN-world bridge for the game's in-memory state. The live bundle
// (v0.6.35, build 4683d5b759) runs inside an IIFE and never assigns window.Game,
// so window.Game?.S is undefined here and each handler returns without sending a
// response. Consumers then fall back to the local save (gachamon-save-v1).
// Keep the guarded handlers for possible future bridge use. Current consumers
// read saved state; re-enabling live reads would also require consumer changes.
(() => {
  const liveState = () => window.Game?.S ?? null;
  window.addEventListener("pkc-shiny-dex-request", () => {
    const dex = liveState()?.dex;
    if (!dex || typeof dex !== "object") return;
    const ids = Object.entries(dex).flatMap(([id,entry]) => {
      const numeric = Number(id);
      return Number.isSafeInteger(numeric) && numeric > 0 &&
        (Array.isArray(entry) ? entry[3] : entry?.shiny) ? [numeric] : [];
    });
    window.dispatchEvent(new CustomEvent("pkc-shiny-dex-response", {detail:JSON.stringify(ids)}));
  });
  window.addEventListener("pkc-shiny-offer-request", () => {
    const offers = liveState()?.worldOuts;
    if (!Array.isArray(offers)) return;
    const rows = offers.filter(offer => offer?.mon?.shiny).map(offer => ({
      id: offer.id, want: offer.want, no: offer.no, ready: offer.ready,
      expires: offer.expires, sending: Boolean(offer.sending),
      mon: {id:offer.mon.id, uid:offer.mon.uid, shiny:true},
    }));
    window.dispatchEvent(new CustomEvent("pkc-shiny-offer-response", {detail:JSON.stringify(rows)}));
  });
  window.addEventListener("pkc-trade-roster-request", () => {
    const state = liveState();
    if (!Array.isArray(state?.mons)) return;
    const project = mon => mon && ({
      uid: mon.uid, id: mon.id, level: mon.level, rank: mon.rank,
      shiny: Boolean(mon.shiny), reg: mon.reg, egg: Boolean(mon.egg),
      fav: Boolean(mon.fav), ivs: mon.ivs,
    });
    const stored = [
      ...(state.pension?.mons ?? []).map(entry => entry?.mon),
      ...(state.under?.slots ?? []).flatMap(slot => slot.mons ?? []),
    ];
    const pending = [state.tradeOut?.mon, state.tradeIn?.mon,
      ...(state.worldOuts ?? []).map(entry => entry?.mon),
      ...(state.mktOut ?? []).map(entry => entry?.mon)].filter(Boolean).map(mon => mon.uid);
    const protectedUids = [
      ...(state.team ?? []), ...(state.road ?? []), ...Object.values(state.eventTeams ?? {}).flat(),
      ...(state.adv?.league?.team ?? []), state.buddy?.uid,
      ...(state.under?.slots ?? []).flatMap(slot => slot.team ?? []),
      ...(state.candy?.run?.mons ?? []).map(mon => mon.src),
    ];
    window.dispatchEvent(new CustomEvent("pkc-trade-roster-response", {
      detail: JSON.stringify({
        mons: state.mons.map(project), stored: stored.map(project),
        pending, protectedUids, keepDup: state.keepDup ?? {},
      }),
    }));
  });
})();
