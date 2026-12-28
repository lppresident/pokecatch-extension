# 포케캐치 v0.6.351 번들 대조 — 제작자 한마디 창·교환 후보 수요별 정리·친구 3시간 새로고침·버그 수정 (v0.4.109)

- 라이브 번들: `https://pokecatch-online.app/bundle/app.a01ad7ce1a.js` — v0.6.351, 빌드 `ab134b0fa7` (boot.js `BUILD`), CSS `app.956bc92a02.css`, `lang-ko.2a63598d75.js`
  (직전: `app.443c0fff1a.js` — v0.6.35, 빌드 `4683d5b759`, CSS `app.5301a8463b.css`, `lang-ko.949c9f149d.js`)
  - SHA-256 `app.a01ad7ce1a.js` `a01ad7ce1a7f443b350689f72798802ebdee72b76c618d8e12c45731b1923ee4` (3,783,767 B)
  - SHA-256 `app.443c0fff1a.js` `443c0fff1a1908f1772dc05aaa6326f829a222e74a880a937e21078b7fc48682` (3,774,979 B)
  - SHA-256 `app.956bc92a02.css` `956bc92a029c1baa9fea9b1d98753169b0624829520359f2aa2ac4ed308c0f74` (886,879 B)
  - SHA-256 `lang-ko.2a63598d75.js` `2a63598d75fd5523e33bebfafec33d02fc2da12c86224c831db6db81ae040f6d` (509,356 B)
- 공식 변경 기록: `notes/ko.json` 20건 + `notes/ko-old.json` 121건 = **141건** (직전 140건), 2026-10-10 ~ 2026-12-28
- 새 기록(2026-12-28 파리): `🐛 v0.6.351 · 버그 수정` — 한 줄 요약 "제작자의 한마디, 더 보기 좋게 정리된 교환 목록, 그리고 여러 버그 수정."

## 1. 바뀐 범위

| 항목 | 결과 |
|---|---|
| POKEDEX · EVOLUTIONS · MOVES · BASE_EXP · TYPES · KALOS · FORMS · STATUS | 직전과 **완전 동일** (스냅샷 deep diff 0건, `learnAll` 값 포함) |
| `CONFIG` | **1종 변경** — `DEV_WORD.ALL_BEFORE`만 추가 (아래 표) |
| 언어 데이터(`lang-ko`) | 새 문자열 16개(제작자 후원 창·교환 3건 최대 안내·친구 3시간 새로고침·온라인 저장 시각·메가스톤 2개 안내·레이드 대여 합류 안내), 삭제 3개(친구 수 표기). 포켓몬·기술·이름 동일 |
| 코드 | 제작자 한마디 창 1회 팝업, 교환 후보 목록 수요별 구분·즐겨찾기 하단·제안 3건 최대 안내, 친구 목록 3시간 새로고침(`nextIn`), 레이드 대여 합류(`Raids.lentJoin`)·대여 동료 uid `rl-…`, 이로치 알 `neverShiny` 규칙, 챕터 메가 레이드 `MegaChapters.bothFound` 복귀, 도감 빈 지방 숨김, 팀 선택·지하통로 시작 층·PC 정렬·실루엣 수정 |
| CSS | 밝은 테마 머리글 색(`--hv`), 지하통로 시작 층 선택기(`.ug-bay`·`.ug-from-box`·`.ug-log`), 이벤트 팀 선택 compact(`.evt-pick.compact :is(#evt-pc,.evt-lend-grid)`) 규칙 변경·추가. 확장이 쓰는 클래스는 그대로 |
| 타입별 최강 딜러 TOP 5 | 번들 데이터가 v0.6.35와 같아 18타입 모두 변동 없음 (재계산 불필요) |
| 확장 데이터·시뮬레이터·DOM 셀렉터 | **영향 없음** (아래 7장) — 교환 데이터 `shiny-trade-data.js`의 빌드 표기만 `ab134b0fa7`로 갱신 |

### 1.1 `CONFIG` 변경 (게임 코드 대조)

| 경로 | v0.6.35 | v0.6.351 |
|---|---|---|
| `DEV_WORD.ALL_BEFORE` | (없음) | **`Date.UTC(2026, 11, 29)`** (= 2026-12-29 00:00 UTC = 09:00 KST) |

`DEV_WORD`의 나머지 값(`PLAY_MS: 10800000`, `BADGES: 2`), `UNDERGROUND`·`WORLD_TRADE`·`RAID*`·`FRIENDS`·`PENSION`·`TOWER`·`SHINY_*` 등 다른 상수는 모두 그대로입니다.

## 2. 제작자 한마디 창 (1회 팝업)

