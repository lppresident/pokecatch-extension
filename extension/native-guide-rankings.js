"use strict";

// Generated from the website ranking renderers; do not edit.

function nativeGuideMountAttackRanking(root, stats, icons) {
  const document = {querySelector: selector => root.matches(selector) ? root : root.querySelector(selector)};
  const fetch = async () => ({ok:true, json:async () => stats});
  const globalThis = {pokemonIcons:icons, fetch};
"use strict";

// 18개 타입별 최강 딜러 TOP 5 — 타입 칩 · 공/특공 보기 · 메가 포함/제외 토글 · 전설 포함/제외 토글 · 검색 · 포켓몬 아이콘 (v0.5.13)
(() => {
  // 카드는 content/guide-board.json 에서 런타임에 렌더된다(guide-content.js) — 렌더 완료를 기다렸다가 초기화한다.
  let initialized = false;

  function init() {
  if (initialized) return;
  initialized = true;
  const post = document.querySelector("#guide-type-top5");
  if (!post) return;

  const grid = post.querySelector("[data-t5-grid]");
  if (!grid) return;
  const cards = [...grid.querySelectorAll("[data-t5-type]")];
  const chips = [...post.querySelectorAll("[data-t5-type-filter]")];
  const catButtons = [...post.querySelectorAll("[data-t5-cat-filter]")];
  const megaButtons = [...post.querySelectorAll("[data-t5-mega-filter]")];
  const legendButtons = [...post.querySelectorAll("[data-t5-legend-filter]")];
  const search = post.querySelector("[data-t5-search]");
  const statusEl = post.querySelector("[data-t5-status]");
  const emptyEl = post.querySelector("[data-t5-empty]");
  const DEFAULT_EMPTY = emptyEl ? emptyEl.textContent : "";
  const EMPTY_HINTS = {
    mega: " '메가 제외' 중이라 메가진화·원시회귀 폼은 빠져 있어요. '메가 포함'으로 바꾸거나 다른 이름으로 찾아보세요.",
    legend: " '전설 제외' 중이라 전설·환상 포켓몬(95개체)은 빠져 있어요. '전설 포함'으로 바꾸거나 다른 이름으로 찾아보세요.",
    both: " '메가 제외'·'전설 제외' 중이라 메가진화·원시회귀 폼과 전설·환상 포켓몬(95개체)은 빠져 있어요. '메가 포함'·'전설 포함'으로 바꾸거나 다른 이름으로 찾아보세요.",
  };

  // 포켓몬 아이콘: 스프라이트 시트의 폼 인덱스 → 없으면 기본 종(폴백) 아이콘
  for (const slot of post.querySelectorAll("[data-t5-icon]")) {
    const id = Number(slot.dataset.t5Icon);
    const fallback = Number(slot.dataset.t5Fallback);
    const icon = globalThis.pokemonIcons?.icon(id) || globalThis.pokemonIcons?.icon(fallback);
    if (icon) slot.append(icon);
  }

  // 검색어 매칭용 색인 (포켓몬 이름 · 기술 이름 · 타입)
  for (const card of cards) {
    for (const row of card.querySelectorAll("[data-t5-row]")) {
      row._t5q = (row.dataset.q || row.textContent || "").toLowerCase();
    }
  }

  // 뷰 카드는 data-t5-cat="all|phys|spec" × data-t5-mega="include|exclude" × data-t5-legend="include|exclude" 12종이며,
  // 각 카드가 해당 뷰의 TOP 5·6~8위를 담는다.
  const CAT_BRIEF = {all: "전체", phys: "물리", spec: "특수"};
  const catLabelOf = (value) => CAT_BRIEF[value]
    || catButtons.find((b) => b.dataset.t5CatFilter === value)?.textContent.trim()
    || value;

  let activeType = "all";
  let activeCat = "all";
  let activeMega = "include";
  let activeLegend = "include";
  let query = "";

  function applyFilters() {
    const q = query.trim().toLowerCase();
    let visibleCards = 0;
    let visibleRows = 0;

    for (const card of cards) {
      const typeOk = activeType === "all" || card.dataset.t5Type === activeType;
      // '전체' 뷰는 물리·특수를 합친 카드 한 장, '물리'·'특수'는 해당 분류 카드만 보여 준다.
      const cat = card.dataset.t5Cat || "all";
      const catOk = activeCat === "all" ? cat === "all" : cat === activeCat;
      // 메가 포함/제외는 같은 분류 카드 중 data-t5-mega 가 선택값인 카드만 보여 준다.
      const megaOk = (card.dataset.t5Mega || "include") === activeMega;
      // 전설 포함/제외도 같은 방식으로 data-t5-legend 가 선택값인 카드만 남긴다.
      const legendOk = (card.dataset.t5Legend || "include") === activeLegend;
      if (!typeOk || !catOk || !megaOk || !legendOk) {
        card.hidden = true;
        continue;
      }
      let cardMatches = 0;
      let extraMatches = 0;
      for (const row of card.querySelectorAll("[data-t5-row]")) {
        const match = !q || row._t5q.includes(q);
        row.classList.toggle("t5-dim", Boolean(q) && !match);
        if (match) {
          cardMatches += 1;
          if (row.classList.contains("t5-row-extra")) extraMatches += 1;
        }
      }
      card.hidden = Boolean(q) && cardMatches === 0;
      // 6~8위에서만 검색됐으면 그 접이식을 펼쳐서 보여준다
      const more = card.querySelector(".t5-more");
      if (more) {
        if (q && extraMatches > 0 && cardMatches === extraMatches) more.open = true;
      }
      if (!card.hidden) {
        visibleCards += 1;
        visibleRows += cardMatches;
      }
    }

    if (statusEl) {
      const typeLabel = activeType === "all"
        ? "18개 타입"
        : (chips.find((c) => c.dataset.t5TypeFilter === activeType)?.textContent || activeType);
      const scopeParts = [typeLabel, catLabelOf(activeCat)];
      if (activeMega === "exclude") scopeParts.push("메가 제외");
      if (activeLegend === "exclude") scopeParts.push("전설 제외");
      const scopeLabel = scopeParts.join(" · ");
      statusEl.textContent = q
        ? `${scopeLabel} · "${query.trim()}" 검색 결과 ${visibleRows}마리`
        : `${scopeLabel} · ${visibleRows}마리 표시 중`;
    }
    if (emptyEl) {
      emptyEl.hidden = visibleCards !== 0;
      let hint = "";
      if (activeMega === "exclude" && activeLegend === "exclude") hint = EMPTY_HINTS.both;
      else if (activeMega === "exclude") hint = EMPTY_HINTS.mega;
      else if (activeLegend === "exclude") hint = EMPTY_HINTS.legend;
      emptyEl.textContent = q && hint ? DEFAULT_EMPTY + hint : DEFAULT_EMPTY;
    }
  }

  for (const chip of chips) {
    chip.addEventListener("click", () => {
      activeType = chip.dataset.t5TypeFilter || "all";
      for (const c of chips) c.setAttribute("aria-pressed", String(c === chip));
      applyFilters();
    });
  }

  for (const button of catButtons) {
    button.addEventListener("click", () => {
      activeCat = button.dataset.t5CatFilter || "all";
      for (const b of catButtons) b.setAttribute("aria-pressed", String(b === button));
      applyFilters();
    });
  }

  for (const button of megaButtons) {
    button.addEventListener("click", () => {
      activeMega = button.dataset.t5MegaFilter || "include";
      for (const b of megaButtons) b.setAttribute("aria-pressed", String(b === button));
      applyFilters();
    });
  }

  for (const button of legendButtons) {
    button.addEventListener("click", () => {
      activeLegend = button.dataset.t5LegendFilter || "include";
      for (const b of legendButtons) b.setAttribute("aria-pressed", String(b === button));
      applyFilters();
    });
  }

  if (search) {
    search.addEventListener("input", () => {
      query = search.value || "";
      applyFilters();
    });
    search.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && search.value) {
        search.value = "";
        query = "";
        applyFilters();
      }
    });
  }

  // v0.5.16: 각 행에 그 포켓몬의 자속 상위 기술(센 기술) 2개를 주력 기술 옆에 바로 붙인다.
  // 스탯 카드(#guide-type-stat-top5)와 같은 type-stat-top5-data.json의 signatureMoves를 쓴다(새 데이터 없음).
  const escHtml = (value) => String(value).replace(/[&<>"']/g, (ch) => (
    {"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[ch]
  ));
  function appendMoveChips(json) {
    const sig = json && json.signatureMoves;
    if (!sig || !Array.isArray(json.moveNames)) return;
    for (const card of cards) {
      const view = card.dataset.t5Cat || "all";
      for (const row of card.querySelectorAll("[data-t5-row]")) {
        if (row.querySelector(".t5-moves")) continue;
        const mv = sig[row.dataset.t5Id];
        if (!mv || !mv.length) continue;
        const moveEl = row.querySelector(".t5-move");
        if (!moveEl) continue;
        const primary = (moveEl.textContent || "").split("(")[0].trim();
        const chips = [];
        for (let i = 0; i < mv.length && chips.length < 2; i += 5) {
          const cat = mv[i + 2];
          if (view === "phys" && cat !== 0) continue;
          if (view === "spec" && cat !== 1) continue;
          const name = json.moveNames[mv[i]];
          if (name === primary) continue;
          const typeKey = json.typeOrder[mv[i + 1]];
          const typeName = json.typeKo[typeKey] || typeKey;
          const power = mv[i + 3];
          const acc = mv[i + 4] / 10;
          chips.push(`<span class="t5-mv" title="${escHtml(name)} · 위력 ${power} · 명중 ${acc}% · ${cat === 0 ? "물리" : "특수"} · ${escHtml(typeName)}">`
            + `<i class="type-dot" style="--type-color:${json.typeColor[typeKey] || "#b0acbd"}"></i>${escHtml(name)} <b>${power}</b><small>${cat === 0 ? "물" : "특"}</small></span>`);
        }
        if (chips.length) moveEl.insertAdjacentHTML("afterend", `<span class="t5-moves">${chips.join("")}</span>`);
      }
    }
  }

  applyFilters();
  if (globalThis.fetch) {
    const dataUrl = document.querySelector("#guide-type-stat-top5")?.dataset.tsDataUrl || "type-stat-top5-data.json";
    fetch(dataUrl).then((response) => (response.ok ? response.json() : null))
      .then((json) => { if (json) appendMoveChips(json); }).catch(() => {});
  }
  }

  const loader = globalThis.pokecatchGuideContent;
  if (loader && typeof loader.ready?.then === "function") {
    globalThis.addEventListener?.("pokecatch-guide-content-ready", init);
    loader.ready.then((result) => { if (result && result.ok) init(); });
  } else {
    init();
  }
})();

}

