"use strict";

// Use Pokédex registration, not currently owned Pokémon. Each concrete form
// keeps its own registration status, matching the game's dex badges.
function shinyMarketCoverage(id, registered, evolutions = shinyTradeData.evolutions) {
  if (!Number.isSafeInteger(id) || id < 1 || !registered) return null;
  const paths = [];
  function walk(current, path) {
    const next = [...new Set((evolutions[current] ?? []).map(rule=>Number(rule.to)))]
      .filter(to=>Number.isSafeInteger(to)&&to>0&&!path.includes(to));
    if (!next.length) {paths.push(path);return;}
    for (const to of next) walk(to,[...path,to]);
  }
  walk(id,[id]);
  const missing = paths.map(path=>path.filter(mon=>!registered.has(mon)));
  const direct = !registered.has(id);
  const descendants = [...new Set(missing.flat().filter(mon=>mon!==id))];
  const max = Math.max(0,...missing.map(path=>path.length));
  if (!max) return null;
  return {direct,descendants,max,branching:paths.length>1};
}

function createShinyMarketDexReader(win) {
  let lastRaw, lastDex;
  return () => {
    let live;
    const receive=event=>{
      try {
        const ids=JSON.parse(event.detail);
        if(Array.isArray(ids)&&ids.every(id=>Number.isSafeInteger(id)&&id>0))live=new Set(ids);
      } catch {}
    };
    try {
      win.addEventListener("pkc-shiny-dex-response",receive);
      try {win.dispatchEvent(new win.CustomEvent("pkc-shiny-dex-request"));}
      finally {win.removeEventListener("pkc-shiny-dex-response",receive);}
    } catch {}
    if (live !== undefined) return live;
    try {
      const raw=win.localStorage.getItem("gachamon-save-v1");
      if (raw !== lastRaw) {
        lastRaw=raw;
        const dex=readDexRegistration(raw);
        lastDex=dex?new Set([...dex].filter(([,flag])=>flag&2).map(([id])=>Number(id))):null;
      }
      return lastDex;
    } catch {return null;}
  };
}

function shinyMarketCardId(card) {
  // A species grouping is keyed by the RECEIVED species and color. Individual
  // listings use the native receive-side box, never the requested send-side.
  if (card.classList.contains("ot-sp") && card.dataset.k) {
    const match=card.dataset.k.match(/^(\d+):1$/);
    return match ? Number(match[1]) : null;
  }
  if (card.hasAttribute("data-oid")) {
    const mon=tradeMarkSprite(card.querySelector(".ot-pair .ot-box.get"));
    return mon?.shiny ? mon.id : null;
  }
  return null;
}

