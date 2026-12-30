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
