"use strict";

// 18개 타입별 최강 딜러 TOP 5 — 타입 칩 · 공/특공 보기 · 검색 · 포켓몬 아이콘 (v0.5.10)
(() => {
  const post = document.querySelector("#guide-type-top5");
  if (!post) return;

  const grid = post.querySelector("[data-t5-grid]");
  if (!grid) return;
  const cards = [...grid.querySelectorAll("[data-t5-type]")];
  const chips = [...post.querySelectorAll("[data-t5-type-filter]")];
  const catButtons = [...post.querySelectorAll("[data-t5-cat-filter]")];
  const search = post.querySelector("[data-t5-search]");
  const statusEl = post.querySelector("[data-t5-status]");
  const emptyEl = post.querySelector("[data-t5-empty]");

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

  // 뷰별 카드 하나가 각 뷰의 TOP 5·6~8위를 담는다 (data-t5-cat="all|phys|spec").
  const CAT_BRIEF = {all: "전체", phys: "물리", spec: "특수"};
  const catLabelOf = (value) => CAT_BRIEF[value]
    || catButtons.find((b) => b.dataset.t5CatFilter === value)?.textContent.trim()
    || value;

  let activeType = "all";
  let activeCat = "all";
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
      if (!typeOk || !catOk) {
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
      const scopeLabel = `${typeLabel} · ${catLabelOf(activeCat)}`;
      statusEl.textContent = q
        ? `${scopeLabel} · "${query.trim()}" 검색 결과 ${visibleRows}마리`
        : `${scopeLabel} · ${visibleRows}마리 표시 중`;
    }
    if (emptyEl) emptyEl.hidden = visibleCards !== 0;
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

  applyFilters();
})();
