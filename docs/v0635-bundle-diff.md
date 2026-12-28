# 포케캐치 v0.6.35 번들 대조 — 지하통로 테마 12개·바위 채굴 30초·테마별 탐험 일지 (v0.4.100)

- 라이브 번들: `https://pokecatch-online.app/bundle/app.443c0fff1a.js` — v0.6.35, 빌드 `4683d5b759` (boot.js `BUILD`), CSS `app.5301a8463b.css`, `lang-ko.949c9f149d.js`
  (직전: `app.9cd34683c1.js` — v0.6.342, 빌드 `89eb0ac82c`, CSS `app.dd1e1055b1.css`)
  - SHA-256 `app.443c0fff1a.js` `443c0fff1a1908f1772dc05aaa6326f829a222e74a880a937e21078b7fc48682` (3,774,979 B)
  - SHA-256 `app.9cd34683c1.js` `9cd34683c1bceb74f19f53de068e52e0629d502dc4a2f80499b1b9dacac8727b` (3,748,356 B)
  - SHA-256 `app.5301a8463b.css` `5301a8463b025ab10b7e66ec44cab939ade2d612e8db52e0464ea13d505af94a` (884,165 B)
  - SHA-256 `app.dd1e1055b1.css` `dd1e1055b1c9f85eb34aa94a5b796a9c6e9db74455ab2165901e759ba1abe71b` (857,222 B)
- 공식 변경 기록: `notes/ko.json` 20건 + `notes/ko-old.json` 120건 = **140건** (직전 139건), 2026-10-10 ~ 2026-12-27
- 새 기록(2026-12-27 파리): `✨ v0.6.35 · 새 기능` — 한 줄 요약 "지하통로에 새 테마 6개가 추가되고, 모든 배경을 새로 그렸으며, 게임도 더 빨라졌어."

## 1. 바뀐 범위

| 항목 | 결과 |
|---|---|
| POKEDEX · EVOLUTIONS · MOVES · BASE_EXP · TYPES · KALOS · FORMS · STATUS | 직전과 **완전 동일** (스냅샷 deep diff 0건, `learnAll` 값 포함) |
| `CONFIG` | **8종 변경**(아래 표) — 공식 기록에 없는 `SHINY_MYST.POP`·`SAVE_BLOB`·`DEV_WORD` 포함 |
| 언어 데이터(`lang-ko`) | 포켓몬·기술·이름 동일. 제작자 후원 모달(`Un mot du dev` 등) 문구만 추가 |
| 코드 | 지하통로 테마 6개·채굴 시간·테마 일지, 팀 선택/전설·엘리트 리그 바쁜 포켓몬 자리표시, 이로치 알·도감 몬스터볼 수정, 클라우드 blob 압축 동기화, `learnAll` 지연 계산, 성능 캐시 |
| 타입별 최강 딜러 TOP 5 | 번들 데이터가 v0.6.342와 같아 18타입 모두 변동 없음 (재계산 불필요) |
| 확장 계산(시뮬레이터) | 지하통로 테마 12개 데이터(야생 6구간·수호자)와 채굴 시간 공식 반영 |

### 1.1 `CONFIG` 변경 (게임 코드 대조)

| 경로 | v0.6.342 | v0.6.35 |
|---|---|---|
| `UNDERGROUND.WALL_MS` | 45000 | **30000** |
| `UNDERGROUND.WALL_FROM.25` | 40000 | **28000** |
| `UNDERGROUND.WALL_FROM.50` | 35000 | **25000** |
| `UNDERGROUND.WALL_FROM.75` | 30000 | **22000** |
| `UNDERGROUND.WALL_FROM.100` | 25000 | **18000** |
| `UNDERGROUND.WALL_FROM.150` | 10000 | 10000 (그대로) |
| `UNDERGROUND.WALL_DEEP` | (없음) | **`{FROM:250, MS:5000}`** |
| `UNDERGROUND.THEMES` | 6개 | **12개** (`lush`·`industrial`·`frozen`·`ossuary`·`hideout`·`meteor` 추가) |
| `WORLD_TRADE.SHINY_MYST.POP` | `[1/3, 2/3]` | **`2/3`** (배열 → 한 값) |
| `SAVE_BLOB` | (없음) | `true` |
| `DEV_WORD` | (없음) | `{PLAY_MS:10800000, BADGES:2}` |

