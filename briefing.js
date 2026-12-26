"use strict";

const hourMs = 3_600_000;
const dayMs = 86_400_000;
const seoulOffset = 9 * hourMs;
const koreanDate = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul", month: "long", day: "numeric", weekday: "short",
});
const koreanHour = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

const safariLabels = {grass: "풀", fire: "불꽃", water: "물", bug: "벌레", electric: "전기", rock: "바위",
  fairy: "페어리", ground: "땅", ghost: "고스트", flying: "비행", ice: "얼음", fighting: "격투",
  psychic: "에스퍼", poison: "독", dragon: "드래곤", normal: "노말", steel: "강철", dark: "악"};
const safariTypes = dailyFieldData.safari.map(type => safariLabels[type]);

function safariType(day) {
  return safariTypes[(day % safariTypes.length + safariTypes.length) % safariTypes.length];
}

const {serverDay, nextReset, locationIndex, honeyForDay, sunWindows} = dailyField;
const hoennFeebasRoutes = ["119번도로", "120번도로", "118번도로", "117번도로", "114번도로"];

// MEGA_CHAPTER and MegaChapters.RAIDS.
const megaRaids = [
  ["slowbronite", "메가야도란", "관동 · 핑크배지 · 12~13번도로", "비"],
  ["gyaradosite", "메가갸라도스", "성도 · 분노의 호수", "뇌우"],
  ["absolite", "메가앱솔", "호연 · 페더배지 · 120번도로", "뇌우"],
  ["abomasite", "메가눈설왕", "신오 · 글레이셔배지 · 216~217번도로", "눈보라"],
  ["pidgeotite", "메가피죤투", "관동 · 회색배지 · 1~2번도로", "돌풍"],
  ["manectite", "메가썬더볼트", "호연 · 다이나모배지 · 110번도로", "뇌우"],
  ["altarianite", "메가파비코리", "호연 · 굴뚝산 · 114번도로", "돌풍"],
  ["glalitite", "메가얼음귀신", "호연 · 보내는불산 정상", "눈"],
  ["sharpedonite", "메가샤크니아", "호연 · 마인드배지 · 124번도로", "비"],
  ["lucarionite", "메가루카리오", "칼로스 · 플랜트배지 · 마스터타워", ""],
];

function megaRaidWindows(firstSlot, hours) {
  const windows = [];
  for (let slot = firstSlot; slot < firstSlot + hours; slot++) {
    for (const [key, name, place, weather] of megaRaids) {
      // dailyField.megaRaidActive: "mraid:<key>" streak parity, plus since v0.6.332 a rain/snow node
      // whose own weather roll matches (Mega Slowbro, Mega Sharpedo, Mega Froslass).
      if (dailyField.megaRaidActive(key, slot)) windows.push({ slot, name, place, weather });
    }
  }
  return windows;
}

function megaRaidPlace({ place, weather }) {
  return `<span class="muted">${place}${weather ? " · " + weather : ""}</span>`;
}

function megaRaidTimes(slot) {
  const start = slot * hourMs;
  return timeRange([start, start + hourMs]);
}

function megaRaidTimetable(windows, hour) {
  if (!windows.length) return "<p>24시간 내 예정된 레이드가 없습니다.</p>";

  const days = new Map();
  for (const raid of windows) {
    const day = koreanDate.format(raid.slot * hourMs);
    if (!days.has(day)) days.set(day, new Map());
    const slots = days.get(day);
    if (!slots.has(raid.slot)) slots.set(raid.slot, []);
    slots.get(raid.slot).push(raid);
  }

  return Array.from(days, ([day, slots]) => `
    <table class="raid-table">
      <caption>${day}</caption>
      <thead><tr><th scope="col">시간</th><th scope="col">보스 및 장소</th></tr></thead>
      <tbody>${Array.from(slots, ([slot, raids]) => `
        <tr${slot === hour ? ' class="raid-active"' : ""}>
          <th scope="row">${megaRaidTimes(slot)}${slot === hour ? '<small>진행 중</small>' : ""}</th>
          <td><ul>${raids.map((raid) => `<li><strong>${raid.name}</strong>${megaRaidPlace(raid)}</li>`).join("")}</ul></td>
        </tr>`).join("")}</tbody>
    </table>`).join("");
}

