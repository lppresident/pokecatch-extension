"use strict";

try {
  for (const key of ["pokecatch-trade-owner", "pokecatch-trade-nickname", "pokecatch-trade-draft"]) {
    localStorage.removeItem(key);
  }
} catch {
  // The guide also works when browser storage is unavailable.
}

const guideSections = [...document.querySelectorAll("main > section[id]")];
const guideLinks = [...document.querySelectorAll(".guide-nav a")];
const collection = document.getElementById("guides");
const collectionSections = [...(collection?.querySelectorAll("section[id]") ?? [])];
const collectionLinks = [...(collection?.querySelectorAll(".guide-subnav a") ?? [])];

function setCurrent(links, id) {
  for (const link of links) {
    if (link.hash === "#" + id) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
}

function showGuideSection() {
  const target = document.getElementById(location.hash.slice(1));
  const section = target?.closest("main > section[id]") || document.getElementById("briefing");
  const subsection = collectionSections.find((panel) => panel.contains(target));

  for (const panel of guideSections) panel.hidden = panel !== section;
  setCurrent(guideLinks, section.id);
  for (const panel of collectionSections) panel.hidden = panel !== subsection;
  setCurrent(collectionLinks, subsection?.id);
  const guideBoard = collection?.querySelector("[data-guide-board]");
  if (guideBoard) guideBoard.hidden = Boolean(subsection);
  const topics = collection?.querySelector(".gb-legacy");
  if (topics) topics.hidden = Boolean(subsection);
  const subnav = collection?.querySelector(".guide-subnav");
  if (subnav) subnav.hidden = !subsection;

  if (target && target !== section && target !== subsection && section.contains(target)) {
    if (target instanceof HTMLDetailsElement) target.open = true;
    target.scrollIntoView({ behavior: "instant", block: "start" });
  } else {
    window.scrollTo({ top: 0, behavior: "instant" });
  }
}

window.addEventListener("hashchange", showGuideSection);
showGuideSection();
// 공략·패치노트 카드는 content/guide-board.json 에서 런타임에 렌더된다(guide-content.js).
// 첫 실행 때는 아직 카드가 없어 #guide-… 해시를 못 찾으므로, 렌더가 끝나면 다시 라우팅한다.
window.addEventListener("pokecatch-guide-content-ready", showGuideSection);
