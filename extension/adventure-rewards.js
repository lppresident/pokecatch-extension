"use strict";

function megaStoneRatesLabel(rates) {
  const format = new Intl.NumberFormat("ko-KR", {style: "percent", maximumFractionDigits: 2});
  return rates.map(({shiny, owned, p, baseP, dry, boosted, guaranteedAt}) => {
    const prefix = shiny ? "이로치 " : "일반 ";
    if (owned) return prefix + "획득 완료";
    const rate = format.format(p);
    if (!supplementalOptions.megaDropPity || !(baseP < 1) || !Number.isFinite(guaranteedAt)) return prefix + rate + (boosted ? " ↑" : "");
    if (p >= 1) return prefix + rate + " (다음 확정)";
    const misses = Math.max(0, Math.floor(Number(dry) || 0));
    return prefix + rate + (boosted ? "↑" : "") + " (" + misses + "/" + guaranteedAt + "회)";
  }).join(" · ");
}

function megaStoneSpotRateLabel(stone) {
  const format = new Intl.NumberFormat("ko-KR", {style: "percent", maximumFractionDigits: 2});
  const rate = "챕터 시작 시 " + format.format(stone.p);
  if (!supplementalOptions.megaDropPity || !(stone?.baseP < 1) || !Number.isFinite(stone.guaranteedAt)) return rate + (stone.boosted ? " (연속 미획득 보정)" : "");
  if (stone.p >= 1) return rate + " (다음 확정)";
  const dry = Math.max(0, Math.floor(Number(stone.dry) || 0));
  return rate + (stone.boosted ? "↑" : "") + " (" + dry + "/" + stone.guaranteedAt + "회)";
}

function megaStoneDropRateLabel(reward) {
  const format = new Intl.NumberFormat("ko-KR", {style: "percent", maximumFractionDigits: 2});
  const rate = "격파당 " + format.format(reward.p);
  if (!supplementalOptions.megaDropPity || !(reward?.baseP < 1) || !Number.isFinite(reward.guaranteedAt)) return rate + (reward.boosted ? " (연속 미획득 보정)" : "");
  if (reward.p >= 1) return rate + " (다음 확정)";
  const dry = Math.max(0, Math.floor(Number(reward.dry) || 0));
  return rate + (reward.boosted ? "↑" : "") + " (" + dry + "/" + reward.guaranteedAt + "회)";
}

