"use strict";

// v0.5.0: unified virtual lineup editor (design §4.3) — one editor opened from any
// recommendation/current/partial/alternative/saved-entry card. The exact original
// snapshot is kept apart from the user's virtual overrides, so changing only the
// rank never recalculates the friend's shiny bonus or other preserved fields.
const rankEntryLibraryKey = "pokecatch-guide.saved-entries.v1";
const rankEntryLibraryKeyV2 = "pokecatch-guide.saved-entries.v2";
const rankCustomStorage = "pokecatch-guide.custom-elite-v";
const lineupMaxSlots = 6;
const lineupSupportNote = "이 모드는 가상 편성을 아직 지원하지 않아요. 지원: 엘리트, 전설 메가 레이드(엘리트·포획), 아르세우스 포획전";

let rankEntryLibrary = [];
let rankLegacyDraft = null;
const lineupEditorOpenState = {open: false};

function rankNode(id) { return document.getElementById(id); }
function rankButton(text, onClick, className = "") {
  const button = document.createElement("button");
  button.type = "button"; button.textContent = text;
  if (className) button.className = className;
  button.addEventListener("click", onClick);
  return button;
}
function rankSelect(options, value, label, onChange, disabled = false) {
  const select = document.createElement("select");
  select.setAttribute("aria-label", label);
  for (const [key, text] of options) {
    const option = document.createElement("option");
    option.value = key; option.textContent = text; select.append(option);
  }
  select.value = String(value ?? "");
  select.disabled = disabled;
  select.addEventListener("change", () => onChange(select.value));
  return select;
}
function rankTasteSummary(id, value, raw = false) {
  const taste = raw ? value : projectionNormalizeTaste(id, value);
  if (!taste) return "포록 없음";
  const effects = [];
  for (const key of projectionTasteStats) {
    const count = Math.max(0, Math.min(25, Number(taste.up?.[key]) || 0)) / 25;
    if (count > 0) {
      const pct = 20 * (0.6 * (1 - (1 - count) ** 2) + 0.4 * count);
      effects.push(`${projectionTasteLabels[key]} +${+pct.toFixed(2)}%`);
    }
  }
  if (projectionTasteStats.includes(taste.h)) effects.push(`${projectionTasteLabels[taste.h]} −20%`);
  return effects.join(" · ") || "포록 없음";
}

/* ---------- unified lineup state ---------- */
const lineupState = {
  open: false,
  source: "blank",
  context: null,
  origin: null,
  slots: Array.from({length: lineupMaxSlots}, () => null),
  originalDraft: null,
  excluded: [],            // {type:"uid"|"species", key, speciesId, label, uid?}
  searchSource: "owned",   // owned | ownedV | all
  allShiny: false,
  allTaste: false,
  pickerSlot: null,
  fillResult: null,
  fillLookup: null,
  draftAtSearch: null,
  requestId: 0,
  busy: null,              // null | "fill" | "exact" | "search"
  worker: null,            // the worker of the in-flight fill/exact/search request
  lastCalc: null,
  lastCalcSignature: null,
  legacyNote: "",
};

// v0.5.0 review #6: cancelling a calculation must stop the running worker now,
// not merely invalidate its request id so it keeps burning CPU until the next message.
function lineupStopWorker() {
  const worker = lineupState.worker;
  lineupState.worker = null;
  if (worker) { try { worker.terminate(); } catch {} }
  lineupState.requestId++;
  lineupState.busy = null;
  lineupState.draftAtSearch = null;
  lineupProgressClear();
}

/* ---------- search progress (issue #76 steering: 다른 팀 찾기·빈 자리 탐색 진행률) ---------- */
const lineupProgress = {startedAt: 0, label: "", stage: "", count: "", fraction: null, timer: null};
function lineupProgressClock() {
  return typeof performance !== "undefined" && performance.now ? performance.now() : Date.now();
}
function lineupProgressText() {
  const seconds = Math.floor((lineupProgressClock() - lineupProgress.startedAt) / 1000);
  const percent = lineupProgress.fraction === null ? "" : "전체 약 " + Math.min(99, Math.floor(lineupProgress.fraction * 100)) + "%";
  return [lineupProgress.label, lineupProgress.stage, percent, seconds + "초 경과"]
    .filter(Boolean).join(" · ");
}
function lineupProgressPaint() {
  const status = rankNode("lineup-status");
  if (status) { status.dataset.ownMessage = "1"; status.textContent = lineupProgressText(); }
  if (typeof setCalculationActivity === "function") setCalculationActivity("lineup", lineupProgressText(), status);
}
// 버튼을 누른 즉시 상태 문구와 <progress> 바를 보여 주고, 1초마다 경과 시간을 갱신한다.
function lineupProgressShow(label) {
  lineupProgressClear();
  lineupProgress.startedAt = lineupProgressClock();
  lineupProgress.label = label || "";
  lineupProgress.stage = "";
  lineupProgress.count = "";
  lineupProgress.fraction = null;
  const bar = rankNode("lineup-progress");
  if (bar) { bar.max = 1; bar.removeAttribute("value"); bar.hidden = false; }
  lineupProgressPaint();
  if (typeof setInterval === "function") {
    lineupProgress.timer = setInterval(() => {
      if (!lineupState.busy) { lineupProgressClear(); return; }
      lineupProgressPaint();
    }, 1000);
    if (lineupProgress.timer && typeof lineupProgress.timer === "object" && lineupProgress.timer.unref) lineupProgress.timer.unref();
  }
}
// 워커 searchProgress 메시지: 단계명 + 처리량 + 전체 진행률을 실시간 반영한다.
function lineupProgressUpdate(progress) {
  if (!progress) return;
  const {stage, fraction} = progress;
  if (stage) lineupProgress.stage = String(stage);
  if (Number.isFinite(fraction)) {
    lineupProgress.fraction = Math.max(lineupProgress.fraction ?? 0, Math.min(.99, fraction));
    const bar = rankNode("lineup-progress");
    if (bar) bar.value = lineupProgress.fraction;
  }
  lineupProgressPaint();
}
function lineupProgressClear() {
  if (typeof setCalculationActivity === "function") setCalculationActivity("lineup", null);
  if (lineupProgress.timer) clearInterval(lineupProgress.timer);
  lineupProgress.timer = null;
  lineupProgress.fraction = null;
  lineupProgress.stage = "";
  lineupProgress.count = "";
  lineupProgress.label = "";
  const bar = rankNode("lineup-progress");
  if (bar) { bar.hidden = true; bar.removeAttribute("value"); }
}

function lineupIsSupported(context = currentLineupContext()) {
  if (!context) return false;
  if (context.mode === "elite") return true;
  return context.mode === "capture" && Boolean(context.legendaryMega || context.worldBoss);
}
function currentLineupContext() {
  if (typeof game === "undefined" || !game?.screen) return null;
  const screen = game.screen;
  const mode = screen.mode;
  if (mode !== "elite" && mode !== "capture") return null;
  if (typeof observedThreat === "undefined" || !observedThreat?.target) return null;
  const targetId = Number(screen.target) || Number(Object.keys(gameData.dex).find(id => gameData.dex[id] === observedThreat.target));
  const opponentTier = typeof chosenOpponentTier === "function" ? chosenOpponentTier(false) ?? null : null;
  const requestedStage = opponentTier ?? (typeof raidOpponentStage === "function" ? raidOpponentStage(screen, mode) : null);
  // v0.5.0 review #4: use the same normalized opponent snapshot as team comparison
  // (manual stage / boss-analysis stage / shiny V), never the raw threat.tier.
  const opponent = typeof raidOpponentSnapshot === "function"
    ? raidOpponentSnapshot({kind: mode === "capture" ? "capture" : "elite", threat: observedThreat, screen, stage: requestedStage})
    : {kind: mode, stage: requestedStage, threat: observedThreat, screen};
  const stage = opponent.stage ?? (typeof raidOpponentStage === "function" ? raidOpponentStage(opponent.screen, opponent.kind) : null);
  const contextMode = opponent.kind;
  const legendaryMega = Boolean(opponent.screen.legendaryMega);
  const stageLabel = stage ? raidOpponentLabel(stage, legendaryMega) : "";
  return {
    mode: contextMode, target: targetId, zone: screen.zone ?? targetId, level: screen.level,
    size: screen.size, legendaryMega, worldBoss: Boolean(opponent.screen.worldBoss),
    chroma: opponent.screen.chroma ?? null, night: opponent.screen.night, region: screen.region,
    opponentTier, opponentStage: stage,
    stageLabel,
    bossName: observedThreat.target.name,
    label: [simulationModeTitle(contextMode, opponent.screen), observedThreat.target.name, stageLabel].filter(Boolean).join(" · "),
    screen: {...opponent.screen}, threat: {...opponent.threat},
    trials: simSettings.directTrials,
    liveTeam: mode === "elite" || mode === "capture" ? gameLineupTeam() : [],
  };
}
function gameLineupTeam() {
  // The exact current/saved team for this boss, as roster indices (only when the
  // game shows this boss). For an independent boss analysis the roster reader
  // already gives the saved zone team, so this stays the same team.
  const screen = game?.screen;
  if (!screen || !Array.isArray(screen.selected) || !screen.selected.length) return [];
  if (screen.selectedCount != null && screen.selectedCount !== screen.selected.length) return [];
  return screen.selected.slice(0, lineupMaxSlots).map(rosterIndex => ({id: rosterIndex}));
}

function lineupSnapshotFromRoster(mon, slot) {
  if (!mon) return null;
  const formId = mon.speciesId ?? mon.id;
  const profile = gameData.dex[formId] ?? mon.profile;
  const snapshot = {
    ...mon,
    id: formId,
    profile,
    slot,
    rosterIndex: mon.rosterIndex,
    bannedMoves: Array.isArray(mon.bannedMoves) ? [...mon.bannedMoves] : [],
    taste: mon.taste ? {h: mon.taste.h, up: {...(mon.taste.up ?? {})}} : null,
  };
  return snapshot;
}
function lineupSnapshotFromMember(member, roster, slot) {
  if (!member || member.missing) return null;
  const mon = roster.find(entry => entry.rosterIndex === member.id);
  if (!mon) return {missing: true, slot, id: member.speciesId ?? member.id ?? null, rosterIndex: member.id,
    label: `자리 ${slot + 1} · 개체 정보를 찾지 못했어요`};
  const formId = member.speciesId ?? mon.id;
  const profile = gameData.dex[formId] ?? mon.profile;
  return lineupSnapshotFromRoster({...mon, id: formId, profile, level: member.level ?? mon.level,
    speciesId: member.speciesId, formFrom: member.formFrom}, slot);
}
function lineupVirtualMember(slot, settings) {
  const mon = projectionMember({...settings, level: undefined, godStat: lineupGodStat()}, 2000 + slot, game?.registeredShinyDex);
  if (!mon) return null;
  mon.level = Math.max(1, Math.min(100, Number(settings.level) || 100));
  mon.rosterIndex = -(2001 + slot);
  mon.virtual = true;
  mon.slot = slot;
  return mon;
}

