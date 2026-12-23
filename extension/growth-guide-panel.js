"use strict";

function renderGrowthGuide({team, baseline, ranks, megas, missing, highlights, useCurrent, context, availableCount, size, trials = 100}, parent = $("#sim-results"), status = $("#sim-status")) {
  if (availableCount != null) {
    status.textContent = `출전 조건에 맞는 보유 포켓몬으로 ${availableCount}/${size}자리까지 구성할 수 있어요.`;
    return;
  }
  const card = (title) => simulationCard(title, parent);
  const rankName = (rank) => ["0", "I", "II", "III", "IV", "V"][rank];
  const label = (mon) => `${mon.shiny ? "✦ " : ""}${mon.name} · Lv.${mon.level} · 랭크 ${rankName(mon.rank)}`;
  const teamLine = (parent, mon) => {
    const line = document.createElement("p");
    parent.append(globalThis.pokemonIcons.label(line, mon.id, label(mon), mon.shiny));
  };
  const {kind, tier, theme, from, cap, bouts} = context;
  const metric = (result) => {
    if (kind === "expedition") return `중앙값 ${result.median}층 · 하위 10% ${result.low}층 · 평균 ${result.mean.toFixed(1)}층 · ${Math.max(200, from)}층 도달 ${Math.round(result.reach * 100)}%`;
    if (kind === "farm" || kind === "elite-league") {
      const speed = result.clearSeconds == null ? "" : ` · 평균 ${farmClearTime(result.clearSeconds)}`;
      return `${result.wins}/${result.hours ?? 100}회 완주${speed}`;
    }
    return `승률 ${simulationWinRate(result)}${clearTimeLabel(result)} · 평균 보스 HP ${Math.round(result.damage * 100)}% 피해`;
  };
  const deltaLabel = (result, reference) => {
    const floors = kind === "expedition";
    const change = floors ? result.median - reference.median : result.wins - reference.wins;
    return `${change > 0 ? "+" : ""}${change}${floors ? "층" : "%p"}`;
  };
  const comparison = (result, reference = baseline) => `${metric(result)} (${deltaLabel(result, reference)})`;
  const jewelName = (key) => {
    const [type, rarity] = key.split(":");
    return `${gameData.types[type] ?? type} ${["흔함", "조금 드묾", "드묾", "전설", "지존"][rarity]} 주얼`;
  };
  const expandable = (parent, title) => {
    const details = document.createElement("details");
    const summary = document.createElement("summary");
    summary.textContent = title;
    details.append(summary);
    parent.append(details);
    return details;
  };

  function showJewelCost(row, cost) {
    if (cost.missing === null) return simulationLine(row, `주얼 ${cost.need}개 필요 · 이 폼의 주얼 종류를 확인하지 못했어요.`);
    simulationLine(row, `필요 ${cost.need}개 · ${cost.missing ? `${cost.missing}개 부족` : "보유분으로 충당 가능"}`);
    const stock = game.growthInventory.jewels;
    simulationLine(row, cost.keys.map((key) => `${jewelName(key)} ${stock[key] ?? 0}개 보유`).join(" / "));
    const split = Object.entries(cost.use).map(([key, count]) => `${jewelName(key)} ${count}개`);
    if (split.length) simulationLine(row, `사용 예시 · ${split.join(" + ")}`);
  }

  function limitedList(parent, rows, render) {
    rows.slice(0, 2).forEach((row) => render(parent, row));
    if (rows.length <= 2) return;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "growth-more";
    button.textContent = `나머지 ${rows.length - 2}개 보기`;
    button.addEventListener("click", () => {
      rows.slice(2).forEach((row) => render(parent, row));
      button.remove();
    }, {once: true});
    parent.append(button);
  }

  function shortEffect(result) {
    if (kind === "expedition") {
      const change = result.median - baseline.median;
      if (change) return `중앙값 ${baseline.median} → ${result.median}층`;
      return `하위 10% ${baseline.low} → ${result.low}층 · 평균 ${baseline.mean.toFixed(1)} → ${result.mean.toFixed(1)}층`;
    }
    const action = kind === "farm" || kind === "elite-league" ? "완주" : "승리";
    if (result.wins !== baseline.wins) return `${baseline.trials ?? baseline.hours ?? 100}회 중 ${action} ${baseline.wins} → ${result.wins}회`;
    if ((kind === "elite" || kind === "capture") &&
        result.clearSeconds != null && baseline.clearSeconds != null &&
        battleTime(result.clearSeconds) !== battleTime(baseline.clearSeconds)) {
      return `예상 클리어 ${battleTime(baseline.clearSeconds)} → ${battleTime(result.clearSeconds)}`;
    }
    if (result.damage != null && result.damage !== baseline.damage) {
      return `평균 보스 HP 피해 ${(baseline.damage * 100).toFixed(1)} → ${(result.damage * 100).toFixed(1)}%`;
    }
    if (result.clearSeconds != null && baseline.clearSeconds != null) {
      return `평균 완주 ${farmClearTime(baseline.clearSeconds)} → ${farmClearTime(result.clearSeconds)}`;
    }
    return metric(result);
  }

  const title = kind === "expedition" ? `${themes[theme].name} · ${from}층 시작`
    : kind === "elite-league" ? `엘리트 리그 ${rankName(tier)}`
    : kind === "elite" ? `엘리트 ${rankName(tier)}` : kind === "farm" ? "일반 모험" : "포획 레이드";
  status.textContent = `${title} · ${useCurrent ? "현재 팀 기준" : "보유 포켓몬 기준"} · 표시된 편성마다 ${trials}회`;
  const current = card(useCurrent ? "현재 팀" : (kind === "expedition" || baseline.wins) ? "추천 출전팀" : "비교한 편성 중 최고 성적");
  simulationLine(current, metric(baseline));
  if (kind === "elite" || kind === "capture") simulationLine(current, raidTimingNote);
  if (context.regional) simulationLine(current, regionalRaidNote(context.allyCount));
  if (kind === "capture" && cap < 100) simulationLine(current, `전투 레벨 상한 Lv.${cap}`);
  const lineup = document.createElement("div");
  lineup.className = "growth-teammates";
  team.forEach((mon) => lineup.append(globalThis.pokemonIcons.label(document.createElement("span"), mon.id,
    `${mon.shiny ? "✦ " : ""}${mon.name}`, mon.shiny)));
  current.append(lineup);
  const lineupDetails = expandable(current, "팀 레벨·랭크 보기");
  team.forEach((mon) => teamLine(lineupDetails, mon));
  if (bouts) {
    const progress = expandable(current, "상대별 누적 돌파");
    bouts.forEach((name, i) => simulationLine(progress, `${name} · ${baseline.stageWins[i]}/${baseline.hours ?? 100}회`));
  }

  const compactGrowth = highlights.map(({kind, row}) => {
    const after = kind === "mega-rank" ? row.followup.after : row.after;
    const action = kind === "rank" ? `랭크 ${rankName(row.before.rank)} → ${rankName(after.rank)}`
      : kind === "mega-rank" ? "메가진화·랭크업" : "메가진화";
    return {label: action, members: [after], partial:true};
  });
  showCompactRecommendation(`${title} · 육성`, compactGrowth);
  const overview = card("먼저 볼 육성 후보");
  if (!highlights.length) simulationLine(overview, "비교한 변경 중 기준 팀보다 성적이 좋아진 경우가 없어요.");
  for (const {kind, row, result, ready} of highlights) {
    const evolved = kind !== "rank";
    const after = kind === "mega-rank" ? row.followup.after : row.after;
    const cost = kind === "rank" ? row.cost : kind === "mega-rank" ? row.followup.cost : null;
    const line = document.createElement("p");
    const name = document.createElement("strong");
    const nameText = evolved ? after.name + (cost ? ` · 랭크 ${rankName(after.rank)}` : "")
      : `${after.name} · 랭크 ${rankName(row.before.rank)} → ${rankName(after.rank)}`;
    line.append(globalThis.pokemonIcons.label(name, after.id, nameText, after.shiny));
    overview.append(line);
    simulationLine(overview, shortEffect(result));
    const resources = [
      evolved ? `${after.shiny ? "이로치 " : ""}메가스톤 ${row.have ? "보유" : "1개 필요"}` : null,
      cost?.missing == null ? (cost ? "주얼 종류 미확인" : null)
        : cost.missing ? `주얼 ${cost.missing}개 부족` : "주얼 보유분으로 가능",
      cost ? "Lv.100 육성 기준" : null,
    ].filter(Boolean);
    if (ready) line.classList.add("growth-ready");
    simulationLine(overview, resources.join(" · "));
  }

  const megaCard = card("메가진화 전후");
  if (!megas.length) {
    const currentMega = team.find(({id}) => gameData.dex[id]?.mega);
    const keep = currentMega ? `현재 ${currentMega.name} 편성을 유지하세요.` : "현재 편성을 유지하세요.";
    simulationLine(megaCard, `비교한 메가진화 후보 중 더 나은 교체는 없어요. ${keep}`);
  }
  limitedList(megaCard, megas, (parent, {before, after, baseResult, result, have, followup, replaced, evolutionImproves}) => {
    const changes = evolutionImproves ? [
      baseResult && `진화 효과 ${deltaLabel(result, baseResult)}`,
      `기준 팀 대비 ${deltaLabel(result, baseline)}`,
    ].filter(Boolean).join(" · ")
      : `메가진화·랭크 ${rankName(followup.after.rank)} 육성 후 기준 팀 대비 ${deltaLabel(followup.result, baseline)}`;
    const row = expandable(parent, `${before.name} → ${after.name} · ${changes}`);
    if (replaced) simulationLine(row, `${replaced.name} 자리와 교체`);
    teamLine(row, before);
    if (baseResult) simulationLine(row, `진화 전 · ${metric(baseResult)}`);
    else if (result) simulationLine(row, "일반 폼은 이 자리에 출전할 수 없어 진화 전 수치를 비교할 수 없어요.");
    teamLine(row, after);
    simulationLine(row, `진화 후 · ${metric(result)}`);
    simulationLine(row, `${before.shiny ? "이로치" : "일반"} 메가스톤 ${have}개 보유${have ? "" : " · 스톤 획득 후 가정"}`);
    if (followup) {
      simulationLine(row, `메가진화 후 랭크 ${rankName(followup.after.rank)}·Lv.100 · ${metric(followup.result)}`);
      simulationLine(row, `진화 직후 대비 ${deltaLabel(followup.result, result)} · 기준 팀 대비 ${deltaLabel(followup.result, baseline)}`);
      showJewelCost(row, followup.cost);
    }
  });

  const rankCard = card("랭크업과 필요한 주얼");
  simulationLine(rankCard, "랭크업하면 Lv.5로 돌아갑니다. 아래 결과는 해당 개체를 다시 Lv.100까지 키운 뒤이며, 다른 팀원은 그대로입니다.");
  if (!ranks.length) simulationLine(rankCard, "기준 팀이 모두 최대 랭크에 도달했어요.");
  const immediate = ranks.filter(({before, after}) => after.rank === before.rank + 1);
  function renderRank(root, {before, after, cost, levelOnly, result}) {
    const row = expandable(root, `${before.name} ${rankName(before.rank)} → ${rankName(after.rank)} · ${comparison(result)}`);
    teamLine(row, after);
    if (before.level < 100) simulationLine(row, `현재 랭크로 Lv.100만 달성하면 ${metric(levelOnly)} · 같은 Lv.100에서 랭크업 효과 ${comparison(result, levelOnly)}`);
    showJewelCost(row, cost);
  }
  const later = ranks.filter(({before, after}) => after.rank > before.rank + 1);
  limitedList(rankCard, [...immediate, ...later], renderRank);

  const missingCard = card("영입하면 좋아지는 후보");
  if (!missing.length) {
    simulationLine(missingCard, kind === "expedition"
      ? "비교한 미보유 후보 중 기준 팀보다 중앙값이 오른 포켓몬은 없어요."
      : "비교한 미보유 후보 중 기준 팀보다 성적이 좋아진 포켓몬은 없어요.");
    return;
  }
  simulationLine(missingCard, "미보유 일반 개체를 Lv.100으로 가정하고, 효과가 확인된 랭크를 표시합니다.");
  limitedList(missingCard, missing, (parent, {before, after, result, cost}) => {
    const row = expandable(parent, `${before.name} → ${after.name} · ${shortEffect(result)}${cost ? ` · 랭크 ${rankName(after.rank)}` : ""}`);
    teamLine(row, after);
    simulationLine(row, comparison(result));
    if (cost) showJewelCost(row, cost);
  });
}
