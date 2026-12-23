"use strict";

const teamXpRegions = [
  {start: 84, key: "kalos", multiplier: 1.35},
  {start: 66, key: "unova", multiplier: 1.35},
  {start: 48, key: "sinnoh", multiplier: 1.35},
  {start: 31, key: "hoenn", multiplier: 1.25},
  {start: 14, key: "johto", multiplier: 1.25},
  {start: 0, key: "kanto", multiplier: 1},
];
const teamXpLevelGrowth = ((400 / 10) ** (1 / 13)) ** (1 / 8);
const teamXpCurves = new Map();
// Native next-gym/cap data; the game may cap a linked-region individual below Lv.100.
const teamXpCaps = {
 kanto:[[0,20],[1,24],[2,30],[3,38],[4,46],[5,54],[6,62],[7,70],[8,75],[9,83],[10,88],[11,93],[12,95],[13,100]],
 johto:[[14,18],[15,24],[16,30],[17,38],[18,46],[19,54],[21,62],[22,66],[23,70],[24,75],[25,83],[26,88],[27,93],[28,95],[29,100],[30,100]],
 hoenn:[[31,18],[32,22],[33,27],[34,32],[35,37],[36,42],[37,47],[38,52],[39,57],[40,62],[41,67],[42,72],[43,83],[44,88],[45,93],[46,95],[47,100]],
 sinnoh:[[48,18],[49,22],[50,27],[51,32],[52,37],[53,42],[54,47],[55,52],[56,57],[57,62],[58,67],[59,72],[60,83],[61,88],[62,93],[63,95],[64,100],[65,100]],
 unova:[[66,18],[67,22],[68,27],[69,32],[70,38],[71,43],[72,48],[73,55],[74,58],[75,63],[76,70],[77,83],[78,88],[79,93],[80,95],[81,100],[82,100],[83,100]],
 kalos:[[84,18],[85,22],[86,27],[87,32],[88,37],[89,42],[90,47],[91,52],[92,57],[93,62],[94,67],[95,72],[96,83],[97,88],[98,93],[99,95],[100,100],[101,100]],
};
function candyXpAmounts(multiplier) {
  return {xl:Math.round(150000*multiplier),big:Math.round(600000*multiplier)};
}
// Default to the sustainable 5:1 acquisition-rate heuristic, not the
// current bag ratio (which may be skewed). Inventory only gates usability.
function candyHint(remaining, nextRemaining, stock, amounts, ratio=5) {
  ratio=Number.isFinite(Number(ratio))?Math.max(1,Math.min(30,Number(ratio))):5;
  const threshold=ratio*amounts.big;
  if (stock.rare>0 && remaining>0 && nextRemaining>=threshold)
    return {kind:"rare",xp:nextRemaining,count:stock.rare,threshold,ratio};
  if (stock.big>0 && remaining>=amounts.big) return {kind:"big",xp:amounts.big,count:stock.big,threshold,ratio};
  if (stock.xl>0 && remaining>=amounts.xl) return {kind:"xl",xp:amounts.xl,count:stock.xl,threshold,ratio};
  return null;
}


function pokemonXpToNext(level, multiplier, rank) {
  const base = Math.floor(.8 * level ** 2.4 + 10);
  return Math.floor(base * teamXpLevelGrowth ** Math.max(0, level - 10) * 3 * multiplier * 1.5 ** rank);
}

function teamMemberXpProgress({level, xp, rank}, multiplier, cap=100) {
  const key = `${multiplier}:${rank}`;
  if (!teamXpCurves.has(key)) {
    const cumulative = [0, 0];
    for (let current = 1; current < 100; current++) {
      cumulative.push(cumulative[current] + pokemonXpToNext(current, multiplier, rank));
    }
    teamXpCurves.set(key, cumulative);
  }
  const cumulative = teamXpCurves.get(key);
  const total = cumulative[100];
  const gained = level === 100 ? total : Math.min(cumulative[level + 1], cumulative[level] + xp);
  return {percent: gained / total * 100, remaining: Math.max(0,total - gained),
    capRemaining:Math.max(0,cumulative[Math.max(1,Math.min(100,cap))]-gained)};
}

