"use strict";

const megaRotationPreference = "pokecatch-guide.mega-rotation";

function canDrawMapStone(stop) {
  return stop.kalosDone !== false && !stop.locked && stop.whenMatches &&
    !stop.remainingBattles && !stop.missingTeam?.length && !stop.avoid;
}

function mapStoneStatus(stop, pokemon, weather) {
  if (stop.pending) return [stop.shiny ? "✦ 이로치 ? 등장 · 지도에서 줍기" : "? 등장 · 지도에서 줍기", "ready"];
  if (stop.waiting) return [stop.shiny ? "✦ 이로치 당첨 · 챕터 다시 시작 후 줍기" : "당첨 · 챕터 다시 시작 후 줍기", "ready"];
  if (stop.kalosDone === false) return ["칼로스 리그 클리어 필요", "waiting"];
  if (stop.locked) return ["챕터 해금 필요", "waiting"];
  const parts = [];
  const pityOn = typeof supplementalOptions !== "undefined" && supplementalOptions.megaDropPity &&
    stop.baseP < 1 && Number.isFinite(stop.guaranteedAt);
  const pityText = pityOn ? stop.p >= 1 ? " (다음 확정)"
    : " (" + Math.max(0, Math.floor(Number(stop.dry) || 0)) + "/" + stop.guaranteedAt + "회)" : "";
  if (stop.remainingBattles) parts.push("재판정까지 전투 " + stop.remainingBattles + "회");
  if (stop.missingPc?.length) parts.push(pokemon(stop.missingPc) + " 출전 가능 개체 필요");
  else if (stop.missingTeam?.length) parts.push(pokemon(stop.missingTeam) + (stop.needsTeamSync ? " 실제 전투팀에 반영 필요" : " 팀에 넣기"));
  if (stop.avoid) parts.push((stop.avoidInWeather ? weather(stop.avoidInWeather) + "면 " : "") + pokemon([stop.avoid]) + " 제외");
  if (!stop.whenMatches) {
    if (stop.when === "night") parts.push("밤에 시작");
    else if (stop.weatherKnown === false) parts.push(weather(stop.when) + " 여부 확인");
    else parts.push(weather(stop.when) + "에 시작");
  }
  const rateShown = !parts.length;
  if (rateShown) {
    const rate = new Intl.NumberFormat("ko-KR", {style: "percent", maximumFractionDigits: 2}).format(stop.p);
    parts.push(pityOn ? "다시 시작 시 " + rate + (stop.boosted && stop.p < 1 ? "↑" : "") + " 판정" + pityText
      : "다시 시작 시 " + rate + " 판정" + (stop.boosted ? " (연속 미획득 보정)" : ""));
  }
  parts.push("판정 누적 " + stop.attempts + "회" + (pityOn && !rateShown ? pityText : ""));
  return [parts.join(" · "), canDrawMapStone(stop) ? "ready" : "waiting"];
}

function renderMegaMapBadges(root, rotation, labels) {
  const {itemName, pokemon, weather} = labels;
  const stops = (rotation?.unlocked ? rotation.stops : []).slice().sort((a, b) =>
    Number(b.pending) - Number(a.pending) || Number(b.waiting) - Number(a.waiting));
  const current = new Set();

  function show(anchor, entries) {
    if (!anchor || !entries.length) return;
    let group = anchor.querySelector(":scope > [data-pkc-map-stones]");
    if (!group) {
      group = root.ownerDocument.createElement("span");
      group.className = "pkc-map-stones";
      anchor.append(group);
    }
    current.add(group);
    const signature = JSON.stringify([typeof supplementalOptions === "undefined" ? null : Boolean(supplementalOptions.megaDropPity), entries]);
    if (group.dataset.pkcMapStones === signature) return;
    group.dataset.pkcMapStones = signature;
    group.replaceChildren(...entries.map(({text, detail, tone}) => {
      const chip = root.ownerDocument.createElement("span");
      chip.textContent = text;
      chip.title = detail;
      chip.dataset.tone = tone;
      return chip;
    }));
  }

  function chapterEntries(chapter, expanded = false) {
    return stops.filter(stop => stop.chapterIndex === chapter).map(stop => {
      const name = itemName(stop.key);
      const [status, tone] = mapStoneStatus(stop, pokemon, weather);
      let short = "조건 대기";
      if (stop.pending) short = stop.shiny ? "✦ ? 등장" : "? 등장";
      else if (stop.waiting) short = "줍기 대기";
      else if (stop.remainingBattles) short = stop.remainingBattles + "전 남음";
      else if (canDrawMapStone(stop)) short = "판정 가능";
      else if (stop.avoid || stop.missingTeam?.length) short = "편성 확인";
      else if (stop.when === "night") short = "밤 대기";
      else if (stop.when) short = weather(stop.when) + " 대기";
      return {text: name + " · " + (expanded ? status : short), detail: name + " · " + status, tone};
    });
  }

  for (const region of root.querySelectorAll(".pg-regions .rg[data-rg]")) {
    const regional = stops.filter(stop => stop.regionKey === region.dataset.rg);
    if (!regional.length) continue;
    const pickups = regional.filter(stop => stop.pending || stop.waiting).length;
    const ready = regional.filter(stop => !stop.pending && !stop.waiting && canDrawMapStone(stop)).length;
    const remaining = regional.filter(stop => !stop.pending && !stop.waiting && stop.remainingBattles)
      .map(stop => stop.remainingBattles);
    const summary = [
      pickups > 0 && "줍기 " + pickups,
      ready > 0 && "판정 " + ready,
      remaining.length > 0 && Math.min(...remaining) + "전",
    ].filter(Boolean).join(" · ");
    show(region, [{text: "메가 · " + (summary || "조건 대기"),
      detail: regional.map(stop => itemName(stop.key) + " · " + mapStoneStatus(stop, pokemon, weather)[0]).join("\n"),
      tone: pickups || ready ? "ready" : "waiting"}]);
  }

  for (const row of root.querySelectorAll(".mp-list .mp-row[data-ch]")) {
    show(row.querySelector(".t"), chapterEntries(Number(row.dataset.ch)));
  }
  const detail = root.querySelector(".pg-info .ch-det");
  const selectedChapter = root.querySelector(".mp-list .mp-row.sel[data-ch]")?.dataset.ch;
  show(detail?.querySelector(".mp-chips"), chapterEntries(Number(selectedChapter), true));
  for (const badge of root.querySelectorAll("[data-pkc-map-stones]")) {
    if (!current.has(badge)) badge.remove();
  }
}