`UNDERGROUND`의 나머지 값(LOOT·FLOORS·STEP_MS 2800·FLOOR_EXTRA 0.83·WALL_SLOW `[1.8,1.8,1.2,1]`·START_FLOORS·START_BONUS·GUARD_POOL 10·PER_DAY 8 등)은 그대로입니다.

## 2. 지하통로

### 2.1 새 테마 6개 (테마 6 → 12개)

`CONFIG.UNDERGROUND.THEMES`에 여섯 테마가 뒤에 붙습니다. 테마 타입은 야생·수호자 풀의 타입 필터이며, 각 테마는 타입 3개입니다.

| 키 | 프랑스어 이름 | 한국어 이름 | 타입 |
|---|---|---|---|
| `lush` | Luxuriants | 수풀 | grass, bug, fairy |
| `industrial` | Industriels | 공업 | electric, steel, poison |
| `frozen` | Gelés | 빙결 | ice, water, flying |
| `ossuary` | Ossuaire | 유골 | ghost, ground, rock |
| `hideout` | Repaire | 아지트 | fighting, dark, normal |
| `meteor` | Météorite | 운석 | dragon, fire, psychic |

기존 6개(`flooded`·`volcanic`·`crystal`·`dark`·`ancient`·`galleries`)는 그대로입니다. 12개 테마 × 타입 3개 = 36칸이라 **18타입 모두 정확히 두 테마**에 나옵니다(예: fairy = ancient·lush, normal = galleries·hideout).

### 2.2 바위 채굴 시간 공식

게임 `Underground.simulate`의 층별 진행 시간은 아래 그대로입니다(변경 부분 강조).

```js
// v0.6.35
v = (startFloor, floor = 1) => floor >= (UNDERGROUND.WALL_DEEP?.FROM ?? Infinity)
      ? UNDERGROUND.WALL_DEEP.MS                       // 250층부터 5초
      : (UNDERGROUND.WALL_FROM?.[startFloor] ?? UNDERGROUND.WALL_MS);
T = (alive, startFloor = 1, floor = 1) => v(startFloor, floor) * UNDERGROUND.WALL_SLOW[clamp(alive, 0, 3)];
// 층마다: FLOOR_EXTRA(0.83) + T(생존 수, 출발 층, 현재 층) / STEP_MS(2800) 스텝
```

- `WALL_SLOW` 지수는 **살아 있는 팀원 수**: 1명 1.8배 · 2명 1.2배 · 3명 1배(그대로).
- 시작 층이 25·50·75·100·150이면 그 층의 빠른 시간을 쓰고, 그 밖(1·200 등)은 `WALL_MS` 30초입니다. 단 **현재 층이 250 이상이면 항상 5초**입니다.
- 확장 `expeditionWallMs(alive, startFloor, floor)` / `expeditionWallSteps`가 같은 식입니다.

### 2.3 테마별 탐험 일지·출발 층·UI

