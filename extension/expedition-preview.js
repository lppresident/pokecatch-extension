"use strict";

const renderExpeditionPreview = (() => {
  const panel = document.getElementById("expedition-preview");
  const results = document.getElementById("expedition-preview-results");
  const format = new Intl.NumberFormat("ko-KR");
  const nameOrder = new Intl.Collator("ko-KR");
  const candyOrder = ["exp-candy-big", "exp-candy-xl", "exp-candy-m", "exp-candy-s", "rare-candy"];
  let previous = "";
  let clocks = [];
  let previewData;
  let showRemaining = false;
  const tabs = document.getElementById("expedition-reward-tabs");
  const totalButton = document.getElementById("expedition-rewards-total");
  const remainingButton = document.getElementById("expedition-rewards-remaining");
  totalButton.addEventListener("click", () => selectRewards(false));
  remainingButton.addEventListener("click", () => selectRewards(true));

  function selectRewards(remaining) {
    showRemaining = remaining;
    totalButton.setAttribute("aria-pressed", String(!remaining));
    remainingButton.setAttribute("aria-pressed", String(remaining));
    render(previewData);
  }

  function line(parent, text, className) {
    const node = document.createElement("p");
    if (className) node.className = className;
    node.textContent = text;
    parent.append(node);
    return node;
  }

  function addRewardGroups(card, rewards) {
    const items = rewards.map(describeExpeditionReward);
    const candies = reward => reward.kind === "item" && candyOrder.includes(reward.key);
    const berries = reward => reward.kind === "item" && reward.key.endsWith("-berry");
    const byName = (a, b) => nameOrder.compare(a.name, b.name);
    const groups = [
      ["원석·조각", [
        ...items.filter(r => r.kind === "geode").sort((a, b) => b.key - a.key),
        ...items.filter(r => r.kind === "shards"),
      ]],
      ["재화", items.filter(r => r.kind === "money")],
      ["사탕", items.filter(candies).sort((a, b) => candyOrder.indexOf(a.key) - candyOrder.indexOf(b.key))],
      ["열매", items.filter(berries).sort(byName)],
      ["화석·플레이트", items.filter(r => r.kind === "fossil" || r.kind === "plate").sort(byName)],
      ["도구", items.filter(r => r.kind === "item" && !candies(r) && !berries(r)).sort(byName)],
    ];

    for (const [heading, group] of groups) {
      if (!group.length) continue;
      const title = document.createElement("h4");
      title.textContent = heading;
      const list = document.createElement("ul");
      list.className = "expedition-preview-rewards";
      for (const {kind, name, count, iconKey} of group) {
        const item = document.createElement("li");
        if (iconKey && /^[a-z0-9-]+$/.test(iconKey)) {
          const icon = document.createElement("img");
          icon.src = "assets/expedition-rewards/" + iconKey + ".png";
          icon.alt = "";
          icon.width = icon.height = 18;
          icon.addEventListener("error", () => icon.remove(), {once: true});
          item.append(icon);
        } else if (kind === "money") {
          const currency = document.createElement("span");
          currency.className = "expedition-preview-currency";
          currency.setAttribute("aria-hidden", "true");
          currency.textContent = "₽";
          item.append(currency);
        }
        const label = document.createElement("span");
        const quantity = document.createElement("b");
        quantity.textContent = format.format(count) + (kind === "money" ? "" : "개");
        label.append(name + " ", quantity);
        item.append(label);
        list.append(item);
      }
      card.append(title, list);
    }
  }

  function addRun({bay, theme, from, floor, end, recalled, rewards, remainingRewards, team}) {
    const card = document.createElement("article");
    const title = document.createElement("h3");
    const themeName = themes[theme]?.name;
    title.textContent = `${bay + 1}번 자리${themeName ? " · " + themeName : ""}`;
    card.append(title);
    const reached = floor < from ? "클리어한 층 없음" : format.format(floor) + "층";
    line(card, `${format.format(from)}층 출발 · ${recalled ? "회수 시점" : "예정 클리어"} ${reached}`);
    const status = line(card, "", "detail");
    clocks.push({status, end, recalled});

    const loot = showRemaining ? remainingRewards : rewards;
    if (loot?.length) addRewardGroups(card, loot);
    else if (!loot) line(card, "남은 보상을 계산할 층별 진행 정보가 없어요.", "detail");
    else if (!showRemaining) line(card, "저장된 보상이 없어요.", "detail");

    const experience = (showRemaining ? team.map(mon => ({...mon, xp: mon.remainingXp})) : team)
      .filter(({xp}) => loot && xp > 0);
    if (showRemaining && loot && !loot.length && !experience.length) {
      line(card, "남은 예정 보상이 없어요.", "detail");
    }
    if (experience.length) {
      const labels = experience.map(({id, shiny, xp}) =>
        `${shiny ? "✦ " : ""}${gameData.dex[id]?.name ?? "도감 #" + id} +${format.format(xp)} XP`);
      line(card, labels.join(" · "), "detail");
    }
    results.append(card);
  }

  function render(preview) {
    previewData = preview;
    panel.hidden = !preview?.count;
    if (panel.hidden) panel.open = false;
    const shown = panel.open && !panel.hidden ? preview : null;
    tabs.hidden = !shown?.runs?.length;
    const signature = JSON.stringify([shown, showRemaining]);
    if (previous !== signature) {
      previous = signature;
      clocks = [];
      results.replaceChildren();
      if (shown?.runs?.length) {
        for (const run of shown.runs) addRun(run);
        if (shown.runs.length < shown.count) line(results, "일부 탐험의 저장 결과를 읽지 못했어요.", "detail");
        if (showRemaining) line(results, "아직 도달하지 않은 층의 예정 보상이에요.", "detail");
        line(results, "저장된 보상 기준입니다. 중간에 회수하면 도달한 층까지만 받고, 일부 보상은 수령 시 바뀔 수 있어요.", "detail");
      } else if (shown) {
        line(results, shown.runs ? "저장된 결과를 읽지 못했어요." : "저장된 결과를 읽는 중이에요.", "detail");
      }
    }
    const now = Date.now();
    for (const {status, end, recalled} of clocks) {
      const seconds = Math.max(0, Math.ceil((end - now) / 1000));
      status.textContent = recalled ? "중도 회수 · 수령 대기"
        : !seconds ? "종료 · 수령 대기"
          : `남은 시간 ${format.format(Math.floor(seconds / 60))}분 ${seconds % 60}초`;
    }
  }
  return render;
})();
