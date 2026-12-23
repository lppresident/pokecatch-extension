"use strict";

function showGuideView(view) {
  if (typeof closeContextSettings === "function") closeContextSettings();
  const byId = id => document.getElementById(id);
  const dexOpen = view === "dex" || view === "trade";
  if (!dexOpen) {
    byId("dex-view").hidden = true;
    byId("open-dex-view").setAttribute("aria-expanded", "false");
    byId("open-trade-view").setAttribute("aria-expanded", "false");
  }
  if (view !== "meter") closeFarmMeter();
  byId("main").toggleAttribute("data-guide-drawer", dexOpen || view === "meter");
  if (view !== "legends" && mode === "legends" && game) {
    mode = game.screen?.mode;
    render();
  }
}
