"use strict";

const inGameFeatureNames = ["recommendations", "reset", "rewards", "market", "quests"];
const inGamePreferenceKey = feature => "pokecatch-guide.in-game." + feature;
// 모험 리셋 버튼 모드: true 면 화면 전체를 덮는 반투명 버튼, 기본(미설정)은 작은 버튼.
const inGameResetFullscreenKey = "pokecatch-guide.in-game.resetFullscreen";
const disabledInGameFeatures = new Set();
const inGameEnabled = feature => !disabledInGameFeatures.has(feature);

function observeInGameResetFullscreen(storage, update) {
  let changed = false;
  storage.onChanged.addListener((changes, area) => {
    if (area !== "local" || !Object.hasOwn(changes, inGameResetFullscreenKey)) return;
    changed = true;
    update(changes[inGameResetFullscreenKey].newValue === true);
  });
  // 기본값은 꺼짐(작은 버튼)이다. 기존 사용자의 화면을 갑자기 전체 화면 버튼으로 덮지 않는다.
  void storage.local.get([inGameResetFullscreenKey]).then(entries => {
    if (!changed) update(entries[inGameResetFullscreenKey] === true);
  }).catch(() => {});
}

function observeInGamePreferences(storage, update) {
  const features = new Map(inGameFeatureNames.map(feature => [inGamePreferenceKey(feature), feature]));
  const changed = new Set();
  storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    for (const [key, feature] of features) {
      if (!Object.hasOwn(changes, key)) continue;
      changed.add(key);
      update(feature, changes[key].newValue !== false);
    }
  });
  void storage.local.get([...features.keys()]).then(entries => {
    for (const [key, feature] of features) {
      if (!changed.has(key)) update(feature, entries[key] !== false);
    }
  }).catch(() => {});
}

function bindInGamePreferences(doc, storage) {
  const toggles = new Map([...doc.querySelectorAll("[data-in-game]")].map(toggle => [toggle.dataset.inGame, toggle]));
  observeInGamePreferences(storage, (feature, enabled) => {
    const toggle = toggles.get(feature);
    if (toggle) toggle.checked = enabled;
  });
  for (const [feature, toggle] of toggles) {
    toggle.addEventListener("change", async () => {
      const value = toggle.checked;
      try { await storage.local.set({[inGamePreferenceKey(feature)]: value}); }
      catch { if (toggle.checked === value) toggle.checked = !value; }
    });
  }
  const modeToggles = [...doc.querySelectorAll("[data-in-game-mode=\"resetFullscreen\"]")];
  observeInGameResetFullscreen(storage, enabled => {
    for (const toggle of modeToggles) toggle.checked = enabled;
  });
  for (const toggle of modeToggles) {
    toggle.addEventListener("change", async () => {
      const value = toggle.checked === true;
      try { await storage.local.set({[inGameResetFullscreenKey]: value}); }
      catch { if (toggle.checked === value) toggle.checked = !value; }
    });
  }
}

function watchInGamePreferences(doc, storage) {
  const style = doc.createElement("style");
  style.textContent = "[data-pkc-off-reset] #pkc-adventure-reset { display:none!important }";
  doc.head.append(style);
  observeInGamePreferences(storage, (feature, enabled) => {
    const changed = enabled !== inGameEnabled(feature);
    if (enabled) disabledInGameFeatures.delete(feature);
    else disabledInGameFeatures.add(feature);
    doc.documentElement.toggleAttribute("data-pkc-off-" + feature.toLowerCase(), !enabled);
    if (changed) doc.dispatchEvent(new Event("pkc-in-game-preferences"));
  });
  // 전체 화면 반투명 모드는 별도 속성으로 켠다. reset 이 꺼지면 위 [data-pkc-off-reset] 규칙
  // (display:none!important)이 모드와 무관하게 버튼을 숨긴다.
  observeInGameResetFullscreen(storage, enabled => {
    doc.documentElement.toggleAttribute("data-pkc-reset-fullscreen", enabled);
  });
}

let gameContextSettings;
const contextSettingsControls = [];

function closeContextSettings() {
  for (const control of contextSettingsControls) control.close();
}