// Keep the initial six-slot draft separate from editable slots. Copy mutable
// fields rather than re-resolving UIDs or forms against a later live roster.
function cloneLineupSlots(slots) {
  const cloneTaste = taste => taste ? {...taste, up: {...(taste.up ?? {})}} : taste;
  return slots.map(slot => slot ? {
    ...slot,
    base: slot.base ? {...slot.base,
      bannedMoves: Array.isArray(slot.base.bannedMoves) ? [...slot.base.bannedMoves] : slot.base.bannedMoves,
      taste: cloneTaste(slot.base.taste)} : slot.base,
    override: slot.override ? {...slot.override,
      ...(Object.hasOwn(slot.override, "taste") ? {taste: cloneTaste(slot.override.taste)} : {})} : slot.override,
  } : null);
}
function rememberLineupOriginal() {
  lineupState.originalDraft = {
    slots: cloneLineupSlots(lineupState.slots),
    excluded: lineupState.excluded.map(row => ({...row})),
    searchSource: lineupState.searchSource,
    allShiny: lineupState.allShiny, allTaste: lineupState.allTaste,
  };
}
function lineupSlotBase(slot) { return slot?.base ?? null; }
function lineupEffectiveMember(slot) {
  if (!slot?.base || slot.missing) return null;
  const base = slot.base;
  if (!slot.override) return base;
  const next = {...base};
  if (slot.override.rank != null && !base.lent) {
    next.rank = Math.max(0, Math.min(5, Math.floor(Number(slot.override.rank))));
    next.rankKnown = true;
  }
  if (slot.override.level != null) next.level = Math.max(1, Math.min(100, Math.floor(Number(slot.override.level))));
  if (slot.override.shiny != null && projectionCanShiny(next.id)) {
    next.shiny = Boolean(slot.override.shiny);
    if (next.shiny) {
      if (next.shinyBonus == null) {
        next.shinyBonus = next.lent ? 0.1 : projectionShinyBonus(next.id, game?.registeredShinyDex);
        next.shinyBonusEstimated = next.lent ? true : undefined;
      }
    } else {
      next.shinyBonus = undefined;
      next.shinyBonusEstimated = undefined;
    }
  }
  if (slot.override.taste !== undefined) next.taste = slot.override.taste;
  return next;
}
function lineupEffectiveMembers() {
  return lineupState.slots.map(lineupEffectiveMember).filter(Boolean);
}
function lineupIsVirtualRank(slot) {
  if (!slot?.base || slot.missing || slot.base.lent) return false;
  return slot.override?.rank != null && Number(slot.override.rank) === 5 && Number(slot.base.rank) !== 5;
}
function lineupDraftSignature() {
  return JSON.stringify({
    context: lineupState.context ? [lineupState.context.mode, lineupState.context.target, lineupState.context.opponentStage,
      lineupState.context.legendaryMega, lineupState.context.chroma] : null,
    slots: lineupState.slots.map(slot => slot?.base ? {
      key: lineupSlotKey(slot), missing: Boolean(slot.missing), virtual: Boolean(slot.base.virtual),
      override: slot.override ?? null, baseRank: slot.base.rank, baseLevel: slot.base.level,
      baseShiny: baseShiny(slot.base), baseId: slot.base.id,
    } : null),
    excluded: lineupState.excluded.map(row => [row.type, row.key, row.speciesId]).sort(),
    searchSource: lineupState.searchSource, allShiny: lineupState.allShiny, allTaste: lineupState.allTaste,
    candidateRules: typeof simCandidateRules === "function" ? simCandidateRules() : null,
  });
}
function baseShiny(mon) { return Boolean(mon?.shiny); }
function lineupSlotKey(slot) {
  const base = slot?.base;
  if (!base) return "";
  return base.guideUid ?? (base.virtual ? "v:" + base.id : "r:" + base.rosterIndex + ":" + base.id);
}
// v0.5.6 (issue #76): 제외 키는 팀 중복 제약용 teamSpeciesKey() ("mega")를 쓰지 않는다.
//  - lineupFormKey: 도감 ID 그대로(폼이면 폼 ID, 예: 메가야도란 70801)
//  - lineupSpeciesKey: 같은 종 패밀리 키(기본 종 ID, 예: 야도란 80) — 그 종의 폼 포함
//  - lineupIsForm: 기본 종이 아닌 폼(메가·원시·지역폼 등)
function lineupFormKey(mon) {
  const id = Number(mon?.id);
  return Number.isFinite(id) ? String(id) : "";
}
function lineupSpeciesKey(mon) {
  const id = Number(mon?.id);
  if (!Number.isFinite(id)) return "";
  return String(projectionBase(id));
}
function lineupIsForm(mon) {
  const id = Number(mon?.id);
  return Number.isFinite(id) && projectionBase(id) !== id;
}
// 제외 규칙: uid = 보유 개체 1마리, form = 같은 도감 ID(폼) 전체, species = 같은 종 전체(폼 포함).
// 전체 도감 가상 후보(개별 uid 없음)는 보유 개체 1마리 제외(uid)라도 같은 도감 ID면 막아,
// "제외한 개체가 가상 후보로 다시 추천되는" 우회를 막는다.
function lineupExcludedMatch(mon, extraKey = null) {
  if (!mon) return false;
  const uid = extraKey ?? mon.guideUid ?? (mon.virtual ? null : "r:" + mon.rosterIndex);
  const form = lineupFormKey(mon);
  const species = lineupSpeciesKey(mon);
  const virtual = Boolean(mon.virtual) || String(extraKey ?? "").startsWith("v:");
  return lineupState.excluded.some(row => {
    if (row.type === "uid") {
      if (uid != null && row.key === uid) return true;
      return virtual && row.formId === form;
    }
    if (row.type === "form") return row.formId === form;
    if (row.type === "species") return row.speciesId === species;
    return false;
  });
}
// 워커(빈 자리 탐색의 메가진화 폼 후보 등)에 넘기는 직렬화 가능한 제외 규칙.
function lineupExclusionSpec() {
  const spec = {uids: [], forms: [], species: [], virtualForms: []};
  for (const row of lineupState.excluded) {
    if (row.type === "uid") {
      if (row.key) spec.uids.push(row.key);
      if (row.formId) spec.virtualForms.push(row.formId);
    } else if (row.type === "form") spec.forms.push(row.formId);
    else if (row.type === "species") spec.species.push(row.speciesId);
  }
  return spec;
}
function lineupMemberKey(mon) {
  if (!mon) return null;
  if (mon.virtual) return "v:" + mon.id;
  return mon.guideUid ?? "r:" + mon.rosterIndex;
}
function lineupAddExclusion(slot) {
  const base = slot?.base;
  if (!base || slot.missing) return;
  const formId = lineupFormKey(base);
  const speciesId = lineupSpeciesKey(base);
  const name = base.profile?.name ?? String(base.id);
  const has = (type, key) => lineupState.excluded.some(row => row.type === type && row.key === key);
  if (lineupIsForm(base)) {
    // 메가·원시·지역폼: 같은 폼 ID(도감 ID) 전체를 제외한다. 다른 메가는 그대로 둔다.
    if (!has("form", "form:" + formId))
      lineupState.excluded.push({type: "form", key: "form:" + formId, formId, speciesId, label: name});
  } else if (base.virtual) {
    // 전체 도감 가상 후보(개별 uid 없음): 같은 종 전체(그 종의 폼 포함)를 제외한다.
    if (!has("species", "species:" + speciesId))
      lineupState.excluded.push({type: "species", key: "species:" + speciesId, speciesId, formId, label: name});
  } else {
    // 보유 개체 1마리만 제외한다. 같은 종·폼 전체는 칩의 체크박스로 넓힌다.
    const key = lineupMemberKey(base);
    if (!has("uid", key))
      lineupState.excluded.push({type: "uid", key, formId, speciesId, label: name + (base.lent ? " · 대여" : ""), uid: key});
  }
  lineupState.fillResult = null;
}
function lineupDraftChanged() {
  lineupState.fillResult = null;
  lineupState.fillLookup = null;
  // A stale result must never be applied after the draft changed, and the worker
  // for the old draft is stopped immediately.
  if (lineupState.busy && lineupState.draftAtSearch && lineupState.draftAtSearch !== lineupDraftSignature()) {
    lineupStopWorker();
  }
  renderLineupEditor();
  if (typeof resetSimulation === "function" && !lineupEditorOpenState.open) resetSimulation();
}

/* ---------- opening the editor ---------- */
function openLineupEditor({source = "blank", team = [], roster = candidates, context = currentLineupContext(),
    label = "", legacyNote = "", fromEntry = null} = {}) {
  if (!lineupIsSupported(context)) {
    if (typeof message === "function") message(lineupSupportNote);
    return false;
  }
  const previousOrigin = lineupState.open ? lineupState.origin : null;
  const origin = previousOrigin ?? (typeof lastSimulationView !== "undefined" && lastSimulationView && lastSimulationView.kind !== "lineup-exact"
    ? {...lastSimulationView} : null);
  const slots = Array.from({length: lineupMaxSlots}, () => null);
  let input = team;
  if (source === "entry" && fromEntry?.team) {
    input = fromEntry.team.map(row => row ? {...row} : null);
  } else if (Array.isArray(team)) {
    input = team.slice(0, lineupMaxSlots).map(member => typeof member === "number" ? {id: member} : member);
  }
  for (let slot = 0; slot < lineupMaxSlots; slot++) {
    const member = input[slot];
    if (!member) continue;
    if (fromEntry) {
      // Saved entries store snapshots directly (no live roster index required).
      const snap = lineupSnapshotFromEntryMember(member, slot);
      if (snap) slots[slot] = {base: snap, override: null, missing: Boolean(snap.missing)};
    } else if (typeof member === "object") {
      const snap = lineupSnapshotFromMember(member, roster, slot);
      if (snap) slots[slot] = {base: snap, override: null, missing: Boolean(snap.missing)};
    }
  }
  lineupState.open = true;
  lineupEditorOpenState.open = true;
  lineupState.source = source;
  lineupState.context = {...context, label: label || context.label};
  lineupState.origin = origin;
  lineupState.slots = slots;
  lineupState.excluded = fromEntry?.excluded ? fromEntry.excluded.map(row => ({...row})) : [];
  lineupState.searchSource = "owned";
  lineupState.allShiny = false;
  lineupState.allTaste = false;
  lineupState.pickerSlot = null;
  lineupState.fillResult = null;
  lineupState.fillLookup = null;
  lineupState.draftAtSearch = null;
  lineupStopWorker();
  lineupState.lastCalc = null;
  lineupState.lastCalcSignature = null;
  lineupState.legacyNote = legacyNote ?? "";
  rememberLineupOriginal();
  const panel = rankNode("lineup-editor");
  if (panel) panel.hidden = false;
  renderLineupEditor();
  if (panel) panel.scrollIntoView?.({block: "start"});
  return true;
}
function lineupSnapshotFromEntryMember(member, slot) {
  if (!member) return null;
  if (member.missing) return {missing: true, slot, id: member.id ?? null, label: member.label ?? "개체 정보 없음"};
  const profile = gameData.dex[member.id];
  if (!profile) return {missing: true, slot, id: member.id ?? null, label: "개체 정보를 찾지 못했어요"};
  const shiny = Boolean(member.shiny) && projectionCanShiny(member.id);
  const base = {
    ...(member.virtual ? {} : {}),
    id: member.id, profile, slot,
    guideUid: member.uid ?? member.guideUid, rosterIndex: member.rosterIndex ?? -(3000 + slot),
    level: Math.max(1, Math.min(100, Number(member.level) || 100)),
    rank: Math.max(0, Math.min(5, Number(member.rank) || 0)), rankKnown: member.rankKnown !== false,
    shiny, shinyBonus: shiny ? (member.shinyBonus != null ? member.shinyBonus : (member.lent ? .1 : projectionShinyBonus(member.id, game?.registeredShinyDex))) : undefined,
    shinyBonusEstimated: Boolean(member.shinyBonusEstimated) && shiny,
    statMult: Number.isFinite(member.statMult) && member.statMult > 0 ? member.statMult : 1,
    taste: member.taste ? {h: member.taste.h, up: {...(member.taste.up ?? {})}} : null,
    bannedMoves: Array.isArray(member.bannedMoves) ? [...member.bannedMoves] : [],
    lent: Boolean(member.lent), lentFrom: member.lentFrom, friendName: member.friendName,
    lootBonus: member.lootBonus ?? 0, virtual: Boolean(member.virtual),
  };
  if (member.legacyV1) {
    // v1 saved entries kept level/rank/shiny/taste only; don't invent bonuses or bans.
    base.legacyV1 = true;
  }
  return base;
}

