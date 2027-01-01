// Regression: the game writes localStorage["pokecatch-cloud-friends"] =
// {user, at, friends:[...]} after cloud_load / friends_list (SOLO). Each accepted
// friend's lend[] carries the owner's shiny-dex bonus (sb 0..20), rank, taste and
// level even before the mon is placed in a team. roster.js must read that cache and
// merge its offers over older bridge/DOM cache entries, without letting the volatile
// "at" timestamp reset a running simulation.
const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const root = path.join(__dirname, "..");
const rosterJs = fs.readFileSync(path.join(root, "extension/roster.js"), "utf8");
const collectorJs = fs.readFileSync(path.join(root, "extension/friend-lend-collector.js"), "utf8");
const popupJs = fs.readFileSync(path.join(root, "extension/popup.js"), "utf8");
const safari = fs.readFileSync(path.join(root, "downloads/pokecatch-guide-safari.user.js"), "utf8");

const SAVE_KEY = "gachamon-save-v1";
const CACHE_KEY = "pkcg-friend-lend-v1";
const GAME_FRIENDS_KEY = "pokecatch-cloud-friends";
const CLOUD_USER_KEY = "pokecatch-cloud-user";
const pick = (s, start, end) => {
  const a = s.indexOf(start), b = s.indexOf(end, a);
  assert.ok(a >= 0 && b > a, `missing slice ${start} .. ${end}`);
  return s.slice(a, b);
};
const dayKey = () => new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit",
}).format(new Date());

function baseSave({copies = {}, fp = {}} = {}) {
  return {
    fmt: 2,
    mz: {m: [{uid: "own1", id: 25, level: 100, rank: 0, shiny: 0}]},
    team: ["own1"], eventTeams: {}, dex: {}, adv: {}, elite: {}, items: {},
    link: null, mega: {}, under: {},
    fl: {day: dayKey(), raid: 0, used: {}, under: {}, steps: {}, fp, copies},
  };
}

function cloudFriends({at = Date.now(), user = "auth-user-1", friends = []} = {}) {
  return {user, at, friends};
}
function acceptedFriend(over = {}) {
  return {
    uid: "friendA", status: "accepted", name: "정수#1234", since: "2026-12-01",
    pts: 50, fpIn: [0, "2026-12-01"], lend: [], ...over,
  };
}
const TASTE_SPE = {h: "spe", up: {atk: 0, def: 0, spa: 0, spd: 0, spe: 10}};

