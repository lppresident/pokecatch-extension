## 포케캐치 가이드 v0.4.110 · 도감 필터 압축 정렬 복구

- 이로치 미등록·키우미집·진화·교환·Lv.100 미만 보유 필터의 결과를 게임 VGrid에서 빈칸 없이 재배치합니다.
- 게임 자체 검색·이로치/희귀도/타입 필터와 합성하고, 지방 접기 및 상세 카드 클릭과 기존 등록·레벨 배지를 유지합니다.
- 게임의 지방별 카운트와 상세 카드 이전/다음은 게임 자체 필터 기준으로 유지됩니다. 가이드 결과가 없는 지방은 빈 상태로 남을 수 있습니다.
- VGrid 연결을 확인할 수 없는 환경은 기존 강조 표시로 안전하게 대체하고 안내합니다. Chrome/Arc·Safari 모두 동일 코드를 사용하며 업데이트 후 게임 새로고침이 필요합니다.

## 포케캐치 가이드 v0.4.109 · 게임 v0.6.351 반영 — 제작자 한마디 창·교환 수요별 정리·친구 3시간 새로고침 (공략 카드)

- 게임 v0.6.351(빌드 `ab134b0fa7`, `app.a01ad7ce1a.js`) 번들 대조: 데이터 스냅샷은 v0.6.35와 동일, 타입 TOP 5 변동 없음. `CONFIG`는 `DEV_WORD.ALL_BEFORE` 한 항목만 추가됐습니다.
- 확장 데이터·시뮬레이터·DOM 셀렉터 영향 없음. `shiny-trade-data.js`의 빌드 표기만 `ab134b0fa7`로 갱신(상수 값은 그대로).
- 공략 게시판 `#guide-patch-06351` 추가, `#guide-patch-notes` 141건·v0.6.351 기준 갱신. 회귀 테스트 5개 추가, Chrome ZIP·Safari 유저스크립트 버전 동기화.

## 포케캐치 가이드 v0.4.108 · 현재 모험팀 6마리 만렙 알림

- 기존 모험 2~5번 제한을 없애고 현재 모험팀 1~6번의 개체 UID를 추적합니다.
- 캐리어 위치와 무관하게 만렙 전환을 감지하며, 이미 Lv.100인 개체나 새로 편성한 만렙 개체, PC 보유 개체에는 알림을 보내지 않습니다.
- 모험팀 알림 ON/OFF 설정 및 기존 중복 방지 기록은 유지합니다. 키우미집은 별도 옵션 그대로입니다.

## 포케캐치 가이드 v0.4.107 · 브라우저 알림 · 사이드패널 상세 결과 복구

- 데스크톱 Chrome·Arc: 설정에서 키우미집 Lv.100, 지하통로 종료, 교환 마감 1분 전, 교환 성사, 모험 2~5번 Lv.100을 각각 켜고 끌 수 있습니다. 기본 꺼짐, 테스트 알림 제공.
- 저장 데이터만 읽습니다. 레벨 전환·교환 성사는 게임 탭이 열려 있어야 하며 예약 종료 알림은 실행 중인 브라우저의 알람을 사용합니다. 교환 성사는 게임이 기록한 실제 완료 로그(out-done)를 기준으로 하며, 오프라인 동안 발생한 성사는 게임에서 수령·저장될 때 알립니다. Safari 유저스크립트는 Chrome 시스템 알림을 지원하지 않습니다.
- 레이드/엘리트 상세 결과가 사이드패널에서 중단되던 미로드 함수 참조를 수정합니다. 게임 내 요약은 유지합니다.
- 교환 성공/실패 예정 배지 및 관련 설정, 제거된 인라인 계산 바의 설정을 없앱니다.

## v0.4.106 · 인라인 계산 바 제거 — 게임 화면 DOM 섞임 수정·Safari 계산기 동기화
- 게임 화면에 끼워 넣던 인라인 ‘현재 레벨 · 100회 · 계산 시작’ 바(`data-pkc-calc-action`)를 `extension/in-game-calculator.js`에서 제거했습니다. 게임 `t.UI.morph`(positional morph)가 공용 `action` DIV를 챕터 `div.ttl-t`로 제자리 변형해 다른 상세·팀 선택창에 이전 챕터 제목이 섞이던 원인을 없앴습니다.
- 추천 요약(`details[data-pkc-calc-summary]`)은 헤더 바깥 배치·소유/무결성 가드와 함께 유지, 사이드패널/팝업 수동 시뮬레이터·팀 선택창 추천 카드·지하통로 가방 미리보기는 그대로입니다.
- 공용 코어 `pkcInGameCalculator`를 Safari 유저스크립트 `mountInlineCalculator()`에 바이트 동일로 내장해 재빌드(`@version 0.4.106`), Chrome ZIP 재빌드, 회귀 테스트 `tests/v04104-remove-inline-calc-bar.test.cjs` 추가.

## 포케캐치 가이드 v0.4.105 · 지하탐험 추천·테마 점검·시뮬레이터 비교 개선

- 지하탐험 추천은 현재 빈자리·오늘 전체·테마별 최고층·테마 제외 점검을 중심으로 정리하고, 가상 배정과 레이드 종료를 고려한 계획은 고급 메뉴에서 유지합니다. 원석 파밍 전용 목표는 추가하지 않습니다.
- 제외 점검은 실제 오늘 남은 횟수와 갱도 기준으로 예상 출발 횟수·합계 도달층을 비교합니다. 추천 후보는 출발 가능성과 합계를 함께 고려합니다.
- 보상표에 출발층별 예상 채굴 시간을 추가합니다. 1층 출발 전투 표본을 바탕으로 실제 표본의 생존 수와 게임 바위 채굴 시간 공식을 적용합니다. 전투·이동 시간은 포함하지 않습니다.
- 탐험 일지의 최고·최근 기록과 해당 개체들의 현재 출전 가능 여부를 표시하며, 이미 출전 중인 개체는 추천 표시에서 제외합니다.
- 정밀 추천에서 자동 교대가 꺼졌을 때 대표 팀의 순서 대안을 검증합니다. 서로 다른 24회 표본 두 묶음에서 각각 평균 1층 이상 개선된 경우만 대안으로 표시하며 직접 편성이나 추천 기존 순서를 자동으로 바꾸지 않습니다.
- 팀 비교 결과의 표본 수, 대여 이로치 보정 추정 여부를 명확히 표시하고 Safari에서 탐색·검증 도중 UI가 갱신·취소될 수 있도록 계산을 나눕니다.
- 계산기와 게임 제목 줄을 분리하고, 추천 배지가 랭크·레벨을 덮지 않도록 조정합니다. Chrome·Safari에서 활성 VGrid 변경을 감시합니다.
- 성스러운불꽃의 실제 명중률 80%, 파괴광선·기가임팩트의 유효 위력 90/명중률 90.909%를 계산과 추천에 반영합니다. 현재 라이브에서 동작하지 않는 교환 브리지 소비 경로를 정리합니다.
- Safari에서 설치 버전과 새 버전을 확인하며, 새 버전 또는 버전 조회 실패 시 공식 유저스크립트 링크로 직접 이동할 수 있습니다. 조회는 시작 시 및 수동 확인 시에만 수행합니다.