function renderMegaRaids(hour) {
  const windows = megaRaidWindows(hour, 24);
  const current = windows.filter(({ slot }) => slot === hour);
  const next = windows.find(({ slot }) => slot > hour);
  const nextRaids = next ? windows.filter(({ slot }) => slot === next.slot) : [];
  document.querySelector("#brief-mega-now").textContent = current.length
    ? `지금 · ${current.map(({ name }) => name).join(" · ")}` : "지금 열린 레이드 없음";
  document.querySelector("#brief-mega-next").innerHTML = [
    ...current.map((raid) => `<p>${megaRaidTimes(raid.slot)}<br>${megaRaidPlace(raid)}</p>`),
    next ? `<p><strong>다음</strong> · ${koreanDate.format(next.slot * hourMs)} ${megaRaidTimes(next.slot)}<br>${nextRaids.map(({ name }) => name).join(" · ")}</p>`
      : "<p>24시간 내 예정된 레이드 없음</p>",
  ].join("");
  document.querySelector("#brief-mega-schedule").innerHTML = megaRaidTimetable(windows, hour);
}

function honeyCloakMarkup(id, label) {
  const icon = globalThis.pokemonIcons.icon(id);
  return '<span class="honey-cloak">' + (icon?.outerHTML ?? "") + label + '</span>';
}

const timeRange = ([from, to]) => `${koreanHour.format(from)}–${koreanHour.format(to)}`;
let shownHour;

const rotom = dailyFieldData.rotom;
const rotomDate = new Intl.DateTimeFormat("ko-KR", {timeZone: "Asia/Seoul", month: "numeric", day: "numeric"});
const rotomTime = new Intl.DateTimeFormat("ko-KR", {timeZone: "Asia/Seoul", hour: "2-digit", minute: "2-digit", hourCycle: "h23"});

function rotomIconMarkup(form) {
  const icon = form.id === 479 ? globalThis.pokemonIcons?.icon(form.id) : null;
  if (icon) return icon.outerHTML;
  return `<img class="rotom-icon" src="https://pokecatch-online.app/assets/pokemon/${form.id}.png" width="28" height="28" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">`;
}

function rotomConditionText(form) {
  const time = form.static.time.includes("night") ? "밤" : form.static.time.includes("day") ? "오전·낮" : "";
  const sky = form.static.weather.map(key => rotom.labels[key] || key).join("·");
  return [time, sky].filter(Boolean).join(" + ") || "시간·날씨 무관";
}

function rotomPlaceText(form) {
  const region = rotom.chapters[String(form.static.ch)].region === "sinnoh" ? "신오" : "칼로스";
  if (form.key === "base") {
    const hotel = form.wilds[1];
    return `신오 · ${form.static.chapter} → 숲의 양옥집 TV<br><span class="muted">칼로스 · ${hotel.chapter} → ${hotel.place}</span>`;
  }
  return `${region} · ${form.static.chapter} → ${form.static.place}`;
}

function rotomStaticText(form) {
  return form.key === "base" ? `밤 1회 확정 · Lv.${form.static.level}` : "25% · 선행 로토무 포획";
}

function rotomWildText(form) {
  if (form.key === "base") {
    const [vieux, hotel] = form.wilds;
    return `숲의 양옥집 밤 5 (${vieux.share})<br><span class="muted">황폐해진 호텔 상시 1 (${hotel.share})</span>`;
  }
  return `가중치 5 (${form.wilds[0].share})`;
}

