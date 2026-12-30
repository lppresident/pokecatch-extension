"use strict";

const supplementalInfoPreference = "pokecatch-guide.supplemental-info";
const supplementalDefaults = {teamXp: false, daycareXp: true, pcTaste: false, dailyFieldLarvesta: false, dailyFieldHoney: false, dailyFieldRotom: false, expedition: false, megaInfo: true, megaDropPity: false, dexStatus: true};
const supplementalKey = feature => supplementalInfoPreference + "." + feature;
const dailyFieldFeatures = ["dailyFieldLarvesta", "dailyFieldHoney", "dailyFieldRotom"];
const dailyFieldLegacyKey = supplementalKey("dailyField");
const supplementalOptions = {...supplementalDefaults};
const pcBorderPreference = supplementalKey("pcBorder");
const normalizePcBorder = value => value === "taste" ? "taste" : "xp";
function observePcBorder(storage, update) {
  let changed = false;
  storage.onChanged.addListener((changes, area) => {
    if (area !== "local" || !Object.hasOwn(changes, pcBorderPreference)) return;
    changed = true;
    update(normalizePcBorder(changes[pcBorderPreference].newValue));
  });
  void storage.local.get([pcBorderPreference]).then(entries => {
    if (!changed) update(normalizePcBorder(entries[pcBorderPreference]));
  }).catch(() => {});
}

const candyRatioPreference = supplementalInfoPreference + ".candyRatio";
const candyRatioValues = [3,4,5,6,8,10,15,20,30];
const normalizeCandyRatio = value => candyRatioValues.includes(Number(value)) ? Number(value) : 5;
function observeCandyRatio(storage, update) {
  let changed=false;
  storage.onChanged.addListener((changes, area)=>{
    if(area!=="local" || !Object.hasOwn(changes,candyRatioPreference))return;
    changed=true; update(normalizeCandyRatio(changes[candyRatioPreference].newValue));
  });
  void storage.local.get([candyRatioPreference]).then(entries=>{
    if(!changed)update(normalizeCandyRatio(entries[candyRatioPreference]));
  }).catch(()=>{});
}

function observeSupplementalInfo(storage, feature, update) {
  const key = supplementalKey(feature);
  const dailyField = dailyFieldFeatures.includes(feature);
  const inherits = feature !== "megaInfo" && feature !== "megaDropPity" && feature !== "dexStatus" && feature !== "daycareXp" && feature !== "pcTaste";
  const keys = inherits ? [key, supplementalInfoPreference] : [key];
  // Old single "오늘 브리핑" toggle (dailyField) is inherited until a sub-toggle is set explicitly.
  if (dailyField) keys.splice(1, 0, dailyFieldLegacyKey);
  let featureValue;
  let dailyFieldLegacy;
  let legacy;
  const publish = () => update(featureValue ?? (dailyField ? dailyFieldLegacy : undefined) ??
    (inherits ? legacy : undefined) ?? supplementalDefaults[feature]);
  const pending = new Set();
  storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    const changed = keys.filter(name => Object.hasOwn(changes, name));
    if (!changed.length) return;
    for (const name of changed) {
      pending.add(name);
      if (name === key) featureValue = changes[name].newValue;
      else if (name === dailyFieldLegacyKey) dailyFieldLegacy = changes[name].newValue;
      else legacy = changes[name].newValue;
    }
    publish();
  });
  void storage.local.get(keys).then(entries => {
    if (!pending.has(key)) featureValue = entries[key];
    if (dailyField && !pending.has(dailyFieldLegacyKey)) dailyFieldLegacy = entries[dailyFieldLegacyKey];
    if (inherits && !pending.has(supplementalInfoPreference)) legacy = entries[supplementalInfoPreference];
    publish();
  }).catch(() => {});
}