- **테마별 탐험 일지**: 세이브 `under.log[테마] = {n, t: [ …최대 4개 ]}`. 탐험을 수령(`collect`)할 때 같은 팀(uid 집합) 항목은 최고 층 기준으로 합치고, 최고 층 항목을 맨 앞에 둡니다. 항목은 `[최고 층, 출발 층, 시각, [[uid,id,shiny],...]]`. 팀 선택 화면에서 “최고 기록 팀·최근 팀”을 보여 주고 버튼 하나로 재사용합니다.
- **출발 층 선택**: 팀 선택 화면에 `select[data-ug-from]`이 생겼고(`starts()` = `[1, ...START_FLOORS ≤ 최고 기록]`), 출발 버튼 옆에서 고릅니다.
- **탐험 카드**: 종료 시 전리품·오른 레벨·화석·달성 구간을 별도 창 없이 카드에 표시했습니다.
- **주얼 “부수기…” 버튼**이 항상 왼쪽으로 고정됐습니다.
- **씬 연출**: 새 테마 6개 색 팔레트·배경·바위가 추가되고(`ug-rc`·`ug-lg` 마크업), 기존 6개 테마도 새 배경·바위로 교체되며 `ug-wx`(날씨·분위기 레이어)가 생겼습니다.

## 3. 그 밖의 변경

### 3.1 팀 선택·전설의 구역·엘리트 리그 — 바쁜 포켓몬 자리표시

- 팀 선택(`EventTeam`)의 컴퓨터 영역이 넓어지고(`compact`·`low` 분기), 바쁜 포켓몬은 `Screens.team.busyCell`로 **`<div class="pc-cell away ug-out" data-uid=…>`** — 즉 `data-uid`가 있는 회색 셀로 남습니다(지하통로·키우미집·교환 중).
- 전설의 구역·엘리트 리그 팀 편성의 빈 자리에는 **`<span class="dc-hero lz-mon lz-away">`**(회색 자리표시, `data-uid` 없음)가 들어가고, 팀 슬롯에는 `<div class="slot empty evt-gone" data-slot=…>`가 들어갑니다(`data-uid` 없음).
- 확장의 DOM 수집은 `#pc-grid .pc-cell[data-uid]:not(.ug-out)`(roster.js)와 저장본 `state.eventTeams` 기준이라 자리표시를 후보로 잡지 않습니다. 팀 선택 컴퓨터의 추천 하이라이트(recommendation-hints.js)는 uid로만 칠하므로 바쁜 셀에는 표시되지 않습니다(변경 불필요).

### 3.2 이로치 알·도감 몬스터볼·로그인

- 배틀타워·친구 선물 색이 다른 포켓몬 알이 **이미 가진 폼 계열(`FORMS.baseOf`)**의 모습을 포함하고, 아직 없는 계열을 먼저 고릅니다. 확장은 알 보상을 모델링하지 않습니다.
- 도감 상세의 이로치 몬스터볼 표시가 **보유(inDex)** 기준으로 바뀌었습니다.
- 오래된 바로가기·북마크에 `?from=old`와 `#`가 함께 있으면 로그인이 풀리던 문제를 `sessionStorage["pokecatch.fromOld"]`로 정리했습니다(`index.html`·boot).

### 3.3 클라우드 blob 동기화·`learnAll` 지연 계산·성능

- 새 `SaveBlob` 모듈(압축 blob, `gzip` 블록)과 `CONFIG.SAVE_BLOB`이 추가되어 클라우드 동기화가 blob 형식(`pokecatch-cloud-blob` / `-base` / `-card` 키)으로 바뀌었습니다. **로컬 세이브(`gachamon-save-v1`)의 저장 형식(`SaveWire.pack`, `fmt:2`)은 그대로**라 확장의 세이브 수집은 그대로 동작합니다.
- POKEDEX의 `learnAll`은 이제 **지연 getter**로 정의됩니다(`Object.defineProperty(h,"learnAll",{get:…})`, 비열거). 값은 이전과 동일합니다.
- 성능: 챕터·배지·알·퀘스트 조회용 캐시 인덱스(`CHAPTERS` 순회 1회), 팀 선택/전투 계산 축소, 오프라인 계산 단축, 시작·첫 방문 다운로드 경량화.
- 미기재 정리: “Poke'Catch: X is locked” 프록시 잠금 메시지 제거와 `__seal`, 제작자 후원 모달(`Un mot du dev`·`DEV_WORD`), 난독화 키 회전(`c9ba7v` → `wvka6a`).

### 3.4 `SHINY_MYST.POP` 변경

