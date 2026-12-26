"use strict";

const dailyField = (() => {
  const hourMs = dailyFieldData.weather.slotMs;
  const dayMs = 86_400_000;
  const {honey, larvesta, weather, rotom, megaChapter} = dailyFieldData;
  const kstHour = at => new Date(at + 9 * 3_600_000).getUTCHours();
  const startDay = Date.parse(honey.from) / dayMs;
  const calendar = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit",
  });
  const days = [];
  const common = honey.locations.map((_, index) => index).filter(index => !honey.rare.some(group => group.includes(index)));
  const visits = honey.rare.map(() => 0);
  const rareNext = honey.rare.map((_, index) => startDay + 2 + index * 3);
  const [minGap, maxGap] = honey.gap;
  let round = [];
  let commonVisits = 0;

  function serverDay(at) {
    const date = Object.fromEntries(calendar.formatToParts(at).map(({type, value}) => [type, value]));
    return Date.UTC(+date.year, +date.month - 1, +date.day) / dayMs;
  }

  function nextReset(at) {
    const today = serverDay(at);
    let next = (Math.floor(at / hourMs) + 1) * hourMs;
    while (serverDay(next) === today) next += hourMs;
    return next;
  }

  function locationIndex(day, count) {
    return (Math.imul(day, 2654435761) >>> 0) % count;
  }

  function treeRoll(input) {
    let value = Math.imul(input ^ input >>> 16, 2146121005);
    value = Math.imul(value ^ value >>> 15, 2221713035);
    return ((value ^ value >>> 16) >>> 0) / 4294967296;
  }

  function honeyForDay(day) {
    if (day < startDay) return honey.locations[locationIndex(day, honey.locations.length)];
    while (startDay + days.length <= day) {
      const nextDay = startDay + days.length;
      const group = rareNext.indexOf(nextDay);
      if (group >= 0) {
        const visit = visits[group]++;
        const candidates = honey.rare[group];
        days.push(candidates[visit % candidates.length]);
        const gap = minGap + Math.floor(treeRoll(group * 7919 + visit * 104729 + 1) * (maxGap - minGap + 1));
        let nextRare = nextDay + gap;
        if (rareNext.includes(nextRare)) nextRare += gap < maxGap ? 1 : -1;
        rareNext[group] = nextRare;
        continue;
      }
      if (!round.length) {
        const count = Math.floor(commonVisits / common.length);
        round = [...common];
        for (let index = round.length - 1; index > 0; index--) {
          const swap = Math.floor(treeRoll(count * 31337 + index * 7 + 2) * (index + 1));
          [round[index], round[swap]] = [round[swap], round[index]];
        }
        if (round[0] === days.at(-1)) [round[0], round[1]] = [round[1], round[0]];
      }
      commonVisits++;
      days.push(round.shift());
    }
    return honey.locations[days[day - startDay]];
  }

  function weatherRoll(key) {
    let value = 2166136261;
    for (const letter of key) value = Math.imul(value ^ letter.charCodeAt(0), 16777619);
    value = Math.imul(value ^ value >>> 16, 2246822507);
    value = Math.imul(value ^ value >>> 13, 3266489909);
    return ((value ^ value >>> 16) >>> 0) / 4294967296;
  }

  function desertWeather(at, hourAt, state) {
    const slot = Math.floor(at / hourMs);
    const fixed = Array.isArray(larvesta.fixedWeather) ? larvesta.fixedWeather[slot % larvesta.fixedWeather.length] : larvesta.fixedWeather;
    if (fixed) return fixed;
    const roaming = weather.roaming.GROUPS.filter(group => group.regions.includes("unova"))
      .flatMap(group => group.ids)
      .find(id => !state?.roam?.caught?.includes(id) && state?.roam?.at?.[id]?.ch === larvesta.index && at < state.roam.at[id].until);
    if (roaming && weather.roaming.WEATHER[roaming]) return weather.roaming.WEATHER[roaming];
    const salt = "ch" + larvesta.index;
    let streak = 0;
    while (streak < 64 && weatherRoll(salt + "|" + (slot - streak)) < weather.chance) streak++;
    if (streak % 2 === 0) return null;
    const hour = hourAt(at);
    const inTime = key => hour >= 8 && hour < 20 || !weather.daylight.includes(key);
    const entries = Object.entries(larvesta.weights).filter(([key]) => inTime(key));
    let draw = weatherRoll(slot + "|" + salt) * entries.reduce((total, [, weight]) => total + weight, 0);
    const selected = entries.find(([, weight]) => (draw -= weight) <= 0)?.[0];
    return [selected, ...(weather.translate[selected] ?? [])].find(key => larvesta.climate[key] && inTime(key)) ?? null;
  }

  function sunWindows(start, end, hourAt = at => new Date(at + 9 * 3_600_000).getUTCHours(), state = null) {
    const windows = [];
    for (let at = start; at < end; at += hourMs) {
      if (desertWeather(at, hourAt, state) !== "sun") continue;
      const last = windows.at(-1);
      if (last?.[1] === at) last[1] = at + hourMs;
      else windows.push([at, at + hourMs]);
    }
    return windows;
  }

  function isNightHour(hour) {
    return hour >= 20 || hour < 8;
  }

  // WEATHER.roll(node, slot) for a chapter mega raid's own node (game v0.6.332): the chapter-wide
  // climate draw gated by the "ch<chapter>|<slot>" chance streak, with the daylight filter at night.
  function megaRaidWeather(raid, slot, hourAt = kstHour) {
    const salt = raid.chapter;
    let streak = 0;
    while (streak < 64 && weatherRoll(salt + "|" + (slot - streak)) < weather.chance) streak++;
    if (streak % 2 === 0) return null;
    const night = isNightHour(hourAt(slot * hourMs));
    const entries = Object.entries(raid.climate).filter(([key]) => !(night && weather.daylight.includes(key)));
    if (!entries.length) return null;
    const total = entries.reduce((sum, [, weight]) => sum + weight, 0);
    let draw = weatherRoll(slot + "|" + salt) * total;
    let selected = entries[0][0];
    for (const [key, weight] of entries) if ((draw -= weight) <= 0) { selected = key; break; }
    const valid = key => raid.node[key] > 0 && !(night && weather.daylight.includes(key));
    return valid(selected) ? selected : (weather.translate[selected] || []).find(valid) || null;
  }

  // MegaChapters.active: "mraid:<key>" roll streak (CONFIG.MEGA_CHAPTER.EVENT = 0.075). Since game
  // v0.6.332 a rain/snow chapter raid (Mega Slowbro, Mega Sharpedo, Mega Froslass) also appears
  // whenever its node's own weather roll is that weather.
  function megaRaidActive(key, slot, hourAt = kstHour) {
    const rolled = index => weatherRoll("mraid:" + key + "|" + index) < weather.raidChance;
    let streak = 0;
    while (streak < 16 && rolled(slot - streak)) streak++;
    if (streak % 2 === 1) return true;
    const raid = megaChapter?.raids?.[key];
    return Boolean(raid && megaChapter.weatherWhen.includes(raid.when) && megaRaidWeather(raid, slot, hourAt) === raid.when);
  }

  // WEATHER.current(node) for the Sinnoh/Kalos rotom habitats (app.js v0.6.311).
  // P = chapter-wide aggregate climate (WEATHER._(ch)), D = node climate after REGION_WEIGHTS.
  function rotomWeather(slot, nodeName, hourAt = kstHour, options = {}) {
    const node = rotom.nodes[nodeName];
    if (!node || !node.climate) return null;
    const chapter = rotom.chapters[String(node.ch)];
    const calm = chapter.megaCalm;
    const calmOn = Boolean(calm && options.megaOpen && options.chapterUnlocked !== false);
    if (calmOn && megaRaidActive(calm.key, slot)) return calm.when;
    const salt = "ch" + node.ch;
    let streak = 0;
    while (streak < 64 && weatherRoll(salt + "|" + (slot - streak)) < weather.chance) streak++;
    if (streak % 2 === 0) return null;
    const night = isNightHour(hourAt(slot * hourMs));
    const entries = Object.entries(chapter.climate).filter(([key]) => !(night && weather.daylight.includes(key)));
    if (!entries.length) return null;
    const total = entries.reduce((sum, [, weight]) => sum + weight, 0);
    let draw = weatherRoll(slot + "|" + salt) * total;
    let selected = entries[0][0];
    for (const [key, weight] of entries) if ((draw -= weight) <= 0) { selected = key; break; }
    const valid = key => node.climate[key] > 0 && !(night && weather.daylight.includes(key));
    let result = valid(selected) ? selected : (weather.translate[selected] || []).find(valid) || null;
    if (result && calmOn && result === calm.when && calm.places.includes(nodeName)) result = calm.calm;
    return result;
  }

  function rotomSlot(form, slot, hourAt = kstHour, options = {}) {
    const night = isNightHour(hourAt(slot * hourMs));
    const phase = night ? "night" : "day";
    const current = rotomWeather(slot, form.static.node, hourAt, options);
    const timeOk = !form.static.time.length || form.static.time.includes(phase);
    const weatherOk = !form.static.weather.length || form.static.weather.includes(current);
    return {ok: timeOk && weatherOk, phase, night, weather: current};
  }

  function rotomForm(key) {
    return rotom.forms.find(form => form.key === key) || null;
  }

  function rotomWindows(key, start, end, hourAt = kstHour, options = {}) {
    const form = rotomForm(key);
    const windows = [];
    if (!form) return windows;
    const first = Math.floor(start / hourMs);
    const last = Math.ceil(end / hourMs);
    for (let slot = first; slot < last; slot++) {
      if (!rotomSlot(form, slot, hourAt, options).ok) continue;
      const from = slot * hourMs;
      const lastWindow = windows.at(-1);
      if (lastWindow && lastWindow[1] === from) lastWindow[1] = from + hourMs;
      else windows.push([from, from + hourMs]);
    }
    return windows;
  }

  // Save-state reading: state.adv.gifts holds the once-flags ("rotom-tv"…"rotom-mow"), state.dex the caught dex.
  function rotomSave(form, state) {
    const gifts = state?.adv?.gifts || {};
    const dex = state?.dex || {};
    const unlocked = state?.adv?.unlocked ?? 0;
    const badges = state?.adv?.badges || [];
    const megaOpen = unlocked > 100 || badges.includes("Maître Kalos");
    return {
      questDone: Boolean(gifts[form.quest]),
      caughtBase: Boolean(dex[479]),
      caughtForm: Boolean(dex[form.id]),
      ready: (form.requires || []).every(id => Boolean(dex[id])),
      megaOpen: megaOpen && unlocked >= form.static.ch,
    };
  }

  // Status for one form at `now`: current condition, next 7-day window, save flags.
  function rotomStatus(key, now, state = null, hourAt = kstHour) {
    const form = rotomForm(key);
    if (!form) return null;
    const saved = state ? rotomSave(form, state) : null;
    const options = saved ? {megaOpen: saved.megaOpen} : {};
    const slot = Math.floor(now / hourMs);
    const current = rotomSlot(form, slot, hourAt, options);
    const windows = rotomWindows(key, slot * hourMs, slot * hourMs + 7 * dayMs, hourAt, options);
    return {key, form, saved, current, windows, next: windows[0] || null};
  }

  return {serverDay, nextReset, locationIndex, honeyForDay, desertWeather, sunWindows, weatherRoll,
    isNightHour, megaRaidWeather, megaRaidActive, rotomWeather, rotomSlot, rotomWindows, rotomStatus};
})();
