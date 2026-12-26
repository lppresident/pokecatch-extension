"use strict";

let farmSnapshot = null;
let farmWorking = null;
let farmRecommendedTeam = [];
const farmExcluded = new Set();

const farmTaskButtons = {
  analysis: ["#farm-analyze", "내 팀 분석"],
  best: ["#farm-find-team", "최상 편성 찾기"],
  substitutes: ["#farm-find-substitute", "대체 포켓몬 비교"],
  growth: ["#farm-grow", "내 팀 육성 효과 비교"],
};
const farmCount = new Intl.NumberFormat("ko-KR", {maximumFractionDigits: 0});
const farmDecimal = new Intl.NumberFormat("ko-KR", {minimumFractionDigits: 1, maximumFractionDigits: 1});
const farmItemRate = new Intl.NumberFormat("ko-KR", {maximumFractionDigits: 2});
const farmRank = ["0", "I", "II", "III", "IV", "V"];

function farmOfflineAvailable(screen) {
  const route = farmData.routes[screen?.chapter];
  return !!route?.league && !!screen.completedLeagueRegions?.includes(route.region);
}

function ensureFarmTimingMode(screen) {
  let select = $("#farm-timing-mode");
  if (!select) {
    const label = document.createElement("label");
    label.id = "farm-timing-row";
    label.textContent = "파밍 시간 기준 ";
    select = document.createElement("select");
    select.id = "farm-timing-mode";
    addOption(select, "온라인 (화면 켜짐)", "online");
    addOption(select, "오프라인 (관장전 제외)", "offline");
    label.append(select);
    $("#farm-analysis-map").after(label);
    select.addEventListener("change", resetFarmAnalysis);
  }
  const available = farmOfflineAvailable(screen);
  $("#farm-timing-row").hidden = !available;
  if (!available) select.value = "online";
  return available && select.value === "offline";
}

function readFarmAnalysisContext() {
  const screen = game.screen;
  const route = farmData.routes[screen.chapter];
  if (!route) return null;
  const byIndex = new Map(candidates.map((mon) => [mon.rosterIndex, mon]));
  const team = screen.team.slice(0, 6).map((id) => byIndex.get(id));
  const missing = screen.team.filter((index) => !byIndex.has(index)).map((index) => game.captured[index]?.id).filter(Boolean);
  const away = team.filter((mon) => mon?.away).map((mon) => mon.profile.name);
  const error = missing.length ? `전투 데이터 미지원 · ${missing.map((id) => "도감 #" + id).join(", ")}`
    : away.length ? `다른 활동에 출전 중 · ${away.join(", ")}`
    : !team.length || team.some((mon) => !mon) || team.length !== screen.teamSize
      ? "게임에서 저장한 모험 팀을 읽지 못했어요." : "";
  const activeRegion = screen.activeRegion ?? Object.keys(farmData.caps).reverse()
    .find((region) => farmData.caps[region][0][0] <= screen.unlocked) ?? route.region;
  return {roster: byIndex, pool: candidates.filter((mon) => mon.farmEligible), team: error ? [] : team, error,
    settings: {...screen, chapter: screen.leagueStart ?? screen.chapter, activeRegion, autoSwitch: game.autoSwitch,
      timingMode: farmOfflineAvailable(screen) && $("#farm-timing-mode")?.value === "offline" ? "offline" : "online"},
    growth: {...game.growthInventory, owned: game.ownedDex, dexEnd: game.dexEnd, autoSwitch: game.autoSwitch}};
}

function farmRankTargets() {
  return [...$("#farm-rank-members").querySelectorAll("input:checked")].map((box) => Number(box.value));
}

function addFarmRankMembers(context, selected = farmRankTargets()) {
  const basis = $("#farm-rank-basis");
  const previous = basis.value;
  basis.replaceChildren();
  const teams = new Map([
    ["current", context?.team ?? []],
    ["recommended", farmRecommendedTeam],
  ]);
  for (const [key, label] of [["current", "내 팀"], ["recommended", "추천 편성"]]) {
    if (teams.get(key).length) addOption(basis, label, key);
  }
  if (!basis.options.length) addOption(basis, "비교할 편성 없음", "");
  if (teams.get(previous)?.length) basis.value = previous;

  const list = $("#farm-rank-members");
  list.replaceChildren();
  for (const mon of teams.get(basis.value) ?? []) {
    if (mon.rank >= 5) continue;
    const label = document.createElement("label");
    const box = document.createElement("input");
    box.type = "checkbox";
    box.value = String(mon.rosterIndex);
    box.checked = selected.includes(mon.rosterIndex);
    label.append(box, `${farmMonsterName(mon)} · Lv.${mon.level} · 랭크 ${farmRank[mon.rank]} → ${farmRank[mon.rank + 1]}`);
    list.append(label);
  }
  if (!list.children.length) simulationLine(list, "랭크업을 비교할 포켓몬이 없어요.");
}

