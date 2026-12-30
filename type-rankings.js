"use strict";

// v0.5.16: 메인 상단 탭 '18타입 랭킹' 섹션 (#type-rankings).
// 공략 게시판의 두 카드와 같은 데이터를 그대로 재사용한다 — 새 데이터 파일·새 수치 없음.
//   · 공격(최강 딜러): #guide-type-top5 정적 카드(216장)를 그대로 복제해 보여 준다(type-top5.js가 이미 넣은 아이콘 포함).
//   · 스탯(종합 스텟): type-stat-top5-data.json(432카드)을 읽어 type-stat-top5.js와 같은 공식·마크업으로 그린다.
(() => {
  // 공략 카드(#guide-type-top5)는 content/guide-board.json 에서 런타임에 렌더된다(guide-content.js) —
  // 렌더 완료(type-top5.js가 아이콘을 붙인 뒤)를 기다렸다가 초기화한다.
  let initialized = false;

  function init() {
  if (initialized) return;
  initialized = true;
  const root = document.querySelector("#type-rankings");
  if (!root) return;
  const view = root.querySelector("#trs-view");
  if (!view) return;

  const esc = (value) => String(value).replace(/[&<>"']/g, (ch) => (
    {"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[ch]
  ));
  const round1 = (x) => Math.round(x * 10) / 10;
  const fmt = (x) => (Number.isInteger(x) ? String(x) : x.toFixed(1));

  // 공포록 보정: +20%는 올림, −20%는 버림 (게임에서 관측한 표시 규칙 — 예: 97 → 117 / 77).
  const prokUp = (n) => Math.ceil(n * 12 / 10);
  const prokDown = (n) => Math.floor(n * 8 / 10);
  // 공포록 ON: 높은 쪽 ×1.2(올림), 낮은 쪽 ×0.8(버림). 공＝특공 동률이면 보는 뷰의 스탯을 올림
  // (전체·물리 뷰는 공격↑·특공↓, 특수 뷰는 특공↑·공격↓) — type-stat-top5.js와 같은 공식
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
  function scoreOf(stats, cat, prok) {
    const s = adjustStats(stats, cat, prok);
    const attack = cat === "phys" ? s.atk : cat === "spec" ? s.spa : Math.max(s.atk, s.spa);
    return round1(s.hp + attack + s.def * 0.5 + s.spd * 0.5);
  }
  globalThis.typeRankingsSite = {adjustStats, scoreOf};

  const CAT_BRIEF = {all: "전체", phys: "물리", spec: "특수"};
  // 타입 순서는 공략 카드의 타입 칩 순서(= 게임 타입 순서)를 그대로 쓴다.
  const TYPE_ORDER = ["normal", "fire", "water", "electric", "grass", "ice", "fighting", "poison",
    "ground", "flying", "psychic", "bug", "rock", "ghost", "dragon", "dark", "steel", "fairy"];
  const state = {mode: "attack", type: "all", cat: "all", mega: "include", legend: "include", prok: "off"};

  const modeButtons = [...root.querySelectorAll("[data-trs-mode]")];
  const typeButtons = [...root.querySelectorAll("[data-trs-type]")];
  const catButtons = [...root.querySelectorAll("[data-trs-cat]")];
  const megaButtons = [...root.querySelectorAll("[data-trs-mega]")];
  const legendButtons = [...root.querySelectorAll("[data-trs-legend]")];
  const prokButtons = [...root.querySelectorAll("[data-trs-prok]")];
  const prokGroup = root.querySelector("#trs-prok-group");
  const statusEl = root.querySelector("#trs-status");

  // 공격 카드 원본: #guide-type-top5 정적 카드 216장 (type-top5.js가 아이콘을 채운 뒤의 DOM)
  const attackCards = new Map();
  function loadAttackCards() {
    attackCards.clear();
    const attackGrid = document.querySelector("#guide-type-top5 [data-t5-grid]");
    for (const card of attackGrid?.querySelectorAll("article.t5-card") ?? []) {
      const key = [card.dataset.t5Type, card.dataset.t5Cat, card.dataset.t5Mega, card.dataset.t5Legend].join("|");
      attackCards.set(key, card.outerHTML);
    }
  }
  let attackLoadFailed = false;
  const template = document.createElement("template");
  function attackCardHtml(key) {
    const src = attackCards.get(key);
    if (!src) return "";
    template.innerHTML = src;
    const card = template.content.querySelector("article.t5-card");
    if (!card) return "";
    card.removeAttribute("hidden");
    for (const el of card.querySelectorAll("[hidden]")) el.removeAttribute("hidden");
    for (const row of card.querySelectorAll(".t5-dim")) row.classList.remove("t5-dim");
    for (const more of card.querySelectorAll("details.t5-more")) more.removeAttribute("open");
    // 자속 상위 기술(센 기술): 원본 카드에 이미 붙어 있으면 지우고, 지금 불러온 데이터로 다시 붙인다.
    for (const old of card.querySelectorAll(".t5-moves")) old.remove();
    if (statData) {
      const view = card.dataset.t5Cat || "all";
      for (const row of card.querySelectorAll("[data-t5-row]")) {
        const moveEl = row.querySelector(".t5-move");
        if (!moveEl) continue;
        const primary = (moveEl.textContent || "").split("(")[0].trim();
        const chips = moveChipsHtml("t5", row.dataset.t5Id, view, primary);
        if (chips) moveEl.insertAdjacentHTML("afterend", chips);
      }
    }
    return card.outerHTML;
  }

  // 스탯 카드 (type-stat-top5.js의 렌더러와 같은 마크업·공식)
  let statData = null;
  let statLoadState = "loading";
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
  // 자속 상위 기술(센 기술): signatureMoves[id] = [moveNameIdx, typeIdx, cat(0=물리·1=특수), 위력, 명중×10, ...]
  // 보는 뷰에 맞춰 최대 2개 — 전체는 점수순, 물리는 물리 기술만, 특수는 특수 기술만. 공격 행은 주력 기술(primaryName)을 뺀다.
  function signatureFor(id, view, primaryName) {
    const mv = statData && statData.signatureMoves && statData.signatureMoves[id];
    if (!mv || !mv.length) return [];
    const out = [];
    for (let i = 0; i < mv.length && out.length < 2; i += 5) {
      const cat = mv[i + 2];
      if (view === "phys" && cat !== 0) continue;
      if (view === "spec" && cat !== 1) continue;
      const name = statData.moveNames[mv[i]];
      if (primaryName && name === primaryName) continue;
      out.push({name, type: statData.typeOrder[mv[i + 1]], cat, power: mv[i + 3], acc: mv[i + 4] / 10});
    }
    return out;
  }
  function moveChipsHtml(cls, id, view, primaryName) {
    const moves = signatureFor(id, view, primaryName);
    if (!moves.length) return "";
    return `<span class="${cls}-moves">` + moves.map((m) => {
      const typeName = statData.typeKo[m.type] || m.type;
      const catName = m.cat === 0 ? "물리" : "특수";
      const acc = Number.isInteger(m.acc) ? String(m.acc) : m.acc.toFixed(1);
      return `<span class="${cls}-mv" title="${esc(m.name)} · 위력 ${m.power} · 명중 ${acc}% · ${catName} · ${esc(typeName)}">`
        + `<i class="type-dot" style="--type-color:${statData.typeColor[m.type] || "#b0acbd"}"></i>${esc(m.name)} <b>${m.power}</b><small>${m.cat === 0 ? "물" : "특"}</small></span>`;
    }).join("") + "</span>";
  }

  function statRowHtml(p, id, rank, score, tie, topScore, prok, extra) {
    const pct = topScore > 0 ? Math.max(4, Math.min(100, score / topScore * 100)) : 100;
    const dots = p.t.map((t) => `<i class="type-dot" style="--type-color:${statData.typeColor[t]}" title="${esc(statData.typeKo[t])}"></i>`).join("");
    const q = [p.n, ...p.t.map((t) => statData.typeKo[t])].join(" ").toLowerCase();
    const tieBadge = tie ? `<span class="ts-tie" title="동점 공동 ${rank}위">공동</span>` : "";
    const mark = p.m ? " (메가)" : "";
    return `<li class="ts-row${extra ? " ts-row-extra" : ""}" data-trs-row data-trs-id="${id}" data-q="${esc(q + mark)}" data-trs-rank="${rank}">`
      + `<span class="ts-pos"><span class="ts-rank" data-rank="${rank}">${rank}</span>${tieBadge}</span>`
      + `<span class="ts-icon" data-trs-icon="${id}" data-trs-fallback="${p.num}" aria-hidden="true"></span>`
      + `<span class="ts-main"><span class="ts-name">${esc(p.n)}<span class="ts-types">${dots}</span></span>`
      + `<span class="ts-stats">${statsHtml(p, state.cat, prok)}</span>${statData ? moveChipsHtml("ts", id, state.cat, null) : ""}</span>`
      + `<span class="ts-score"><b>${score.toFixed(1)}</b><small>종합</small></span>`
      + `<span class="ts-bar" aria-hidden="true"><i style="--w:${pct.toFixed(1)}%"></i></span>`
      + "</li>";
  }
  function statCardHtml(type) {
    const key = [type, state.cat, state.mega === "include" ? "inc" : "exc",
      state.legend === "include" ? "inc" : "exc", state.prok].join("|");
    const card = statData.cards[key];
    if (!card || !card.rows.length) return "";
    const topScore = card.rows[0][2];
    const main = card.rows.slice(0, 5).map(([id, rank, score, tie]) =>
      statRowHtml(statData.pokemon[id], id, rank, score, tie, topScore, state.prok, false)).join("");
    const extraRows = card.rows.slice(5);
    const more = extraRows.length
      ? `<details class="ts-more"><summary>6~${card.rows.length}위</summary><ol class="ts-list ts-list-extra">`
        + extraRows.map(([id, rank, score, tie]) =>
          statRowHtml(statData.pokemon[id], id, rank, score, tie, topScore, state.prok, true)).join("")
        + "</ol></details>"
      : "";
    const tags = [];
    if (state.cat !== "all") tags.push(CAT_BRIEF[state.cat]);
    if (state.mega === "exclude") tags.push("메가 제외");
    if (state.legend === "exclude") tags.push("전설 제외");
    if (state.prok === "on") tags.push("공포록 ON");
    const note = [...tags, `후보 ${card.count}마리`, `최고 <b>${topScore.toFixed(1)}</b>`].join(" · ");
    const aria = `${statData.typeKo[type]} 타입${state.cat === "all" ? "" : " " + CAT_BRIEF[state.cat]} 종합 스텟 TOP 5`
      + (tags.length ? ` (${tags.join(" · ")})` : "");
    return `<article class="ts-card" data-trs-type="${type}" data-trs-cat="${state.cat}" data-trs-mega="${state.mega}" data-trs-legend="${state.legend}" data-trs-prok="${state.prok}" style="--tc:${statData.typeColor[type]}" aria-label="${esc(aria)}">`
      + `<header class="ts-head"><span class="ts-badge">${esc(statData.typeKo[type])}</span><span class="ts-head-note">${note}</span></header>`
      + `<ol class="ts-list">${main}</ol>${more}</article>`;
  }
  function fillStatIcons() {
    for (const slot of view.querySelectorAll("[data-trs-icon]")) {
      const id = Number(slot.dataset.trsIcon);
      const fallback = Number(slot.dataset.trsFallback);
      const icon = globalThis.pokemonIcons?.icon(id) || globalThis.pokemonIcons?.icon(fallback);
      if (icon) slot.append(icon);
    }
  }

  function scopeParts(name) {
    const parts = [name, CAT_BRIEF[state.cat]];
    if (state.mega === "exclude") parts.push("메가 제외");
    if (state.legend === "exclude") parts.push("전설 제외");
    if (state.mode === "stat" && state.prok === "on") parts.push("공포록 ON");
    return parts;
  }

  function render() {
    const types = state.type === "all" ? TYPE_ORDER : [state.type];
    const name = state.type === "all" ? "18개 타입" : typeLabel(state.type);
    if (state.mode === "attack") {
      if (!attackCards.size) {
        view.replaceChildren();
        if (statusEl) statusEl.textContent = attackLoadFailed
          ? "공격 랭킹을 불러오지 못했어요. 공략 게시판에서 다시 불러와 주세요."
          : "공격 랭킹을 불러오는 중…";
        return;
      }
      let html = "";
      let rows = 0;
      for (const type of types) {
        const out = attackCardHtml([type, state.cat, state.mega, state.legend].join("|"));
        if (!out) continue;
        html += out;
        rows += (out.match(/data-t5-row/g) || []).length;
      }
      view.innerHTML = `<div class="t5-grid" data-trs-grid="attack">${html}</div>`;
      if (statusEl) statusEl.textContent = `${scopeParts(name).join(" · ")} · ${rows}마리 표시 중`;
      return;
    }
    if (!statData) {
      view.replaceChildren();
      if (statusEl) statusEl.textContent = statLoadState === "error"
        ? "종합 스텟 데이터를 불러오지 못했어요. 새로고침해 주세요."
        : "종합 스텟 데이터를 불러오는 중…";
      return;
    }
    let html = "";
    let rows = 0;
    for (const type of types) {
      const out = statCardHtml(type);
      if (!out) continue;
      html += out;
      rows += (out.match(/data-trs-row/g) || []).length;
    }
    view.innerHTML = `<div class="ts-grid" data-trs-grid="stat">${html}</div>`;
    fillStatIcons();
    if (statusEl) statusEl.textContent = `${scopeParts(name).join(" · ")} · ${rows}마리 표시 중`;
  }

  function typeLabel(type) {
    const chip = typeButtons.find((b) => b.dataset.trsType === type);
    return chip ? chip.textContent.trim() : type;
  }

  function syncPressed(buttons, key, value) {
    for (const button of buttons) button.setAttribute("aria-pressed", String(button.dataset[key] === value));
  }

  for (const button of modeButtons) {
    button.addEventListener("click", () => {
      const next = button.dataset.trsMode || "attack";
      if (next === state.mode) return;
      state.mode = next;
      for (const b of modeButtons) b.setAttribute("aria-selected", String(b.dataset.trsMode === state.mode));
      if (prokGroup) prokGroup.hidden = state.mode !== "stat";
      render();
    });
  }
  for (const button of typeButtons) {
    button.addEventListener("click", () => {
      state.type = button.dataset.trsType || "all";
      syncPressed(typeButtons, "trsType", state.type);
      render();
    });
  }
  for (const button of catButtons) {
    button.addEventListener("click", () => {
      state.cat = button.dataset.trsCat || "all";
      syncPressed(catButtons, "trsCat", state.cat);
      render();
    });
  }
  for (const button of megaButtons) {
    button.addEventListener("click", () => {
      state.mega = button.dataset.trsMega || "include";
      syncPressed(megaButtons, "trsMega", state.mega);
      render();
    });
  }
  for (const button of legendButtons) {
    button.addEventListener("click", () => {
      state.legend = button.dataset.trsLegend || "include";
      syncPressed(legendButtons, "trsLegend", state.legend);
      render();
    });
  }
  for (const button of prokButtons) {
    button.addEventListener("click", () => {
      state.prok = button.dataset.trsProk || "off";
      syncPressed(prokButtons, "trsProk", state.prok);
      render();
    });
  }

  loadAttackCards();
  render();
  const loader = globalThis.pokecatchGuideContent;
  if (loader && typeof loader.ready?.then === "function") {
    globalThis.addEventListener?.("pokecatch-guide-content-ready", () => {
      attackLoadFailed = false;
      loadAttackCards();
      if (state.mode === "attack") render();
    });
    loader.ready.then(result => {
      attackLoadFailed = !result?.ok && !attackCards.size;
      if (state.mode === "attack") render();
    });
  }
  if (!globalThis.fetch) {
    statLoadState = "error";
  } else {
    const dataUrl = document.querySelector("#guide-type-stat-top5")?.dataset.tsDataUrl || "type-stat-top5-data.json";
    fetch(dataUrl).then((response) => {
      if (!response.ok) throw new Error("HTTP " + response.status);
      return response.json();
    }).then((json) => {
      if (!json?.cards || !json?.pokemon || !json?.typeKo) throw new Error("Invalid type ranking data");
      statData = json;
      statLoadState = "ready";
      render();
    }).catch(() => {
      statLoadState = "error";
      if (state.mode === "stat") render();
    });
  }
  }

  init();
})();
