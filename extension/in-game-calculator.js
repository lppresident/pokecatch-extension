"use strict";

(() => {
  if (globalThis.pkcInGameCalculatorInstalled) return;
  globalThis.pkcInGameCalculatorInstalled = true;

  const doc = document;
  const number = new Intl.NumberFormat("ko-KR");
  const style = doc.createElement("style");
  style.textContent = `
    /* Do not inherit the game's large pixel-art buttons, especially in pickers. */
    [data-pkc-calc-action] { display:flex!important;gap:2px!important;align-items:center;flex-wrap:wrap;
      grid-column:1/-1;flex-basis:100%;flex-shrink:0!important;min-width:0;max-width:100%;margin:1px 0!important;
      padding:0!important;font:600 10px/1.2 system-ui,sans-serif!important;-webkit-text-size-adjust:100% }
    /* Detail cards (.mp-in) are column flex: flex-basis:100% would act as height, so keep the row at its content size. */
    .mp-in > [data-pkc-calc-action], .mp-in > [data-pkc-calc-summary] { flex:0 0 auto!important }
    /* Underground: the calculator sits on its own row between .map-head and .map-body. */
    .map-region.ug > [data-pkc-calc-action], .map-region.ug > [data-pkc-calc-summary] { padding:2px 14px!important }
    .raid-pick[data-pkc-support-recommended] { outline:2px solid #e5b356;outline-offset:-2px }
    [data-pkc-calc-action] button, [data-pkc-bag-controls] button {
      all:unset;box-sizing:border-box!important;display:inline-flex!important;align-items:center;justify-content:center;
      appearance:none!important;min-width:0!important;width:auto!important;min-height:0!important;height:19px!important;
      max-height:19px!important;flex:none!important;margin:0!important;padding:0 4px!important;
      border:1px solid #4e6684!important;border-radius:4px!important;background:#202c3e!important;color:#e6effb!important;
      font:600 10px/1.1 system-ui,sans-serif!important;letter-spacing:0!important;white-space:nowrap!important;
      box-shadow:none!important;text-shadow:none!important;transform:none!important;cursor:pointer;touch-action:manipulation;
    }
    [data-pkc-calc-action] button::before, [data-pkc-calc-action] button::after,
    [data-pkc-bag-controls] button::before, [data-pkc-bag-controls] button::after { content:none!important;display:none!important }
    [data-pkc-calc-action] > button[data-pkc-calc-run] {
      background:#23436b!important;border-color:#769bd0!important;color:#fff!important;
    }
    [data-pkc-calc-action] > button[data-pkc-calc-run]:hover { background:#305683!important }
    [data-pkc-calc-action] button:focus-visible, [data-pkc-bag-controls] button:focus-visible { outline:2px solid #fff;outline-offset:1px }
    [data-pkc-calc-action] button:disabled { opacity:.55!important;cursor:default }
    [data-pkc-calc-status] { flex:1 1 100%;font:500 9px/1.15 system-ui,sans-serif;overflow-wrap:anywhere }
    [data-pkc-calc-status]:empty { display:none }
    [data-pkc-calc-progress] { flex:1 1 24px;min-width:24px;max-width:70px;height:4px!important;margin:0;accent-color:#e5b356 }
    [data-pkc-calc-progress][hidden] { display:none!important }
    [data-pkc-sim-options] { display:flex!important;gap:2px!important;flex-wrap:nowrap;align-items:center;flex:none;width:auto;min-width:0 }
    [data-pkc-sim-options][hidden] { display:none!important }
    [data-pkc-sim-options] button[hidden] {display:none!important}
    [data-pkc-sim-options] [role="switch"] { gap:2px!important }
    [data-pkc-sim-options] [role="switch"][aria-checked="true"] {
      background:#3c3021!important;color:#ffdc93!important;border-color:#d7aa54!important
    }
    [data-pkc-sim-track] { display:block;position:relative;width:14px;height:8px;
      flex:none;border-radius:5px;background:#566171 }
    [data-pkc-sim-track]::after { content:"";position:absolute;top:1px;left:1px;
      width:6px;height:6px;border-radius:50%;background:#fff }
    [role="switch"][aria-checked="true"] [data-pkc-sim-track] { background:#e5b356 }
    [role="switch"][aria-checked="true"] [data-pkc-sim-track]::after { left:7px;background:#241b10 }
    [data-pkc-bag-controls] { display:flex;gap:2px;flex-wrap:wrap;margin:1px 0;padding:0 }
    [data-pkc-bag-controls] button[aria-pressed="true"] { color:#ffdc93!important;border-color:#b38a42!important }
    [data-pkc-bag-native-hidden] { display:none!important }
    [data-pkc-bag-preview] { display:flex;align-items:center;flex-wrap:wrap;gap:3px 6px;margin:3px 0 }
    [data-pkc-bag-preview] span { display:inline-flex;align-items:center;gap:2px;font-size:.78em }
    [data-pkc-bag-preview] img { width:25px;height:25px;object-fit:contain;image-rendering:pixelated }
    [data-pkc-bag-preview] small { font-weight:700 }
    [data-pkc-bag-preview] [data-pkc-bag-time] { flex-basis:100%;color:var(--muted,#b9c7dc) }
    [data-pkc-calc-summary] { margin:1px 0!important;padding:0!important;color:#f6d089;grid-column:1/-1;flex-basis:100%;flex-shrink:0!important;
      min-width:0;max-width:100%;font:500 10px/1.2 system-ui,sans-serif!important;-webkit-text-size-adjust:100% }
    [data-pkc-calc-summary] > summary { display:list-item!important;cursor:pointer;min-height:0!important;
      padding:1px 3px!important;margin:0!important;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;
      font:inherit!important;line-height:12px!important;box-shadow:none!important }
    [data-pkc-calc-summary] > span { display:block;padding:2px 3px;overflow-wrap:anywhere;font:inherit }
  `;
  doc.head.append(style);

  const action = doc.createElement("div");
  action.dataset.pkcCalcAction = "";
  const runButton = doc.createElement("button");
  runButton.type = "button";
  runButton.textContent = "계산 시작";
  runButton.setAttribute("aria-label", "시뮬레이션 시작");
  runButton.dataset.pkcCalcRun = "";
  const status = doc.createElement("span");
  status.dataset.pkcCalcStatus = "";
  status.setAttribute("role", "status");
  const progress = doc.createElement("progress");
  progress.dataset.pkcCalcProgress = "";
  progress.max = 100;
  progress.hidden = true;
  progress.setAttribute("aria-label", "시뮬레이션 진행률");
  progress.title = "계산 단계 기준 진행률";
  const simulationOptions = doc.createElement("div");
  simulationOptions.dataset.pkcSimOptions = "";
  simulationOptions.hidden = true;
  const simulationChoice = {level100: false, trials: 100};
  const simulationControls = [];
  for (const [key, label, off, on, offText, onText] of [
    ["level100", "Lv.100 가정", false, true, "현재 레벨", "Lv.100"],
    ["trials", "추천 계산 500회", 100, 500, "100회", "500회"],
  ]) {
    const control = button("");
    control.setAttribute("role", "switch");
    control.setAttribute("aria-label", label);
    const track = doc.createElement("span");
    track.dataset.pkcSimTrack = "";
    track.setAttribute("aria-hidden", "true");
    const text = doc.createElement("span");
    text.setAttribute("aria-hidden", "true");
    control.append(track, text);
    control.addEventListener("click", event => {
      event.stopPropagation();
      if (running) return;
      simulationChoice[key] = simulationChoice[key] === on ? off : on;
      syncSimulationControls();
    });
    simulationControls.push({key, on, offText, onText, control, text});
    simulationOptions.append(control);
  }
  action.append(simulationOptions, runButton, progress, status);

  const bags = new Map();
  const choices = new Map();
  const summaries = new Map();
  const overview = doc.createElement("details");
  overview.dataset.pkcCalcSummary = "";
  const overviewSummary = doc.createElement("summary");
  const overviewDetail = doc.createElement("span");
  overview.append(overviewSummary, overviewDetail);
  overview.addEventListener("click", event => event.stopPropagation());
  let running, scheduled, currentKey, dailyRegion, openedRaidRegion, leagueStarts = {};
  const supportMarks = new Set();
  function syncSimulationControls() {
    for (const {key, on, offText, onText, control, text} of simulationControls) {
      const checked = simulationChoice[key] === on;
      control.setAttribute("aria-checked", String(checked));
      text.textContent = checked ? onText : offText;
      control.disabled = Boolean(running);
    }
  }
  syncSimulationControls();
  function button(text) {
    const control = doc.createElement("button");
    // Avoid the game button classes and their large minimum heights.
    control.type = "button";
    control.textContent = text;
    return control;
  }

  function readScreen(preview = false) {
    return readGameRoster({}, [], null, timedMegaRaids, null, preview, openedRaidRegion, leagueStarts, {}, false, false, null,
      preview ? "expedition-preview" : true);
  }

  // .ttl / .evt-ttl / .map-head are the game's flex header rows (title, help tip, tabs).
  // Mounting the calculator inside one squeezes it to zero width and covers the tabs,
  // so anchor after the whole header container and let the row sit below it.
  function headerAnchor(node) {
    return node?.closest?.(".ttl, .evt-ttl, .map-head") ?? node;
  }

  function scope() {
    const under = doc.querySelector("#screen-underground.active");
    const map = doc.querySelector("#screen-map.active .mp-det.lz-elite, #screen-map.active .lg-elite, #screen-map.active .mp-det:has([data-lz-moves])");
    const event = doc.querySelector("#screen-raid.active");
    const picker = doc.querySelector("#evt-pick.open #evt-team");
    const towerPage = doc.querySelector("#screen-tower.active") ?? doc.querySelector("#screen-battle-tower.active");
    const visibleTower = node => Boolean(node?.getClientRects?.().length && !node.closest?.("[hidden]"));
    const towerPanel = doc.querySelector("#tower-root .map-region.tw") ?? event?.querySelector("#tower-root .map-region.tw");
    const towerRoot = doc.querySelector("#tower-root");
    const towerAnchor = visibleTower(towerPanel) ? towerPanel :
      visibleTower(towerRoot) && towerRoot.childElementCount !== 0 ? towerRoot :
      towerPage?.querySelector("#tower-root, h2, h3") ?? towerPage;
    if (!under && !map && !picker && !event && !towerAnchor) return null;
    const screen = readScreen();
    if (!screen || screen.error || screen.mode === "raid-lobby" || screen.mode === "farm") return null;
    const chooser = screen.mode === "daily-raid" ? doc.querySelector("#modal-root.open .raid-dlg") : null;
    if (picker && !chooser) {
      const size = screen.mode === "expedition" ? 3 : screen.mode === "bloc" ? 10 :
        screen.mode === "daily-raid" || screen.encounter === "raid" ? 2 : 6;
      if (picker.querySelectorAll(".slot").length !== size) return null;
    }
    let eventDetail = screen.mode === "tower" && towerAnchor ? towerAnchor : event?.querySelector({
      tower: "#tower-root .map-region.tw", bloc: '.rh-pn[data-pn="bloc"] h3',
      candy: '.rh-pn[data-pn="candy"] h3', elite: ".mr-card h3",
    }[screen.mode] ?? ".mr-card h3");
    if (event && (screen.mode === "daily-raid" || screen.mode === "capture")) {
      if (screen.worldBoss) eventDetail = event.querySelector(".wb-capv h3");
      else if (screen.legendaryMega) eventDetail = event.querySelector(".mr-card h3");
      else eventDetail = [...event.querySelectorAll(".rc-det[data-rc]:not(.done), .rc-card[data-rc]:not(.done)")]
        .find(card => card.dataset.rc === screen.region && card.getClientRects().length)?.querySelector("h3");
    }
    const anchor = chooser ?? picker ?? headerAnchor(map?.querySelector("h3, h2")) ?? map?.querySelector(".mp-chips") ??
      headerAnchor(eventDetail) ?? headerAnchor(under?.querySelector("h1, h2, h3")) ?? under;
    return {screen, anchor, chooser, before: !chooser && Boolean(picker), summaryAnchor: !picker || chooser ? anchor : null};
  }

  function finish(ok, detail = "") {
    if (!running) return;
    clearTimeout(running.timeout);
    running.host?.remove();
    const key = running.key;
    running = null;
    runButton.textContent = "계산 시작";
    runButton.setAttribute("aria-label", "시뮬레이션 시작");
    syncSimulationControls();
    progress.hidden = true;
    progress.removeAttribute("value");
    if (key === currentKey) status.textContent = ok ? "" : detail || "팀 추천을 마치지 못했어요.";
  }

  function renderProgress() {
    if (!running || running.key !== currentKey) {
      progress.hidden = true;
      return;
    }
    progress.hidden = false;
    const {fraction, stage, seconds} = running;
    const percent = Number.isFinite(fraction) ? Math.floor(fraction * 100) : null;
    if (percent === null) progress.removeAttribute("value");
    else progress.value = percent;
    const text = [percent === null ? "" : `${percent}%`, stage,
      Number.isFinite(seconds) ? `${seconds}초 경과` : ""].filter(Boolean).join(" · ");
    if (status.textContent !== text) status.textContent = text;
  }

  runButton.addEventListener("click", async event => {
    event.stopPropagation();
    if (running) return finish(false, "계산을 취소했어요.");
    const key = currentKey;
    if (!key) return;
    const options = simulationOptions.hidden ? {} : {
      level100: simulationChoice.level100 && !simulationControls[0].control.hidden,
      trials: simulationChoice.trials,
    };
    const job = {key, stage: "추천 계산 준비 중…"};
    running = job;
    runButton.textContent = "취소";
    runButton.setAttribute("aria-label", "시뮬레이션 취소");
    syncSimulationControls();
    renderProgress();
    job.timeout = setTimeout(() => {
      if (running === job) finish(false, "계산 시간이 길어졌어요. 다시 시도해 주세요.");
    }, options.trials === 500 ? 360000 : 120000);
    try {
      const ticket = await chrome.runtime.sendMessage({type: "pkc-inline-calc-ticket", key, dailyRegion, ...options});
      if (running !== job) return;
      if (!ticket?.url || !ticket.token) return finish(false, "게임 탭에 계산을 연결하지 못했어요.");
      const host = doc.createElement("div");
      host.hidden = true;
      host.style.setProperty("display", "none", "important");
      const shadow = host.attachShadow({mode: "closed"});
      const frame = doc.createElement("iframe");
      frame.title = "포케캐치 가이드 계산";
      frame.src = ticket.url;
      shadow.append(frame);
      job.token = ticket.token;
      job.host = host;
      doc.body.append(host);
    } catch {
      if (running === job) finish(false, "게임 탭에 계산을 연결하지 못했어요.");
    }
  });

  chrome.runtime.onMessage.addListener((message, sender) => {
    if (sender.id !== chrome.runtime.id) return;
    if (message?.type === "pkc-inline-calc-progress" && running?.token && message.token === running.token) {
      if (typeof message.stage === "string") running.stage = message.stage;
      if (Number.isFinite(message.fraction)) running.fraction = Math.max(running.fraction ?? 0, Math.min(1, message.fraction));
      if (Number.isFinite(message.seconds) && message.seconds >= 0) running.seconds = message.seconds;
      renderProgress();
    }
    if (message?.type === "pkc-inline-calc-finished" && running?.token && message.token === running.token) {
      finish(message.ok === true, message.detail);
    }
    if (message?.type === "pkc-recommendation-hints" && message.result?.key) {
      const {key, groups, summary, supportKeys} = message.result;
      if (message.config?.leagueStarts) leagueStarts = message.config.leagueStarts;
      const scopeKey = recommendationScopeKey(key);
      if (!scopeKey) return;
      const previous = summaries.get(scopeKey);
      if (!groups?.length && !summary) summaries.delete(scopeKey);
      else {
        summaries.delete(scopeKey);
        summaries.set(scopeKey, {key, groups, summary: summary || (previous?.key === key ? previous.summary : "") || "", supportKeys});
        if (summaries.size > 24) summaries.delete(summaries.keys().next().value);
      }
      queue();
    }
    if (message?.type === "pkc-recommendation-hints" && message.clear) {
      summaries.clear();
      queue();
    }
  });

  function pokemonKey(img) {
    const src = img.getAttribute("src") ?? "";
    const match = src.match(/(?:^|\/)pokemon\/(?:art\/|anim\/)?(shiny\/)?(?:still\/)?(\d+)\.(?:png|gif|webp)(?:[?#].*)?$/);
    return match ? `${match[2]}:${Number(Boolean(match[1]))}` : null;
  }

  // Match a visible card to a saved run by the actual displayed Pokémon. Do
  // not guess by card position when bays are reordered or teams are ambiguous.
  function matchRun(label, labels, root, runs) {
    for (let card = label.parentElement; card && card !== root; card = card.parentElement) {
      if (labels.some(other => other !== label && card.contains(other))) break;
      const keys = [...card.querySelectorAll("img")].map(pokemonKey).filter(Boolean);
      const matching = runs.filter(run => {
        const expected = run.team.map(mon => `${mon.id}:${Number(Boolean(mon.shiny))}`);
        return expected.length > 0 && keys.some((_, index) =>
          expected.every((key, offset) => keys[index + offset] === key));
      });
      if (matching.length === 1) return matching[0];
      if (matching.length > 1) return null;
    }
    return null;
  }

  function restoreBag(entry) {
    entry.controls.remove();
    entry.preview.remove();
    for (const item of entry.hidden) item.removeAttribute("data-pkc-bag-native-hidden");
  }

  function renderBag(entry, run) {
    const mode = choices.get(entry.key) ?? "current";
    const rewards = mode === "total" ? run.rewards : run.remainingRewards;
    const signature = JSON.stringify([mode, rewards, entry.items.length]);
    for (const [view, control] of entry.buttons) {
      const pressed = String(mode === view);
      if (control.getAttribute("aria-pressed") !== pressed) control.setAttribute("aria-pressed", pressed);
    }
    for (const item of entry.hidden) {
      if (mode === "current" || !entry.items.includes(item)) item.removeAttribute("data-pkc-bag-native-hidden");
    }
    entry.hidden.clear();
    if (mode !== "current") for (const item of entry.items) {
      item.setAttribute("data-pkc-bag-native-hidden", "");
      entry.hidden.add(item);
    }
    if (mode !== "current") {
      if (!entry.preview.isConnected) entry.label.after(entry.preview);
      const seconds = Math.max(0, Math.ceil((run.end - Date.now()) / 1000));
      const hours = Math.floor(seconds / 3600);
      const minutes = Math.floor(seconds / 60) % 60;
      const text = run.recalled ? "중도 귀환 · 수령 대기" : !seconds ? "탐험 종료 · 수령 대기"
        : `종료까지 ${hours ? hours + "시간 " : ""}${hours || minutes ? minutes + "분 " : ""}${seconds % 60}초`;
      if (entry.clock.textContent !== text) entry.clock.textContent = text;
    }
    if (signature === entry.signature) return;
    entry.signature = signature;
    entry.preview.replaceChildren();
    if (mode === "current") {
      entry.preview.remove();
      return;
    }
    entry.preview.append(entry.clock);
    if (!rewards?.length) {
      const empty = doc.createElement("span");
      empty.textContent = rewards ? "예정 보상 없음" : "층별 보상 정보 없음";
      entry.preview.append(empty);
      return;
    }
    const ordered = [...rewards.filter(reward => reward.kind === "geode").sort((a, b) => b.key - a.key),
      ...rewards.filter(reward => reward.kind !== "geode")];
    for (const reward of ordered.map(describeExpeditionReward)) {
      const item = doc.createElement("span");
      item.title = `${reward.name} · ${number.format(reward.count)}`;
      const icon = doc.createElement("img");
      const quantity = doc.createElement("small");
      quantity.textContent = number.format(reward.count);
      if (reward.iconKey && /^[a-z0-9-]+$/.test(reward.iconKey)) {
        icon.alt = reward.name;
        icon.src = chrome.runtime.getURL("assets/expedition-rewards/" + reward.iconKey + ".png");
        icon.addEventListener("error", () => icon.replaceWith(reward.name), {once: true});
        item.append(icon, quantity);
      } else item.append(reward.kind === "money" ? "₽" : reward.name, quantity);
      entry.preview.append(item);
    }
  }

  function syncBags(root) {
    const next = new Set();
    const runs = root ? readScreen(true)?.runs ?? [] : [];
    if (runs.length) {
      const labels = [...root.querySelectorAll("span, small, b, div")].filter(node => !node.children.length &&
        /^(가방|Bag|Sac)$/i.test(node.textContent.trim()));
      for (const label of labels) {
        const row = label.parentElement;
        const items = [...row.children].filter(node => node !== label &&
          !node.hasAttribute("data-pkc-bag-preview") && !node.hasAttribute("data-pkc-bag-controls") &&
          (node.matches("img") || node.querySelector("img") || /[₽₩]/.test(node.textContent)));
        if (!items.length || items.some(node => node.hasAttribute("data-uid") || node.querySelector("[data-uid]") ||
            [...node.querySelectorAll("img")].some(pokemonKey))) continue;
        const run = matchRun(label, labels, root, runs);
        if (!run) continue;
        const key = JSON.stringify([run.bay, run.start, run.end]);
        let entry = bags.get(label);
        if (entry && entry.key !== key) { restoreBag(entry); entry = null; }
        if (!entry) {
          const controls = doc.createElement("div");
          controls.dataset.pkcBagControls = "";
          controls.setAttribute("role", "group");
          controls.setAttribute("aria-label", `${run.bay + 1}번 지하통로 가방`);
          const preview = doc.createElement("div");
          preview.dataset.pkcBagPreview = "";
          const clock = doc.createElement("span");
          clock.dataset.pkcBagTime = "";
          entry = {key, label, controls, preview, clock, buttons: [], hidden: new Set()};
          for (const [mode, title] of [["current", "현재 가방"], ["total", "전체 보상"], ["remaining", "남은 보상"]]) {
            const control = button(title);
            if (mode !== "current") control.title = "종료 시 예정 보상 · 귀환 전 실제 가방과 달라요";
            control.addEventListener("click", event => {
              event.stopPropagation();
              choices.set(key, mode);
              sync();
            });
            entry.buttons.push([mode, control]);
            controls.append(control);
          }
          bags.set(label, entry);
        }
        if (entry.controls.nextElementSibling !== row) row.before(entry.controls);
        entry.items = items;
        next.add(label);
        renderBag(entry, run);
      }
    }
    for (const [label, entry] of bags) {
      if (next.has(label)) continue;
      restoreBag(entry);
      bags.delete(label);
    }
    if (root) for (const key of choices.keys()) {
      if (!runs.some(run => JSON.stringify([run.bay, run.start, run.end]) === key)) choices.delete(key);
    }
  }

  function sync() {
    scheduled = null;
    if (doc.hidden) return;
    try {
      const place = scope();
      const key = recommendationScopeKey(recommendationDisplayKey(place?.screen));
      const calculationKey = inlineCalculationKey(place?.screen);
      const mode = place?.screen?.mode;
      simulationOptions.hidden = !mode;
      simulationControls[0].control.hidden = mode === "tower";
      dailyRegion = mode === "daily-raid" ? place.screen.region : null;
      if (currentKey !== calculationKey) {
        status.textContent = "";
        currentKey = calculationKey;
        renderProgress();
      }
      const showSimulation = typeof inGameEnabled === "undefined" || inGameEnabled("simulation");
      if (!showSimulation && running) finish(false);
      if (place?.anchor?.parentElement) {
        if (!showSimulation) action.remove();
        else if (place.chooser) {
          if (place.chooser.firstElementChild !== action) place.chooser.prepend(action);
        } else if (place.before) {
          if (action.nextElementSibling !== place.anchor) place.anchor.before(action);
        } else if (place.anchor.nextElementSibling !== action) place.anchor.after(action);
        const result = typeof inGameEnabled === "undefined" || inGameEnabled("recommendations") ? summaries.get(key) : null;
        syncSupportMarks(place.chooser, result?.supportKeys);
        const rows = result?.groups ?? [];
        if (place.summaryAnchor && (result?.summary || rows.some(row => row.metric))) {
          const details = result.summary || rows.filter(row => row.metric).map(row => [
            row.label, row.metric, row.members.map(mon => mon.name).join(", "),
          ].filter(Boolean).join(" · ")).join(" / ");
          const text = [recommendationStageLabel(result.key), details].filter(Boolean).join(" · ");
          if (overview.dataset.pkcCalcKey !== result.key) overview.open = false;
          overview.dataset.pkcCalcKey = result.key;
          if (overviewSummary.textContent !== text) {
            overviewSummary.textContent = text;
            overviewDetail.textContent = text;
          }
          const anchor = showSimulation ? action : place.summaryAnchor;
          if (anchor.nextElementSibling !== overview) anchor.after(overview);
        } else overview.remove();
      } else {
        syncSupportMarks(null);
        action.remove();
        overview.remove();
      }
      const showRewards = typeof inGameEnabled === "undefined" || inGameEnabled("rewards");
      if (!showRewards) choices.clear();
      syncBags(showRewards ? doc.querySelector("#screen-underground.active") : null);
    } catch {
      syncSupportMarks(null);
      action.remove();
      overview.remove();
      for (const entry of bags.values()) restoreBag(entry);
      bags.clear();
    }
  }

  function syncSupportMarks(chooser, keys = []) {
    const next = new Set();
    for (const card of chooser?.querySelectorAll(".raid-pick[data-pick]") ?? []) {
      if (!keys.includes(card.dataset.pick)) continue;
      card.setAttribute("data-pkc-support-recommended", "");
      next.add(card);
    }
    for (const card of supportMarks) if (!next.has(card)) card.removeAttribute("data-pkc-support-recommended");
    supportMarks.clear();
    for (const card of next) supportMarks.add(card);
  }

  function queue() {
    if (scheduled == null) scheduled = setTimeout(sync, 60);
  }
  doc.addEventListener("click", event => {
    const slot = event.target.closest?.("[data-raid-slot]")?.dataset.raidSlot;
    if (slot) openedRaidRegion = slot.split("|")[0];
    else if (!doc.querySelector("#modal-root.open .raid-dlg")) openedRaidRegion = null;
    queue();
  }, true);
  doc.addEventListener("visibilitychange", queue);
  doc.addEventListener("pkc-in-game-preferences", sync);
  setInterval(sync, 950);
  sync();
})();
