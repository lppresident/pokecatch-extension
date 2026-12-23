"use strict";

let rankProjectionSource = "owned";
const rankProjectionExcluded = new Set();
// Auto-fill candidates left out of the next empty-slot search (the fixed slots stay).
const rankFillExcluded = new Set();
let rankPickerSlot = null;
const rankCustomEmpty = () => ({id:null, rank:5, shiny:false, taste:null});
const rankCustomStorage = "pokecatch-guide.custom-elite-v";
let rankCustom = Array.from({length:6}, rankCustomEmpty);

function rankNode(id) { return document.getElementById(id); }
function shinyOnlyFilterEnabled() { return typeof simulationFilters !== "undefined" && Boolean(simulationFilters.shinyOnly); }
function rankButton(text, onClick) {
  const button = document.createElement("button");
  button.type = "button"; button.textContent = text;
  button.addEventListener("click", onClick);
  return button;
}
function rankSelect(options, value, label, onChange) {
  const select = document.createElement("select");
  select.setAttribute("aria-label", label);
  for (const [key, text] of options) {
    const option = document.createElement("option");
    option.value = key; option.textContent = text; select.append(option);
  }
  select.value = String(value ?? "");
  select.addEventListener("change", () => onChange(select.value));
  return select;
}
function rankLoadCustom() {
  try {
    const saved = JSON.parse(localStorage.getItem(rankCustomStorage));
    if (Array.isArray(saved) && saved.length === 6) rankCustom = saved.map(row => {
      const mon = projectionMember(row ?? {}, 0, null);
      return mon ? {id:mon.id, rank:mon.rank, shiny:mon.shiny, taste:mon.taste} : rankCustomEmpty();
    });
  } catch {}
}
function rankSaveCustom() {
  try { localStorage.setItem(rankCustomStorage, JSON.stringify(rankCustom)); } catch {}
}
function rankCustomMembers() {
  return rankCustom.map((row, index) => projectionMember(row, index, game?.registeredShinyDex)).filter(Boolean);
}
function rankProjectionMembers() {
  if (rankProjectionSource === "all") {
    const shinyOnly = shinyOnlyFilterEnabled();
    return projectionAllMembers({shiny:shinyOnly || rankNode("rank-all-shiny").checked,
      maxTaste:rankNode("rank-all-taste").checked, registered:game?.registeredShinyDex})
      .filter(mon=>!rankProjectionExcluded.has(mon.id) && (!shinyOnly || mon.shiny));
  }
  if (rankProjectionSource === "custom") return rankCustomMembers();
  return rankFiveCandidatePool(candidates).pool;
}
function rankProjectionKind() {
  return rankProjectionSource === "all" ? "elite-rank-five-all"
    : rankProjectionSource === "custom" ? "elite-rank-five-custom" : "elite-rank-five";
}
function rankCustomSummary() {
  const members = rankCustomMembers();
  rankNode("rank-custom-count").textContent = `고정 ${members.length}/6 · 남은 자리 ${6 - members.length} · 전설 ${members.filter(mon => mon.profile.legendary).length}/1 · 메가 ${members.filter(mon => mon.profile.mega).length}/1 · Lv.100`;
  rankNode("rank-custom-error").textContent = projectionTeamError(members, false) ?? "";
  renderRankFillExclusions();
}
function renderRankFillExclusions() {
  const panel = rankNode("rank-fill-exclusion-panel");
  if (!panel) return;
  panel.hidden = !rankFillExcluded.size;
  rankNode("rank-fill-exclusion-count").textContent = `빈 자리 탐색 제외 ${rankFillExcluded.size}종 · 다시 탐색 시 적용`;
  const root = rankNode("rank-fill-exclusion-chips");
  root.replaceChildren();
  for (const id of rankFillExcluded) {
    root.append(rankButton((gameData.dex[id]?.name ?? id) + " ×", () => {
      rankFillExcluded.delete(id);
      renderRankFillExclusions();
      resetSimulation();
    }));
  }
}
function rankFillCandidates(fixed) {
  const used = new Set(fixed.map(mon => mon.id));
  const shinyOnly = shinyOnlyFilterEnabled();
  return projectionDex(true).filter(({id}) => !used.has(id) && !rankFillExcluded.has(id) && (!shinyOnly || projectionCanShiny(id)))
    .map(({id}) => ({id, rank:5, shiny:shinyOnly, taste:null}));
}
function rankCustomChanged() {
  rankSaveCustom(); rankCustomSummary();
  resetSimulation();
}
function rankTasteSummary(id, value, raw=false) {
  const taste = raw ? value : projectionNormalizeTaste(id,value);
  if (!taste) return "포록 없음";
  const effects=[];
  for(const key of projectionTasteStats){
    const count=Math.max(0,Math.min(25,Number(taste.up?.[key])||0))/25;
    if(count>0){
      const pct=20*(0.6*(1-(1-count)**2)+0.4*count);
      effects.push(`${projectionTasteLabels[key]} +${+pct.toFixed(2)}%`);
    }
  }
  if(projectionTasteStats.includes(taste.h))effects.push(`${projectionTasteLabels[taste.h]} −20%`);
  return effects.join(" · ")||"포록 없음";
}
function rankRenderSlots() {
  const root = rankNode("rank-custom-rows");
  const picker = rankNode("rank-custom-picker");
  if (root.contains(picker)) {
    rankClosePicker();
    rankNode("rank-five-custom-settings").append(picker);
  }
  const opened = new Set([...root.querySelectorAll("details[open]")].map(node => node.dataset.slot));
  root.replaceChildren();
  rankCustom.forEach((row, index) => {
    const profile = gameData.dex[row.id];
    const slot = document.createElement("div");
    slot.className = "rank-slot";
    const top = document.createElement("div");
    top.className = "rank-slot-top";
    const choose = rankButton(row.id ? profile.name : (index + 1) + "번 포켓몬 선택", () => rankOpenPicker(index));
    choose.className = "rank-slot-name";
    choose.setAttribute("aria-label", `${index + 1}번 ${profile?.name ?? "포켓몬 선택"}`);
    if (profile) {
      choose.replaceChildren();
      globalThis.pokemonIcons.label(choose, row.id, profile.name, row.shiny);
    }
    const remove = rankButton("×", () => { rankCustom[index] = rankCustomEmpty(); rankRenderSlots(); rankCustomChanged(); });
    remove.className = "rank-slot-remove";
    remove.setAttribute("aria-label", (index + 1) + "번 포켓몬 제거");
    remove.hidden = !profile;
    top.append(choose, remove);
    slot.append(top);
    if (profile) {
      const basics = document.createElement("div");
      basics.className = "rank-slot-basics";
      const rank = rankSelect([["0","랭크 0"], ["1","랭크 I"], ["2","랭크 II"], ["3","랭크 III"], ["4","랭크 IV"], ["5","랭크 V"]],
        row.rank, (index+1)+"번 랭크", value => { row.rank = +value; rankCustomChanged(); });
      const shiny = document.createElement("label");
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox"; checkbox.checked = row.shiny; checkbox.disabled = !projectionCanShiny(row.id);
      checkbox.addEventListener("change", () => { row.shiny = checkbox.checked; rankRenderSlots(); rankCustomChanged(); });
      shiny.append(checkbox, " 이로치");
      basics.append(rank, shiny);
      slot.append(basics);
      const taste = document.createElement("details");
      taste.dataset.slot = String(index); taste.open = opened.has(String(index));
      const summary = document.createElement("summary");
      summary.textContent = rankTasteSummary(row.id,row.taste);
      taste.append(summary);
      const values = projectionNormalizeTaste(row.id,row.taste);
      const selectedUp = values && projectionTasteStats.find(key=>values.up[key]>0);
      const grid = document.createElement("div"); grid.className = "rank-taste-grid";
      const up = rankSelect([["","포록 없음"], ...projectionTasteStats.map(key=>[key,projectionTasteLabels[key]+" +20%"])],
        selectedUp, (index+1)+"번 상승 능력치", value=>{
          row.taste = projectionSelectedTaste(row.id,value,values?.h);
          rankRenderSlots(); rankCustomChanged();
        });
      const down = rankSelect([["","감소 능력치"], ...projectionTasteStats.filter(key=>key!==selectedUp).map(key=>[key,projectionTasteLabels[key]+" −20%"])],
        values?.h, (index+1)+"번 감소 능력치", value=>{
          row.taste = projectionSelectedTaste(row.id,selectedUp || projectionDefaultUp(row.id),value);
          rankRenderSlots(); rankCustomChanged();
        });
      down.disabled = !selectedUp;
      grid.append(up,down); taste.append(grid);
      const actions = document.createElement("div"); actions.className = "rank-taste-actions";
      actions.append(rankButton("공격형 기본", () => {
        row.taste = projectionMaxTaste(row.id);
        rankRenderSlots(); rankCustomChanged();
      }), rankButton("초기화", () => {row.taste=null; rankRenderSlots(); rankCustomChanged();}));
      taste.append(actions); slot.append(taste);
    }
    root.append(slot);
  });
  rankCustomSummary();
}
function rankClosePicker() {
  rankPickerSlot = null;
  rankNode("rank-custom-picker").hidden = true;
}
function rankOpenPicker(index) {
  rankPickerSlot = index;
  const picker = rankNode("rank-custom-picker");
  picker.hidden = false;
  rankNode("rank-custom-picker-label").textContent = (index+1) + "번 포켓몬 선택";
  picker.style.order = "0";
  rankNode("rank-custom-rows").children[index].after(picker);
  const search = rankNode("rank-custom-search");
  search.value = "";
  rankRenderPicker();
  search.focus();
}
function rankRenderPicker() {
  if (rankPickerSlot === null) return;
  const query = rankNode("rank-custom-search").value.trim().toLowerCase().replace(/\s+/g,"");
  const root = rankNode("rank-custom-options");
  const choices = projectionDex(false).filter(({id,profile}) => {
    if (!query) return projectionIsFinal(id,profile);
    return [String(id),profile.name,...(profile.aliases??[])].some(value=>String(value).toLowerCase().replace(/\s+/g,"").includes(query));
  }).sort((a,b) => {
    const exact = x => query && (String(x.id)===query || x.profile.name.toLowerCase().replace(/\s+/g,"")===query);
    return Number(Boolean(exact(b)))-Number(Boolean(exact(a))) || a.profile.name.localeCompare(b.profile.name,"ko");
  });
  root.replaceChildren();
  for (const {id, profile} of choices.slice(0,36)) {
    const button = rankButton(profile.name, () => {
      rankCustom[rankPickerSlot] = {id,rank:5,shiny:false,taste:null};
      rankClosePicker();
      // Return the reusable picker to its original container before re-rendering.
      rankNode("rank-five-custom-settings").append(rankNode("rank-custom-picker"));
      rankRenderSlots(); rankCustomChanged();
    });
    button.replaceChildren();
    globalThis.pokemonIcons.label(button,id,profile.name,false);
    root.append(button);
  }
  if (!choices.length) root.textContent = "검색 결과가 없어요.";
  else if (choices.length>36) {
    const note=document.createElement("p"); note.className="detail"; note.textContent="이름을 더 입력하면 나머지 결과도 찾을 수 있어요."; root.append(note);
  }
}
function selectRankProjectionSource(source) {
  if (!["owned","all","custom"].includes(source)) return;
  rankProjectionSource = source;
  rankClosePicker();
  // Picker might be nested among slots after opening.
  const picker = rankNode("rank-custom-picker");
  rankNode("rank-five-custom-settings").append(picker);
  if (source === "custom") rankRenderSlots();
  resetSimulation();
}
function renderRankFiveControls(forecast) {
  rankNode("rank-five-controls").hidden = !forecast;
  if (!forecast) return;
  for (const button of rankNode("rank-five-source").querySelectorAll("[data-rank-source]"))
    button.setAttribute("aria-pressed",String(button.dataset.rankSource===rankProjectionSource));
  const shinyOnly = shinyOnlyFilterEnabled();
  const allShiny = rankNode("rank-all-shiny");
  if (allShiny) { allShiny.checked = shinyOnly || allShiny.checked; allShiny.disabled = shinyOnly; }
  const shinyNote = rankNode("rank-shiny-only-note");
  if (shinyNote) {
    shinyNote.hidden = !shinyOnly;
    shinyNote.textContent = shinyOnly
      ? rankProjectionSource === "all" ? "이로치만 추천이 켜져 있어 이로치가 될 수 없는 종을 빼고 이로치로 가정해 비교해요."
        : rankProjectionSource === "custom" ? "이로치만 추천이 켜져 있어 빈 자리 자동 탐색은 이로치로 가능한 종만 후보에 넣어요. 고정한 자리는 그대로 둬요."
        : "이로치만 추천이 켜져 있어 보유한 이로치 개체만 후보에 넣어요."
      : "";
  }
  rankNode("rank-five-all-settings").hidden = rankProjectionSource!=="all";
  rankNode("rank-five-custom-settings").hidden = rankProjectionSource!=="custom";
  rankNode("rank-all-note").hidden = !rankNode("rank-all-taste").checked;
  renderRankExclusions();
  if (rankProjectionSource==="custom") rankCustomSummary();
  else renderRankFillExclusions();
}
const rankEntryLibraryKey = "pokecatch-guide.saved-entries.v1";
let rankEntryLibrary = [];
function rankEntrySettings(mon, member) {
  if(!mon)return null;
  const id=member?.speciesId??mon.id;
  return {id,rank:Math.max(0,Math.min(5,Number(mon.rank)||0)),shiny:Boolean(mon.shiny),
    level:member?.level??mon.level??100,taste:mon.taste??null};
}
function rankEntryHistoryLoad() {
  try {
    const saved=JSON.parse(localStorage.getItem(rankEntryLibraryKey));
    if(Array.isArray(saved)) rankEntryLibrary=saved.filter(row=>row?.key && Array.isArray(row.team)&&row.team.every(mon=>gameData.dex[mon.id])&&row.summary);
  } catch {}
}
function rankEntryHistoryWrite() {
  try {localStorage.setItem(rankEntryLibraryKey,JSON.stringify(rankEntryLibrary));return true;}catch{return false;}
}
function rankSaveEntry(label,result,lookup,context={}) {
  if(!result?.team?.length)return;
  const team=result.team.map(member=>rankEntrySettings(lookup(member.id),member));
  if(team.some(mon=>!mon))return;
  const target=context.target??game?.screen?.target??null;
  const tier=context.tier??(rankFiveForecast()?chosenOpponentTier(true)??5:chosenOpponentTier(false)??eliteOpponentStage(game?.screen?.tier,game?.screen?.chroma));
  const boss=gameData.dex[target]?.name??context.boss??"";
  const signature=JSON.stringify([target,tier,label,team]);
  const summary={wins:result.wins??null,trials:result.trials??result.hours??null,damage:result.damage??null,
    clearSeconds:result.clearSeconds??null,lossSeconds:result.lossSeconds??null,
    mean:result.mean??null};
  const entry={key:signature,target,tier,label,boss,team,summary,date:Date.now(),projection:rankFiveForecast()};
  const previous=rankEntryLibrary;
  rankEntryLibrary=[entry,...previous.filter(row=>row.key!==signature)];
  const ok=rankEntryHistoryWrite();if(!ok)rankEntryLibrary=previous;
  rankRenderEntryLibrary(ok?"엔트리를 저장했어요.":"저장하지 못했어요. 브라우저 저장공간을 확인해 주세요.");
  if(ok)rankNode("rank-entry-library").open=true;
}
function rankRenderEntryLibrary(status="") {
  const root=rankNode("rank-entry-library-list");
  if(!root)return;
  rankNode("rank-entry-library-title").textContent=`저장한 엔트리 (${rankEntryLibrary.length})`;
  rankNode("rank-entry-library-status").textContent=status;
  root.replaceChildren();
  if(!rankEntryLibrary.length){const p=document.createElement("p");p.className="detail";p.textContent="시뮬레이션 결과에서 엔트리를 저장하면 여기에 표시돼요.";root.append(p);return;}
  for(const entry of rankEntryLibrary){
    const details=document.createElement("details");details.className="rank-saved-entry";
    const heading=document.createElement("summary");const date=new Date(entry.date);
    heading.textContent=[entry.boss,entry.label,entry.summary.trials&&Number.isFinite(entry.summary.wins)?simulationWinRate(entry.summary):null,date.toLocaleDateString("ko-KR",{month:"numeric",day:"numeric"})].filter(Boolean).join(" · ");details.append(heading);
    const result=entry.summary;
    if(result.trials&&Number.isFinite(result.wins))simulationLine(details,`승률 ${simulationWinRate(result)}${clearTimeLabel(result)} · ${result.trials}회`);
    if(Number.isFinite(result.damage))simulationLine(details,`평균 보스 HP ${Math.round(result.damage*100)}% 피해`);
    if(Number.isFinite(result.mean))simulationLine(details,`평균 ${result.mean.toFixed(1)}층`);
    for(const mon of entry.team){
      const p=document.createElement("p");globalThis.pokemonIcons.label(p,mon.id,`${gameData.dex[mon.id].name} · Lv.${mon.level} · 랭크 ${["0","I","II","III","IV","V"][mon.rank]}${mon.taste?" · "+rankTasteSummary(mon.id,mon.taste,true):""}`,mon.shiny);details.append(p);
    }
    const actions=document.createElement("div");actions.className="rank-result-actions";
    const members=entry.team.map((mon,i)=>projectionMember(mon,i,game?.registeredShinyDex));
    if(entry.team.length===6&&!projectionTeamError(members))actions.append(rankButton(entry.projection?"직접 편성으로 불러오기":"Lv.100 직접 편성으로 불러오기",async()=>{
      const info=fixedBossInfo(entry.target);
      const stage=entry.tier===5&&entry.label?.includes("이로치 V") ? 6 : eliteOpponentStageLabel(entry.tier) ? entry.tier : 5;
      if(info){fixedBoss=entry.target;fixedStage=stage;fixedSimulationActive=true;await applyFixedSimulator();}
      if(!canProjectRankFive()){rankRenderEntryLibrary("엘리트 보스 화면에서 직접 편성을 사용할 수 있어요.");return;}
      selectedSimulationView="rank-five";
      try{localStorage.setItem(simulationViewPreference,"rank-five");}catch{}
      rankCustom=entry.team.map(mon=>({...mon,taste:projectionNormalizeTaste(mon.id,mon.taste)}));
      rankSaveCustom();setOpponentTierOverride(stage, true);selectRankProjectionSource("custom");
      // Rendering after switching a saved target makes the projection controls visible.
      renderRankFiveControls(true);
      rankNode("rank-five-controls").scrollIntoView({block:"nearest"});
    }));
    actions.append(rankButton("삭제",()=>{
      const old=rankEntryLibrary;rankEntryLibrary=old.filter(row=>row.key!==entry.key);
      if(!rankEntryHistoryWrite()){rankEntryLibrary=old;rankRenderEntryLibrary("삭제하지 못했어요.");}else rankRenderEntryLibrary();
    }));
    details.append(actions);root.append(details);
  }
}
function rankImportTeam(team, memberLookup, stage) {
  const selected = team.map(member => memberLookup(member.id)).filter(Boolean);
  rankCustom = Array.from({length:6},(_,i) => {
    const mon=selected[i];
    return mon ? {id:mon.id,rank:mon.rank,shiny:mon.shiny,taste:projectionNormalizeTaste(mon.id,mon.taste)} : rankCustomEmpty();
  });
  rankSaveCustom();
  if (eliteOpponentStageLabel(stage)) setOpponentTierOverride(stage, true);
  selectRankProjectionSource("custom");
}
function renderRankExclusions() {
  const panel=rankNode("rank-exclusion-panel");
  panel.hidden=!rankProjectionExcluded.size;
  rankNode("rank-exclusion-count").textContent=`제외 ${rankProjectionExcluded.size}종 · 다시 탐색 시 적용`;
  const root=rankNode("rank-exclusion-chips");root.replaceChildren();
  for (const id of rankProjectionExcluded) root.append(rankButton(gameData.dex[id].name+" ×",()=>toggleRankExclusion(id)));
  for (const button of document.querySelectorAll("[data-excluded-id]")) {
    const excluded=rankProjectionExcluded.has(+button.dataset.excludedId);
    button.textContent=excluded?"제외됨":"제외";button.setAttribute("aria-pressed",String(excluded));
  }
}
function toggleRankExclusion(id) {
  if (rankProjectionExcluded.has(id)) rankProjectionExcluded.delete(id);else rankProjectionExcluded.add(id);
  renderRankExclusions();
}
function bindRankProjectionPanel() {
  rankLoadCustom(); rankEntryHistoryLoad(); rankRenderEntryLibrary();
  rankNode("rank-exclusion-clear").addEventListener("click",()=>{rankProjectionExcluded.clear();renderRankExclusions();});
  rankNode("rank-fill-exclusion-clear").addEventListener("click",()=>{rankFillExcluded.clear();renderRankFillExclusions();resetSimulation();});
  for (const button of rankNode("rank-five-source").querySelectorAll("[data-rank-source]"))
    button.addEventListener("click",()=>selectRankProjectionSource(button.dataset.rankSource));
  for (const id of ["rank-all-shiny","rank-all-taste"]) rankNode(id).addEventListener("change",resetSimulation);
  rankNode("rank-custom-search").addEventListener("input",rankRenderPicker);
  rankNode("rank-custom-close").addEventListener("click",rankClosePicker);
  rankNode("rank-custom-reset").addEventListener("click",()=>{
    rankClosePicker(); rankNode("rank-five-custom-settings").append(rankNode("rank-custom-picker"));
    rankCustom=Array.from({length:6},rankCustomEmpty); rankFillExcluded.clear(); rankRenderSlots(); rankCustomChanged();
  });
}