## v0.4.103 · 공략 게시판 8종 인포그래픽 리디자인 — 색·티어표·테마 카드·배지·스프라이트
- 확장 코드 변경 없음(버전 표기만 0.4.103). 사이트 `index.html`의 @destryyy 공략 카드 8종 펼친 본문을 리치 인포그래픽 HTML/CSS로 개편하고, `guide-board.js`에 한국어 이름·폼 스프라이트 슬롯(로컬 아이콘 시트 우선·mega-sprites 폴백)을 추가했습니다.
- Safari 유저스크립트 `@version 0.4.103` 동기화, 회귀 테스트 `tests/v04103-guide-board-infographics.test.cjs` 추가, Chrome ZIP 재빌드.

## v0.4.102 · 디스코드 공략 8종 게시·공략 게시판 정리 — 업데이트 노트 접이식·최신 배너 제거
- 확장 코드 변경 없음(버전 표기만 0.4.102). 사이트 `index.html`에 @destryyy 최신 공략 8종(지하통로 12개 구역 TOP 10·전설 랭크업 티어표·메가 TOP 20·조금 드묾/드묾 TOP 10·지하통로 테마별 베스트 팀·메가 레이드·아르세우스 월드보스·랭크업 사탕 전환표)을 게시하고 이미지 `assets/guide-1228/*.webp`를 추가했습니다.
- 패치 카드 16건을 `#guide-update-notes` 접이식(기본 닫힘)으로 묶고 공략 카드 13개를 그 아래 최신순으로 배치, 상단 `.gb-feature` 배너 제거.
- Safari 유저스크립트 `@version 0.4.102` 동기화, 회귀 테스트 `tests/v04102-guide-board-guides.test.cjs` 8개 추가(총 134개), Chrome ZIP 재빌드.

## v0.4.101 · 도감 VGrid 가상 스크롤 대응 — 등록 배지 오버레이·필터 흐림·즉시 반영
- 게임 v0.6.35(`app.443c0fff1a.js`)에서 `#dex-regions .dex-grid`가 4줄 단위 `position: absolute` `.vg-block`을 마운트하는 가상 스크롤 그리드 `VGrid`로 바뀌었습니다. `VGrid`는 배지 없는 `.dex-cell` 높이로 줄 `top`을 한 번만 고정합니다.
- `dex-registration.js`: `[data-pkc-dex-registration]`·`[data-pkc-dex-level]`을 `position: absolute` 오버레이로 바꿔 셀 높이를 그대로 유지합니다. 데스크톱은 왼쪽 위 한 줄 등록 칩 + 아래 레벨 배지, 모바일(≤640px)은 계단식 등록 칩 + 도감 번호 위 레벨 배지이고 레벨 배지가 있는 모바일 셀은 등록 칩을 숨깁니다.
- `dex-registration.js`: 도감 화면이 활성일 때만 `#dex-regions`에 `MutationObserver(childList: true, subtree: true)`를 연결해 새 `.vg-block`·교체 셀에 `requestAnimationFrame`으로 즉시 배지·필터를 적용하고, 닫힘·cleanup 시 `disconnect()`·`cancelAnimationFrame()`을 수행합니다.
- `dex-registration.js`: 필터 비일치 셀은 `display: none`(빈 구멍) 대신 `opacity: .18` + `filter: grayscale(1)`로 제자리에서 흐리게 표시합니다.
- Safari 유저스크립트에 같은 `dex-registration` 본문 동기화, 버전 v0.4.101, 회귀 테스트 `tests/v0635-dex-registration-vgrid.test.cjs` 4개 추가.

## v0.4.100 · 게임 v0.6.35 반영 — 지하통로 테마 12개·바위 채굴 30초·테마별 탐험 일지 (공략 카드·지하통로 데이터)
- 게임 v0.6.35(빌드 `4683d5b759`, `app.443c0fff1a.js`) 번들 대조: 데이터 스냅샷은 v0.6.342와 동일, 타입 TOP 5 변동 없음.
- `recommend.js`: 지하통로 테마 12개 — 수풀(풀·벌레·페어리)·공업(전기·강철·독)·빙결(얼음·물·비행)·유골(고스트·땅·바위)·아지트(격투·악·노말)·운석(드래곤·불꽃·에스퍼) 추가, 고대에 빠져 있던 fairy 보정.
- `simulation-data.js`: 야생 풀 6구간(151·251·386·493·649·721)을 게임 `N(1, bound, theme.types)` 규칙으로 12테마 재생성. `expedition-optimizer-data.js`: 수호자 풀 6개 추가·고대 토게키스 468 추가.
- `expedition-data.js`: `expeditionWall`·`expeditionWallMs`·`expeditionWallSteps`(WALL_MS 30000·WALL_FROM·WALL_DEEP 250→5000·WALL_SLOW). `expedition.js`: 벤치마크 없는 테마 reference 순위 폴백.
- `shiny-trade-data.js`: `build` `4683d5b759`, `shinyMyst.POP` 2/3.
- 공략 게시판 `#guide-patch-0635` 추가, `#guide-patch-notes` 140건·v0.6.35 기준 갱신. 회귀 테스트 9개 추가(총 122개), Chrome ZIP 재빌드.