function createShinyMarketMarks(doc, read = createShinyMarketDexReader(doc.defaultView),
  readNormal = () => readGameRoster().tradeGuide?.rows) {
  const marks = new Map(), hidden = new Set();
  let style, control;
  let mode = "shiny";
  // Keep each market's choice independent. Both filters start off.
  const enabled = {shiny: false, normal: false};
  function unmark(card,row) {
    row.badge.remove();
    card.removeAttribute("data-pkc-market-dex");
  }
  function clearCards() {
    for (const [card,row] of marks) unmark(card,row);
    marks.clear();
    for (const card of hidden) card.removeAttribute("data-pkc-market-hidden");
    hidden.clear();
  }
  function clear() {
    clearCards();
    control?.remove();
    control=undefined;
  }
  function ensureStyle() {
    if (style?.isConnected) return;
    style=doc.createElement("style");
    style.textContent=`
      [data-pkc-market-hidden]{display:none!important}
      [data-pkc-market-toggle]{flex:0 0 auto;white-space:nowrap}
      @media (max-width:460px){
        [data-pkc-market-toggle="normal"]{padding-inline:6px}
      }
      [data-pkc-market-toggle][aria-pressed="true"]{background:#244d3e!important;border-color:#72d8ac!important;color:#d5ffeb!important}
      [data-pkc-market-dex-badge]{display:flex!important;flex-direction:column;align-items:center;gap:1px;
        flex:0 0 auto;grid-column:1/-1;width:100%;box-sizing:border-box;min-width:0;max-width:100%;
        margin:2px 0 0;padding:0;color:#a6ebcb;text-align:center;
        font:700 11px/1.3 system-ui,sans-serif;white-space:normal;pointer-events:none}
      [data-pkc-market-dex="evolution"]>[data-pkc-market-dex-badge]{color:#a1caff}
      [data-pkc-market-dex-badge] small{display:block;width:100%;min-width:0;color:inherit;font:500 10px/1.3 system-ui,sans-serif}
      .ot-sp>[data-pkc-market-dex-badge] small{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      .ot-tile>[data-pkc-market-dex-badge] small{white-space:normal;overflow-wrap:anywhere}
    `;
    (doc.head??doc.documentElement).append(style);
  }
  function visible(card) {
    // Cards hidden by this extension still need to be reevaluated on changes
    // to the dex. Never change a native hidden/disabled property.
    return hidden.has(card) || (card.getClientRects().length &&
      doc.defaultView.getComputedStyle(card).visibility==="visible");
  }
  function classification(card) {
    if (card.classList.contains("ot-sp") && card.dataset.k) {
      const match=card.dataset.k.match(/:([01])$/);
      return match ? match[1]==="1"?"shiny":"normal" : null;
    }
    if(card.hasAttribute("data-oid")) {
      const mon=tradeMarkSprite(card.querySelector(".ot-pair .ot-box.get"));
      return mon ? mon.shiny?"shiny":"normal" : null;
    }
    return null;
  }
  function mountControl(screen) {
    const wish=screen.querySelector(".ot-filters button.ot-wish-b[data-wish]");
    if(!wish){control?.remove();control=undefined;return;}
    if(!control||!control.isConnected||control.parentNode!==wish.parentNode) {
      control?.remove();
      control=doc.createElement("button");
      control.type="button";
      control.className="chip btn small ghost";
      control.setAttribute("data-pkc-market-toggle","");
      control.addEventListener("click",event=>{
        event.preventDefault();event.stopPropagation();
        enabled[mode]=!enabled[mode];sync();
      });
      wish.insertAdjacentElement("afterend",control);
    }
    const shiny = mode === "shiny";
    const description = shiny ? "이로치 미등록 종 또는 미등록 진화체가 있는 매물만 표시"
      : "내가 일반 Lv.100을 보유하지 않은 포켓몬을 받을 수 있는 매물만 표시";
    if (control.title !== description) {
      control.title = description;
      control.setAttribute("aria-label", description);
    }
    if (control.dataset.pkcMarketToggle !== mode) control.dataset.pkcMarketToggle = mode;
    const pressed=String(enabled[mode]),label=(shiny?"미등록":"만렙 미보유")+
      (shiny && enabled[mode]?" ON":"");
    if(control.getAttribute("aria-pressed")!==pressed)control.setAttribute("aria-pressed",pressed);
    if(control.textContent!==label)control.textContent=label;
    ensureStyle();
  }

  function mark(card, kind, label, detail, description, next) {
    const signature=JSON.stringify([kind,label,detail,description]);
    next.add(card);
    let row=marks.get(card);
    if(row?.signature===signature&&row.badge.parentNode===card)return;
    if(row)unmark(card,row);
    const badge=doc.createElement("span");
    badge.setAttribute("data-pkc-market-dex-badge","");
    const title=doc.createElement("span");title.textContent=label;badge.append(title);
    if(detail){const line=doc.createElement("small");line.textContent=detail;badge.append(line);}
    badge.title=description;
    card.setAttribute("data-pkc-market-dex",kind);card.append(badge);
    marks.set(card,{badge,signature});
  }

  function keep(card, nextHidden, matches) {
    card.toggleAttribute("data-pkc-market-hidden", !matches);
    if (!matches) nextHidden.add(card);
    return matches;
  }

  function normalId(card) {
    if (card.classList.contains("ot-sp")) return Number(card.dataset.k?.split(":")[0]);
    if (card.matches(".off, .wait, [disabled]")) return null;
    return tradeMarkSprite(card.querySelector(".ot-pair .ot-box.get"))?.id;
  }

  function syncNormal(cards, next, nextHidden) {
    const rows = readNormal();
    if (!Array.isArray(rows)) return;
    const maxLevels = new Map(rows.map(({id, normalMaxLevel}) => [id, normalMaxLevel]));
    for (const card of cards) {
      const id = normalId(card);
      if (!Number.isSafeInteger(id) || id <= 0) continue;
      const level = maxLevels.get(id) ?? 0;
      if (!keep(card, nextHidden, level < 100)) continue;
      const label = level > 0 ? `내 일반 Lv.${level}` : "일반 미보유";
      mark(card, "normal", label, "", "받을 포켓몬의 내 일반 보유 기준 · 이로치 제외", next);
    }
  }

  function syncShiny(cards, next, nextHidden) {
    const registered=read();
    if(!registered)return;
    const cache=new Map();
    const name=id=>shinyOfferSpeciesNames[id]??`도감 #${id}`;
    for(const card of cards){
      const id=shinyMarketCardId(card);
      if (!id) continue;
      if(!cache.has(id))cache.set(id,shinyMarketCoverage(id,registered));
      const result=cache.get(id);
      if(!keep(card, nextHidden, Boolean(result)))continue;
      const {direct,descendants,max,branching}=result;
      const kind=direct?"direct":"evolution";
      const label=(direct?"신규 ":"진화 ")+`+${max}종`;
      const detail=descendants.length ? descendants.map(name).join(branching?" · ":" → ") : "";
      const description=(direct?"이로치 미등록":"진화체 미등록")+` · 최대 신규 ${max}종`+
        (detail?` · ${branching?"진화 후보":"진화 미등록"}: ${detail}`:"");
      mark(card, kind, label, detail, description, next);
    }
  }

  function sync() {
    const screen=!doc.hidden&&doc.querySelector("#screen-trade.active");
    if(!screen){clear();return;}
    const selector=".ot-cell.ot-sp[data-k], .ot-tile[data-oid]:not(.ot-gone)";
    const drawer=".mvd-root.ot-dr:not(.out) .ot-tile[data-oid]:not(.ot-gone)";
    const cards=[...new Set([...screen.querySelectorAll(selector),...doc.querySelectorAll(drawer)])]
      .filter(card=>visible(card)&&!card.closest(".mvd-root.ot-dr.out"));
    const kinds=new Map(cards.map(card=>[card,classification(card)]));
    const shiny=[...kinds.values()].includes("shiny");
    const normal=[...kinds.values()].includes("normal");
    // Leave the last filter available on an empty search so it can be cleared.
    if (shiny || normal) mode = shiny ? "shiny" : "normal";
    mountControl(screen);
    if(!enabled[mode]||!control){clearCards();return;}
    const next=new Set(), nextHidden=new Set();
    const filtered = [...kinds].filter(([, kind]) => kind === mode).map(([card]) => card);
    if (filtered.length) {
      if (mode === "shiny") syncShiny(filtered, next, nextHidden);
      else syncNormal(filtered, next, nextHidden);
    }
    for(const [card,row] of marks)if(!next.has(card)){unmark(card,row);marks.delete(card);}
    for(const card of hidden)if(!nextHidden.has(card))card.removeAttribute("data-pkc-market-hidden");
    hidden.clear();for(const card of nextHidden)hidden.add(card);
  }
  return {sync,clear};
}

function watchShinyMarketMarks(doc=document,win=window) {
  const renderer=createShinyMarketMarks(doc,createShinyMarketDexReader(win));
  let queued=false;
  const sync=()=>{
    if (typeof inGameEnabled !== "undefined" && !inGameEnabled("market")) {renderer.clear();return;}
    try{renderer.sync();}catch{renderer.clear();}
  };
  const queue=()=>{if(queued)return;queued=true;win.setTimeout(()=>{queued=false;sync();},60);};
  doc.addEventListener("click",queue,true);
  doc.addEventListener("visibilitychange",sync);
  win.addEventListener("storage",sync);
  win.setInterval(sync,850);
  sync();
}