function farmMonsterName(mon) {
  return (mon.shiny ? "✦ " : "") + (mon.name ?? mon.profile.name);
}

function setFarmWorking(task) {
  farmWorking = task;
  const targetCount = farmRankTargets().length;
  for (const [kind, [selector, label]] of Object.entries(farmTaskButtons)) {
    const button = $(selector);
    const disabled = kind === "substitutes" && !targetCount;
    button.disabled = task ? task !== kind : disabled;
    button.textContent = task === kind ? "계산 취소"
      : kind === "best" && farmExcluded.size ? `${farmExcluded.size}마리 제외하고 다시 찾기`
        : kind === "substitutes" && targetCount > 1 ? `${targetCount}마리 대체 편성 비교` : label;
  }
  $("#farm-trials").disabled = Boolean(task);
  if ($("#farm-timing-mode")) $("#farm-timing-mode").disabled = Boolean(task);
  $("#farm-rank-basis").disabled = Boolean(task) || $("#farm-rank-basis").options.length < 2;
  $("#farm-rank-targets").disabled = Boolean(task);
  for (const box of $("#farm-exclude-list").querySelectorAll("input")) box.disabled = Boolean(task);
}

function clearFarmComparisons() {
  farmRecommendedTeam = [];
  farmExcluded.clear();
  for (const selector of ["#farm-best-results", "#farm-exclude-list", "#farm-substitute-results", "#farm-growth-results"]) {
    $(selector).replaceChildren();
  }
  $("#farm-exclude").hidden = true;
  $("#farm-compare-status").textContent = "";
  $("#farm-substitute-status").textContent = "";
}

function resetFarmAnalysis() {
  farmSnapshot = null;
  clearFarmComparisons();
  $("#farm-baseline").replaceChildren();
  $("#farm-advice").replaceChildren();
  $("#farm-analysis-status").textContent = "";
  $("#farm-more").open = false;
  $("#farm-substitutes").open = false;
  $("#farm-long-term").open = false;
  const screen = game.screen;
  const route = farmData.routes[screen.chapter];
  const offline = ensureFarmTimingMode(screen);
  const title = route?.league ? `포켓몬 리그 ${farmData.leagues[route.region].length}전` : route?.name;
  $("#farm-analysis-map").textContent = title
    ? `${title} · ${offline ? "오프라인" : screen.speedLabel} · 모험 팀 ${screen.teamSize}마리` : "현재 챕터의 모험 표본을 찾지 못했어요.";
  $("#farm-rank-basis").value = "current";
  addFarmRankMembers(readFarmAnalysisContext(), []);
  setFarmWorking(null);
}

function farmFeedback(task) {
  const section = task === "analysis" ? "analysis" : task === "substitutes" ? "substitute" : "compare";
  return {status: $(`#farm-${section}-status`), bar: $(`#farm-${section}-progress`)};
}

function farmAnalysisRequest(task) {
  const {status} = farmFeedback(task);
  const context = (task !== "analysis" && farmSnapshot) || readFarmAnalysisContext();
  if (!context) {
    status.textContent = "현재 구간의 전투·보상 표본이 없어요.";
    return null;
  }
  const {pool, team, settings, growth, error} = context;
  const detail = {kind: "farm", scenario: task, settings, currentTeam: team, candidates: pool,
    jewels: growth.jewels ?? {}};
  if (task === "best") {
    detail.candidates = pool.filter((mon) => !farmExcluded.has(mon.rosterIndex) && matchesSimulationFilters(mon));
    if (team.some((mon) => farmExcluded.has(mon.rosterIndex) || !matchesSimulationFilters(mon))) detail.currentTeam = [];
    if (!detail.candidates.length) {
      status.textContent = "출전 가능한 후보가 없어요. 제외할 포켓몬을 다시 선택해 주세요.";
      return null;
    }
  } else if (task === "substitutes") {
    detail.currentTeam = $("#farm-rank-basis").value === "recommended" ? farmRecommendedTeam : team;
    detail.memberIds = farmRankTargets();
    detail.candidates = pool.filter((mon) => !farmExcluded.has(mon.rosterIndex) && matchesSimulationFilters(mon));
    if (!detail.memberIds.length || !detail.memberIds.every((id) =>
      detail.currentTeam.some((mon) => mon.rosterIndex === id && mon.rank < 5))) {
      status.textContent = "랭크업할 포켓몬을 선택해 주세요.";
      return null;
    }
  } else if (error) {
    status.textContent = error;
    return null;
  }
  if (task === "growth") {
    detail.kind = "growth";
    detail.mode = "farm";
    detail.growthSettings = {jewels: {}, normalStones: {}, shinyStones: {}, ...growth, currentTeam: team, useCurrent: true, owned: growth.owned ?? []};
  }
  return {context, detail};
}