function lineupRestoreOrigin() {
  const origin = lineupState.origin;
  if (!origin || typeof renderWithCalculationRoster !== "function") return false;
  const parent = rankNode("sim-results");
  if (parent) { parent.replaceChildren(); delete parent.dataset.raidOutput; }
  renderWithCalculationRoster(origin.kind, origin.result, origin.roster, origin.lineupSnapshot ?? null);
  const status = rankNode("sim-status");
  if (status) status.textContent = (status.textContent ? status.textContent + " · " : "") + "원본 결과로 돌아왔어요";
  return true;
}
function lineupClose({restore = true} = {}) {
  if (!lineupState.open) return;
  lineupState.open = false;
  lineupEditorOpenState.open = false;
  lineupStopWorker();
  const panel = rankNode("lineup-editor");
  if (panel) panel.hidden = true;
  // The original result stays restorable from the lineup result card even after
  // the editor closes; only a new editor session replaces origin.
  if (restore) lineupRestoreOrigin();
}

/* ---------- editor rendering ---------- */
function lineupMemberTitle(mon) {
  if (!mon) return "";
  const name = mon.profile?.name ?? gameData.dex[mon.id]?.name ?? `도감 #${mon.id}`;
  return `${mon.shiny ? "✦ " : ""}${name}${mon.lent ? " · 대여" + (mon.friendName ? `(${mon.friendName})` : "") : ""}`;
}
function lineupSlotMetaText(mon, slot) {
  const parts = [];
  if (slot.base?.missing) parts.push("개체 정보를 불러오지 못했어요. 이 자리는 계산할 수 없어요.");
  if (mon) {
    parts.push(`Lv.${mon.level}`);
    if (mon.lent) parts.push("대여 · 실제 스펙 유지");
    else parts.push(simRankLabel(mon));
    if (mon.shiny) parts.push("이로치" + (mon.shinyBonus != null ? ` +${Math.round(mon.shinyBonus * 100)}%${mon.shinyBonusEstimated ? "(추정)" : ""}` : ""));
    if (mon.taste) parts.push("포록 " + rankTasteSummary(mon.id, mon.taste, true));
    if (mon.statMult && mon.statMult !== 1) parts.push(`능력치 ×${mon.statMult}`);
    if (mon.bannedMoves?.length) parts.push(`금지기 ${mon.bannedMoves.length}`);
    if (mon.virtual) parts.push("가상 개체");
  }
  return parts.join(" · ");
}
function lineupTagNodes(slot, mon) {
  const tags = [];
  const add = (text, cls) => {
    const span = document.createElement("span");
    span.className = cls; span.textContent = text; tags.push(span);
  };
  if (slot.base && !slot.missing) {
    if (slot.base.virtual) add("전체 도감 가상", "is-virtual");
    else add("원본 스냅샷", "is-origin");
    if (slot.override?.rank != null && !slot.base.lent) {
      const from = simRankLabel(slot.base);
      const to = simRankLabel({rank: slot.override.rank, rankKnown: true});
      add(`${from} → ${to} (가상)`, "is-virtual");
    }
    if (slot.override?.level != null) add(`Lv.${slot.base.level} → ${slot.override.level} (가상)`, "is-virtual");
    if (slot.override?.shiny != null) add("이로치 가정 변경", "is-virtual");
    if (slot.base.lent) add("대여 소유자 보너스 유지", "is-origin");
    if (slot.base.legacyV1) add("v1 저장 · 일부 필드 복원 불가", "is-missing");
  }
  if (slot.missing) add("누락 정보 · 계산 불가", "is-missing");
  return tags;
}
function lineupRankOptions() {
  return [["0", "랭크 0"], ["1", "랭크 I"], ["2", "랭크 II"], ["3", "랭크 III"], ["4", "랭크 IV"], ["5", "랭크 V"]];
}
function lineupRenderSlots() {
  const root = rankNode("lineup-slots");
  if (!root) return;
  root.replaceChildren();
  lineupState.slots.forEach((slot, index) => {
    const box = document.createElement("div");
    box.className = "lineup-slot" + (!slot?.base ? " is-empty" : slot.base.virtual ? " is-virtual" : "");
    box.dataset.lineupSlot = String(index);
    const mon = lineupEffectiveMember(slot);
    if (!slot?.base || slot.missing) {
      const head = document.createElement("div");
      head.className = "lineup-slot-head";
      const pick = rankButton(slot?.missing ? "다른 개체 선택" : `${index + 1}번 포켓몬 선택`,
        () => lineupOpenPicker(index), "lineup-slot-name");
      pick.dataset.lineupPick = String(index);
      head.append(pick);
      box.append(head);
      if (slot?.missing) {
        const tags = document.createElement("div");
        tags.className = "lineup-slot-tags";
        for (const node of lineupTagNodes(slot, null)) tags.append(node);
        box.append(tags);
        const note = document.createElement("p");
        note.className = "detail";
        note.textContent = slot.base.label ?? "개체 정보를 찾지 못했어요.";
        box.append(note);
      }
      root.append(box);
      return;
    }
    const head = document.createElement("div");
    head.className = "lineup-slot-head";
    const choose = rankButton(lineupMemberTitle(mon) || `${index + 1}번`, () => lineupOpenPicker(index), "lineup-slot-name");
    choose.dataset.lineupPick = String(index);
    if (mon) {
      choose.replaceChildren();
      globalThis.pokemonIcons?.label?.(choose, mon.id, lineupMemberTitle(mon), Boolean(mon.shiny));
    }
    const menu = document.createElement("details");
    menu.className = "lineup-slot-menu";
    const summary = document.createElement("summary");
    summary.textContent = "⋯";
    summary.setAttribute("aria-label", `${index + 1}번 자리 메뉴`);
    const body = document.createElement("div");
    body.className = "lineup-slot-menu-body";
    body.append(
      rankButton("자리 비우기", () => { lineupState.slots[index] = null; lineupClosePicker(); lineupDraftChanged(); }),
      rankButton("제외하고 대체 추천", () => {
        lineupAddExclusion(slot);
        lineupState.slots[index] = null;
        lineupClosePicker();
        lineupDraftChanged();
      }));
    menu.append(summary, body);
    menu.addEventListener("toggle", () => {
      if (!menu.open) return;
      for (const other of root.querySelectorAll(".lineup-slot-menu[open]")) if (other !== menu) other.open = false;
    });
    head.append(choose, menu);
    box.append(head);
    const tags = document.createElement("div");
    tags.className = "lineup-slot-tags";
    for (const node of lineupTagNodes(slot, mon)) tags.append(node);
    box.append(tags);
    // Individual rank edit right on the card (lent copies keep their actual rank).
    const rank = rankSelect(lineupRankOptions(), mon.lent ? slot.base.rank : mon.rank,
      `${index + 1}번 ${lineupMemberTitle(mon)} 랭크`, value => {
        const next = Number(value);
        const override = {...(slot.override ?? {})};
        if (slot.base.lent) return;
        if (next === Number(slot.base.rank)) delete override.rank; else override.rank = next;
        slot.override = Object.keys(override).length ? override : null;
        lineupDraftChanged();
      }, Boolean(slot.base.lent));
    if (slot.base.lent) rank.title = "대여 개체는 실제 랭크와 소유자 보너스를 유지해요";
    box.append(rank);
    // Everything else lives in the folded detail.
    const detail = document.createElement("details");
    const detailSummary = document.createElement("summary");
    detailSummary.textContent = "스펙 상세";
    const detailBody = document.createElement("div");
    detailBody.className = "lineup-slot-detail";
    const meta = document.createElement("p");
    meta.className = "detail";
    meta.textContent = lineupSlotMetaText(mon, slot);
    detailBody.append(meta);
    if (!slot.base.lent) {
      const levelLabel = document.createElement("label");
      levelLabel.textContent = "레벨 ";
      const levelInput = document.createElement("input");
      levelInput.type = "number"; levelInput.min = "1"; levelInput.max = "100"; levelInput.inputMode = "numeric";
      levelInput.value = String(mon.level);
      levelInput.setAttribute("aria-label", `${index + 1}번 레벨`);
      levelInput.addEventListener("change", () => {
        const value = Math.max(1, Math.min(100, Math.floor(Number(levelInput.value) || slot.base.level)));
        const override = {...(slot.override ?? {})};
        if (value === Number(slot.base.level)) delete override.level; else override.level = value;
        slot.override = Object.keys(override).length ? override : null;
        lineupDraftChanged();
      });
      levelLabel.append(levelInput);
      detailBody.append(levelLabel);
      const shinyLabel = document.createElement("label");
      const shinyBox = document.createElement("input");
      shinyBox.type = "checkbox"; shinyBox.checked = Boolean(mon.shiny);
      shinyBox.disabled = !projectionCanShiny(slot.base.id);
      shinyBox.addEventListener("change", () => {
        const override = {...(slot.override ?? {})};
        if (shinyBox.checked === Boolean(slot.base.shiny)) delete override.shiny; else override.shiny = shinyBox.checked;
        slot.override = Object.keys(override).length ? override : null;
        lineupDraftChanged();
      });
      shinyLabel.append(shinyBox, " 이로치 가정");
      detailBody.append(shinyLabel);
      const values = projectionNormalizeTaste(slot.base.id, mon.taste);
      const selectedUp = values && projectionTasteStats.find(key => values.up[key] > 0);
      const tasteGrid = document.createElement("div");
      tasteGrid.className = "rank-taste-grid";
      const up = rankSelect([["", "포록 없음"], ...projectionTasteStats.map(key => [key, projectionTasteLabels[key] + " +20%"])],
        selectedUp ?? "", `${index + 1}번 상승 능력치`, value => {
          const nextTaste = value ? projectionSelectedTaste(slot.base.id, value, values?.h) : null;
          const override = {...(slot.override ?? {})};
          const baseTaste = projectionNormalizeTaste(slot.base.id, slot.base.taste);
          if (JSON.stringify(nextTaste) === JSON.stringify(baseTaste)) delete override.taste; else override.taste = nextTaste;
          slot.override = Object.keys(override).length ? override : null;
          lineupDraftChanged();
        });
      const down = rankSelect([["", "감소 능력치"], ...projectionTasteStats.filter(key => key !== selectedUp)
        .map(key => [key, projectionTasteLabels[key] + " −20%"])], values?.h ?? "", `${index + 1}번 감소 능력치`, value => {
          const nextTaste = projectionSelectedTaste(slot.base.id, selectedUp || projectionDefaultUp(slot.base.id), value);
          const override = {...(slot.override ?? {})};
          const baseTaste = projectionNormalizeTaste(slot.base.id, slot.base.taste);
          if (JSON.stringify(nextTaste) === JSON.stringify(baseTaste)) delete override.taste; else override.taste = nextTaste;
          slot.override = Object.keys(override).length ? override : null;
          lineupDraftChanged();
        });
      down.disabled = !selectedUp;
      tasteGrid.append(up, down);
      detailBody.append(tasteGrid);
    } else {
      const note = document.createElement("p");
      note.className = "detail";
      note.textContent = "대여 개체는 실제 랭크·소유자 이로치 보너스·스펙을 그대로 유지해요.";
      detailBody.append(note);
    }
    detail.append(detailSummary, detailBody);
    box.append(detail);
    root.append(box);
  });
}
function lineupRenderExclusions() {
  const panel = rankNode("lineup-exclusions");
  if (!panel) return;
  const rows = lineupState.excluded;
  panel.hidden = !rows.length;
  const count = rankNode("rank-fill-exclusion-count");
  if (count) count.textContent = `후보 제외 ${rows.length}개 · 이 편집 세션에만 적용 · 다시 탐색 시 반영`;
  const root = rankNode("rank-fill-exclusion-chips");
  if (!root) return;
  root.replaceChildren();
  for (const row of rows) {
    const details = document.createElement("details");
    details.className = "lineup-exclusion-chip";
    const summary = document.createElement("summary");
    summary.textContent = row.label + " ×";
    summary.setAttribute("aria-label", `${row.label} 제외 해제`);
    summary.addEventListener("click", event => {
      // Clicking the chip removes the exclusion; opening the detail toggles species scope.
      if (!event.shiftKey && !details.open) {
        event.preventDefault();
        lineupState.excluded = lineupState.excluded.filter(item => item !== row);
        lineupDraftChanged();
      }
    });
    const body = document.createElement("div");
    if (row.type === "uid") {
      const label = document.createElement("label");
      const box = document.createElement("input");
      box.type = "checkbox";
      box.addEventListener("change", () => {
        if (box.checked) {
          row.type = "species"; row.key = "species:" + row.speciesId;
          row.label = (gameData.dex[row.speciesId]?.name ?? row.label) + " (종·폼 전체)";
        }
        lineupDraftChanged();
      });
      label.append(box, " 같은 종·폼 전체 제외");
      body.append(label);
    } else if (row.type === "form") {
      // 메가 등 폼 하나만 제외했다. 체크하면 기본 종까지 포함해 제외한다.
      const label = document.createElement("label");
      const box = document.createElement("input");
      box.type = "checkbox";
      box.addEventListener("change", () => {
        if (box.checked) {
          row.type = "species"; row.key = "species:" + row.speciesId;
          row.label = (gameData.dex[row.speciesId]?.name ?? row.label) + " (종 전체)";
        }
        lineupDraftChanged();
      });
      label.append(box, " 같은 종 전체 제외 (" + (gameData.dex[row.speciesId]?.name ?? "기본 종") + " 포함)");
      body.append(label);
    }
    body.append(rankButton("제외 해제", () => {
      lineupState.excluded = lineupState.excluded.filter(item => item !== row);
      lineupDraftChanged();
    }));
    details.append(summary, body);
    root.append(details);
  }
}
function lineupRenderFillResult() {
  const root = rankNode("lineup-results");
  if (!root) return;
  root.replaceChildren();
  const result = lineupState.fillResult;
  if (!result) return;
  const currentSignature = lineupDraftSignature();
  const stale = result.signature !== currentSignature;
  if (stale) {
    const p = document.createElement("p");
    p.className = "detail lineup-stale";
    p.textContent = "편성이 바뀌어 이전 빈 자리 탐색 결과는 적용할 수 없어요. 다시 탐색해 주세요.";
    root.append(p);
    return;
  }
  const stage = result.scenarios?.[0];
  if (!stage) return;
  const combos = stage.combos ?? [];
  if (!combos.length) {
    const p = document.createElement("p");
    p.className = "detail";
    p.textContent = "조건에 맞는 빈 자리 조합을 찾지 못했어요. 제외 목록을 해제하거나 후보 가정을 바꿔 보세요. 랭크 0 개체는 자동으로 채우지 않아요.";
    root.append(p);
    return;
  }
  const sample = result.members ?? [];
  // v0.5.6 (issue #76): 메가진화 폼 채우기 후보는 speciesId(폼 ID)로 이름을 찾는다.
  // 같은 rosterIndex 의 원본 개체(예: 야도란) 이름을 잘못 붙이지 않는다.
  const labelFor = member => {
    const speciesId = member.speciesId ?? null;
    if (speciesId != null) return gameData.dex[speciesId]?.name ?? `도감 #${speciesId}`;
    const mon = sample.find(row => row.rosterIndex === member.id);
    return mon?.name ?? (gameData.dex[member.id]?.name ?? `도감 #${member.id}`);
  };
  const renderCombo = (combo, index) => {
    const card = document.createElement("article");
    card.className = "lineup-combo";
    const h = document.createElement("h3");
    h.textContent = `${index + 1}순위 추천 조합`;
    card.append(h);
    const lineup = document.createElement("p");
    lineup.textContent = combo.team.map(member => labelFor(member) + (member.formFrom ? " (폼)" : "")).join(" → ");
    card.append(lineup);
    const metric = document.createElement("p");
    metric.textContent = `승률 ${simulationWinRate(combo)}${clearTimeLabel(combo, true)} · 평균 보스 HP ${Math.round(combo.damage * 100)}% 피해 · ${Number(combo.trials).toLocaleString("ko-KR")}회`;
    card.append(metric);
    card.append(rankButton("이 조합 적용", () => lineupApplyCombo(combo, result), "lineup-apply"));
    return card;
  };
  root.append(renderCombo(combos[0], 0));
  if (combos.length > 1) {
    const details = document.createElement("details");
    const summary = document.createElement("summary");
    summary.textContent = `상위 조합 대안 ${combos.length - 1}개`;
    details.append(summary);
    combos.slice(1).forEach((combo, index) => details.append(renderCombo(combo, index + 1)));
    root.append(details);
  }
  const note = document.createElement("p");
  note.className = "detail";
  note.textContent = `휴리스틱 탐색 · 비교 조합 ${Number(result.compared ?? 0).toLocaleString("ko-KR")}개 · 최종 후보 검증 ${Number(stage.trials ?? result.verifyTrials ?? 0).toLocaleString("ko-KR")}회 — 완전 최적을 보장하지 않아요. 검증 횟수는 설정의 직접 편성 검증값을 따릅니다. · 후보 가정: ${lineupSourceLabel(result.source ?? lineupState.searchSource)}${simSettings.includeMega === false ? " · 메가진화 추천 OFF" : ""}`;
  root.append(note);
}
function lineupSourceLabel(source = lineupState.searchSource) {
  return source === "all" ? "전체 도감 V · Lv.100"
    : source === "ownedV" ? "내 보유 V · Lv.100" : "내 보유 · 설정 기준";
}
function lineupSourceShort(source = lineupState.searchSource) {
  return source === "all" ? "전체 도감 V" : source === "ownedV" ? "내 보유 V" : "내 보유";
}
function lineupPoolNote(source = lineupState.searchSource) {
  if (source === "all") return "전체 도감 V · Lv.100: 미보유 포함 · 최종진화체만 · Lv.100 / 랭크 V 가상 개체. 이로치 가정·공격형 포록(탐색 옵션)도 함께 적용돼요.";
  if (source === "ownedV") return "내 보유 V · Lv.100: 보유 개체를 Lv.100 · 랭크 V로 가정하고 개체·이로치 보너스·포록은 그대로 써요. 대여 개체는 실제 랭크·레벨을 유지해요.";
  return "내 보유 · 설정 기준: 내 보유 개체를 실제 랭크·레벨로 검색해요. 랭크 I 이상·친구 대여 포함 등 설정을 따르고, 보유 개체의 메가진화 후보도 함께 비교해요.";
}
function lineupRenderFindMenu() {
  const shiny = rankNode("lineup-all-shiny");
  if (shiny) shiny.checked = lineupState.allShiny;
  const taste = rankNode("lineup-all-taste");
  if (taste) taste.checked = lineupState.allTaste;
  const allNote = rankNode("lineup-all-note");
  if (allNote) allNote.hidden = !lineupState.allTaste;
  // v0.5.6 (issue #76 steering): 후보 풀은 라디오 하나로 고르고, 아래 탐색 버튼이 그 풀에서 검색한다.
  for (const source of ["owned", "ownedV", "all"]) {
    const radio = rankNode("lineup-pool-" + source);
    if (radio) radio.checked = lineupState.searchSource === source;
  }
  const note = rankNode("lineup-pool-note");
  if (note) note.textContent = lineupPoolNote();
}
function renderLineupEditor() {
  if (!lineupState.open) return;
  const context = lineupState.context;
  const title = rankNode("lineup-editor-title");
  if (title) title.textContent = "가상 편성" + (context?.label ? " · " + context.label : "");
  const contextLine = rankNode("lineup-editor-context");
  if (contextLine) {
    const parts = [];
    if (context) {
      parts.push(context.label || "분석 대상");
      if (context.opponentStage) {
        const opponent = raidOpponentLabel(context.opponentStage, context.legendaryMega) || "";
        if (opponent && !(context.label || "").includes(opponent)) parts.push("상대 " + opponent);
      }
      parts.push(`직접 검증 ${Number(simSettings.directTrials).toLocaleString("ko-KR")}회`);
    }
    parts.push("Lv.100 강제 없음 · 원본 스냅샷과 가상 변경 분리");
    contextLine.textContent = parts.filter(Boolean).join(" · ");
  }
  const findMenu = rankNode("lineup-find-menu");
  if (findMenu) findMenu.hidden = !lineupIsSupported(context);
  lineupRenderSlots();
  lineupRenderExclusions();
  const members = lineupEffectiveMembers();
  const missingCount = lineupState.slots.filter(slot => slot?.missing).length;
  const pairError = members.length ? projectionTeamError(members, false, context) : null;
  const errorLine = rankNode("lineup-error");
  if (errorLine) errorLine.textContent = pairError ?? (missingCount ? "정보를 불러오지 못한 자리가 있어 계산할 수 없어요." : "");
  const summary = rankNode("lineup-summary");
  if (summary) {
    const virtualRanks = lineupState.slots.filter(lineupIsVirtualRank).length;
    const virtualMembers = lineupState.slots.filter(slot => slot?.base?.virtual).length;
    const lens = members.filter(mon => mon.lent).length;
    summary.textContent = `편성 ${members.length}/${lineupMaxSlots} · 빈 자리 ${lineupMaxSlots - members.length} · 가상 V ${virtualRanks} · 전체 도감 가상 ${virtualMembers} · 대여 ${lens} · 후보 가정 ${lineupSourceLabel()}`;
  }
  const fillButton = rankNode("lineup-fill-search");
  const fillable = members.length >= 1 && members.length <= 5 && !pairError && !missingCount;
  if (fillButton) {
    fillButton.hidden = !fillable;
    fillButton.disabled = !fillable || Boolean(lineupState.busy);
    fillButton.textContent = `빈자리 후보 찾기 · ${lineupMaxSlots - members.length}자리 · ${lineupSourceShort()}`;
  }
  // v0.5.7: 0/6(전체 비움)일 때는 같은 풀에서 전체 팀을 새로 찾고, 6마리가 다 찼을 때는 팀을 다시 찾는다.
  const teamButton = rankNode("lineup-team-search");
  if (teamButton) {
    const teamEmpty = members.length === 0;
    const teamSearchable = (teamEmpty || members.length === lineupMaxSlots) && !pairError && !missingCount;
    teamButton.hidden = !teamSearchable;
    teamButton.disabled = !teamSearchable || Boolean(lineupState.busy);
    teamButton.textContent = teamEmpty
      ? `이 풀에서 전체 팀 찾기 · ${lineupSourceShort()}`
      : `이 풀에서 팀 다시 찾기 · ${lineupSourceShort()}`;
  }
  // v0.5.0 review #5: direct calculation allows the actual mode's minimum (elite /
  // legendary Mega capture: 1..6 members, empty slots allowed). Fill-search above stays
  // a separate action for 1..5 fixed members.
  const lineupError = missingCount ? null : (typeof projectionLineupError === "function"
    ? projectionLineupError(members, lineupState.context)
    : (members.length !== lineupMaxSlots ? "포켓몬 6마리를 선택해 주세요." : pairError));
  const calculate = rankNode("lineup-calculate");
  if (calculate) {
    calculate.disabled = lineupState.busy === "exact" ? false : (Boolean(missingCount || lineupError || lineupState.busy));
    calculate.textContent = lineupState.busy === "exact" ? "계산 취소" : "현재 편성 승률 계산";
  }
  const allV = rankNode("lineup-all-v");
  if (allV) allV.disabled = !members.length || Boolean(lineupState.busy);
  const taste = rankNode("lineup-offensive-taste");
  if (taste) taste.disabled = Boolean(lineupState.busy) || !members.some(mon => !mon.lent);
  const clear = rankNode("lineup-clear-slots");
  if (clear) clear.disabled = !lineupState.slots.some(Boolean);
  const restore = rankNode("lineup-restore");
  if (restore) restore.disabled = Boolean(lineupState.busy) || !lineupState.originalDraft;
  lineupRenderFindMenu();
  lineupRenderFillResult();
  const status = rankNode("lineup-status");
  if (status && !lineupState.busy) {
    const notes = [];
    if (lineupState.legacyNote) notes.push(lineupState.legacyNote);
    if (lineupState.fillResult && lineupState.fillResult.signature !== lineupDraftSignature()) notes.push("이전 탐색 결과가 초안과 달라요. 다시 탐색해 주세요.");
    if (notes.length) status.textContent = notes.join(" ");
    else if (status.dataset.ownMessage !== "1") status.textContent = "";
  }
  if (!lineupState.busy) lineupProgressClear();
}

