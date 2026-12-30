"use strict";

// 공략 게시판 카드는 content/guide-board.json 에서 런타임에 렌더된다(guide-content.js).
// 로더가 있으면 렌더 완료를 기다렸다가 초기화하고, 없으면(정적 HTML·테스트) 바로 초기화한다.
(() => {
  let initialized = false;

  function init() {
  if (initialized) return;
  initialized = true;
  const board = document.querySelector("[data-guide-board]");
  if (!board) return;

  const posts = [...board.querySelectorAll("[data-guide-category]")];
  const filters = [...board.querySelectorAll("[data-guide-filter]")];
  // v0.4.102: 패치 카드는 #guide-update-notes 접이식 안에 있고, 기본은 닫힌 한 줄입니다.
  const updateNotes = board.querySelector("#guide-update-notes");

  function applyFilter(category) {
    const showingUpdates = category === "patch";
    const feature = board.querySelector(".gb-feature");
    if (feature) feature.hidden = showingUpdates;
    const week = board.querySelector(".gb-week");
    if (week) week.hidden = !showingUpdates;
    const topics = board.parentElement.querySelector(".gb-legacy");
    if (topics) topics.classList.toggle("gb-hidden-for-updates", showingUpdates);
    for (const post of posts) {
      const group = post.dataset.guideCategory;
      post.hidden = category !== "all" && group !== category;
    }
    // '전체'에서는 업데이트 노트를 닫힌 한 줄로, '업데이트' 필터에서만 자동으로 펼칩니다.
    if (updateNotes) updateNotes.open = showingUpdates;
    for (const filter of filters) {
      filter.setAttribute("aria-pressed", String(filter.dataset.guideFilter === category));
    }
  }

  // v0.4.83: 해시 링크(#guides · #guide-patch-notes · #guide-type-top5 · #guide-patch-06331 …)로
  // 들어오면 해당 카드를 펼치고 스크롤한다. 카드가 필터에 가려져 있으면 그 분류로 전환한다.
  function revealLinkedPost() {
    const hash = decodeURIComponent(location.hash || "");
    if (!hash || hash === "#") return;
    const id = hash.slice(1);
    const post = posts.find((item) => item.id === id);
    const target = post ?? document.getElementById(id);
    if (!target) return;
    const owner = post ?? target.closest?.("[data-guide-category]") ?? null;
    if (owner && owner.hidden) applyFilter(owner.dataset.guideCategory);
    const top = post ?? target;
    for (let node = top.closest?.("details") ?? (top.tagName === "DETAILS" ? top : null); node; node = node.parentElement?.closest?.("details") ?? null) {
      node.open = true;
    }
    target.scrollIntoView?.({block: "start"});
  }

  function copyText(text) {
    const clipboard = globalThis.navigator?.clipboard;
    if (clipboard && typeof clipboard.writeText === "function") {
      return Promise.resolve(clipboard.writeText(text)).then(() => true, () => legacyCopy(text));
    }
    return Promise.resolve(legacyCopy(text));
  }
  function legacyCopy(text) {
    try {
      const area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.append(area);
      area.select();
      const ok = typeof document.execCommand === "function" && document.execCommand("copy");
      area.remove();
      return Boolean(ok);
    } catch { return false; }
  }
  function shareUrl(post) {
    return location.origin + location.pathname + "#" + post.id;
  }
  function addShareButtons() {
    for (const post of posts) {
      if (!post.id) continue;
      const summary = post.querySelector("summary");
      if (!summary || summary.querySelector(".gb-share")) continue;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "gb-share";
      button.dataset.gbShare = post.id;
      button.setAttribute("aria-label", "이 카드 링크 복사 · 공유");
      button.title = "링크 복사 · 공유";
      button.textContent = "공유";
      let reset = 0;
      button.addEventListener("click", async (event) => {
        event.preventDefault();
        event.stopPropagation();
        const url = shareUrl(post);
        const ok = await copyText(url);
        button.dataset.state = ok ? "copied" : "failed";
        button.textContent = ok ? "복사됨 ✓" : "복사 실패";
        clearTimeout(reset);
        reset = setTimeout(() => { button.textContent = "공유"; delete button.dataset.state; }, 1600);
        const canShare = typeof globalThis.navigator?.share === "function" &&
          Boolean(globalThis.matchMedia?.("(pointer: coarse)")?.matches);
        if (canShare) {
          try {
            await navigator.share({title: summary.querySelector(".gb-summary > strong")?.textContent?.trim() || document.title, url});
          } catch {}
        }
      });
      const expand = summary.querySelector(".gb-expand");
      if (expand) summary.insertBefore(button, expand); else summary.append(button);
    }
  }

  for (const filter of filters) {
    filter.addEventListener("click", () => applyFilter(filter.dataset.guideFilter));
  }
  board.querySelector(".gb-filters").hidden = false;

  const featureBanner = board.querySelector(".gb-feature");
  if (featureBanner) {
    featureBanner.addEventListener("click", () => {
      if (location.hash === "#guide-raid-tiers") revealLinkedPost();
    });
  }

  // v0.4.103: 숫자 도감번호·한국어 이름(폼 포함)·영문 메가 슬러그를 모두 받는다.
  // 한국어 이름은 로컬 스프라이트 시트(pokemon-icons.js)를 먼저 찾고, 없으면 기존처럼 mega-sprites로 폴백한다.
  function mountSlotSprite(slot, node) {
    slot.replaceChildren(node);
    slot.classList?.add("has-icon");
  }
  for (const slot of board.querySelectorAll("[data-guide-pokemon]")) {
    const value = slot.dataset.guidePokemon;
    const id = Number(value);
    if (Number.isInteger(id)) {
      const icon = globalThis.pokemonIcons?.icon(id);
      if (icon) mountSlotSprite(slot, icon);
      continue;
    }
    const named = globalThis.pokemonIcons?.icon(value);
    if (named) {
      mountSlotSprite(slot, named);
      continue;
    }
    const image = new Image(40, 36);
    image.alt = "";
    image.loading = "lazy";
    image.src = "assets/mega-sprites/" + value + "-mega.png";
    image.addEventListener("error", () => { slot.classList?.remove("has-icon"); image.remove(); }, {once: true});
    mountSlotSprite(slot, image);
  }

  window.addEventListener("hashchange", revealLinkedPost);
  addShareButtons();
  revealLinkedPost();
  }

  const loader = globalThis.pokecatchGuideContent;
  if (loader && typeof loader.ready?.then === "function") {
    globalThis.addEventListener?.("pokecatch-guide-content-ready", init);
    loader.ready.then((result) => { if (result && result.ok) init(); });
  } else {
    init();
  }
})();
