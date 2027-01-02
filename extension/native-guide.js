"use strict";

// Mobile Userscripts cannot embed the external site inside the game's CSP.
// Render sanitized, packaged guide content inside the existing panel instead.
const nativeGuideCategories = [["all","전체"],["patch","업데이트"],["ranking","랭킹"],["training","육성·전투"],["underground","지하통로"],["tower","배틀타워"]];
function nativeGuideMatches(card, category, query) {
  if (category !== "all" && card.category !== category) return false;
  const words = String(query ?? "").trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const text = (card.title + " " + card.summary + " " + card.body.replace(/<[^>]+>/g, " ")).toLowerCase();
  return words.every(word => text.includes(word));
}

// A compressed offline preview is always usable; only swap after the original really loads.
function nativeGuideLoadImage(img, data, createImage = () => document.createElement("img")) {
  const path = img.dataset.nativeGuideImg;
  const full = img.getAttribute?.("data-native-guide-full") || img.getAttribute?.("src");
  const fallback = data.fallbackArt?.[path];
  const embedded = data.art?.[path];
  if (embedded) {img.setAttribute("src", embedded); return null;}
  if (!fallback) {if (full) img.setAttribute("src", full); return full;}
  img.setAttribute("src", fallback);
  img.dataset.guideImageQuality = "preview";
  if (!full) return null;
  const original = createImage();
  original.addEventListener("load", () => {
    img.dataset.guideImageQuality = "full";
    img.setAttribute("src", full);
  }, {once:true});
  img.addEventListener("error", () => {
    if (img.dataset.guideImageQuality === "full") {
      img.dataset.guideImageQuality = "preview";
      img.setAttribute("src", fallback);
    }
  });
  original.setAttribute("src", full);
  return full;
}