/* ---------- picker ---------- */
function lineupClosePicker() {
  lineupState.pickerSlot = null;
  const picker = rankNode("rank-custom-picker");
  if (picker) picker.hidden = true;
}
function lineupOpenPicker(index) {
  lineupState.pickerSlot = index;
  const picker = rankNode("rank-custom-picker");
  if (!picker) return;
  picker.hidden = false;
  const label = rankNode("rank-custom-picker-label");
  if (label) label.textContent = `${index + 1}번 포켓몬 선택 (가상 개체 · 전체 도감 V·Lv.100)`;
  const search = rankNode("rank-custom-search");
  if (search) { search.value = ""; lineupRenderPicker(); search.focus(); }
}
function lineupRenderPicker() {
  if (lineupState.pickerSlot === null) return;
  const search = rankNode("rank-custom-search");
  const root = rankNode("rank-custom-options");
  if (!root) return;
  const query = (search?.value ?? "").trim().toLowerCase().replace(/\s+/g, "");
  const choices = projectionDex(false).filter(({id, profile}) => {
    if (!query) return projectionIsFinal(id, profile);
    return [String(id), profile.name, ...(profile.aliases ?? [])].some(value => String(value).toLowerCase().replace(/\s+/g, "").includes(query));
  }).sort((a, b) => {
    const exact = x => query && (String(x.id) === query || x.profile.name.toLowerCase().replace(/\s+/g, "") === query);
    return Number(Boolean(exact(b))) - Number(Boolean(exact(a))) || a.profile.name.localeCompare(b.profile.name, "ko");
  });
  root.replaceChildren();
  const slotIndex = lineupState.pickerSlot;
  for (const {id, profile} of choices.slice(0, 36)) {
    const button = rankButton(profile.name, () => {
      const virtual = lineupVirtualMember(slotIndex, {id, rank: 5, shiny: lineupState.allShiny, taste: lineupState.allTaste ? projectionMaxTaste(id) : null});
      if (virtual) lineupState.slots[slotIndex] = {base: virtual, override: null, missing: false};
      lineupClosePicker();
      lineupDraftChanged();
    });
    button.replaceChildren();
    if (globalThis.pokemonIcons?.label) globalThis.pokemonIcons.label(button, id, profile.name, false);
    root.append(button);
  }
  if (!choices.length) root.textContent = "검색 결과가 없어요.";
  else if (choices.length > 36) {
    const note = document.createElement("p");
    note.className = "detail"; note.textContent = "이름을 더 입력하면 나머지 결과도 찾을 수 있어요.";
    root.append(note);
  }
}

