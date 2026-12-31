// Regression: battleKey must cover every screen value the simulation worker uses as an
// input (level, size, encounter, weather, raid power/allies, types/moves, starting floor...).
// If one of those changes while a calculation is running, the poll must treat it as a new
// fight and reset instead of keeping a stale result. Display-only values stay out of battleKey.
const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const root = path.join(__dirname, "..");
const safari = fs.readFileSync(path.join(root, "downloads/pokecatch-guide-safari.user.js"), "utf8");
const rosterJs = fs.readFileSync(path.join(root, "extension/roster.js"), "utf8");

const pick = (s, start, end) => {
  const a = s.indexOf(start), b = s.indexOf(end, a);
  assert.ok(a >= 0 && b > a, `missing slice ${start} .. ${end}`);
  return s.slice(a, b);
};
const dayKey = (time = Date.now()) => new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit",
}).format(time);
const SAVE_KEY = "gachamon-save-v1";
const CACHE_KEY = "pkcg-friend-lend-v1";

function baseSave() {
  return {
    fmt: 2,
    mz: {m: [{uid: "u1", id: 25, level: 100, rank: 0, shiny: 0}, {uid: "u2", id: 6, level: 100, rank: 0, shiny: 0}]},
    team: ["u1", "u2"], eventTeams: {}, dex: {}, items: {}, link: null, mega: {}, under: {},
    fl: {day: dayKey(), raid: 0, used: {}, under: {}, steps: {}, fp: {}, copies: {}},
    adv: {},
  };
}

function rosterContext(store, {query} = {}) {
  const document = {
    hidden: false,
    querySelector: selector => (query?.(selector)) ?? null,
    querySelectorAll: () => [],
    getElementById: () => null,
  };
  const window = {addEventListener() {}, removeEventListener() {}, dispatchEvent() {}};
  const context = vm.createContext({
    console, JSON, Math, Date, Intl, Number, String, Array, Object, Set, Map, RegExp, Error,
    localStorage: {
      getItem: key => (Object.hasOwn(store, key) ? store[key] : null),
      setItem: (key, value) => { store[key] = String(value); },
      removeItem: key => { delete store[key]; },
    },
    document, location: {origin: "https://pokecatch-online.app", href: "https://pokecatch-online.app/"},
    setTimeout, clearTimeout, performance: {now: () => Date.now()}, navigator: {},
    CustomEvent: class { constructor(type, options) { this.type = type; this.detail = options?.detail; } },
    URLSearchParams, window,
  });
  const wrapper = pick(safari, "const {readGameRoster, readFarmMeterSnapshot} = ((document) => {", "})(gameDocument);")
    .replace("const {readGameRoster, readFarmMeterSnapshot} =", "this.rosterModule =") + "})(document);";
  vm.runInContext(wrapper + "\nthis.roster = this.rosterModule.readGameRoster;", context);
  return context;
}

function readRoster(context, knownContext = null, megaRaids = {}, regionProgress = []) {
  return context.roster({}, regionProgress, null, megaRaids, knownContext, false, null, {}, {}, false, false, null, false, false);
}

// Same shape as simulationData.progress (end dex, chapter, badge, leader).
const REGION_PROGRESS = [[151, 13, "Maître", "Blue"], [251, 29, "Maître Johto", "Peter"],
  [386, 47, "Maître Hoenn", "Pierre Rochard"], [493, 64, "Maître Sinnoh", "Cynthia"],
  [649, 82, "Maître Unys", "Ghetis"], [721, 100, "Maître Kalos", "Dianthéa"]];

// A capture zone screen: the adventure view is open and the zone is the active adventure zone.
function zoneDetail({types = ["fire", "flying"]} = {}) {
  return {
    querySelector: selector => selector === "[data-lz-moves]" ? {dataset: {lzMoves: "150"}}
      : selector === "h3" ? {textContent: "화염의 구역"} : null,
    querySelectorAll: selector => selector === ".ty[data-type]" ? types.map(type => ({dataset: {type}})) : [],
  };
}
function drawer(keys = ["flamethrower"]) {
  return {
    querySelector: selector => selector === ".mvd-head h3" ? {textContent: "화염 보스 기술"} : null,
    querySelectorAll: selector => selector === ".mvd-row[data-k]" ? keys.map(key => ({
      dataset: {k: key}, classList: {contains: () => false}, querySelector: () => ({dataset: {type: "fire"}}),
    })) : [],
  };
}
function captureContext(save, {detail = zoneDetail(), moves = null} = {}) {
  const store = {[SAVE_KEY]: JSON.stringify(save)};
  const context = rosterContext(store, {
    query: selector => selector === "#screen-adventure.active" ? {}
      : selector === "#screen-map.active .mp-det:has([data-lz-moves])" ? detail
        : selector === ".mvd-root .mvd.boss" ? moves : null,
  });
  return {store, context};
}

