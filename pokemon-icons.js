"use strict";

(() => {
  const {forms, named, sprites} = globalThis.pokemonIconData;
  function icon(value, shiny = false) {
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
    if (!Number.isInteger(index) || index < 1 || index >= 1644) return null;
    const node = document.createElement("span");
    node.className = "pokemon-icon";
    node.setAttribute("aria-hidden", "true");
    node.style.backgroundPosition = `${-(index % 12) * 40}px ${-Math.floor(index / 12) * 30}px`;
    return node;
  }

  function label(parent, value, text, shiny = false) {
    const image = icon(value, shiny);
    if (image) parent.append(image);
    parent.append(text);
    return parent;
  }

  globalThis.pokemonIcons = {icon, label};
})();