/* ---------- actions ---------- */
function lineupAllV() {
  if (lineupState.busy) return;
  let changed = 0;
  for (const slot of lineupState.slots) {
    if (!slot?.base || slot.missing || slot.base.lent) continue;
    if (Number(slot.override?.rank ?? slot.base.rank) === 5) continue;
    slot.override = {...(slot.override ?? {}), rank: 5};
    changed++;
  }
  const status = rankNode("lineup-status");
  if (status) {
    status.dataset.ownMessage = "1";
    status.textContent = changed ? `내 개체 ${changed}마리의 랭크만 가상 V로 바꿨어요. 대여 개체와 실제 보유·게임 편성은 그대로예요.` : "이미 모든 내 개체가 랭크 V예요. 대여 개체는 실제 랭크를 유지해요.";
  }
  lineupState.fillResult = null;
  renderLineupEditor();
}
function lineupApplyOffensiveTaste() {
  if (lineupState.busy) return;
  for (const slot of lineupState.slots) {
    if (!slot?.base || slot.missing || slot.base.lent) continue;
    slot.override = {...(slot.override ?? {}), taste: projectionMaxTaste(slot.base.id)};
  }
  const status = rankNode("lineup-status");
  if (status) { status.dataset.ownMessage = "1"; status.textContent = "내 개체에 공격형 포록을 가정했어요."; }
  lineupDraftChanged();
}
function lineupClearSlots() {
  lineupStopWorker();
  lineupState.slots.fill(null);
  lineupState.lastCalc = null;
  lineupState.lastCalcSignature = null;
  lineupClosePicker();
  const status = rankNode("lineup-status");
  if (status) { status.dataset.ownMessage = "1"; status.textContent = "슬롯을 모두 비웠어요."; }
  lineupDraftChanged();
}
function lineupRestoreOriginal() {
  if (lineupState.busy) return;
  const original = lineupState.originalDraft;
  if (!original) return;
  lineupState.slots = cloneLineupSlots(original.slots);
  lineupState.excluded = original.excluded.map(row => ({...row}));
  lineupState.searchSource = original.searchSource;
  lineupState.allShiny = original.allShiny;
  lineupState.allTaste = original.allTaste;
  lineupState.fillResult = null;
  lineupState.fillLookup = null;
  lineupState.lastCalc = null;
  lineupState.lastCalcSignature = null;
  lineupClosePicker();
  const status = rankNode("lineup-status");
  if (status) { status.dataset.ownMessage = "1"; status.textContent = "원본 스냅샷으로 되돌렸어요. 원래 추천과 계산 결과는 그대로 보존돼요."; }
  renderLineupEditor();
  if (lineupState.origin && typeof renderWithCalculationRoster === "function") {
    const origin = lineupState.origin;
    renderWithCalculationRoster(origin.kind, origin.result, origin.roster, origin.lineupSnapshot ?? null);
  }
}

function lineupBattleEligibility(mode) {
  // v0.5.0 review #2/#3: roster.js `elite` / `captureEligible` are the real
  // "can fight in this mode right now" flags (daycare/underground/trade/adventure/
  // candy away states excluded). `eliteProjection` is only the whole-roster V
  // assumption and must not be used as an eligibility filter here.
  return mode === "capture" ? "captureEligible" : "elite";
}
function lineupOwnedCandidates(context, {includeFriendLend = simSettings.includeFriendLend} = {}) {
  const eligibility = lineupBattleEligibility(context?.mode);
  return (candidates ?? []).filter(mon => mon && mon[eligibility] === true &&
    (!mon.lent || (includeFriendLend && !context?.worldBoss)) && simRecommendEligible(mon) &&
    // v0.6.40: 아르세우스는 아르세우스와 싸울 수 없다(Game.can zone 493) — 월드보스 후보에서 제외.
    (!context?.worldBoss || arceusBaseOf(mon.id) !== 493) &&
    // v0.5.6 (issue #76): 메가진화 추천 OFF면 보유 메가·원시폼을 추천/채우기 후보에서 뺀다.
    (simSettings.includeMega !== false || !mon.profile?.mega));
}
// Arceus "신들의 신" bonus (godStat) is the same for every owned form; the roster carries it on
// each Arceus entry. Virtual projections keep the player's current bonus.
function lineupGodStat() {
  const list = Array.isArray(game?.captured) ? game.captured : [];
  return list.reduce((top, mon) => Math.max(top, Number(mon?.godStat) || 0), 0);
}
// v0.5.6 (issue #76): 빈 자리 탐색·다른 팀 찾기도 본 비교(elite)처럼 보유 개체의
// 메가진화 폼을 후보로 만들 수 있게, 같은 메가스톤 인벤토리와 진화 가능 개체를 넘긴다.
function lineupMegaInventory() {
  if (!game?.growthInventory) return null;
  return {...game.growthInventory, owned: game.ownedDex};
}
function lineupFillPool(fixedEffective, source) {
  const usedKeys = new Set(fixedEffective.map(mon => lineupMemberKey(mon)).filter(Boolean));
  const usedUids = new Set(fixedEffective.map(mon => mon.guideUid ?? ("r:" + mon.rosterIndex)).filter(Boolean));
  // v0.5.7: Owned-V projects own members to Lv.100 / rank V; lent copies keep their actual
  // rank, level, owner shiny bonus and stats (v0.5.0 review #3).
  const entry = mon => ({
    mon: source === "all" ? mon
      : source === "ownedV" && !mon.lent ? {...mon, rank: 5, level: 100} : mon,
    key: lineupMemberKey(mon),
  });
  let raw;
  if (source === "all") {
    // v0.5.6 (issue #76): 전체 도감 가상 후보는 개별 uid 가 없다. virtual 표시를 하고
    // 고정 자리(-1..-6)와 겹치지 않는 rosterIndex 를 준다.
    raw = projectionAllMembers({shiny: lineupState.allShiny, maxTaste: lineupState.allTaste, registered: game?.registeredShinyDex,
      godStat: lineupGodStat()})
      .map((mon, index) => ({...mon, virtual: true, rosterIndex: -(1000 + index)}));
  } else {
    const context = lineupState.context;
    const compatible = mon => fixedEffective.every(other => !projectionTeamError([other, mon], false, context));
    const stones = simSettings.includeMega !== false && !context?.worldBoss && game?.growthInventory
      ? eliteGrowthData.stones : [];
    raw = lineupOwnedCandidates(context).filter(mon => compatible(mon) || stones.some(({base, id}) =>
      base === mon.id && gameData.dex[id] && compatible({...mon, id, profile: gameData.dex[id]})));
  }
  const out = [];
  for (const mon of raw) {
    if (simSettings.includeMega === false && mon.profile?.mega) continue;
    if (lineupState.context?.worldBoss && arceusBaseOf(mon.id) === 493) continue;
    const key = lineupMemberKey(mon);
    if (usedKeys.has(key)) continue;
    if (!mon.virtual && usedUids.has(mon.guideUid ?? ("r:" + mon.rosterIndex))) continue;
    if (lineupExcludedMatch(mon, mon.virtual ? "v:" + mon.id : null)) continue;
    out.push(entry(mon));
  }
  return out;
}
function lineupSearchPayload(source) {
  const members = lineupEffectiveMembers();
  if (!members.length) return null;
  const context = lineupState.context;
  const fixedEntries = [];
  const emptySlots = [];
  for (let slot = 0; slot < lineupMaxSlots; slot++) {
    const mon = lineupEffectiveMember(lineupState.slots[slot]);
    if (mon) fixedEntries.push({mon: {...mon, rosterIndex: -(slot + 1)}, slot});
    else emptySlots.push(slot);
  }
  const pool = lineupFillPool(members, source);
  return {fixedMons: fixedEntries.map(entry => entry.mon), emptySlots, pool};
}