function readTeamXpProgress(raw, all = false, candyRatio=5) {
  const save = JSON.parse(raw);
  const roster = save?.fmt === 2 ? save.mz?.m : save?.mons;
  if (!Array.isArray(roster)) return new Map();
  const linkedRegion = save.link?.side === "from" && teamXpRegions.find(({key}) => key === save.link.from);
  const region = linkedRegion || teamXpRegions.find(({start}) => start <= (save.adv?.unlocked ?? 0));
  const team = new Set([...(save.team??[]),...(save.road??[]),...(save.adv?.league?.team??[])].map(String));
  const stock={xl:Math.max(0,Number(save.items?.["exp-candy-xl"])||0),big:Math.max(0,Number(save.items?.["exp-candy-big"])||0),rare:Math.max(0,Number(save.items?.["rare-candy"])||0)};
  const multiplier=region?.multiplier??1;
  const amounts=candyXpAmounts(multiplier);
  const unlocked=Number(save.adv?.unlocked)||0;
  const normalize=key=>key==="kanto2"?"johto":key||"kanto";
  const progress = new Map();
  for (const row of roster) {
    if (!row) continue;
    const packed = Array.isArray(row);
    const uid = String(packed ? row[0] : row.uid);
    if (!all && !team.has(uid)) continue;
    const level = Number(packed ? row[2] : row.level);
    const xp = Number((packed ? row[3] : row.xp) ?? 0);
    const extras = packed ? row[7] : row;
    // Hatch-origin Pokémon are ordinary roster members.
    if (!Number.isInteger(level) || level < 1 || level > 100 ||
      !Number.isFinite(xp) || xp < 0) continue;
    const rank = Math.min(5, Math.max(0, Math.floor(Number(extras?.rank) || 0)));
    const monRegion=normalize(packed?save.mz?.r?.[row[4]]:row.reg);
    const capRegion=save.link?.to?monRegion:region?.key??"kanto";
    const cap=teamXpCaps[capRegion]?.find(([chapter])=>chapter>=unlocked)?.[1]??100;
    const info=teamMemberXpProgress({level,xp,rank},multiplier,cap);
    const local=!save.link?.to||((monRegion===save.link.to)===(save.link.side==="to"));
    const nextRemaining=level<cap?Math.max(0,pokemonXpToNext(level,multiplier,rank)-xp):0;
    progress.set(uid,{...info,cap,level,xp,nextRemaining,stock,
      candy:local?candyHint(info.capRemaining,nextRemaining,stock,amounts,candyRatio):null});
    if (!all && progress.size === team.size) break;
  }
  return progress;
}