## v0.4.99 · 게임 v0.6.342 반영 — 제안 취소 수수료 안내·교환 가이드 문구·iPad 메뉴 (공략 카드·교환 데이터)
- 게임 v0.6.342(빌드 `89eb0ac82c`, `app.9cd34683c1.js`) 번들 대조: 데이터 스냅샷·`CONFIG` 변경 0건, 타입 TOP 5 변동 없음.
- 교환 철회 창 수수료 경고, 게임 가이드 수요 표 위 안내 문구, iPad 왼쪽 메뉴 스크롤 수정을 공략 게시판에 반영.
- `shiny-trade-data.js`: `build` `89eb0ac82c`로 표기만 갱신(수요·대기·시장 상수 변경 없음). `Clock` 보정은 확장 계산에 영향 없음.
- 공략 게시판 `#guide-patch-06342` 추가, `#guide-patch-notes` 139건·v0.6.342 기준 갱신, 교환 안내·시장 카드 보강.
- 회귀 테스트 5개 추가(총 113개), Chrome ZIP 276엔트리 재빌드.

## v0.4.98 · 친구 대여 실측 이로치 보정 및 버전 보관
- 게임이 직접 저장한 친구 목록에서 실제 이로치 보정·랭크·포록을 읽습니다. 최신 서버 스냅샷을 우선하고 오래된 캐시가 덮어쓰지 않도록 합니다.
- 최신 전체 목록이 비어 있으면 이전 대여를 복원하지 않으며, 서로 다른 종/폼·이로치 상태의 숨은 능력치를 섞지 않습니다. Safari와 Chrome 양쪽 적용.
- 실제 보정이 없는 경우에만 +10% 추정으로 표시합니다. 친구 탭 새로고침 이후 재계산하세요.
- main 검증 성공 후 GitHub 버전 태그와 Chrome ZIP·Safari 스크립트 릴리즈를 자동 보관합니다. 이전 v0.4.96·v0.4.97은 원래 커밋으로 복원합니다.

## v0.4.97 · 친구 대여 이로치 보정 수집 수정
- Safari에 Chrome과 같은 읽기 전용 친구 목록 응답 수집기를 포함하고 document-start/auto로 실행, 기존 가이드는 DOM 준비 뒤 시작합니다.
- Chrome/Safari fetch·XHR 응답 수집, DOM 캐시의 폼·이로치 일치 확인, 누락 필드와 명시 null 구분, 실제 +0%·+10% 유지.
- 지하통로 개체 교체 비교 및 대여 목록에 실제 보정 미확인 시 +10% (추정) 표기; 친구 탭에서 재수집 안내. 페이지 접근 제한 시 저장본 폴백.

## v0.4.96 · 2대2 자동 선택 및 친구 대여 능력치 정합성
- 파밍·타워·사탕공장 자동 선택: 두 상대의 KO 압력, 4배/2배 약점 벌점, 출전 유지 +0.1(타워·사탕공장 포함).
- 대여 오퍼: 최신 bridge 우선, DOM 누락값 유지, null 보너스 기본값 및 포록 변경 감지.
- v0.4.95 게임 데이터 유지. Chrome/Safari 동기화 및 ZIP 재빌드.

## v0.4.95 · 게임 v0.6.341 반영 — 전설 메가 이로치 조정·교환 편의성 (공략 카드·시뮬레이터 배율)
- `raid-rules-data.js`: `shinyEliteKnobs`에 전설 메가 8종 추가 — `71501:[0.8,0.965]`, `71502:[0.8,0.97]`, `73801:[0.8,0.97]`, `73811:[0.8,0.98]`, `73821:[0.8,0.96]`, `73831:[0.8,0.96]`, `73841:[0.8,0.96]`, `77191:[0.8,0.96]` (56 → 64종). 이로치 전설 메가 시뮬레이션에 적용.
- `shiny-trade-data.js`: `build` `2211e63b0a`로 갱신(v0.6.341). 수요·대기·시장 공식 변경 없음.
- 공략 게시판 `#guide-patch-06341` 추가, `#guide-patch-notes` 138건·v0.6.341 기준 갱신, `#guide-patch-market` 수요·시장 표 추가.
- `manifest.json` 0.4.95, Safari 유저스크립트 `@version` 0.4.95, 회귀 테스트 6개 추가(총 80개), Chrome ZIP 재빌드.

## v0.4.93 · 게임 v0.6.34 반영 — 마나피 이로치 알·교환 규칙 정리 (공략 카드·교환 데이터)
- `shiny-trade-data.js`: v0.6.34 상수 동기화 — `build` `3a36937a76`, `shinyNew [[0,0.15]]`, `shinyMore: 3`, `shinyMyst`(`EVERY`·`FIRST`·`P`·`BANDS`·`POP`). 수요·대기·가중치 계산 변경 없음.
- 공략 게시판 `#guide-patch-0634` 추가, `#guide-patch-notes` 137건·v0.6.34 기준 갱신, 교환 규칙·마나피 퀘스트·리그 XP 배율 안내 정정.
- `manifest.json` 0.4.93, Safari 유저스크립트 `@version` 0.4.93, 회귀 테스트 3개 추가, Chrome ZIP 재빌드.

## v0.4.92 · 지하통로 개체·친구 대여 교체 비교 · 폴링 중 계산 보호
- `expedition-daily-plan.js`·`simulation-worker.js`: `expeditionCopyComparison` 추가 — 같은 종·폼 내 개체·대여 개체 교체 비교를 기존 계산 표본만으로 계산(추가 전투 0회). 다른 팀 배정 개체 제외, 팀당 대여 1마리 규칙 유지.
- `simulation-popup.js`: 교체 비교 접이식 UI, 완료 결과를 `{result, roster}`로 보관하고 재렌더·저장/가져오기 콜백을 계산 시점 로스터로 고정.
- `roster.js`: `battleKey`에 워커가 읽는 화면 입력(레벨·크기·날씨·레이드 보정·동료·타입·기술 등) 추가, `friendLendKey`에서 갱신 시각 제거, `popup.js`에 `simulationContinuesAcrossRefresh` 가드.
- `manifest.json` 0.4.92, Safari 유저스크립트 `@version` 0.4.92, 회귀 테스트 20개 추가, Chrome ZIP 재빌드.

