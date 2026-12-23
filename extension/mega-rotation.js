"use strict";

function planMegaRotation(stops) {
  const locationOrder = (a, b) => Number(b.current) - Number(a.current) || a.chapterIndex - b.chapterIndex;
  const collecting = stops.filter(stop => stop.pending || stop.waiting).sort((a, b) =>
    Number(b.pending) - Number(a.pending) || locationOrder(a, b));
  const remaining = stops.filter(stop => !stop.pending && !stop.waiting);
  const ready = remaining.filter(canDrawMapStone).sort((a, b) =>
    (a.deadline ?? Infinity) - (b.deadline ?? Infinity) || locationOrder(a, b));
  const waiting = remaining.filter(stop => !canDrawMapStone(stop)).sort((a, b) =>
    Number(b.whenMatches) - Number(a.whenMatches) || a.remainingBattles - b.remainingBattles || locationOrder(a, b));
  return {collecting, ready, waiting};
}

const megaRotation = (() => {
  const toggle = document.getElementById("mega-rotation-toggle");
  const panel = document.getElementById("mega-rotation");
  const summary = document.getElementById("mega-rotation-summary");
  const content = document.getElementById("mega-rotation-content");
  const title = "메가스톤 추천 순회";
  let previous;
  let changed = false;
  try { toggle.checked = localStorage.getItem(megaRotationPreference) === "true"; } catch {}
  const names = ids => ids.map(id => gameData.dex[id]?.name ?? "도감 #" + id).join("·");
  const weatherName = key => adventureItemData.weather[key] ?? key ?? "맑음";

  function line(parent, text, className) {
    const element = document.createElement("p");
    element.textContent = text;
    if (className) element.className = className;
    parent.append(element);
  }

  function group(parent, label, rows, ordered = false) {
    if (!rows.length) return;
    const heading = document.createElement("h3");
    heading.textContent = label;
    const list = document.createElement(ordered ? "ol" : "ul");
    for (const stop of rows) {
      const item = document.createElement("li");
      const name = document.createElement("strong");
      name.textContent = farmMeterItemNames[stop.key] ?? stop.key;
      item.append(name);
      const color = stop.normalFound ? "이로치용 남음" : stop.shinyFound ? "일반용 남음" : "";
      if (color && !stop.pending && !stop.waiting) {
        const variant = document.createElement("small");
        variant.textContent = color;
        item.append(variant);
      }
      const condition = stop.weatherKnown ? "현재 " + weatherName(stop.weather)
        : stop.when === "night" ? "밤 20:00~08:00" : stop.when ? weatherName(stop.when) + " 필요" : null;
      line(item, [stop.region, stop.chapter, stop.place === stop.chapter ? null : stop.place,
        !stop.pending && !stop.waiting && names(stop.team), condition].filter(Boolean).join(" · "), "mega-rotation-path");
      const [status] = mapStoneStatus(stop, names, weatherName);
      line(item, status, "mega-rotation-state");
      list.append(item);
    }
    parent.append(heading, list);
  }

  function render(data) {
    panel.hidden = !toggle.checked;
    const signature = JSON.stringify([toggle.checked, data]);
    if (signature === previous) return;
    previous = signature;
    summary.textContent = title;
    content.replaceChildren();
    if (!toggle.checked) {
      panel.open = false;
      return;
    }
    if (!data) return line(content, "게임 저장을 읽으면 추천 순회가 표시돼요.");
    if (!data.unlocked) return line(content, "칼로스 리그 클리어 후 지도 메가스톤을 순회할 수 있어요.");

    const {collecting, ready, waiting} = planMegaRotation(data.stops);
    const battles = waiting.map(stop => stop.remainingBattles).filter(Boolean);
    const counts = [
      collecting.length && "줍기 " + collecting.length,
      ready.length && "판정 " + ready.length,
      battles.length && "재판정 대기 최소 " + Math.min(...battles) + "전",
    ].filter(Boolean);
    if (counts.length) summary.textContent = [title, ...counts].join(" · ");
    line(content, data.clock + " · " + (data.night ? "밤" : "낮"), "mega-rotation-clock");
    group(content, "먼저 줍기", collecting, true);
    group(content, "지금 판정할 곳", ready, true);
    group(content, "조건 맞추기", waiting);
    if (data.completed) line(content, "일반·이로치 모두 수집 " + data.completed + "종");
    if (data.stops.length) {
      line(content, "다시 시작한 뒤 누적 횟수가 오르면 추첨이 실행된 거예요. 같은 스톤은 판정 뒤 전투 " +
        adventureItemData.spotGap + "회부터 다시 판정할 수 있어요.");
    }
  }

  toggle.addEventListener("change", () => {
    changed = true;
    void chrome.storage.local.set({[megaRotationPreference]: toggle.checked}).catch(() => {});
    render(null);
    if (toggle.checked) void refreshGame(true);
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local" || !Object.hasOwn(changes, megaRotationPreference)) return;
    changed = true;
    const enabled = changes[megaRotationPreference].newValue === true;
    if (toggle.checked === enabled) return;
    toggle.checked = enabled;
    render(null);
  });
  void chrome.storage.local.get(megaRotationPreference).then(entries => {
    if (changed) return;
    if (Object.hasOwn(entries, megaRotationPreference)) {
      toggle.checked = entries[megaRotationPreference] === true;
      render(null);
    } else if (toggle.checked) {
      return chrome.storage.local.set({[megaRotationPreference]: true});
    }
  }).catch(() => {});
  render(null);
  return {enabled: () => toggle.checked, render};
})();
