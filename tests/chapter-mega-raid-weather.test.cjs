// Chapter mega raid appearance — PokéCatch client v0.6.332 (build e2057e16bb, app.c66a5bfb29.js).
// MegaChapters.active(key, slot) = "mraid:<key>" streak parity (CONFIG.MEGA_CHAPTER.EVENT 0.075)
//   OR, for a raid whose `when` is rain/snow, WEATHER.roll(node, slot) === when (v0.6.332 fix for
//   mega Slowbro / mega Sharpedo / mega Froslass: the raid now also appears whenever the node's own
//   weather roll is rain or snow).
// WEATHER.roll(node, slot) for those nodes: trail the "ch<chapter>|<slot>" chance streak (< 0.54),
// require odd streak, draw from the chapter aggregate climate (daylight types hidden at night) and
// validate against the node climate (with TRANSLATE fallback).
const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const root = path.join(__dirname, "..");

function loadDailyField(file = "daily-field.js") {
  const context = vm.createContext({console, Date, Math, Intl, JSON});
  vm.runInContext(fs.readFileSync(path.join(root, "daily-field-data.js"), "utf8") + "\n" +
    fs.readFileSync(path.join(root, file), "utf8") + "\nglobalThis.api = {dailyField, dailyFieldData};", context);
  return context.api;
}

const {dailyField, dailyFieldData} = loadDailyField();
const SLOT = 3_600_000;
// 2026-12-26 00:00 KST, 72 hourly slots (three days, both day and night halves).
const START = Math.floor(Date.parse("2026-12-26T00:00:00+09:00") / SLOT);
const HOURS = 72;

// Values extracted from the live bundle: CONFIG.WEATHER (CLIMATES / REGION_OFF / REGION_WEIGHTS /
// TRANSLATE / TYPES.daylight), STORY.CHAPTERS route steps for chapters 4, 38 and 39 and
// MegaChapters.RAIDS. climate = chapter aggregate rt() sum over route steps, node = rt(node).
const LIVE_RAIDS = {
  slowbronite: {when: "rain", chapter: "ch4", climate: {rain: 8, storm: 2}, node: {rain: 3, storm: 1}},
  glalitite: {when: "snow", chapter: "ch38", climate: {rain: 8, sun: 5, storm: 2, fog: 3, snow: 1},
    node: {fog: 3, rain: 1, snow: 1}},
  sharpedonite: {when: "rain", chapter: "ch39", climate: {rain: 6, sun: 5, storm: 1.5}, node: {rain: 3, sun: 1, storm: 1}},
};
// Reference output of the live rule (parity OR weather match) for START..START+HOURS.
const GOLDEN_ACTIVE = {
  slowbronite: "010101001010100101001010101100101001100010001000000101000101011001000011",
  glalitite: "000001000000000000000010010000000000000001000000000101000001010000000000",
  sharpedonite: "010000101000000101001110101000010000100101000000000100000001000000001000",
};
// WEATHER.roll(node, slot) for the same slots ("." = no weather).
const GOLDEN_WEATHER = {
  slowbronite: ".r.r.r..r.r.r..r.r..r.r.r.r...r.r..r.s..r.....s..s.r.r...r.r.r...r..s.r.",
  glalitite: "..r...r.r....r.r.r....r.f....r...r.r...r.r.r...r.r.s.s.r.......r....r.r.",
  sharpedonite: ".r....r.r....s.r.r..r.r.r.r.s..r..s.r..r.r....s....r..s.s..r.s.s.s..r...",
};
const PARITY_ONLY = {
  gyaradosite: "000000000000100000010000000000000000000000000001000100000000000000000000",
  absolite: "000000000000001000010000100000001000001010000000000000000010100100000000",
  abomasite: "000000000000000000000000000000000000001000000000000000000000000000000000",
  pidgeotite: "000001000100010000000000000010000000000000000100000000000000000100000000",
  manectite: "000000000000100000000000000000100010000000000000000000000010000000101000",
  altarianite: "000000000000000000000000000000000000000000000100000000000000000000000100",
  lucarionite: "000000000010010001000001001000100001000000000000000001000000100000000000",
};

