"use strict";

// v0.5.16: 팝업 '타입 랭킹' 탭 — 18타입 최강 딜러(공격) · 18타입 종합 스텟(스탯).
// 데이터는 extension/type-rankings-data.js의 globalThis.__PKC_TYPE_RANKINGS__ (네트워크 요청 없음).
//    공격: index.html #guide-type-top5 정적 카드 216장(18타입 × 전체/물리/특수 × 메가 × 전설, 1~8위)
//    스탯: type-stat-top5-data.json 432카드(18타입 × 전체/물리/특수 × 메가 × 전설 × 공포록 ON/OFF)
// 게임 화면·로그인·접속 상태와 무관하게 항상 동작한다(게임 탭을 읽지 않음).
(() => {
  const root = document.querySelector("#type-rankings");
  if (!root) return;
  const grid = root.querySelector("#tr-grid");
  if (!grid) return;

  const esc = (value) => String(value).replace(/[&<>"']/g, (ch) => (
    {"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[ch]
  ));
  const round1 = (x) => Math.round(x * 10) / 10;
  const fmtNum = (x) => (Number.isInteger(x) ? String(x) : x.toFixed(1));
  const fmtInt = (x) => Number(x).toLocaleString("en-US");
  const CAT_KO = {all: "전체", phys: "물리", spec: "특수"};
  const incExc = (value) => (value === "include" ? "inc" : "exc");

  // 공포록 보정: +20%는 올림, −20%는 버림 (게임에서 관측한 표시 규칙 — 예: 97 → 117 / 77).
  // 정수 곱셈 뒤 나눠 부동소수 오차를 피한다(×12/10, ×8/10).
  const prokUp = (n) => Math.ceil(n * 12 / 10);
  const prokDown = (n) => Math.floor(n * 8 / 10);
  // 스탯(공포록 ON): 높은 쪽 ×1.2(올림), 낮은 쪽 ×0.8(버림).
  // 공＝특공 동률이면 보고 있는 뷰의 스탯을 올림 — 전체·물리 뷰는 공격↑·특공↓, 특수 뷰는 특공↑·공격↓ (사이트 type-stat-top5.js와 같은 공식)
  function adjustStats(stats, cat, prok) {
    let atk = stats.atk;
    let spa = stats.spa;
    if (prok === "on") {
      if (atk > spa) { atk = prokUp(atk); spa = prokDown(spa); }
      else if (spa > atk) { atk = prokDown(atk); spa = prokUp(spa); }
      else if (cat === "spec") { atk = prokDown(atk); spa = prokUp(spa); }
      else { atk = prokUp(atk); spa = prokDown(spa); }
    }
    return {hp: stats.hp, atk, spa, def: stats.def, spd: stats.spd};
  }
  // 스탯 점수: 전체 = HP + max(공,특공) + 방×0.5 + 특방×0.5 / 물리 = HP + 공 + … / 특수 = HP + 특공 + … (스피드 ×0)
  function statScore(stats, cat, prok) {
    const s = adjustStats(stats, cat, prok);
    const attack = cat === "phys" ? s.atk : cat === "spec" ? s.spa : Math.max(s.atk, s.spa);
    return round1(s.hp + attack + s.def * 0.5 + s.spd * 0.5);
  }
  globalThis.typeRankings = {adjustStats, statScore};

  const state = {mode: "attack", type: "all", cat: "all", mega: "include", legend: "include", prok: "off"};

  const modeButtons = [...root.querySelectorAll("[data-tr-mode]")];
  const typeButtons = [...root.querySelectorAll("[data-tr-type]")];
  const catButtons = [...root.querySelectorAll("[data-tr-cat]")];
  const megaButtons = [...root.querySelectorAll("[data-tr-mega]")];
  const legendButtons = [...root.querySelectorAll("[data-tr-legend]")];
  const prokButtons = [...root.querySelectorAll("[data-tr-prok]")];
  const prokGroup = root.querySelector("#tr-prok-group");
  const summaryEl = root.querySelector("#tr-options-summary");
  const statusEl = root.querySelector("#tr-status");
  const topNote = root.querySelector("#tr-top-note");
  const emptyEl = root.querySelector("#tr-empty");

  const typeKoOf = (data, key) => data.typeKo[key] || key;
  const dotsHtml = (data, types) => types.map((t) => (
    `<i class="type-dot" style="--type-color:${data.typeColor[t] || "#b0acbd"}" title="${esc(typeKoOf(data, t))}"></i>`
  )).join("");

  function statItem(label, value, used, tone) {
    const cls = ["tr-stat"];
    if (used) cls.push("tr-used");
    if (tone === "up") cls.push("tr-up");
    else if (tone === "down") cls.push("tr-down");
    const arrow = tone === "up" ? "↑" : tone === "down" ? "↓" : "";
    return `<span class="${cls.join(" ")}">${label} ${fmtNum(value)}${arrow}</span>`;
  }

  function statsHtml(p, cat, prok) {
    const base = {hp: p.s[0], atk: p.s[1], def: p.s[2], spa: p.s[3], spd: p.s[4]};
    const a = adjustStats(base, cat, prok);
    const items = [`<span class="tr-stat">HP ${fmtNum(a.hp)}</span>`];
    if (prok === "on") {
      const tie = a.atk === a.spa;
      const up = tie ? null : a.atk > a.spa ? "atk" : "spa";
      const usedAtk = cat === "phys" || (cat === "all" && !tie && up === "atk");
      const usedSpa = cat === "spec" || (cat === "all" && !tie && up === "spa");
      if (tie) {
        items.push(`<span class="tr-stat${cat === "all" ? " tr-used" : ""}">공·특공 ${fmtNum(a.atk)}</span>`);
      } else {
        items.push(statItem("공", a.atk, usedAtk, up === "atk" ? "up" : "down"));
        items.push(statItem("특공", a.spa, usedSpa, up === "spa" ? "up" : "down"));
      }
    } else if (cat === "phys") {
      items.push(statItem("공", a.atk, true, null));
    } else if (cat === "spec") {
      items.push(statItem("특공", a.spa, true, null));
    } else if (a.atk === a.spa) {
      items.push(statItem("공·특공", a.atk, true, null));
    } else {
      items.push(statItem(a.atk > a.spa ? "공" : "특공", Math.max(a.atk, a.spa), true, null));
    }
    items.push(`<span class="tr-stat">방 ${fmtNum(a.def)}</span>`);
    items.push(`<span class="tr-stat">특방 ${fmtNum(a.spd)}</span>`);
    return items.join("");
  }

  // 자속 상위 기술(센 기술) — pokemon.mv에서 보는 뷰(전체/물리/특수)에 맞춰 최대 2개.
  // 공격 행은 이미 보여 주는 주력 기술(excludeIdx)을 빼고 덧붙인다. 없으면 생략.
  const CAT_MARK = ["물", "특"];
  function moveChipsHtml(data, id, view, excludeIdx) {
    const mv = data.pokemon[id]?.mv;
    if (!mv || !mv.length) return "";
    const chips = [];
    for (let i = 0; i < mv.length && chips.length < 2; i += 5) {
      const mi = mv[i], ti = mv[i + 1], cat = mv[i + 2], power = mv[i + 3], acc10 = mv[i + 4];
      if (excludeIdx != null && mi === excludeIdx) continue;
      if (view === "phys" && cat !== 0) continue;
      if (view === "spec" && cat !== 1) continue;
      const name = data.moves[mi];
      const typeKey = data.typeOrder[ti];
      const typeName = data.typeKo[typeKey] || typeKey;
      const catName = cat === 0 ? "물리" : "특수";
      const acc = (acc10 / 10).toFixed(1).replace(/\.0$/, "");
      chips.push(`<span class="tr-mv" title="${esc(name)} · 위력 ${power} · 명중 ${acc}% · ${catName} · ${esc(typeName)}">`
        + `<i class="type-dot" style="--type-color:${data.typeColor[typeKey] || "#b0acbd"}"></i>${esc(name)} <b>${power}</b><small>${CAT_MARK[cat]}</small></span>`);
    }
    return chips.length ? `<span class="tr-moves">${chips.join("")}</span>` : "";
  }

  function posHtml(rank, tie) {
    return `<span class="tr-pos"><span class="tr-rank" data-rank="${rank}">${rank}</span>`
      + (tie ? `<span class="tr-tie" title="동점 공동 ${rank}위">공동</span>` : "") + "</span>";
  }

  function attackRowHtml(data, row, topScore) {
    const [id, rank, score, moveIdx, power, acc, kind, atkVal, tie] = row;
    const p = data.pokemon[id];
    const pct = topScore > 0 ? Math.max(4, Math.min(100, score / topScore * 100)) : 100;
    const move = data.moves[moveIdx];
    const kindKo = kind ? "특공" : "공";
    return `<li class="tr-row" data-tr-row data-tr-id="${id}" data-tr-rank="${rank}">`
      + posHtml(rank, tie)
      + `<span class="tr-icon" data-tr-icon="${id}" data-tr-fallback="${p.num}" aria-hidden="true"></span>`
      + `<span class="tr-main"><span class="tr-name">${esc(p.n)}<span class="tr-types">${dotsHtml(data, p.t)}</span></span>`
      + `<span class="tr-sub">${esc(move)} <small>(${fmtNum(power)} / ${acc}%)</small> · ${kindKo} ${atkVal}</span>`
      + moveChipsHtml(data, id, state.cat, moveIdx) + `</span>`
      + `<span class="tr-score"><b>${fmtInt(score)}</b></span>`
      + `<span class="tr-bar" aria-hidden="true"><i style="--w:${pct.toFixed(1)}%"></i></span>`
      + "</li>";
  }

  function statRowHtml(data, row, topScore) {
    const [id, rank, score, tie] = row;
    const p = data.pokemon[id];
    const pct = topScore > 0 ? Math.max(4, Math.min(100, score / topScore * 100)) : 100;
    return `<li class="tr-row" data-tr-row data-tr-id="${id}" data-tr-rank="${rank}">`
      + posHtml(rank, tie)
      + `<span class="tr-icon" data-tr-icon="${id}" data-tr-fallback="${p.num}" aria-hidden="true"></span>`
      + `<span class="tr-main"><span class="tr-name">${esc(p.n)}<span class="tr-types">${dotsHtml(data, p.t)}</span></span>`
      + `<span class="tr-stats">${statsHtml(p, state.cat, state.prok)}</span>`
      + moveChipsHtml(data, id, state.cat, null) + `</span>`
      + `<span class="tr-score"><b>${score.toFixed(1)}</b><small>종합</small></span>`
      + `<span class="tr-bar" aria-hidden="true"><i style="--w:${pct.toFixed(1)}%"></i></span>`
      + "</li>";
  }

  function cardHtml(data, type, rows, rowHtml, note, aria) {
    const topScore = rows[0][2];
    const main = rows.slice(0, 5).map((row) => rowHtml(data, row, topScore)).join("");
    const extra = rows.slice(5);
    const more = extra.length
      ? `<details class="tr-more"><summary>6~${rows.length}위</summary><ol class="tr-list tr-list-extra">`
        + extra.map((row) => rowHtml(data, row, topScore)).join("") + "</ol></details>"
      : "";
    return `<article class="tr-card" data-tr-card="${type}" data-tr-kind="${state.mode}" style="--tc:${data.typeColor[type] || "#8fa0bd"}" aria-label="${esc(aria)}">`
      + `<header class="tr-head"><span class="tr-badge">${esc(data.typeKo[type] || type)}</span>`
      + `<span class="tr-note">${note}</span></header>`
      + `<ol class="tr-list">${main}</ol>${more}</article>`;
  }

  function scopeParts(data) {
    const parts = [state.type === "all" ? "18개 타입" : typeKoOf(data, state.type), CAT_KO[state.cat]];
    if (state.mega === "exclude") parts.push("메가 제외");
    if (state.legend === "exclude") parts.push("전설 제외");
    if (state.mode === "stat" && state.prok === "on") parts.push("공포록 ON");
    return parts;
  }

  function render() {
    const data = globalThis.__PKC_TYPE_RANKINGS__;
    if (!data) {
      if (statusEl) statusEl.textContent = "랭킹 데이터를 불러오지 못했어요.";
      if (emptyEl) emptyEl.hidden = false;
      return;
    }
    const isAttack = state.mode === "attack";
    const types = state.type === "all" ? data.typeOrder : [state.type];
    let html = "";
    let cards = 0;
    let rowsShown = 0;

    for (const type of types) {
      if (isAttack) {
        const card = data.attack[[type, state.cat, state.mega, state.legend].join("|")];
        if (!card || !card.rows.length) continue;
        const top = card.rows[0][2];
        html += cardHtml(data, type, card.rows, attackRowHtml,
          `최고 <b>${fmtInt(top)}</b>`,
          `${typeKoOf(data, type)} 타입 최강 딜러 TOP 5`);
        cards += 1;
        rowsShown += card.rows.length;
      } else {
        const key = [type, state.cat, incExc(state.mega), incExc(state.legend), state.prok].join("|");
        const card = data.stat[key];
        if (!card || !card.rows.length) continue;
        const top = card.rows[0][2];
        const tags = [];
        if (state.cat !== "all") tags.push(CAT_KO[state.cat]);
        if (state.mega === "exclude") tags.push("메가 제외");
        if (state.legend === "exclude") tags.push("전설 제외");
        if (state.prok === "on") tags.push("공포록 ON");
        const note = (tags.length ? tags.join(" · ") + " · " : "")
          + `후보 ${card.count} · 최고 <b>${top.toFixed(1)}</b>`;
        html += cardHtml(data, type, card.rows, statRowHtml, note,
          `${typeKoOf(data, type)} 타입 종합 스텟 TOP 5`);
        cards += 1;
        rowsShown += card.rows.length;
      }
    }

    grid.innerHTML = html;
    for (const slot of grid.querySelectorAll("[data-tr-icon]")) {
      const id = Number(slot.dataset.trIcon);
      const fallback = Number(slot.dataset.trFallback);
      const icon = globalThis.pokemonIcons?.icon(id) || globalThis.pokemonIcons?.icon(fallback);
      if (icon) slot.append(icon);
    }

    if (statusEl) statusEl.textContent = `${scopeParts(data).join(" · ")} · ${rowsShown}마리 표시 중`;
    if (emptyEl) emptyEl.hidden = cards !== 0;
  }

  function applyModeDom() {
    for (const button of modeButtons) {
      button.setAttribute("aria-selected", String(button.dataset.trMode === state.mode));
    }
    if (prokGroup) prokGroup.hidden = state.mode !== "stat";
    if (topNote) topNote.textContent = state.mode === "stat" ? "종합 스텟 TOP 5" : "최강 딜러 TOP 5";
  }

  function applyOptionSummary() {
    if (!summaryEl) return;
    const parts = [CAT_KO[state.cat],
      `메가 ${state.mega === "include" ? "포함" : "제외"}`,
      `전설 ${state.legend === "include" ? "포함" : "제외"}`];
    if (state.mode === "stat") parts.push(`공포록 ${state.prok === "on" ? "ON" : "OFF"}`);
    summaryEl.textContent = parts.join(" · ");
  }

  function syncPressed(buttons, attr, value) {
    for (const button of buttons) button.setAttribute("aria-pressed", String(button.dataset[attr] === value));
  }

  for (const button of modeButtons) {
    button.addEventListener("click", () => {
      const next = button.dataset.trMode || "attack";
      if (next === state.mode) return;
      state.mode = next;
      applyModeDom();
      applyOptionSummary();
      render();
    });
  }
  for (const button of typeButtons) {
    button.addEventListener("click", () => {
      state.type = button.dataset.trType || "all";
      syncPressed(typeButtons, "trType", state.type);
      render();
    });
  }
  for (const button of catButtons) {
    button.addEventListener("click", () => {
      state.cat = button.dataset.trCat || "all";
      syncPressed(catButtons, "trCat", state.cat);
      applyOptionSummary();
      render();
    });
  }
  for (const button of megaButtons) {
    button.addEventListener("click", () => {
      state.mega = button.dataset.trMega || "include";
      syncPressed(megaButtons, "trMega", state.mega);
      applyOptionSummary();
      render();
    });
  }
  for (const button of legendButtons) {
    button.addEventListener("click", () => {
      state.legend = button.dataset.trLegend || "include";
      syncPressed(legendButtons, "trLegend", state.legend);
      applyOptionSummary();
      render();
    });
  }
  for (const button of prokButtons) {
    button.addEventListener("click", () => {
      state.prok = button.dataset.trProk || "off";
      syncPressed(prokButtons, "trProk", state.prok);
      applyOptionSummary();
      render();
    });
  }

  applyModeDom();
  applyOptionSummary();
  render();
})();
