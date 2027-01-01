"use strict";

function tradeMarkRoutes(paths) {
  return (paths ?? []).flatMap(path => path.paths ?? [path]).flatMap(path => {
    const first = path.steps?.[0];
    if (!first) return [];
    const exchange = path.steps.find(step => step.type === "trade");
    return [{first, exchange, steps: path.steps, end: path.id ?? path.steps.at(-1).to, start: path.start ?? first.from,
      uid: path.uid, inCare: Boolean(path.seedInCare)}];
  });
}

function tradeMarkShinyKey(game) {
  const snapshot = game.shinyTrade;
  const held = game.ownedDex?.filter(row => row.shiny > 0).map(row => row.id).sort((a, b) => a - b);
  return JSON.stringify([snapshot.today, snapshot.link, snapshot.pool, held,
    snapshot.normalDex, snapshot.shinyDex, snapshot.items, snapshot.gifts]);
}

function tradeMarkPlan(snapshot, request) {
  if (!snapshot?.tradeGuide) return null;
  const {goal, target, species, routes} = request;
  const name = id => species[id]?.name ?? `도감 #${id}`;
  const rows = new Map(snapshot.tradeGuide.rows.map(row => [row.id, row]));
  const routeText = (route, shiny) => {
    const {inCare, steps} = route;
    const describe = step => `${step.type === "trade" ? "교환" : "진화"} ${name(step.from)} → ${name(step.to)}`;
    return (inCare ? "맡긴 포켓몬 데려오기 · " : "") + steps.map(describe).join(" · ");
  };
  if (goal === "shiny") {
    if (!snapshot.shinyTrade) return null;
    const {left} = shinyTradeQuota(snapshot.shinyTrade);
    const market = snapshot.shinyTrade.market;
    const liveOffers = new Set((market?.offers ?? []).filter(offer=>offer.validUntil>Date.now() && offer.expires>Date.now()).map(offer=>offer.id));
    const fresh = tradeMarkShinyKey(snapshot) === request.shinyKey;
    const available = fresh ? routes.filter(({exchange,steps}) => exchange && (
      exchange.offerId ? (market?.quota?.[exchange.grade]?.left ?? 0) > 0 &&
        steps.every(step => step.type !== "trade" || step.offerId && step.validUntil > Date.now() && liveOffers.has(step.offerId))
      : left[exchange.grade] > 0 && steps.every(step => step.type !== "trade" || Number.isFinite(step.wait)))) : [];
    const unique = new Map(available.map(route => [routeText(route, true), route]));
    return {
      title: "도감 채우기 · 이로치" + (target ? " · " + name(target) : ""),
      quota: shinyTradeGrades.map((grade, index) => `${grade} ${market?.quota?.[index]?.left ?? left[index]}회`).join(" · "),
      lines: [...unique.keys()].slice(0, 6),
      status: fresh ? "" : "교환 상태가 바뀌었어요. 가이드에서 경로를 다시 확인해 주세요.",
      shinyPairs: [...unique.values()].flatMap(route =>
        route.first.type === "trade" && !route.inCare && route.exchange.wait !== null ? [route.exchange] : []),
    };
  }
  const normalMax = id => {
    const row = rows.get(id);
    return row?.normalMaxLevel ?? (row?.shinyCount ? 0 : row?.maxLevel ?? 0);
  };
  const filteredTargets = Array.isArray(request.levelFocus) ? new Set(request.levelFocus) : null;
  const focus = id => (!filteredTargets || filteredTargets.has(id)) &&
    (target ? id === target : Boolean(species[id]?.focus));
  const need = Object.keys(species).map(Number).filter(id => focus(id) && normalMax(id) < 100)
    .map(id => {
      const level = normalMax(id);
      return {id, text: name(id) + (level ? ` (최고 Lv.${level})` : " (미보유)")};
    });
  const inScope = id => request.localMap !== true || request.mapScope?.includes(species[id]?.base ?? id);
  const scopeKnown = request.localMap === false || Array.isArray(request.mapScope);
  const knownDonors = request.donorUids ? new Set(request.donorUids) : null;
  const eligible = snapshot.tradeGuide.send.filter(mon => (!knownDonors || knownDonors.has(mon.uid)) && !mon.shiny && mon.level === 100 &&
    (rows.get(mon.id)?.normalCount ?? ((rows.get(mon.id)?.count ?? 0) - (rows.get(mon.id)?.shinyCount ?? 0))) >= 2);
  const normalDuplicates = [...rows].flatMap(([id, row]) => {
    const count = row.normalCount ?? row.count - (row.shinyCount ?? 0);
    return count >= 2 && normalMax(id) === 100 && inScope(id)
      ? [[id, {count, spare: eligible.filter(mon => mon.id === id).length}]]
      : [];
  });
  const pendingRoutes = routes.filter(route => normalMax(route.end) < 100);
  const currentRoutes = pendingRoutes.flatMap(route => {
    const donor = snapshot.captured?.find(mon => mon.guideUid === route.uid) ??
      eligible.find(mon => mon.uid === route.uid);
    if (!donor || donor.level !== 100 || donor.shiny || !inScope(route.start)) return [];
    const tradeIndex = route.steps.findIndex(step => step.type === "trade");
    const beforeTrade = tradeIndex < 0 ? route.steps : route.steps.slice(0, tradeIndex + 1);
    const next = beforeTrade.find(step => step.from === donor.id);
    const progressed = donor.id !== route.start && Boolean(next);
    if (!progressed && !eligible.some(mon => mon.uid === route.uid && mon.id === route.start)) return [];
    return [{...route, progressed, next, sole: (rows.get(donor.id)?.count ?? 0) === 1}];
  });
  const activeRoutes = new Map(currentRoutes.map(route => [route.uid, route]));
  const send = eligible.filter(mon => activeRoutes.has(mon.uid) ||
    inScope(mon.id) && (species[mon.id]?.standard ?? species[mon.id]?.focus))
    .map(mon => ({...mon, text: `${mon.shiny ? "✦ " : ""}${name(mon.id)} Lv.${mon.level}`}));
  const lines = pendingRoutes.map(route => {
    const active = activeRoutes.get(route.uid);
    const next = active?.progressed && active.next?.type === "trade" ? "다음 교환 " +
      name(active.next.from) + " → " + name(active.next.to) + " · " : "";
    return (active ? next : "경로 참고 · ") + routeText(route, false) +
      (active?.progressed && active.sole ? " · 현재 이 종은 한 마리만 보유" : "");
  }).slice(0, 6);
  const sourceCounts = new Map();
  for (const {id, count, target: evolved} of request.evolutionSources ?? []) {
    const destination = evolved || target;
    if (destination && normalMax(destination) >= 100) continue;
    // Branching evolutions may draw from the same ordinary copies.
    sourceCounts.set(id, Math.max(sourceCounts.get(id) ?? 0, count));
  }
  return {title: "도감 채우기 · Lv.100" + (target ? " · " + name(target) : ""),
    lines, need, send, levelPairs: currentRoutes.flatMap(route =>
      route.next?.type === "trade" ? [route.next] : []),
    status: request.localMap === true && !scopeKnown ? "현재 맵에서 만날 수 있는 종을 확인하지 못했어요." : "",
    copyCounts: snapshot.tradeGuide.copyCounts,
    duplicates: Object.fromEntries(normalDuplicates),
    evolutionSources: [...sourceCounts].map(([id, count]) => ({
      id, count, text: name(id) + ` · 진화체 교체 · ${count}회`
    }))};
}