## v0.4.91 · 챕터 메가 레이드 날씨 출현 반영 (게임 v0.6.332)
- `daily-field-data.js`: `megaChapter`(메가야도란 rain `ch4` · 메가얼음귀신 snow `ch38` · 메가샤크니아 rain `ch39`의 장 종합 기후·노드 기후) 추가.
- `daily-field.js`: `megaRaidWeather`(게임 `WEATHER.roll` 이식) 추가, `megaRaidActive(key, slot, hourAt)`가 해시 판정에 비·눈 노드 날씨 일치를 더해 판정(게임 v0.6.332).
- `roster.js`·로토무 날씨 계산은 변경 없음(대상 raid이 없어 결과 동일), Safari 유저스크립트에 같은 변경 동기화.
- `manifest.json` 0.4.91, Safari 유저스크립트 `@version` 0.4.91, Chrome ZIP 재빌드.

## v0.4.90 · 같은 종 교체 비교

- 동일 개체 비교 표에서 같은 종·폼의 내 포켓몬/친구 대여 개체를 묶어 펼쳐 볼 수 있습니다.
- 현재/추천팀의 같은 종 교체 비교는 기존 탐색·최종 검증 결과만 재사용합니다. 나머지 팀원과 순서가 완전히 일치할 때만 표시하고, 표본 횟수 및 미계산 상태를 명시합니다. 교체 보기 자체는 추가 전투 시뮬레이션을 실행하지 않으며, 여러 슬롯을 함께 바꿔도 이미 검증된 편성만 표시합니다.
- 동일 종 후보의 승률이 근소할 경우 추천 계산의 마지막에 최대 2개 교체 후보와 기준 편성을 각각 2,000회로 재검증합니다. 승률은 표본 수로 정규화하며, 소유/대여 여부만으로 우선순위를 강제하지 않습니다.

## v0.4.89 · 오프라인 리그 파밍 시간

- 완료한 일반 리그의 파밍 분석에 온라인(기본)/오프라인 선택을 추가했습니다. 오프라인은 1.12초/행동, 관장전 및 화면 연출 제외 기준을 적용하며 편성 추천에도 같은 조건을 사용합니다.
- 완료한 리그의 일반 트레이너 첫 클리어 XP 배수(관동 2.4, 성도 2.2, 나머지 2.0)를 제거합니다. 관장·엘리트 XP는 그대로 유지합니다.
- 포획/이로치·구역형 시간제 메가·지역/일일 레이드 보스의 승리 전투 시간을 1배속과 오프라인 기준으로 구분 표시합니다. 포획 성공까지의 총 시간은 아닙니다.
- 자세한 근거와 한계: [오프라인 시간 모델](docs/offline-timing-v06332.md).

## v0.4.88 · 레이드 날씨 및 상태이상 재검증
- 전설 메가 8종의 개별 날씨 피해 배율 적용, 일반 전설 현재 구역의 노드 날씨 전달.
- 행동 불가 턴에도 전투가 계속되고 개체가 살아 있으면 도트 피해 및 마비 종료 판정 실행. v0.4.87 설명을 정정합니다.
- Chrome·Safari 동기화 및 회귀 검증.

## v0.4.87 · 엘리트 전투 상태이상 타이밍 수정
- 행동 불가 턴에는 화상·독 피해 및 마비 해제 판정을 건너뜁니다. 마비 카운트는 매 턴 증가하고 행동에 성공한 턴에만 지속시간 한도를 확인합니다.
- Chrome·Safari의 엘리트 엔진을 동기화하고 상태이상 회귀 테스트를 추가했습니다.

## v0.4.86 · Safari 시뮬레이션 응답성 및 회귀 검증
- 육성 가이드, 파밍/대체 편성, 엘리트 리그, 오늘의 레이드 및 이벤트 계산을 재개 가능한 작업으로 실행. 지하통로 표본·편성 탐색, 레이드 표본, 타워 층 등 긴 반복 안에서도 양보합니다. 동일 시드·반복 횟수·계산 순서 유지.
- Safari 인라인 워커는 독립 실행 스코프를 사용하며, 입력 스냅샷과 첫 화면 갱신 후 실행, 취소·대기열 정리를 지원합니다.
- Node 회귀 테스트 및 설치 파일 검증 스크립트를 저장소에 추가했습니다.

## v0.4.85 · Safari 인라인 폴백 프로그레스·양보 개선, 이로치 교환 랭크 있는 포켓몬 보내기 옵션
- `simulation-worker.js`: 작업 진입(`simulationTask`)과 진행률을 보고하는 주요 시뮬레이션을 재개 가능한 generator 작업(`*Task`)으로 바꾸고, 같은 이름의 동기 래퍼가 `pkcDrainTask`로 한 번에 drain합니다(결과·순서 동일). `__pkcTask` 메시지는 작업 객체를 돌려줍니다.
- `tower-simulation.js`(`towerBenchmarksTask`), `expedition-daily-plan.js`(`dailyExpeditionPlanTask`·`adaptiveExpeditionPlan`·`expeditionThemeAuditTask`), `shiny-trade-plan.js`(`planShinyTradesTask`)도 같은 규칙.
- Safari 유저스크립트: `safariSimulationWorker` 인라인 폴백을 ~16ms 시간 조각으로 나눠 `requestAnimationFrame`으로 양보(`pumpInline`·`slice`·`yieldToPage`). `terminate()`는 다음 조각부터 멈춥니다.
- 이로치 교환: `planShinyTradesTask`가 `includeRanked`(기본 `false`)일 때 `rank > 0` 보내기 후보를 제외. `shiny-trade-panel.js`·`popup.html`에 “랭크 있는 포켓몬도 보내기” 체크박스(기본 해제)와 계산 중 진행률 문구 추가.
- `manifest.json` 0.4.85, Safari 유저스크립트 `@version` 0.4.85, Chrome ZIP 재빌드(276 엔트리).

## v0.4.84 · 이로치 교환 계산 실패 수정 — 페이지 CSP의 blob 워커 차단 대응
- `simulation-worker.js` catch가 `{error:true, message}`를 함께 보내고, `shiny-trade-panel.js`·`simulation-popup.js`가 워커 오류를 `console.warn`으로 남깁니다(화면 문구 유지).
- Safari 유저스크립트: `safariSimulationWorker`가 페이지 CSP(`worker-src 'self'`)로 blob: 워커가 막히면 같은 `safariSimulation`을 페이지 스레드에서 인라인 실행하도록 폴백(ready 핸드셰이크·5초 무응답 대응).
- `manifest.json` 0.4.84, Safari 유저스크립트 `@version` 0.4.84, Chrome ZIP 재빌드(276 엔트리).

