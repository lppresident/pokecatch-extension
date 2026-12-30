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

// 탭별 딥링크(경로 주소). 저장소 루트의 <슬러그>/index.html 스텁이 ../#<해시> 로 보낸다.
// 해시 주소(#briefing 등)는 그대로 동작하고, 공유할 정식 주소는 경로 쪽을 쓴다.
const tabDeepLinks = {
  briefing: { slug: "briefing", label: "오늘 브리핑" },
  locations: { slug: "locations", label: "맵·포켓몬 찾기" },
  "mega-tiers": { slug: "mega-tiers", label: "메가·전설" },
  "type-rankings": { slug: "rankings", label: "18타입 랭킹" },
  guides: { slug: "guides", label: "공략 게시판" },
  extension: { slug: "download", label: "확장 다운로드" },
};

function setCurrent(links, id) {
  for (const link of links) {
    if (link.hash === "#" + id) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
}

function tabDeepLinkUrl(sectionId) {
  const entry = tabDeepLinks[sectionId];
  if (!entry) return null;
  const relative = entry.slug + "/";
  try {
    return new URL(relative, document.baseURI || location.href).href;
  } catch {
    return location.origin + location.pathname.replace(/[^/]*$/, "") + relative;
  }
}

function legacyTabCopy(text) {
  let area;
  try {
    area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.append(area);
    area.select();
    const ok = typeof document.execCommand === "function" && document.execCommand("copy");
    return Boolean(ok);
  } catch {
    return false;
  } finally {
    area?.remove();
  }
}

async function copyTabUrlText(text) {
  try {
    const clipboard = globalThis.navigator?.clipboard;
    if (typeof clipboard?.writeText === "function") {
      await clipboard.writeText(text);
      return true;
    }
  } catch {
    // Clipboard permission failures also use the in-page fallback.
  }
  return legacyTabCopy(text);
}

// 섹션 헤더 오른쪽의 작은 '링크 복사' 버튼 — 지금 탭의 경로 주소(예: …/rankings/)를 복사한다.
// 클립보드가 막혀 있으면 예전 복사 방식 → 그래도 안 되면 주소를 띄워 직접 복사하게 한다.
function addTabLinkCopyButtons() {
  for (const section of guideSections) {
    const entry = tabDeepLinks[section.id];
    if (!entry) continue;
    const head = section.querySelector(".section-head");
    if (!head || head.querySelector(`[data-tab-link-copy="${section.id}"]`)) continue;
    const url = tabDeepLinkUrl(section.id);
    if (!url) continue;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "section-link-copy";
    button.dataset.tabLinkCopy = section.id;
    button.dataset.tabUrl = url;
    button.setAttribute("aria-label", `${entry.label} 탭 주소 복사`);
    button.title = "이 탭 주소 복사";
    button.textContent = "링크 복사";
    let reset = 0;
    button.addEventListener("click", async () => {
      const ok = await copyTabUrlText(url);
      button.dataset.state = ok ? "copied" : "failed";
      button.textContent = ok ? "주소 복사됨 ✓" : "복사 실패";
      clearTimeout(reset);
      reset = setTimeout(() => {
        button.textContent = "링크 복사";
        delete button.dataset.state;
      }, 1800);
      if (!ok && typeof window.prompt === "function") {
        try { window.prompt("이 주소를 복사하세요", url); } catch {}
      }
    });
    // 날짜·버전 배지처럼 이미 오른쪽에 붙는 요소가 있으면 그 바로 앞에, 없으면 맨 뒤에 둔다.
    if (head.children.length > 1) head.insertBefore(button, head.lastElementChild);
    else head.append(button);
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

  // 해시 없는 루트로 들어오면 지금 보이는 탭(#briefing)의 해시를 주소창에 남긴다.
  // replaceState라 history 항목을 새로 만들지 않고 hashchange도 일으키지 않는다.
  if (!location.hash && section) {
    try {
      globalThis.history?.replaceState?.(null, "", "#" + section.id);
    } catch {
      // 주소를 바꿀 수 없어도 화면 전환은 그대로 진행한다.
    }
  }

  if (target && target !== section && target !== subsection && section.contains(target)) {
    if (target instanceof HTMLDetailsElement) target.open = true;
    target.scrollIntoView({ behavior: "instant", block: "start" });
  } else {
    window.scrollTo({ top: 0, behavior: "instant" });
  }
}

window.addEventListener("hashchange", showGuideSection);
showGuideSection();
addTabLinkCopyButtons();
// 공략·패치노트 카드는 content/guide-board.json 에서 런타임에 렌더된다(guide-content.js).
// 첫 실행 때는 아직 카드가 없어 #guide-… 해시를 못 찾으므로, 렌더가 끝나면 다시 라우팅한다.
window.addEventListener("pokecatch-guide-content-ready", showGuideSection);