test("megaChapter data mirrors the v0.6.332 chapter climates and node climates", () => {
  const megaChapter = JSON.parse(JSON.stringify(dailyFieldData.megaChapter));
  assert.deepEqual(megaChapter, {weatherWhen: ["rain", "snow"], raids: LIVE_RAIDS});
  assert.equal(dailyFieldData.weather.raidChance, 0.075);
  assert.equal(dailyFieldData.weather.chance, 0.54);
  assert.deepEqual(JSON.parse(JSON.stringify(dailyFieldData.weather.daylight)), ["sun"]);
});

test("chapter mega raid active slots match the v0.6.332 rule (parity OR node weather)", () => {
  for (const [key, golden] of Object.entries(GOLDEN_ACTIVE)) {
    let bits = "";
    for (let i = 0; i < HOURS; i++) bits += dailyField.megaRaidActive(key, START + i) ? "1" : "0";
    assert.equal(bits, golden, key);
  }
});

test("node weather roll matches WEATHER.roll for the three rain/snow raid nodes", () => {
  for (const [key, golden] of Object.entries(GOLDEN_WEATHER)) {
    const raid = dailyFieldData.megaChapter.raids[key];
    let text = "";
    for (let i = 0; i < HOURS; i++) {
      const weather = dailyField.megaRaidWeather(raid, START + i);
      text += weather === null ? "." : weather[0];
    }
    assert.equal(text, golden, key);
  }
});

test("rain/snow raids now appear outside the parity slots; other raids stay parity-only", () => {
  const parity = (key, slot) => {
    const roll = index => dailyField.weatherRoll("mraid:" + key + "|" + index) < 0.075;
    let streak = 0;
    while (streak < 16 && roll(slot - streak)) streak++;
    return streak % 2 === 1;
  };
  for (const key of Object.keys(GOLDEN_ACTIVE)) {
    // parity stays a subset of the active slots, and the node-weather slots add new ones.
    for (let i = 0; i < HOURS; i++) if (parity(key, START + i)) assert.ok(dailyField.megaRaidActive(key, START + i), key);
  }
  for (const [key, golden] of Object.entries(PARITY_ONLY)) {
    let bits = "";
    for (let i = 0; i < HOURS; i++) bits += dailyField.megaRaidActive(key, START + i) ? "1" : "0";
    assert.equal(bits, golden, key);
  }
  // Slots added on top of the parity windows: Mega Slowbro 22, Mega Froslass 2, Mega Sharpedo 14
  // out of 72 hours (Mega Slowbro's Route 12-13 is a kanto lake: rain 3 / storm 1).
  for (const [key, added] of Object.entries({slowbronite: 22, glalitite: 2, sharpedonite: 14})) {
    const extra = [...GOLDEN_ACTIVE[key]].filter((bit, i) => bit === "1" && !parity(key, START + i));
    assert.equal(extra.length, added, key);
  }
});

test("briefing timetable delegates to dailyField.megaRaidActive and copies stay in sync", () => {
  const briefing = fs.readFileSync(path.join(root, "briefing.js"), "utf8");
  assert.match(briefing, /dailyField\.megaRaidActive\(key, slot\)/);
  assert.doesNotMatch(briefing, /weatherRoll\(`mraid:/);
  assert.equal(briefing, fs.readFileSync(path.join(root, "extension/guide/briefing.js"), "utf8"));
  assert.equal(fs.readFileSync(path.join(root, "daily-field.js"), "utf8"),
    fs.readFileSync(path.join(root, "extension/daily-field.js"), "utf8"));
  assert.equal(fs.readFileSync(path.join(root, "daily-field-data.js"), "utf8"),
    fs.readFileSync(path.join(root, "extension/daily-field-data.js"), "utf8"));
});

test("Safari userscript embeds the v0.6.332 mega raid weather rule", () => {
  const safari = fs.readFileSync(path.join(root, "downloads/pokecatch-guide-safari.user.js"), "utf8");
  assert.ok(safari.includes("megaRaidWeather(raid, slot, hourAt) === raid.when"));
  assert.ok(safari.includes("\"megaChapter\":{\"weatherWhen\":[\"rain\",\"snow\"]"));
  assert.ok(safari.includes("function megaRaidWeather(raid, slot, hourAt = kstHour) {"));
});