## v0.4.83 · 포케캐치 v0.6.331 전체 동기화 — 친구 등급·대여 이로치 보너스·전용기·밤 보너스·교환 공식
- 확장 데이터·로직을 게임 v0.6.331과 동기화 — 친구 등급 복원(`.fg-hb > span` 숫자·등급명·전리품 %·points), 대여 이로치 `sb` 보너스(shinyBonus), 메가입치트 atk 147·메가요가램 atk 140, 전용기 7종 위력·명중 + `hyperspace-fury`, 10종 학습표 + `dark-void`, 밤 보너스 7개 전설 구역 한정, 엘리트 V 재도전(`adv.zone.again`) 대여 제외, 헬가나이트 실내 밤 드롭(`inside:true`), `normalZoneRules` 5종·`simulationData.knobs` 12키+72001, `WORLD_TRADE` 상수·`WORLD_SHINY` 가중치·교환 대기식, 날씨 `psyche`.
- `popup.html`: 공략 게시판(`#guides`) 바로가기 링크 추가.
- `manifest.json` 0.4.83, Safari 유저스크립트 `@version` 0.4.83, Chrome ZIP 재빌드(276 엔트리).

## v0.4.82 · 공략 게시판 최신 패치노트 모바일 가독성 개선
- 확장 모듈 코드 변경 없음 — 공략 게시판(`index.html`) 가독성 개편에 맞춘 버전 범프입니다.
- `manifest.json` 0.4.82, Safari 유저스크립트 `@version` 0.4.82, Chrome ZIP 재빌드(276 엔트리).
- 공략 게시판: 최신 3개 패치 상세와 최근 패치 카드에 ‘한눈에 보기’ 요약 박스 + 카테고리 소제목 + 한 줄 불릿 리스트 적용(내용·수치 변경 없음).

## v0.4.81 · 디스코드 게임 업데이트 v0.6.33·v0.6.331 공략 게시판 반영
- 확장 모듈 코드 변경 없음 — 공략 게시판(`index.html`) 카드 갱신에 맞춘 버전 범프입니다.
- `manifest.json` 0.4.81, Safari 유저스크립트 `@version` 0.4.81, Chrome ZIP 재빌드(276 엔트리).
- 공략 게시판: 게임 v0.6.33 업데이트 카드 `#guide-patch-0633`, 핫픽스 v0.6.331 카드 `#guide-patch-06331` 추가, `#guide-patch-notes` 135건 갱신, `#guide-patch-market` v0.6.33·v0.6.331 교환 조정 반영.
- 공략 게시판: `#guide-type-top5`(18개 타입별 최강 딜러 TOP 5)를 v0.6.331 데이터로 재계산(6개 타입 변경: 격투·비행·에스퍼·바위·악·페어리).

## v0.4.80 · 배틀타워 시뮬레이터 상태이상 로직 반영 (화상·독·마비·수면·얼음·혼란)
- `tower-data.js`: `towerData.status` — 실게임 v0.6.32 `STATUS.MOVES` 80종(대표 75%·공격 기술 30%·상태이상기 75% 상한), `STATUS.immune`(불꽃·얼음·독·강철 + 전기 마비 면역), 260종 상태이상기 학습 목록.
- `tower-simulation.js`: `towerStatusRules`·`towerStatusMove`·`towerStatusStat`·`towerSpeed`·`towerCanGet`·`towerInflict`·`towerResistFactor`·`towerResistRecord`·`towerStatusMoveList`·`towerSupportMove`·`towerBeforeMove`·`towerAfterMove`·`towerAct` 추가. `towerBenchmarks`가 상태이상(화상·독·마비·수면·얼음·혼란)을 부여·유지·도트 피해·행동 불가까지 처리하고, 층 사이 아군 상태이상을 이월합니다(혼란은 층 시작·교체 시 초기화).
- `simulation-worker.js`: `attack()`/`bestAttack()` 상태이상 보정 인자와 `hit.status` 전달 보강. 기존 `damage()`의 화상·독 감쇠와 중복 적용되지 않도록 배틀타워 호출에서는 `null`을 넘깁니다.
- `simulation-popup.js`: 배틀타워 결과 안내 문구를 상태이상 반영에 맞게 수정.
- Safari 유저스크립트 동기화, Chrome ZIP 재빌드(276 엔트리).

## v0.4.79 · 지하통로 친구 대여 우선 추천 — 동점이면 친구 대여 → 우정 전리품 보너스 순
- `expedition.js`: `expeditionLootBonus`·`expeditionTieBreak`·`expeditionScoreCompare`·`expeditionScoreBetter`·`expeditionTeamLent`·`expeditionTeamLootBonus`·`expeditionTeamTieBreak`·`expeditionTeamCompare`·`expeditionTeamBetter`·`expeditionAllocationTieBreak` 추가. `expeditionPlans()`가 점수 동점(1e-9 이내)이면 친구 대여 → 높은 `lootBonus` → 기존 순서로 고릅니다.
- `expedition-daily-plan.js`: `ranked` 정렬, `recommend()` 팀원·팀 비교, `adaptiveExpeditionPlan`의 `pick()`·`optimizerOrder`·후보 정렬·`verified` 정렬, 옵션 비교(`compare`/`strongest`/`best`), 다중 팀 `better()`·`options` 비교에 동일 타이브레이커 적용.
- `simulation-worker.js`: `slotTeams`의 후보·개체·팀 후보 정렬과 `compareExpeditionAssignments`·`assignSlots`(다중 슬롯)·`expedition-peaks` 정렬에 동점 시 lent 포함 팀 → 높은 전리품 보너스 우선 적용.
- 중복 점검: 내 개체+같은 종 친구 대여는 별개 `rosterIndex`로 유지(합침·누락 없음), 팀 규칙(`teamBeingKey` 중복 금지·대여 최대 1마리) 유지.
- Safari 유저스크립트 동기화, Chrome ZIP 재빌드(276 엔트리).

## v0.4.78 · 디스코드 게임 업데이트 v0.6.32 공략 게시판 반영
- 확장 모듈 코드 변경 없음 — 공략 게시판(`index.html`) 카드 갱신에 맞춘 버전 범프입니다.
- `manifest.json` 0.4.78, Safari 유저스크립트 `@version` 0.4.78, Chrome ZIP 재빌드(276 엔트리).
- 공략 게시판: 게임 v0.6.32/v0.6.313/v0.6.312 업데이트 카드 4개 추가, `#guide-patch-notes` 133건 갱신, `#guide-patch-market` 12/19 시장 설명 반영.

