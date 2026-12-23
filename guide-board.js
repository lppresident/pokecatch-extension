"use strict";

(() => {
  const board = document.querySelector("[data-guide-board]");
  if (!board) return;

  const posts = [...board.querySelectorAll("[data-guide-category]")];
  const filters = [...board.querySelectorAll("[data-guide-filter]")];

  function applyFilter(category) {
    const showingUpdates = category === "patch";
    board.querySelector(".gb-feature").hidden = showingUpdates;
    board.querySelector(".gb-week").hidden = !showingUpdates;
    const topics = board.parentElement.querySelector(".gb-legacy");
    if (topics) topics.classList.toggle("gb-hidden-for-updates", showingUpdates);
    for (const post of posts) {
      const group = post.dataset.guideCategory;
      post.hidden = category !== "all" && group !== category;
    }
    for (const filter of filters) {
      filter.setAttribute("aria-pressed", String(filter.dataset.guideFilter === category));
    }
  }

  function revealLinkedPost() {
    const post = posts.find((item) => "#" + item.id === location.hash);
    if (!post) return;
    if (post.hidden) applyFilter(post.dataset.guideCategory);
    post.open = true;
    post.scrollIntoView({block: "start"});
  }

  for (const filter of filters) {
    filter.addEventListener("click", () => applyFilter(filter.dataset.guideFilter));
  }
  board.querySelector(".gb-filters").hidden = false;

  board.querySelector(".gb-feature").addEventListener("click", () => {
    if (location.hash === "#guide-raid-tiers") revealLinkedPost();
  });

  for (const slot of board.querySelectorAll("[data-guide-pokemon]")) {
    const value = slot.dataset.guidePokemon;
    const id = Number(value);
    if (Number.isInteger(id)) {
      const icon = globalThis.pokemonIcons?.icon(id);
      if (icon) slot.append(icon);
    } else {
      const image = new Image(40, 36);
      image.alt = "";
      image.loading = "lazy";
      image.src = "assets/mega-sprites/" + value + "-mega.png";
      slot.append(image);
    }
  }

  window.addEventListener("hashchange", revealLinkedPost);
  revealLinkedPost();
})();