function rotomWindowText(status, now) {
  if (status.current.ok) {
    const current = status.windows.find(([from, to]) => from <= now && now < to);
    return current ? "지금 · " + timeRange(current) : "지금";
  }
  return status.next ? `${rotomDate.format(status.next[0])} ${timeRange(status.next)}` : "7일 내 없음";
}

function rotomScheduleHtml(seoulToday) {
  return Array.from({length: 7}, (_, index) => {
    const start = seoulToday + index * dayMs;
    const end = start + dayMs;
    const rows = rotom.forms.map(form => {
      const windows = dailyField.rotomWindows(form.key, start, end);
      const text = windows.length
        ? windows.map(([from, to]) => timeRange([Math.max(from, start), Math.min(to, end)])).join(" · ")
        : "없음";
      return `<div><dt>${form.name}</dt><dd>${text}</dd></div>`;
    }).join("");
    return `<article class="brief-day"><h3>${koreanDate.format(start)}</h3><dl>${rows}</dl></article>`;
  }).join("");
}

function renderRotom(now, seoulToday) {
  const statuses = rotom.forms.map(form => ({form, status: dailyField.rotomStatus(form.key, now)}));
  const live = statuses.filter(({status}) => status.current.ok);
  document.querySelector("#brief-rotom-now").textContent = live.length
    ? "지금 조건 · " + live.map(({form}) => form.name).join(" · ")
    : "지금 조건 맞는 로토무 없음";
  const upcoming = statuses.filter(({status}) => !status.current.ok && status.next)
    .sort((a, b) => a.status.next[0] - b.status.next[0])[0];
  document.querySelector("#brief-rotom-next").textContent = upcoming
    ? `다음 조건 · ${upcoming.form.name} ${rotomDate.format(upcoming.status.next[0])} ${rotomTime.format(upcoming.status.next[0])}`
    : "7일 내 추가 조건 없음";
  document.querySelector("#brief-rotom-rows").innerHTML = statuses.map(({form, status}) => `<tr>
    <th scope="row">${rotomIconMarkup(form)} ${form.name}${form.appliance ? `<small class="muted">${form.appliance}</small>` : ""}</th>
    <td>${rotomPlaceText(form)}</td>
    <td>${rotomConditionText(form)}</td>
    <td>${rotomStaticText(form)}</td>
    <td>${rotomWildText(form)}</td>
    <td>${rotomWindowText(status, now)}</td>
  </tr>`).join("");
  document.querySelector("#brief-rotom-schedule").innerHTML = rotomScheduleHtml(seoulToday);
}