function mountNativeGuide(host, data = nativeGuideData) {
  if (!host || host.dataset.guidesWebview === "native") return;
  host.dataset.guidesWebview = "native";
  const element = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  };
  const board = element("div","gv-native guide-board");
  // Use the site's actual board styles in the existing isolated game panel.
  const style = element("style");
  style.textContent = data.css + "\n" + `
    .gv-native.guide-board {margin:0; --aqua:var(--blue); }
    .gv-native .gb-body {padding:10px; min-width:0; }
    .gv-native .gb-body img {max-width:100%; height:auto; }
    .gv-native .gb-body img[data-native-guide-full] {width:100%; height:auto; cursor:zoom-in; }
    .gv-native .gb-body table {display:block; max-width:100%; overflow:auto; }
    .gv-native .type-dot {display:inline-block; width:.68em; height:.68em; border-radius:50%; background:var(--type-color); }
    .gv-native .gb-post > summary {grid-template-columns:auto minmax(0,1fr) auto; }
    .gv-native .gb-impact {display:none; }
    .gv-native .gv-native-content {padding:0; }
    .gv-native .gv-native-image-dialog {position:fixed; inset:0; width:100%; height:100%; max-width:none; max-height:none; margin:0; background:#111827; border:0; padding:8px; overflow:auto; z-index:2147483647; }
    .gv-native-image-dialog img {max-width:none; width:100%; height:auto; }
    .gv-native-image-dialog button {position:sticky; top:0; z-index:1; }
  `;

  const toolbar = element("div","gv-native-tools");
  const search = element("input","gv-native-search");
  search.type = "search";
  search.value = "";
  search.placeholder = "공략 검색";
  search.setAttribute("aria-label","공략 검색");
  toolbar.append(search);
  const filters = element("div","gv-native-filters");
  let category = "all";
  const posts = element("div","gv-native-posts gb-posts");
  const status = element("p","detail");
  status.textContent = "공략 기준 " + String(data.updatedAt ?? "").slice(0,10) + " · 설치 버전 내장";
  const buttons = nativeGuideCategories.map(([key,label]) => {
    const button = element("button","",label);
    button.type = "button";
    button.addEventListener("click", () => {category = key; render();});
    filters.append(button);
    return {key,button};
  });
  toolbar.append(filters,status);
  board.append(toolbar,posts,style);
  host.append(board);
  const cards = data.cards ?? [];
  function hydrate(root) {
    for (const img of root.querySelectorAll?.("[data-native-guide-img]") ?? []) {
      const path = img.dataset.nativeGuideImg;
      const fullUrl = nativeGuideLoadImage(img, data);
      if (path.startsWith("assets/guide-")) {
        img.addEventListener("click", () => {
          const dialog = element("dialog","gv-native-image-dialog");
          const close = element("button","","닫기");
          close.type = "button";
          const zoom = element("button","","원본 크기");
          zoom.type = "button";
          const preview = element("img");
          preview.setAttribute("src", img.getAttribute("src"));
          preview.alt = img.alt;
          dialog.append(close,zoom);
          if (fullUrl && /^https:\/\//.test(fullUrl)) {
            const source = element("a","","원본 이미지 열기");
            source.href = fullUrl; source.target = "_blank"; source.rel = "noopener noreferrer";
            dialog.append(source);
          }
          dialog.append(preview);
          zoom.addEventListener("click", () => {
            const full = preview.style.width !== "auto";
            preview.style.width = full ? "auto" : "100%";
            zoom.textContent = full ? "화면에 맞추기" : "원본 크기";
          });
          board.append(dialog);
          close.addEventListener("click", () => typeof dialog.close === "function" ? dialog.close() : dialog.remove());
          dialog.addEventListener("close", () => dialog.remove());
          if (typeof dialog.showModal === "function") dialog.showModal();
          else dialog.open = true;
        });
      }
    }
    for (const slot of root.querySelectorAll?.("[data-guide-pokemon]") ?? []) {
      const value = slot.dataset.guidePokemon;
      const id = /^\d+$/.test(value) ? Number(value) : value;
      let icon = globalThis.pokemonIcons?.icon(id);
      const fallback = data.art?.["assets/mega-sprites/"+value+"-mega.png"];
      if (!icon && fallback) {icon = element("img"); icon.src=fallback;icon.alt="";}
      if (icon) {slot.replaceChildren(icon);slot.classList.add("has-icon");}
    }
  }
  function cardNode(card, children = [], open = false) {
    const detail = element("details",card.classes || "gb-post");
    detail.id = card.id;
    detail.dataset.guideCategory = card.category;
    const heading = element("summary");
    heading.innerHTML = card.header;
    hydrate(heading);
    detail.append(heading);
    const article = element("div","gv-native-content");
    detail.append(article);
    let loaded = false;
    const load = () => {
      if (loaded || !detail.open) return;
      loaded = true;
      article.innerHTML = card.body;
      hydrate(article);
      const list = article.querySelector?.(".gb-update-list") ?? article;
      for (const child of children) list.append(cardNode(child));
      if (card.id === "guide-type-top5" && typeof nativeGuideMountAttackRanking === "function")
        nativeGuideMountAttackRanking(detail,data.statData,globalThis.pokemonIcons);
      if (card.id === "guide-type-stat-top5" && typeof nativeGuideMountStatRanking === "function")
        nativeGuideMountStatRanking(detail,data.statData,globalThis.pokemonIcons);
    };
    detail.addEventListener("toggle",load);
    if (open) {detail.open = true;load();}
    return detail;
  }
  function render() {
    for (const {key,button} of buttons) button.setAttribute("aria-pressed",String(key === category));
    const query = String(search.value ?? "").trim();
    const matches = cards.filter(card => nativeGuideMatches(card,category,query));
    posts.replaceChildren();
    if (query) {
      for (const card of matches.filter(card => !cards.some(child => child.parent === card.id))) posts.append(cardNode(card));
    } else {
      for (const card of matches.filter(card => !card.parent)) posts.append(cardNode(card,matches.filter(child => child.parent === card.id),category === "patch"));
    }
    if (!posts.children.length) posts.append(element("p","detail","검색 결과가 없어요."));
  }
  search.addEventListener("input",render);
  render();
}