## v0.4.77 · 도감 이로치 미등록 필터 확장 — 키우미집·교환 분기 포함 및 진화 필터 추가
- `shiny-dex-data.js`: `shinyDexEvolutionGraph`·`shinyDexReachable` 추가. `shinyDexBreedingGaps`는 같은 계열에서 자신·정방향 후손을 제외한 미등록 이로치(하위·분기)를, `shinyDexEvolutionGaps`는 정방향 후손의 미등록 이로치를 오름차순으로 반환합니다.
- `dex-registration.js`: 인게임 도감 `진화`(`evolveOwned`) 필터 추가, 뱃지 `계열 미등록 N종`/`진화 미등록 N종`, 툴팁 `같은 계열(하위·분기)`/`상위 진화 단계` 문구.
- `dex-view.js`·`popup.html`: 가이드 팝업 `진화` 버튼(`dex-evolve-owned`, `키우미집` 바로 오른쪽)과 `evolveOwned` 모드, 목록 문구 `계열 이로치 미등록`/`진화 이로치 미등록`.
- Safari 유저스크립트 동기화, Chrome ZIP 재빌드(276 엔트리).

## v0.4.76 · 최대 이로치 도감 채우기 타 지방 동시 등록 — 선택 지방 우선·동률이면 타 지방 합산
- `shiny-trade-plan.js`: 지방 고정 최대 도감 채우기에서 `withRegistration`이 타 지방 등록을 버리지 않도록 `gain`에 모두 기록하고, `compareTradeCoverage(a, b, focus)`가 선택 지방 우선·동률이면 전체 신규 등록 순으로 정렬합니다. `focusGain`, `shinyTradeGainLabel`, `shinyTradeGainNames` 추가, `combineShinyTradePaths` 병합 dedup·`focusGain` 노출.
- `shiny-trade-panel.js`: 결과 카드 요약 `신오 2종 + 타 지방 1종 · 총 3종` / `신오 2종`, `새로 등록` 목록의 `(타 지방)` 표시, 효율 줄의 타 지방 내역 표시.
- Safari 유저스크립트 동기화, Chrome ZIP 재빌드(276 엔트리).

## v0.4.75 · 사탕공장 이상한사탕 보상 공식 수정 — 30층까지 10층마다·이후 20층마다 5개
- `daily-event-simulation.js`: `candyRareRewards(from, cleared)`를 실게임 `CANDY_RUN`(SB_N 5, SB_AT 10, SB_EVERY 10, SB_SLOW 30, SB_SLOW_EVERY 20)과 `ce(floor)` 판정식대로 다시 작성했습니다. 10·20·30층과 50·70·90층…에서만 5개씩, 구간 `[from, cleared]` 합산입니다.
- `simulation-popup.js`: 사탕공장 설명을 `30층까지 10층마다·이후 20층마다 이상한사탕 5개`로 갱신했습니다. `guide/index.html`의 같은 내용 문장도 정리했습니다.
- Safari 유저스크립트 동기화, Chrome ZIP 재빌드(276 엔트리).

## v0.4.74 · 크롬 확장 가이드 링크 수정 — 오늘 브리핑·전체 가이드·맵 찾기를 라이브 GitHub Pages로 연결
- `popup.html`: `#open-briefing` → `https://lppresident.github.io/pokecatch-extension/#briefing`, `#open-guide` → `https://lppresident.github.io/pokecatch-extension/`, `맵·포켓몬 찾기` → `https://lppresident.github.io/pokecatch-extension/#locations`로 변경해 예전 내장 가이드(`v0.4.29`) 대신 라이브 페이지를 엽니다.
- `popup.js`·확장 스크립트에 해당 링크를 가로채는 핸들러가 없음을 확인했습니다. Safari 유저스크립트는 기존 라이브 링크를 유지하고 버전만 `0.4.74`로 동기화했습니다.
- Chrome ZIP 재빌드(276 엔트리).

## v0.4.73 · 로토무 조건 필터 수정 — 조건 맞는 미포획 폼만 표시
- `roster.js` `readAdventureRewards()`: 로토무 정적 노드가 없을 때 `rotomMissing`(챕터·`once` 선행·479 포획·현재 시간대·실게임 `rotomWeather`/abomasite `megaCalm` 조건을 모두 만족하는 폼)만 `rotom.missing`으로 내려주고, 없으면 `rotom: null`로 숨깁니다.
- `adventure-rewards.js`: `missing` 행을 `장소 · 이번 모험에 없음 · 챕터 시작 때 25% 재판정`(확률 1인 기본 로토무는 `100% 등장`)으로 표시합니다. v0.4.72의 무조건 `로토무 · 25% 재판정` 대체 행을 제거했습니다.
- Safari 유저스크립트 동기화·ZIP 재빌드(276 엔트리).

## v0.4.72 · 이번 모험 출현 개편 · 로토무 있음/없음 · 화강돌 퀘스트 시간대
- 섹션 제목을 **`이번 모험 출현`**으로 바꿨습니다(`popup.html`). `획득 조건 보기 · N건` 요약에 로토무 행을 포함합니다.
- `dailyFieldRotom` 옵션 ON일 때만 일반 챕터의 현재 모험 판에서 로토무 `?` 정적 노드(`adv.nodes`의 `type:"static"`, id 479·47901~47905)를 찾아 상단 목록에 `있음`/`이미 지나감`/`없음`으로 표시합니다(`roster.js` → `adventure-rewards.js`).
- `adventure-item-data.js`의 `souls.ghostChapters`(신오 49·50·51·53·55·57·65)와 게임 시각(밤 20시~08시)으로 화강돌 영혼 퀘스트 행을 필터링합니다. 고스트가 나올 수 없는 낮에는 숨깁니다.
- Safari 유저스크립트 동기화·ZIP 재빌드(276 엔트리).