test("battleKey: capture zone level, weather and weather key are simulation inputs", () => {
  const save = baseSave();
  save.adv = {zone: {id: 150, foe: 150, level: 97}, node: 0, nodes: [{weatherDamage: {fire: 1.5}}]};
  const {store, context} = captureContext(save);
  const base = readRoster(context);
  assert.equal(base.screen.mode, "capture");
  assert.equal(base.screen.encounter, "zone");
  assert.equal(base.screen.level, 97);
  assert.deepEqual(base.screen.battleWeather, {fire: 1.5});

  // The zone's boss level changes (same zone/target).
  save.adv.zone.level = 98;
  store[SAVE_KEY] = JSON.stringify(save);
  const leveled = readRoster(context, base.contextKey);
  assert.equal(leveled.screen.level, 98);
  assert.notEqual(leveled.battleKey, base.battleKey, "boss level must reset the calculation");

  // Node weather damage object changes (same zone/target/level).
  save.adv.zone.level = 97;
  save.adv.nodes[0].weatherDamage = {fire: 2.5};
  store[SAVE_KEY] = JSON.stringify(save);
  const weather = readRoster(context, base.contextKey);
  assert.deepEqual(weather.screen.battleWeather, {fire: 2.5});
  assert.notEqual(weather.battleKey, base.battleKey, "battleWeather object must reset the calculation");

  // Node declares a plain weather key instead of a damage table.
  save.adv.nodes[0] = {weather: "rain"};
  store[SAVE_KEY] = JSON.stringify(save);
  const rainy = readRoster(context, base.contextKey);
  assert.equal(rainy.screen.battleWeatherKey, "rain");
  assert.notEqual(rainy.battleKey, base.battleKey, "battleWeatherKey must reset the calculation");

  // A later poll with the same weather stays on the same battleKey.
  const steady = readRoster(context, rainy.contextKey);
  assert.equal(steady.unchanged, true);
});

test("battleKey: capture types, observed moves and team size are simulation inputs", () => {
  const save = baseSave();
  save.adv = {zone: {id: 150, foe: 150, level: 97}};

  const {store, context} = captureContext(save);
  const base = readRoster(context);
  assert.deepEqual(base.screen.types, ["fire", "flying"]);
  assert.equal(base.screen.size, 6);

  // Another poll with different type badges on the same boss detail.
  const typed = captureContext(save, {detail: zoneDetail({types: ["water"]})});
  const water = readRoster(typed.context);
  assert.deepEqual(water.screen.types, ["water"]);
  assert.notEqual(water.battleKey, base.battleKey, "foe types change the threat");

  // The move drawer is opened: observed boss moves are a simulation input.
  const shown = captureContext(save, {moves: drawer(["flamethrower"])});
  const moves = readRoster(shown.context);
  assert.equal(moves.screen.moves.length, 1);
  assert.notEqual(moves.battleKey, base.battleKey, "observed boss moves change the fight");

  // The drawer content changes, or the drawer closes again.
  const changed = captureContext(save, {moves: drawer(["flamethrower", "fly"])});
  const more = readRoster(changed.context);
  assert.equal(more.screen.moves.length, 2);
  assert.notEqual(more.battleKey, moves.battleKey);
  const closed = captureContext(save);
  assert.notEqual(readRoster(closed.context).battleKey, moves.battleKey, "closing the drawer restores the default moveset");

  // A picker with 5 slots changes the capture team size.
  const slots = [1, 2, 3, 4, 5].map(i => ({dataset: {uid: "u" + i}}));
  const picker = {querySelector: () => null, querySelectorAll: selector => selector === "#evt-team .slot" ? slots : []};
  const store2 = {[SAVE_KEY]: JSON.stringify(save)};
  const picked = rosterContext(store2, {
    query: selector => selector === "#screen-adventure.active" ? {}
      : selector === "#evt-pick.open" ? picker
        : selector === "#screen-map.active .mp-det:has([data-lz-moves])" ? zoneDetail() : null,
  });
  const sized = readRoster(picked);
  assert.equal(sized.screen.size, 5);
  assert.notEqual(sized.battleKey, base.battleKey, "capture team size is a battle input");
});

