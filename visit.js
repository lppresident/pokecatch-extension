"use strict";

(() => {
  // GitHub Pages 정적 호스팅에서는 /api/visit 서버가 없으므로 방문 집계 요청을 건너뜁니다.
  if (/\.github\.io$/.test(location.hostname)) return;
  if (navigator.globalPrivacyControl || navigator.doNotTrack === "1") return;
  const storageKey = "pokecatch-guide-visitor";
  let visitor;
  try {
    visitor = localStorage.getItem(storageKey);
    if (!visitor) {
      visitor = crypto.randomUUID();
      localStorage.setItem(storageKey, visitor);
    }
  } catch {
    return;
  }
  void fetch("/api/visit", {
    method: "POST",
    body: visitor,
    credentials: "omit",
    keepalive: true,
  }).catch(() => {});
})();
