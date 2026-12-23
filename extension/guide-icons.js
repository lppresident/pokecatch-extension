"use strict";

(() => {
  const {icon} = globalThis.pokemonIcons;
  const art = globalThis.guideArt;
  const selectors = [
    "main section table tbody td", "main section table tbody th[scope=row]", "main section h3",
    "#mega-tiers .brief-card strong", "#brief-mega-schedule li > strong", "#brief-mega-now",
    "#brief-mega-next strong", "#expeditions li > span", "#arceus .arceus-team p",
    "#briefing .brief-card p:not(.muted):not(.brief-value)", "#pokeblocks p",
  ].join(",");
  const terrain = /번도로|번수로|챔피언로드|동굴|천관산|상록숲|영원의숲|꽃밭|프렌드사파리|사파리존|배지|자이언트홀|하드마운틴|칼로스 리그|리조트데저트|분노의 호수|보내는불산/;
  const mapTables = "#brief-honey-locations th, #farm-body th, #farming table th[scope=row], #berry-sources table th[scope=row], #mega-stones tbody td:nth-child(2), #community table td:nth-child(2)";
  const clauses = /(\s*(?:[·,/→]|또는|그리고)\s*)/;

  function decorate(part, element) {
    const text = part.trim();
    if (!text) return null;
    const name = text.replace(/\s*계열$/, "").replace(/^현재\s+/, "")
      .replace(/\s+[\d,.]+층(?:\s.*)?$/, "").replace(/\s*\([^()]+\)$/, "");
    const item = art.named(name) || art.named(name.replace(/^\((.+)\)$/, "$1"));
    if (item) return item;
    const pokemon = icon(name);
    if (pokemon) return pokemon;
    if (element.closest("#pokeblocks")) return art.pokeblock(name);
    if (element.closest("#mega-stones")) return art.weather(name);
    if (element.closest("#mega-investment")) return art.typeMark(name);
    return null;
  }
  function enrich(element) {
    if (element.closest("#locations, #brief-honey-detail, .honey-cloak, .pokemon-guide-name") ||
        element.querySelector(":scope > .mega-sprites, :scope > .pokemon-icon")) return;
    if (element.matches(mapTables) && !element.querySelector(":scope > img.guide-asset") && terrain.test(element.textContent)) {
      element.prepend(art.map(element.textContent));
    }
    for (const node of [...element.childNodes]) {
      if (node.nodeType !== Node.TEXT_NODE) continue;
      const fragment = document.createDocumentFragment();
      let decorated = false;
      for (const part of node.textContent.split(clauses)) {
        const image = decorate(part, element);
        if (image) {
          const label = document.createElement("span");
          label.className = "pokemon-guide-name";
          label.append(image, part.trimStart());
          if (part !== part.trimStart()) fragment.append(part.slice(0, part.length - part.trimStart().length));
          fragment.append(label);
          decorated = true;
        } else fragment.append(part);
      }
      if (decorated) node.replaceWith(fragment);
    }
  }
  function refresh(root) {
    if (root.matches?.(selectors)) enrich(root);
    root.querySelectorAll?.(selectors).forEach(enrich);
  }
  for (const [section, image] of Object.entries(art.sectionIcons)) {
    const heading = document.querySelector(`#${section} .section-head h2`);
    if (!heading) continue;
    heading.classList.add("guide-section-icon");
    heading.prepend(art.item(image));
  }
  const arceus = document.querySelector("#arceus .section-head h2");
  if (arceus) arceus.prepend(icon(493));
  const held = document.querySelector("#pokeblocks .section-head h2");
  if (held) held.prepend(art.pokeblock("무지개 포록"));
  const geodes = document.querySelector("#geode-expectations + p > strong");
  if (geodes) {
    geodes.replaceChildren();
    for (const [index, [key, label]] of [["common", "전체"], ["legendary", "전설"], ["mega", "지존의 원석"]].entries()) {
      if (index) geodes.append(" / ");
      const term = document.createElement("span");
      term.className = "guide-reward-key";
      term.append(art.item("geode-" + key), label);
      geodes.append(term);
    }
  }
  refresh(document);
  const observer = new MutationObserver((records) => {
    for (const record of records) {
      if (record.target.matches?.(selectors)) enrich(record.target);
      for (const item of record.addedNodes) refresh(item);
    }
  });
  for (const area of document.querySelectorAll("#briefing,#farming,#expeditions")) {
    observer.observe(area, {childList: true, subtree: true});
  }
})();
