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

function mountNativeGuide(host, data = nativeGuideData) {
  if (!host || host.dataset.guidesWebview === "native") return;
  host.dataset.guidesWebview = "native";
  const element = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  };
  const board = element("div","gv-native");
  const toolbar = element("div","gv-native-tools");
  const search = element("input","gv-native-search");
  search.type = "search";
  search.placeholder = "공략 검색";
  search.setAttribute("aria-label","공략 검색");
  toolbar.append(search);
  const filters = element("div","gv-native-filters");
  let category = "all";
  const posts = element("div","gv-native-posts");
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
  board.append(toolbar,posts);
  host.append(board);
  const cards = data.cards ?? [];
  function cardNode(card, children = [], open = false) {
    const detail = element("details","gv-native-card");
    const heading = element("summary","gv-native-summary");
    heading.append(element("strong","",card.title));
    if (card.summary) heading.append(element("small","",card.summary));
    detail.append(heading);
    const article = element("div","gv-native-content");
    detail.append(article);
    let loaded = false;
    const load = () => {
      if (loaded || !detail.open) return;
      loaded = true;
      // body is generated from our site's content via a strict allowlist at build time.
      article.innerHTML = card.body;
      for (const child of children) article.append(cardNode(child));
    };
    detail.addEventListener("toggle",load);
    if (open) {detail.open = true;load();}
    return detail;
  }
  function render() {
    for (const {key,button} of buttons) button.setAttribute("aria-pressed",String(key === category));
    const query = search.value.trim();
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