async function lineupRunFillSearch() {
  if (lineupState.busy) return;
  const members = lineupEffectiveMembers();
  if (members.length < 1 || members.length > 5 || projectionTeamError(members, false, lineupState.context)) return;
  const context = lineupState.context;
  if (!lineupIsSupported(context)) return;
  const source = lineupState.searchSource;
  const payload = lineupSearchPayload(source);
  if (!payload?.pool.length) {
    const status = rankNode("lineup-status");
    if (status) { status.dataset.ownMessage = "1"; status.textContent = "빈 자리에 넣을 후보가 없어요. 제외 목록을 해제하거나 후보 가정을 바꿔 보세요."; }
    lineupState.fillResult = null;
    renderLineupEditor();
    return;
  }
  const signature = lineupDraftSignature();
  const requestId = ++lineupState.requestId;
  lineupState.busy = "fill";
  lineupState.draftAtSearch = signature;
  const status = rankNode("lineup-status");
  // 버튼을 누른 즉시 상태 문구 + <progress> 바를 띄운다(issue #76 steering).
  lineupProgressShow("빈 자리 조합 탐색");
  renderLineupEditor();
  let worker;
  try { worker = createSimulationWorker(); } catch {
    lineupState.busy = null;
    lineupProgressClear();
    if (status) status.textContent = "조합 탐색을 시작하지 못했어요.";
    renderLineupEditor();
    return;
  }
  lineupState.worker = worker;
  const lookup = new Map(payload.pool.map(({mon}) => [mon.rosterIndex, mon]));
  // The context already carries the normalized opponent snapshot (modeKind/threat/
  // screen.chroma) built by currentLineupContext(), the same one team comparison uses.
  // v0.5.6 (issue #76): 본 비교(elite)와 같은 메가진화 폼 후보·제외 목록을 넘긴다.
  const screen = {...context.screen, currentTeam: [], includeMega: simSettings.includeMega !== false,
    megaInventory: source === "all" ? null : lineupMegaInventory(),
    excludeSpec: lineupExclusionSpec(),
    exactProjection: false, fullDexProjection: source === "all", projectionAlternatives: false, chroma: context.screen.chroma ?? null};
  const threat = {...context.threat};
  const finish = () => { if (lineupState.busy === "fill") lineupState.busy = null; };
  const release = () => {
    finish();
    lineupProgressClear();
    if (lineupState.worker === worker) lineupState.worker = null;
    if (lineupState.draftAtSearch === signature) lineupState.draftAtSearch = null;
    try { worker.terminate(); } catch {}
  };
  worker.onmessage = ({data}) => {
    if (requestId !== lineupState.requestId || lineupState.busy !== "fill" || lineupState.worker !== worker) {
      if (lineupState.worker === worker) lineupState.worker = null;
      try { worker.terminate(); } catch {}
      return;
    }
    if (data.searchProgress) {
      lineupProgressUpdate(data.searchProgress);
      return;
    }
    release();
    if (data.error || !data.result) {
      if (status) { status.dataset.ownMessage = "1"; status.textContent = data.message ?? "빈 자리 조합 탐색을 마치지 못했어요."; }
      renderLineupEditor();
      return;
    }
    if (signature !== lineupDraftSignature()) {
      lineupState.fillResult = null;
      if (status) { status.dataset.ownMessage = "1"; status.textContent = "편성이 바뀌어 이전 탐색 결과를 버렸어요. 다시 탐색해 주세요."; }
      renderLineupEditor();
      return;
    }
    lineupState.fillResult = {...data.result, signature, requestId, source};
    lineupState.fillLookup = lookup;
    if (status) { status.dataset.ownMessage = "1"; status.textContent = ""; }
    renderLineupEditor();
  };
  worker.onerror = () => {
    if (requestId !== lineupState.requestId || lineupState.worker !== worker) return;
    release();
    if (status) { status.dataset.ownMessage = "1"; status.textContent = "빈 자리 조합 탐색을 마치지 못했어요. 다시 시도해 주세요."; }
    renderLineupEditor();
  };
  try {
    worker.postMessage({kind: "lineup-fill", requestId, modeKind: context.mode, threat, screen,
      candidates: payload.fixedMons, fillMons: payload.pool.map(({mon}) => mon),
      opponentTier: context.opponentStage ?? null, trials: simSettings.directTrials, deep: true,
      candidateRules: simCandidateRules()});
  } catch {
    release();
    if (status) status.textContent = "빈 자리 조합 탐색을 시작하지 못했어요.";
    renderLineupEditor();
  }
}
function lineupApplyCombo(combo, result) {
  if (!result || result.signature !== lineupDraftSignature()) {
    const status = rankNode("lineup-status");
    if (status) { status.dataset.ownMessage = "1"; status.textContent = "편성이 바뀌어 오래된 조합은 적용할 수 없어요. 다시 탐색해 주세요."; }
    renderLineupEditor();
    return;
  }
  const emptySlots = [];
  for (let slot = 0; slot < lineupMaxSlots; slot++) if (!lineupState.slots[slot]?.base) emptySlots.push(slot);
  if (!Array.isArray(combo.fills) || combo.fills.length !== emptySlots.length) return;
  const lookup = lineupState.fillLookup;
  emptySlots.forEach((slot, i) => {
    const rosterIndex = combo.fills[i];
    let mon = lookup?.get(rosterIndex);
    if (!mon) return;
    // v0.5.6 (issue #76): 워커가 만든 메가진화 폼 후보(formFrom)는 같은 rosterIndex 의
    // 보유 개체를 폼 ID(speciesId)로 바꿔 적용한다.
    const speciesId = combo.fillSpecies?.[i] ?? null;
    if (speciesId != null && Number(mon.id) !== Number(speciesId)) {
      const profile = gameData.dex[speciesId];
      if (!profile) return;
      mon = {...mon, id: speciesId, profile, formFrom: combo.fillForms?.[i] ?? mon.id};
    }
    const snapshot = lineupSnapshotFromRoster(mon, slot);
    if (snapshot) lineupState.slots[slot] = {base: snapshot, override: null, missing: false};
  });
  lineupState.fillResult = null;
  lineupState.fillLookup = null;
  const status = rankNode("lineup-status");
  if (status) { status.dataset.ownMessage = "1"; status.textContent = "빈자리만 채웠어요. ‘현재 편성 승률 계산’으로 다시 검증할 수 있어요."; }
  renderLineupEditor();
}

function lineupExactPayload() {
  const members = lineupEffectiveMembers();
  const context = lineupState.context;
  if (!context) return null;
  // v0.5.0 review #5: mode-aware validation (elite / legendary Mega capture allow
  // 1..6 members with empty slots; full-six modes keep the old rule).
  const error = typeof projectionLineupError === "function"
    ? projectionLineupError(members, context)
    : (members.length !== lineupMaxSlots ? "포켓몬 6마리를 선택해 주세요." : projectionTeamError(members, false, context));
  if (error) return null;
  const screen = {...context.screen, currentTeam: [], formCandidates: [], megaInventory: null,
    diagnosticCapture: false, exactProjection: true, fullDexProjection: false, projectionAlternatives: false,
    chroma: context.screen.chroma ?? null};
  const threat = {...context.threat};
  return {members, screen, threat, modeKind: context.mode, opponentTier: context.opponentStage ?? null};
}
function lineupStartCalculation() {
  if (lineupState.busy === "exact") {
    const status = rankNode("lineup-status");
    lineupStopWorker();
    if (status) { status.dataset.ownMessage = "1"; status.textContent = "가상 편성 계산을 취소했어요."; }
    renderLineupEditor();
    return;
  }
  if (lineupState.busy) return;
  const payload = lineupExactPayload();
  if (!payload) return;
  const context = lineupState.context;
  const signature = lineupDraftSignature();
  const requestId = ++lineupState.requestId;
  lineupState.busy = "exact";
  lineupState.draftAtSearch = signature;
  lineupState.lastCalcSignature = signature;
  const status = rankNode("lineup-status");
  lineupProgressShow(`가상 편성 ${payload.members.length}마리 · ${Number(simSettings.directTrials).toLocaleString("ko-KR")}회 검증`);
  renderLineupEditor();
  let worker;
  try { worker = createSimulationWorker(); } catch {
    lineupState.busy = null;
    lineupState.draftAtSearch = null;
    lineupProgressClear();
    if (status) status.textContent = "계산을 시작하지 못했어요.";
    renderLineupEditor();
    return;
  }
  lineupState.worker = worker;
  const snapshotTeam = payload.members.map(mon => ({...mon}));
  const finish = () => { if (lineupState.busy === "exact") lineupState.busy = null; };
  const release = () => {
    finish();
    lineupProgressClear();
    if (lineupState.worker === worker) lineupState.worker = null;
    if (lineupState.draftAtSearch === signature) lineupState.draftAtSearch = null;
    try { worker.terminate(); } catch {}
  };
  worker.onmessage = ({data}) => {
    if (requestId !== lineupState.requestId || lineupState.busy !== "exact" || lineupState.worker !== worker) {
      if (lineupState.worker === worker) lineupState.worker = null;
      try { worker.terminate(); } catch {}
      return;
    }
    if (data.searchProgress) {
      lineupProgressUpdate(data.searchProgress);
      return;
    }
    release();
    if (data.error || !data.result) {
      if (status) { status.dataset.ownMessage = "1"; status.textContent = data.message ?? "가상 편성 계산을 마치지 못했어요."; }
      renderLineupEditor();
      return;
    }
    lineupState.lastCalc = {result: data.result, signature, context: {...context}, members: snapshotTeam};
    if (signature !== lineupDraftSignature()) {
      if (status) { status.dataset.ownMessage = "1"; status.textContent = "편성이 바뀌어 계산 결과를 버렸어요. 다시 계산해 주세요."; }
      renderLineupEditor();
      return;
    }
    if (typeof renderLineupCalculation === "function") renderLineupCalculation(lineupState.lastCalc);
    lineupClose({restore: false});
  };
  worker.onerror = () => {
    if (requestId !== lineupState.requestId || lineupState.worker !== worker) return;
    release();
    if (status) { status.dataset.ownMessage = "1"; status.textContent = "가상 편성 계산을 마치지 못했어요. 다시 시도해 주세요."; }
    renderLineupEditor();
  };
  try { worker.postMessage({kind: "lineup-exact", requestId, modeKind: payload.modeKind, candidates: snapshotTeam,
    threat: payload.threat, screen: payload.screen, opponentTier: payload.opponentTier ?? null,
    trials: simSettings.directTrials, deep: true, candidateRules: simCandidateRules()}); } catch {
    release();
    if (status) status.textContent = "계산을 시작하지 못했어요.";
    renderLineupEditor();
  }
}

