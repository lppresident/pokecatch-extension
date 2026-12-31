"use strict";

(() => {
  const {forms, named, sprites} = globalThis.pokemonIconData;
  // v0.6.40 아르세우스 18폼: 노말(493)은 시트 아이콘을 쓰고, 플레이트 17폼(49301~49317)은
  // 시트에 폼별 그림이 없어 실게임 스프라이트(assets/pokemon/[shiny/]{id}.png?i=2012)를 그대로 쓴다.
  const ARCEUS_PLATE_FIRST = 49301;
  const ARCEUS_PLATE_LAST = 49317;
  const ARCEUS_SPRITE_REV = "?i=2012";
  const ARCEUS_SHEET_INDEX = 493;
  const ARCEUS_PLATE_NAMES = {
    "불꽃": 49301, "물": 49302, "풀": 49303, "전기": 49304, "얼음": 49305, "격투": 49306,
    "독": 49307, "땅": 49308, "비행": 49309, "에스퍼": 49310, "벌레": 49311, "바위": 49312,
    "고스트": 49313, "드래곤": 49314, "악": 49315, "강철": 49316, "페어리": 49317,
  };

  function arceusPlateId(value) {
    if (Number.isSafeInteger(value)) {
      return value >= ARCEUS_PLATE_FIRST && value <= ARCEUS_PLATE_LAST ? value : 0;
    }
    if (typeof value !== "string") return 0;
    const key = value.trim().replace(/^✦\s*/, "");
    if (/^493(?:0[1-9]|1[0-7])$/.test(key)) return Number(key);
    const match = key.match(/^아르세우스\s*\(\s*([^()]+?)\s*\)$/);
    return match ? ARCEUS_PLATE_NAMES[match[1]] ?? 0 : 0;
  }

  function sheetIcon(index) {
    if (!Number.isInteger(index) || index < 1 || index >= 1644) return null;
    const node = document.createElement("span");
    node.className = "pokemon-icon";
    node.setAttribute("aria-hidden", "true");
    node.style.backgroundPosition = `${-(index % 12) * 40}px ${-Math.floor(index / 12) * 30}px`;
    return node;
  }

  function arceusPlateIcon(id, shiny) {
    const image = document.createElement("img");
    image.className = "pokemon-icon-form";
    image.alt = "";
    image.width = 40;
    image.height = 30;
    image.loading = "lazy";
    image.decoding = "async";
    image.referrerPolicy = "no-referrer";
    image.addEventListener("error", () => {
      // 실게임 스프라이트를 받지 못하면 기존 노말 아르세우스 시트 아이콘으로 폴백한다.
      const fallback = sheetIcon(ARCEUS_SHEET_INDEX);
      if (fallback) image.replaceWith(fallback);
    }, {once: true});
    image.src = `https://pokecatch-online.app/assets/pokemon/${shiny ? "shiny/" : ""}${id}.png${ARCEUS_SPRITE_REV}`;
    return image;
  }

  function icon(value, shiny = false) {
    const plate = arceusPlateId(value);
    if (plate) return arceusPlateIcon(plate, shiny);
    if (shiny && Number.isSafeInteger(value) && value > 0) {
      const image = document.createElement("img");
      image.className = "pokemon-icon-shiny";
      image.alt = "";
      image.width = 40;
      image.height = 30;
      image.loading = "lazy";
      image.decoding = "async";
      image.referrerPolicy = "no-referrer";
      image.addEventListener("error", () => {
        const marker = document.createElement("span");
        marker.className = "pokemon-icon-shiny";
        marker.setAttribute("aria-hidden", "true");
        marker.textContent = "✦";
        image.replaceWith(marker);
      }, {once: true});
      image.src = `https://pokecatch-online.app/assets/pokemon/shiny/${value}.png`;
      return image;
    }
    const key = typeof value === "string" ? value.trim() : value;
    if (typeof key === "string" && sprites?.[key]) {
      const image = document.createElement("img");
      image.alt = "";
      image.loading = "lazy";
      image.decoding = "async";
      image.src = sprites[key];
      return image;
    }
    const name = typeof key === "string" ? key.replace(/^✦\s*/, "").replace(/\s*\(.+\)$/, "") : "";
    const index = typeof key === "number" ? forms[key] ?? (key <= 1025 ? key : null) : named[key] ?? named[name];
    return sheetIcon(index);
  }

  function label(parent, value, text, shiny = false) {
    const image = icon(value, shiny);
    if (image) parent.append(image);
    parent.append(text);
    return parent;
  }

  globalThis.pokemonIcons = {icon, label};
})();
