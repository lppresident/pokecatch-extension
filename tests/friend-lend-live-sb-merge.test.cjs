// Regression: a friend-lent shiny copy saved in S.fl.copies must take the latest
// friends_list (bridge) offer's id, level, shiny, sb, rank and taste, mirroring the
// live game's I():
//   Object.assign(saveCopy, {id, level, shiny, sb, rank, taste, lent})
// The old merge consumed S.fl.copies first (marking uid as seen) and skipped the
// matching cached offer, so a copy without sb (-> +10% fallback) or an old sb:10
// stayed at +10% even when the live offer carried sb:20.
const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const root = path.join(__dirname, "..");
const rosterJs = fs.readFileSync(path.join(root, "extension/roster.js"), "utf8");
const safari = fs.readFileSync(path.join(root, "downloads/pokecatch-guide-safari.user.js"), "utf8");

const pick = (s, start, end) => {
  const a = s.indexOf(start), b = s.indexOf(end, a);
  assert.ok(a >= 0 && b > a, `missing slice ${start} .. ${end}`);
  return s.slice(a, b);
};
const dayKey = () => new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit",
}).format(new Date());
const SAVE_KEY = "gachamon-save-v1";
const CACHE_KEY = "pkcg-friend-lend-v1";

const UID = "f:friendJ:u1";

function baseSave(copy) {
  return {
    fmt: 2,
    mz: {m: [{uid: "own1", id: 25, level: 100, rank: 0, shiny: 0}]},
    team: ["own1"], eventTeams: {}, dex: {}, adv: {}, elite: {}, items: {},
    link: null, mega: {}, under: {},
    fl: {
      day: dayKey(), raid: 0, used: {}, under: {}, steps: {},
      fp: {friendJ: [50, "2026-12-01"]},
      copies: {[UID]: copy},
    },
  };
}

// S.fl.copies entry as written by the game when the mon was lent/placed in a team.
function savedCopy(extra = {}) {
  return {
    uid: UID, id: 612, level: 95, xp: 0, shiny: true, rank: 2,
    taste: {h: "atk", up: {atk: 10, def: 0, spa: 0, spd: 0, spe: 0}},
    lent: {from: "friendJ", name: "정수", u: "u1"},
    ...extra,
  };
}

// pkcg-friend-lend-v1 payload from the MAIN-world bridge (friends_list RPC observer).
function bridgeCache({sb = 20, rank = 3, level = 100, taste = {h: "spe", up: {spe: 10}}} = {}) {
  return {
    v: 1, updatedAt: Date.now(), source: "bridge-rpc",
    offers: [{
      uid: UID, monUid: "u1", id: 612, level, shiny: true, rank, taste, sb,
      friendUid: "friendJ", friendName: "정수", source: "bridge", points: 50,
    }],
    friends: {friendJ: {name: "정수", level: 3, levelName: "울트라 친구", lootHint: 0.1, points: 50}},
  };
}

// DOM-only picker scrape (cannot see sb or taste).
function pickerCache() {
  return {
    v: 1, updatedAt: Date.now(), source: "picker-dom",
    offers: [{
      uid: UID, monUid: "u1", id: 612, level: 100, shiny: true, rank: 3, taste: null,
      friendUid: "friendJ", friendName: "정수", source: "picker", points: 50,
    }],
    friends: {friendJ: {name: "정수", level: 3, levelName: "울트라 친구", lootHint: 0.1, points: 50}},
  };
}

function readRoster(save, cache, knownContext = null) {
  const store = {[SAVE_KEY]: JSON.stringify(save)};
  if (cache) store[CACHE_KEY] = JSON.stringify(cache);
  const document = {
    hidden: false,
    querySelector: () => null,
    querySelectorAll: () => [],
    getElementById: () => null,
  };
  const context = vm.createContext({
    console, JSON, Math, Date, Intl, Number, String, Array, Object, Set, Map, RegExp, Error, Boolean,
    localStorage: {
      getItem: key => (Object.hasOwn(store, key) ? store[key] : null),
      setItem: (key, value) => { store[key] = String(value); },
      removeItem: key => { delete store[key]; },
    },
    document, location: {origin: "https://pokecatch-online.app", href: "https://pokecatch-online.app/"},
    setTimeout, clearTimeout, performance: {now: () => Date.now()}, navigator: {},
    CustomEvent: class { constructor(type, options) { this.type = type; this.detail = options?.detail; } },
    URLSearchParams,
    window: {addEventListener() {}, removeEventListener() {}, dispatchEvent() {}},
  });
  vm.runInContext(rosterJs + "\nthis.roster = readGameRoster;", context);
  const result = context.roster({}, [], null, {}, knownContext, false, null, {}, {}, false, false, null, false, false);
  assert.equal(result.error, undefined);
  return result;
}
const readFriendLend = (save, cache) => readRoster(save, cache).friendLend;

