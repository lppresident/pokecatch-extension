// Regression: game v0.6.401 a.FriendLend.MAX (qt = 3) — st(We) locks a lent copy when
// its own uid is in S.fl.used OR when the same friend already has 3 `f:<friendUid>:<monUid>`
// keys in S.fl.used today (the whole friend's lend list turns "⏱ 9 h" / Déjà emprunté).
// roster.js only checked used[uid], so the simulator recommended already-exhausted copies.
const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const root = path.join(__dirname, "..");
const read = name => fs.readFileSync(path.join(root, name), "utf8");
const rosterJs = read("extension/roster.js");
const friendLendJs = read("extension/friend-lend.js");
const safari = read("downloads/pokecatch-guide-safari.user.js");

const SAVE_KEY = "gachamon-save-v1";
const CACHE_KEY = "pkcg-friend-lend-v1";
const GAME_FRIENDS_KEY = "pokecatch-cloud-friends";
const dayKey = () => new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit",
}).format(new Date());

function loadFriendLend(source = friendLendJs) {
  const ctx = vm.createContext({Intl, Date});
  vm.runInContext(source + "\nthis.rules = friendLendRules; this.lock = friendLendLock;", ctx);
  return {rules: ctx.rules, lock: ctx.lock};
}

const FRIEND_LEND_RULES = "const friendLendRules = Object.freeze({";
const FRIEND_LEND_LOCK = "function friendLendLock(mon, used = {}) {";
const FRIEND_LEND_END = "return regionDone ? (regionDone(region) ? null : \"here\") : \"here\";\n}\n";
// Safari userscript embeds friend-lend.js verbatim (minus the "use strict" header), twice.
const safariFriendLendBlocks = () => {
  const blocks = [];
  let from = 0;
  while (true) {
    const start = safari.indexOf(FRIEND_LEND_RULES, from);
    if (start < 0) break;
    const lock = safari.indexOf(FRIEND_LEND_LOCK, start);
    const end = safari.indexOf(FRIEND_LEND_END, lock) + FRIEND_LEND_END.length;
    blocks.push(safari.slice(start, end));
    from = end;
  }
  return blocks;
};

test("friendLendRules exposes MAX_PER_FRIEND = 3 (a.FriendLend.MAX)", () => {
  const sources = [["extension/friend-lend.js", friendLendJs], ...safariFriendLendBlocks().map((block, i) => [`Safari embed #${i + 1}`, block])];
  assert.equal(sources.length, 3, "two Safari embeds");
  for (const [name, source] of sources) {
    const {rules} = loadFriendLend(source);
    assert.equal(rules.MAX_PER_FRIEND, 3, `${name} MAX_PER_FRIEND`);
    assert.equal(rules.MAX_LENT, 4, `${name} keeps MAX_LENT`);
  }
});

test("friendLendLock mirrors a.FriendLend.st(): own uid, then same-friend daily cap of 3", () => {
  for (const [name, source] of [["extension/friend-lend.js", friendLendJs], ...safariFriendLendBlocks().map((block, i) => [`Safari embed #${i + 1}`, block])]) {
    assert.equal(testLockCases(loadFriendLend(source).lock), true, `${name} lock cases`);
  }
});

function testLockCases(lock) {
  const mon = (uid, from) => ({uid, lent: {from, u: uid.split(":")[2], name: "친구#1", }, regionOk: true});
  const a1 = mon("f:friendA:m1", "friendA");
  const a2 = mon("f:friendA:m2", "friendA");
  const b1 = mon("f:friendB:m1", "friendB");

  // Own uid in used -> used.
  assert.equal(lock(a1, {"f:friendA:m1": 1}), "used");
  // Two used keys from the same friend are below the cap: still borrowable.
  assert.equal(lock(a2, {"f:friendA:m1": 1, "f:friendA:m3": 1}), null);
  // Three used keys from the same friend lock every lend of that friend, even an unused uid.
  assert.equal(lock(a2, {"f:friendA:m1": 1, "f:friendA:m3": 1, "f:friendA:m4": 1}), "used");
  // Another friend's used keys do not count toward this friend.
  const twoB = {"f:friendB:m2": 1, "f:friendB:m3": 1};
  assert.equal(lock(a1, twoB), null);
  assert.equal(lock(b1, {"f:friendA:m1": 1, "f:friendA:m2": 1, "f:friendA:m3": 1}), null);
  assert.equal(lock(b1, {...twoB, "f:friendB:m4": 1}), "used");
  // Own non-lent Pokémon is never locked by a lend.
  assert.equal(lock({uid: "own1", regionOk: true}, {"f:friendA:m1": 1, "f:friendA:m2": 1, "f:friendA:m3": 1}), null);
  // Region uncleared still reports "region" first (same order as the game's lock).
  assert.equal(lock({...a2, regionOk: false}, {"f:friendA:m1": 1, "f:friendA:m2": 1, "f:friendA:m3": 1}), "region");
  // lentFrom works without lent.from, and a uid without a friend segment stays unlocked.
  assert.equal(lock({uid: "f:friendA:m9", lent: {u: "m9"}, lentFrom: "friendA", regionOk: true},
    {"f:friendA:m1": 1, "f:friendA:m2": 1, "f:friendA:m3": 1}), "used");
  assert.equal(lock({uid: "weird", lent: {u: "x"}, regionOk: true}, {"f:friendA:m1": 1}), null);
  return true;
}