## v0.4.71 · Dax#3248·Koo#6670 친구를 위한 이스터에그 (모바일 접힘 아이콘)
- Safari 유저스크립트(모바일 가이드)에서 `Dax#3248`은 접힘 아이콘이 항상 🍠, `Koo#6670`은 항상 🐷로 표시됩니다. 해당 트레이너의 설정 > 모바일 표시에는 스위치 대신 `당신은 고구마라 설정이 불가능합니다` / `당신은 돼지라 설정이 불가능합니다`가 보입니다.
- 친구 목록은 `downloads/friend-emojis.json`의 `"아이디#태그": "이모지"` 한 줄로 서버에서 추가합니다(익스텐션 재배포 불필요). 게임 페이지를 열 때 1회만 받아오고(업데이트 확인과 동일), 성공 시 캐시·실패 시 캐시 → 내장 기본값 폴백.
- Chrome 확장에는 이 설정이 없어 로직 변경 없이 버전만 0.4.71로 맞췄습니다(ZIP 재빌드, 276 엔트리).

## v0.4.70 · 컨텐츠별 중복·이로치·폼 편성 규칙 실게임 대조
| 컨텐츠 | 중복 판정 | 같은 종 일반+이로치 | single 폼(폼·색 구분 없이 종당 1마리) | TEAM_APART | 메가 | 전설·환상 |
|---|---|---|---|---|---|---|
| 모험·파밍 / 지하통로(3마리) / 포록 보스 / 사탕공장 / 일반 전설존 포획 / 아르세우스 포획전 / 시간제 메가 레이드 | `beingOf` | 가능 | 불가 | 불가 | 1마리 | 상한 없음 |
| 오늘의 레이드 · 지역 레이드(내 2 + 대여 4) | `beingOf` | 가능 | 불가 | 불가 | 1마리 | 1마리(`RAID.LEGENDS`) |
| 엘리트 I~V · 이로치 V · 엘리트 리그 · 전설 메가 레이드 | `speciesOf` | 불가 | 불가 | 불가 | 1마리 | 1마리(`ELITE.LEGENDS`) |
| 배틀타워 | `singleOf(id) || id` | 색 무시 종당 1마리 | 불가(기본종 키) | 적용 안 함 | 폼 id별 별도 키 | 상한 없음 |
- 실게임 `app.js` v0.6.311의 `FORMS.single` · `beingOf` · `speciesOf` · `TEAM_APART` · `ELITE.LEGENDS`(1) · `RAID.LEGENDS`(1) · 배틀타워 `ue`를 대조해 컨텐츠별 편성 규칙을 고정했습니다.
- **single 폼 12종 38폼**(테오키스·로토무·기라티나 오리진·쉐이미 스카이·아르세우스 17플레이트·영물폼 3종·큐레무 블랙/화이트·메로엣타 스텝폼·게노세크트 4카세트·해방 후파)은 폼·색 구분 없이 종당 1마리 — 화이트큐레무(64602)·블랙큐레무(64601) 일반+이로치도 어느 컨텐츠에서도 불가. 디아루가(483) 일반+이로치는 `beingOf` 컨텐츠에서만 가능하고 엘리트·엘리트 리그에서는 불가.
- **TEAM_APART**: 레시라무(643)×화이트큐레무(64602), 제크로무(644)×블랙큐레무(64601)만 불가(기본 큐레무 646 오포함 정정). **메가** 최대 1마리(배틀타워는 폼 id별 키), **레이드 전설** 최대 1마리.
- 수정: `expeditionCompatible` single 폼 일반+이로치 허용, `TEAM_APART` 646 오포함, `raidTeamCompatible` single 폼·전설 상한 누락, 지역 레이드 포획 전설 상한 누락, `eliteLeagueBenchmarks`·`projectionTeamError`·`elitePlan` 공통 `eliteTeamCompatible` 적용, `dex-species-data.js`에 `singleBases`·`single`(50종) 추가.

## v0.4.69 · 메가스톤 천장 카운트 지도·레이드 확장 (설정에서 켤 때만)
- `megaDropPity` 토글을 지도 `?` 스톤과 시간제 메가 레이드까지 확장했습니다. 지도 스톤은 `챕터 시작 시 1% (0/232회)` · `1.5%↑ (34/232회)` · `100% (다음 확정)`, 시간제 레이드는 `일반 3% (0/223회) · 이로치 3% (0/106회)` 형식으로 표시합니다(실게임 v0.6.311 `spotPity FROM 35·STEP 0.005`, `timedStonePity` 일반 `FROM 30·STEP 0.005` / 이로치 `FROM 10·STEP 0.01` 대조, 100% 확정 232·223·106번째 판정).
- 가이드 설정 → 게임 전체 표시 › **메가스톤 연속 미획득·천장 표시**(`megaDropPity`)로 라벨을 넓혔습니다. **기본 OFF** — 끄면 지도는 `다시 시작 시 1% 판정 (연속 미획득 보정)`, 레이드는 `일반 3% ↑` 등 기존 표기 그대로입니다. 지도 칩·상태 문구(`mega-map-badges.js`)에도 같은 토글이 적용됩니다.

## v0.4.68 · 야생 메가스톤 연속 미획득·천장 표시 (설정에서 켤 때만)
- 조형래 님(@hyungrae-cho) PR #5 반영: 야생 메가스톤 드롭 행에 `격파당 1% (0/297회)` · `격파당 4.5%↑ (105/297회)` · `격파당 100% (다음 확정)` 형식의 천장 카운트를 표시합니다. 실게임 v0.6.311 공식(`STEP 0.005`, `FROM 100·75·50`, 100% 확정 297·271·243번째)과 대조했습니다.
- 가이드 설정 → 게임 전체 표시 › **야생 메가스톤 연속 미획득·천장 표시**(`megaDropPity`) 체크박스로 켜고 끕니다. **기본 OFF** — 미획득·확정 횟수는 스포일러가 되어 게임의 재미를 줄이기 때문에 설정에서 직접 켠 경우에만 보입니다. 끄면 기존 `격파당 N% (연속 미획득 보정)` 표기 그대로입니다.