function renderBriefing(now = Date.now()) {
  const hour = Math.floor(now / hourMs);
  if (hour === shownHour) return;
  shownHour = hour;
  renderMegaRaids(hour);

  const day = serverDay(now);
  const rotation = nextReset(now);
  const seoulToday = Math.floor((now + seoulOffset) / dayMs) * dayMs - seoulOffset;
  renderRotom(now, seoulToday);
  const {place, chapter, cloak, id} = honeyForDay(day);
  const currentDayWindows = sunWindows(seoulToday, seoulToday + dayMs);
  const remaining = currentDayWindows.filter(([, end]) => end > now);
  const nextSun = sunWindows(hour * hourMs, hour * hourMs + 7 * dayMs)[0];

  document.querySelector("#brief-date").textContent = `${koreanDate.format(now)} · 한국시간`;
  document.querySelector("#brief-honey").textContent = place;
  const cherrim = dailyFieldData.honey.when?.sun?.[42101] ? " · 쾌청 시 체리꼬 포지폼" : "";
  document.querySelector("#brief-honey-detail").innerHTML = `신오 · ${chapter} · ${honeyCloakMarkup(id, "도롱충이 " + cloak)}${cherrim}`;
  document.querySelector("#brief-reset").textContent = `다음 위치 교체 ${koreanDate.format(rotation)} ${koreanHour.format(rotation)}`;
  document.querySelector("#brief-sun").textContent = remaining.length
    ? remaining.map(timeRange).join(" · ") : "오늘 남은 쾌청 없음";
  const currentSun = currentDayWindows.find(([start, end]) => start <= now && now < end);
  document.querySelector("#brief-sun-detail").textContent = currentSun
    ? `현재 쾌청 · ${koreanHour.format(currentSun[1])}까지` : nextSun
      ? `다음 쾌청 ${koreanDate.format(nextSun[0])} ${timeRange(nextSun)}`
    : "앞으로 7일간 예정된 쾌청 없음";
  document.querySelector("#brief-feebas").textContent = hoennFeebasRoutes[locationIndex(day, hoennFeebasRoutes.length)];
  const safari = document.querySelector("#brief-safari");
  const type = safariType(day);
  const typeIcon = globalThis.guideArt.typeMark(type);
  safari.replaceChildren();
  if (typeIcon) safari.append(typeIcon);
  safari.append(type + " 타입");
  document.querySelector("#brief-safari-next").textContent =
    `다음 타입: ${safariType(day + 1)} · ${koreanDate.format(rotation)} ${koreanHour.format(rotation)}`;
  const deoxys = document.querySelector("#brief-deoxys");
  if (deoxys) {
    const utc = new Date(now);
    const monday = Date.UTC(utc.getUTCFullYear(), utc.getUTCMonth(), utc.getUTCDate() - (utc.getUTCDay() + 6) % 7);
    const forms = ["노말폼", "어택폼", "디펜스폼", "스피드폼"];
    deoxys.textContent = "이번 주 테오키스 · " + forms[Math.floor(monday / (7 * dayMs)) % forms.length];
  }
  document.querySelector("#brief-schedule").innerHTML = Array.from({ length: 7 }, (_, index) => {
    const start = seoulToday + index * dayMs;
    const switchAt = nextReset(start);
    const beforeDay = serverDay(start);
    const afterDay = serverDay(start + dayMs - 1);
    const before = honeyForDay(beforeDay);
    const after = honeyForDay(afterDay);
    const firstHoney = honeyCloakMarkup(before.id, before.place);
    const honey = before === after ? firstHoney
      : `${firstHoney} · ${koreanHour.format(switchAt)}부터 ${honeyCloakMarkup(after.id, after.place)}`;
    const safari = beforeDay === afterDay
      ? safariType(beforeDay) : `${safariType(beforeDay)} · ${koreanHour.format(switchAt)}부터 ${safariType(afterDay)}`;
    const ranges = sunWindows(start, start + dayMs).map(timeRange);
    return `<article class="brief-day">
      <h3>${koreanDate.format(start)}</h3>
      <dl>
        <div><dt>리조트데저트 쾌청</dt><dd>${ranges.join(" · ") || "없음"}</dd></div>
        <div><dt>신오 꿀나무</dt><dd>${honey}</dd></div>
        <div><dt>프렌드사파리</dt><dd>${safari}</dd></div>
      </dl>
    </article>`;
  }).join("");
}

document.querySelector("#brief-honey-locations").innerHTML = dailyFieldData.honey.locations.map(({place, chapter, cloak, id}) =>
  `<tr><th scope="row">${place}</th><td>${chapter}</td><td>${honeyCloakMarkup(id, cloak)}</td></tr>`
).join("");
document.querySelector("#brief-honey-rates").textContent =
  '조건 보정 전, 달콤한꿀 나무의 전용 풀은 전체 조우 가중치의 ' + Math.round(dailyFieldData.honey.share * 100) +
  '%이고 그중 도롱충이는 ' + dailyFieldData.honey.pool[412] + '%예요. 실제 조우 비율은 시간과 날씨에 따라 달라집니다.';
renderBriefing();
setInterval(renderBriefing, 30_000);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) renderBriefing();
});
