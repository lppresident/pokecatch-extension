"use strict";

const farmMeter = (() => {
  const root = document.getElementById("farm-meter");
  const shortcut = document.getElementById("open-farm-meter");
  const indicator = document.getElementById("farm-meter-indicator");
  const toggle = document.getElementById("farm-meter-toggle");
  const cancel = document.getElementById("farm-meter-cancel");
  const status = document.getElementById("farm-meter-status");
  const timer = document.getElementById("farm-meter-time");
  const historyPanel = document.getElementById("farm-meter-history");
  const historyTitle = document.getElementById("farm-meter-history-title");
  const historyList = document.getElementById("farm-meter-history-list");
  const emptyHistory = document.getElementById("farm-meter-history-empty");
  const clear = document.getElementById("farm-meter-clear");
  const confirmClear = document.getElementById("farm-meter-clear-confirm");
  const deleteAll = document.getElementById("farm-meter-delete-all");
  const keepAll = document.getElementById("farm-meter-keep-all");
  const format = new Intl.NumberFormat("ko-KR", {maximumFractionDigits: 0});
  const formatItems = new Intl.NumberFormat("ko-KR", {maximumFractionDigits: 2});
  let tabId = null;
  let origin = null;
  let loaded = false;
  let busy = false;
  let error = "";
  let state = {};
  let expanded = false;
  let renderedHistory = "";
  let newestOpen = null;
  const historyDate = new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  });

  const key = (gameOrigin) => "farmDelta:" + gameOrigin;
  const duration = (ms) => {
    const seconds = Math.max(0, Math.floor(ms / 1000));
    const hours = Math.floor(seconds / 3600);
    return `${hours ? hours + "시간 " : ""}${Math.floor(seconds / 60) % 60}분 ${seconds % 60}초`;
  };
  function renderTimer() {
    if (!state.start) return;
    const seconds = Math.max(0, Math.floor((Date.now() - state.start.at) / 1000));
    const minutes = String(Math.floor(seconds / 60)).padStart(2, "0");
    timer.textContent = minutes + ":" + String(seconds % 60).padStart(2, "0");
  }
  function appendResult(output, result) {
    const meta = document.createElement("p");
    const measuredXp = result.startLevel != null;
    const levels = result.endLevel != null && result.endLevel !== result.startLevel
      ? `Lv.${result.startLevel} → ${result.endLevel}` : `Lv.${result.startLevel}`;
    meta.textContent = measuredXp ? `XP 측정 · ${result.name} · ${levels}` : "골드·아이템만 측정";
    if (!result.teamXp) output.append(meta);
    const table = document.createElement("table");
    const header = table.createTHead().insertRow();
    for (const label of ["항목", "변화량", "1시간 환산"]) {
      const th = document.createElement("th");
      th.scope = "col";
      th.textContent = label;
      header.append(th);
    }
    const body = table.createTBody();
    const rate = 3600000 / result.elapsed;
    const xpRows = (result.teamXp ?? []).map(({before, after, xp}) => {
      const mon = before ?? after;
      const name = gameData.dex[mon.id]?.name ?? "도감 #" + mon.id;
      const level = before && after && before.level !== after.level ? `Lv.${before.level}→${after.level}` : `Lv.${mon.level}`;
      const status = !before ? " · 합류" : !after ? " · 이탈" : xp === null ? " · 비교 불가" : after.level === 100 ? " · XP 상한" : "";
      return [`${mon.slot}번 · ${mon.shiny ? "✦ " : ""}${name} · ${level}${status}`, xp, " XP", null];
    });
    if (result.teamXp) {
      const measured = result.teamXp.filter(({xp}) => xp !== null);
      xpRows.push([measured.length === result.teamXp.length && measured.length ? "팀 XP 합계" : "비교 가능한 XP 합계",
        measured.length ? measured.reduce((sum, {xp}) => sum + xp, 0) : null, " XP", null]);
    }
    const rows = [...xpRows, ...(Number.isSafeInteger(result.knockouts) ? [["처치", result.knockouts, "회", null]] : []), ...(measuredXp ? [["경험치", result.xp, " XP", null]] : []), ["골드", result.money, "", null],
      ...result.items.map(([id, change]) => [
        Object.hasOwn(farmMeterItemNames, id) ? farmMeterItemNames[id] : Object.hasOwn(farmItemNames, id) ? farmItemNames[id] : id,
        change, "개", id,
      ])];
    for (const [name, value, unit, item] of rows) {
      const row = body.insertRow();
      const label = document.createElement("th");
      label.scope = "row";
      const icon = item && globalThis.guideArt.reward(item);
      if (icon) label.append(icon);
      label.append(name);
      row.append(label);
      row.insertCell().textContent = value === null ? "—" : format.format(value) + unit;
      row.insertCell().textContent = value === null ? "—" : (item ? formatItems : format).format(value * rate) + unit;
    }
    output.append(table);
    if (result.money < 0 && result.balances) {
      const note = document.createElement("p");
      note.className = "detail";
      const categories = {candy: "사탕", shop: "상점", pension: "키우미집", casino: "카지노",
        mktbuy: "마켓 구매", mkttax: "마켓 수수료", trade: "교환", under: "지하탐험"};
      const spent = result.goldSpent?.map(([key, count]) => `${categories[key] ?? key} ${format.format(count)}`).join(" · ");
      note.textContent = `골드 잔액 ${result.balances.map((amount) => format.format(amount)).join(" → ")} · ${spent ? "게임 지출 기록 " + spent : "감소 원인을 확인할 수 없어요."}`;
      output.append(note);
    }
    if (!result.items.length || (measuredXp && result.xp === null) || result.endLevel === 100) {
      const notes = document.createElement("p");
      notes.className = "detail";
      notes.textContent = [
        !result.items.length && "수량이 바뀐 아이템이 없어요.",
        measuredXp && result.xp === null && "개체·랭크 또는 진행 지방이 바뀌어 XP를 비교하지 못했어요.",
        result.endLevel === 100 && "Lv.100 도달 이후 XP는 집계되지 않아요.",
      ].filter(Boolean).join(" ");
      output.append(notes);
    }
  }
  function appendTeam(output, title, team) {
    const heading = document.createElement("h3");
    heading.textContent = title;
    output.append(heading);
    if (!team) {
      const note = document.createElement("p");
      note.className = "detail";
      note.textContent = "이 기록에는 엔트리가 저장되지 않았어요.";
      output.append(note);
      return;
    }
    if (!team.length) {
      const note = document.createElement("p");
      note.className = "detail";
      note.textContent = "저장된 모험 팀이 비어 있었어요.";
      output.append(note);
      return;
    }
    const list = document.createElement("ul");
    list.className = "farm-meter-team";
    for (const mon of team) {
      const item = document.createElement("li");
      const name = gameData.dex[mon.id]?.name ?? "도감 #" + mon.id;
      const rank = mon.rank ? ` · 랭크 ${["", "I", "II", "III", "IV", "V"][mon.rank]}` : "";
      globalThis.pokemonIcons.label(item, mon.id, `${mon.slot}. ${mon.shiny ? "✦ " : ""}${name} · Lv.${mon.level}${rank}`, mon.shiny);
      list.append(item);
    }
    output.append(list);
  }

  function renderHistory() {
    const history = farmMeterHistory(state);
    historyTitle.textContent = `최근 실측 기록 · ${history.length}/${farmMeterHistoryLimit}`;
    const disabled = busy || !loaded;
    clear.disabled = deleteAll.disabled = disabled;
    for (const button of historyList.querySelectorAll("button[data-record]")) button.disabled = disabled;
    emptyHistory.hidden = !loaded || Boolean(history.length);
    clear.hidden = !history.length;
    if (!history.length) confirmClear.hidden = true;

    const signature = JSON.stringify(history);
    if (signature === renderedHistory && newestOpen === null) return;
    renderedHistory = signature;
    const open = new Set([...historyList.querySelectorAll("details[open]")].map((item) => item.dataset.record));
    if (newestOpen !== null) {
      historyPanel.open = true;
      open.add(newestOpen);
      newestOpen = null;
    }
    historyList.replaceChildren();
    for (const record of history) {
      const details = document.createElement("details");
      details.className = "farm-meter-record";
      details.dataset.record = record.id;
      details.open = open.has(record.id);
      const summary = document.createElement("summary");
      const map = document.createElement("strong");
      map.textContent = record.map || "맵 미기록";
      const meta = document.createElement("span");
      meta.className = "detail";
      meta.textContent = [record.endedAt ? historyDate.format(record.endedAt) : "업데이트 전 기록",
        duration(record.elapsed), `골드 ${format.format(record.money)}`].join(" · ");
      summary.append(map, meta);
      const body = document.createElement("div");
      body.className = "farm-meter-record-body";
      if (record.endMap && record.endMap !== record.map) {
        const end = document.createElement("p");
        end.textContent = "종료 위치 · " + record.endMap;
        body.append(end);
      }
      if (!record.teamXp) appendTeam(body, "시작 모험 팀", record.team);
      if (!record.teamXp && record.endTeam) appendTeam(body, "종료 모험 팀", record.endTeam);
      appendResult(body, record);
      const remove = document.createElement("button");
      remove.type = "button";
      remove.textContent = "이 기록 삭제";
      remove.dataset.record = record.id;
      remove.disabled = disabled;
      body.append(remove);
      details.append(summary, body);
      historyList.append(details);
    }
  }

  function render() {
    const {start} = state;
    root.hidden = tabId === null || !expanded;
    shortcut.disabled = tabId === null;
    shortcut.setAttribute("aria-expanded", String(!root.hidden));
    shortcut.setAttribute("aria-selected", String(!root.hidden));
    shortcut.toggleAttribute("data-running", Boolean(start));
    indicator.hidden = !start;
    toggle.disabled = !loaded || busy;
    cancel.disabled = busy;
    cancel.hidden = !start;
    toggle.textContent = start ? "측정 종료" : "측정 시작";
    status.textContent = error || (start ? (start.name ?? "모험 팀 XP·재화") + " 측정 중 · BG로 뒀다면 복귀해 부재 정산 후 종료하세요."
      : !loaded ? "측정 기록을 읽는 중이에요."
      : "모험 팀 전원의 XP와 골드·아이템을 측정해요.");
    renderTimer();
    renderHistory();
  }

  function sync(tab) {
    const id = tab?.id ?? null;
    const nextOrigin = tab ? new URL(tab.url).origin : null;
    if (id === tabId && nextOrigin === origin) return;
    tabId = id;
    if (nextOrigin !== origin) {
      origin = nextOrigin;
      state = {};
      error = "";
      expanded = false;
      historyPanel.open = false;
      confirmClear.hidden = true;
      historyList.replaceChildren();
      renderedHistory = "";
      newestOpen = null;
      loaded = origin === null;
      if (origin !== null) {
        const storageKey = key(nextOrigin);
        void chrome.storage.local.get(storageKey).then((stored) => {
          if (origin !== nextOrigin) return;
          state = stored[storageKey] ?? {};
          loaded = true;
          render();
        }).catch(() => {
          if (origin !== nextOrigin) return;
          error = "측정 기록을 불러오지 못했어요.";
          render();
        });
      }
    }
    render();
  }

  async function perform(change, committed) {
    const id = tabId;
    const gameOrigin = origin;
    if (id === null || !loaded || busy) return;
    busy = true;
    error = "";
    render();
    try {
      const storageKey = key(gameOrigin);
      await navigator.locks.request(storageKey, async () => {
        const saved = (await chrome.storage.local.get(storageKey))[storageKey] ?? {};
        if (origin === gameOrigin) state = saved;
        const next = await change(id, saved);
        if (next) {
          await chrome.storage.local.set({[storageKey]: next});
          if (origin === gameOrigin) {
            state = next;
            committed?.(next);
          }
        }
      });
    } catch (problem) {
      if (origin === gameOrigin) error = problem.message;
    } finally {
      busy = false;
      render();
    }
  }

  // v0.5.0: 재화 실측 is a top-level tab; guide-navigation.js opens/closes it.
  function open() {
    if (tabId === null || expanded) { render(); return; }
    expanded = true;
    render();
  }
  toggle.addEventListener("click", () => {
    const start = state.start;
    void perform(async (id, saved) => {
      return advanceFarmMeter(saved, start?.at, uid => readFarmMeterTabSnapshot(id, uid));
    }, (next) => {
      if (start) {
        newestOpen = next.history[0].id;
        if (typeof refreshDaycareXp === "function") refreshDaycareXp();
      }
    });
  });
  cancel.addEventListener("click", () => {
    const at = state.start?.at;
    void perform((_id, saved) => saved.start?.at === at ? {history: farmMeterHistory(saved)} : null);
  });
  historyList.addEventListener("click", (event) => {
    const remove = event.target.closest("button[data-record]");
    if (!remove) return;
    void perform((_id, saved) => ({...(saved.start ? {start: saved.start} : {}),
      history: farmMeterHistory(saved).filter((record) => record.id !== remove.dataset.record)}), () => historyTitle.focus());
  });
  clear.addEventListener("click", () => {
    confirmClear.hidden = false;
    keepAll.focus();
  });
  keepAll.addEventListener("click", () => {
    confirmClear.hidden = true;
    clear.focus();
  });
  deleteAll.addEventListener("click", () => {
    void perform((_id, saved) => ({...(saved.start ? {start: saved.start} : {}), history: []}), () => {
      confirmClear.hidden = true;
      historyTitle.focus();
    });
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local" || origin === null) return;
    const change = changes[key(origin)];
    if (!change) return;
    state = change.newValue ?? {};
    render();
  });
  setInterval(renderTimer, 1000);
  return {
    sync,
    knockoutsPerHour(location) {
      if (!location) return null;
      const record = farmMeterHistory(state).find(row => row.trainingLocation === location && Number.isSafeInteger(row.knockouts) && row.knockouts >= 0 && row.elapsed > 0);
      return record ? record.knockouts * 3600000 / record.elapsed : null;
    },
    open,
    close() {
      if (!expanded) return;
      expanded = false;
      render();
    },
  };
})();

function syncFarmMeter(tab) {
  farmMeter.sync(tab);
}

function openFarmMeter() {
  farmMeter.open();
}

function closeFarmMeter() {
  farmMeter.close();
}