function bindSupplementalInfo(doc, storage, onUpdate) {
  const pcBorder = doc.querySelector("#pc-border-highlight");
  if (pcBorder) {
    observePcBorder(storage, value => { pcBorder.value = value; });
    pcBorder.addEventListener("change", () =>
      void storage.local.set({[pcBorderPreference]: normalizePcBorder(pcBorder.value)}).catch(() => {}));
  }
  const ratio=doc.querySelector("#candy-ratio");
  const row=doc.querySelector("#candy-ratio-row");
  if(ratio){
    observeCandyRatio(storage,value=>{ratio.value=String(value);});
    ratio.addEventListener("change",()=>void storage.local.set({[candyRatioPreference]:normalizeCandyRatio(ratio.value)}).catch(()=>{}));
  }
  const showRatio=value=>{if(row)row.hidden=!value;};
  showRatio(supplementalDefaults.teamXp);
  for (const [feature, enabled] of Object.entries(supplementalDefaults)) {
    const toggle = doc.querySelector('[data-supplemental="' + feature + '"]');
    if (!toggle) continue;
    toggle.checked = enabled;
    observeSupplementalInfo(storage, feature, value => {
      toggle.checked = value;
      supplementalOptions[feature] = value;
      if(feature==="teamXp")showRatio(value);
      onUpdate?.();
    });
    toggle.addEventListener("change", () => {
      const checked = toggle.checked;
      supplementalOptions[feature] = checked;
      if(feature==="teamXp")showRatio(checked);
      onUpdate?.();
      void storage.local.set({[supplementalKey(feature)]: checked}).catch(() => {});
    });
  }
}

function watchSupplementalInfo(doc, storage) {
  let candyRatio=5;
  let pcBorder = "xp";
  observePcBorder(storage, value => { pcBorder = value; });
  let trainingPreferences = {};
  let trainingPreferencesChanged = false;
  storage.onChanged.addListener((changes, area) => {
    if (area !== "local" || !Object.hasOwn(changes, daycareTrainingPreference)) return;
    trainingPreferencesChanged = true;
    trainingPreferences = changes[daycareTrainingPreference].newValue ?? {};
  });
  void storage.local.get([daycareTrainingPreference]).then(entries => {
    if (!trainingPreferencesChanged) trainingPreferences = entries[daycareTrainingPreference] ?? {};
  }).catch(() => {});
  observeCandyRatio(storage,value=>{candyRatio=value;});
  for (const [feature, watch] of Object.entries({
    expedition: watchExpeditionDetail, teamXp: watchTeamXpProgress,
    daycareXp: () => watchDaycareXpRecommendation(doc, () => candyRatio, () => trainingPreferences),
    pcTaste: () => watchPcTasteFilter(doc, () => pcBorder), dexStatus: watchDexRegistration,
  })) {
    let stop;
    observeSupplementalInfo(storage, feature, enabled => {
      if (enabled && !stop) stop = feature === "teamXp" ? watch(doc, () => candyRatio) : watch(doc);
      if (!enabled && stop) {
        stop();
        stop = undefined;
      }
    });
  }
  for (const feature of ["megaInfo", "megaDropPity"]) {
    observeSupplementalInfo(storage, feature, value => { supplementalOptions[feature] = value; });
  }
  let dailyFieldStop;
  let dailyFieldSignature;
  const dailyFieldSettings = () => ({
    larvesta: Boolean(supplementalOptions.dailyFieldLarvesta),
    honey: Boolean(supplementalOptions.dailyFieldHoney),
    rotom: Boolean(supplementalOptions.dailyFieldRotom),
  });
  const syncDailyField = () => {
    const settings = dailyFieldSettings();
    const signature = JSON.stringify(settings);
    if (signature === dailyFieldSignature) return;
    dailyFieldSignature = signature;
    if (dailyFieldStop) {
      dailyFieldStop();
      dailyFieldStop = undefined;
    }
    if (settings.larvesta || settings.honey || settings.rotom) dailyFieldStop = watchDailyField(doc, dailyFieldSettings);
  };
  for (const feature of dailyFieldFeatures) {
    observeSupplementalInfo(storage, feature, value => {
      supplementalOptions[feature] = value;
      syncDailyField();
    });
  }
}