// Native detail card displays the exact current/next XP for the actual open
// individual. The candy images give stable item IDs without localized titles,
// click hooks, or trying to infer the individual from a potentially stale list.
function detailCandyXp(text) {
  const match=String(text??"").match(/([0-9][0-9.,\s\u00a0\u202f']*)\/\s*([0-9][0-9.,\s\u00a0\u202f']*)/);
  if(!match)return null;
  const [xp,total]=match.slice(1).map(value=>Number(value.replace(/[^0-9]/g,"")));
  return Number.isSafeInteger(xp)&&Number.isSafeInteger(total)&&total>xp?{xp,total,nextRemaining:total-xp}:null;
}
function detailCandyAmount(text) {
  const match=String(text??"").trim().match(/^\+?\s*(\d+(?:[.,]\d+)?)\s*([kKmM])?$/);
  return match?Math.round(Number(match[1].replace(",","."))*(match[2]?.toLowerCase()==="k"?1000:match[2]?.toLowerCase()==="m"?1000000:1)):0;
}
function detailCandyButtons(card) {
  const buttons={};
  const kinds={"exp-candy-xl":"xl","exp-candy-big":"big","rare-candy":"rare"};
  for(const button of card.querySelectorAll(".dc-candies button.dc-candy")){
    const path=button.querySelector("img")?.getAttribute("src")??"";
    const id=path.split(/[?#]/)[0].split("/").pop()?.replace(/\.png$/i,"");
    if(Object.hasOwn(kinds,id))buttons[kinds[id]]=button;
  }
  return buttons;
}
function detailCandyRecommendation(card,ratio=5,cap=100) {
  const buttons=detailCandyButtons(card);
  const xp=detailCandyXp(card.querySelector(".dc-xp .xpbar > span")?.textContent);
  const level=Number(card.querySelector(".dc-facts .lvl")?.textContent?.match(/\d+/)?.[0]);
  if(!xp||!Number.isInteger(level)||level<1||level>=cap)return null;
  const amounts={xl:detailCandyAmount(buttons.xl?.querySelector("span")?.textContent),
    big:detailCandyAmount(buttons.big?.querySelector("span")?.textContent)};
  if(!(amounts.big>0&&amounts.xl>0))return null;
  const stock=Object.fromEntries(["xl","big","rare"].map(kind=>[kind,Number(Boolean(buttons[kind]&&!buttons[kind].disabled))]));
  // Additional XP carries into the next level. Only avoid overflow when the
  // next level is the current cap; never equate each level-up with a hard cap.
  const remaining=level+1>=cap?xp.nextRemaining:Math.max(xp.nextRemaining,amounts.big);
  const hint=candyHint(remaining,xp.nextRemaining,stock,amounts,ratio);
  return hint?{button:buttons[hint.kind],kind:hint.kind}:null;
}

function watchTeamXpProgress(doc, getCandyRatio=()=>5) {
  const cards = "#screen-team.active #team-slots .slot[data-team-uid], #screen-adventure.active #adv-team .tcard[data-team-uid]";
  const detailCards=".dexcard.mon-card";
  const marker = "[data-pkc-team-xp]";
  const candyMarked=new Set();
  const uidOf=card=>card.dataset.teamUid;
  const number = new Intl.NumberFormat("ko-KR");
  const percentage = new Intl.NumberFormat("ko-KR", {maximumFractionDigits: 1});
  const rendered = new Map();
  let lastRaw, lastRatio, currentCap=100;
  let progress = new Map();
  const style = doc.createElement("style");
  style.textContent = `
    [data-pkc-team-xp] {
      grid-column: 1 / -1; width: 100%; min-width: 0; margin-top: 3px;
      display: flex; gap: 5px; align-items: center; font: 700 10px/1.2 system-ui, sans-serif;
      color: #c7f3ff; white-space: nowrap; pointer-events: none;
    }
    [data-pkc-team-xp] progress {
      display: block; flex: 1 1 0; width: 0; min-width: 0; height: 4px;
      border: 0; border-radius: 3px; overflow: hidden; background: #344257; accent-color: #70d8f2;
    }
    [data-pkc-team-xp] progress::-webkit-progress-bar { background: #344257; }
    [data-pkc-team-xp] progress::-webkit-progress-value { background: #70d8f2; }
    [data-pkc-team-xp] progress::-moz-progress-bar { background: #70d8f2; }
    .dc-candies button.dc-candy[data-pkc-candy] {outline: 3px solid #e2bc6c!important;outline-offset:-3px!important;}
    .dc-candies button.dc-candy[data-pkc-candy="rare"] {outline-color:#78aaff!important;}
    .dc-candies button.dc-candy[data-pkc-candy="xl"] {outline-color:#73d9cb!important;}
    @media (pointer: coarse) {
      #screen-team #team-slots .slot > [data-pkc-team-xp] { order: 3; width: 80%; margin-top: 2px; }
      #screen-adventure .tcard:has(> .tc-xp + [data-pkc-team-xp]) { padding-bottom: 24px; }
      #screen-adventure .tcard:has(> .tc-xp + [data-pkc-team-xp]) > .tc-xp { bottom: 12px; }
      #screen-adventure .tcard > .tc-xp + [data-pkc-team-xp] {
        position: absolute; bottom: 0; inset-inline: 0; height: 12px;
        box-sizing: border-box; padding-inline: 5px; margin: 0; gap: 4px; font-size: 9px;
      }
      #screen-adventure .tcard > .tc-xp + [data-pkc-team-xp] progress { height: 3px; }
    }
  `;
  doc.head.append(style);

  function draw() {
    if (doc.hidden) return;
    const active = new Set(doc.querySelectorAll(cards));
    const details = [...doc.querySelectorAll(detailCards)].filter(card=>card.getClientRects().length>0);
    const ratio=getCandyRatio();
    for (const [card, row] of rendered) {
      if (!active.has(card)) {row.remove();rendered.delete(card);}
    }
    if(active.size||details.length){
      try {
        const raw = localStorage.getItem("gachamon-save-v1");
        if (raw !== lastRaw || ratio!==lastRatio) {
          lastRaw = raw;lastRatio=ratio;
          progress = readTeamXpProgress(raw,true,ratio);
          const save=JSON.parse(raw);
          const unlock=Number(save?.adv?.unlocked)||0;
          const regional=teamXpRegions.find(({start})=>start<=unlock);
          currentCap=teamXpCaps[regional?.key]?.find(([chapter])=>chapter>=unlock)?.[1]??100;
          if(save?.link?.side==="from")currentCap=100;
        }
      } catch {
        progress.clear();currentCap=100;
      }
    }
    const marked=new Map();
    for(const card of details){
      const hint=detailCandyRecommendation(card,ratio,currentCap);
      if(hint)marked.set(hint.button,hint.kind);
    }
    for(const button of candyMarked)if(!marked.has(button)){
      button.removeAttribute("data-pkc-candy");candyMarked.delete(button);
    }
    for(const [button,kind] of marked){
      if(button.getAttribute("data-pkc-candy")!==kind)button.setAttribute("data-pkc-candy",kind);
      candyMarked.add(button);
    }
    for (const card of active) {
      const info = progress.get(String(uidOf(card)));
      const nativeBar = card.querySelector(".xpbar, .tc-xp");
      let row = card.querySelector(marker);
      if (!info || !nativeBar) {
        row?.remove();
        rendered.delete(card);
        continue;
      }
      if (!row) {
        row = doc.createElement("div");
        row.dataset.pkcTeamXp = "";
        const bar = doc.createElement("progress");
        bar.max = 100;
        row.append(bar, doc.createElement("span"));
      }
      if (nativeBar.nextElementSibling !== row) nativeBar.after(row);
      rendered.set(card, row);
      const [bar, label] = row.children;
      if (bar.value !== info.percent) bar.value = info.percent;
      const text = info.remaining ? `${percentage.format(Math.min(99.9, info.percent))}%` : "완료";
      if (label.textContent !== text) label.textContent = text;
      const description = info.remaining ? `Lv.100까지 누적 경험치 ${percentage.format(info.percent)}% · 남은 XP ${number.format(Math.ceil(info.remaining))}` : "Lv.100 육성 완료";
      if (bar.getAttribute("aria-label") !== description) {
        bar.setAttribute("aria-label", description);
        row.title = description;
      }
    }
  }

  // The native modal updates exact XP and disabled candy buttons after applying
  // each candy. Observe those changes, including opening another individual.
  let queued=false, stopped=false;
  const relevant=".dexcard.mon-card, .slot[data-team-uid], .tcard[data-team-uid]";
  const observer=typeof MutationObserver==="function"?new MutationObserver(records=>{
    if(!records.some(record=>{
      const target=record.target.nodeType===1?record.target:record.target.parentElement;
      if(target?.closest?.(".dexcard.mon-card .dc-xp, .dexcard.mon-card .dc-facts .lvl"))return true;
      return [...record.addedNodes,...record.removedNodes].some(node=>node.nodeType===1&&
        (node.matches?.(relevant)||node.querySelector?.(relevant)));
    }))return;
    if(!queued){queued=true;queueMicrotask(()=>{queued=false;if(!stopped)draw();});}
  }):null;
  observer?.observe(doc.body,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:["disabled"]});
  doc.addEventListener("visibilitychange", draw);
  const timer = setInterval(draw, 1000);
  draw();
  return () => {
    stopped=true;
    clearInterval(timer);
    observer?.disconnect();
    for(const button of candyMarked)button.removeAttribute("data-pkc-candy");
    candyMarked.clear();
    doc.removeEventListener("visibilitychange", draw);
    for (const row of rendered.values()) row.remove();
    style.remove();
  };
}
