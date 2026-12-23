"use strict";

(() => {
  const {formBase, noShiny, family} = dexSpeciesData;
  const regions = [
    ["kanto", "관동", 151], ["johto", "성도", 251], ["hoenn", "호연", 386],
    ["sinnoh", "신오", 493], ["unova", "하나", 649], ["kalos", "칼로스", 721],
  ];
  const shinyUnavailable = new Set(noShiny);
  const baseOf = (id) => formBase[id] ?? id;
  const familyOf = (id) => family[baseOf(id)] ?? baseOf(id);
  function regionOf(id) {
    const base = baseOf(id);
    return regions.find(([, , max]) => base <= max)?.[0];
  }
  function fillRegions(select, maxId = 721) {
    for (const [key, name, last] of regions) {
      if (last > maxId) break;
      const item = document.createElement("option");
      item.value = key;
      item.textContent = name;
      select.append(item);
    }
  }
  globalThis.pokecatchDexFilters = {rarity: shinyTradeData.rarity, baseOf, familyOf, regionOf, fillRegions, shinyUnavailable};
})();
