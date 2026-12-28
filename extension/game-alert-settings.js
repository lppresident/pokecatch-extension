"use strict";
function bindGameAlertSettings(doc) {
  const toggles = [...doc.querySelectorAll("[data-game-alert]")];
  if (!toggles.length) return;
  const status = doc.getElementById("game-alert-status");
  const apply = value => {
    const prefs = gameAlertPrefs(value);
    for (const toggle of toggles) toggle.checked = prefs[toggle.dataset.gameAlert];
  };
  let writes = Promise.resolve(), revision = 0;
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && Object.hasOwn(changes, gameAlertPrefsKey)) {
      revision++;
      apply(changes[gameAlertPrefsKey].newValue);
    }
  });
  chrome.storage.local.get(gameAlertPrefsKey).then(data => {
    if (!revision) apply(data[gameAlertPrefsKey]);
  }).catch(() => {status.textContent = "알림 설정을 읽지 못했어요.";});
  for (const toggle of toggles) toggle.addEventListener("change", () => {
    const kind = toggle.dataset.gameAlert, checked = toggle.checked;
    writes = writes.catch(() => {}).then(async () => {
      const row = await chrome.storage.local.get(gameAlertPrefsKey);
      const prefs = gameAlertPrefs(row[gameAlertPrefsKey]);
      prefs[kind] = checked;
      await chrome.storage.local.set({[gameAlertPrefsKey]:prefs});
    }).catch(() => {status.textContent = "설정을 저장하지 못했어요. 다시 열어 주세요.";});
  });
  doc.getElementById("game-alert-test").addEventListener("click", async () => {
    try {
      const reply = await chrome.runtime.sendMessage({type:"pkc-alert-test"});
      status.textContent = reply?.ok ? "테스트 알림 요청 완료. 알림이 안 보이면 OS 알림 설정을 확인하세요." : "알림 권한을 확인해 주세요.";
    } catch {status.textContent = "테스트 알림을 보내지 못했어요.";}
  });
}