/* "다른 팀 찾기": re-search the whole team using the owned-V or full-dex-V projection. */
function lineupStartSearch(source = lineupState.searchSource) {
  if (lineupState.busy) return;
  const context = lineupState.context;
  if (!lineupIsSupported(context)) return;
  // v0.5.6 (issue #76 steering): 라디오로 고른 후보 풀(owned / ownedV / all)에서 팀 전체를 다시 찾는다.
  const poolSource = ["owned", "ownedV", "all"].includes(source) ? source : "ownedV";
  const owned = poolSource !== "all";
  const projectedRank = poolSource === "ownedV";
  // Owned search uses the same battle-eligibility flags as fill search; lent copies
  // are allowed only when friend lending is on and keep their actual rank/bonuses.
  // v0.5.6 (issue #76): 후보 제외 목록과 메가진화 추천 설정을 탐색 풀에도 적용한다.
  // 전체 도감 V 가상 후보는 virtual 표시와 고정 자리와 겹치지 않는 rosterIndex 를 받는다.
  const pool = (owned
    ? lineupOwnedCandidates(context).map(mon => projectedRank && !mon.lent ? {...mon, rank: 5, level: 100} : mon)
    : projectionAllMembers({shiny: lineupState.allShiny, maxTaste: lineupState.allTaste, registered: game?.registeredShinyDex,
      godStat: lineupGodStat()})
      .map((mon, index) => ({...mon, virtual: true, rosterIndex: -(1000 + index)})))
    .filter(mon => (simSettings.includeMega !== false || !mon.profile?.mega) &&
      (!context?.worldBoss || arceusBaseOf(mon.id) !== 493) &&
      !lineupExcludedMatch(mon, mon.virtual ? "v:" + mon.id : null));
  if (!pool.length) {
    const status = rankNode("lineup-status");
    if (status) { status.dataset.ownMessage = "1"; status.textContent = owned ? "추천 조건을 충족하는 포켓몬이 없어요. " + simCandidateShortageHint() : "전체 도감 후보를 만들지 못했어요."; renderLineupEditor(); }
    return;
  }
  const requestId = ++lineupState.requestId;
  lineupState.searchSource = poolSource;
  const signature = lineupDraftSignature();
  lineupState.busy = "search";
  lineupState.draftAtSearch = signature;
  const status = rankNode("lineup-status");
  // 버튼을 누른 즉시 상태 문구 + <progress> 바를 띄우고, 실행 가정도 함께 알린다.
  lineupProgressShow(poolSource === "all" ? "전체 도감 V 팀 탐색 · 미보유 포함 · 최종진화체만 · Lv.100/랭크 V"
    : poolSource === "ownedV" ? "내 보유 V 팀 탐색 · Lv.100 · 랭크 V 가정 (대여는 실제 유지)"
    : "내 보유 팀 탐색 · 실제 랭크·레벨");
  renderLineupEditor();
  let worker;
  try { worker = createSimulationWorker(); } catch { lineupState.busy = null; lineupState.draftAtSearch = null; lineupProgressClear(); renderLineupEditor(); return; }
  lineupState.worker = worker;
  const finish = () => { if (lineupState.busy === "search") lineupState.busy = null; };
  const release = () => {
    finish();
    lineupProgressClear();
    if (lineupState.worker === worker) lineupState.worker = null;
    if (lineupState.draftAtSearch === signature) lineupState.draftAtSearch = null;
    try { worker.terminate(); } catch {}
  };
  worker.onmessage = ({data}) => {
    if (requestId !== lineupState.requestId || lineupState.busy !== "search" || lineupState.worker !== worker) {
      if (lineupState.worker === worker) lineupState.worker = null;
      try { worker.terminate(); } catch {}
      return;
    }
    if (data.searchProgress) {
      lineupProgressUpdate(data.searchProgress);
      return;
    }
    release();
    if (data.error || !data.result) {
      if (status) { status.dataset.ownMessage = "1"; status.textContent = data.message ?? "팀 탐색을 마치지 못했어요."; }
      renderLineupEditor();
      return;
    }
    if (signature !== lineupDraftSignature()) {
      if (status) { status.dataset.ownMessage = "1"; status.textContent = "탐색 조건이 바뀌었어요. 다시 찾아 주세요."; }
      renderLineupEditor();
      return;
    }
    // Replace the draft with the searched team as virtual/snapshot base slots.
    const scenario = data.result.scenarios?.[0] ?? data.result[0];
    const team = scenario?.best?.team ?? [];
    if (!team.length) {
      if (status) { status.dataset.ownMessage = "1"; status.textContent = "출전 가능한 조합을 찾지 못했어요."; }
      renderLineupEditor();
      return;
    }
    const byRoster = new Map(pool.map(mon => [mon.rosterIndex, mon]));
    const slots = Array.from({length: lineupMaxSlots}, () => null);
    team.forEach((member, slot) => {
      const mon = byRoster.get(member.id);
      if (!mon) return;
      const base = {...mon, id: member.speciesId ?? mon.id, profile: gameData.dex[member.speciesId ?? mon.id] ?? mon.profile,
        ...(member.formFrom ? {formFrom: member.formFrom} : {}), slot, rosterIndex: mon.rosterIndex, bannedMoves: [...(mon.bannedMoves ?? [])],
        taste: mon.taste ? {h: mon.taste.h, up: {...mon.taste.up}} : null};
      slots[slot] = {base, override: null, missing: false};
    });
    lineupState.slots = slots;
    lineupState.fillResult = null;
    if (status) { status.dataset.ownMessage = "1"; status.textContent = poolSource === "all" ? "전체 도감 V 탐색 결과를 초안에 불러왔어요. 미보유 포함 · 최종진화체만 · Lv.100·랭크 V 가상 개체예요."
      : poolSource === "ownedV" ? "내 보유 V 탐색 결과를 초안에 불러왔어요. 보유 개체는 Lv.100·랭크 V로 가정했어요(대여 개체는 실제 랭크·레벨 그대로)."
      : "내 보유 탐색 결과를 초안에 불러왔어요. 실제 랭크·레벨 그대로예요."; }
    renderLineupEditor();
  };
  worker.onerror = () => {
    if (requestId !== lineupState.requestId || lineupState.worker !== worker) return;
    release();
    if (status) { status.dataset.ownMessage = "1"; status.textContent = "팀 탐색을 마치지 못했어요. 다시 시도해 주세요."; }
    renderLineupEditor();
  };
  // v0.5.6 (issue #76): 내 보유 V 탐색은 본 비교처럼 보유 개체의 메가진화 폼
  // 후보(formCandidates + megaInventory)를 함께 평가한다(전체 도감 V는 풀에 이미 포함).
  try { worker.postMessage({kind: owned ? "elite-rank-five" : "elite-rank-five-all", requestId,
    candidates: pool, threat: context.threat, keepRank: poolSource === "owned",
    screen: {...context.screen, currentTeam: [], includeMega: simSettings.includeMega !== false,
      megaInventory: owned ? lineupMegaInventory() : null,
      excludeSpec: lineupExclusionSpec()},
    opponentTier: context.opponentStage ?? null, trials: simSettings.generalTrials, deep: true,
    candidateRules: simCandidateRules()}); } catch {
    release();
    if (status) status.textContent = "팀 탐색을 시작하지 못했어요.";
    renderLineupEditor();
  }
}

function lineupOpenBlank() {
  const context = currentLineupContext();
  if (!lineupIsSupported(context)) { if (typeof message === "function") message(lineupSupportNote); return; }
  if (lineupState.open && lineupState.source === "blank" &&
      lineupState.context?.mode === context.mode && lineupState.context.target === context.target &&
      lineupState.context.opponentStage === context.opponentStage) {
    rankNode("lineup-editor")?.scrollIntoView?.({block: "start"});
    return;
  }
  const opened = openLineupEditor({source: "blank", team: [], context});
  if (!opened) return;
  // Restore the legacy v1 rank-five draft once, without reviving the old tab.
  if (rankLegacyDraft?.some(row => row && row.id) && !lineupEffectiveMembers().length) {
    rankLegacyDraft.forEach((row, slot) => {
      if (!row?.id || !gameData.dex[row.id]) return;
      const virtual = lineupVirtualMember(slot, {id: row.id, rank: row.rank, shiny: row.shiny, taste: row.taste});
      if (virtual) lineupState.slots[slot] = {base: virtual, override: null, missing: false};
    });
    rankLegacyDraft = null;
    rememberLineupOriginal();
    renderLineupEditor();
  }
}