- v0.6.342: `pop = 1 + POP.filter(t => 비중 >= t).length` → 1·2·3단계 (`[1/3, 2/3]`).
- v0.6.35: `pop = 비중 >= POP ? 3 : 2` (`POP: 2/3`) → **2·3단계**(최소 2). 미스터리 이로치 확률(`P[0] + P[1]*pop`)의 시작 단계가 올라갔습니다. 확장 `shiny-trade-data.js`는 값만 보관(`shinyMyst.POP: 0.666…`)하며 계산에는 쓰지 않습니다.

## 4. 확장 반영 (v0.4.100)

- `extension/recommend.js`: `themes` 12개로 확장(수풀·공업·빙결·유골·아지트·운석, 한국어 이름·타입). 게임 `CONFIG`과 맞춰 **고대(ancient)에 빠져 있던 fairy를 추가**했습니다.
- `extension/simulation-data.js`: 6개 구간(151·251·386·493·649·721)의 야생 풀을 게임 `re(theme).wild` 규칙(`N(1, bound, theme.types)` — 전설·환상·베이비·유니크 제외, 구간 안 최종진화만)으로 12테마 전부 재생성했습니다. 기존 테마 중 고대(+fairy 36·40·122·176·184·210·282·303·468·547·671·683·685·700·702·703·707)와 갤러리(+137 폴리곤)가 현재 게임 값으로 맞춰졌습니다.
- `extension/expedition-optimizer-data.js`: 수호자 풀(`N(387,493,theme).sort(총합계 desc).slice(0,10)`)에 새 테마 6개 추가, 고대에 468 토게키스 추가.
  - 수풀 `[468,465,389,470,407,469,460,416,455,421]` · 공업 `[466,462,395,448,476,405,407,437,452,411]` · 빙결 `[468,395,473,471,469,461,472,430,426,419]`
  - 유골 `[445,464,473,389,450,476,477,472,426,409]` · 아지트 `[474,392,448,475,463,461,430,452,454,398]` · 운석 `[445,467,392,475,437]` · 고대 `[445,468,392,448,475,454]`
- `extension/expedition-data.js`: `expeditionWall`·`expeditionWallMs`·`expeditionWallSteps` 추가(WALL_MS 30000·WALL_FROM·WALL_DEEP 250→5000·WALL_SLOW·STEP_MS 2800·FLOOR_EXTRA 0.83).
- `extension/expedition.js`: `expeditionScorer`의 `reference` 순위는 벤치마크가 있는 테마에서만 쓰고, 새 테마처럼 벤치마크가 없으면 최적화 점수(`optimizer`)로 떨어집니다.
- `extension/shiny-trade-data.js`: `build` `4683d5b759`, `shinyMyst.POP` `2/3`, 주석 v0.6.35.
- `index.html`: 새 패치 카드 `#guide-patch-0635`, `#guide-patch-notes` 기준 v0.6.35·140건 갱신(v0.6.34 상세 → 한 줄 요약), 지하통로 가이드(`#expeditions`)에 12테마·채굴 시간 추가, `#underground-rankings` 제목을 기존 6개 테마 실험으로 명시, `#guide-underground-start` 소요 시간을 새 채굴 시간으로 재계산(전투 시간은 12/16 계산 유지), 버전 배지 v0.4.100.
- Safari 유저스크립트 두 사본 동기화, Chrome ZIP 재빌드.
- 회귀 테스트 `tests/v0635-underground-themes.test.cjs` 9개 추가(총 122개). `tests/v0485-goldens.json`의 `dailyExpeditionPlan` 골든은 테스트 입력의 `excludedThemes: themes.slice(2)`가 4개 → 10개로 늘어난 것만 반영해 갱신했습니다(계산 결과 `plans`·`loot`·`expectedFloors`·`expectedValue`는 이전과 동일). 빌드 해시를 박아 둔 예전 테스트 3개의 기대값만 새 빌드로 갱신했습니다.