function tradeMarkSprite(box) {
  if (!box || box.classList.contains("unknown")) return null;
  const image = box.querySelector(".sprbox img");
  const src = image?.getAttribute("src");
  const match = src?.match(/(?:^|\/)pokemon\/(?:art\/|anim\/)?(shiny\/)?(?:still\/)?(\d+)\.(?:png|gif|webp)(?:[?#].*)?$/);
  const nativeId = Number(image?.dataset?.id);
  const id = Number.isSafeInteger(nativeId) && nativeId > 0 ? nativeId : Number(match?.[2]);
  if (!Number.isSafeInteger(id) || id < 1) return null;
  return {id, shiny: Boolean(match?.[1] || box.querySelector(".shiny-ico"))};
}

function tradeMarkEligibleTuple(plan, mon) {
  const key = `${mon.id}:${mon.level}:${Number(mon.shiny)}`;
  const matching = plan.send?.filter(entry =>
    entry.id === mon.id && entry.level === mon.level && entry.shiny === mon.shiny).length;
  return Boolean(matching && plan.copyCounts?.[key] === matching);
}

// The game's trade picker does not expose a UID on its buttons. Mark an exact
// tuple only when every matching copy is eligible, otherwise indicate the group.
function tradeMarkCandidateLabel(plan, mon) {
  if (mon.level !== 100 || mon.shiny) return "";
  if (tradeMarkEligibleTuple(plan, mon)) return "Lv.100 여분";
  if (!plan.duplicates?.[mon.id]) return "";
  const {spare} = plan.duplicates[mon.id];
  return spare ? "Lv.100 중복 · " + spare + "마리만" : "Lv.100 중복 · 유지";
}

function createTradeMarks(doc, read = () => readGameRoster()) {
  let style;
  const marks = new Map();
  const sourceMarks = new Map();
  function mark(node, label, next) {
    next.set(node, label);
    if (node.getAttribute("data-pkc-trade-mark") !== label) node.setAttribute("data-pkc-trade-mark", label);
  }
  function clearMarks(next = new Map()) {
    for (const node of marks.keys()) if (!next.has(node)) node.removeAttribute("data-pkc-trade-mark");
    marks.clear();
    for (const [node, label] of next) marks.set(node, label);
  }
  function clear() {
    clearMarks();
    for (const node of sourceMarks.keys()) node.removeAttribute("data-pkc-trade-source");
    sourceMarks.clear();
  }
  function render(screen, plan) {
    const next = new Map();
    const sources = new Map(plan.evolutionSources?.map(source => [source.id, source.count]));
    const nextSources = new Map();
    function markSource(node, id) {
      const count = sources.get(id);
      if (!count) return;
      const label = `진화체 교체 · ${count}회`;
      if (node.getAttribute("data-pkc-trade-source") !== label) node.setAttribute("data-pkc-trade-source", label);
      nextSources.set(node, label);
    }
    const send = new Map(plan.send?.map(mon => [mon.uid, mon]));
    const pairs = plan.shinyPairs ?? [];
    const shinyTargets = new Set(pairs.map(pair => pair.to));
    const needed = new Set(plan.need?.map(row => row.id));
    const visible = node => node.getClientRects().length > 0 && doc.defaultView.getComputedStyle(node).visibility === "visible";
    const nativeRows = new Set([...screen.querySelectorAll(".mk-pc .pc-cell[data-pc], .ot-cell.ot-sp[data-k], .ot-tile[data-oid]:not(.off):not(.wait)"),
      ...doc.querySelectorAll(".mvd-root.ot-dr:not(.out) .ot-tile[data-oid]:not(.off):not(.wait):not(.ot-gone):not([disabled])")]);
    for (const card of nativeRows) {
      if (!visible(card)) continue;
      if (send.has(card.dataset.pc)) {
        mark(card, "Lv.100 여분", next);
        markSource(card, send.get(card.dataset.pc).id);
      }
      if (card.dataset.k) {
        const [id, color] = card.dataset.k.split(":");
        if (color === "1" && shinyTargets.has(Number(id))) mark(card, "받기 후보", next);
        if (color === "0" && needed.has(Number(id))) mark(card, "Lv.100 필요", next);
        if (color === "0") markSource(card, Number(id));
      }
      if (card.hasAttribute("data-oid")) {
        const get = tradeMarkSprite(card.querySelector(".ot-pair .ot-box.get"));
        const give = tradeMarkSprite(card.querySelector(".ot-pair .ot-box.give"));
        if (pairs.some(pair => pair.offerId ? pair.offerId === card.dataset.oid : get?.shiny && give?.shiny && pair.to === get.id && pair.from === give.id)) {
          mark(card, "추천 이로치 교환", next);
        } else if (get && !get.shiny && needed.has(get.id)) {
          const route = give && !give.shiny && plan.levelPairs?.some(pair => pair.to === get.id && pair.from === give.id);
          mark(card, route ? "추천 경로 · 받는 Lv. 확인" : "Lv.100 필요", next);
        }
      }
    }
    if (sources.size || plan.send?.length || needed.size || shinyTargets.size || Object.keys(plan.duplicates ?? {}).length) {
      for (const card of doc.querySelectorAll(".modal-root.open .ot-pickdlg button.ot-cell:not(.ot-wait):not(.ot-fav)")) {
        if (!visible(card)) continue;
        const receive = tradeMarkSprite(card.querySelector(".ot-box.get"));
        if (receive?.shiny && shinyTargets.has(receive.id)) mark(card, "받기 후보", next);
        if (receive && !receive.shiny && needed.has(receive.id)) mark(card, "Lv.100 필요", next);
        if (receive && !receive.shiny) markSource(card, receive.id);
        const mon = tradeMarkSprite(card.querySelector(".ot-box.give"));
        const levelText = card.querySelector(".ot-cell-l")?.textContent.trim() ?? "";
        const level = Number(levelText.match(/\d+$/)?.[0]);
        if (mon && !mon.shiny) markSource(card, mon.id);
        if (mon && level >= 1) {
          const label = tradeMarkCandidateLabel(plan, {...mon, level});
          if (label) mark(card, label, next);
        }
      }
    }
    clearMarks(next);
    for (const node of sourceMarks.keys()) if (!nextSources.has(node)) node.removeAttribute("data-pkc-trade-source");
    sourceMarks.clear();
    for (const [node, label] of nextSources) sourceMarks.set(node, label);
    if (!style?.isConnected) {
      style = doc.createElement("style");
      style.textContent = `
        [data-pkc-trade-mark]{outline:2px solid #ffc95c!important;outline-offset:-2px!important}
        [data-pkc-trade-mark]::after{content:attr(data-pkc-trade-mark);background:#ffc95c;color:#201400;
          display:block;width:max-content;max-width:100%;margin:auto;border-radius:4px;padding:1px 4px;
          font:700 10px/1.3 system-ui;pointer-events:none}
        [data-pkc-trade-mark^="Lv.100 중복"]{outline-color:#80d8ff!important}
        [data-pkc-trade-mark^="Lv.100 중복"]::after{background:#80d8ff;color:#102434}
        [data-pkc-trade-mark="Lv.100 여분"]::after{font-weight:800}
        [data-pkc-trade-source]{position:relative!important}
        [data-pkc-trade-source]::before{content:attr(data-pkc-trade-source);position:absolute;z-index:1;top:2px;left:50%;
          transform:translateX(-50%);width:max-content;max-width:calc(100% - 8px);white-space:nowrap;
          border-radius:4px;padding:1px 4px;background:#bdf3bc;color:#163d23;
          font:700 10px/1.3 system-ui;pointer-events:none}
      `;
      (doc.head ?? doc.documentElement).append(style);
    }
    // Keep the game trade view compact: recommendations are marked on individual cards only.
  }
  function sync(request) {
    const screen = request && !doc.hidden && doc.querySelector("#screen-trade.active");
    if (!screen) { clear(); return; }
    try {
      const plan = tradeMarkPlan(read(), request);
      if (plan) render(screen, plan);
      else clear();
    } catch { clear(); }
  }
  return {sync, clear};
}

globalThis.publishTradeGuide = function publishTradeGuide(options) {
  if (!gameTab?.id) return;
  const deliver = result => {
    if (typeof globalThis.pkcDeliverTradeGuide === "function") globalThis.pkcDeliverTradeGuide(result);
    else chrome.tabs.sendMessage(gameTab.id, {type: "pkc-trade-guide", result}).catch(() => {});
  };
  if (!options || !game?.tradeGuide) { deliver(null); return; }
  const {goal, region, target, paths, levelFocus, localMap = true} = options;
  const species = Object.fromEntries(Object.entries(gameData.dex).map(([id, mon]) => {
    const base = tradeBase(Number(id));
    const standard = Number(id) >= 1 && Number(id) <= Math.min(721, game.dexEnd ?? 721) && !mon.mega && !mon.legendary && tradeGrade(Number(id)) >= 0 && tradeGrade(Number(id)) <= 2;
    const match = !region || globalThis.pokecatchDexFilters.regionOf(base) === region;
    return [id, {name: mon.name, base, standard, focus: standard && match}];
  }));
  const mapScope = goal === "level" && localMap && typeof levelTradeMapScope === "function"
    ? levelTradeMapScope(game) : null;
  const evolutionSources = goal === "level" && typeof levelTradeEvolutionSources === "function"
    ? levelTradeEvolutionSources(game, Number(target) || 0) : [];
  const donorUids = goal === "level" && typeof levelTradeDonors === "function"
    ? levelTradeDonors(game, {localOnly: localMap}).map(mon => mon.uid) : null;
  deliver({goal, localMap, levelFocus: goal === "level" ? levelFocus : null, mapScope, evolutionSources, donorUids, target: Number(target) || 0, species, routes: tradeMarkRoutes(paths),
    shinyKey: goal === "shiny" && game.shinyTrade ? tradeMarkShinyKey(game) : null});
};
