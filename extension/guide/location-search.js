"use strict";

(() => {
  const root = document.querySelector("[data-location-search]");
  const data = globalThis.pokecatchLocations;
  if (!root || !data) return;

  const form = root.querySelector("form");
  const input = root.querySelector("input");
  const filter = root.querySelector("select");
  const currentOnly = root.querySelector("[data-location-current-season]");
  const seasonStatus = root.querySelector("[data-location-season]");
  const status = root.querySelector("[role=status]");
  const list = root.querySelector(".location-results");
  const build = root.querySelector("[data-location-build]");
  const more = root.querySelector("[data-location-more]");
  const normalize = value => value.normalize("NFKC").toLowerCase().replace(/[\s·()_'-]+/g, "");
  const pokemon = new Map(Object.entries(data.names).map(([id, name]) => {
    const base = data.seasonalForms?.[id];
    const keys = [name, data.aliases[id], data.names[base], data.aliases[base]];
    return [+id, keys.filter(Boolean).map(normalize)];
  }));
  const maps = data.maps.map(([region, chapter, map, position, encounters]) => ({
    region, chapter, map, position, encounters, key: normalize(map),
  }));
  maps.push(...[
    ["관동", [
      [144, "쌍둥이섬", "얼음 타입 도감 조건 충족 · 눈"],
      [145, "무인발전소", "전기 타입 도감 조건 충족 · 뇌우"],
      [146, "불꽃 동굴", "불꽃 타입 도감 조건 충족 · 화산재"],
      [150, "블루시티 동굴", "관동 리그 클리어"],
      [151, "머나먼 섬", "환상을 제외한 관동 도감 완료"],
    ]],
    ["성도", [
      [243, "성도 야외 모험", "성도 리그 클리어 이후 배회"],
      [244, "성도 야외 모험", "성도 리그 클리어 이후 배회"],
      [245, "성도 야외 모험", "성도 리그 클리어 이후 배회"],
      [249, "소용돌이섬", "프리져·썬더·파이어 보유"],
      [250, "방울탑", "라이코·앤테이·스이쿤 보유"],
      [251, "너도밤나무숲", "환상을 제외한 성도 도감 완료"],
    ]],
    ["호연", [
      [377, "사막유적", "비문 조건 · 격투 타입 포켓몬"],
      [378, "작은섬 옆굴", "비문 조건 · 기다리기"],
      [379, "고대의 무덤", "비문 조건 · 비행 타입 포켓몬"],
      [380, "호연 야외 모험", "호연 리그 클리어 이후 배회"],
      [381, "호연 야외 모험", "호연 리그 클리어 이후 배회"],
      [382, "바다의 동굴", "1~3세대 물·얼음 타입 도감 조건 충족 · 뇌우"],
      [383, "육지동굴", "1~3세대 땅·불꽃 타입 도감 조건 충족 · 쾌청"],
      [384, "하늘기둥", "그란돈·가이오가 보유"],
      [385, "소원의 정상", "환상을 제외한 호연 도감 완료"],
      [386, "탄생의 섬", "배틀타워 40층 이후 교환소에서 오로라티켓 획득 · 폼은 주간 순환"],
      [38601, "탄생의 섬", "어택폼 주간 · 엘리트 V 달성 뒤 해당 폼의 이로치 단계 해금"],
      [38602, "탄생의 섬", "디펜스폼 주간 · 엘리트 V 달성 뒤 해당 폼의 이로치 단계 해금"],
      [38603, "탄생의 섬", "스피드폼 주간 · 엘리트 V 달성 뒤 해당 폼의 이로치 단계 해금"],
    ]],
    ["신오", [
      [480, "예지의 동굴", "신오 리그 클리어 · 신오 일반 도감 75종 등록 · 눈", "글레이셔배지"],
      [481, "신오 야외 모험", "신오 리그 클리어 이후 배회"],
      [482, "입지의 동굴", "신오 리그 클리어 · 신오 트레이너 1,000명 격파", "펜배지"],
      [483, "천관산 창기둥", "유크시·엠라이트·아그놈 보유 · 금강옥 · 낮", "깨어진 세계"],
      [484, "천관산 창기둥", "유크시·엠라이트·아그놈 보유 · 백옥 · 밤", "깨어진 세계"],
      [485, "하드마운틴 깊은 곳", "1~4세대 불꽃·강철 타입 도감 조건 충족 · 화산재"],
      [486, "선단신전", "레지락·레지아이스·레지스틸을 팀에 넣고 비문 확인", "글레이셔배지"],
      [487, "귀혼동굴", "디아루가·펄기아 보유", "펜배지"],
      [488, "만월섬", "신오 리그 클리어", "마인배지"],
      [489, "키우미집", "마나피를 맡겨 피오네 알 부화", "교배"],
      [490, "220·223·226번수로", "신오 리그 클리어 후 알 20개 부화 · 해당 수로에서 마나피 알 발견", "모험 아이템"],
      [491, "신월섬", "크레세리아 보유", "마인배지"],
      [492, "꽃의 낙원", "환상을 제외한 신오 도감 완료 · 밤"],
      [493, "시작의 방", "월드보스 이벤트에서 포획 가능 상태 달성"],
    ]],
    ["하나", [
      [494, "리버티가든섬", "환상을 제외한 하나 도감 완료", "리그 이후"],
      [638, "궐수의 동굴", "1~5세대 강철 타입 도감 조건 충족", "제트배지"],
      [639, "시련의 방", "1~5세대 바위 타입 도감 조건 충족", "챔피언로드"],
      [640, "바람개비숲", "1~5세대 풀 타입 도감 조건 충족", "비틀배지"],
      [641, "하나 야외 모험", "하나 리그 클리어 이후 배회"],
      [642, "하나 야외 모험", "하나 리그 클리어 이후 배회"],
      [643, "용나선탑", "하나 리그 클리어 · 고대의 성에서 라이트스톤 획득 · 낮", "용나선탑"],
      [644, "용나선탑", "하나 리그 클리어 · 고대의 성에서 다크스톤 획득 · 밤", "용나선탑"],
      [645, "풍요의 사당", "토네로스·볼트로스를 팀에 넣고 비문 확인", "자이언트홀"],
      [646, "자이언트홀", "레시라무·제크로무 보유 · 눈", "자이언트홀"],
      [647, "설화의 습지", "코바르온·테라키온·비리디온을 팀에 넣고 비문 확인", "용나선탑"],
      [648, "뇌문시티 극장", "비크티니·케르디오 보유 · 낮", "볼트배지"],
      [649, "P2랩", "1~5세대 벌레 타입 도감 조건 충족", "자이언트홀"],
      [64901, "P2랩", "게노세크트 엘리트 II에서 아쿠아카세트 획득 · 일반 아쿠아폼과 기본 이로치 보유 시 아쿠아 이로치 레이드", "자이언트홀"],
      [64902, "P2랩", "게노세크트 엘리트 III에서 번개카세트 획득 · 일반 번개폼과 기본 이로치 보유 시 번개 이로치 레이드", "자이언트홀"],
      [64903, "P2랩", "게노세크트 엘리트 I에서 블레이즈카세트 획득 · 일반 블레이즈폼과 기본 이로치 보유 시 블레이즈 이로치 레이드", "자이언트홀"],
      [64904, "P2랩", "게노세크트 엘리트 IV에서 프리즈카세트 획득 · 일반 프리즈폼과 기본 이로치 보유 시 프리즈 이로치 레이드", "자이언트홀"],
    ]],
    ["칼로스", [
      [716, "플레어단", "플레어단 비밀기지", "전설 · 칼로스 리그 클리어 후 알 50개 부화 · 낮"],
      [717, "플레어단", "플레어단 비밀기지", "전설 · 칼로스 리그 클리어 및 포켓몬 30,000마리 쓰러뜨리기 · 밤"],
      [718, "리그 이후", "끝의 동굴", "전설 · 제르네아스와 이벨타르 보유 · 지가르데셀 100개"],
      [719, "파이트배지", "비춤의 동굴", "환상 · 멜리시 보유"],
      [720, "리그 이후", "배롱마을", "환상 · 환상 포켓몬을 제외한 칼로스 도감 69종 등록"],
      [721, "사이킥배지", "17번도로", "환상 · 칼로스의 불꽃 또는 물 타입 도감 등록(전설·환상 제외) · 눈"],
    ]],
  ].flatMap(([region, rows]) => rows.map(([id, first, second, third]) => {
    const [chapter, map, condition] = region === "칼로스" ? [first, second, third]
      : [third ?? "특수 조우", first, second];
    return {region, chapter, map, position: 0, encounters: [[id, condition]], key: normalize(map), legendary: true};
  })));
  const pageSize = 30;
  let matches = [];
  let shown = 0;
  const seasons = {spring: "봄", summer: "여름", autumn: "가을", winter: "겨울"};
  const seasonKeys = Object.keys(seasons);
  let season;
  build.textContent = "게임 빌드 " + data.build;

  function seasonLabel(availableSeasons) {
    const names = availableSeasons.map(key => seasons[key]).join("·");
    return names + (availableSeasons.includes(season) ? " · 현재 계절" : " · 현재 계절 아님");
  }

  function searchPokemon(id) {
    input.value = data.names[id];
    filter.value = "pokemon";
    search();
    input.focus();
  }

  function appendResults() {
    const end = Math.min(shown + pageSize, matches.length);
    for (const { location, title, detail, id, availableSeasons } of matches.slice(shown, end)) {
      const item = document.createElement("li");
      item.tabIndex = -1;
      const heading = document.createElement("strong");
      globalThis.pokemonIcons.label(heading, data.seasonalForms?.[id] ?? id, title);
      const path = document.createElement("span");
      path.append(globalThis.guideArt.map(location.map), [location.region, location.chapter, location.map].join(" → "));
      const note = document.createElement("small");
      const position = location.legendary ? "전설·환상 획득처" : location.position ? "맵 순서 " + location.position + "번째" : "챕터 이벤트";
      note.textContent = [position, detail, availableSeasons && seasonLabel(availableSeasons)].filter(Boolean).join(" · ");
      item.append(heading, path, note);
      if (id === undefined) {
        const wild = location.legendary ? [] : [...new Set(location.encounters.filter(([, condition, available]) =>
          condition !== "고정 조우" && !condition.endsWith("보상") &&
          (!currentOnly?.checked || !available || available.includes(season))).map(([mon]) => mon))];
        if (wild.length) {
          const preview = document.createElement("div");
          preview.className = "pokemon-preview";
          for (const mon of wild.slice(0, 8)) {
            const image = globalThis.pokemonIcons.icon(data.seasonalForms?.[mon] ?? mon);
            if (!image) continue;
            const link = document.createElement("button");
            link.type = "button";
            link.title = data.names[mon];
            link.setAttribute("aria-label", data.names[mon] + " 출현 위치 검색");
            link.append(image);
            link.addEventListener("click", () => searchPokemon(mon));
            preview.append(link);
          }
          if (wild.length > 8) preview.append(`외 ${wild.length - 8}종`);
          item.append(preview);
        }
        const seasonal = location.encounters.filter(([, , available]) =>
          available && (!currentOnly?.checked || available.includes(season)));
        if (seasonal.length) {
          const details = document.createElement("details");
          const summary = document.createElement("summary");
          summary.textContent = "계절별 출현 " + seasonal.length + "종";
          details.append(summary);
          const entries = document.createElement("div");
          entries.className = "location-seasonal";
          for (const [mon, , available] of seasonal) {
            const button = document.createElement("button");
            button.type = "button";
            button.textContent = data.names[mon] + " · " + seasonLabel(available);
            button.addEventListener("click", () => searchPokemon(mon));
            entries.append(button);
          }
          details.append(entries);
          item.append(details);
        }
      }
      list.append(item);
    }
    shown = end;
    more.hidden = shown >= matches.length;
  }

  function search() {
    const now = new Date();
    const day = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 864e5;
    season = seasonKeys[Math.floor(day / 3) % seasonKeys.length];
    if (seasonStatus) seasonStatus.textContent = "현재 게임 계절 " + seasons[season];
    const query = normalize(input.value);
    const mode = filter.value;
    const exact = [...pokemon.values()].some(keys => keys.includes(query));
    matches = [];
    list.replaceChildren();
    shown = 0;
    if (!query) {
      status.textContent = "맵이나 포켓몬 이름을 입력하세요.";
      more.hidden = true;
      return;
    }
    const seen = new Set();
    function add(location, title, detail = "", score = 0, id, availableSeasons) {
      const key = JSON.stringify([location.region, location.chapter, location.map, location.position, title, detail]);
      if (seen.has(key)) return;
      seen.add(key);
      matches.push({ location, title, detail, score, id, availableSeasons });
    }
    for (const location of maps) {
      if (mode !== "pokemon" && !location.legendary && location.key.includes(query)) {
        add(location, location.map, "", location.key === query ? 2 : 0);
      }
      if (location.legendary && mode !== "pokemon" && location.key.includes(query)) {
        for (const [id, condition] of location.encounters) add(location, data.names[id], condition, 1, id);
      }
      if (mode === "map") continue;
      for (const [id, condition, availableSeasons] of location.encounters) {
        const keys = pokemon.get(id);
        if (!keys?.some(key => exact ? key === query : key.includes(query))) continue;
        if (currentOnly?.checked && availableSeasons && !availableSeasons.includes(season)) continue;
        const detail = location.legendary || condition === "고정 조우" || condition.endsWith("보상")
          ? condition
          : ["야생", condition].filter(Boolean).join(" · ");
        add(location, data.names[id], detail, exact ? 2 : 0, id, availableSeasons);
      }
    }
    matches.sort((a, b) => b.score - a.score);
    status.textContent = matches.length ? "검색 결과 " + matches.length + "개" : "일치하는 모험 기록이 없어요.";
    appendResults();
  }

  form.addEventListener("submit", event => { event.preventDefault(); search(); });
  input.addEventListener("input", search);
  filter.addEventListener("change", search);
  currentOnly?.addEventListener("change", search);
  more.addEventListener("click", () => {
    const start = shown;
    appendResults();
    list.children[start]?.focus({ preventScroll: true });
  });
  const linkedPokemon = new URLSearchParams(location.search).get("pokemon");
  if (linkedPokemon && data.names[linkedPokemon]) {
    input.value = data.names[linkedPokemon];
    filter.value = "pokemon";
  }
  search();
})();