const renderAdventureRewards = (() => {
  const panel = document.getElementById("adventure-rewards");
  const status = document.getElementById("adventure-stone-status");
  const summary = document.getElementById("adventure-reward-summary");
  const results = document.getElementById("adventure-reward-results");
  let previous = "";

  const extraNames = {"soul": "영혼", "devon-scope": "데본스코프"};
  const pokemon = ids => (ids ?? []).map(id => gameData.dex[id]?.name ?? ("도감 #" + id)).join("·");
  const itemName = key => key.startsWith("egg:") ? pokemon([key.slice(4)]) + " 알"
    : extraNames[key] ?? farmMeterItemNames[key] ?? key;
  const names = keys => keys.map(itemName).join(" / ");
  const weather = key => adventureItemData.weather[key] ?? key;
  const percent = p => new Intl.NumberFormat("ko-KR", {style: "percent", maximumFractionDigits: 2}).format(p);
  function row(list, name, detail, variant) {
    const item = document.createElement("li");
    if (variant) item.dataset.state = variant;
    const title = document.createElement("strong");
    title.textContent = name;
    const text = document.createElement("span");
    text.textContent = detail;
    item.append(title, text);
    list.append(item);
  }

  function questConditions(rule) {
    const badge = Object.values(adventureItemData.champions).find(entry => entry.badge === rule.badge);
    const conditions = [
      rule.badge && ((badge?.name ?? rule.badge) + " 클리어"),
      rule.owns?.length && (pokemon(rule.owns) + " 보유"),
      rule.team?.length && (pokemon(rule.team) + " 팀에 넣기"),
      rule.day && weather("day"),
      rule.skies?.length && rule.skies.map(weather).join(" 또는 "),
      rule.eggs && ("리그 클리어 이후 알 " + rule.eggs + "개 부화"),
      rule.upTo && ("최대 " + rule.upTo + "개까지"),
    ];
    return conditions.filter(Boolean);
  }

  return data => {
    const {mapStones = [], fixed = [], conditional = [], story = [], drops = [], collections = [], timed = [], rotom = null} = data ?? {};
    const showMega = supplementalOptions.megaInfo;
    const showRotom = Boolean(supplementalOptions.dailyFieldRotom && rotom);
    // Static rotom nodes in adv.nodes (present / passed) keep the v0.4.72 rows. Without one,
    // roster.js only sends `missing` forms whose chapter, once-gift, prerequisite and current
    // game time/weather match, so nothing is shown on chapters where Rotom cannot appear now.
    const rotomRows = showRotom ? (rotom.nodes?.length
      ? rotom.nodes.slice().sort((a, b) => Number(b.remaining) - Number(a.remaining))
      : (rotom.missing ?? []).map(form => ({name: form.name, place: form.place, remaining: false,
        missing: true, chance: form.chance}))) : [];
    const visibleStory = showMega ? story : story.flatMap(reward => {
      const keys = reward.keys.filter(key => !adventureItemData.megaStoneKeys?.includes(key));
      return keys.length ? [{...reward, keys}] : [];
    });
    const count = fixed.length + conditional.length + visibleStory.length + collections.length +
      (showMega ? mapStones.length + drops.length + timed.length : 0) + rotomRows.length;
    panel.hidden = count === 0;
    status.hidden = !(showMega && mapStones.length > 0) && rotomRows.length === 0;
    const signature = JSON.stringify([data ?? null, supplementalOptions.megaInfo, supplementalOptions.megaDropPity,
      Boolean(supplementalOptions.dailyFieldRotom)]);
    if (previous === signature) return;
    previous = signature;
    status.replaceChildren();
    results.replaceChildren();
    if (!count) return;
    summary.textContent = "획득 조건 보기 · " + count + "건";
    for (const node of rotomRows) {
      const chance = Number(node.chance) || 0.25;
      const detail = node.missing
        ? [node.place, "이번 모험에 없음", "챕터 시작 때 " + percent(chance) + (chance >= 1 ? " 등장" : " 재판정")]
          .filter(Boolean).join(" · ")
        : node.remaining
          ? ["있음", node.place, "이번 모험 ? 노드"].filter(Boolean).join(" · ")
          : ["이미 지나감", node.place].filter(Boolean).join(" · ");
      row(status, node.name ?? "로토무", detail, node.remaining ? "ready" : "waiting");
    }
    const visibleStones = showMega ? mapStones.slice() : [];
    for (const stone of visibleStones.sort((a, b) => Number(b.pending) - Number(a.pending) || Number(b.waiting) - Number(a.waiting))) {
      const [text, variant] = mapStoneStatus(stone, pokemon, weather);
      row(status, itemName(stone.key), text, variant);
      const criteria = ["지도 ?", stone.place, "칼로스 리그 클리어",
        stone.team.length && (pokemon(stone.team) + " 포함"), stone.when && weather(stone.when),
        megaStoneSpotRateLabel(stone),
        "판정 간격 전투 " + stone.gap + "회"];
      row(results, itemName(stone.key), criteria.filter(Boolean).join(" · "));
    }
    for (const {key, count, have, need, place} of fixed) {
      row(results, itemName(key), [place, count + "개 발견 예정", "보유 " + have + "/" + need + "개"].filter(Boolean).join(" · "));
    }
    for (const reward of visibleStory) {
      const action = reward.battle ? "고정 전투 격파 후 획득" : reward.keys.length > 1 ? "스토리 보상 중 하나 선택" : "스토리에서 획득 예정";
      row(results, names(reward.keys), [reward.place, action].filter(Boolean).join(" · "));
    }
    for (const rule of conditional) {
      const draw = rule.questFind ? "챕터 시작 시 " + percent(rule.p) : Number.isFinite(rule.p) ? "아이템 칸 판정 " + percent(rule.p) : null;
      const state = rule.itemNodes ? "남은 판정 칸 " + rule.itemNodes + "개"
        : rule.questFind ? "이번 모험에 발견 위치 없음" : "이번 모험에 남은 판정 칸 없음";
      row(results, itemName(rule.key), [rule.place, ...questConditions(rule), draw, state].filter(Boolean).join(" · "));
    }
    for (const reward of collections) {
      const source = reward.type ? "신오의 야생 고스트 포켓몬 격파" : "칼로스의 야생 포켓몬 격파";
      const gate = reward.type ? (reward.missing ? "고스트 도감 조건 " + reward.missing + "종 남음" : "고스트 도감 조건 충족")
        : pokemon(reward.owns) + " 보유";
      row(results, itemName(reward.key), [source, gate, percent(reward.rate), "보유 " + reward.have + "/" + reward.need + "개"].join(" · "));
    }
    for (const reward of showMega ? drops : []) {
      row(results, names(reward.keys), [reward.place, pokemon(reward.pokemon) + " 격파",
        reward.when && (weather(reward.when) + (reward.inside ? "(실내 포함)" : "")),
        megaStoneDropRateLabel(reward),
        reward.kalosDone === false && "칼로스 리그 클리어 필요"].filter(Boolean).join(" · "));
    }
    for (const raid of showMega ? timed : []) {
      row(results, itemName(raid.key), [raid.places.join("·"), "시간제 메가 레이드",
        raid.when && weather(raid.when), "같은 색 보스 승리당 " + megaStoneRatesLabel(raid.rates),
        raid.kalosDone === false && "칼로스 리그 클리어 필요"].filter(Boolean).join(" · "));
    }
  };
})();