/* ---------- saved entry library (v2 schema + v1 migration) ---------- */
function rankEntrySnapshotFromMon(mon, slot) {
  if (!mon) return null;
  const id = mon.speciesId ?? mon.id;
  const profile = gameData.dex[id] ?? mon.profile;
  const shiny = Boolean(mon.shiny) && projectionCanShiny(id);
  return {slot, id, uid: mon.guideUid ?? mon.uid ?? null,
    rosterIndex: mon.rosterIndex ?? null, virtual: Boolean(mon.virtual),
    lent: Boolean(mon.lent), lentFrom: mon.lentFrom ?? null, friendName: mon.friendName ?? null,
    level: Math.max(1, Math.min(100, Number(mon.level) || 100)),
    rank: Math.max(0, Math.min(5, Number(mon.rank) || 0)), rankKnown: mon.rankKnown !== false,
    shiny, shinyBonus: shiny ? (mon.shinyBonus ?? (mon.lent ? .1 : projectionShinyBonus(id, game?.registeredShinyDex))) : null,
    shinyBonusEstimated: Boolean(mon.shinyBonusEstimated) && shiny,
    statMult: Number.isFinite(mon.statMult) && mon.statMult > 0 ? mon.statMult : 1,
    taste: mon.taste ? {h: mon.taste.h, up: {...mon.taste.up}} : null,
    bannedMoves: Array.isArray(mon.bannedMoves) ? [...mon.bannedMoves] : [],
    lootBonus: mon.lootBonus ?? 0, profile};
}
function rankEntryLibrarySignature(entry) {
  return JSON.stringify([entry.target, entry.tier, entry.mode, entry.label,
    entry.team.map(mon => [mon.id, mon.uid, mon.level, mon.rank, mon.shiny, mon.shinyBonus, mon.shinyBonusEstimated,
      mon.statMult, mon.taste, mon.bannedMoves, mon.lent, mon.virtual, mon.rosterIndex])]);
}
function rankSaveEntry(label, result, lookup, context = {}) {
  if (!result?.team?.length) return;
  const mode = context.mode ?? (typeof mode !== "undefined" ? mode : game?.screen?.mode) ?? "elite";
  const contextObject = context.context ?? (typeof currentLineupContext === "function" ? currentLineupContext() : null);
  const target = context.target ?? contextObject?.target ?? game?.screen?.target ?? null;
  const tier = context.tier ?? contextObject?.opponentStage ?? null;
  const boss = gameData.dex[target]?.name ?? context.boss ?? contextObject?.bossName ?? "";
  const team = result.team.map((member, slot) => {
    const mon = lookup(member.id);
    if (!mon) return null;
    const snap = rankEntrySnapshotFromMon(member.speciesId ? {...mon, id: member.speciesId} : mon, slot);
    return snap;
  });
  if (team.some(mon => !mon)) return;
  const summary = {wins: result.wins ?? null, trials: result.trials ?? result.hours ?? null, damage: result.damage ?? null,
    clearSeconds: result.clearSeconds ?? null, lossSeconds: result.lossSeconds ?? null, mean: result.mean ?? null};
  const entry = {schema: 2, key: "", target, tier, mode, label, boss, team, summary, date: Date.now(),
    opponentStage: contextObject?.opponentStage ?? context.tier ?? null,
    legendaryMega: Boolean(contextObject?.legendaryMega), virtual: Boolean(context.virtual || result.source === "lineup"),
    excluded: context.excluded ?? [], projection: Boolean(context.projection)};
  entry.key = rankEntryLibrarySignature(entry);
  const previous = rankEntryLibrary;
  rankEntryLibrary = [entry, ...previous.filter(row => row.key !== entry.key)];
  const ok = rankEntryHistoryWrite();
  if (!ok) rankEntryLibrary = previous;
  rankRenderEntryLibrary(ok ? "엔트리를 저장했어요." : "저장하지 못했어요. 브라우저 저장공간을 확인해 주세요.");
  const panel = rankNode("rank-entry-library");
  if (ok && panel) panel.open = true;
}
function rankEntryHistoryWrite() {
  try { localStorage.setItem(rankEntryLibraryKeyV2, JSON.stringify(rankEntryLibrary)); return true; } catch { return false; }
}
function rankEntryMigrateV1(row) {
  if (!row?.key || !Array.isArray(row.team) || !row.team.every(mon => gameData.dex[mon.id]) || !row.summary) return null;
  const team = row.team.map((mon, slot) => ({
    slot, id: mon.id, uid: null, rosterIndex: null, virtual: false, legacyV1: true,
    lent: false, level: Math.max(1, Math.min(100, Number(mon.level) || 100)),
    rank: Math.max(0, Math.min(5, Number(mon.rank) || 0)), rankKnown: true,
    shiny: Boolean(mon.shiny), shinyBonus: null, shinyBonusEstimated: false,
    statMult: 1, taste: mon.taste ?? null, bannedMoves: [], lootBonus: 0,
  }));
  const entry = {schema: 2, key: "v1:" + row.key, target: row.target ?? null, tier: row.tier ?? null,
    mode: "elite", label: row.label ?? "", boss: row.boss ?? "", team, summary: row.summary, date: row.date ?? 0,
    opponentStage: row.tier ?? null, legendaryMega: false, virtual: Boolean(row.projection), legacyV1: true,
    restoreNote: "v1 저장 엔트리예요. 레벨·랭크·이로치·포록만 복원했고 대여 보너스·금지기 등은 원래 엔트리에서 확인할 수 없어요."};
  return entry;
}
function rankEntryHistoryLoad() {
  try {
    const stored = JSON.parse(localStorage.getItem(rankEntryLibraryKeyV2));
    if (Array.isArray(stored)) {
      rankEntryLibrary = stored.filter(row => row?.key && Array.isArray(row.team) && row.summary);
      return;
    }
  } catch {}
  try {
    const legacy = JSON.parse(localStorage.getItem(rankEntryLibraryKey));
    if (Array.isArray(legacy)) {
      rankEntryLibrary = legacy.map(rankEntryMigrateV1).filter(Boolean);
      if (rankEntryLibrary.length) rankEntryHistoryWrite();
    }
  } catch {}
  try {
    const draft = JSON.parse(localStorage.getItem(rankCustomStorage));
    if (Array.isArray(draft) && draft.length === 6) rankLegacyDraft = draft;
  } catch {}
}
function rankRenderEntryLibrary(status = "") {
  const root = rankNode("rank-entry-library-list");
  if (!root) return;
  const title = rankNode("rank-entry-library-title");
  if (title) title.textContent = `저장한 엔트리 (${rankEntryLibrary.length})`;
  const statusNode = rankNode("rank-entry-library-status");
  if (statusNode) statusNode.textContent = status;
  root.replaceChildren();
  if (!rankEntryLibrary.length) {
    const p = document.createElement("p");
    p.className = "detail";
    p.textContent = "시뮬레이션 결과나 가상 편성에서 엔트리를 저장하면 여기에 표시돼요.";
    root.append(p);
    return;
  }
  for (const entry of rankEntryLibrary) {
    const details = document.createElement("details");
    details.className = "rank-saved-entry";
    const heading = document.createElement("summary");
    const date = new Date(entry.date);
    heading.textContent = [entry.boss, entry.label, entry.summary.trials && Number.isFinite(entry.summary.wins) ? simulationWinRate(entry.summary) : null,
      Number.isFinite(entry.date) && entry.date ? date.toLocaleDateString("ko-KR", {month: "numeric", day: "numeric"}) : null].filter(Boolean).join(" · ");
    details.append(heading);
    const result = entry.summary;
    if (result.trials && Number.isFinite(result.wins)) simulationLine(details, `승률 ${simulationWinRate(result)}${clearTimeLabel(result)} · ${result.trials}회`);
    if (Number.isFinite(result.damage)) simulationLine(details, `평균 보스 HP ${Math.round(result.damage * 100)}% 피해`);
    if (Number.isFinite(result.mean)) simulationLine(details, `평균 ${result.mean.toFixed(1)}층`);
    if (entry.legacyV1) simulationLine(details, "v1 저장 엔트리 · 레벨·랭크·이로치·포록만 복원되며 대여 보너스·금지기 등은 복원할 수 없어요.");
    for (const mon of entry.team) {
      const p = document.createElement("p");
      const name = gameData.dex[mon.id]?.name ?? `도감 #${mon.id}`;
      const text = `${name} · Lv.${mon.level} · 랭크 ${["0", "I", "II", "III", "IV", "V"][mon.rank]}${mon.lent ? " · 대여" : ""}${mon.taste ? " · " + rankTasteSummary(mon.id, mon.taste, true) : ""}${entry.legacyV1 ? "" : " · 동일 스냅샷 복원"}`;
      if (globalThis.pokemonIcons?.label) globalThis.pokemonIcons.label(p, mon.id, text, mon.shiny); else p.textContent = text;
      details.append(p);
    }
    const actions = document.createElement("div");
    actions.className = "rank-result-actions";
    const canOpen = availableEntryContext(entry);
    if (canOpen) actions.append(rankButton("가상 편성에서 열기", () => {
      openLineupEditor({source: "entry", context: canOpen, fromEntry: entry,
        label: entry.label || entry.boss, legacyNote: entry.legacyV1 ? entry.restoreNote : ""});
    }));
    else actions.append(Object.assign(document.createElement("span"), {className: "detail",
      textContent: "이 엔트리는 현재 게임 대상과 맞지 않아 동일 조건으로 다시 검증할 수 없어요. 데이터는 보존돼요."}));
    actions.append(rankButton("삭제", () => {
      const old = rankEntryLibrary;
      rankEntryLibrary = old.filter(row => row.key !== entry.key);
      if (!rankEntryHistoryWrite()) { rankEntryLibrary = old; rankRenderEntryLibrary("삭제하지 못했어요."); }
      else rankRenderEntryLibrary();
    }));
    details.append(actions);
    root.append(details);
  }
}
function availableEntryContext(entry) {
  const context = currentLineupContext();
  // A saved entry can only be re-verified under the same boss/stage/mode currently selected.
  if (!context || !lineupIsSupported(context)) return null;
  if (Number(entry.target ?? 0) !== Number(context.target ?? 0)) return null;
  if (entry.mode && entry.mode !== context.mode) return null;
  if (entry.tier != null && context.opponentStage != null && Number(entry.tier) !== Number(context.opponentStage)) return null;
  return {...context, label: entry.label || context.label};
}

/* ---------- bindings ---------- */
function bindRankProjectionPanel() {
  rankEntryHistoryLoad();
  rankRenderEntryLibrary();
  rankNode("lineup-close")?.addEventListener("click", () => lineupClose());
  rankNode("lineup-all-v")?.addEventListener("click", lineupAllV);
  rankNode("lineup-restore")?.addEventListener("click", lineupRestoreOriginal);
  rankNode("lineup-clear-slots")?.addEventListener("click", lineupClearSlots);
  rankNode("lineup-offensive-taste")?.addEventListener("click", lineupApplyOffensiveTaste);
  rankNode("lineup-fill-search")?.addEventListener("click", () => void lineupRunFillSearch());
  rankNode("lineup-calculate")?.addEventListener("click", lineupStartCalculation);
  rankNode("lineup-team-search")?.addEventListener("click", () => lineupStartSearch(lineupState.searchSource));
  for (const source of ["owned", "ownedV", "all"]) {
    rankNode("lineup-pool-" + source)?.addEventListener("change", ({target}) => {
      if (!target.checked) return;
      lineupState.searchSource = source;
      lineupDraftChanged();
    });
  }
  rankNode("lineup-all-shiny")?.addEventListener("change", ({target}) => { lineupState.allShiny = target.checked; lineupDraftChanged(); });
  rankNode("lineup-all-taste")?.addEventListener("change", ({target}) => { lineupState.allTaste = target.checked; lineupDraftChanged(); });
  rankNode("rank-exclusion-clear")?.addEventListener("click", () => { lineupState.excluded = lineupState.excluded.filter(row => row.type !== "species"); renderLineupEditor(); });
  rankNode("rank-fill-exclusion-clear")?.addEventListener("click", () => { lineupState.excluded = []; lineupDraftChanged(); });
  rankNode("rank-custom-search")?.addEventListener("input", lineupRenderPicker);
  rankNode("rank-custom-close")?.addEventListener("click", lineupClosePicker);
  rankNode("lineup-blank")?.addEventListener("click", lineupOpenBlank);
}