function readRoster(save, {cache = null, cloud = null, cloudUser = null, knownContext = null, doc = null, clock = null, observed = null} = {}) {
  const store = {[SAVE_KEY]: JSON.stringify(save)};
  if (cache) store[CACHE_KEY] = JSON.stringify(cache);
  if (cloud !== null) store[GAME_FRIENDS_KEY] = typeof cloud === "string" ? cloud : JSON.stringify(cloud);
  if (cloudUser !== null) store[CLOUD_USER_KEY] = JSON.stringify(cloudUser);
  if (clock !== null) store["pokecatch.clock"] = String(clock);
  if (observed !== null) store["pkcg-friend-lend-used-v1"] = observed;
  const document = doc ?? {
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
  return {result, store};
}

test("pokecatch-cloud-friends alone (no bridge cache, no S.fl.copies) gives exact sb, rank, taste and level", () => {
  const save = baseSave({fp: {friendA: [50, "2026-12-01"]}});
  const cloud = cloudFriends({friends: [
    acceptedFriend({lend: [
      {u: "m1", id: 612, level: 95, shiny: true, sb: 20, rank: 3, taste: TASTE_SPE},
      {u: "m2", id: 25, level: 100, shiny: true, sb: 0},
      {u: "m3", id: 1, level: 5, shiny: false},
    ]}),
    acceptedFriend({uid: "friendB", status: "pending", name: "대기#9999", lend: [
      {u: "p1", id: 612, level: 100, shiny: true, sb: 20},
    ]}),
  ]});
  const {result, store} = readRoster(save, {cloud});
  const friendLend = result.friendLend;
  assert.equal(friendLend.available, true);
  assert.equal(friendLend.copies.length, 3, "pending friend and non-lent rows are ignored");
  assert.equal(friendLend.liveCount, 3);
  assert.equal(friendLend.cacheSource, "cloud-friends");

  const m1 = friendLend.copies.find(copy => copy.uid === "f:friendA:m1");
  assert.ok(m1, "accepted friend's lend[] becomes a live copy");
  assert.equal(m1.sb, 20);
  assert.equal(m1.shinyBonus, 0.2);
  assert.equal(m1.shinyBonusEstimated, false);
  assert.equal(m1.rank, 3);
  assert.equal(m1.level, 95);
  assert.equal(m1.taste.h, "spe");
  assert.equal(m1.taste.up.spe, 10);
  assert.equal(m1.friendName, "정수", "#tag is stripped from the friend name");
  assert.equal(m1.points, 100, "pts 50 + local fp row 50 for the same since");
  assert.equal(m1.levelIndex, 4, "100 points = 울트라 친구 (level 4)");
  assert.equal(m1.live, true);
  assert.equal(m1.source, "bridge");

  const m2 = friendLend.copies.find(copy => copy.uid === "f:friendA:m2");
  assert.equal(m2.sb, 0);
  assert.equal(m2.shinyBonus, 0);
  assert.equal(m2.shinyBonusEstimated, false);
  assert.equal(m2.rank, 0);
  assert.equal(m2.level, 100);
  assert.equal(m2.taste, null);

  const m3 = friendLend.copies.find(copy => copy.uid === "f:friendA:m3");
  assert.equal(m3.shiny, false);
  assert.equal(m3.sb, null);
  assert.equal(m3.shinyBonus, undefined);
  assert.equal(m3.shinyBonusEstimated, false);
  assert.equal(friendLend.copies.some(copy => copy.uid.startsWith("f:friendB:")), false);

  const written = JSON.parse(store[CACHE_KEY]);
  assert.equal(written.source, "cloud-friends");
  const m1Offer = written.offers.find(offer => offer.uid === "f:friendA:m1");
  assert.equal(m1Offer.sb, 20);
  assert.equal(m1Offer.sbPresent, true);
  assert.equal(m1Offer.source, "bridge");
  assert.equal(written.friends.friendA.since, "2026-12-01");
  assert.equal(written.friends.friendA.points, 100);
});

test("sb:0 stays 0 while omitted sb falls back to +10%; legendary lends are rejected", () => {
  const save = baseSave();
  const cloud = cloudFriends({friends: [acceptedFriend({lend: [
    {u: "zero", id: 612, level: 100, shiny: true, sb: 0, rank: 2},
    {u: "omitted", id: 612, level: 99, shiny: true},
    {u: "nullsb", id: 612, level: 98, shiny: true, sb: null},
    {u: "legend", id: 150, level: 100, shiny: true, sb: 20},
  ]})]});
  const {result, store} = readRoster(save, {cloud});
  const byUid = Object.fromEntries(result.friendLend.copies.map(copy => [copy.uid, copy]));

  assert.equal(byUid["f:friendA:zero"].sb, 0);
  assert.equal(byUid["f:friendA:zero"].shinyBonus, 0);
  assert.equal(byUid["f:friendA:zero"].shinyBonusEstimated, false);
  assert.equal(byUid["f:friendA:omitted"].sb, null);
  assert.equal(byUid["f:friendA:omitted"].shinyBonus, 0.1);
  assert.equal(byUid["f:friendA:omitted"].shinyBonusEstimated, true);
  assert.equal(byUid["f:friendA:nullsb"].sb, null);
  assert.equal(byUid["f:friendA:nullsb"].shinyBonus, 0.1);
  assert.equal(byUid["f:friendA:nullsb"].shinyBonusEstimated, true);
  assert.equal(byUid["f:friendA:legend"], undefined, "전설 대여 불가 guard stays");

  const offers = JSON.parse(store[CACHE_KEY]).offers;
  assert.equal(offers.find(offer => offer.uid === "f:friendA:zero").sbPresent, true);
  assert.equal(offers.find(offer => offer.uid === "f:friendA:omitted").sbPresent, false);
  assert.equal(offers.some(offer => offer.uid === "f:friendA:legend"), false);
});

test("malformed or other-account cloud-friends falls back silently to the existing cache", () => {
  const save = baseSave();
  const cache = {
    v: 1, updatedAt: 1, source: "bridge-rpc",
    offers: [{uid: "f:friendJ:u1", monUid: "u1", id: 612, level: 100, shiny: true, rank: 2,
      taste: null, sb: 16, sbPresent: true, friendUid: "friendJ", friendName: "정수", source: "bridge", points: 50}],
    friends: {friendJ: {name: "정수", level: 3, levelName: "울트라 친구", lootHint: 0.1, points: 50}},
  };
  for (const cloud of ["{not json", JSON.stringify([{uid: "x"}]), JSON.stringify({user: "u", at: 1, friends: "nope"}), JSON.stringify({at: 1, friends: []})]) {
    const {result} = readRoster(save, {cache, cloud});
    assert.equal(result.friendLend.copies.length, 1, `malformed cloud cache must be ignored: ${cloud.slice(0, 30)}`);
    assert.equal(result.friendLend.copies[0].sb, 16);
  }
  // Leftover cache from another signed-in account is rejected via pokecatch-cloud-user.
  const other = cloudFriends({user: "auth-user-1", friends: [acceptedFriend({lend: [{u: "m1", id: 612, level: 100, shiny: true, sb: 20}]})]});
  const {result} = readRoster(save, {cache: null, cloud: other, cloudUser: {user: "auth-user-2"}});
  assert.equal(result.friendLend.copies.length, 0);
  // Same account passes the check.
  const same = readRoster(save, {cloud: other, cloudUser: {user: "auth-user-1"}});
  assert.equal(same.result.friendLend.copies.length, 1);
  assert.equal(same.result.friendLend.copies[0].shinyBonus, 0.2);
});

test("cloud-friends offers beat stale cache and DOM offers", () => {
  const save = baseSave({copies: {}});
  const cache = {
    v: 1, updatedAt: 1, source: "picker-dom",
    offers: [{uid: "f:friendA:m1", monUid: "m1", id: 612, level: 100, shiny: true, rank: 3,
      taste: null, friendUid: "friendA", friendName: "정수", source: "picker", points: 50}],
    friends: {friendA: {name: "정수", level: 3, levelName: "울트라 친구", lootHint: 0.1, points: 50}},
  };
  const cloud = cloudFriends({friends: [acceptedFriend({lend: [
    {u: "m1", id: 612, level: 95, shiny: true, sb: 20, rank: 3, taste: TASTE_SPE},
  ]})]});
  const {result} = readRoster(save, {cache, cloud});
  assert.equal(result.friendLend.copies.length, 1);
  assert.equal(result.friendLend.copies[0].sb, 20, "cloud sb replaces the DOM-only cache offer");
  assert.equal(result.friendLend.copies[0].shinyBonus, 0.2);
  assert.equal(result.friendLend.copies[0].taste.h, "spe");
  assert.equal(result.friendLend.copies[0].source, "bridge");
  assert.equal(result.friendLend.copies[0].level, 95);
});

test("changing pokecatch-cloud-friends.at does not change friendLendKey (running simulation stays)", () => {
  const save = baseSave({fp: {friendA: [50, "2026-12-01"]}});
  const lend = [{u: "m1", id: 612, level: 95, shiny: true, sb: 20, rank: 3, taste: TASTE_SPE}];
  const firstRun = readRoster(save, {cloud: cloudFriends({at: Date.now(), friends: [acceptedFriend({lend})]})});
  const first = firstRun.result;
  assert.equal(first.friendLend.copies[0].sb, 20);
  const cache = JSON.parse(firstRun.store[CACHE_KEY]);
  assert.equal(cache.offers[0].sb, 20);

  for (const at of [Date.now() - 5 * 60 * 1000, Date.now() - 61 * 60 * 1000, Date.now() - 90 * 60 * 1000]) {
    const cloud = cloudFriends({at, friends: [acceptedFriend({lend})]});
    const again = readRoster(save, {cache, cloud, knownContext: first.contextKey}).result;
    assert.equal(again.unchanged, true, `at=${at} must not reset the context`);
    assert.equal(again.contextKey, first.contextKey);
    const rerunRun = readRoster(save, {cache, cloud});
    assert.equal(rerunRun.result.battleKey, first.battleKey, `at=${at} must not change the battle key`);
    assert.equal(JSON.parse(rerunRun.store[CACHE_KEY]).updatedAt, cache.updatedAt, `at=${at} must not rewrite the cache`);
  }
  // A real sb change must still refresh the context.
  const changedRun = readRoster(save, {
    cache,
    cloud: cloudFriends({friends: [acceptedFriend({lend: [{...lend[0], sb: 10}]})]}),
    knownContext: first.contextKey,
  });
  const changed = changedRun.result;
  assert.notEqual(changed.unchanged, true);
  assert.notEqual(changed.contextKey, first.contextKey);
  assert.equal(changed.friendLend.copies[0].shinyBonus, 0.1);
  assert.equal(JSON.parse(changedRun.store[CACHE_KEY]).offers[0].sb, 10);

  const keyBlock = pick(rosterJs, "const friendLendKey = JSON.stringify([rawFriendLend?.day ?? null", "]);");
  for (const volatile of ["friendLendGameCache", "friendLendGameFresh", "friendLendGameOffers", ".at"]) {
    assert.ok(!keyBlock.includes(volatile), `volatile cloud-friends field leaked into friendLendKey: ${volatile}`);
  }
});

test("collector observes cloud_load {friends:[...]} and RPC_PATTERN matches cloud_load only", async () => {
  const store = {};
  const bodies = new Map([
    ["https://proj.supabase.co/rest/v1/rpc/cloud_load", {save: {big: true}, friends: [{
      uid: "friendA", status: "accepted", name: "정수#1234", since: "2026-12-01", pts: 50,
      lend: [{u: "m1", id: 612, level: 95, shiny: true, sb: 20, rank: 3, taste: TASTE_SPE},
        {u: "m2", id: 25, level: 100, shiny: true, sb: 0}],
    }]}],
    ["https://proj.supabase.co/rest/v1/rpc/cloud_save", {ok: true}],
  ]);
  const window = {fetch: url => Promise.resolve({clone: () => ({json: () => Promise.resolve(bodies.get(url))})})};
  const context = vm.createContext({
    window,
    localStorage: {getItem: key => store[key] ?? null, setItem: (key, value) => { store[key] = String(value); }},
    document: {querySelector: () => null, querySelectorAll: () => []},
    setTimeout, clearTimeout, MutationObserver: class { observe() {} },
  });
  vm.runInContext(collectorJs, context);

  await window.fetch("https://proj.supabase.co/rest/v1/rpc/cloud_save");
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(store[CACHE_KEY], undefined, "cloud_save is not a friends payload");

  await window.fetch("https://proj.supabase.co/rest/v1/rpc/cloud_load");
  await new Promise(resolve => setImmediate(resolve));
  const cache = JSON.parse(store[CACHE_KEY]);
  assert.deepEqual(cache.offers.map(offer => offer.uid), ["f:friendA:m1", "f:friendA:m2"]);
  assert.deepEqual(cache.offers.map(offer => offer.sb), [20, 0]);
  assert.deepEqual(cache.offers.map(offer => offer.sbPresent), [true, true]);
  assert.equal(cache.offers[0].taste.h, "spe");
  assert.equal(cache.friends.friendA.points, 50);
  assert.equal(cache.friends.friendA.since, "2026-12-01");
  assert.match(collectorJs, /friends_list\|cloud_load\|friend_request/);
});

function domElement(over = {}) {
  return {
    hidden: false, className: "", dataset: {}, textContent: "", nextElementSibling: null,
    querySelector: () => null, querySelectorAll: () => [], getAttribute: () => null,
    ...over,
  };
}
function pickerDocument(cellUid, {id = 612, shiny = true, rank = " II ", levelName = "울트라 친구", title = "정수의 대여"} = {}) {
  const img = {dataset: {id: String(id)}, getAttribute: name => name === "src" ? `/assets/pokemon/${shiny ? "shiny/" : ""}${id}.png?i=1` : null};
  const rankNode = {textContent: rank};
  const cell = domElement({
    dataset: {uid: cellUid},
    getAttribute: name => name === "title" ? `뮤츠 · Lv.95 · ${title}` : null,
    querySelector: selector => {
      if (selector === ".sprbox img" || selector === "img[data-id]") return img;
      if (selector === ".rk-n") return rankNode;
      if (selector === ".lvl:not(.evt-cd)") return {textContent: "95"};
      return null;
    },
  });
  const grid = domElement({className: "evt-lend-grid", querySelectorAll: selector => selector === ".pc-cell[data-uid]" ? [cell] : []});
  const head = domElement({
    nextElementSibling: grid,
    querySelector: selector => {
      if (selector === "b") return {textContent: levelName};
      if (selector === "em") return {textContent: "10%"};
      if (selector === ".fg-g") return {className: "fg-g", querySelector: () => null};
      return null;
    },
  });
  const lend = domElement({
    querySelectorAll: selector => selector === ".evt-lend-lv" ? [head] : [],
    querySelector: selector => selector === ".pc-cell[data-uid]" ? cell : null,
  });
  return {
    querySelector: selector => selector === "#evt-lend" ? lend : selector === "#evt-pick.open" ? domElement() : null,
    querySelectorAll: () => [],
  };
}

test("collector DOM merge does not transfer hidden stats across different species", () => {
  const store = {
    [CACHE_KEY]: JSON.stringify({
      v: 1, updatedAt: 1, source: "bridge-rpc",
      offers: [{uid: "f:friendA:m1", monUid: "m1", id: 25, level: 100, shiny: true, rank: 2,
        taste: TASTE_SPE, sb: 18, sbPresent: true, friendUid: "friendA", friendName: "정수", source: "bridge", points: 50}],
      friends: {friendA: {name: "정수", level: 3, levelName: "울트라 친구", lootHint: 0.1, points: 50}},
    }),
  };
  const timers = [];
  const window = {XMLHttpRequest: undefined};
  const context = vm.createContext({
    window,
    localStorage: {getItem: key => store[key] ?? null, setItem: (key, value) => { store[key] = String(value); }},
    document: pickerDocument("f:friendA:m1", {id: 612, shiny: true, rank: " II "}),
    setTimeout: fn => { timers.push(fn); return timers.length; }, clearTimeout() {},
    MutationObserver: class { observe() {} },
  });
  vm.runInContext(collectorJs, context);
  assert.ok(timers.length >= 1, "collector schedules the DOM scrape");
  timers.pop()();

  const cache = JSON.parse(store[CACHE_KEY]);
  const offer = cache.offers.find(entry => entry.uid === "f:friendA:m1");
  assert.equal(offer.id, 612, "picker scrape refreshes the visible form id");
  assert.equal(offer.sb, null);
  assert.equal(offer.sbPresent, undefined);
  assert.equal(offer.taste, null);
  assert.equal(offer.source, "picker");
});

test("Safari copy contains the cloud-friends reader, cloud_load collector and the fixed hint", () => {
  assert.ok(safari.includes(`"pokecatch-cloud-friends"`));
  assert.ok(safari.includes("function friendLendReadGameFriends()"));
  assert.ok(safari.includes("friends_list|cloud_load|friend_request"));
  const rosterBlock = pick(rosterJs, "  const FRIEND_LEND_CACHE_KEY = \"pkcg-friend-lend-v1\";", "  function readBattleSprite(");
  assert.ok(safari.includes(rosterBlock), "Safari roster cloud-friends block is out of sync");
  assert.ok(safari.includes("⟳(Actualiser)"));
  assert.ok(popupJs.includes("⟳(Actualiser)"));
  assert.ok(!popupJs.includes("게임 친구 탭을 열어 목록을 새로 읽은 뒤"));
});

test("Safari legacy DOM collector no longer erases sb/sbPresent/taste/since", () => {
  const legacy = pick(safari, "// ---- v0.4.58 · friend-lend DOM collector (Safari content world, read-only)", "\n\"use strict\";\n\nconst inGameFeatureNames");
  assert.ok(legacy.includes("sbPresent: prev?.sbPresent"));
  assert.ok(legacy.includes("since: info.since != null ? info.since : prev.since ?? null"));
  assert.ok(legacy.includes("since: info.since ?? null}"));
  assert.ok(!legacy.includes("points: info.points != null ? info.points : prev.points};"), "normalizeFriends must keep since");

  const store = {
    [CACHE_KEY]: JSON.stringify({
      v: 1, updatedAt: 1, source: "bridge-rpc",
      offers: [{uid: "f:friendA:m1", monUid: "m1", id: 612, level: 100, shiny: true, rank: 2,
        taste: TASTE_SPE, sb: 20, sbPresent: true, friendUid: "friendA", friendName: "정수", source: "bridge", points: 50}],
      friends: {friendA: {name: "정수", level: 3, levelName: "울트라 친구", lootHint: 0.1, points: 50, since: "2026-12-01"}},
    }),
  };
  const timers = [];
  const context = vm.createContext({
    localStorage: {getItem: key => store[key] ?? null, setItem: (key, value) => { store[key] = String(value); }},
    document: pickerDocument("f:friendA:m1", {id: 612, shiny: true, rank: " II "}),
    setTimeout: fn => { timers.push(fn); return timers.length; }, clearTimeout() {},
    MutationObserver: class { observe() {} },
  });
  vm.runInContext(legacy, context);
  assert.ok(timers.length >= 1, "legacy collector schedules its scrape");
  timers.pop()();

  const cache = JSON.parse(store[CACHE_KEY]);
  const offer = cache.offers.find(entry => entry.uid === "f:friendA:m1");
  assert.equal(offer.sb, 20, "legacy DOM scrape keeps sb");
  assert.equal(offer.sbPresent, true, "legacy DOM scrape keeps sbPresent");
  assert.equal(offer.taste.h, "spe", "legacy DOM scrape keeps taste");
  assert.equal(offer.source, "bridge");
  assert.equal(cache.friends.friendA.since, "2026-12-01", "normalizeFriends keeps since");
  assert.equal(cache.friends.friendA.points, 50);
});

test("REVIEW: an older game-cache record must not replace a newer bridge record", () => {
  const now=Date.now();
  const cache={v:1,updatedAt:now,source:"bridge-rpc",offers:[{uid:"f:friendA:m1",monUid:"m1",id:612,level:100,shiny:true,sb:20,sbPresent:true,rank:5,taste:TASTE_SPE,friendUid:"friendA",friendName:"정수",source:"bridge",points:50}],friends:{}};
  const cloud=cloudFriends({at:now-2*60*60*1000,friends:[acceptedFriend({lend:[{u:"m1",id:612,level:95,shiny:true,sb:6,rank:3}]})]});
  const {result}=readRoster(baseSave(),{cache,cloud});
  assert.equal(result.friendLend.copies[0].sb,20,"newer bridge bonus should win");
});

test("REVIEW: a fresh authoritative empty lending list must not retain old unavailable offers", () => {
  const cache={v:1,updatedAt:1,source:"bridge-rpc",offers:[{uid:"f:friendA:m1",monUid:"m1",id:612,level:100,shiny:true,sb:20,sbPresent:true,rank:5,taste:TASTE_SPE,friendUid:"friendA",friendName:"정수",source:"bridge",points:50}],friends:{}};
  const cloud=cloudFriends({friends:[acceptedFriend({lend:[]})]});
  const {result}=readRoster(baseSave(),{cache,cloud});
  assert.equal(result.friendLend.copies.length,0,"friend stopped lending; no offer should remain");
});

// v0.6.401 FriendLend.lentNow(): 친구 대여 목록은 e(종료일)·f(시작일) 날짜 경계로 걸러지고
// 새 목록 항목은 i를 id로 싣는다. 파리 자정이 지나면 바뀐 목록이 그대로 보인다.
test("v0.6.401 lentNow: friend.lend 의 e/f 날짜를 오늘(파리) 기준으로 거르고 i를 id로 읽는다", () => {
  const today = dayKey();
  const next = new Date(Date.parse(today + "T00:00:00Z") + 864e5).toISOString().slice(0, 10);
  const prev = new Date(Date.parse(today + "T00:00:00Z") - 864e5).toISOString().slice(0, 10);
  const cloud = cloudFriends({friends: [acceptedFriend({lend: [
    {u: "keep", id: 25, level: 100, shiny: false, e: next},
    {u: "expired", id: 26, level: 100, shiny: false, e: today},
    {u: "future", id: 27, level: 100, shiny: false, f: next},
    {u: "fromToday", id: 28, level: 100, shiny: false, f: today},
    {u: "renamed", i: 29, level: 100, shiny: false, f: prev, e: next},
    {u: "noDates", id: 30, level: 100, shiny: false},
  ]})]});
  const {result} = readRoster(baseSave(), {cloud});
  const byUid = Object.fromEntries(result.friendLend.copies.map(copy => [copy.uid, copy]));
  assert.deepEqual(Object.keys(byUid).sort(), ["f:friendA:fromToday", "f:friendA:keep", "f:friendA:noDates", "f:friendA:renamed"]);
  assert.equal(byUid["f:friendA:renamed"].id, 29, "i가 id로 읽힌다");
  assert.equal(byUid["f:friendA:renamed"].level, 100);
});

test("v0.6.401 lentNow: cloud_load 수집기도 e/f를 거르고 i를 id로 싣는다", async () => {
  const today = dayKey();
  const next = new Date(Date.parse(today + "T00:00:00Z") + 864e5).toISOString().slice(0, 10);
  const store = {};
  const bodies = new Map([["https://proj.supabase.co/rest/v1/rpc/cloud_load", {save: {}, friends: [{
    uid: "friendA", status: "accepted", name: "정수#1234", since: "2026-12-01", pts: 50,
    lend: [
      {u: "keep", id: 25, level: 100, e: next},
      {u: "expired", id: 26, level: 100, e: today},
      {u: "future", id: 27, level: 100, f: next},
      {u: "renamed", i: 29, level: 100, f: today, e: next},
    ],
  }]}]]);
  const window = {fetch: url => Promise.resolve({clone: () => ({json: () => Promise.resolve(bodies.get(url))})})};
  const context = vm.createContext({
    window,
    localStorage: {getItem: key => store[key] ?? null, setItem: (key, value) => { store[key] = String(value); }},
    document: {querySelector: () => null, querySelectorAll: () => []},
    setTimeout, clearTimeout, MutationObserver: class { observe() {} },
  });
  vm.runInContext(collectorJs, context);
  await window.fetch("https://proj.supabase.co/rest/v1/rpc/cloud_load");
  await new Promise(resolve => setImmediate(resolve));
  const cache = JSON.parse(store[CACHE_KEY]);
  assert.deepEqual(cache.offers.map(offer => [offer.uid, offer.id]), [["f:friendA:keep", 25], ["f:friendA:renamed", 29]]);
  assert.equal(cache.snapshot.scheduledOffers.length, 4);
  assert.equal(cache.snapshot.scheduledOffers.find(x => x.monUid === "future").f, next);
});

test("v0.6.401 cached friend schedule crosses Paris midnight without another cloud response", () => {
  const today = dayKey();
  const prev = new Date(Date.parse(today + "T00:00:00Z") - 864e5).toISOString().slice(0, 10);
  const at = Date.parse(prev + "T12:00:00Z");
  const old = {uid: "f:friendA:old", monUid:"old", id:25, level:100, friendUid:"friendA", e:today};
  const next = {uid: "f:friendA:next", monUid:"next", id:26, level:100, friendUid:"friendA", f:today};
  const friends = {friendA:{name:"정수",level:3,points:50}};
  const cache = {v:1,source:"bridge-rpc",updatedAt:at,offers:[old],friends,
    snapshot:{at,source:"bridge-rpc",user:"auth-user-1",offers:[old],scheduledOffers:[old,next],friends}};
  const {result, store} = readRoster(baseSave(), {cache, cloudUser:{user:"auth-user-1"}});
  assert.deepEqual(Array.from(result.friendLend.copies,x=>x.uid), ["f:friendA:next"]);
  const persisted=JSON.parse(store[CACHE_KEY]);
  assert.deepEqual(persisted.offers.map(x=>x.uid), ["f:friendA:next"]);
  assert.equal(persisted.snapshot.scheduledOffers.length,2);
});

test("daily borrow lock from open picker survives stale save and closes at native Paris reset", () => {
  const uid = "f:friendA:m1";
  const save = baseSave();
  const cloudUser = {user:"auth-user-1"};
  const cloud = cloudFriends({friends:[acceptedFriend({lend:[{u:"m1",id:612,level:95}]})]});
  const first = readRoster(save, {cloud,cloudUser, doc:pickerDocument(uid,{title:"Déjà emprunté aujourd'hui : de retour dans 9 h 15 min"})});
  assert.equal(first.result.friendLend.copies[0].usedToday,true);
  const observed = first.store["pkcg-friend-lend-used-v1"];
  assert.ok(observed);
  const second = readRoster(save,{cloud,cloudUser,observed});
  assert.equal(second.result.friendLend.copies[0].usedToday,true);
  const next = readRoster(save,{cloud,cloudUser,observed,clock:Date.now()+86400000});
  assert.equal(next.result.friendLend.copies[0].usedToday,false);
  const other = readRoster(save,{cloud,cloudUser,doc:pickerDocument(uid,{title:"Région pas encore terminée"})});
  assert.equal(other.result.friendLend.copies[0].usedToday,false);
});
test("live unfiltered picker does not resurrect obsolete copies or inherit an expired date", () => {
  const uid = "f:friendA:m1", oldUid = "f:friendA:old";
  const save = baseSave({copies:{old:{uid:oldUid,id:25,level:100,lent:{from:"friendA"}}}});
  const cloud = cloudFriends({at:Date.now()-7200000,friends:[acceptedFriend({lend:[{u:"m1",id:612,level:95,shiny:true,e:"2000-01-01"}]})]});
  const {result} = readRoster(save,{cloud,doc:pickerDocument(uid)});
  assert.deepEqual(Array.from(result.friendLend.copies,x=>x.uid),[uid]);
});
