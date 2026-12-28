"use strict";
let gameAlertQueue = Promise.resolve();
function enqueueGameAlert(task) {
  const job = gameAlertQueue.then(task);
  gameAlertQueue = job.catch(error => console.warn("PokéCatch alerts", error));
  return job;
}
function gameAlertName(id) { return gameData.dex[id]?.name ?? "도감 #" + id; }
function gameAlertText(event) {
  const mon = event.mon;
  const name = mon && ((mon.shiny ? "✦ " : "") + gameAlertName(mon.id));
  switch(event.kind) {
    case "pension100": return ["키우미집 Lv.100 달성", name + "이(가) 100레벨에 도달했어요."];
    case "adventure100": return ["모험 Lv.100 달성", event.mon.slot + "번 " + name + "이(가) 100레벨에 도달했어요."];
    case "expeditionDone": return ["지하통로 탐험 종료", (event.expedition.bay + 1) + "번 탐험 종료 시각이 됐어요. 게임에서 확인하세요."];
    case "tradeEnding": return ["교환 마감 1분 전", gameAlertName(event.offer.from) + (event.offer.to ? " → " + gameAlertName(event.offer.to) : "") + " · 마감이 임박했어요."];
    case "tradeSuccess": return ["교환 성사", (event.receipt.shiny ? "✦ " : "") + gameAlertName(event.receipt.id) + " · 내 교환 제안이 성사됐어요."];
    default: return ["포케캐치 가이드","테스트 알림이에요."];
  }
}
async function showGameAlert(event) {
  const [title,message] = gameAlertText(event);
  if (await chrome.notifications.getPermissionLevel() !== "granted") return false;
  await chrome.notifications.create({type:"basic", iconUrl:chrome.runtime.getURL("icons/pokecatch-96.png"), title,message});
  return true;
}
async function syncGameAlertAlarms(scheduled) {
  const desired = new Map(scheduled.map(event => [gameAlertAlarmPrefix+event.key,event.when]));
  const existing = await chrome.alarms.getAll();
  for (const alarm of existing) if (alarm.name.startsWith(gameAlertAlarmPrefix)) {
    if (!desired.has(alarm.name)) await chrome.alarms.clear(alarm.name);
    else if (Math.abs(alarm.scheduledTime - desired.get(alarm.name)) < 1000) desired.delete(alarm.name);
  }
  for (const [name,when] of desired) await chrome.alarms.create(name,{when:Math.max(Date.now()+100,when)});
}
function gameAlertStillValid(event,snapshot,now) {
  if (event.kind === "expeditionDone") return snapshot.expeditions.some(x => x.key === event.expedition.key);
  if (event.kind === "tradeEnding") return snapshot.offers.some(o => o.key === event.offer.key &&
    o.expires === event.offer.expires && !o.pending && o.expires > now);
  return false;
}
async function reconcileGameAlerts(current = null) {
  const row = await chrome.storage.local.get([gameAlertPrefsKey,gameAlertStateKey]);
  const prefs = gameAlertPrefs(row[gameAlertPrefsKey]);
  if (!Object.values(prefs).some(Boolean)) {
    await chrome.storage.local.remove(gameAlertStateKey);
    await syncGameAlertAlarms([]);
    return;
  }
  let state = row[gameAlertStateKey] ?? {};
  let previous = state.snapshot;
  if (current && previous && current.account !== previous.account) { state = {}; previous = null; }
  if (current && previous && current.at < previous.at) return;
  const snapshot = current ?? previous;
  if (!snapshot) return;
  const now = Date.now();
  // A newly enabled transition detector establishes its own baseline.
  const transitionPrefs = Object.fromEntries(gameAlertKinds.map(kind => [kind,prefs[kind] && state.prefs?.[kind]]));
  const events = current ? gameAlertEvents(previous,current,transitionPrefs) : [];
  const fired = new Set(state.fired ?? []);
  const candidates = new Map();
  for (const event of state.scheduled ?? []) if (prefs[event.kind] && gameAlertStillValid(event,snapshot,now)) candidates.set(event.key,event);
  // When turning on a schedule option, only future runs/deadlines are added.
  // Otherwise reconcile rescheduling and cancellation on each actual save.
  const schedulePrefs = current ? prefs : Object.fromEntries(gameAlertKinds.map(kind => [kind,prefs[kind] && state.prefs?.[kind]]));
  for (const event of gameAlertSchedule(snapshot,schedulePrefs,now,current ? previous : null)) candidates.set(event.key,event);
  const scheduled = [];
  for (const event of candidates.values()) {
    if (fired.has(event.key)) continue;
    if (event.when <= now) events.push(event);
    else scheduled.push(event);
  }
  const deliver = [];
  for (const event of events) if (!fired.has(event.key)) {fired.add(event.key);deliver.push(event);}
  const observedPrefs = current ? prefs : Object.fromEntries(gameAlertKinds.map(kind => [kind,Boolean(prefs[kind] && state.prefs?.[kind])]));
  await chrome.storage.local.set({[gameAlertStateKey]:{snapshot,prefs:observedPrefs,scheduled,fired:[...fired].slice(-1000)}});
  await syncGameAlertAlarms(scheduled);
  for (const event of deliver) await showGameAlert(event).catch(error => console.warn("PokéCatch notification",error));
}
function validGameAlertSender(sender,snapshot) {
  try {
    return sender.id === chrome.runtime.id && sender.tab && sender.frameId === 0 &&
      new URL(sender.url ?? sender.tab.url).origin === snapshot?.origin && gameAlertOrigins.includes(snapshot.origin) &&
      typeof snapshot.account === "string" && snapshot.account.startsWith(snapshot.origin+"|") &&
      Number.isFinite(snapshot.at) && Math.abs(snapshot.at-Date.now()) < 60000 &&
      ["pension","adventure","expeditions","offers","tradeReceipts"].every(key => Array.isArray(snapshot[key]) && snapshot[key].length < 1000);
  } catch { return false; }
}
chrome.runtime.onMessage.addListener((message,sender,respond) => {
  if (message?.type === "pkc-alert-snapshot") {
    if (!validGameAlertSender(sender,message.snapshot)) {respond({ok:false});return;}
    enqueueGameAlert(() => reconcileGameAlerts(message.snapshot)).then(() => respond({ok:true}),() => respond({ok:false}));
    return true;
  }
  if (message?.type === "pkc-alert-test") {
    if (sender.id !== chrome.runtime.id || sender.url?.split("?")[0] !== chrome.runtime.getURL("popup.html")) {respond({ok:false});return;}
    showGameAlert({kind:"test"}).then(ok => respond({ok}),() => respond({ok:false}));
    return true;
  }
});
chrome.alarms.onAlarm.addListener(alarm => {
  if (alarm.name.startsWith(gameAlertAlarmPrefix)) void enqueueGameAlert(() => reconcileGameAlerts());
});
chrome.storage.onChanged.addListener((changes,area) => {
  if (area === "local" && Object.hasOwn(changes,gameAlertPrefsKey)) void enqueueGameAlert(() => reconcileGameAlerts());
});
chrome.runtime.onStartup.addListener(() => void enqueueGameAlert(() => reconcileGameAlerts()));
chrome.runtime.onInstalled.addListener(() => void enqueueGameAlert(() => reconcileGameAlerts()));