- 게임을 다음에 열 때 작은 창이 **딱 한 번** 뜹니다(`.dev-modal`): 후원 배너(`.sup-banner`) + 인사 문구 + `Me soutenir` 버튼. "이 창은 딱 한 번만 귀찮게 하고 다시는 나타나지 않아 하하"(`dev-once`).
- 계기: `S.devWord !== 1` && `stats.playMs >= PLAY_MS`(3시간) && `adv.badges.length >= BADGES`(2개) && `localStorage["pokecatch.devword"]` 없음. 표시 직후 `devWord = 1`로 저장하고 `pokecatch.devword = "1"`을 기록합니다.
- 새 `ALL_BEFORE`는 **이미 오래 플레이한 계정**(`trainer.since < 2026-12-29 00:00 UTC`)에만 이 창을 띄우는 기준 시각입니다. 새로 시작한 계정은 몇 시간 플레이 뒤 한 번만 띄우고 그 뒤 다시 나오지 않습니다.
- v0.6.35까지의 `devWord` 타이틀 배너 조건(`"devWord" in S && badges.includes("Maître Sinnoh")`)은 이 창으로 대체됐습니다.

## 3. 교환 — 후보 목록 수요별 정리·제안 3건 최대 안내

- `ot-pickdlg`의 후보 목록(`$tpl`)이 찾는 포켓몬 목록처럼 **수요별로 나뉘어** 보입니다:
  - 정렬 `(dem ?? 9)` 내림차순, 수요 묶음 머리글은 새 구분선 `<div class="pc-sep ot-dem-sep">` + 수요 배지 + 개수.
  - 즐겨찾기 묶음은 `dem = -1`로 맨 아래에 모이고 머리글은 `<span class="ot-dem-fav">…Favoris</span>`.
  - 후보 버튼 자체는 그대로 `<button class="ot-cell ${cls}">`이며 잠금·즐겨찾기 셀은 예전처럼 `ot-wait` / `ot-wait ot-fav` 클래스를 답니다.
- 진행 중인 제안이 3건(최대)이어도 **제안 만들기 화면이 사라지지 않고** 그대로 보이며, 새 안내 `.ot-full-m`("진행 중인 제안 {n}개, 최대야" / "Retire une offre ou attends qu'elle se termine pour en créer une autre.")가 붙습니다.
- 제안 카드·내 제안 목록의 `.ot-link-act`·`#ot-withdraw`·`data-wd` 버튼 구조는 그대로입니다.

## 4. 친구 — 목록 3시간 새로고침·남은 시간 표시

- `Cloud.friends`가 목록 새로고침 간격 `3 * 3600000`(3시간)으로 바뀌었고, 남은 시간 `nextIn`을 화면에 표시합니다(`Prochaine actualisation dans {time}` — 파리 자정까지 남은 시간과 3시간 중 짧은 쪽).
- 친구 요청·수락은 예전처럼 자동으로 도착합니다(SOLO 모드 별도 규칙 유지).
- `friends_list` RPC 이름과 응답 형식(친구 배열, `status`·`uid`·`lend`·`pts`·`since` 등)은 그대로입니다.
- 친구 이름을 정하거나 바꾸면 친구 코드를 바로 쓸 수 있게 됐고, 친구 타일(`.fr-tile`·`.fr-nm`·`.fr-fl .fg-g`) 마크업도 그대로입니다.

## 5. 레이드 대여 — 합류 시점과 uid `rl-…`

- **오늘의 레이드**: 레이드 중에 추가한 빌려준 포켓몬은 **다음 도전부터** 합류합니다. 새 `Raids.lentJoin(reg)`가 시작 직전 대여 동료를 다시 맞춥니다(`prepare` → `lentJoin`). `Raids` 내보내기에 `lentWaits`·`lentNext`·`lentJoin`이 추가됐습니다.
- `state.raids.allies`에 들어가는 빌려준 포켓몬의 uid가 `f-<친구>-<n>` → **`rl-<그룹 키>-<n>`**로 바뀌었습니다(그룹 키는 `f-<친구 uid>` 또는 `bot…`). `allyFrom[].mons`도 같은 `rl-…` uid를 씁니다.
- 지하통로에 빌려준 포켓몬은 항상 HP가 가득 찬 상태로 출발하고, 팀 선택 정렬이 친밀도 레벨(`f`)을 반영하며, 친구 카드의 빌려주는 포켓몬 표시가 팀 선택 화면과 같아졌습니다.
- `state.eventTeams["raid:<지역>"]` 키와 대여 대기 목록(`f:<친구>:<몬>` uid)은 그대로입니다.

## 6. 그 밖의 확정 변경