async function runFarmTask(task) {
  if (mode !== "farm") return;
  if (simulationWorker) {
    if (farmWorking === task) cancelFarmSimulation();
    return;
  }
  if ((task === "analysis" || !farmSnapshot) && !await refreshGame(true)) return;
  if (mode === "farm" && !simulationWorker) startSimulation(false, task);
}

function keepFarmSnapshot(context) {
  if (farmSnapshot === context) return;
  farmSnapshot = context;
  clearFarmComparisons();
  addFarmRankMembers(context);
  setFarmWorking(farmWorking);
}

function farmTeamSummary(container, team) {
  const lineup = document.createElement("div");
  lineup.className = "growth-teammates farm-lineup";
  for (const mon of team) {
    const label = `${farmMonsterName(mon)} · Lv.${mon.level}${mon.rank ? ` · 랭크 ${farmRank[mon.rank]}` : ""}`;
    lineup.append(globalThis.pokemonIcons.label(document.createElement("span"), mon.id, label, mon.shiny));
  }
  container.append(lineup);
}

function farmDetail(container, title) {
  const details = document.createElement("details");
  const summary = document.createElement("summary");
  summary.textContent = title;
  details.append(summary);
  container.append(details);
  return details;
}

function renderFarmBaseline(baseline, context) {
  keepFarmSnapshot(context);
  $("#farm-advice").replaceChildren();
  const container = $("#farm-baseline");
  container.replaceChildren();
  const card = simulationCard("현재 팀 성적", container);
  const metrics = document.createElement("dl");
  metrics.className = "farm-metrics";
  for (const [label, value] of [
    ["시간당 실패", `${farmDecimal.format(baseline.defeats)}회`],
    ["평균 완주", farmClearTime(baseline.clearSeconds)],
    ["시간당 육성 XP", farmCount.format(baseline.trainingXp)],
    ["완주 1회 육성 XP", baseline.trainingXpPerClear == null ? "—" : farmCount.format(baseline.trainingXpPerClear)],
  ]) {
    const box = document.createElement("div");
    const term = document.createElement("dt");
    const number = document.createElement("dd");
    term.textContent = label;
    number.textContent = value;
    box.append(term, number);
    metrics.append(box);
  }
  card.append(metrics);
  const league = farmData.routes[context.settings.chapter]?.league;
  simulationLine(card, `${baseline.hours}시간 모의 계산 · 육성 XP는 비전투 팀원 1마리 기준`);
  if (league) simulationLine(card, context.settings.timingMode === "offline"
    ? "오프라인 1.12초/행동, 클리어한 리그의 관장전과 화면 연출은 제외합니다. 현재 리그 반복 기준의 추정치이며 실제 정산과 다를 수 있어요."
    : "리그 완주 시간은 게임 화면을 켜 둔 상태의 기본 전투 연출을 포함한 추정치예요.");
  if (league && context.settings.completedLeagueRegions?.includes(farmData.routes[context.settings.chapter].region))
    simulationLine(card, "완료한 리그의 일반 트레이너 XP는 첫 클리어 배수를 제거한 보상 기준입니다.");
  farmTeamSummary(farmDetail(card, "현재 편성 보기"), context.team);
  const rewards = farmDetail(card, "시간당 파밍 보상");
  simulationLine(rewards, `골드 ${farmCount.format(baseline.gold)} · 완주 ${farmDecimal.format(baseline.runs)}회`);
  if (!baseline.items.length) simulationLine(rewards, "이 표본에서는 획득한 아이템이 없어요.");
  for (const {item, hourly} of baseline.items) {
    const line = document.createElement("p");
    const icon = globalThis.guideArt.reward(item);
    if (icon) line.append(icon);
    line.append(`${farmItemNames[item] ?? item} · ${farmItemRate.format(hourly)}개/시간`);
    rewards.append(line);
  }
  simulationLine(rewards, "대표 전투·보상 표본으로 계산한 값이에요. 날씨 변화, 특수 출현, 포획 비용과 일회성 보상은 집계에서 제외됩니다.");
}