function watchMegaMapBadges(doc, storage) {
  const labels = {
    itemName: key => farmMeterItemNames[key] ?? key,
    pokemon: ids => ids.map(id => adventureItemData.spotPokemon[id] ?? "도감 #" + id).join("·"),
    weather: key => adventureItemData.weather[key] ?? key,
  };
  let timer;
  let heardPreference = false;
  let style;
  let queued = false;

  function draw() {
    if (!timer || doc.hidden) return;
    const root = doc.querySelector("#screen-map.active #map-root:has(.pg-regions)");
    if (!root) return;
    if (!style) {
      style = doc.createElement("style");
      style.textContent = `
        #map-root .pkc-map-stones {
          display:flex; gap:2px 4px; flex-wrap:wrap; text-align:left; min-width:0; max-width:100%;
        }
        #map-root .mp-row .pkc-map-stones { margin-top:3px; }
        #map-root .mp-chips > .pkc-map-stones { flex-basis:100%; margin:0; padding:0; border:0; background:none; }
        #map-root .pkc-map-stones > span {
          display:inline-block; max-width:100%; padding:1px 5px; border:0; border-radius:4px;
          background:#253148; color:#f6d089; font:600 11px/1.35 system-ui,sans-serif; overflow-wrap:anywhere;
        }
        #map-root .pkc-map-stones > span[data-tone="ready"] { background:#1d3c3c; color:#b4f1cd; }
      `;
      doc.head.append(style);
    }
    let rotation;
    try {
      rotation = readGameRoster({}, [], shinyDexData, {}, null, false, null, {}, adventureItemData, true, true).megaRotation;
    } catch {}
    renderMegaMapBadges(root, rotation, labels);
  }

  function afterMapClick(event) {
    if (queued || !event.target.closest?.("#map-root, [data-screen='map']")) return;
    queued = true;
    setTimeout(() => {
      queued = false;
      draw();
    }, 0);
  }

  function setEnabled(enabled) {
    if (enabled && !timer) {
      timer = setInterval(draw, 1500);
      doc.addEventListener("click", afterMapClick, true);
      doc.addEventListener("visibilitychange", draw);
      draw();
    } else if (!enabled && timer) {
      clearInterval(timer);
      timer = null;
      doc.removeEventListener("click", afterMapClick, true);
      doc.removeEventListener("visibilitychange", draw);
      doc.querySelectorAll("#map-root [data-pkc-map-stones]").forEach(badge => badge.remove());
      style?.remove();
      style = null;
    }
  }

  const megaDropPityKey = "pokecatch-guide.supplemental-info.megaDropPity";
  storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if (Object.hasOwn(changes, megaDropPityKey)) setTimeout(draw, 0);
    if (!Object.hasOwn(changes, megaRotationPreference)) return;
    heardPreference = true;
    setEnabled(changes[megaRotationPreference].newValue === true);
  });
  void storage.local.get(megaRotationPreference).then(entries => {
    if (!heardPreference) setEnabled(entries[megaRotationPreference] === true);
  }).catch(() => {});
}