- **이로치 알(배틀타워·친구 선물)**: 새 `neverShiny(ids)`가 후보를 ① 한 번도 이로치로 얻은 적 없는 종(도감 이로치 기록 + 보유·키우미집·지하통로·교환 중 이로치 포함, 폼은 기본종으로 환산) → ② 도감 미등록 → ③ 전체 순으로 먼저 고릅니다. 교환으로 보낸 이로치가 다시 나오던 문제가 고쳐졌습니다.
- **챕터 메가 레이드**: `MegaChapters.bothFound(key)`가 참이면(메가스톤 두 개 이미 보유) 배틀 후 챕터로 돌아갑니다(`megaRaidFull`). 전설 구역·엘리트 리그에서 지하통로·키우미집에 간 포켓몬을 누르면 팀에서 뺄 수 있게 `teamAway` 복원 로직이 정리됐고, 배틀 중 왼쪽 카드는 싸우고 있는 구역·리그를 엽니다.
- **도감**: 필터가 켜져 결과가 없는 지방은 `.dex-region[hidden]`으로 숨깁니다(`hidden = filter && !count`). 셀 마크업(`.dex-cell`·`.dex-region`·`.dex-region-head`·`.count`)은 그대로입니다.
- **화면**: 밝은 테마 머리글(`--hv`, `.map-head`·`.dex-region-head`·`.dc-head`·`.mvd-head`·`.op-head`), 지하통로 시작 층 선택기(`.ug-bay`·`.ug-from-box` — 컨테이너 쿼리, 좁은 화면에서 상대 타입 가리지 않음), 이벤트 팀 선택 compact 그리드(`.evt-pick.compact :is(#evt-pc,.evt-lend-grid) .pc-cell`), 팀 선택 큰 포켓몬 잘림·PC 검색 흔들림·PC 메가 필터 사용자 지정 순서·미발견 실루엣·친구 코드 수정.

## 7. 확장 앱 영향 점검 (v0.4.109)

| 점검 | 결과 |
|---|---|
| 데이터 스냅샷 (`game-data.js`·`dex-species-data.js`·`status-data.js`·`simulation-data.js` 등) | 번들 스냅샷 deep diff 0건, `CONFIG`도 `DEV_WORD.ALL_BEFORE` 외 변화 없음 → **갱신·시뮬레이터 수정 없음** |
| 시뮬레이터 공식 | 전투·채굴·교환·레이드·지하통로·키우미집 상수 변화 없음. 새 `neverShiny`·`lentJoin`은 알 종류 선택·레이드 합류 시점이라 시뮬레이터 입력·계산에 영향 없음 |
| 확장 DOM 셀렉터 (교환·도감·친구·레이드·팀 선택·지하통로) | 확장이 쓰는 토큰 1,423개 중 v0.6.35에 있던 것 중 사라진 것 **0개**. `.ot-cell`·`.ot-wait`·`.ot-fav`·`.ot-link-act`·`#dex-regions`·`.dex-region:not(.folded)`·`.fr-tile`·`.fr-nm`·`.fg-g`·`.pc-cell[data-uid]`·`.evt-pick`·`#evt-lend`·`.ug-from-box` 모두 유지 |
| 레이드 동료 읽기 | `roster.js`는 `state.raids.allyFrom[].mons`의 uid를 `state.raids.allies.find(mon => mon.uid === uid)`로 짝짓고 필드는 `id·level·shiny·rank·statMult·taste·ban`만 읽습니다 → `rl-…` uid로 바뀌어도 그대로 동작 |
| 도감 등록 배지(VGrid) | 관찰 대상 `#dex-regions` 하위 `childList`와 셀 마크업은 그대로. 지방 숨김은 `hidden` 속성이라 배지·필터 표시에 영향 없음 |
| 친구 목록 수집기 | `friends_list`/`cloud_load` RPC 이름·응답 형식 변화 없음. 3시간 새로고침은 요청 빈도만 줄임 |
| 교환 표시(`trade-marks.js`·`trade-offer-status.js`·`shiny-market-marks.js`) | 후보 목록에 구분선(`.ot-dem-sep`·`.ot-dem-fav`)이 끼지만 대상 버튼(`button.ot-cell`·`ot-sp`·`ot-tile`·`ot-link-act button`)의 구조·클래스는 그대로 |
| 교환 데이터 build 표기 | `extension/shiny-trade-data.js`·Safari 사본 2곳 `PokéCatch v0.6.351 (build ab134b0fa7)`·`build: "ab134b0fa7"`로 갱신 (상수 값은 v0.6.35와 동일) |

**결론: 번들 대조 결과 확장 데이터·시뮬레이터·DOM 셀렉터 영향 없음.** 빌드 표기만 갱신했고, 공략 게시판에 `#guide-patch-06351` 카드와 `#guide-patch-notes` 141건 기준을 반영했습니다.