function farmEffects(container, baseline, result) {
  const beforeTime = farmClearTime(baseline.clearSeconds);
  const afterTime = farmClearTime(result.clearSeconds);
  const beforeFails = farmDecimal.format(baseline.defeats);
  const afterFails = farmDecimal.format(result.defeats);
  simulationLine(container, `시간당 실패 ${beforeFails}${beforeFails === afterFails ? "" : ` → ${afterFails}`}회 · 평균 완주 ${beforeTime === afterTime ? afterTime : `${beforeTime} → ${afterTime}`}`);
}

function farmCost(cost) {
  if (!cost || cost.missing === null) return "필요한 주얼 종류를 확인할 수 없어요.";
  return cost.missing ? `주얼 ${cost.need}개 필요 · ${cost.missing}개 부족` : `주얼 ${cost.need}개 · 보유분으로 가능`;
}

function renderFarmAdvice({baseline, actions}) {
  const container = $("#farm-advice");
  container.replaceChildren();
  const card = simulationCard("지금 할 일", container);
  const first = actions[0];
  const compactTitle = first?.kind === "slots" ? `모험 · 전력 ${first.team.length}마리`
    : first?.kind === "rank" ? `모험 · 랭크 ${farmRank[first.before.rank]} → ${farmRank[first.mon.rank]}`
    : first?.kind === "level" ? "모험 · 레벨업" : first ? "모험 · 추천 편성" : "모험 · 현재 팀";
  const compactMembers = first && ["rank", "level"].includes(first.kind) ? [first.mon] : first?.team ?? farmSnapshot.team;
  showCompactRecommendation(compactTitle, [{members: compactMembers, partial:Boolean(first && (["rank","level","slots"].includes(first.kind) || compactMembers.length<6))}], {summary: [
    `모의 · 육성 XP 시간당 ${farmCount.format(baseline.trainingXp)} / 1마리`,
    `실패 ${farmDecimal.format(baseline.defeats)}회/시간`,
    `평균 완주 ${farmClearTime(baseline.clearSeconds)}`,
  ].join(" · ")});
  if (!actions.length) {
    simulationLine(card, baseline.clearSeconds === null ? "비교한 후보에서 완주할 구성을 찾지 못했어요."
      : "현재 팀 유지 · 비교한 후보에서 뚜렷한 개선을 찾지 못했어요.");
    return;
  }
  const list = document.createElement("ul");
  list.className = "farm-advice-list";
  for (const {kind, before, mon, team, cost, result} of actions) {
    const item = document.createElement("li");
    const title = document.createElement("strong");
    if (kind === "slots") {
      title.textContent = `전력 ${team.length}마리 · 육성 ${6 - team.length}자리`;
    } else {
      const name = farmMonsterName(mon);
      title.textContent = kind === "swap" ? before ? `${farmMonsterName(before)} 대신 ${name}` : `${name}를 빈자리에 편성`
        : kind === "rank" ? `${name} · 랭크 ${farmRank[before.rank]} → ${farmRank[mon.rank]}`
          : `${name} · Lv.${before.level} → ${mon.level}`;
    }
    item.append(title);
    farmEffects(item, baseline, result);
    if (kind === "slots") {
      farmTeamSummary(item, team);
      simulationLine(item, "표시된 전력 포켓몬만 싸우는 가정이에요.");
    }
    if (kind === "rank") {
      simulationLine(item, `${farmCost(cost)} · Lv.${mon.level}까지 다시 키운 뒤`);
      const compare = document.createElement("button");
      compare.type = "button";
      compare.textContent = "대체 후보 비교";
      compare.addEventListener("click", () => {
        $("#farm-more").open = true;
        $("#farm-substitutes").open = true;
        $("#farm-rank-basis").value = "current";
        addFarmRankMembers(farmSnapshot, [before.rosterIndex]);
        setFarmWorking(null);
        $("#farm-find-substitute").focus();
        void runFarmTask("substitutes");
      });
      item.append(compare);
    }
    list.append(item);
  }
  card.append(list);
}