test("battleKey: daily-raid and capture raid weather, power and allies are simulation inputs", () => {
  // Event raid node (daily raid: mode daily-raid).
  const daily = baseSave();
  daily.adv = {event: {id: 150, reg: "kanto", raid: true}, nodes: [{raid: true, id: 150, weatherDamage: {fire: 2}, power: 1.3, hpPower: 1.6}]};
  const dailyStore = {[SAVE_KEY]: JSON.stringify(daily)};
  const dailyContext = rosterContext(dailyStore, {query: selector => selector === "#screen-adventure.active" ? {} : null});
  const base = readRoster(dailyContext);
  assert.equal(base.screen.mode, "daily-raid");
  assert.deepEqual(base.screen.raidWeather, {fire: 2});
  assert.equal(base.screen.raidPower, 1.3);
  assert.equal(base.screen.raidHpPower, 1.6);

  daily.adv.nodes[0].weatherDamage = {water: 2};
  dailyStore[SAVE_KEY] = JSON.stringify(daily);
  const weather = readRoster(dailyContext, base.contextKey);
  assert.notEqual(weather.battleKey, base.battleKey, "raidWeather is a battle input");

  daily.adv.nodes[0].weatherDamage = {fire: 2};
  daily.adv.nodes[0].power = 1.4;
  dailyStore[SAVE_KEY] = JSON.stringify(daily);
  const power = readRoster(dailyContext, base.contextKey);
  assert.notEqual(power.battleKey, base.battleKey, "raidPower is a battle input");

  daily.adv.nodes[0].power = 1.3;
  daily.adv.nodes[0].hpPower = 1.7;
  dailyStore[SAVE_KEY] = JSON.stringify(daily);
  const hp = readRoster(dailyContext, base.contextKey);
  assert.notEqual(hp.battleKey, base.battleKey, "raidHpPower is a battle input");

  // Festival regional raid captured on the capture screen: allies fight with the team.
  const raid = baseSave();
  raid.adv = {event: {id: 150, reg: "kanto", raid: true, fete: true}, nodes: [{raid: true, id: 150, weatherDamage: {fire: 2}}]};
  raid.raids = {allies: [{uid: "a1", id: 25, level: 100, shiny: false, rank: 0, statMult: 1, taste: null, ban: []}]};
  const raidStore = {[SAVE_KEY]: JSON.stringify(raid)};
  const raidContext = rosterContext(raidStore, {query: selector => selector === "#screen-adventure.active" ? {} : null});
  const allied = readRoster(raidContext);
  assert.equal(allied.screen.mode, "capture");
  assert.equal(allied.screen.encounter, "raid");
  assert.equal(allied.screen.raidAllies.length, 1);

  raid.raids.allies[0].level = 90;
  raidStore[SAVE_KEY] = JSON.stringify(raid);
  const leveled = readRoster(raidContext, allied.contextKey);
  assert.equal(leveled.screen.raidAllies[0].level, 90);
  assert.notEqual(leveled.battleKey, allied.battleKey, "raidAllies is a battle input");
});

test("battleKey: chapter mega raid, candy factory start floor and save team rules are simulation inputs", () => {
  // Timed chapter mega raid: megaInChapter changes the boss cap in the worker.
  const timed = baseSave();
  timed.adv = {battle: {megaRaid: "raid:mega"}};
  const timedStore = {[SAVE_KEY]: JSON.stringify(timed)};
  const timedContext = rosterContext(timedStore, {query: selector => selector === "#screen-adventure.active" ? {} : null});
  const megaRaids = {150: {key: "raid:mega", region: "kalos"}};
  const chapter = readRoster(timedContext, null, megaRaids);
  assert.equal(chapter.screen.timedMega, true);
  assert.equal(chapter.screen.megaInChapter, true);

  timed.adv = {battle: {megaRaid: "raid:mega"}, zone: {id: 9000150, level: 100}};
  timedStore[SAVE_KEY] = JSON.stringify(timed);
  const zoned = readRoster(timedContext, null, megaRaids);
  assert.equal(zoned.screen.megaInChapter, false);
  assert.notEqual(zoned.battleKey, chapter.battleKey, "megaInChapter changes the boss level cap");

  // Candy factory run: the starting floor changes the floor seeds and rewards.
  const candy = baseSave();
  candy.adv = {tower: {kind: "candy"}};
  candy.candy = {run: {day: dayKey(), type: "grass", from: 200, mons: []}};
  const candyStore = {[SAVE_KEY]: JSON.stringify(candy)};
  const candyContext = rosterContext(candyStore, {query: selector => selector === "#screen-adventure.active" ? {} : null});
  const start = readRoster(candyContext);
  assert.equal(start.screen.mode, "candy");
  assert.equal(start.screen.from, 200);
  assert.equal(start.screen.running, true);

  candy.candy.run.from = 220;
  candyStore[SAVE_KEY] = JSON.stringify(candy);
  const shifted = readRoster(candyContext, start.contextKey);
  assert.equal(shifted.screen.from, 220);
  assert.notEqual(shifted.battleKey, start.battleKey, "candy start floor is a battle input");

  // Save-level auto-switch and dex end are passed to the worker as data/autoSwitch, dexEnd.
  const auto = baseSave();
  auto.adv = {tower: {kind: "candy"}, unlocked: 0};
  auto.candy = {run: {day: dayKey(), type: "grass", from: 200, mons: []}};
  const autoStore = {[SAVE_KEY]: JSON.stringify(auto)};
  const autoContext = rosterContext(autoStore, {query: selector => selector === "#screen-adventure.active" ? {} : null});
  const autoOn = readRoster(autoContext, null, {}, REGION_PROGRESS);
  assert.equal(autoOn.dexEnd, 151);
  auto.autoSwitch = false;
  autoStore[SAVE_KEY] = JSON.stringify(auto);
  const autoOff = readRoster(autoContext, autoOn.contextKey, {}, REGION_PROGRESS);
  assert.notEqual(autoOff.battleKey, autoOn.battleKey, "autoSwitch changes the simulation input");
  assert.equal(autoOff.autoSwitch, false);

  auto.autoSwitch = true;
  auto.adv.unlocked = 64;
  autoStore[SAVE_KEY] = JSON.stringify(auto);
  const unlocked = readRoster(autoContext, autoOn.contextKey, {}, REGION_PROGRESS);
  assert.equal(unlocked.dexEnd, 386);
  assert.notEqual(unlocked.battleKey, autoOn.battleKey, "dexEnd is passed to candy/bloc simulations");
});