function mountInGameSettings(doc) {
  const get = id => doc.getElementById(id);
  const byFeature = feature => doc.querySelector('[data-in-game="' + feature + '"]')?.closest("label");
  const byMode = mode => doc.querySelector('[data-in-game-mode="' + mode + '"]')?.closest("label");
  const byInfo = feature => doc.querySelector('[data-supplemental="' + feature + '"]')?.closest("label");
  const group = title => {
    const panel = doc.createElement("div");
    panel.className = "supplemental-settings guide-inline-settings";
    const heading = doc.createElement("p");
    heading.className = "context-settings-label";
    heading.textContent = title;
    panel.append(heading);
    return panel;
  };
  const put = (panel, ...labels) => {
    for (const label of labels.filter(Boolean)) panel.append(label);
  };
  function control(panel, id, title) {
    panel.id = id;
    panel.classList.add("context-settings-panel");
    panel.hidden = true;
    const button = doc.createElement("button");
    button.type = "button";
    button.className = "context-settings-button";
    button.textContent = "⚙ 설정";
    button.setAttribute("aria-label", title);
    button.setAttribute("aria-controls", id);
    button.setAttribute("aria-expanded", "false");
    const setOpen = open => {
      button.setAttribute("aria-expanded", String(open));
      panel.hidden = !open;
    };
    const entry = {button, panel, close: () => setOpen(false), open: () => { closeContextSettings(); setOpen(true); }};
    button.addEventListener("click", () => {
      const open = panel.hidden;
      closeContextSettings();
      setOpen(open);
    });
    contextSettingsControls.push(entry);
    return entry;
  }
  function headingButton(heading, button) {
    const row = doc.createElement("div");
    row.className = "context-heading-row";
    heading.before(row);
    row.append(heading, button);
    return row;
  }

  const trade = get("shiny-trade-settings");
  // Existing control IDs and listeners stay intact; only the wrapper changes.
  const tradePanel = doc.createElement("div");
  tradePanel.className = "supplemental-settings";
  for (const node of [...trade.children]) if (node.tagName !== "SUMMARY") tradePanel.append(node);
  trade.replaceWith(tradePanel);
  put(tradePanel, byFeature("market"));
  const tradeControl = control(tradePanel, "shiny-trade-settings", "교환 설정");
  headingButton(get("shiny-trade-title"), tradeControl.button);

  const dex = group("게임 도감 표시");
  put(dex, byInfo("dexStatus"));
  const dexControl = control(dex, "dex-context-settings", "내 도감 설정");
  dexControl.button.id = "dex-context-settings-button";
  get("dex-query").parentElement.append(dexControl.button);
  get("dex-list").prepend(dex);

  const panels = {
    farm: group("게임 화면 표시"),
    expedition: group("지하통로 표시"),
    battle: group("게임 화면 표시"),
  };
  put(panels.farm, byFeature("reset"), byMode("resetFullscreen"), byFeature("quests"));
  put(panels.expedition, byFeature("rewards"), byInfo("expedition"), get("exp-exclude-settings"));
  const battleLabels = [byFeature("recommendations")].filter(Boolean);
  put(panels.battle, ...battleLabels);
  const settingsPanel = doc.createElement("div");
  settingsPanel.append(...Object.values(panels));
  const simulationControl = control(settingsPanel, "simulation-context-settings", "현재 화면 설정");
  const row = headingButton(get("mode-heading"), simulationControl.button);
  row.after(settingsPanel);
  get("exp-exclude-shortcut")?.addEventListener("click", () => {
    simulationControl.open();
    get("exp-exclude-settings")?.scrollIntoView?.({block:"nearest"});
  });
  gameContextSettings = {panels, battleLabels, control: simulationControl, mode: null};
  for (const section of doc.querySelectorAll("#guide-settings details, .pkc-mobile-settings details")) {
    if (!section.querySelector("input, select")) section.remove();
  }
  updateInGameSettingsForMode(null);
}

function updateInGameSettingsForMode(mode, supportedModes = []) {
  if (!gameContextSettings) return;
  const {panels, battleLabels, control} = gameContextSettings;
  const battle = Boolean(mode && mode !== "farm" && supportedModes.includes(mode));
  panels.farm.hidden = mode !== "farm";
  panels.expedition.hidden = mode !== "expedition";
  panels.battle.hidden = !battle || mode === "expedition";
  const displaySettings = mode === "expedition" ? panels.expedition : panels.battle;
  for (const label of battleLabels) {
    if (label.parentNode !== displaySettings) displaySettings.append(label);
  }
  if (control) {
    const supported = mode === "farm" || mode === "expedition" || battle;
    control.button.hidden = !supported;
    if (!supported || gameContextSettings.mode !== mode) control.close();
    gameContextSettings.mode = mode;
  }
}
