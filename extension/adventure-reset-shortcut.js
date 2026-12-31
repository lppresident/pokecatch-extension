"use strict";

function mountAdventureResetShortcut(doc) {
  if (doc.getElementById("pkc-adventure-reset")) return;
  const view = doc.defaultView;
  const chapterName = "#screen-adventure.active #chapter-btn:enabled .ac-nm";
  const blockers = "#modal-root.open, #pokecatch-safari-guide[data-pkc-panel-open]";
  const nativeRestart = '.pg-info button.mp-restart[data-restart]:enabled:not([aria-disabled="true"])';
  const selectedChapter = ".mp-list button.mp-row.sel[data-ch]:enabled";
  const style = doc.createElement("style");
  style.textContent = `
    #pkc-adventure-reset {
      --reset-offset: max(10px, env(safe-area-inset-bottom, 0px));
      position: fixed; z-index: 41;
      right: max(10px, env(safe-area-inset-right, 0px));
      bottom: var(--reset-offset);
      display: none; align-items: center;
      min-height: 32px; padding: 4px 9px;
      border: 1px solid #567294; border-radius: 8px;
      background: #182438; color: #edf6ff;
      font: 650 12px/1.25 system-ui, sans-serif;
      cursor: pointer; touch-action: manipulation;
    }
    :root:has(${chapterName}):not(:has(${blockers})) #pkc-adventure-reset { display: inline-flex; }
    :root:has(#pokecatch-safari-guide) #pkc-adventure-reset {
      --reset-offset: calc(max(10px, env(safe-area-inset-bottom, 0px)) + 62px);
      min-height: 40px;
    }
    @media (max-width: 640px) {
      #pkc-adventure-reset {
        --reset-offset: calc(max(10px, env(safe-area-inset-bottom, 0px)) + 62px);
        min-height: 40px;
      }
    }
    :root[data-pokecatch-guide-dock] #pkc-adventure-reset {
      right:calc(var(--pkc-dock-space, 0px) + max(10px, env(safe-area-inset-right, 0px)));
    }
    /* 전체 화면 반투명 모드 — in-game-preferences.js 가 설정 시 <html data-pkc-reset-fullscreen> 를 켠다.
       - 배경·테두리 모두 반투명, backdrop-filter 없음 → 뒤의 전투·포켓몬 화면이 그대로 보인다.
       - z-index 46: 게임 콘텐츠(뉴스 바 44 포함)를 덮고 모달(50)·토스트(60) 아래다.
         꼭 눌러야 하는 상단 바(45)·좌측/하단 내비(40·기본 z 없음)는 아래 규칙으로 47 로 올린다.
       - Safari 가이드 축소 메뉴 런처(.pkc-mobile-dock 2147483647), 크롬 도킹 패널(:host 2147483647)은
         그대로 최상위라 화면 전체를 덮어도 설정(축소 메뉴) 열기가 항상 가능하다.
       - 사이드 독이 열려 있으면(--pkc-dock-space) 독 영역은 덮지 않는다. */
    :root[data-pkc-reset-fullscreen] #pkc-adventure-reset {
      z-index: 46; inset: 0;
      min-height: 0; padding: 0;
      justify-content: center; align-items: center;
      border: 1px dashed rgba(128, 210, 255, 0.35); border-radius: 0;
      background: rgba(24, 36, 56, 0.12); color: rgba(237, 246, 255, 0.8);
      font: 700 clamp(18px, 4vw, 26px)/1.25 system-ui, sans-serif;
      letter-spacing: .08em; text-shadow: 0 2px 10px rgba(0, 0, 0, .6);
      -webkit-tap-highlight-color: transparent;
    }
    :root[data-pokecatch-guide-dock][data-pkc-reset-fullscreen] #pkc-adventure-reset {
      right: var(--pkc-dock-space, 0px);
    }
    /* 전체 화면 버튼이 보이는 모험 화면에서만 내비 크롬을 리셋 버튼(46) 위로 올린다.
       - .topbar(45) → 47, 데스크톱 좌측 #side(sticky, 기본 z 없음)·모바일 고정 #tabs.side-nav(40) → 47.
       - 모달(50)·토스트(60)·맵 오버레이(.mvd-root 48) 아래라는 원래 순서는 유지된다. */
    :root[data-pkc-reset-fullscreen]:has(#screen-adventure.active #chapter-btn:enabled .ac-nm) :is(.topbar, #side, .side-nav, .tabs) {
      z-index: 47;
    }
    :root[data-pkc-reset-fullscreen] #pkc-adventure-reset:active {
      background: rgba(24, 36, 56, 0.2);
    }
    #pkc-adventure-reset:focus-visible {
      outline: 2px solid #80d2ff; outline-offset: 2px;
    }
  `;
  doc.head.append(style);

  const shortcut = doc.createElement("button");
  shortcut.id = "pkc-adventure-reset";
  shortcut.type = "button";
  shortcut.textContent = "모험 리셋";
  shortcut.title = "현재 챕터를 처음부터 다시 시작";

  function attach() {
    const adventure = doc.getElementById("screen-adventure");
    if (!adventure) return false;
    if (!doc.getElementById(shortcut.id)) adventure.append(shortcut);
    return true;
  }

  if (!attach()) {
    const observer = new MutationObserver(() => {
      if (attach()) observer.disconnect();
    });
    observer.observe(doc.body, {subtree: true, childList: true});
  }

  const visible = (button) => button?.getClientRects().length && view.getComputedStyle(button).visibility === "visible";
  let resetting = false;
  shortcut.addEventListener("click", async event => {
    event.stopPropagation();
    const chapter = doc.querySelector(chapterName)?.closest("#chapter-btn");
    if (resetting || !chapter || doc.querySelector(blockers)) return;
    const openMap = visible(chapter) ? chapter : doc.querySelector("#side-chapter:enabled");
    if (!visible(openMap)) return;

    resetting = true;
    try {
      openMap.click();
      const map = doc.querySelector("#screen-map.active");
      const restart = map?.querySelector(nativeRestart);
      const selected = map?.querySelector(selectedChapter);
      if (!restart || !selected || doc.querySelector(blockers)) return;
      const restartChapter = restart.dataset.restart;
      const currentChapter = selected.dataset.ch;
      if (!visible(restart) && visible(selected)) selected.click();

      const deadline = view.performance.now() + 900;
      let scrolled;
      while (view.performance.now() < deadline) {
        await new Promise(resolve => view.requestAnimationFrame(resolve));
        if (doc.hidden || view.performance.now() >= deadline || !map.isConnected || !map.classList.contains("active") ||
            doc.querySelector(blockers) || map.querySelector(selectedChapter)?.dataset.ch !== currentChapter) return;
        const target = map.querySelector(nativeRestart);
        if (!target || target.dataset.restart !== restartChapter) return;
        if (!visible(target)) continue;
        if (target.closest(".pg-info").getAnimations?.().some(animation => animation.playState === "running")) continue;
        if (scrolled !== target) {
          target.scrollIntoView({block: "center", inline: "nearest", behavior: "instant"});
          scrolled = target;
        }
        const rect = target.getBoundingClientRect();
        const hit = doc.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
        if (hit && target.contains(hit)) {
          target.click();
          return;
        }
      }
    } finally {
      resetting = false;
    }
  });
}