function nativeGuideMountStatRanking(root, stats, icons) {
  const document = {querySelector: selector => root.matches(selector) ? root : root.querySelector(selector)};
  const fetch = async () => ({ok:true, json:async () => stats});
  const globalThis = {pokemonIcons:icons, fetch};
"use strict";

// 18타입 종합 스텟 TOP 5 (화력+내구 가중치) — 전체/물리/특수 · 메가 포함/제외 · 전설 포함/제외 · 공포록 OFF/ON
// 카드 432장(18타입 × 3 × 2 × 2 × 2)은 type-stat-top5-data.json에서 읽어 현재 조합만 동적으로 그린다.
// v0.5.16: 공포록 ON = 높은 쪽 ×1.2(올림)·낮은 쪽 ×0.8(버림), 공＝특공 동률이면 보는 뷰의 스탯을 올림 · 행마다 자속 상위 기술(센 기술) 2개 표시.
(() => {
  // 카드는 content/guide-board.json 에서 런타임에 렌더된다(guide-content.js) — 렌더 완료를 기다렸다가 초기화한다.
  let initialized = false;

  function init() {
  if (initialized) return;
  initialized = true;
  const esc = (value) => String(value).replace(/[&<>"']/g, (ch) => (
    {"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[ch]
  ));
  const round1 = (x) => Math.round(x * 10) / 10;
  const fmt = (x) => (Number.isInteger(x) ? String(x) : x.toFixed(1));

  // 공포록 보정: +20%는 올림, −20%는 버림 (게임에서 관측한 표시 규칙 — 예: 97 → 117 / 77).
  // 정수 곱셈 뒤 나눠 부동소수 오차를 피한다(×12/10, ×8/10).
  const prokUp = (n) => Math.ceil(n * 12 / 10);
  const prokDown = (n) => Math.floor(n * 8 / 10);

  // 공포록 ON: 높은 쪽 ×1.2(올림), 낮은 쪽 ×0.8(버림).
  // 공＝특공 동률이면 보는 뷰의 스탯을 올림 — 전체·물리 뷰는 공격↑·특공↓, 특수 뷰는 특공↑·공격↓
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

  // 전체 = HP + max(공, 특공) + 방×0.5 + 특방×0.5 / 물리 = HP + 공 + … / 특수 = HP + 특공 + … (스피드 ×0)
  function scoreOf(stats, cat, prok) {
    const s = adjustStats(stats, cat, prok);
    const attack = cat === "phys" ? s.atk : cat === "spec" ? s.spa : Math.max(s.atk, s.spa);
    return round1(s.hp + attack + s.def * 0.5 + s.spd * 0.5);
  }

  // 자속 상위 기술(센 기술): signatureMoves[id] = [moveNameIdx, typeIdx, cat(0=물리·1=특수), 위력, 명중×10, ...]
  // 보는 뷰에 맞춰 최대 2개 — 전체는 점수순 그대로, 물리는 물리 기술만, 특수는 특수 기술만.
  function signatureFor(json, id, view) {
    const mv = json && json.signatureMoves && json.signatureMoves[id];
    if (!mv || !mv.length) return [];
    const out = [];
    for (let i = 0; i < mv.length && out.length < 2; i += 5) {
      const cat = mv[i + 2];
      if (view === "phys" && cat !== 0) continue;
      if (view === "spec" && cat !== 1) continue;
      out.push({name: json.moveNames[mv[i]], type: json.typeOrder[mv[i + 1]], cat, power: mv[i + 3], acc: mv[i + 4] / 10});
    }
    return out;
  }
  function moveChipsHtml(json, id, view) {
    const moves = signatureFor(json, id, view);
    if (!moves.length) return "";
    return '<span class="ts-moves">' + moves.map((m) => {
      const typeName = json.typeKo[m.type] || m.type;
      const catName = m.cat === 0 ? "물리" : "특수";
      const acc = (Number.isInteger(m.acc) ? String(m.acc) : m.acc.toFixed(1));
      return `<span class="ts-mv" title="${esc(m.name)} · 위력 ${m.power} · 명중 ${acc}% · ${catName} · ${esc(typeName)}">`
        + `<i class="type-dot" style="--type-color:${json.typeColor[m.type] || "#b0acbd"}"></i>${esc(m.name)} <b>${m.power}</b><small>${m.cat === 0 ? "물" : "특"}</small></span>`;
    }).join("") + "</span>";
  }

  globalThis.typeStatTop5 = {adjustStats, scoreOf, signatureFor};

  if (typeof document === "undefined") return;
  const post = document.querySelector("#guide-type-stat-top5");
  if (!post) return;

  const grid = post.querySelector("[data-ts-grid]");
  if (!grid) return;
  const chips = [...post.querySelectorAll("[data-ts-type-filter]")];
  const catButtons = [...post.querySelectorAll("[data-ts-cat-filter]")];
  const megaButtons = [...post.querySelectorAll("[data-ts-mega-filter]")];
  const legendButtons = [...post.querySelectorAll("[data-ts-legend-filter]")];
  const prokButtons = [...post.querySelectorAll("[data-ts-prok-filter]")];
  const search = post.querySelector("[data-ts-search]");
  const statusEl = post.querySelector("[data-ts-status]");
  const emptyEl = post.querySelector("[data-ts-empty]");
  const DEFAULT_EMPTY = emptyEl ? emptyEl.textContent : "";
  const EMPTY_HINTS = {
    mega: " '메가 제외' 중이라 메가진화·원시회귀 폼은 빠져 있어요. '메가 포함'으로 바꾸거나 다른 이름으로 찾아보세요.",
    legend: " '전설 제외' 중이라 전설·환상 포켓몬(95개체)은 빠져 있어요. '전설 포함'으로 바꾸거나 다른 이름으로 찾아보세요.",
    both: " '메가 제외'·'전설 제외' 중이라 메가진화·원시회귀 폼과 전설·환상 포켓몬(95개체)은 빠져 있어요. '메가 포함'·'전설 포함'으로 바꾸거나 다른 이름으로 찾아보세요.",
  };

  let activeType = "all";
  let activeCat = "all";
  let activeMega = "include";
  let activeLegend = "include";
  let activeProk = "off";
  let query = "";
  let data = null;

  const CAT_BRIEF = {all: "전체", phys: "물리", spec: "특수"};
  const catLabelOf = (value) => CAT_BRIEF[value]
    || catButtons.find((b) => b.dataset.tsCatFilter === value)?.textContent.trim()
    || value;
  const viewKey = (type) => [type, activeCat, activeMega === "include" ? "inc" : "exc",
    activeLegend === "include" ? "inc" : "exc", activeProk].join("|");

  function statItem(label, value, used, tone) {
    const cls = ["ts-stat"];
    if (used) cls.push("ts-used");
    if (tone === "up") cls.push("ts-up");
    else if (tone === "down") cls.push("ts-down");
    const arrow = tone === "up" ? "↑" : tone === "down" ? "↓" : "";
    return `<span class="${cls.join(" ")}">${label} ${fmt(value)}${arrow}</span>`;
  }

  function statsHtml(p, cat, prok) {
    const base = {hp: p.s[0], atk: p.s[1], def: p.s[2], spa: p.s[3], spd: p.s[4]};
    const a = adjustStats(base, cat, prok);
    const items = [`<span class="ts-stat">HP ${fmt(a.hp)}</span>`];
    if (prok === "on") {
      const tie = a.atk === a.spa;
      const up = tie ? null : a.atk > a.spa ? "atk" : "spa";
      const usedAtk = cat === "phys" || (cat === "all" && !tie && up === "atk");
      const usedSpa = cat === "spec" || (cat === "all" && !tie && up === "spa");
      if (tie) {
        items.push(`<span class="ts-stat${cat === "all" ? " ts-used" : ""}">공·특공 ${fmt(a.atk)}</span>`);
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
    items.push(`<span class="ts-stat">방 ${fmt(a.def)}</span>`);
    items.push(`<span class="ts-stat">특방 ${fmt(a.spd)}</span>`);
    return items.join("");
  }

  function rowHtml(p, id, rank, score, tie, topScore, prok, extra) {
    const pct = topScore > 0 ? Math.max(4, Math.min(100, score / topScore * 100)) : 100;
    const dots = p.t.map((t) => `<i class="type-dot" style="--type-color:${data.typeColor[t]}" title="${esc(data.typeKo[t])}"></i>`).join("");
    const q = [p.n, ...p.t.map((t) => data.typeKo[t])].join(" ").toLowerCase();
    const tieBadge = tie ? `<span class="ts-tie" title="동점 공동 ${rank}위">공동</span>` : "";
    const mark = p.m ? " (메가)" : "";
    return `<li class="ts-row${extra ? " ts-row-extra" : ""}" data-ts-row data-ts-id="${id}" data-q="${esc(q + mark)}" data-ts-rank="${rank}">`
      + `<span class="ts-pos"><span class="ts-rank" data-rank="${rank}">${rank}</span>${tieBadge}</span>`
      + `<span class="ts-icon" data-ts-icon="${id}" data-ts-fallback="${p.num}" aria-hidden="true"></span>`
      + `<span class="ts-main"><span class="ts-name">${esc(p.n)}<span class="ts-types">${dots}</span></span>`
      + `<span class="ts-stats">${statsHtml(p, activeCat, prok)}</span>${moveChipsHtml(data, id, activeCat)}</span>`
      + `<span class="ts-score"><b>${score.toFixed(1)}</b><small>종합</small></span>`
      + `<span class="ts-bar" aria-hidden="true"><i style="--w:${pct.toFixed(1)}%"></i></span>`
      + `</li>`;
  }

  function cardHtml(type) {
    const card = data.cards[viewKey(type)];
    if (!card || !card.rows.length) return "";
    const topScore = card.rows[0][2];
    const main = card.rows.slice(0, 5).map(([id, rank, score, tie]) => rowHtml(data.pokemon[id], id, rank, score, tie, topScore, activeProk, false)).join("");
    const extraRows = card.rows.slice(5);
    const more = extraRows.length
      ? `<details class="ts-more"><summary>6~${card.rows.length}위</summary><ol class="ts-list ts-list-extra">`
        + extraRows.map(([id, rank, score, tie]) => rowHtml(data.pokemon[id], id, rank, score, tie, topScore, activeProk, true)).join("")
        + "</ol></details>"
      : "";
    const tags = [];
    if (activeCat !== "all") tags.push(CAT_BRIEF[activeCat]);
    if (activeMega === "exclude") tags.push("메가 제외");
    if (activeLegend === "exclude") tags.push("전설 제외");
    if (activeProk === "on") tags.push("공포록 ON");
    const note = [...tags, `후보 ${card.count}마리`, `최고 <b>${topScore.toFixed(1)}</b>`].join(" · ");
    const aria = `${data.typeKo[type]} 타입${activeCat === "all" ? "" : " " + CAT_BRIEF[activeCat]} 종합 스텟 TOP 5`
      + (tags.length ? ` (${tags.join(" · ")})` : "");
    return `<article class="ts-card" data-ts-type="${type}" data-ts-cat="${activeCat}" data-ts-mega="${activeMega}" data-ts-legend="${activeLegend}" data-ts-prok="${activeProk}" style="--tc:${data.typeColor[type]}" aria-label="${esc(aria)}">`
      + `<header class="ts-head"><span class="ts-badge">${esc(data.typeKo[type])}</span><span class="ts-head-note">${note}</span></header>`
      + `<ol class="ts-list">${main}</ol>${more}</article>`;
  }

  function applySearch() {
    const q = query.trim().toLowerCase();
    const cards = [...grid.querySelectorAll(".ts-card")];
    let visibleCards = 0;
    let visibleRows = 0;
    for (const card of cards) {
      let matches = 0;
      let extraMatches = 0;
      for (const row of card.querySelectorAll("[data-ts-row]")) {
        const hit = !q || row._tsq.includes(q);
        row.classList.toggle("ts-dim", Boolean(q) && !hit);
        if (hit) {
          matches += 1;
          if (row.classList.contains("ts-row-extra")) extraMatches += 1;
        }
      }
      card.hidden = Boolean(q) && matches === 0;
      const more = card.querySelector(".ts-more");
      if (more && q && extraMatches > 0 && matches === extraMatches) more.open = true;
      if (!card.hidden) {
        visibleCards += 1;
        visibleRows += matches;
      }
    }

    if (statusEl) {
      const typeLabel = activeType === "all"
        ? "18개 타입"
        : (chips.find((c) => c.dataset.tsTypeFilter === activeType)?.textContent.trim() || activeType);
      const parts = [typeLabel, catLabelOf(activeCat)];
      if (activeMega === "exclude") parts.push("메가 제외");
      if (activeLegend === "exclude") parts.push("전설 제외");
      if (activeProk === "on") parts.push("공포록 ON");
      const scope = parts.join(" · ");
      statusEl.textContent = q
        ? `${scope} · "${query.trim()}" 검색 결과 ${visibleRows}마리`
        : `${scope} · ${visibleRows}마리 표시 중`;
    }
    if (emptyEl) {
      emptyEl.hidden = visibleCards !== 0;
      let hint = "";
      if (activeMega === "exclude" && activeLegend === "exclude") hint = EMPTY_HINTS.both;
      else if (activeMega === "exclude") hint = EMPTY_HINTS.mega;
      else if (activeLegend === "exclude") hint = EMPTY_HINTS.legend;
      emptyEl.textContent = q && hint ? DEFAULT_EMPTY + hint : DEFAULT_EMPTY;
    }
  }

  function render() {
    if (!data) return;
    const types = activeType === "all" ? data.typeOrder : [activeType];
    grid.innerHTML = types.map(cardHtml).join("");
    for (const slot of grid.querySelectorAll("[data-ts-icon]")) {
      const id = Number(slot.dataset.tsIcon);
      const fallback = Number(slot.dataset.tsFallback);
      const icon = globalThis.pokemonIcons?.icon(id) || globalThis.pokemonIcons?.icon(fallback);
      if (icon) slot.append(icon);
    }
    for (const row of grid.querySelectorAll("[data-ts-row]")) {
      row._tsq = (row.dataset.q || row.textContent || "").toLowerCase();
    }
    applySearch();
  }

  for (const chip of chips) {
    chip.addEventListener("click", () => {
      activeType = chip.dataset.tsTypeFilter || "all";
      for (const c of chips) c.setAttribute("aria-pressed", String(c === chip));
      render();
    });
  }
  for (const button of catButtons) {
    button.addEventListener("click", () => {
      activeCat = button.dataset.tsCatFilter || "all";
      for (const b of catButtons) b.setAttribute("aria-pressed", String(b === button));
      render();
    });
  }
  for (const button of megaButtons) {
    button.addEventListener("click", () => {
      activeMega = button.dataset.tsMegaFilter || "include";
      for (const b of megaButtons) b.setAttribute("aria-pressed", String(b === button));
      render();
    });
  }
  for (const button of legendButtons) {
    button.addEventListener("click", () => {
      activeLegend = button.dataset.tsLegendFilter || "include";
      for (const b of legendButtons) b.setAttribute("aria-pressed", String(b === button));
      render();
    });
  }
  for (const button of prokButtons) {
    button.addEventListener("click", () => {
      activeProk = button.dataset.tsProkFilter || "off";
      for (const b of prokButtons) b.setAttribute("aria-pressed", String(b === button));
      render();
    });
  }
  if (search) {
    search.addEventListener("input", () => {
      query = search.value || "";
      applySearch();
    });
    search.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && search.value) {
        search.value = "";
        query = "";
        applySearch();
      }
    });
  }

  if (statusEl) statusEl.textContent = "불러오는 중…";
  const dataUrl = post.dataset.tsDataUrl || "type-stat-top5-data.json";
  const load = globalThis.fetch
    ? globalThis.fetch(dataUrl)
    : Promise.reject(new Error("fetch unavailable"));
  Promise.resolve(load).then((response) => {
    if (!response.ok) throw new Error("HTTP " + response.status);
    return response.json();
  }).then((json) => {
    data = json;
    post.dataset.tsReady = "true";
    render();
  }).catch(() => {
    if (statusEl) statusEl.textContent = "데이터를 불러오지 못했어요. 페이지를 새로고침해 주세요.";
    if (emptyEl) {
      emptyEl.hidden = false;
      emptyEl.textContent = "종합 스텟 데이터를 불러오지 못했어요. 잠시 뒤 새로고침해 주세요.";
    }
  });
  }

  const loader = globalThis.pokecatchGuideContent;
  if (loader && typeof loader.ready?.then === "function") {
    globalThis.addEventListener?.("pokecatch-guide-content-ready", init);
    loader.ready.then((result) => { if (result && result.ok) init(); });
  } else {
    init();
  }
})();

}