function renderFarmExcluded(options, context) {
  const list = $("#farm-exclude-list");
  list.replaceChildren();
  const members = new Set([...farmExcluded, ...options.flatMap(({team}) => team)]);
  for (const id of members) {
    const mon = context.roster.get(id);
    if (!mon) continue;
    const label = document.createElement("label");
    const box = document.createElement("input");
    box.type = "checkbox";
    box.checked = farmExcluded.has(id);
    box.addEventListener("change", () => {
      if (box.checked) farmExcluded.add(id);
      else farmExcluded.delete(id);
      setFarmWorking(null);
    });
    label.append(box, `${farmMonsterName(mon)} · Lv.${mon.level}${mon.rank ? ` · 랭크 ${farmRank[mon.rank]}` : ""}`);
    list.append(label);
  }
  $("#farm-exclude").hidden = !list.children.length;
}

function renderFarmBest({options, trials}, context) {
  const container = $("#farm-best-results");
  container.replaceChildren();
  const speed = options.find(({speedRecommended}) => speedRecommended);
  const training = options.find(({trainingRecommended}) => trainingRecommended);
  const membersFor = (option) => option?.team.map((id) => context.roster.get(id)).filter(Boolean) ?? [];
  farmRecommendedTeam = membersFor(speed);
  const compact = training ?? speed;
  showCompactRecommendation(training ? `모험 · 육성 XP 추천 · 전력 ${training.team.length}마리`
    : speed ? `모험 · 전력 ${speed.team.length}마리` : "모험 · 최상 편성", [{members: membersFor(compact), partial: Boolean(compact?.free)}]);
  addFarmRankMembers(context);
  renderFarmExcluded(options, context);
  const card = simulationCard("최상 편성 비교", container);
  simulationLine(card, "전력 포켓몬 / 육성 자리");
  if (!options.length) simulationLine(card, "출전 가능한 편성을 찾지 못했어요.");
  else if (!speed) simulationLine(card, "비교한 편성에서 완주에 성공한 조합이 없어요.");
  const ordered = training ? [training, ...options.filter((option) => option !== training)] : options;
  const ratio = (option) => `${option.team.length}/${option.free}`;
  for (const option of ordered) {
    const recommended = option === training;
    const row = farmDetail(card, "");
    row.className = recommended ? "farm-choice farm-choice-recommended" : "farm-choice";
    row.open = option === compact;
    const summary = row.firstElementChild;
    const title = document.createElement("strong");
    title.textContent = ratio(option);
    summary.append(title);
    if (recommended) {
      const badge = document.createElement("span");
      badge.className = "farm-choice-badge";
      badge.textContent = "육성 추천";
      summary.append(badge);
    }
    const metrics = document.createElement("span");
    metrics.className = "farm-choice-metrics";
    for (const metric of [
      `완주 ${farmClearTime(option.clearSeconds)}`,
      option.free > 0 ? `시간당 총 XP ${farmCount.format(option.totalTrainingXp)}` : "육성 자리 없음",
    ]) {
      const value = document.createElement("span");
      value.textContent = metric;
      metrics.append(value);
    }
    summary.append(metrics);
    if (recommended && speed && option !== speed && speed.totalTrainingXp > 0) {
      const gain = (option.totalTrainingXp / speed.totalTrainingXp - 1) * 100;
      if (gain >= 0.05) {
        const difference = document.createElement("span");
        difference.className = "farm-choice-gain";
        difference.textContent = `${ratio(speed)}보다 시간당 총 XP ${farmDecimal.format(gain)}% 더 많음`;
        summary.append(difference);
      }
    }
    const failure = `시간당 실패 ${farmDecimal.format(option.defeats)}회`;
    const perPokemon = option.free > 0 ? ` · 1마리당 ${farmCount.format(option.trainingXp)} XP/시간` : "";
    simulationLine(row, failure + perPokemon);
    farmTeamSummary(row, membersFor(option));
  }
  simulationLine(card, `편성별 ${trials}시간${farmExcluded.size ? ` · 제외 ${farmExcluded.size}마리` : ""} · 전력 포켓몬만 싸우고 육성 자리는 모두 채운 기준이에요.`);
  setFarmWorking(null);
}

