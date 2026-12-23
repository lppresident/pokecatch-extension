"use strict";

const dailyField = (() => {
  const hourMs = dailyFieldData.weather.slotMs;
  const dayMs = 86_400_000;
  const {honey, larvesta, weather} = dailyFieldData;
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

  return {serverDay, nextReset, locationIndex, honeyForDay, desertWeather, sunWindows, weatherRoll};
})();
