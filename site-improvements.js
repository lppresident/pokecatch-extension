"use strict";

(() => {
  // "맨 위로" 링크: 현재 보고 있는 섹션을 유지한 채 페이지 맨 위로 스크롤
  for (const link of document.querySelectorAll("[data-to-top]")) {
    link.addEventListener("click", (event) => {
      event.preventDefault();
      const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
    });
  }

  // 모바일 가로 스크롤 메뉴에서 현재 섹션이 보이도록 가운데 정렬
  function revealCurrentNav() {
    const current = document.querySelector(".guide-nav a[aria-current='page']");
    if (current?.scrollIntoView) current.scrollIntoView({ block: "nearest", inline: "center" });
  }
  window.addEventListener("hashchange", () => requestAnimationFrame(revealCurrentNav));
  requestAnimationFrame(revealCurrentNav);
})();
