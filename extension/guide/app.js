"use strict";

const $ = (selector) => document.querySelector(selector);
function renderExpeditions(mode) {
  for (const button of document.querySelectorAll("[data-exp-mode]")) {
    button.setAttribute("aria-pressed", button.dataset.expMode === mode);
  }
  $("#exp-grid").innerHTML = expeditionPicks.map((expedition) => `<article class="exp-card ${expedition.id}">
    <div class="exp-heading">
      <span class="exp-icon" aria-hidden="true">${expedition.icon}</span>
      <div><h3>${expedition.name}</h3><p>${expedition.types}</p></div>
    </div>
    <ul>${expedition[mode].map(([name, floors]) => `<li><span>${name}</span><strong>${floors}층</strong></li>`).join("")}</ul>
  </article>`).join("");
}

$("#exp-filters").addEventListener("click", (event) => {
  const button = event.target.closest("[data-exp-mode]");
  if (button) renderExpeditions(button.dataset.expMode);
});

const formatter = new Intl.NumberFormat("ko-KR");
const xp = (value) => value === undefined ? "—" : `${formatter.format(value)}만`;

function renderFarming(goalId) {
  const goal = farmingGoals.find((item) => item.id === goalId);
  const routes = [...farmingRoutes];
  if (goalId !== "balanced") {
    routes.sort((a, b) => (b[goalId] ?? -1) - (a[goalId] ?? -1));
  }
  $("#farm-picks").innerHTML = farmingGoals.map((item) => `<button type="button" class="farm-pick" data-goal="${item.id}" aria-pressed="${item.id === goalId}">
    <span>${item.label}</span><strong>${item.route}</strong><small>${item.stat}</small>
  </button>`).join("");
  $("#farm-body").innerHTML = routes.map((item) => `<tr class="${item.name === goal.route ? "highlight" : ""}">
    <th scope="row">${item.name}</th><td>₽${item.money}만</td>
    <td>${item.approximateBattle ? "약 " : ""}${xp(item.battle)}</td><td>${xp(item.candy)}</td><td>${xp(item.total)}</td>
  </tr>`).join("");
}

$("#farm-picks").addEventListener("click", (event) => {
  const button = event.target.closest("[data-goal]");
  if (!button) return;
  renderFarming(button.dataset.goal);
  $(`[data-goal="${button.dataset.goal}"]`).focus();
});

$("#arceus-list").innerHTML = arceusTeams.map((team) => `
  <details class="arceus-row">
    <summary><span><strong>${team.name}</strong><small>${team.scope}</small></span>
    <span class="win">${team.win}% <small>승률</small></span></summary>
    <div class="arceus-team"><p>${team.team}</p>
    <dl><div><dt>시간당 승리</dt><dd>${team.wins}회</dd></div><div><dt>포획 확률 50%</dt><dd>${team.half}시간</dd></div><div><dt>포획 확률 90%</dt><dd>${team.nine}시간</dd></div></dl></div>
  </details>`).join("");

renderExpeditions("overall");
renderFarming("balanced");
