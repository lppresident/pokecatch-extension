"use strict";

const supplementalInfoPreference = "pokecatch-guide.supplemental-info";
const supplementalDefaults = {teamXp: false, dailyField: false, expedition: false, megaInfo: true, dexStatus: true};
const supplementalKey = feature => supplementalInfoPreference + "." + feature;
const supplementalOptions = {...supplementalDefaults};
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
  const inherits = feature !== "megaInfo" && feature !== "dexStatus";
  const keys = inherits ? [key, supplementalInfoPreference] : [key];
  let featureValue;
  let legacy;
  const publish = () => update(featureValue ?? (inherits ? legacy : undefined) ?? supplementalDefaults[feature]);
  const pending = new Set();
  storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    const changed = keys.filter(name => Object.hasOwn(changes, name));
    if (!changed.length) return;
    for (const name of changed) {
      pending.add(name);
      if (name === key) featureValue = changes[name].newValue;
      else legacy = changes[name].newValue;
    }
    publish();
  });
  void storage.local.get(keys).then(entries => {
    if (!pending.has(key)) featureValue = entries[key];
    if (inherits && !pending.has(supplementalInfoPreference)) legacy = entries[supplementalInfoPreference];
    publish();
  }).catch(() => {});
}

function bindSupplementalInfo(doc, storage, onUpdate) {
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
  observeCandyRatio(storage,value=>{candyRatio=value;});
  for (const [feature, watch] of Object.entries({
    dailyField: watchDailyField, expedition: watchExpeditionDetail, teamXp: watchTeamXpProgress,
    dexStatus: watchDexRegistration,
  })) {
    let stop;
    observeSupplementalInfo(storage, feature, enabled => {
      if (enabled && !stop) stop = feature==="teamXp"?watch(doc,()=>candyRatio):watch(doc);
      if (!enabled && stop) {
        stop();
        stop = undefined;
      }
    });
  }
}