test("battleKey: extension roster and Safari copy share the same battle context list", () => {
  const block = source => pick(source, "const battleContext = [", "const battleKey = JSON.stringify(battleContext);");
  assert.equal(block(rosterJs), block(safari), "Safari embedded roster battleContext drifted");
  for (const field of ["screen?.level", "screen?.size", "screen?.encounter", "screen?.battleWeather", "screen?.battleWeatherKey",
    "screen?.raidWeather", "screen?.raidWeatherKey", "screen?.raidPower", "screen?.raidHpPower", "screen?.raidAllies",
    "screen?.megaInChapter", "screen?.types", "screen?.moves", "screen?.from", "dexEnd", "state.autoSwitch !== false"]) {
    assert.ok(block(rosterJs).includes(field), `battleContext is missing ${field}`);
  }
  // Display-only values must stay out of battleKey.
  for (const field of ["screen?.throws", "tradeView", "friendLendKey", "screen?.megaStone", "screen?.runs", "screen?.offersOpen"]) {
    assert.ok(!block(rosterJs).includes(field), `${field} is display-only and must not reset a calculation`);
  }
});

test("battleKey: daycare admission and withdrawal invalidate the same-screen raid recommendation", () => {
  const save = baseSave();
  save.adv = {zone: {id: 150, foe: 150, level: 100}, node: 0, nodes: []};
  const {store, context} = captureContext(save);
  const before = readRoster(context);
  const row = ["u2", 6, 100, 0, 0, 0, 0, {rank: 5}];
  save.pension = {mons: [{mon: row, sup: 1}]};
  store[SAVE_KEY] = JSON.stringify(save);
  const after = readRoster(context, before.contextKey);
  assert.notEqual(after.battleKey, before.battleKey);
  assert.equal(after.captured.find(mon => mon.guideUid === "u2").captureEligible, false);
  save.pension.mons[0].candy = 120;
  store[SAVE_KEY] = JSON.stringify(save);
  assert.equal(readRoster(context, after.contextKey).unchanged, true);
  save.pension.mons = [];
  store[SAVE_KEY] = JSON.stringify(save);
  const returned = readRoster(context, after.contextKey);
  assert.equal(returned.battleKey, before.battleKey);
  assert.equal(returned.captured.find(mon => mon.guideUid === "u2").captureEligible, true);
});

test("battleKey: same-screen rank, taste and team order invalidate cached simulation; XP alone does not", () => {
  const save = baseSave();
  const {store, context} = captureContext(save);
  const first = readRoster(context);
  save.mz.m[0].rank = 2;
  store[SAVE_KEY] = JSON.stringify(save);
  const ranked = readRoster(context, first.contextKey);
  assert.notEqual(ranked.battleKey, first.battleKey);
  save.mz.m[0].taste = {h:"atk",up:{atk:20,spe:-20}};
  store[SAVE_KEY] = JSON.stringify(save);
  const tasted = readRoster(context, ranked.contextKey);
  assert.notEqual(tasted.battleKey, ranked.battleKey);
  save.team.reverse();
  store[SAVE_KEY] = JSON.stringify(save);
  const ordered = readRoster(context, tasted.contextKey);
  assert.notEqual(ordered.battleKey, tasted.battleKey);
  save.mz.m[0].xp = 12345;
  store[SAVE_KEY] = JSON.stringify(save);
  assert.equal(readRoster(context, ordered.contextKey).unchanged, true);
});
