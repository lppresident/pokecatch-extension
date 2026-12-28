"use strict";

// Game v0.6.35+ uses a private VGrid registry. Capture its instances at
// document_start, then refine only the native Pokedex's own item arrays.
// No game state, storage, DOM positions or native filter settings are written.
(() => {
  const guard = Symbol.for("pkcg.dex-vgrid.v1");
  if (window[guard]) return;
  window[guard] = true;
  const REQUEST = "pkcg-dex-vgrid-filter";
  const ACK = "pkcg-dex-vgrid-applied";
  const methods = ["set", "rect", "offset", "nearest", "cells", "flat", "pin", "blank"];
  const keys = ["id", "form", "d", "seen", "lost", "fresh", "out"];
  const considered = new WeakSet();
  const dex = new Set();
  let allowed = null;

  function dexItems(items) {
    return items.length > 0 && items.every(item => item && Number.isSafeInteger(item.id) &&
      keys.every(key => Object.prototype.hasOwnProperty.call(item, key)));
  }

  function filteredArgs(args) {
    if (!allowed) return args;
    return [args[0].filter(item => allowed.has(item.id)), ...args.slice(1)];
  }

  function capture(vg) {
    if (!vg || typeof vg !== "object" || considered.has(vg) ||
      typeof vg.count !== "number" || !methods.every(key => typeof vg[key] === "function")) return;
    considered.add(vg);
    const original = vg.set;
    const record = {vg, original, args: null, failed: false};
    let confirmed = false;
    vg.set = function (...args) {
      const items = args[0];
      if (!Array.isArray(items) || typeof args[1] !== "function" ||
          (items.length && !dexItems(items))) {
        // Unrelated grid (PC, daycare, event PC), or a changed game contract.
        dex.delete(record);
        vg.set = original;
        return Reflect.apply(original, this, args);
      }
      if (items.length) confirmed = true;
      if (!confirmed) return Reflect.apply(original, this, args);
      // An empty native search result is authoritative, even while filtered.
      record.args = args;
      dex.add(record);
      if (!allowed || record.failed) return Reflect.apply(original, this, args);
      try {
        return Reflect.apply(original, this, filteredArgs(args));
      } catch {
        record.failed = true;
        return Reflect.apply(original, this, args);
      }
    };
  }

  // Keep the original result/exception and inspect only single-object pushes.
  // Registry objects are private; do not hook any game save/network APIs.
  const push = Array.prototype.push;
  Array.prototype.push = function pushItem(item) {
    const result = Reflect.apply(push, this, arguments);
    if (arguments.length === 1 && item && typeof item === "object") {
      try { capture(item); } catch {}
    }
    return result;
  };

  window.addEventListener(REQUEST, event => {
    let message;
    try { message = JSON.parse(event.detail); } catch { return; }
    if (!message || !Number.isSafeInteger(message.requestId) ||
      !(message.ids === null || (Array.isArray(message.ids) && message.ids.length <= 5000 &&
        message.ids.every(id => Number.isSafeInteger(id) && id > 0)))) return;
    const next = message.ids === null ? null : new Set(message.ids);
    const changed = (allowed === null) !== (next === null) ||
      (next && allowed && (next.size !== allowed.size || [...next].some(id => !allowed.has(id))));
    allowed = next;
    let applied = 0;
    for (const record of dex) {
      if (changed || record.failed) {
        try {
          Reflect.apply(record.original, record.vg, filteredArgs(record.args));
          record.failed = false;
        } catch {
          record.failed = true;
          try { Reflect.apply(record.original, record.vg, record.args); } catch {}
        }
      }
      if (!record.failed) applied++;
    }
    window.dispatchEvent(new CustomEvent(ACK, {detail: JSON.stringify({
      requestId: message.requestId, compact: applied > 0 && applied === dex.size
    })}));
  });
})();