## v0.4.67 · 지하통로 시뮬레이터 상태이상 전면 반영 (마비·수면·얼음·혼란)
- 실게임 `app.js` v0.6.311 기준으로 비데미지 상태이상기(도깨비불·최면술·맹독·이상한빛 등) 선택·발동 확률(`STATUS_MOVE_CHANCE` 0.3)과 `STATUS_RESIST`(수면·얼음·마비 ×0.6씩, 하한 ×0.25)를 반영했습니다. `(공격자, 방어자)` 쌍당 1회 계산해 `unit.hits` 캐시에 저장합니다.
- 마비(스피드 ×0.25, 25% 행동 불가, 3턴), 수면(1~3턴, 방어 ×0.75), 얼음(20% 해동, 특방 ×0.75), 혼란(2~5턴, 33% 자해)과 화상·독 스탯 보정·도트 5턴(1/8)을 실게임과 맞췄습니다.
- 상태이상은 층 간 이월되고 캠프·가디언 전 회복에서만 해제되며, 혼란은 전투 시작 시 초기화됩니다.
- `statusData.moves["tri-attack"]`을 `tri`·20%로 보정하고, 전기 타입 마비 면역은 지하통로 판정에만 적용했습니다.

## v0.4.66 · 헬가나이트 불가 장소 6곳 정정 + 진행표 배지 실제 출현 중에만 표시
- 메가스톤 야생 드롭을 실게임 v0.6.311 출현표와 대조해 헬가나이트가 나올 수 없는 6곳(성도 지하·라디오타워, 성도 22번도로, 신오 트로피가든·212번도로 북쪽, 칼로스 프렌드사파리)을 제거했습니다(47→41행). v0.4.63에서 잘못 추가한 22번도로·트로피가든·212번도로(북쪽) 3곳도 정정했습니다.
- 입치트나이트 조건에 `(프렌드사파리는 밤)`을 명시하고 확장 가이드 표를 루트와 동기화했습니다.
- 진행표(지도) 배지(활화르바·달콤한꿀 나무·로토무)는 실제 출현 중(`live`)일 때만 표시하고, 아니면 기본 게임 UI를 그대로 둡니다. 「오늘 브리핑」 패널은 유지됩니다.

## v0.4.65 · 오늘 브리핑 항목별 표시 분리 (활화르바·달콤한꿀 나무·로토무)
- 가이드 설정 → 게임 전체 표시 › 오늘 브리핑을 활화르바 / 달콤한꿀 나무 / 로토무 독립 체크박스 3개로 분리했습니다(`dailyFieldLarvesta` · `dailyFieldHoney` · `dailyFieldRotom`).
- 기존 단일 `dailyField` 값은 새 항목 키가 없을 때 그대로 이어받고(하위 호환), 한 항목을 바꾸면 그 키만 저장합니다. 3개 모두 끄면 「오늘 브리핑」 패널과 지도 배지를 숨기고, 로토무를 켜면 로토무 6종과 칼로스 황폐해진 호텔 배지가 그대로 표시됩니다.

## v0.4.64 · 오늘의 파밍 브리핑 로토무 6종 + 공략 게시판 게임 공식 패치노트
- 오늘의 파밍 브리핑에 로토무 6종(기본 + 히트·워시·프로스트·스핀·커트로토무)을 추가했습니다. 게임 내 「오늘 브리핑」 패널과 지도 배지, 가이드 `#briefing` 카드·조건 표·7일 예상 창에서 장소·날씨·시간 조건과 퀘스트·야생 확률을 보여줍니다.
- 실게임 v0.6.311 기준으로 로토무 6종의 정적 조우·야생 출현지(칼로스 황폐해진 호텔 실내 포함), 날씨는 게임과 같은 해시·지역 가중치로 계산하고 칼로스 리그 클리어 후 217번도로 눈보라 보정을 반영했습니다.
- 공략 게시판(루트 `index.html` `#guides` `.gb-posts`) 맨 위에 게임 개발자 공식 패치노트 카드 `#guide-patch-notes`를 추가했습니다. 인게임 `CHANGELOG`(v0.6.311) 130건(2026-10-10 ~ 2026-12-23)을 한국어로 정리했습니다.

## v0.4.63 · 오늘의 이로치 레이드 6슬롯 추천 + 이로치만 추천 · 모드별 UI 정리 · 메가스톤 가이드 대조
- 오늘의 이로치 레이드 편성 추천이 내 2 + 대여 4 = 6슬롯을 기준으로 계산하고, 대여 후보 전체에서 호환되는 최적 4마리를 고릅니다. `#evt-lend`·`#evt-pc` 추천 테두리와 `×` 오표시를 고쳤습니다.
- 가이드 설정 → 추천 후보 제한에 `이로치만 추천`을 추가했습니다. 모든 모드 후보·일일 레이드 대여 후보·배틀타워·육성 비교·랭크 V 후보·직접 편성 빈 자리 탐색에 적용됩니다.
- 친구 대여를 쓰지 않는 모드(배틀타워·모험 파밍·포록 보스·사탕공장·월드보스·fete15·육성 비교·랭크 V 전망)에서 친구 대여 UI를 숨깁니다.
- 메가스톤 가이드를 실게임 v0.6.311과 대조해 헬가나이트 출현 3곳, 야생·시간제 레이드·지도 스톤·지존의 원석 천장 확률, 날씨·시간 라벨, 소수 확률 표기를 수정했습니다.

## v0.4.62 · 친구 제안 제외 버튼 + 타입별 최강 딜러 TOP 5 공략
- 친구 대여 후보 요약 옆 `친구 제안 제외` 버튼과 설정의 `친구 대여 포켓몬 제외` 체크박스를 추가했습니다. 대여 개체를 추천·시뮬레이션 후보에서 빼고, 일반 포획 레이드의 대여 지원 명단(`lentMons`)도 비웁니다. 설정은 브라우저에 저장됩니다.
- 배포 페이지 공략 모음에 `18개 타입별 최강 딜러 TOP 5` 카드를 추가했습니다(v0.6.311·`3d4b31f6fd` 실게임 데이터 검증).
- 친구 대여 제외 시 추천 후보 수가 줄어들며, 요약 문구가 `친구 대여 후보 · 제외 중 (전체 N마리)`로 표시됩니다.

## v0.4.61 · 영물폼 일반 포획 시뮬 수정 + 직접 편성 빈 자리 조합 탐색
- 영물폼 존(64101/64201/64501)의 실게임 배율을 normalZoneRules에 추가해 일반 포획 시뮬 실패를 고쳤습니다.
- 직접 편성에서 1~5자리를 고정하고 빈 자리만 자동으로 채워 상위 조합을 찾습니다. 조합 제외 후 재탐색과 대체 추천 펼침도 포함합니다.
- 성스러운불꽃(sacred-fire) 위력을 160으로 복구했습니다.