function renderFarmSubstitutes({members, cost, baseline, justRanked, trained, unfilled, remaining, substitutes}, basis) {
  const container = $("#farm-substitute-results");
  container.replaceChildren();
  const card = simulationCard(members.length === 1 ? "랭크업 대체 비교" : `${members.length}마리 동시 랭크업`, container);
  const targets = members.map((mon) => `${farmMonsterName(mon)} ${farmRank[mon.rank]} → ${farmRank[mon.rank + 1]}`);
  simulationLine(card, targets.join(" / "));
  simulationLine(card, `${farmCost(cost)} · 편성별 ${baseline.hours}시간`);
  if (Object.keys(cost.use ?? {}).length) {
    const rarities = ["흔함", "조금 드묾", "드묾", "전설", "지존"];
    const jewels = Object.entries(cost.use).map(([key, count]) => {
      const [type, tier] = key.split(":");
      return `${gameData.types[type] ?? type} ${rarities[tier]} 주얼 ${count}개`;
    });
    simulationLine(card, jewels.join(" · "));
  }

  const best = substitutes[0];
  showCompactRecommendation(best ? `모험 · 대체 ${best.swaps.length}마리` : "모험 · 남은 편성",
    [{members: best ? best.swaps.map(({after}) => after) : remaining, partial:true,
      removeUids: best?.swaps.map(({before})=>before.guideUid).filter(Boolean) ?? []}]);
  function showSwaps(parent, option) {
    for (const {before, after} of option.swaps) {
      const line = document.createElement("p");
      line.append(`${farmMonsterName(before)} → `);
      parent.append(globalThis.pokemonIcons.label(line, after.id,
        `${farmMonsterName(after)} · Lv.${after.level}${after.rank ? ` · 랭크 ${farmRank[after.rank]}` : ""}`, after.shiny));
    }
    if (option.swaps.length < members.length) {
      simulationLine(parent, `${members.length - option.swaps.length}자리 비움`);
    }
  }

  const list = document.createElement("ul");
  list.className = "farm-advice-list";
  for (const [label, result] of [
    ...(best ? [[`대체 편성 · ${best.swaps.length}마리 투입`, best.result]] : []),
    [`대체 없이 빼기 · ${remaining.length}마리 출전`, unfilled],
    ["랭크업 직후 · Lv.5에서 시작", justRanked],
    ["각자 원래 레벨까지 키운 뒤", trained],
  ]) {
    const item = document.createElement("li");
    const title = document.createElement("strong");
    title.textContent = label;
    item.append(title);
    if (best && result === best.result) showSwaps(item, best);
    if (result) farmEffects(item, baseline, result);
    else simulationLine(item, "출전할 포켓몬이 없어요.");
    list.append(item);
  }
  if (!best) simulationLine(card, "비운 자리에 편성할 보유 포켓몬이 없어요.");
  card.append(list);
  if (substitutes.length > 1) {
    const detail = farmDetail(card, "다른 대체 편성");
    substitutes.slice(1).forEach((option, index) => {
      const choice = farmDetail(detail, `대체 편성 ${index + 2}`);
      showSwaps(choice, option);
      farmEffects(choice, baseline, option.result);
    });
  }
  simulationLine(card, `비교 기준 · 랭크업 전 ${basis}`);
}

function renderFarmTask(task, result, request, status) {
  const {context, detail} = request;
  if (task === "analysis") {
    if (farmSnapshot !== context) renderFarmBaseline(result.baseline, context);
    renderFarmAdvice(result);
    return;
  }
  keepFarmSnapshot(context);
  if (task === "best") renderFarmBest(result, context);
  if (task === "substitutes") renderFarmSubstitutes(result, detail.currentTeam === farmRecommendedTeam ? "추천 편성" : "내 팀");
  if (task === "growth") {
    const container = $("#farm-growth-results");
    container.replaceChildren();
    renderGrowthGuide(result, container, status);
  }
}

for (const [task, [selector]] of Object.entries(farmTaskButtons)) {
  document.querySelector(selector).addEventListener("click", () => void runFarmTask(task));
}
document.getElementById("farm-rank-members").addEventListener("change", () => setFarmWorking(null));
document.getElementById("farm-rank-basis").addEventListener("change", () => {
  addFarmRankMembers(farmSnapshot ?? readFarmAnalysisContext(), []);
  setFarmWorking(null);
});
