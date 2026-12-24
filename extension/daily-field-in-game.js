"use strict";

function watchDailyField(doc, options) {
  const {larvesta, weather, rotom} = dailyFieldData;
  const currentOptions = () => {
    const value = typeof options === "function" ? options() : options || {};
    return {larvesta: value.larvesta !== false, honey: value.honey !== false, rotom: value.rotom !== false};
  };
  const formatTime = new Intl.DateTimeFormat("ko-KR", {hour: "2-digit", minute: "2-digit", hourCycle: "h23"});
  const formatDay = new Intl.DateTimeFormat("ko-KR", {month: "numeric", day: "numeric"});
  const hourAt = at => new Date(at).getHours();
  const preference = "pokecatch-guide.daily-field-open";
  let panel;
  let lastRaw;
  let save;
  let stopped = false;

  function when(at, now) {
    const date = formatDay.format(at);
    return (date === formatDay.format(now) ? "" : date + " ") + formatTime.format(at);
  }

  function rotomLabels(keys) {
    return keys.map(key => rotom.labels[key] || key).join("·");
  }

  function rotomCondition(form) {
    const time = form.static.time.includes("night") ? "밤" : form.static.time.includes("day") ? "낮" : "";
    return [time, rotomLabels(form.static.weather)].filter(Boolean).join(" ");
  }

  function rotomRow(form, now, state) {
    const status = dailyField.rotomStatus(form.key, now, state, hourAt);
    const {saved, current, windows} = status;
    const cond = rotomCondition(form);
    const wild = form.wilds[0];
    const currentWindow = current.ok ? windows.find(([from, to]) => from <= now && now < to) : null;
    const upcoming = windows.find(([from]) => from > now);
    const until = currentWindow ? when(currentWindow[1], now) + "까지" : "";
    const nextText = upcoming ? when(upcoming[0], now) : null;
    const nowText = "지금 " + (form.static.weather.length ? rotomLabels([current.weather]) : current.night ? "밤" : "낮") +
      (until ? " · " + until : "");
    let detail;
    let place = "신오 · " + form.static.chapter + " → " + (form.key === "base" ? "숲의 양옥집" : form.static.place);
    if (form.key === "base") {
      if (!saved.questDone) {
        detail = current.ok
          ? "지금 밤 · " + form.static.place + " 1회 조우 · 야생은 조우 후"
          : nextText ? "다음 밤 " + nextText + " · " + form.static.place + " 1회 조우" : "7일 내 밤 없음";
      } else {
        const hotel = form.wilds[1];
        const wildText = "야생 " + wild.share + " · 황폐해진 호텔 상시 " + hotel.share;
        detail = current.ok ? "지금 밤 · " + wildText
          : nextText ? "다음 밤 " + nextText + " · " + wildText : "7일 내 밤 없음 · 황폐해진 호텔 상시 " + hotel.share;
      }
    } else if (!saved.ready) {
      detail = "선행 · 로토무 포획 필요";
    } else if (!saved.questDone) {
      detail = current.ok ? nowText + " · 정적 조우 25%"
        : nextText ? "다음 " + cond + " " + nextText + " · 정적 조우 25%" : "7일 내 " + cond + " 없음";
    } else {
      const wildText = "야생 5(" + wild.share + ")";
      detail = current.ok ? nowText + " · " + wildText
        : nextText ? "다음 " + cond + " " + nextText + " · " + wildText : "7일 내 " + cond + " 없음";
    }
    const short = current.ok && (saved.ready || form.key === "base")
      ? form.short + " 지금!" : form.short + " " + cond;
    return {
      kind: "rotom", form: form.key, region: rotom.chapters[String(form.static.ch)].region,
      chapter: form.static.ch, route: form.key === "base" ? "숲의 양옥집" : form.static.place,
      title: form.name, short, shortName: form.short, live: current.ok && (saved.ready || form.key === "base"),
      detail, place, image: form.image, next: upcoming ? upcoming[0] : null,
    };
  }

  function rows(now, state, settings) {
    const tree = dailyField.honeyForDay(dailyField.serverDay(now));
    const sunny = dailyField.desertWeather(now, hourAt, state) === "sun";
    const nextSlot = (Math.floor(now / weather.slotMs) + 1) * weather.slotMs;
    const nextSun = sunny ? null : dailyField.sunWindows(nextSlot, nextSlot + 7 * 86_400_000, hourAt, state)[0];
    const sunStatus = sunny ? "지금 쾌청" : nextSun ? "다음 쾌청 예상 " + when(nextSun[0], now) : "7일 내 쾌청 예보 없음";
    const collected = Boolean(state.adv?.gifts?.["egg:636"]);
    const quest = collected ? "알 획득 완료 · 쾌청에 야생 등장"
      : state.adv?.badges?.includes(larvesta.badge) ? "쾌청에 챕터 시작 후 아이템 칸에서 알 획득" : "알 조건 · 하나 리그 클리어";
    const entries = [];
    if (settings.larvesta) {
      const ready = collected || Boolean(state.adv?.badges?.includes(larvesta.badge));
      entries.push({region: "unova", chapter: larvesta.index, route: larvesta.place, title: "활화르바", short: sunny ? "활화르바 · 지금 쾌청" : "활화르바 · " + (nextSun ? when(nextSun[0], now) : "쾌청 대기"),
        live: sunny && ready,
        place: "하나 · " + larvesta.chapter + " → " + larvesta.place, detail: sunStatus + " · " + quest,
        image: "assets/pokemon/636.png"});
    }
    if (settings.honey) {
      entries.push({region: "sinnoh", chapter: tree.index, route: tree.place, title: "달콤한꿀 나무", short: "꿀나무 · " + tree.cloak,
        live: tree.index <= (state.adv?.unlocked ?? 0),
        place: "신오 · " + tree.chapter + " → " + tree.place,
        detail: "도롱충이 " + tree.cloak + (dailyFieldData.honey.when?.sun?.[42101] ? " · 쾌청이면 체리꼬 포지폼" : "") +
          " · 다음 위치 교체 " + when(dailyField.nextReset(now), now),
        image: "assets/items/honey.png"});
    }
    if (settings.rotom) {
      entries.push(...rotom.forms.map(form => rotomRow(form, now, state)));
      const base = rotom.forms.find(form => form.key === "base");
      if (state.adv?.gifts?.[base.quest]) {
        const hotel = base.wilds[1];
        entries.push({
          kind: "rotom", form: "base", region: rotom.chapters[String(hotel.ch)].region, chapter: hotel.ch, route: hotel.place,
          title: base.name, short: "로토무 상시", shortName: "로토무", live: true, mapOnly: true,
          place: "칼로스 · " + hotel.chapter + " → " + hotel.place,
          detail: "야생 " + hotel.weight + "(" + hotel.share + ") · 상시", image: base.image, next: null,
        });
      }
    }
    return entries;
  }

  function createPanel(anchor) {
    const details = doc.createElement("details");
    details.className = "pkc-daily-field";
    try { details.open = localStorage.getItem(preference) === "true"; } catch {}
    const summary = doc.createElement("summary");
    summary.textContent = "오늘 브리핑";
    const list = doc.createElement("div");
    details.append(summary, list);
    details.addEventListener("toggle", () => {
      try { localStorage.setItem(preference, String(details.open)); } catch {}
    });
    anchor.append(details);
    return {details, list};
  }

  function showPanel(anchor, entries) {
    const visible = entries.filter(entry => !entry.mapOnly);
    if (!visible.length) {
      panel?.details.remove();
      panel = undefined;
      return;
    }
    if (panel?.details.parentNode !== anchor) {
      panel?.details.remove();
      panel = createPanel(anchor);
    }
    const signature = JSON.stringify(visible);
    if (panel.signature === signature) return;
    panel.signature = signature;
    panel.list.replaceChildren(...visible.map(({image, title, detail, place}) => {
      const row = doc.createElement("p");
      const icon = doc.createElement("img");
      icon.src = image;
      icon.alt = "";
      icon.width = icon.height = 18;
      const label = doc.createElement("strong");
      label.textContent = title;
      const text = doc.createElement("span");
      text.textContent = place + " · " + detail;
      row.append(icon, label, text);
      return row;
    }));
  }

  function showMap(map, entries, now) {
    const placed = new Set();
    function mark(anchor, text, title = text) {
      if (!anchor) return;
      let label = anchor.querySelector(":scope > [data-pkc-daily-field]");
      if (!label) {
        label = doc.createElement("span");
        label.dataset.pkcDailyField = "";
        anchor.append(label);
      }
      placed.add(label);
      if (label.textContent !== text) label.textContent = text;
      if (label.title !== title) label.title = title;
    }
    const grouped = new Map();
    function add(anchor, text, title) {
      if (!anchor) return;
      const list = grouped.get(anchor) || [];
      list.push({text, title});
      grouped.set(anchor, list);
    }
    const liveEntries = entries.filter(entry => entry.live === true);
    for (const entry of liveEntries) {
      const region = map.querySelector('.pg-regions .rg[data-rg="' + entry.region + '"]');
      const chapter = map.querySelector('.mp-list .mp-row[data-ch="' + entry.chapter + '"]');
      if (entry.kind === "rotom") {
        add(chapter?.querySelector(".t"), entry.short, entry.place + " · " + entry.detail);
        if (chapter?.classList.contains("sel")) {
          add(map.querySelector(".pg-info .ch-det .mp-chips"), entry.title + " · " + entry.route + " · " + entry.detail, entry.detail);
        }
      } else {
        add(region, entry.region === "sinnoh" ? "꿀나무 · " + entry.route : entry.short, entry.detail);
        add(chapter?.querySelector(".t"), entry.short, entry.detail);
        if (chapter?.classList.contains("sel")) {
          add(map.querySelector(".pg-info .ch-det .mp-chips"), entry.title + " · " + entry.route + " · " + entry.detail, entry.detail);
        }
      }
    }
    const rotomEntries = liveEntries.filter(entry => entry.kind === "rotom");
    const rotomRegions = new Set();
    for (const entry of rotomEntries) {
      const region = map.querySelector('.pg-regions .rg[data-rg="' + entry.region + '"]');
      if (!region || rotomRegions.has(region)) continue;
      rotomRegions.add(region);
      const list = rotomEntries.filter(item => item.region === entry.region);
      add(region, "로토무 지금 " + list.length + "곳", list.map(item => item.place + " · " + item.detail).join("\n"));
    }
    for (const [anchor, list] of grouped) {
      const texts = [...new Set(list.map(item => item.text).filter(Boolean))];
      const titles = [...new Set(list.map(item => item.title).filter(Boolean))];
      mark(anchor, texts.join(" · "), titles.join("\n"));
    }
    for (const label of map.querySelectorAll("[data-pkc-daily-field]")) if (!placed.has(label)) label.remove();
  }

  function draw() {
    if (stopped || doc.hidden) return;
    const adventure = doc.querySelector("#screen-adventure.active .adv-side");
    const map = doc.querySelector("#screen-map.active #map-root:has(.pg-regions)");
    if (!adventure && !map) return;
    const raw = localStorage.getItem("gachamon-save-v1");
    if (!raw) return;
    if (raw !== lastRaw) {
      lastRaw = raw;
      try { save = JSON.parse(raw); } catch { save = null; }
    }
    if (!save?.adv) return;
    if (!doc.getElementById("pkc-daily-field-style")) {
      const style = doc.createElement("style");
      style.id = "pkc-daily-field-style";
      style.textContent = `
        .pkc-daily-field { padding:4px 8px; border:1px solid var(--line, #41506a); border-radius:8px;
          background:var(--panel, #1d2637); color:var(--text, #edf4ff); font:12px/1.45 system-ui,sans-serif; }
        .pkc-daily-field summary { cursor:pointer; font-weight:700; }
        .pkc-daily-field p { display:grid; grid-template-columns:18px 1fr; gap:1px 6px; margin:5px 0 3px; }
        .pkc-daily-field p span { grid-column:2; }
        .pkc-daily-field img { object-fit:contain; image-rendering:pixelated; }
        #map-root [data-pkc-daily-field] { display:block; width:fit-content; max-width:100%; margin-top:2px;
          padding:1px 5px; border:0; border-radius:4px; background:#23374a; color:#c6edff;
          font:600 11px/1.35 system-ui,sans-serif; overflow-wrap:anywhere; }
      `;
      doc.head.append(style);
    }
    const now = Math.max(Date.now(), Number(localStorage.getItem("pokecatch.clock")) || 0);
    const entries = rows(now, save, currentOptions());
    if (adventure) showPanel(adventure, entries);
    if (map) showMap(map, entries, now);
  }

  function afterClick(event) {
    if (event.target.closest?.("#map-root, [data-screen='map'], [data-screen='adventure']")) setTimeout(draw, 0);
  }
  doc.addEventListener("click", afterClick, true);
  doc.addEventListener("visibilitychange", draw);
  const timer = setInterval(draw, 5000);
  draw();
  return () => {
    stopped = true;
    clearInterval(timer);
    doc.removeEventListener("click", afterClick, true);
    doc.removeEventListener("visibilitychange", draw);
    panel?.details.remove();
    for (const label of doc.querySelectorAll("#map-root [data-pkc-daily-field]")) label.remove();
    doc.getElementById("pkc-daily-field-style")?.remove();
  };
}