function readRoster(used) {
  const save = {
    fmt: 2,
    mz: {m: [{uid: "own1", id: 25, level: 100, rank: 0, shiny: 0}]},
    team: ["own1"], eventTeams: {}, dex: {}, adv: {}, elite: {}, items: {},
    link: null, mega: {}, under: {},
    fl: {day: dayKey(), raid: 0, used, under: {}, steps: {}, fp: {}, copies: {}},
  };
  const cloud = {user: "auth-user-1", at: Date.now(), friends: [
    {uid: "friendA", status: "accepted", name: "정수#1234", since: "2026-12-01", pts: 50, fpIn: [0, "2026-12-01"],
      lend: [{u: "m1", id: 612, level: 100, shiny: true, sb: 16, rank: 5},
        {u: "m2", id: 376, level: 100, shiny: false, rank: 4}]},
    {uid: "friendB", status: "accepted", name: "형래#5678", since: "2026-12-01", pts: 50, fpIn: [0, "2026-12-01"],
      lend: [{u: "b1", id: 612, level: 100, shiny: false, rank: 5}]},
  ]};
  const store = {[SAVE_KEY]: JSON.stringify(save), [GAME_FRIENDS_KEY]: JSON.stringify(cloud)};
  const document = {hidden: false, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null};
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
  const result = context.roster({}, [], null, {}, null, false, null, {}, {}, false, false, null, false, false);
  assert.equal(result.error, undefined);
  return result;
}

test("roster marks every lend of a friend usedToday once 3 of that friend's keys are used", () => {
  const threeForA = readRoster({"f:friendA:m1": 1, "f:friendA:m3": 1, "f:friendA:m4": 1});
  const a1 = threeForA.friendLend.copies.find(copy => copy.uid === "f:friendA:m1");
  const a2 = threeForA.friendLend.copies.find(copy => copy.uid === "f:friendA:m2");
  const b1 = threeForA.friendLend.copies.find(copy => copy.uid === "f:friendB:b1");
  assert.equal(a1.usedToday, true);
  assert.equal(a2.usedToday, true, "same friend 3-used cap locks the remaining unused copy");
  assert.equal(b1.usedToday, false, "another friend's copies stay available");
  // Locked copies expose no simulation eligibility (usedToday drives available).
  assert.equal(threeForA.captured.find(mon => mon.guideUid === "f:friendA:m2").usedToday, true);
  assert.equal(threeForA.captured.find(mon => mon.guideUid === "f:friendA:m2").elite, false);
  assert.equal(threeForA.captured.find(mon => mon.guideUid === "f:friendB:b1").usedToday, false);

  const twoForA = readRoster({"f:friendA:m1": 1, "f:friendA:m3": 1});
  assert.equal(twoForA.friendLend.copies.find(copy => copy.uid === "f:friendA:m1").usedToday, true);
  assert.equal(twoForA.friendLend.copies.find(copy => copy.uid === "f:friendA:m2").usedToday, false, "below cap stays available");
  assert.equal(twoForA.friendLend.copies.find(copy => copy.uid === "f:friendB:b1").usedToday, false);
});

test("roster.js and Safari embed carry MAX_PER_FRIEND: 3 and the per-friend cap check", () => {
  for (const [name, source] of [["extension/roster.js", rosterJs], ["Safari userscript", safari]]) {
    assert.match(source, /MAX_PER_FRIEND:\s*3/, `${name} MAX_PER_FRIEND`);
    assert.ok(source.includes("function friendLendFriendUsedCount(friendUid)"), `${name} helper`);
    assert.ok(source.includes("friendLendFriendUsedCount(friendUid) >= friendLendRules.MAX_PER_FRIEND"), `${name} usedToday`);
    assert.ok(!source.includes("usedToday: Boolean(friendLendUsed[uid]),"), `${name} old usedToday removed`);
  }
});

test("Safari embeds match extension modules for the changed friend-lend and roster blocks", () => {
  const embed = friendLendJs.replace(/^"use strict";\n\n/, "");
  const rulesBlock = embed.slice(embed.indexOf(FRIEND_LEND_RULES), embed.indexOf("// a.FriendLend resets day locks"));
  const lockBlock = embed.slice(embed.indexOf(FRIEND_LEND_LOCK), embed.indexOf(FRIEND_LEND_END) + FRIEND_LEND_END.length);
  assert.equal(safari.split(rulesBlock).length - 1, 2, "both Safari friend-lend embeds carry the new rules block");
  assert.equal(safari.split(lockBlock).length - 1, 2, "both Safari friend-lend embeds carry the new lock");
  for (const block of safariFriendLendBlocks()) {
    assert.ok(block.startsWith(rulesBlock), "Safari embed starts with the rules block");
    assert.ok(block.endsWith(lockBlock), "Safari embed lock matches source");
  }

  const rosterRules = rosterJs.slice(rosterJs.indexOf("const friendLendRules = {"), rosterJs.indexOf("// v0.6.331 night bonus"));
  assert.ok(safari.includes(rosterRules), "Safari roster embed carries the new roster friendLendRules");
  const rosterHelper = rosterJs.slice(rosterJs.indexOf("// a.FriendLend.st(): a copy is locked"), rosterJs.indexOf("const friendLendUnder"));
  assert.ok(safari.includes(rosterHelper), "Safari roster embed carries the per-friend used count helper");
});
