"use strict";

(() => {
  const base = new URL("./assets/item-icons/", document.currentScript.src);
  const itemNames = {
    "오랭열매": "berry-oran", "복슝열매": "berry-pecha", "자뭉열매": "berry-sitrus",
    "버치열매": "cheri-berry", "금색라즈열매": "golden-razz-berry", "황금 라즈열매": "golden-razz-berry",
    "라즈열매": "razz-berry", "블리열매": "bluk-berry", "나나열매": "nanab-berry",
    "의문열매": "enigma-berry", "랑사열매": "lansat-berry", "파인열매": "pinap-berry",
    "스타열매": "starf-berry", "루베열매": "belue-berry", "애터열매": "rowap-berry",
    "유석열매": "pomeg-berry", "경험사탕특대": "exp-candy-big", "경험사탕XL": "exp-candy-xl",
    "경험사탕M": "exp-candy-m", "경험사탕S": "exp-candy-s", "이상한사탕": "rare-candy",
    "몬스터볼": "poke-ball", "하이퍼볼": "ultra-ball", "마스터볼": "master-ball",
    "각성의돌": "dawn-stone", "빛의돌": "shiny-stone", "어둠의돌": "dusk-stone",
    "태양의돌": "sun-stone", "달의돌": "moon-stone", "물의돌": "water-stone",
    "불꽃의돌": "fire-stone", "천둥의돌": "thunder-stone", "리프의돌": "leaf-stone", "동글동글돌": "oval-stone",
  };
  const itemKeys = new Set(Object.values(itemNames));
  const trims = {"하트컷": 67601, "스타컷": 67602, "다이아컷": 67603, "레이디컷": 67604,
    "마담컷": 67605, "젠틀컷": 67606, "퀸컷": 67607, "가부키컷": 67608, "킹덤컷": 67609};
  const colors = {"빨강": "#f25961", "노랑": "#fbd25f", "파랑": "#5db4ff", "초록": "#64c684", "분홍": "#ef81b9",
    "빨간 포록": "#f25961", "노란 포록": "#fbd25f", "파란 포록": "#5db4ff", "초록 포록": "#64c684",
    "분홍 포록": "#ef81b9", "무지개 포록": "linear-gradient(135deg,#fb6864,#fbd25f,#58c3de,#b080f0)"};
  const typeColors = {"노말":"#9f9c89","불꽃":"#ec7845","물":"#6098ec","전기":"#f9cf54","풀":"#76b95b",
    "얼음":"#80c7ce","격투":"#d26975","독":"#ac68bb","땅":"#d9b370","비행":"#a590df","에스퍼":"#e66ca3",
    "벌레":"#9ba83d","바위":"#b3a465","고스트":"#8a72ae","드래곤":"#8367e3","악":"#83756e","강철":"#a8aec6","페어리":"#e6a2c8"};
  const weatherMarks = {"쾌청":"☀️","비":"🌧️","뇌우":"⛈️","안개":"🌫️","눈":"❄️","눈보라":"🌨️","돌풍":"💨","밤":"🌙","오전·낮":"☀️"};
  function typeMark(name) {
    if (!Object.hasOwn(typeColors, name)) return null;
    const dot = document.createElement("span");
    dot.className = "type-dot";
    dot.style.setProperty("--type-color", typeColors[name]);
    dot.setAttribute("aria-hidden", "true");
    return dot;
  }
  function weather(name) {
    if (!Object.hasOwn(weatherMarks, name)) return null;
    const icon = document.createElement("span");
    icon.className = "weather-mark";
    icon.setAttribute("aria-hidden", "true");
    icon.textContent = weatherMarks[name] + " ";
    return icon;
  }
  const sectionIcons = {
    "locations": "town-map", "briefing": "vs-recorder", "mega-tiers": "mega-symbol",
    "expeditions": "explorer-kit", "farming": "coin-case", "kalos-league": "medal-gold",
    "community": "starf-berry", "extension": "vs-recorder", "sources": "town-map",
  };
  function item(key) {
    const img = document.createElement("img");
    img.className = "guide-asset";
    img.src = new URL(key + ".png", base).href;
    img.alt = "";
    img.width = 24;
    img.height = 24;
    img.loading = "lazy";
    return img;
  }
  function reward(key) {
    return itemKeys.has(key) ? item(key) : null;
  }
  function named(value) {
    return Object.hasOwn(itemNames, value) ? item(itemNames[value])
      : Object.hasOwn(trims, value) ? globalThis.pokemonIcons.icon(trims[value]) : null;
  }
  function pokeblock(value) {
    if (!Object.hasOwn(colors, value)) return null;
    const pixel = document.createElement("span");
    pixel.className = "pokeblock-swatch";
    pixel.style.background = colors[value];
    pixel.setAttribute("aria-hidden", "true");
    return pixel;
  }
  function map(place) {
    if (/사파리|번도로|풀숲|광장|꽃밭|영원의숲|상록숲/.test(place)) return item("tallgrass-icon");
    if (/포켓몬센터|센터/.test(place)) return item("pokecenter");
    if (/상점|백화점|마트/.test(place)) return item("pokemart");
    if (/동굴|터널|지하|천관산|챔피언로드/.test(place)) return item("explorer-kit");
    return item("town-map");
  }
  globalThis.guideArt = {item, reward, named, pokeblock, map, typeMark, weather, sectionIcons};
})();
