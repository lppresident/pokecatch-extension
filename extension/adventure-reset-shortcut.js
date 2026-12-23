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
