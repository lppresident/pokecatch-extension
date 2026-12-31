"use strict";

// v0.4.58 · Poke'Catch friend-lend auto collector (Chrome, world MAIN, read-only).
// Passively observes the game's own friends_list / cloud_load / friend_* RPC responses and the
// "친구가 빌려준 포켓몬" picker / friends tab DOM. No game actions, no extra RPCs.
// Persists the collected roster into localStorage["pkcg-friend-lend-v1"] on the game
// origin, where the roster reader (roster.js) merges it with S.fl.copies.
(() => {
  // The same collector runs in Chrome MAIN and Safari's page context when available.
  // Do not install duplicate listeners if the userscript is reinjected.
  const guard = Symbol.for("pkcg.friend-lend.collector.v2");
  if (window[guard]) return;
  window[guard] = true;
  const CACHE_KEY = "pkcg-friend-lend-v1";
  const SAVE_KEY = "gachamon-save-v1";
  const LEVELS = [1, 15, 40, 80];
  const RANK_NAMES = ["", "I", "II", "III", "IV", "V"];
  const RPC_PATTERN = /\/rest\/v1\/rpc\/(friends_list|cloud_load|friend_request|friend_respond|friend_remove|friend_gift|friend_gift_open)(\?|$)/;

  const parisDay = (time = Date.now()) => new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(time);

  function readCache() {
    try {
      const parsed = JSON.parse(localStorage.getItem(CACHE_KEY) || "null");
      if (parsed && typeof parsed === "object" && parsed.v === 1) {
        return {
          v: 1, updatedAt: Number(parsed.updatedAt) || 0, source: String(parsed.source || ""),
          offers: Array.isArray(parsed.offers) ? parsed.offers.filter((entry) => entry && typeof entry.uid === "string") : [],
          friends: parsed.friends && typeof parsed.friends === "object" ? parsed.friends : {},
          snapshot: parsed.snapshot && Array.isArray(parsed.snapshot.offers) ? parsed.snapshot : null,
        };
      }
    } catch {}
    return {v: 1, updatedAt: 0, source: "", offers: [], friends: {}};
  }
  function normalizeFriends(raw) {
    const out = {};
    for (const [uid, info] of Object.entries(raw || {})) {
      if (!uid || !info || typeof info !== "object") continue;
      out[uid] = {
        name: String(info.name || ""), level: Math.max(0, Math.floor(Number(info.level) || 0)),
        levelName: String(info.levelName || ""),
        lootHint: info.lootHint != null && Number.isFinite(Number(info.lootHint)) ? Number(info.lootHint) : null,
        points: info.points != null && Number.isFinite(Number(info.points)) ? Math.max(0, Math.floor(Number(info.points))) : null,
        since: info.since ?? null,
      };
    }
    return out;
  }
  function saveMerged(offers, newFriends, source, replaceOffers, scheduledOffers = null) {
    const cache = readCache();
    const full = source === "bridge-rpc";
    let account = null;
    try { account = JSON.parse(localStorage.getItem("pokecatch-cloud-user") || "null")?.user ?? null; } catch {}
    const prior = cache.snapshot ?? (cache.source === "bridge-rpc" ?
      {at: cache.updatedAt, source: "bridge-rpc", user: account, offers: cache.offers, friends: cache.friends} : null);
    const friends = normalizeFriends(full ? {} : cache.friends);
    for (const [uid, info] of Object.entries(normalizeFriends(newFriends))) {
      const prev = friends[uid] || {name: "", level: 0, levelName: "", lootHint: null, points: null, since: null};
      friends[uid] = {
        name: info.name || prev.name || "", level: Math.max(info.level, prev.level),
        levelName: info.levelName || prev.levelName || "", lootHint: info.lootHint != null ? info.lootHint : prev.lootHint,
        points: info.points != null ? info.points : prev.points,
        since: info.since != null ? info.since : prev.since ?? null,
      };
    }
    let nextOffers = cache.offers;
    const recent = prior && Math.abs(Date.now() - prior.at) < 60 * 60 * 1000 && parisDay(prior.at) === parisDay();
    if (replaceOffers && (full || !recent)) {
      nextOffers = offers.map((offer) => ({...offer, friendName: offer.friendName || friends[offer.friendUid]?.name || ""}));
    }
    for (const offer of nextOffers) {
      if (!offer.friendName && friends[offer.friendUid]?.name) offer.friendName = friends[offer.friendUid].name;
    }
    const previous = JSON.stringify([cache.offers, cache.friends]);
    const next = JSON.stringify([nextOffers, friends]);
    const snapshot = full ? {at: Date.now(), source, user: account, offers: nextOffers, friends, ...(scheduledOffers ? {scheduledOffers} : {})} : prior;
    if (previous === next && JSON.stringify(snapshot) === JSON.stringify(cache.snapshot ?? null)) return false;
    const payload = {v: 1, updatedAt: previous === next ? cache.updatedAt : Date.now(),
      source: previous === next ? cache.source : source, offers: nextOffers, friends, snapshot};
    try { localStorage.setItem(CACHE_KEY, JSON.stringify(payload)); } catch {}
    return true;
  }

  // ---- 1. Passive friends_list / cloud_load RPC observer (own game requests only) --------
  function applyFriendsPayload(body) {
    const list = Array.isArray(body) ? body : Array.isArray(body?.list) ? body.list : Array.isArray(body?.friends) ? body.friends : null;
    if (!Array.isArray(list)) return false;
    if (list.length && !list.every((friend) => friend && typeof friend === "object" && typeof friend.uid === "string" && typeof friend.status === "string")) return false;
    let fl = null;
    try { fl = JSON.parse(localStorage.getItem(SAVE_KEY) || "null")?.fl || null; } catch {}
    const today = parisDay();
    const fresh = Boolean(fl) && fl.day === today;
    const fp = fresh && fl.fp && typeof fl.fp === "object" ? fl.fp : {};
    const friends = {}, offers = [];
    for (const friend of list) {
      if (!friend || friend.status !== "accepted" || typeof friend.uid !== "string") continue;
      const localRow = Array.isArray(fp[friend.uid]) && fp[friend.uid][1] === friend.since ? Math.max(0, Math.floor(Number(fp[friend.uid][0]) || 0)) : 0;
      const incoming = Array.isArray(friend.fpIn) && friend.fpIn[1] === friend.since ? Math.max(0, Math.floor(Number(friend.fpIn[0]) || 0)) : 0;
      const points = Math.max(0, Math.floor((Number(friend.pts) || 0) + (friend.since ? localRow + incoming : 0)));
      const level = LEVELS.filter((need) => points >= need).length;
      const name = String(friend.name || "").split("#")[0];
      friends[friend.uid] = {name, level, levelName: "", lootHint: null, points, since: friend.since ?? null};
      for (const mon of Array.isArray(friend.lend) ? friend.lend : []) {
        // v0.6.401 lentNow(): e(종료일) <= 오늘 이거나 f(시작일) > 오늘이면 숨기고, i는 id로 읽는다.
        if (!mon) continue;
        const id = Number(mon.id ?? mon.i), lvl = Number(mon.level);
        if (mon.u == null || !Number.isSafeInteger(id) || id < 1 || !Number.isInteger(lvl) || lvl < 1 || lvl > 100) continue;
        offers.push({
          uid: `f:${friend.uid}:${mon.u}`, monUid: String(mon.u), id, level: lvl, shiny: Boolean(mon.shiny),
          rank: Math.max(0, Math.min(5, Number(mon.rank) || 0)),
          taste: mon.taste && typeof mon.taste === "object" ? mon.taste : null,
          // An explicit null is unknown, not zero; the roster uses the +10% shiny fallback.
          sb: mon.sb != null && mon.sb !== "" && typeof mon.sb !== "boolean" && Number.isFinite(Number(mon.sb)) ? Math.min(20, Math.max(0, Math.floor(Number(mon.sb)))) : null,
          sbPresent: Object.hasOwn(mon, "sb"),
          friendUid: friend.uid, friendName: name, source: "bridge", points,
          ...(typeof mon.e === "string" ? {e: mon.e} : {}), ...(typeof mon.f === "string" ? {f: mon.f} : {}),
        });
      }
    }
    return saveMerged(offers.filter(mon => !(mon.e <= today || mon.f > today)), friends, "bridge-rpc", true, offers);
  }
  try {
    const originalFetch = window.fetch;
    if (typeof originalFetch === "function") {
      window.fetch = function pkcFriendLendFetch(input, init) {
        const pending = originalFetch.apply(this, arguments);
        try {
          const url = typeof input === "string" ? input : String(input?.url ?? input ?? "");
          if (RPC_PATTERN.test(url) && /\/rpc\/(?:friends_list|cloud_load)(?:\?|$)/.test(url) && pending && typeof pending.then === "function") {
            pending.then((response) => {
              try {
                if (response && typeof response.clone === "function") {
                  response.clone().json().then(applyFriendsPayload, () => {});
                }
              } catch {}
            }, () => {});
          }
        } catch {}
        return pending;
      };
    }
  } catch {}

  // Some game / browser network adapters use XHR rather than fetch. Read only
  // completed matching responses, never issue a request or alter its contents.
  try {
    const proto = window.XMLHttpRequest?.prototype;
    if (proto?.open && proto?.send) {
      const open = proto.open, send = proto.send, urls = new WeakMap();
      proto.open = function(method, url) {
        const result = open.apply(this, arguments);
        urls.set(this, String(url ?? ""));
        return result;
      };
      proto.send = function() {
        if (/\/rpc\/(?:friends_list|cloud_load)(?:\?|$)/.test(urls.get(this) ?? "")) {
          this.addEventListener("load", () => {
            try {
              if (this.status < 200 || this.status >= 300) return;
              const body = this.responseType === "json" ? this.response :
                (!this.responseType || this.responseType === "text" ? JSON.parse(this.responseText) : null);
              if (body) applyFriendsPayload(body);
            } catch {}
          }, {once:true});
        }
        return send.apply(this, arguments);
      };
    }
  } catch {}

  // ---- 2. DOM observer: "친구가 빌려준 포켓몬" picker tab + 친구 tab ------------------------
  function levelFromName(name) {
    const text = String(name || "").trim().toLowerCase();
    if (!text || text === "amis") return 0;
    const names = [
      ["좋은 친구", "good friend", "bon ami"],
      ["단짝 친구", "great friend", "super ami"],
      ["울트라 친구", "ultra friend", "très bon ami", "tres bon ami"],
      ["베스트 친구", "베스트 프렌드", "best friend", "meilleur ami"],
    ];
    const index = names.findIndex((list) => list.some((entry) => text === entry || text.startsWith(entry)));
    return index >= 0 ? Math.min(LEVELS.length, index + 1) : 0;
  }
  function levelFromLoot(lootHint) {
    if (lootHint == null || !Number.isFinite(Number(lootHint))) return 0;
    const percent = Math.round(Number(lootHint) * 100);
    const index = [3, 6, 10, 15].findIndex((value) => Math.abs(value - percent) < 0.5);
    return index >= 0 ? index + 1 : 0;
  }
  // v0.6.331 friend gauge: `.fg-g` / `.fg-g max` / `.fg-g l0` with `.fg-hb > span` badge text
  // (FriendGifts.level()). No numeric fg-gN classes exist in the live game.
  function groupLevel(element, levelName = "", lootHint = null) {
    const className = String(element?.className ?? "");
    const badge = String(element?.querySelector?.(".fg-hb > span")?.textContent ?? "").trim();
    if (/^\d+$/.test(badge)) return Math.min(LEVELS.length, Math.max(0, Number(badge)));
    if (/(?:^|\s)fg-g(?:\s|$)/.test(className) && /(?:^|\s)l0(?:\s|$)/.test(className)) return 0;
    if (/(?:^|\s)fg-g(?:\s|$)/.test(className) && /(?:^|\s)max(?:\s|$)/.test(className)) return LEVELS.length;
    const match = className.match(/fg-g(\d)/);
    if (match) return Math.min(LEVELS.length, Number(match[1]));
    const named = levelFromName(levelName || element?.querySelector?.("b, .fg-nm")?.textContent || "");
    if (named) return named;
    const fromLoot = levelFromLoot(lootHint);
    if (fromLoot) return fromLoot;
    return 0;
  }
  function scrapeDom() {
    const offers = [], friends = {};
    let pickerFound = false;
    const spriteOf = (image) => {
      const source = image?.getAttribute?.("src") ?? "";
      const match = source.match(/(?:^|\/)pokemon\/(?:art\/|anim\/)?(shiny\/)?(?:still\/)?(\d+)\.(?:png|gif|webp)(?:[?#].*)?$/);
      return {id: Number(image?.dataset?.id) || (match ? Number(match[2]) : 0), shiny: Boolean(match && match[1])};
    };
    const lend = document.querySelector("#evt-lend");
    if (lend && !lend.hidden) {
      for (const head of lend.querySelectorAll(".evt-lend-lv")) {
        const next = head.nextElementSibling;
        const grid = next && /(?:^|\s)evt-lend-grid(?:\s|$)/.test(String(next.className ?? "")) ? next : null;
        if (!grid) continue;
        const levelName = head.querySelector("b")?.textContent?.trim() ?? "";
        const percentMatch = (head.querySelector("em")?.textContent ?? "").match(/(\d+(?:[.,]\d+)?)\s*%/);
        const lootHint = percentMatch ? Number(percentMatch[1].replace(",", ".")) / 100 : null;
        const level = groupLevel(head.querySelector(".fg-g"), levelName, lootHint);
        for (const cell of grid.querySelectorAll(".pc-cell[data-uid]")) {
          const uid = String(cell.dataset?.uid ?? "");
          const parts = uid.split(":");
          if (parts.length < 3 || parts[0] !== "f") continue;
          const friendUid = parts[1], monUid = parts.slice(2).join(":");
          if (!friendUid || !monUid || monUid === "undefined") continue;
          const title = cell.getAttribute("title") ?? "";
          const tail = title.includes(" · ") ? title.slice(title.indexOf(" · ") + 3).trim() : "";
          const levelMatch = title.match(/(?:Lv\.?|Nv\.?)\s*(\d+)/i);
          const levelValue = Number(levelMatch?.[1]) || Number(cell.querySelector(".lvl:not(.evt-cd)")?.textContent?.match(/\d+/)?.[0]) || 0;
          if (!Number.isSafeInteger(levelValue) || levelValue < 1 || levelValue > 100) continue;
          let nameMatch = tail.match(/^(.+?)\s*의\s*대여$/);
          if (!nameMatch) nameMatch = tail.match(/^(?:Lent by|Prêté par|Prestado por|Geliehen von|Verliehen von)\s+(.+)$/i);
          const friendName = nameMatch ? nameMatch[1].trim() : "";
          const img = cell.querySelector(".sprbox img") || cell.querySelector("img[data-id]");
          const sprite = spriteOf(img);
          const id = sprite.id;
          if (!Number.isSafeInteger(id) || id < 1) continue;
          const shiny = sprite.shiny || Boolean(cell.querySelector(".mon-sh, .shiny-ico"));
          const rank = Math.max(0, RANK_NAMES.indexOf(cell.querySelector(".rk-n")?.textContent?.trim() ?? ""));
          const entry = friends[friendUid] || (friends[friendUid] = {name: "", level: 0, levelName: "", lootHint: null, points: null, since: null});
          if (friendName && !entry.name) entry.name = friendName;
          if (level > entry.level) entry.level = level;
          if (levelName) entry.levelName = levelName;
          if (lootHint != null) entry.lootHint = lootHint;
          offers.push({uid, monUid, id, level: levelValue, shiny, rank, taste: null, friendUid,
            friendName: friendName || entry.name || "", source: "picker"});
          pickerFound = true;
        }
      }
    }
    for (const tile of document.querySelectorAll("#screen-friends.active .fr-tile[data-fr-open], #friends-root .fr-tile[data-fr-open]")) {
      const friendUid = String(tile.dataset?.frOpen ?? "");
      if (!friendUid) continue;
      const name = tile.querySelector(".fr-nm")?.textContent?.trim() ?? "";
      const gauge = tile.querySelector(".fr-fl .fg-g") || tile.querySelector(".fg-g");
      const levelName = gauge?.querySelector?.(".fg-nm")?.textContent?.trim() ?? "";
      const level = groupLevel(gauge, levelName);
      const entry = friends[friendUid] || (friends[friendUid] = {name: "", level: 0, levelName: "", lootHint: null, points: null, since: null});
      if (name) entry.name = name;
      if (level > entry.level) entry.level = level;
      if (levelName) entry.levelName = levelName;
    }
    return {offers, friends, pickerFound};
  }
  let scheduled = 0;
  function collectDom() {
    scheduled = 0;
    try {
      const scraped = scrapeDom();
      if (!scraped.pickerFound && !Object.keys(scraped.friends).length) return;
      const search = String(document.querySelector("#evt-search")?.value ?? "").trim();
      if (scraped.pickerFound && !search) {
        const cache = readCache();
        const byUid = new Map(cache.offers.map((offer) => [offer.uid, offer]));
        const offers = scraped.offers.map((offer) => {
          const cached = byUid.get(offer.uid);
          const prev = cached && Number(cached.id) === offer.id && Boolean(cached.shiny) === offer.shiny ? cached : null;
          return {...offer, taste: prev?.taste ?? null, source: prev?.source === "bridge" ? "bridge" : "picker",
            points: cached?.points ?? null, sb: prev?.sb ?? null, sbPresent: prev?.sbPresent,
            friendName: offer.friendName || cached?.friendName || ""};
        });
        saveMerged(offers, scraped.friends, "picker-dom", true);
      } else {
        saveMerged([], scraped.friends, "friends-dom", false);
      }
    } catch {}
  }
  function relevant() {
    try {
      const lend = document.querySelector("#evt-lend");
      if (lend && !lend.hidden && lend.querySelector(".pc-cell[data-uid]")) return true;
      if (document.querySelector("#screen-friends.active .fr-tile[data-fr-open]")) return true;
    } catch {}
    return false;
  }
  function schedule() {
    if (scheduled || !relevant()) return;
    scheduled = setTimeout(collectDom, 350);
  }
  try {
    const observer = new MutationObserver(() => schedule());
    observer.observe(document, {childList: true, subtree: true});
    schedule();
  } catch {}
})();