test("bridge offer upgrades a saved shiny copy (sb undefined or old 10 -> live sb 20)", () => {
  for (const staleSb of [undefined, 10]) {
    const copy = savedCopy(staleSb === undefined ? {} : {sb: staleSb});
    const friendLend = readFriendLend(baseSave(copy), bridgeCache({sb: 20}));
    assert.equal(friendLend.copies.length, 1, "no duplicate copy for the same uid");
    const merged = friendLend.copies[0];
    assert.equal(merged.uid, UID);
    assert.equal(merged.sb, 20, `stale sb ${staleSb} must be overwritten by the live offer`);
    assert.equal(merged.shinyBonus, 0.2, "shiny stat bonus must be +20%");
    assert.equal(merged.rank, 3);
    assert.equal(merged.level, 100);
    assert.equal(merged.taste.h, "spe", "live taste wins over the saved copy's taste");
    assert.equal(merged.live, true);
    assert.equal(merged.source, "bridge");
    assert.equal(friendLend.liveCount, 1);
  }
});

test("picker DOM offer (sb/taste null) keeps the saved copy's sb and taste", () => {
  const copy = savedCopy({sb: 20});
  const friendLend = readFriendLend(baseSave(copy), pickerCache());
  assert.equal(friendLend.copies.length, 1);
  const merged = friendLend.copies[0];
  assert.equal(merged.sb, 20, "DOM offer cannot see sb, so the copy's sb stays");
  assert.equal(merged.shinyBonus, 0.2);
  assert.deepEqual(merged.taste && merged.taste.h, "atk", "DOM offer cannot see taste, so the copy's taste stays");
  assert.equal(merged.level, 100, "DOM offer's level still refreshes the copy");
  assert.equal(merged.rank, 3, "DOM offer's rank still refreshes the copy");
  assert.equal(merged.live, true);
  assert.equal(merged.source, "live");
});

test("legendary lend offers still never replace or add a copy", () => {
  const copy = savedCopy();
  const cache = bridgeCache();
  cache.offers[0].id = 150; // 뮤츠: isLegend -> Z() returns null in the live game
  const friendLend = readFriendLend(baseSave(copy), cache);
  assert.equal(friendLend.copies.length, 1);
  const kept = friendLend.copies[0];
  assert.equal(kept.source, "copy", "legendary offer is ignored; the saved copy is kept as-is");
  assert.equal(kept.level, 95);
  assert.equal(kept.rank, 2);
  assert.equal(kept.live, false);

  // Without a saved copy the legendary offer is skipped entirely (existing guard).
  const save = baseSave(copy);
  save.fl.copies = {};
  assert.equal(readFriendLend(save, cache).copies.length, 0);
});

test("Safari userscript embeds the same friend-lend merge", () => {
  const block = pick(rosterJs, "  const friendLendOffersByUid = new Map();", "  const friendLendCacheOffersCount = ");
  assert.ok(safari.includes(block), "Safari roster is out of sync with extension/roster.js");
});

test("authoritative bridge null bonus falls back to 10%, while explicit zero stays zero", () => {
  const save = baseSave(savedCopy({sb: 20}));
  for (const [sb, expected] of [[null, .1], [0, 0], [20, .2]]) {
    const merged = readFriendLend(save, bridgeCache({sb})).copies[0];
    assert.equal(merged.sb, sb);
    assert.equal(merged.shinyBonus, expected);
  }
  const omitted = bridgeCache();
  delete omitted.offers[0].sb;
  assert.equal(readFriendLend(save, omitted).copies[0].shinyBonus, .1);
});

test("effective taste changes refresh the roster even when all other lend stats are unchanged", () => {
  const save = baseSave(savedCopy({sb: 20}));
  const old = readRoster(save, bridgeCache());
  const nextCache = bridgeCache({taste: {h: "atk", up: {atk: 10}}});
  const fresh = readRoster(save, nextCache, old.contextKey);
  assert.notEqual(fresh.contextKey, old.contextKey);
  assert.equal(fresh.friendLend.copies[0].taste.h, "atk");
  // Timestamp-only or identical content changes do not reset a running calculation.
  const again = readRoster(save, nextCache, fresh.contextKey);
  assert.equal(again.unchanged, true);
  assert.equal(fresh.battleKey, old.battleKey);
});

test("Chrome friends_list observer preserves null, omitted, explicit zero and positive sb", async () => {
  const observerJs = fs.readFileSync(path.join(root, "extension/friend-lend-collector.js"), "utf8");
  const store = {};
  const payload = [{uid: "friendJ", status: "accepted", name: "정수", pts: 50, lend:
    [null, undefined, 0, 20].map((sb, u) => ({u, id: 612, level: 100, shiny: true, rank: 3, sb}))}];
  const window = {fetch: () => Promise.resolve({clone: () => ({json: () => Promise.resolve(payload)})})};
  const context = vm.createContext({window, localStorage: {
    getItem: key => store[key] ?? null, setItem: (key, value) => { store[key] = value; }
  }, document: {querySelector: () => null}, setTimeout, clearTimeout});
  vm.runInContext(observerJs, context);
  await window.fetch("https://example.invalid/rest/v1/rpc/friends_list");
  await new Promise(resolve => setImmediate(resolve));
  const cache = JSON.parse(store[CACHE_KEY]);
  assert.deepEqual(cache.offers.map(offer => offer.sb), [null, null, 0, 20]);
});
