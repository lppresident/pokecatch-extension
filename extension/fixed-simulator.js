"use strict";

let fixedSimulationActive = false;
let fixedBoss = null;
let fixedStage = 5;
let fixedUpdating = false;
let fixedQueued = false;
let fixedBossOptions;
const megaLegendaryBossIds = [71501,71502,73801,73811,73821,73831,73841,77191];

function fixedBossList() {
  if (fixedBossOptions) return fixedBossOptions;
  const regions = {kanto:"관동",johto:"성도",hoenn:"호연",sinnoh:"신오",unova:"하나",kalos:"칼로스"};
  return fixedBossOptions = Object.entries(eliteData.zones).flatMap(([id, zone]) => {
    id = Number(id);
    const profile = gameData.dex[id];
    const mega = megaLegendaryBossIds.includes(id);
    const drive = id>=64901 && id<=64904;
    const worldBoss = id===493;
    if (!profile || (!mega && !simulationData.knobs[id] && !drive && !worldBoss)) return [];
    return [{id, label:worldBoss?profile.name+" · 포획전":profile.name, region:zone.region,
      group:worldBoss?"월드보스":mega?"전설 메가 · 원시":regions[zone.region]??"기타", mega, worldBoss}];
  });
}
function fixedBossInfo(id = fixedBoss) { return fixedBossList().find(entry=>entry.id===Number(id)); }
function fixedSimulationScreen() {
  if (!fixedSimulationActive) return null;
  const info = fixedBossInfo();
  if (!info) return null;
  const capture = info.worldBoss || info.mega && fixedStage >= 6;
  return {mode:capture?"capture":"elite", target:info.id, zone:info.id, tier:info.worldBoss?null:fixedStage===7?1:Math.min(5,fixedStage),
    chroma:!info.worldBoss && fixedStage===6?2:null, legendaryMega:info.mega, worldBoss:info.worldBoss,
    region:info.region, title:info.label};
}
function renderFixedSimulator() {
  const root = document.getElementById("fixed-simulator");
  if (!root) return;
  for (const button of root.querySelectorAll("[data-simulator-source]"))
    button.setAttribute("aria-pressed",String((button.dataset.simulatorSource==="fixed")===fixedSimulationActive));
  document.getElementById("fixed-simulator-settings").hidden=!fixedSimulationActive;
  if (!fixedSimulationActive) return;
  const select=document.getElementById("fixed-boss");
  select.value=fixedBoss??"";
  const info=fixedBossInfo();
  const stage=document.getElementById("fixed-stage");
  const options=info?.worldBoss?[[7,"포획전"]]:[[1,"엘리트 I"],[2,"엘리트 II"],[3,"엘리트 III"],[4,"엘리트 IV"],[5,"엘리트 V"],
    [6,info?.mega?"이로치 포획":"이로치 V"],...(info?.mega?[[7,"일반 포획"]]:[])];
  if (!options.some(([key])=>key===fixedStage)) fixedStage=info?.worldBoss?7:5;
  const stageKey=info?.worldBoss?"world":info?.mega?"mega":"elite";
  if (stage.dataset.stageKind!==stageKey) {
    stage.replaceChildren();
    for (const [key,label] of options) {
      const option=document.createElement("option");option.value=key;option.textContent=label;stage.append(option);
    }
    stage.dataset.stageKind=stageKey;
  }
  stage.value=String(fixedStage);
  document.getElementById("fixed-stage-row").hidden=!info||Boolean(info.worldBoss);
  document.getElementById("fixed-simulator-note").textContent=info?.worldBoss
    ?"보호막 공격이 아닌 Lv.100 아르세우스 포획전만 계산해요."
    :info?.mega
    ?"공개된 보스 데이터로 미리 계산해요. 실제 예정 레이드 안내는 아니에요."
    :info?"다른 게임 화면에서도 이 보스를 유지해요.":"목록에서 비교할 보스를 선택해 주세요.";
}
async function applyFixedSimulator() {
  renderFixedSimulator();
  if (fixedUpdating) { fixedQueued=true; return; }
  fixedUpdating=true;
  try {
    do {
      fixedQueued=false;
      await refreshGame(true);
      if (game && !fixedQueued) {
        const nextMode=fixedSimulationActive&&!fixedBoss?null:game.screen?.mode;
        if (mode!==nextMode) { mode=nextMode; render(); }
      }
    } while (fixedQueued);
  } finally { fixedUpdating=false; }
}
function bindFixedSimulator() {
  const select=document.getElementById("fixed-boss");
  const query = document.getElementById("fixed-boss-query");
  const category = document.getElementById("fixed-boss-group");
  const count = document.getElementById("fixed-boss-count");
  const bosses = fixedBossList();
  const categories = [...new Set(bosses.map(boss => boss.group))];
  const placeholder = select.options[0];
  const option = (value, label) => Object.assign(document.createElement("option"), {value, textContent: label});
  for (const label of categories) category.append(option(label, label));

  const normalize = value => value.normalize("NFKC").toLowerCase().replace(/\s+/g, "").replaceAll("져", "저");
  function renderOptions() {
    const phrase = normalize(query.value);
    const matching = bosses.filter(boss => {
      const names = [boss.label, ...(gameData.dex[boss.id].aliases ?? [])];
      return (!category.value || category.value === boss.group) &&
        names.some(name => normalize(name).includes(phrase));
    });
    const current = fixedBossInfo();
    select.replaceChildren(placeholder);
    if (current && !matching.includes(current)) {
      select.append(option(current.id, current.label + " · 고정 중"));
    }
    for (const label of categories) {
      const entries = matching.filter(boss => boss.group === label);
      if (!entries.length) continue;
      const group = document.createElement("optgroup");
      group.label = label;
      for (const boss of entries) group.append(option(boss.id, boss.label));
      select.append(group);
    }
    select.value = fixedBoss ?? "";
    count.textContent = matching.length ? matching.length + "종" : "검색 결과 없음";
  }
  query.addEventListener("input", renderOptions);
  category.addEventListener("change", renderOptions);
  renderOptions();
  for (const button of document.querySelectorAll("[data-simulator-source]")) button.addEventListener("click",async()=>{
    const active = button.dataset.simulatorSource==="fixed";
    if (fixedUpdating || active===fixedSimulationActive) return;
    if (active && !fixedBoss) {
      const screen=game?.screen;
      if (fixedBossInfo(screen?.target)) {
        fixedBoss=screen.target;
        renderOptions();
        fixedStage=screen.worldBoss?7:screen.legendaryMega&&screen.mode==="capture"?(screen.chroma?6:7):screen.chroma?6:screen.tier??5;
      }
    }
    fixedSimulationActive=active;
    await applyFixedSimulator();
  });
  select.addEventListener("change", async()=>{
    fixedBoss = Number(select.value) || null;
    fixedStage = 5;
    resetFixedOpponentOverride();
    renderOptions();
    await applyFixedSimulator();
  });
  document.getElementById("fixed-stage").addEventListener("change",async({target})=>{
    fixedStage=Number(target.value)||5; await applyFixedSimulator();
  });
}
