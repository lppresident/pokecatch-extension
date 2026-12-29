## 포케캐치 가이드 v0.4.118 · 지하통로 시뮬레이터 개편 — 현재 편성·전용 계산·공통 결과 카드

지하통로 시뮬레이터의 정보 구조를 다시 설계했습니다. 편성한 팀을 직접 평가하고 추천팀이 얼마나 더 좋은지 빠르게 판단할 수 있습니다.

### 현재 편성 탭
- 상단을 **[현재 편성] [팀 추천]** 두 탭으로 나눴습니다. 읽을 수 있는 편성이 있으면 첫 방문 기본 탭은 현재 편성이며, 첫 진입에서만 완성된 팀을 자동 계산합니다.
- 저장된 팀(`eventTeams['under:<bay>']` + `under.next[bay]`)과 탐험 중인 팀(`occupied.slots`의 테마·`team` UID 순서·`mons`)을 순서 그대로 읽어, 현재 능력치와 현재 순서로 **1층부터 다시 계산한 평균 도달층**과 10~90 백분위를 3열 카드(번호·테마·상태 / 스프라이트 3개 / 평균층·상세)로 보여 줍니다. 탐험 중인 팀은 “탐험 중”으로 표시하되 계산에서 빼지 않으며, 실제 남은 탐험 결과가 아닌 재시뮬레이션임을 상세에 밝힙니다.
- 0~2마리는 n/3 편성, 중복·초과·누락·알 수 없는 테마·프로필 없음은 그 행만 계산 불가로 표시하고 나머지 갱도는 계속 계산합니다. `slot.res`·도달층·`expeditionPreview.runs`는 쓰지 않습니다.

### 전용 계산 경로와 순서 검증
- 워커에 독립 `expedition-current` 요청을 추가하고 `slotTeamsTask` 현재팀 측정 로직을 공유 함수로 분리했습니다. 기본 100회·시드 0이며 모든 갱도의 기본 결과를 먼저 보낸 뒤 순서 검증을 진행합니다.
- 순서 검증: 같은 3마리의 6 순열을 24개 탐색 시드로 비교해 대안 1개를 고르고, 기본 계산과 겹치지 않는 두 독립 시드 구간에서 현재 순서와 대안 순서를 각 100회 동일 시드끼리 짝지어 비교합니다. **두 구간 모두 1.0층 이상**일 때만 “순서 변경 시 +x.x층”을 표시하며, 이미 출발한 팀은 “다음 출전 참고”로 안내하고 편성·탐험은 바꾸지 않습니다.

### 팀 추천 공통 카드
- 현재 빈자리·오늘 전체·테마 최고·제외 점검·가상 편성·레이드 고려·테마별 최고 등 모든 모드가 같은 카드 렌더러를 사용합니다. 같은 조건에서 평가한 현재 결과가 있을 때만 “현재 x → 추천 y (+z층)”를 표시합니다.
- 원석/보상표·동일 종 교체 비교·탐험 일지·대여 보너스·세부 통계는 상세 펼침에 보존하고, 검증 횟수·배정 기준은 고급 설정으로 접었습니다.

### 갱신·오류
- UID·순서·테마·전투 조건을 포함한 스냅샷 키로 해당 행만 무효화하며, 시간 경과·남은 시간·스포일러 설정 변경으로는 재계산하지 않습니다. 출발·복귀·팀 변경·화면 전환 때 이전 요청을 취소하고 요청 번호·스냅샷 키가 다른 늦은 응답은 버립니다. 진행률(n/4)과 실패한 행만 다시 계산 버튼을 제공합니다.

### 검증
- `node --test tests/*.test.cjs` 전체 통과, `python3 scripts/verify-release.py` 통과, Chrome ZIP 재빌드·Safari 유저스크립트 동기화.

## 포케캐치 가이드 v0.4.117 · 게임 v0.6.353 반영·배틀타워 폼 가이드

- 게임 v0.6.353·v0.6.352 패치 카드 2건과 InsomniacPillow의 `BATTLE TOWER FORMS GUIDE` 인포그래픽 카드를 공략 게시판에 추가했습니다. 배틀타워 종당 1자리 규칙, 1자리 공유 폼과 각자 한 자리인 폼, 아르세우스·금지 규칙 예외, 6마리 선발과 층수 레벨 제한을 한국어 인포그래픽으로 정리했습니다.
- `#guide-patch-notes`를 143건·v0.6.353 기준으로 갱신했습니다(v0.6.35·v0.6.342는 한 줄 요약으로 이동).
- 게임 번들 대조: 데이터 스냅샷(POKEDEX·EVOLUTIONS·MOVES·BASE_EXP·TYPES·KALOS·CONFIG·FORMS·STATUS)은 v0.6.351과 동일해 시뮬레이터·추천 변경이 없으며, 교환 데이터 `shiny-trade-data.js`의 빌드 표기만 `fcec65bbe0`으로 맞췄습니다.

## 포케캐치 가이드 v0.4.116 · 엘리트 전투 진단

- 엘리트 팀 비교 결과 상단에 전투 진단 데이터 복사를 제공합니다. 계산 당시 보스/아군 최종 능력치, HP, 개체별 랭크·포록·이로치·배율·기술 제한, 계산 결과와 첫 번째 모의 전투의 최대 500개 타격 기록 및 생존 상태를 포함합니다.
- 진단은 계산된 내 팀·추천팀에서 직접 생성하고, 최근 비교에도 함께 보존합니다. 계정·친구 이름 및 개체 UID는 포함하지 않습니다. Chrome·Safari 공통이며 전투 공식·추천 알고리즘은 변경하지 않습니다.

## 포케캐치 가이드 v0.4.115 · Safari 도감 빈 결과·세로 스크롤 복구

- Safari 패널의 문서 어댑터에 누락되었던 createDocumentFragment 지원을 추가하여 가이드 도감 전체 나열 중 발생하던 오류를 수정합니다.
- 성공적으로 렌더링한 경우에만 결과 캐시를 갱신하여 실패 후 동일 결과를 재시도할 수 있습니다.
- 도감의 세로 스크롤 영역을 복원하고 가로 방향만 overflow-x:hidden으로 제한합니다. 터치 동작의 강제 제한은 제거합니다. 전체 나열 및 카드 겹침 방지 레이아웃은 유지합니다.

## 포케캐치 가이드 v0.4.114 · 도감 가로 스크롤·카드 겹침 수정 및 전체 나열

- 내 도감 결과의 가로 스크롤을 차단하고, 그리드 및 상단 필터 폭을 가이드 안으로 제한합니다. 결과 자체의 중첩 스크롤은 제거하여 가이드의 세로 스크롤로 탐색합니다.
- 카드의 정사각형 비율 강제를 제거하고 내용에 맞춰 행 높이가 늘어나게 조정합니다. 이미지와 긴 이름/보유 정보가 인접 카드에 겹치지 않도록 제한합니다.
- 전체 지방 및 단일 지방 보기에서 더 보기 버튼을 제거하고 일치하는 결과를 전부 나열합니다. 접은 지방은 펼칠 때 생성하며 이미지 지연 로딩 유지, 동일 결과는 자동 갱신 시 재생성하지 않습니다.
- Chrome 및 Safari 공통 가이드 UI만 변경합니다.

## 포케캐치 가이드 v0.4.113 · 내 도감 카드 디자인 및 지방별 섹션

- 기존 아이콘을 확대하고 이미지 중심 카드 디자인으로 개선합니다. 희귀도별 색상은 은은한 그라데이션과 테두리로 표시하며 번호·이름은 이미지 아래에 배치합니다.
- 교환 목표는 작은 교환 표시가 있는 카드 전체를 눌러 선택할 수 있습니다. 다른 보유/육성 정보 및 기존 필터는 유지합니다.
- 전체 지방 보기에서 관동~칼로스 및 기타 결과를 지방별 섹션으로 구성합니다. 섹션 접기/펼치기, 지방별 결과 수, 지방별 더 보기(16개씩)를 제공합니다. 특정 지방 선택 시 기존 단일 그리드와 전체 더 보기 유지.
- Chrome과 Safari 공통 UI만 변경하며 원래 게임 도감에는 개입하지 않습니다.

## 포케캐치 가이드 v0.4.112 · 내 도감 그리드 및 메뉴 압축

- v0.4.110~111에서 추가한 게임 도감 VGrid 연결 및 독립 압축 목록을 제거하고, 게임 도감 등록·필터의 v0.4.109 동작을 복원합니다. 다른 업데이트는 유지합니다.
- 가이드 내 도감 결과를 기존 이미지·이름·번호가 있는 희귀도 색상 그리드로 변경합니다. 흔함 회색, 조금 드묾 파랑, 드묾 보라, 전설/유일/지존은 별도 색상입니다. 교환 목표·육성/보유 정보·검색 및 페이지 추가 표시 기능은 유지합니다.
- 내 도감 필터 메뉴 3열 및 낮은 버튼 높이, 일반/이로치와 희귀도 선택칸 한 줄 배치로 공간을 절약합니다. Chrome과 Safari에 동일 변경을 반영합니다.

## 포케캐치 가이드 v0.4.111 · Safari 도감 압축 결과 대체 경로

- 게임 VGrid 연결이 실패하는 환경에서도 저장 데이터를 기준으로 가이드 필터 5종을 지방별 압축 목록으로 표시합니다. 비일치 항목 흐림 처리를 제거합니다.
- 게임 자체 검색·타입·희귀도 등과는 별개인 가이드 결과이며, 항목을 누르면 원래 게임 도감으로 돌아가 번호를 검색합니다. 기존 게임 필터에 따라 카드 자동 열기가 제한될 수 있습니다.
- VGrid 연결이 되는 환경에서는 기존 게임 카드 재정렬 경로를 유지합니다. 가이드 필터 해제 시 원본 도감을 다시 표시합니다.

## 포케캐치 가이드 v0.4.110 · 도감 필터 압축 정렬 복구

- 이로치 미등록·키우미집·진화·교환·Lv.100 미만 보유 필터의 결과를 게임 VGrid에서 빈칸 없이 재배치합니다.
- 게임 자체 검색·이로치/희귀도/타입 필터와 합성하고, 지방 접기 및 상세 카드 클릭과 기존 등록·레벨 배지를 유지합니다.
- 게임의 지방별 카운트와 상세 카드 이전/다음은 게임 자체 필터 기준으로 유지됩니다. 가이드 결과가 없는 지방은 빈 상태로 남을 수 있습니다.
- VGrid 연결을 확인할 수 없는 환경은 기존 강조 표시로 안전하게 대체하고 안내합니다. Chrome/Arc·Safari 모두 동일 코드를 사용하며 업데이트 후 게임 새로고침이 필요합니다.

## 포케캐치 가이드 v0.4.109 · 게임 v0.6.351 반영 — 제작자 한마디 창·교환 수요별 정리·친구 3시간 새로고침 (공략 카드)

게임 클라이언트 **v0.6.351**(빌드 `ab134b0fa7`, `app.a01ad7ce1a.js`)의 제작자 한마디 1회 팝업·교환 후보 수요별 정리·친구 3시간 새로고침과 버그 수정을 공략 게시판에 반영했습니다. 번들 대조 결과 확장 데이터·시뮬레이터·DOM 셀렉터에 영향이 없어 교환 데이터 빌드 표기만 갱신했습니다.

### 게임 v0.6.351 대조
- 공식 변경 기록 141건(`notes/ko.json` 20 + `notes/ko-old.json` 121, 2026-10-10 ~ 2026-12-28) — 직전 140건에서 1건 추가(`🐛 v0.6.351 · 버그 수정`).
- 번들 데이터 스냅샷(POKEDEX·EVOLUTIONS·MOVES·BASE_EXP·TYPES·KALOS·FORMS·STATUS, `learnAll` 포함)은 v0.6.35와 완전히 같고, `CONFIG`도 `DEV_WORD.ALL_BEFORE = Date.UTC(2026, 11, 29)` 한 항목만 추가됐습니다 → 타입별 최강 딜러 TOP 5·확장 시뮬레이터 변동 없음.
- **제작자 한마디 창**: 다음에 게임을 열 때 딱 한 번 뜹니다(오래 플레이한 계정에만, 후원 버튼 포함). 새 계정은 몇 시간 플레이 뒤 한 번만.
- **교환**: 내놓을 포켓몬 목록이 수요별로 나뉘고 즐겨찾기는 맨 아래에 모입니다. 진행 중인 제안이 3개여도 만들기 화면이 남고 최대라고 알려 줍니다.
- **친구**: 목록이 3시간마다 새로고침되고 남은 시간이 표시됩니다(요청·답변은 계속 자동 도착). 다른 기기 타이틀 화면에 온라인 저장 시각이 표시됩니다.
- **빌려준 포켓몬·레이드**: 레이드 중 추가한 포켓몬은 다음 도전부터 합류(`Raids.lentJoin`, `raids.allies` uid `rl-<그룹 키>-<n>`), 지하통로는 HP 가득 출발, 팀 선택은 친밀도 레벨 정렬·친구 카드 표시 통일.
- **이로치 알**: 새 `neverShiny` 규칙으로 한 번도 이로치로 얻은 적 없는 종(교환으로 보낸 것 포함)이 먼저 나옵니다.
- **버그 수정**: 지하통로·키우미집에 간 포켓몬 팀 제거, 배틀 중 왼쪽 카드가 싸우고 있는 구역·리그 열기, 챕터 메가 레이드는 메가스톤 2개 보유 시 배틀 후 챕터 복귀, 도감 희귀도 필터 빈 지방 숨김, 팀 선택 큰 포켓몬 잘림·PC 검색 흔들림·태블릿 시작 층 겹침·PC 메가 필터 순서·미발견 실루엣·친구 코드 수정.

### 확장·사이트 변경
- 확장 데이터·시뮬레이터·DOM 셀렉터 변경 없음(확장이 쓰는 선택자 토큰 중 사라진 것 0개). `extension/shiny-trade-data.js`와 Safari 사본 2곳의 빌드 표기만 `v0.6.351 (build ab134b0fa7)`로 갱신.
- `index.html`: 새 패치 카드 `#guide-patch-06351`(`#guide-update-notes` 맨 위), `#guide-patch-notes` 기준 v0.6.351·141건 갱신(v0.6.341 상세는 한 줄 요약으로 이동), 버전 배지 v0.4.109.
- 회귀 테스트 `tests/v06351-guide-patch.test.cjs`(5개) 추가. 버전 범프 v0.4.109, Chrome ZIP·Safari 유저스크립트 동기화.
- 근거와 대조표: [docs/v06351-bundle-diff.md](docs/v06351-bundle-diff.md)
- 이전 v0.4.108 설치 파일은 커밋 0da9691(또는 GitHub Releases)에서 다운로드할 수 있습니다.

## 포케캐치 가이드 v0.4.108 · 현재 모험팀 6마리 만렙 알림

- 기존 모험 2~5번 제한을 없애고 현재 모험팀 1~6번의 개체 UID를 추적합니다.
- 캐리어 위치와 무관하게 만렙 전환을 감지하며, 이미 Lv.100인 개체나 새로 편성한 만렙 개체, PC 보유 개체에는 알림을 보내지 않습니다.
- 모험팀 알림 ON/OFF 설정 및 기존 중복 방지 기록은 유지합니다. 키우미집은 별도 옵션 그대로입니다.

## 포케캐치 가이드 v0.4.107 · 브라우저 알림 · 사이드패널 상세 결과 복구

- 데스크톱 Chrome·Arc: 설정에서 키우미집 Lv.100, 지하통로 종료, 교환 마감 1분 전, 교환 성사, 모험 2~5번 Lv.100을 각각 켜고 끌 수 있습니다. 기본 꺼짐, 테스트 알림 제공.
- 저장 데이터만 읽습니다. 레벨 전환·교환 성사는 게임 탭이 열려 있어야 하며 예약 종료 알림은 실행 중인 브라우저의 알람을 사용합니다. 교환 성사는 게임이 기록한 실제 완료 로그(out-done)를 기준으로 하며, 오프라인 동안 발생한 성사는 게임에서 수령·저장될 때 알립니다. Safari 유저스크립트는 Chrome 시스템 알림을 지원하지 않습니다.
- 레이드/엘리트 상세 결과가 사이드패널에서 중단되던 미로드 함수 참조를 수정합니다. 게임 내 요약은 유지합니다.
- 교환 성공/실패 예정 배지 및 관련 설정, 제거된 인라인 계산 바의 설정을 없앱니다.

## 포케캐치 가이드 v0.4.106 · 인라인 계산 바 제거 — 게임 화면 DOM 섞임 수정·Safari 계산기 동기화

게임 화면(엘리트 모드·전설 구역·엘리트 리그·지하통로·레이드·팀 선택창)에 끼워 넣던 인라인 **‘현재 레벨 · 100회 · 계산 시작’** 바를 완전히 제거했습니다.

### 원인과 수정
- 게임의 화면 갱신 함수 `t.UI.morph`는 `childNodes`를 인덱스(위치) 순서로 짝지어 제자리 변형(in-place)하는 positional morph입니다. 확장이 `#map-root`의 `.ttl.ev-ttl` 안에 재사용하던 단일 `action` DIV가 챕터 화면의 `div.ttl-t`와 같은 인덱스로 짝지어져 그 요소 자체가 게임의 챕터 제목(`웅·바위·스톤배지`, `비올라·벌레·버그배지`)으로 변한 뒤 테오키스/레지아이스 상세와 팀 선택창 빈 슬롯 위에 다시 삽입되며 화면이 섞였습니다.
- 인라인 바의 생성·삽입·이동 코드(CSS·옵션 스위치·계산 시작/취소 버튼·진행률·숨김 iframe 호스트·티켓 메시지 처리)를 `extension/in-game-calculator.js`와 Safari 유저스크립트의 `mountInlineCalculator()`에서 모두 제거했습니다.
- 추천 요약(`details[data-pkc-calc-summary]`)은 그대로 표시됩니다. 헤더 행(`.ttl / .evt-ttl / .map-head`) **바깥**에 배치하고, 게임 morph가 노드를 제자리 변형했는지 확인하는 무결성 가드(소유 확인 후 재생성)를 추가했습니다.
- 사이드패널/팝업의 수동 시뮬레이터, 팀 선택창 추천 카드·배지(`recommendation-hints.js`), 지하통로 가방 미리보기는 유지됩니다.

### 변경 파일
- `extension/in-game-calculator.js` — 인라인 액션 바 제거, 공용 코어 `pkcInGameCalculator({doc, readScreen})`, 요약 무결성 가드·`headerAnchor` 배치
- `downloads/pokecatch-guide-safari.user.js` — 같은 코어 블록(바이트 동일)·`mountInlineCalculator()` 래퍼로 재빌드, `@version 0.4.106`
- `extension/manifest.json`·`downloads/extension-version.json`·`index.html`·`README.md`·`extension/README.md` — 0.4.106
- `downloads/pokecatch-guide-extension.zip` 재빌드
- 회귀 테스트 `tests/v04104-remove-inline-calc-bar.test.cjs`(+ `tests/helpers/mini-dom.cjs`) 추가, 기존 버전 단언·UI 감사 테스트 갱신

### 검증
- `node --test tests/*.test.cjs` 전체 통과(신규 테스트 포함): Chrome·Safari 각각 `t.UI.morph` 반복 전환 55회(5화면×55 = 275전환, 테오키스→스톤/버그배지→레지아이스→지하통로 고대 팀3→어둠 팀4) 위반 0건, 게임 DOM 무-확장 대조 동일, 공백 없는 compact 템플릿·`<details>` 충돌 가드 통과.
- `python3 scripts/verify-release.py` 통과.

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

## 포케캐치 가이드 v0.4.103 · 공략 게시판 8종 인포그래픽 리디자인 — 색·티어표·테마 카드·배지·스프라이트

@destryyy 공략 카드 8종의 펼친 본문을 텍스트·불릿 나열에서 원본 인포그래픽 느낌의 리치 비주얼 HTML/CSS로 개편했습니다.

### 카드별 변경
- `#guide-underground-top10` — 12개 구역 테마 카드(구역 색 그라디언트 헤더·상대 타입 배지·1~10위 랭킹·스프라이트·금색 베스트 3인·평균 도달 층 숫자) + '먼저 키울 6마리' 스트립.
- `#guide-legendary-rank` — S(빨강)·A(주황)·B(노랑)·C(초록)·D(파랑)·F(회색) 컬러 티어표와 포켓몬 칩, 전설 1마리 제한·같이 못 쓰는 조합 callout.
- `#guide-mega-top20` — 지하통로 1~5위 / 엘리트 V 1~5위 2단 패널(★전설 표시) + 통합 S/A/B 티어표.
- `#guide-rare-uncommon` — 조금 드묾 TOP 10 / 드묾 TOP 10 2섹션 컬러 랭킹 그리드.
- `#guide-underground-teams` — 6개 테마 카드(메가 있음/없음 2행·스프라이트 3마리·공격/특공 포록 배지·평균 도달 층·best 태그) + v0.6.35 12개 구역 경고 callout과 `#guide-underground-top10` 링크.
- `#guide-mega-raids` — KPI 배지 스트립(칼로스 리그 해금·약 1시간 개방·승리당 3%·일반 약 25승/이로치 약 15승) + 메가 레이드 10종 컬러 카드(장소·날씨 배지·날씨 추가 개방·메가루카리오 특별 팁).
- `#guide-arceus-boss` — 일정·규칙 KPI 배지 + 실드/포획 단계 카드 + 첫 공격 추천 6마리 + 격투 최적 팀(24/25/26초).
- `#guide-candy-rankup` — 랭크 I~V 전환 구간 시각 막대(최적 레벨 강조) + '이상한사탕 1개 = 특대 몇 개 가치' 컬러 표 + 기준별 필요량 전체 표(지역별 EXP·랭크별 전환 레벨, 5 이상 최적 행 강조). 12월 18일 게임 코드 기준 표기 유지.

### 유지·기술
- 접힌 목록(summary)·카드 id·`data-guide-category`·공유 버튼·`#guide-update-notes` 접이식·'업데이트' 필터 자동 펼침·출처(@destryyy)·디스코드 원문 링크·버전 함정 안내 유지. 원본 인포그래픽 이미지는 카드 하단 접이식 `원본 인포그래픽 보기`로 정리.
- `guide-board.js`: 한국어 이름·폼 키 스프라이트 슬롯 지원(로컬 아이콘 시트 우선, mega-sprites 폴백), 이니셜 폴백.
- 모든 수치는 `assets/guide-1228/*.webp` 원본 8장을 직접 열어 대조했습니다.
- 회귀 테스트 `tests/v04103-guide-board-infographics.test.cjs` 추가(총 144개), 버전 범프 v0.4.103, Chrome ZIP(275파일) 재빌드, `python3 scripts/verify-release.py` 통과.

## 포케캐치 가이드 v0.4.102 · 디스코드 공략 8종 게시·공략 게시판 정리 — 업데이트 노트 접이식·최신 배너 제거

디스코드 `#guide-and-tips`에 12월 19~28일 새로 올라온 **@destryyy 공략 이미지 8종**을 공략 게시판과 원본 자료에 게시하고, 패치 카드가 공략 카드를 밀어내던 공략 게시판 순서를 정리했습니다.

### 게시한 공략 8종 (카드 id · 카테고리)
- `#guide-underground-top10` (지하탐험, 12/28) — 지하통로 12개 구역 TOP 10 (v0.6.35, 1200×5929). 미리보기 + 접이식 전체 보기.
- `#guide-legendary-rank` (랭킹, 12/28) — 전설 랭크업 티어표 S~F (v0.6.33). 티어별 전체 목록 접이식.
- `#guide-mega-top20` (랭킹, 12/28) — 메가 TOP 20: 지하통로 1~5위·엘리트 V 1~5위·통합 S/A/B (v0.6.33).
- `#guide-rare-uncommon` (랭킹, 12/28) — 조금 드묾·드묾 랭크업 TOP 10 (v0.6.33).
- `#guide-underground-teams` (지하탐험, 12/28) — 지하통로 6개 테마 베스트 팀 (v0.6.33). 현재 v0.6.35는 12개 테마라는 안내와 `#guide-underground-top10` 링크 포함.
- `#guide-mega-raids` (육성, 12/28) — 메가 레이드 10종의 장소·날씨·개방 조건과 스톤 확률 (v0.6.33).
- `#guide-arceus-boss` (육성, 12/28) — 아르세우스 월드보스 실드·포획 규칙과 최적 팀 (v0.6.33).
- `#guide-candy-rankup` (육성, 12/28) — 경험사탕 특대·이상한사탕 전환 구간과 기준별 필요량 (12월 18일 게임 코드 기준).

각 카드: 맨 위 `한눈에 보기` 요약 → 짧은 소제목·한 줄 불릿 → `assets/guide-1228/…webp` 미리보기(누르면 원본 새 창) → 디스코드 원문 링크와 @destryyy 출처. 긴 이미지는 `max-height` 미리보기로 모바일 스크롤이 길어지지 않게 했고, 5929px 지하통로 표는 접이식으로 전체 이미지를 펼쳐 볼 수 있습니다.

### 공략 게시판 정리
- 패치 카드 16건(공식 패치노트 총정리 `#guide-patch-notes` + 버전별 패치 카드 15건)을 맨 위 `#guide-update-notes` 접이식 한 줄로 묶어 기본 닫힘으로 두었습니다. 새 패치 카드는 이 접이식 안 맨 위에 추가합니다(HTML 주석으로 표시).
- 그 아래에 공략 카드 13개(새 8개 + 기존 랭킹·배틀타워·육성·지하탐험 5개)가 최신순으로 먼저 보입니다.
- `guide-board.js`: '업데이트' 필터를 누르면 접이식을 자동으로 열고, '전체'로 돌아오면 닫습니다. `#guide-patch-…`·`#guide-update-notes` 해시로 들어오면 해당 카드와 조상 접이식을 열고, 필터에 가려져 있으면 그 분류로 전환합니다.
- 최신이 아닌 12/16 자료를 '최신 레이드 랭킹'으로 소개하던 상단 `.gb-feature` 배너를 제거하고 JS 참조를 가드했습니다(CSS 정리).

### 원본 자료(`#sources`)
- 12/26~28 갱신본 8종을 새 썸네일(`assets/source-thumbnails/*-thumb.webp`)로 추가하고, 같은 주제의 v0.6.01 자료 4종(지하탐험 랭크 V·드묾/조금 드묾 티어표·전설 주얼 투자 티어표·메가 TOP 20)은 '이전 버전 v0.6.01'으로 표시했습니다(옛 이미지 파일 유지).

### 검증·버전
- 회귀 테스트 `tests/v04102-guide-board-guides.test.cjs` 8개 추가(총 134개). `guide-board.js`를 가짜 DOM에서 실행해 필터·해시 전환과 접이식 열림/닫힘을 확인합니다.
- 버전 범프 v0.4.102: `extension/manifest.json`·`downloads/extension-version.json`·Safari `@version`·`index.html` 배지. Chrome ZIP 재빌드(275파일). `python3 scripts/verify-release.py` 통과.

## 포케캐치 가이드 v0.4.101 · 도감 VGrid 가상 스크롤 대응 — 등록 배지 오버레이·필터 흐림·즉시 반영

게임 클라이언트 **v0.6.35**(`app.443c0fff1a.js`)에서 도감이 가상 스크롤 그리드(`VGrid`)로 바뀌면서 깨진 게임 화면 도감(`#screen-pokedex.active #dex-regions`)의 확장 표시를 수정했습니다.

### 원인
- `#dex-regions .dex-grid`가 4줄 단위 `.vg-block`을 `position: absolute`로 배치하고 보이는 줄만 마운트하는 `VGrid`로 전환됐습니다. `VGrid`는 `.dex-cell` 높이를 배지 없는 원래 크기로 한 번만 측정해 모든 줄의 `top`을 고정합니다.
- 기존 `extension/dex-registration.js`는 등록 칩·레벨 배지를 일반 흐름(`margin-top`)으로 붙여 셀 높이를 키웠고(모바일 58→93px, 데스크톱 98→116px), 아랫줄 `.vg-block`과 겹쳤습니다. 필터는 `display: none`으로 숨겨 빈 구멍이 남았고, 스크롤로 새로 마운트된 셀의 배지는 최대 1초 뒤(`setInterval`)에야 붙었습니다.

### 변경 사항
- **높이 불변 오버레이 배지**: `[data-pkc-dex-registration]`·`[data-pkc-dex-level]`을 `position: absolute` 오버레이로 배치했습니다. 데스크톱은 왼쪽 위 한 줄 등록 칩 아래에 `최고 Lv.X`·`진화 미등록 N종`, 모바일(≤640px)은 계단식 등록 칩 + 도감 번호 위 레벨 배지이며 레벨 배지가 있는 모바일 셀은 등록 칩을 숨겨 좁은 셀에서도 스프라이트·번호를 가리지 않게 했습니다.
- **VGrid 변경 즉시 반영**: 도감 화면이 활성일 때만 `#dex-regions`에 `MutationObserver(childList: true, subtree: true)`를 연결해 새 `.vg-block`·교체된 `.dex-cell`을 감지하고 `requestAnimationFrame`으로 디바운스해 배지·필터를 적용합니다. 화면이 닫히면 관찰을 해제하고 cleanup에서도 `disconnect()`·`cancelAnimationFrame()`을 정리합니다.
- **필터 흐림 방식**: `VGrid`의 절대 좌표 특성상 `display: none`은 빈 구멍을 만들므로, 필터 비일치 셀은 자리를 그대로 둔 채 `opacity: .18` + `filter: grayscale(1)`로 흐리게 표시합니다. 게임 `VGrid`의 클릭·상세 보기·좌표 계산은 건드리지 않습니다.
- `downloads/pokecatch-guide-safari.user.js`에 같은 `dex-registration` 변경을 동기화하고 버전을 0.4.101로 올렸습니다. `extension/manifest.json`·`downloads/extension-version.json`·Chrome ZIP 재빌드.
- 회귀 테스트 `tests/v0635-dex-registration-vgrid.test.cjs` 4개 추가(총 126개).
- 검증: Playwright 헤드리스(390×844 모바일·1280×800 데스크톱)에서 실제 `app.5301a8463b.css`·`app.443c0fff1a.js`의 `VGrid`·셀 템플릿으로 셀 높이 증가 0px, 줄·블록 겹침 0건, 스크롤 새 블록 배지 부착 13~25ms(수정 전 500ms대), 필터 흐림 빈 구멍 0건을 확인했습니다. 자세한 측정값은 PR 본문에 기록합니다.

## 포케캐치 가이드 v0.4.100 · 게임 v0.6.35 반영 — 지하통로 테마 12개·바위 채굴 30초·테마별 탐험 일지 (공략 카드·지하통로 데이터)

게임 클라이언트 **v0.6.35**(빌드 `4683d5b759`, `app.443c0fff1a.js`)의 지하통로 새 테마 6개·바위 채굴 시간 단축·테마별 탐험 일지를 공략 게시판과 확장 데이터·시뮬레이터에 반영했습니다.

### 게임 v0.6.35 대조
- 공식 변경 기록 140건(`notes/ko.json` 20 + `notes/ko-old.json` 120, 2026-10-10 ~ 2026-12-27) — 직전 139건에서 1건 추가(`✨ v0.6.35 · 새 기능`).
- 번들 데이터 스냅샷(POKEDEX·EVOLUTIONS·MOVES·BASE_EXP·TYPES·KALOS·FORMS·STATUS, `learnAll` 포함)은 v0.6.342와 완전히 같습니다. 타입별 최강 딜러 TOP 5는 18타입 모두 변동 없습니다.
- **지하통로 테마 6 → 12개**: 수풀(풀·벌레·페어리) · 공업(전기·강철·독) · 빙결(얼음·물·비행) · 유골(고스트·땅·바위) · 아지트(격투·악·노말) · 운석(드래곤·불꽃·에스퍼) 추가. 18타입 모두 두 테마에서 주역(고대의 fairy 포함).
- **바위 채굴 시간**: `WALL_MS` 45초 → **30초**, `WALL_FROM` 25·50·75·100층 28·25·22·18초(150층 10초 그대로), 새 `WALL_DEEP {FROM:250, MS:5000}` — 250층부터 바위 하나에 **5초**. 생존 인원 배율 `WALL_SLOW [1.8,1.8,1.2,1]`은 그대로.
- **테마별 탐험 일지**: 세이브 `under.log[테마]`에 최고 기록 팀·최근 팀을 저장해 팀 선택 화면에서 한 번에 재사용. 출발 층도 팀 선택 화면에서 선택, 탐험 결과는 탐험 카드에 바로 표시, 주얼 “부수기…” 버튼 왼쪽 고정.
- **편의성·버그 수정**: 팀 선택 컴퓨터 확대, 전설의 구역·엘리트 리그에서 바쁜 포켓몬은 회색 자리표시(데이터 수집 영향 없음), 오프라인·시작·화면 열기·배틀 계산 속도 개선, 오래된 바로가기 로그아웃 수정, 배틀타워·친구 선물 이로치 알 중복 모습 포함, 도감 이로치 몬스터볼 표시 수정.
- **공식 기록 외 코드 값**: `WORLD_TRADE.SHINY_MYST.POP`이 `[1/3, 2/3]` 배열에서 `2/3` 한 값으로 바뀌어 미스터리 이로치 확률 단계가 1·2·3단계 → 2·3단계가 됐습니다. `SAVE_BLOB: true`와 새 `SaveBlob` 모듈로 클라우드 동기화가 blob(압축) 형식으로 바뀌었고(로컬 `gachamon-save-v1` 형식은 그대로), `learnAll`은 지연 getter로 바뀌었습니다(값 동일).

### 확장·사이트 변경
- `extension/recommend.js`: `themes` 12개(새 테마 6개 한국어 이름·타입) + 고대에 빠져 있던 fairy 타입 보정.
- `extension/simulation-data.js`: 6개 구간(151·251·386·493·649·721) 야생 풀을 게임 규칙으로 12테마 재생성(고대 +fairy, 갤러리 +폴리곤 137 보정).
- `extension/expedition-optimizer-data.js`: 새 테마 6개 수호자 풀 추가, 고대에 토게키스 468 추가.
- `extension/expedition-data.js`·`expedition.js`: `expeditionWallMs`·`expeditionWallSteps`(새 채굴 시간 공식), 벤치마크 없는 테마의 `reference` 순위 폴백.
- `extension/shiny-trade-data.js`: `build` `4683d5b759`, `shinyMyst.POP` 2/3.
- `index.html`: 새 패치 카드 `#guide-patch-0635`, `#guide-patch-notes` 기준 v0.6.35·140건 갱신(v0.6.34 상세는 한 줄 요약으로 이동), 지하통로 가이드·`#guide-underground-start` 소요 시간 재계산, 버전 배지 v0.4.100.
- 회귀 테스트 `tests/v0635-underground-themes.test.cjs`(9개) 추가 — 총 122개 통과. `dailyExpeditionPlan` 골든은 입력의 제외 테마 목록 증가(4→10)만 반영. 버전 범프 v0.4.100, Chrome ZIP 276엔트리 재빌드.
- 근거와 대조표: [docs/v0635-bundle-diff.md](docs/v0635-bundle-diff.md)
- 이전 v0.4.99 설치 파일은 커밋 14d9085(또는 GitHub Releases)에서 다운로드할 수 있습니다.

## 포케캐치 가이드 v0.4.99 · 게임 v0.6.342 반영 — 제안 취소 수수료 안내·교환 가이드 문구·iPad 메뉴 (공략 카드·교환 데이터)

게임 클라이언트 **v0.6.342**(빌드 `89eb0ac82c`, `app.9cd34683c1.js`)의 교환 수수료 안내·가이드 문구·iPad 메뉴 수정을 공략 게시판에 반영했습니다.

### 게임 v0.6.342 대조
- 공식 변경 기록 139건(`notes/ko.json` 20 + `notes/ko-old.json` 119, 2026-10-10 ~ 2026-12-27) — 직전 138건에서 1건 추가(`🧭 v0.6.342 · 편의성 개선`).
- 번들 데이터 스냅샷(POKEDEX·EVOLUTIONS·MOVES·BASE_EXP·TYPES·KALOS·FORMS·STATUS)과 `CONFIG`는 v0.6.341과 완전 동일합니다. 공식 기록에 없는 새 상수도 없습니다. 타입별 최강 딜러 TOP 5는 18타입 모두 변동 없습니다.
- **교환 제안 취소**: 철회 창에 잃게 되는 수수료를 표시 — “수수료 {n} ₽를 잃습니다. 수수료는 아무도 받지 않은 채 제안이 끝나야만 돌려받습니다.” 수수료 금액·반환 규칙은 그대로이고 안내문만 추가됐습니다.
- **게임 가이드 교환 페이지**: 수요 표 위에 “오퍼는 표시된 시간 안에 성사될 가능성이 가장 높고, 그 시간이 지나면 가능성이 낮아집니다.” 안내 추가.
- **iPad**: 왼쪽 메뉴 높이 `100dvh` 보정과 `pointer: coarse`에서 `overscroll-behavior-y: contain` — 맨 아래까지 스크롤, 가이드·Discord 버튼 잘림 수정.
- **미기재 변경**: `Clock`이 실제 시계·성능 시계 차이(30초 초과)를 보정하고 `Clock.steady`로 서버 동기화 전 저장 시각을 고정합니다. 세계 트레이너 교환·도감 이로치 확률·일일 초기화가 이 시계를 쓰며, 게임 규칙·상수·확장 계산에는 영향이 없습니다.

### 확장·사이트 변경
- `extension/shiny-trade-data.js`(Safari 사본 2곳): `build` `2211e63b0a` → `89eb0ac82c` 표기만 갱신.
- `index.html`: 새 패치 카드 `#guide-patch-06342`, `#guide-patch-notes` 기준 v0.6.342·139건 갱신(v0.6.332 상세는 한 줄 요약으로 이동), 교환 안내·시장 카드에 수수료 안내와 가이드 문구 반영.
- 회귀 테스트 `tests/v06342-trade-fee-guide.test.cjs`(5개) 추가 — 총 113개 통과. 버전 범프 v0.4.99, Chrome ZIP 276엔트리 재빌드.
- 근거와 대조표: [docs/v06342-bundle-diff.md](docs/v06342-bundle-diff.md)
- 이전 v0.4.98 설치 파일은 커밋 947d8d5(또는 GitHub Releases)에서 다운로드할 수 있습니다.

## 포케캐치 가이드 v0.4.98 · 친구 대여 실측 이로치 보정 및 버전 보관
- 게임이 직접 저장한 친구 목록에서 실제 이로치 보정·랭크·포록을 읽습니다. 최신 서버 스냅샷을 우선하고 오래된 캐시가 덮어쓰지 않도록 합니다.
- 최신 전체 목록이 비어 있으면 이전 대여를 복원하지 않으며, 서로 다른 종/폼·이로치 상태의 숨은 능력치를 섞지 않습니다. Safari와 Chrome 양쪽 적용.
- 실제 보정이 없는 경우에만 +10% 추정으로 표시합니다. 친구 탭 새로고침 이후 재계산하세요.
- main 검증 성공 후 GitHub 버전 태그와 Chrome ZIP·Safari 스크립트 릴리즈를 자동 보관합니다. 이전 v0.4.96·v0.4.97은 원래 커밋으로 복원합니다.

## 포케캐치 가이드 v0.4.97 · 친구 대여 이로치 보정 수집 수정
- Safari에 Chrome과 같은 읽기 전용 친구 목록 응답 수집기를 포함하고 document-start/auto로 실행, 기존 가이드는 DOM 준비 뒤 시작합니다.
- Chrome/Safari fetch·XHR 응답 수집, DOM 캐시의 폼·이로치 일치 확인, 누락 필드와 명시 null 구분, 실제 +0%·+10% 유지.
- 지하통로 개체 교체 비교 및 대여 목록에 실제 보정 미확인 시 +10% (추정) 표기; 친구 탭에서 재수집 안내. 페이지 접근 제한 시 저장본 폴백.

## 포케캐치 가이드 v0.4.96 · 2대2 자동 선택 및 친구 대여 능력치 정합성

- PR #34: 2대2·3대3 자동 선택 공식, 배틀타워·사탕공장 출전 유지 +0.1, 동점 순서, 후보당 점수 한 번 계산.
- PR #35: 최신 friends_list 우선 병합, DOM 누락값 폴백, null 이로치 보너스 +10% 처리(명시 0은 유지), 포록 단독 변경 감지.
- v0.4.95의 전설 메가 및 교환 패치 유지. Chrome ZIP·Safari 엔진 동기화.

## 포케캐치 가이드 v0.4.95 · 게임 v0.6.341 반영 — 전설 메가 이로치 조정·교환 편의성 (공략 카드·시뮬레이터 배율)

게임 클라이언트 **v0.6.341**(빌드 `2211e63b0a`, `app.69ed3ef602.js`)의 전설 메가 레이드 이로치 밸런스 조정과 교환 편의성 개선을 공략 게시판·확장 시뮬레이터에 반영했습니다.

### 게임 v0.6.341 대조
- 공식 변경 기록 138건(`notes/ko.json` 20 + `notes/ko-old.json` 118, 2026-10-10 ~ 2026-12-26) — 직전 137건에서 1건 추가(`🧭 v0.6.341 · 편의성 개선`).
- 번들 데이터 스냅샷(POKEDEX·EVOLUTIONS·MOVES·BASE_EXP·TYPES·KALOS·FORMS·STATUS)과 `CONFIG`는 v0.6.34와 완전 동일합니다. 공식 기록에 없는 새 상수도 없습니다. 타입별 최강 딜러 TOP 5는 18타입 모두 변동 없습니다.
- **전설 메가 레이드 이로치(색이 다른 버전) 8종** — 엘리트 색이 다른 배율표에 새로 추가: **HP ×0.8 공통**, 공격력 메가뮤츠X ×0.965 · 메가뮤츠Y ×0.97 · 메가라티아스 ×0.97 · 메가라티오스 ×0.98 · 원시가이오가 ×0.96 · 원시그란돈 ×0.96 · 메가레쿠쟈 ×0.96 · 메가디안시 ×0.96. 일반 버전과 엘리트 I~V 배율은 그대로입니다.
- **교환**: 내 제안 탭에서 ✨ Shiny 버튼으로 일반·이로치 제안 바로 전환, 내 제안 한 줄 표시, 받고 싶은 포켓몬 고르기 수요 순 정렬과 수요·지방·도감 미등록 필터, 게임 가이드 교환 페이지에 수요·시장 확률표 추가.
- 게임 가이드 수요 표(일반/이로치): 수요 높음 100%·1~5분 / 100%·10~40분, 수요 있음 100%·5~25분 / 40~50%·10분~1시간 30분, 수요 낮음 95~100%·20분~1시간 / 5~20%·1~3시간. 시장 분위기(이로치 오퍼만): 조용 −35%·최대 40% 느리게 / 보통 효과 없음 / 활발 +25%·최대 1.6배 / 북적 +75%·최대 2.5배. 클라이언트 `SHINY_MOOD`·`WORLD_TRADE` 상수와 수요·대기 공식은 변경 없습니다.
- 버그 수정: 도감(휴대폰) 발견 장소 → 챕터 페이지 바로 열기, 키우미집(휴대폰) 부화 시간 한 줄 표시, iPhone·iPad 오래된 캐시(`pokecatch-shell-*`·`pokecatch-packs`) 자동 정리(7일에 1회, 저장 데이터 무관).

### 확장·사이트 변경
- `extension/raid-rules-data.js`(Safari 사본 포함): `shinyEliteKnobs`에 전설 메가 8종 추가(56 → 64종). 이로치 전설 메가 레이드 시뮬레이션에 적용됩니다.
- `extension/shiny-trade-data.js`(Safari 사본 2곳): `build` `3a36937a76` → `2211e63b0a` 표기만 갱신. 상수·공식 변경 없음.
- `index.html`: 새 패치 카드 `#guide-patch-06341`, `#guide-patch-notes` 기준 v0.6.341·138건 갱신(v0.6.331 상세는 한 줄 요약으로 이동), `#guide-patch-market`에 수요·시장 확률표 추가, 교환 안내 문단 보강.
- 회귀 테스트 `tests/v06341-elite-chroma-knobs.test.cjs`(6개) 추가 — 총 80개 통과. 버전 범프 v0.4.95, Chrome ZIP 276엔트리 재빌드.
- 근거와 대조표: [docs/v06341-bundle-diff.md](docs/v06341-bundle-diff.md)
- 이전 v0.4.93 설치 파일은 커밋 88361e6fc53a6d187b9a489d468e1fc8df03bdd7에서 다운로드 가능합니다.

## 포케캐치 가이드 v0.4.93 · 게임 v0.6.34 반영 — 마나피 이로치 알·교환 규칙 정리 (공략 카드·교환 데이터)

게임 클라이언트 **v0.6.34**(빌드 `3a36937a76`, `app.dcec7d513c.js`)의 키우미집 두 번째 퀘스트·교환 규칙 변경을 공략 게시판과 확장 교환 데이터에 반영했습니다.

### 게임 v0.6.34 대조
- 공식 변경 기록 137건(`notes/ko.json` 20 + `notes/ko-old.json` 117, 2026-10-10 ~ 2026-12-26) — 직전 136건에서 1건 추가(`✨ v0.6.34 · 새 기능`).
- 번들 데이터 스냅샷(POKEDEX·EVOLUTIONS·MOVES·BASE_EXP·TYPES·KALOS·FORMS·STATUS)은 v0.6.332와 완전 동일, 타입별 최강 딜러 TOP 5도 18타입 모두 변동 없습니다.
- `CONFIG`는 4곳만 추가(공식 기록 없는 상수): `PENSION.SHINY_LOCK [490]`(마나피 알 부화 이로치 불가), `UNDERGROUND.RECORD_FROM`(2026-12-08 UTC — 그 전 깊이는 최고층에서 제외), `WORLD_TRADE.SHINY_MORE 3`(확정 이로치 배치 `perMin × BOARD_SHINY × 3` 추가), `WORLD_TRADE.SHINY_MYST`(미스터리 이로치 계산 값).
- 새 마나피 두 번째 퀘스트: 신오 수로 220·223·226의 `egg:490:shiny`(`after:490 · eggs:100 · team:[490] · shiny:true`). 알 부화로는 마나피 이로치가 나오지 않고 이 퀘스트 알로만 확정 이로치를 받습니다.
- 교환: 일반 모습을 잡은 적이 있어야 이로치를 받을 수 있던 규칙(`normalCaught`)이 삭제됐습니다. 수요 등급·대기 시간·가중치 공식은 그대로입니다.
- 지하통로 기록 초기화, 키우미집 오프라인 사탕 XP 계산 수정, ×3 알 메시지 표시 시간, 이미지 재시도·레이아웃 수정.
- 직전 v0.6.33 잠수함 변경 보강: `LEAGUE_TRAINERS.xp`(관동 ×2.4·성도 ×2.2·그 외 ×2)는 그 지방 리그를 클리어하면 ×1.0으로 떨어집니다(확장 오프라인 계산은 v0.4.89 반영).

### 확장·사이트 변경
- `index.html`: 새 패치 카드 `#guide-patch-0634`, `#guide-patch-notes` 기준 v0.6.34·137건 갱신(v0.6.33 상세는 한 줄 요약으로 이동), 교환 규칙 안내·시장 카드·키우미집 확률 안내·리그 파밍 각주 정정.
- `extension/shiny-trade-data.js`(및 Safari 사본 2곳): `build` `3a36937a76`, `shinyNew [[0,0.15]]`, `shinyMore: 3`, `shinyMyst` 추가.
- 회귀 테스트 `tests/v0634-shiny-trade-data.test.cjs`(3개) 추가. 버전 범프 v0.4.93, Chrome ZIP 276엔트리 재빌드.
- 근거와 대조표: [docs/v0634-bundle-diff.md](docs/v0634-bundle-diff.md)
- 이전 v0.4.92 설치 파일은 커밋 813254f16bd0d04389033de6643efc334f6e18c4에서 다운로드 가능합니다.

## 포케캐치 가이드 v0.4.92 · 지하통로 개체·친구 대여 교체 비교 · 폴링 중 계산 보호

지하통로 추천에서 **같은 종·폼 내 내 개체와 친구 대여 개체의 교체 비교**를 볼 수 있고, Safari에서 1.5초 갱신이 진행 중 시뮬레이션을 끊던 문제를 고쳤습니다.

### 지하통로 개체·친구 대여 교체 비교
- 현재/추천팀, 하루 배정(일일·레이드 고려), 테마별 최고층, 테마별 독립 추천에서 같은 종·폼 내 개체·대여 개체 교체 결과를 표시합니다. 탐색·검증에서 이미 계산한 결과만 표본 수가 가장 큰 것으로 재사용하며 추가 전투는 실행하지 않습니다.
- 다른 추천팀에 배정된 개체와 이미 출전·대여 중인 개체는 제외하고, 종·폼 중복 금지와 팀당 대여 1마리 규칙을 그대로 적용합니다. 미계산 교체는 "이미 계산한 교체 결과 없음", 규칙에 어긋나면 "이 자리만 교체하면 출전 불가", 표본이 적으면 참고용으로 표시합니다.
- 여러 자리를 함께 바꾸는 조합은 기존 계산 결과가 있는 조합만 보여 주고, 평균층 차이와 대여 보너스를 함께 표시합니다.

### 진행 중 계산 보호와 결과 로스터 고정
- Safari 1.5초 폴링(`refreshGame`)이 친구 대여 캐시 갱신·시도 횟수·교환 화면 같은 표시용 변화에도 진행 중 계산을 리셋하던 문제를 고쳤습니다. `battleKey`가 같은 전투면 계산을 유지하고, 보스·단계·이로치 단계·날씨(`battleWeather`·`raidWeather`)·레벨·크기·타입·관측 기술·레이드 보정·동료·`dexEnd`·`autoSwitch` 등 계산 조건이 바뀌면 정상적으로 리셋합니다.
- `friendLendKey`에서 갱신 시각(`friendLendCacheUpdatedAt`)을 제외했습니다.
- 완료 결과는 `{result, roster}`로 계산 시점 로스터와 함께 보관해 레벨 기준 토글·뷰 전환·원정 스냅샷 복원 후 다시 그리기와 "추천 엔트리 저장"·"엔트리 저장"·"직접 편성으로 가져오기"·"이 조합 편집" 콜백이 계산 시점 `rosterIndex`로 개체를 풉니다.

### 검증
- 회귀 테스트 20개 추가(`simulation-polling-cancel` 7, `battle-key-worker-inputs` 5, `expedition-cached-copies` 3, `cached-result-roster` 5) → `node --test tests/*.test.cjs` **71개 통과**.
- `python3 scripts/verify-release.py`: 275 ZIP 파일 일치, JS 106개 문법 검사, Safari 내장 엔진 일치. 버전 범프 v0.4.92, Chrome ZIP 276엔트리 재빌드.
- 이전 v0.4.91 설치 파일은 커밋 fbce8866e0d497d3004cfa3067c15bd24415aa0f에서 다운로드 가능합니다.

## 포케캐치 가이드 v0.4.91 · 챕터 메가 레이드 날씨 출현 반영 (게임 v0.6.332)

게임 클라이언트 **v0.6.332**(빌드 `e2057e16bb`, `app.c66a5bfb29.js`)의 **챕터 메가 레이드 날씨 출현 수정**을 공략 게시판과 오늘 브리핑 타임테이블, 확장 계산에 반영했습니다.

### 게임 v0.6.332 대조
- 공식 변경 기록 136건(`notes/ko.json` 20 + `notes/ko-old.json` 116, 2026-10-10 ~ 2026-12-26) — 직전 135건에서 1건 추가.
- 번들 데이터 스냅샷(POKEDEX·EVOLUTIONS·MOVES·BASE_EXP·TYPES·KALOS·FORMS·STATUS)는 v0.6.331과 동일. `CONFIG`는 `WORLD_TRADE.SHINY_NEW` 0.05 → 0.15 한 곳만 변경됐습니다(공식 변경 기록에 없음).
- 코드 변경은 `MegaChapters` 모듈: `active(key, slot)`가 `"mraid:<key>"` 해시 판정에 더해, `when`이 **rain/snow**인 레이드(메가야도란·메가샤크니아 비, 메가얼음귀신 눈)는 그 노드의 자연 날씨 롤(`WEATHER.roll(node, slot)`)이 해당 날씨면 등장합니다. 레이드 종료 시각은 연속으로 등장하는 시간대만큼 늘어 최대 12시간 뒤까지가 됩니다.
- 타입별 최강 딜러 TOP 5는 v0.6.332 번들로 다시 계산해도 18타입 모두 변동 없습니다.

### 확장·사이트 변경
- `daily-field-data.js`(및 `extension/` 사본): `megaChapter` — 세 raid의 장 종합 기후·노드 기후 추가.
- `daily-field.js`(및 `extension/`·Safari 사본): `megaRaidWeather`(게임 `WEATHER.roll` 이식) 추가, `megaRaidActive`가 비·눈 노드 날씨 일치를 함께 판정. 로토무 날씨의 `megaRaidActive`(메가눈설왕 눈보라)는 대상이 아니어서 결과가 그대로입니다.
- `briefing.js`(및 `extension/guide/` 사본): 시간제 메가 레이드 타임테이블이 `dailyField.megaRaidActive`를 사용.
- `index.html`: 새 패치 카드 `#guide-patch-06332`, `#guide-patch-notes` 기준 v0.6.332·136건 갱신(v0.6.32는 한 줄 요약으로 이동), 메가 레이드 보상 안내 한 줄 보완, 변경된 스크립트 캐시 버스터.
- 회귀 테스트 `tests/chapter-mega-raid-weather.test.cjs`(6개) 추가. 버전 범프 v0.4.91, Chrome ZIP 276엔트리 재빌드.
- 근거와 대조표: [docs/chapter-mega-raid-weather-v06332.md](docs/chapter-mega-raid-weather-v06332.md)
- 이전 v0.4.90 설치 파일은 커밋 247c09b006b7d1746eed11c39a8fae3254ae50e2에서 다운로드 가능합니다.

## 포케캐치 가이드 v0.4.90 · 같은 종 교체 비교

- 동일 개체 비교 표에서 같은 종·폼의 내 포켓몬/친구 대여 개체를 묶어 펼쳐 볼 수 있습니다.
- 현재/추천팀의 같은 종 교체 비교는 기존 탐색·최종 검증 결과만 재사용합니다. 나머지 팀원과 순서가 완전히 일치할 때만 표시하고, 표본 횟수 및 미계산 상태를 명시합니다. 교체 보기 자체는 추가 전투 시뮬레이션을 실행하지 않으며, 여러 슬롯을 함께 바꿔도 이미 검증된 편성만 표시합니다.
- 동일 종 후보의 승률이 근소할 경우 추천 계산의 마지막에 최대 2개 교체 후보와 기준 편성을 각각 2,000회로 재검증합니다. 승률은 표본 수로 정규화하며, 소유/대여 여부만으로 우선순위를 강제하지 않습니다.

## 포케캐치 가이드 v0.4.89 · 오프라인 리그 파밍 시간

- 완료한 일반 리그의 파밍 분석에 온라인(기본)/오프라인 선택을 추가했습니다. 오프라인은 1.12초/행동, 관장전 및 화면 연출 제외 기준을 적용하며 편성 추천에도 같은 조건을 사용합니다.
- 완료한 리그의 일반 트레이너 첫 클리어 XP 배수(관동 2.4, 성도 2.2, 나머지 2.0)를 제거합니다. 관장·엘리트 XP는 그대로 유지합니다.
- 포획/이로치·구역형 시간제 메가·지역/일일 레이드 보스의 승리 전투 시간을 1배속과 오프라인 기준으로 구분 표시합니다. 포획 성공까지의 총 시간은 아닙니다.
- 자세한 근거와 한계: [오프라인 시간 모델](docs/offline-timing-v06332.md).

## 포케캐치 가이드 v0.4.88 · 레이드 날씨 및 상태이상 재검증

- 실게임 v0.6.331의 전설 메가 8종 개별 날씨 피해 배율을 적용합니다.
- 현재 전투 중인 일반 전설의 노드 weatherDamage/날씨를 전달하며, 관측 불가 미리보기에서는 기본값을 유지합니다.
- 행동 불가 턴에도 전투가 계속되고 개체가 살아 있으면 도트/마비 종료 처리를 실행합니다. v0.4.87의 스킵 턴 해석과 72.3% 비교 모델은 정정합니다.
- Chrome·Safari 엔진 동기화, 회귀 테스트 추가. 근거와 한계는 docs/weather-status-audit-v06331.md.
- 이전 v0.4.87 설치 파일은 커밋 3e53067425bf3c88e716aa48d70b8cefcf4f1b7c에서 다운로드 가능합니다.

## 포케캐치 가이드 v0.4.87 · 엘리트 전투 상태이상 타이밍 수정

- 혼란 자해·행동 불가 턴에는 도트 피해와 마비 해제 판정을 생략합니다.
- 마비 카운트는 행동 불가 여부와 관계없이 증가하고, 행동 가능 턴에만 지속시간 한도를 확인합니다.
- 제르네아스 이로치 V 고정 조건에서 확장 시뮬레이션 4,000회 승률이 80.9%에서 74.15%로 수정되어 감사에 사용된 규칙 모델(16,000회, 72.3%)과의 차이가 8.6%p에서 1.85%p로 감소했습니다. 잔여 규칙 차이는 추가 검증이 필요합니다.
- Chrome·Safari 엔진을 동기화하고 상태이상 회귀 테스트 4개를 추가했습니다.
- 이전 v0.4.86 소스 및 설치 파일은 배포 커밋 a718445771aa308b9b8218c7b70ff48b2a8a47ba에서 확인할 수 있습니다.

## 포케캐치 가이드 v0.4.86 · Safari 시뮬레이션 응답성 및 회귀 검증

### 변경
- v0.4.85에서 남았던 육성 가이드(지하통로·모험·엘리트 리그·레이드), 모험 파밍/대체 편성, 엘리트 리그, 오늘의 레이드, 포록 보스, 사탕공장도 generator 작업으로 연결했습니다. 지하통로 표본·편성 탐색, 레이드 전투 표본, 타워 층 경계에 재개 지점을 추가해 Safari 메인 스레드의 긴 작업을 줄입니다.
- 정상 워커는 같은 작업을 동기로 완료하며 시드, 반복 횟수, 계산 규칙과 순서를 유지합니다.
- Safari 폴백은 페이지의 메시지 핸들러를 수정하지 않고 독립 스코프를 사용합니다. 가능한 환경에서 입력을 복제하고, 첫 계산 전에 페이지에 양보하며 중단 시 남은 작업을 실행하지 않습니다.
- 회귀 테스트와 패키지 검증을 저장소에 포함합니다. 실제 iPhone Safari의 렌더링 및 성능 확인은 별도 필요합니다. 하나의 재개 지점 자체가 길면 그 시간만큼 화면이 지연될 수 있습니다.
- 이전 v0.4.85 설치 파일은 GitHub 태그에서 보존합니다.

## 포케캐치 가이드 v0.4.85 · Safari 인라인 폴백 프로그레스·양보 개선, 이로치 교환 랭크 있는 포켓몬 보내기 옵션

2026-12-26 Safari 유저스크립트가 페이지 CSP(`worker-src 'self'`) 때문에 페이지 스레드에서 인라인 실행할 때 화면이 멈추고 프로그레스가 보이지 않던 문제를 고치고, 이로치 교환에서 **랭크 있는 포켓몬**을 보내기 후보에서 빼는 옵션을 추가했습니다.

### 1) Safari 인라인 폴백 프로그레스·양보 개선
- **원인** — blob 워커가 CSP로 막히면 `safariSimulationWorker`가 `safariSimulation`을 페이지 스레드에서 한 번에 동기 실행했습니다. 진행률 `postMessage`가 쏟아져도 브라우저가 그릴 틈이 없어 화면이 멈추고 프로그레스 바·경과 시간이 보이지 않았으며, 계산 도중 취소(`terminate()`)도 먹지 않았습니다.
- **시간 조각 양보** — 인라인 실행을 ~16ms 조각으로 나눴습니다. 시뮬레이션은 `__pkcTask` 요청을 받으면 재개 가능한 generator 작업(`simulationTask`)을 돌려주고, 래퍼가 조각마다 `task.next()`를 실행한 뒤 페이지 전역(`self.postMessage`)을 원래대로 돌려놓고 `requestAnimationFrame`(숨김 탭은 타이머)으로 양보합니다. 그 사이 프로그레스 바·경과 시간이 실제로 그려지고, `terminate()`가 오면 남은 조각을 시작하지 않습니다.
- **생성기 작업으로 바꾼 시뮬레이션** — ① 이로치 교환 경로(`planShinyTradesTask`), ② 전설/엘리트/레이드 추천·시뮬레이션(`raidBenchmarksTask`, `rankFiveFillBenchmarkTask`, `raidShortTeamTask`, `raidMegaAlternativesTask`, `raidEntryAlternativesTask`), ③ 지하통로·배틀타워 추천(`slotTeamsTask`, `completeExpeditionPlansTask`, `addExpeditionExchangesTask`, `dailyExpeditionPlanTask`, `adaptiveExpeditionPlan`, `expeditionThemeAuditTask`, `towerBenchmarksTask`). 작업 안에서는 진행률 보고 뒤와 반복 경계마다 `yield`로 재개 지점을 표시합니다.
- **동기 경로·결과 불변** — 같은 이름의 동기 래퍼(`planShinyTrades`, `raidBenchmarks`, `slotTeams`, `dailyExpeditionPlan`, `towerBenchmarks` 등)는 `pkcDrainTask`로 같은 작업을 한 번에 drain합니다. Chrome 확장 워커·정상 blob 워커·기존 테스트는 전부 이 경로입니다. `yield`는 재개 지점 표시일 뿐 계산 순서와 결과는 그대로입니다(동기·인라인 대표 시나리오 결과 JSON 해시 13/13 일치).
- **이로치 교환 패널 진행률** — `searchProgress`를 받아 “교환과 진화 경로를 비교하는 중… N%” 문구를 갱신합니다.
- **한계** — 성장 가이드(growth)·모험 파밍(farm)·오늘의 레이드(daily-raid)·포록/사탕공장·엘리트 리그는 프로그레스 보고가 없던 경로라 기존처럼 한 번에 동기 실행됩니다(결과·동작 변화 없음).

### 2) 이로치 교환 ‘랭크 있는 포켓몬도 보내기’ 옵션 (기본 OFF)
- **기본 동작** — 이로치 도감 교환의 보내기 후보(`snapshot.pool`)에서 **랭크 있는 개체(`rank > 0`)를 제외**합니다. 세이브 개체의 `extras.rank`를 그대로 써서, 중복 여분이어도 랭크가 있으면 보내는 목록·추천 경로·맞춤 시작 이로치 선택지에 오르지 않습니다.
- **옵션** — 교환 안내 계산 방식 아래 **“랭크 있는 포켓몬도 보내기”** 체크박스(기본 해제). 켜면(`includeRanked: true`) 기존처럼 랭크 있는 중복 이로치도 보내기 후보에 포함됩니다. 변경하면 설정이 저장되고 이전 결과·게임 화면 표시를 지운 뒤 시작 이로치 목록을 다시 채웁니다.
- 일반 Lv.100 교환 후보는 이미 `!extras.rank`로 랭크 개체를 빼고 있어 두 경로가 같은 기준을 씁니다.
- 버전 범프 v0.4.85 — `extension/manifest.json`, `downloads/extension-version.json`, Safari 유저스크립트(`@version`·`version`), Chrome ZIP 276엔트리 재빌드, `index.html` 배지·업데이트 기록(v0.4.85 open / v0.4.84 closed), `README.md`, `RELEASE_NOTES.md`, `extension/README.md`.

### 검증
- 신규 `test_v0485_inline_progress.js` — 실제 유저스크립트의 `safariSimulationWorker`·`safariSimulation`으로 CSP 차단 인라인 실행을 재현해 progress가 여러 틱에 걸쳐 result보다 먼저 전달되는지, 동기 워커 결과와 JSON이 완전히 같은지(shiny-trade·elite·지하통로 일일 편성·배틀타워), 중간 `terminate()`가 남은 계산을 멈추고 result를 보내지 않는지, 정상 blob 워커·비-task 시뮬레이션 경로가 그대로인지, 랭크 옵션 기본 OFF 제외·ON 포함을 검증합니다.
- 동기 경로 회귀 프로브: 변환 전 baseline과 변환 후 동기 결과 JSON 해시 13/13 일치.
- 기존 테스트 전부 통과(버전·문서 단언 0.4.85 갱신), Chrome ZIP 276엔트리·`extension/` 바이트 일치, Safari 유저스크립트 `node --check` 통과.
- Pages 배포 후 라이브 4개 URL SHA-256 일치 확인.

### 설치 파일
- `pokecatch-guide-safari.user.js` — Safari 유저스크립트 (Userscripts / Stay)
- `pokecatch-guide-extension.zip` — Chrome 확장 (압축 해제 후 개발자 모드로 로드)

배포 페이지: https://lppresident.github.io/pokecatch-extension/

## 포케캐치 가이드 v0.4.84 · 이로치 교환 계산 실패 수정 — 페이지 CSP의 blob 워커 차단 대응

2026-12-26 게임 페이지(`pokecatch-online.app`) 응답 헤더에 `default-src 'none'; … worker-src 'self'` CSP가 추가된 뒤, Safari 유저스크립트에서 **이로치 교환 경로 계산**이 `"교환 경로를 계산하지 못했어요. 다시 계산해 주세요."`로 실패하던 문제를 수정했습니다.

### 원인
- 페이지 CSP가 **blob: 워커 생성을 조용히 차단**합니다(`new Worker(blobURL)`은 정상 반환되지만 로드되지 못하고 `error` 이벤트만 발생 — `try/catch`에 안 잡힘).
- Safari 유저스크립트의 교환 계산은 `safariSimulationWorker(safariSimulation)`이 만든 blob 워커에서 `planShinyTrades`를 실행하는데, 이 워커가 로드되지 못해 `active.onerror = fail` → `"교환 경로를 계산하지 못했어요…"`가 표시됐습니다.
- 확장 업데이트(v0.4.83) 전에도 같은 이유로 실패했고, Chrome 확장 팝업은 확장 자체 CSP(`chrome-extension://…/simulation-worker.js`)를 써서 영향이 없습니다.
- `planShinyTrades` 자체는 Chrome·Safari 워커 양쪽에서 실제 실행(전체 도감·지방 고정·폼 ID 145종·이름 908종 전수·랜덤 180케이스)해도 예외가 없었습니다.

### 변경
- **`safariSimulationWorker` 폴백 (Safari 유저스크립트)** — blob 워커에 `__pkcWorkerReady` 핸드셰이크를 넣고, 로드 실패(`error`·생성자 예외·5초 무응답) 시 같은 `safariSimulation` 함수를 페이지 스레드에서 인라인 실행하는 워커 대체물로 자동 폴백합니다. 정상 환경은 기존 blob 워커를 그대로 사용하며, 교환 계산뿐 아니라 유저스크립트의 모든 워커 기반 시뮬레이션(추천·시뮬레이터)이 CSP 차단에서도 동작합니다.
- **원인 진단 로그** — `simulation-worker.js` catch가 `{error:true, message}`를 함께 보내고, `shiny-trade-panel.js`·`simulation-popup.js`의 `onerror/onmessage`가 짧은 원인을 `console.warn`으로 남깁니다(화면 문구는 그대로).
- 버전 범프 v0.4.84 — `extension/manifest.json`, `downloads/extension-version.json`, Safari 유저스크립트(`@version`·`version`), Chrome ZIP 276엔트리 재빌드, `index.html` 배지·업데이트 기록(v0.4.84 open / v0.4.83 closed), `README.md`, `RELEASE_NOTES.md`, `extension/README.md`.

### 검증
- 신규 `test_v0484_shiny_trade_fix.js` — 실제 유저스크립트에서 꺼낸 `safariSimulationWorker`·`safariSimulation`으로 CSP 차단(조용한 실패)·정상 워커·생성자 예외·5초 무응답을 실행해 이로치 교환 결과 전달, ready 메시지 필터, 전역(`self.onmessage`·`self.postMessage`) 복원 확인.
- 기존 테스트 전부 통과(버전·문서 단언 0.4.84 갱신), Chrome ZIP 276엔트리·`extension/` 바이트 일치, Safari 유저스크립트 `node --check` 통과.
- Pages 배포 후 라이브 4개 URL SHA-256 일치 확인.

### 한계
- CSP로 워커가 막힌 환경의 인라인 폴백은 메인 스레드에서 동기 실행됩니다(교환 계산은 수백 ms~수 초, 무거운 최적화는 그만큼 화면이 멈출 수 있음). 게임 페이지가 `worker-src`에 `blob:`을 허용하면 기존 워커 경로로 돌아갑니다.

### 설치 파일
- `pokecatch-guide-safari.user.js` — Safari 유저스크립트 (Userscripts / Stay)
- `pokecatch-guide-extension.zip` — Chrome 확장 (압축 해제 후 개발자 모드로 로드)

배포 페이지: https://lppresident.github.io/pokecatch-extension/

## 포케캐치 가이드 v0.4.83 · 포케캐치 v0.6.331 전체 동기화 — 친구 등급·대여 이로치 보너스·전용기·밤 보너스·교환 공식

게임 클라이언트 **v0.6.331**(빌드 `3590dc75ba`)에 맞춰 확장·유저스크립트의 데이터와 계산 로직을 전수 동기화했습니다. 읽기 전용 감사(`AUDIT_REPORT.md`)에서 표시된 미반영 항목 A·B1·B2·C·D·E·F/G·K·L·M·N을 모두 반영했고, 새 날씨 `psyche`도 안전한 범위에서 추가했습니다.

### 요약
- **친구 우정 등급 복원 (버그)** — 실게임 게이지 마크업은 숫자 `fg-g1~4` 클래스가 아니라 `.fg-hb > span` 숫자입니다. 우선순위 ① `.fg-hb > span` 숫자 ② `fg-g max`→4 / `fg-g l0`→0 ③ 등급 이름 역매핑(한/영/불) ④ `<em>` 전리품 % ⑤ 브리지 RPC points로 등급을 복원하고, **DOM 실시간 등급을 우선**합니다(캐시 0등급이 섞여도 단짝 친구 +6%·베스트 프렌드 +15%로 정확히 계산). 친밀도 전투 보정은 오늘의 이로치 레이드 대여 슬롯에만 적용하고 전설 구역·엘리트·엘리트 리그·전설 메가·지하통로에는 적용하지 않습니다(지하통로는 전리품 보너스만).
- **친구 대여 이로치 보너스 `sb`** — `friend-lend-collector.js`의 RPC 브리지 offers에 `sb`(주인 이로치 도감 %, 최대 20)를 저장하고, `roster.js`의 `friendLendMakeCopy`·`screen.lentMons`·`daily-event-simulation.js` 대여 spec이 `shinyBonus`를 전달합니다. 지하통로 시뮬레이션은 공통 `expeditionFighter → battleStats`가 `shinyBonus`를 곱하되 `statMult: 1`이라 친밀도는 곱하지 않습니다.
- **종족값·전용기 신규 기술** — 메가입치트 atk 147 · 메가요가램 atk 140. `oblivion-wing` 150/.8000, `thousand-arrows`·`thousand-waves`·`lands-wrath` 110/.8727, `core-enforcer`·`diamond-storm`·`hyperspace-hole` 130/.8364, 신규 `hyperspace-fury`(dark·phys 105/.8818)를 `elite-rules-data.js`·`expedition-optimizer-data.js`·`game-data.js`에 반영.
- **학습 레벨 10종** — 99·110·389·468·475·491·503·579·72001·74751의 `elite-rules-data`/`expedition-optimizer-data`/`status-data` 학습표와 `game-data.dex[].learn`을 v0.6.331과 맞췄습니다(다크라이 `hypnosis` → `dark-void` 28, `expedition-optimizer-data.learned["72001"]` 구 학습표 전체 정정).
- **상태이상 `dark-void`** — `statusData.moves["dark-void"] = {effect:"sleep", name:"다크홀", type:"dark", power:0, chance:0.6, accuracy:0.6}`, 엘리트 `er.moves["dark-void"]` 추가.
- **밤 보너스 범위 축소** — `screen.night`는 현재 전설 구역이 밤/달 구역 7종(484·644·64801·717·488·491·492)일 때만 `true`. 오늘의 레이드·시간제/전설 메가 레이드·월드 보스·일반 캡처는 `false`.
- **헬가나이트 실내 밤 드롭** — `adventure-item-data.js`에 성도 지하(`Sous-sol`)·라디오타워(`Tour Radio`) 행을 `inside:true`로 재추가하고, `roster.js`의 `whenMatches`가 `inside`면 시계 기준 밤을 쓰도록 반영. 가이드 메가스톤 표·드롭 안내 문구도 갱신.
- **전설 구역·엘리트 스펙** — `normalZoneRules` 5종(717 5.62/.439 · 718 10.01/.53 · 719 10.07/.826 · 720 19.94/.542 · 72001 20.17/.168)과 `simulationData.knobs` 12키 + 신규 `72001`([[1,1.19]×5]).
- **엘리트 V 재도전** — `adv.zone.again === true`면 `screen.again`으로 표시하고 친구 대여 후보(`elite`/`eliteLeague`/`captureEligible`/`expedition`)에서 제외(ownTeam).
- **이로치 교환 공식** — `shiny-trade-data.js`에 v0.6.331 `WORLD_TRADE` 상수(`shinyNew`·`shinyDaily`·`shinyDemand`·`shinyWait`·`shinyLast`·`shinyLastHalf`·`shinyOffers`·`shinyTick`·`shinySlow`·`shinyMin`·`shinyTarget`·`shinySure`), 721자 `worldShiny`(WORLD_SHINY), `latestRegion`(kalos)·`latestRegionSince`(2026-12-07)를 추가하고 `demand`를 WORLD_SHINY 가중치로 재생성. `shiny-trade-plan.js`는 `worldTradeRatio`(ot) → `worldTradeDemandLevel`(SHINY_DEMAND 임계값) → 이로치 `max(MIN, BASE×(SHINY_WAIT/1.2/ot)^K)`(수요 0이면 null)로 계산합니다. 패널 수요 표시는 `step.demand/ratio`를 사용합니다.
- **새 날씨 `psyche`** — `daily-field-data.js`·`adventure-item-data.js`의 날씨 변환표·이름표에 추가하고, 전설 메가 레이드 71501/71502의 `weatherDamage`(psychic 1.1 + flying/fairy·bug/ghost 0.75)를 반영했습니다.
- **공략 게시판 공유·딥링크** — `guide-board.js`가 `details.gb-post[id]` 카드마다 **공유** 버튼을 만들어 `origin+pathname+#id` 링크를 클립보드에 복사(모바일은 `navigator.share` 공유 시트)하고 "복사됨 ✓" 피드백을 보여 줍니다(`preventDefault`+`stopPropagation`으로 카드 접힘 토글과 충돌 방지). 해시 링크(`#guides`·`#guide-patch-notes`·`#guide-type-top5`·`#guide-patch-06331` 등)로 들어오면 해당 카드를 펼치고 스크롤하며, `hashchange`도 처리합니다. 확장 팝업에 **공략 게시판**(`#guides`) 바로가기 링크를 추가하고 사이트 헤더·제목을 "공략 게시판"으로 맞췄습니다.
- **버전 범프 v0.4.83** — `extension/manifest.json`, `downloads/extension-version.json`, Safari 유저스크립트(`@version`·`version`), Chrome ZIP 276엔트리 재빌드, `index.html` 배지·업데이트 기록(v0.4.83 open / v0.4.82 closed), `README.md`, `RELEASE_NOTES.md`, `extension/README.md`.

### 검증
- 신규 `test_v0483_sync_v06331.js` — 데이터 동기화(A·B1·B2·C·M·L), 친구 등급 복원·sb·밤 보너스·again·모드별 statMult, 지하통로 전투 `shinyBonus`, 교환 상수·가중치·대기식, 공략 게시판 해시 펼침·공유 버튼·팝업 링크, 패키징을 실제 코드 실행으로 단언.
- 기존 테스트 전부 통과(버전·드롭·팝업 링크 단언 갱신, rotom 시간 의존 3파일은 09:00 KST 고정).
- Chrome ZIP 276엔트리 재빌드, `extension/` 전 파일 바이트 일치, Safari 유저스크립트 `node --check` 통과.
- Pages 배포 후 라이브 4개 URL SHA-256 일치 확인.

### 한계·보류
- 일반(비이로치) 교환의 대기 시간은 게임 내부 종족 파워 `F()`(HABITATS·WORLD_POP·진화 계보 기반)를 확장이 모델링하지 않아 수요 가중치 비율 근사식을 유지합니다(MAX 60분 초과 null 절단은 반영).
- 확장이 다루지 않는 항목(주얼 분쇄 `GEM_SHARDS`, `LEGEND_PITY`, 애터열매 2시간, 2대2 자동 선택 등)은 이번에도 대상 밖입니다.

### 설치 파일
- `pokecatch-guide-safari.user.js` — Safari 유저스크립트 (Userscripts / Stay)
- `pokecatch-guide-extension.zip` — Chrome 확장 (압축 해제 후 개발자 모드로 로드)

배포 페이지: https://lppresident.github.io/pokecatch-extension/

## 포케캐치 가이드 v0.4.82 · 공략 게시판 최신 패치노트 모바일 가독성 개선

공략 게시판(`index.html`)의 최신 패치 상세가 모바일에서 한 문단에 길게 이어져 읽기 어렵다는 피드백에 따라, **내용은 그대로 두고 가독성·레이아웃만** 개편했습니다. `#guide-patch-notes`의 최신 3개 상세(v0.6.331 / v0.6.33 / v0.6.32)와 `#guide-patch-0633` · `#guide-patch-06331` · `#guide-patch-0632` · `#guide-patch-market` 카드의 통짜 문단을 카테고리 소제목 + 짧은 한 줄 불릿 리스트로 쪼갰습니다.

### 요약
- **한눈에 보기 요약 박스(`.gb-key-points`)** — `#guide-patch-notes` 최신 3개 상세와 `#guide-patch-0633` · `#guide-patch-06331` · `#guide-patch-0632` 카드 맨 위에 3~4줄 핵심 요약을 추가했습니다. 상세 소제목·불릿을 보기 전에 3초 안에 핵심을 파악할 수 있습니다.
- **카테고리 소제목 + 불릿 리스트(`.gb-patch-section` · `.gb-patch-list`)** — 💎 주얼 · 🧭 편의 · ⚔️ 월드 보스 · ⚖️ 밸런스 · 🔁 교환 · ✨ 편의성 · 🐛 수정 등으로 나눴고, 전용기 위력·메가 공격력·새 기술 6종·주얼 조각 개수처럼 괄호로 길게 이어 쓰던 항목은 하위 불릿으로 풀었습니다.
- **모바일 스타일** — `guide-board.css`에 요약 박스·소제목·불릿 목록 스타일을 추가하고, 390px 폭에서 줄간격(`line-height` 1.68)·섹션 여백·불릿 들여쓰기를 조정했습니다. 상세 블록은 `gb-patch-grid--detail`로 1열 배치합니다.
- **내용 보존** — 팩트·수치 변경·누락 없음(기존 카드 문장의 숫자·고유명사·문장을 그대로 불릿으로 분리).
- **버전 범프 v0.4.82** — `extension/manifest.json`, `downloads/extension-version.json`, Safari 유저스크립트(`@version`·`version`), Chrome ZIP 276엔트리 재빌드, `index.html` 배지·업데이트 기록, `README.md`, `RELEASE_NOTES.md`, `extension/README.md`. 확장 로직 변경 없음.

### 검증
- 신규 `test_v0482_guide_readability.js` — 최신 3개 상세와 최근 패치 카드의 요약 박스·소제목·불릿 구조, 통짜 문단 제거, 기존 팩트·수치 보존, CSS 규칙을 확인.
- 기존 테스트 전부 통과(버전 단언 0.4.82 갱신).
- Chrome ZIP 276엔트리 재빌드, `extension/` 전 파일 바이트 일치, Safari 유저스크립트 `node --check` 통과.
- Pages 배포 후 라이브 4개 URL SHA-256 일치 확인.

### 설치 파일
- `pokecatch-guide-safari.user.js` — Safari 유저스크립트 (Userscripts / Stay)
- `pokecatch-guide-extension.zip` — Chrome 확장 (압축 해제 후 개발자 모드로 로드)

배포 페이지: https://lppresident.github.io/pokecatch-extension/

## 포케캐치 가이드 v0.4.81 · 디스코드 게임 업데이트 v0.6.33·v0.6.331 공략 게시판 반영

공식 디스코드의 게임 업데이트 **v0.6.33 · Balance**(2026-12-26 06:20 KST 공지, 07:06 수정)와 같은 날 나온 핫픽스 **v0.6.331 · Correctifs**(2026-12-26)를 공략 게시판(`index.html`의 `details.gb-post[data-guide-category="patch"]`)에 반영했습니다. 최종 라이브 번들 `app.b8edcb9121.js`(v0.6.331, 빌드 `3590dc75ba`; 직전 v0.6.33은 `app.b88fc5fa8a.js`, 빌드 `85caf67db8`)와 언어별 변경 기록 `notes/ko.json`(20건) + `notes/ko-old.json`(115건) = **135건**(2026-10-10 ~ 2026-12-26)을 기준으로 대조했습니다. v0.6.33부터 변경 기록은 번들이 아니라 `https://pokecatch-online.app/notes/{lang}.json`으로 나뉘어 제공됩니다.

### 요약
- **새 카드 `#guide-patch-0633`** (12/26, v0.6.33) — “주얼 분쇄·전설 밸런스와 이로치 교환 조정”. 8칸 그리드로 정리했습니다.
  - 새 기능: 지하통로 주얼 분쇄(흔한 5·조금 드문 10·드문 20·전설 50 조각, 지존 불가)과 타입 색 합성·분쇄 창, 포켓몬 길게 누르기(PC 우클릭) 정보, 클리어한 전설 구역 엘리트 V 재도전(보상·친구 대여 없음), 애터열매로 챕터 메가 레이드 2시간, 변경 기록 전 언어.
  - 월드 보스: 1월 1일 회차부터 아르세우스 이후에도 계속, 회차별 새 시련·새 보상.
  - 밸런스: 같은 전설에 볼 250개 놓친 뒤 볼마다 포획 확률 상승(이로치·아르세우스·메가 레이드 제외), 이벨타르·지가르데·디안시·후파·굴레를 벗어난 후파 구역 재조정(엘리트 포함, 후파는 Lv.100 좋은 팀으로 가능), 데스윙 150·사우전드애로/웨이브/그라운드포스 110·코어퍼니셔/다이아스톰/이차원홀 130·이차원러시 105, 메가입치트 공격 147(105)·메가요가램 140(100), 다크라이 최면술→다크홀(Lv.66), 새 기술(토게키스 파동탄 40·엘레이드 리프블레이드 50·킹크랩 암해머 52·또도가스 열풍 55·토대부기 우드해머 75·대검귀 메가혼 75)과 미래예지·리프스톰 학습 레벨 앞당김.
  - 교환: 온라인 교환 대비 이로치 비율 조정, 교환 목록 새 이로치 제안 비율·수요 가치(찾는 종·지방 기준, 최신 지방 인기), 내 이로치 제안 동시 **1건**, ‘수요 높음’은 대기 시간 조정 후 언제나·최대 **2시간**.
  - 편의성·버그 수정: 전투 시간 표시, 2대2 자동 선택 개선, 전설 연출 첫 배틀만, 메가스톤 수수께끼 안내, 진행도 표시, 밤 보너스 적용 범위(모험·밤의 구역만), 메가스톤 무리 5마리 계산, 빌린 이로치 보너스 주인 도감 기준, 친구 선물 지방 가방·버치열매, 코인 푸셔 주얼 등.
- **새 카드 `#guide-patch-06331`** (12/26, v0.6.331) — “PC 성능·이로치 오퍼 3건·친구 선물 수정”. iPhone·iPad PC 스크롤/팀 교체 성능, 이로치 오퍼 동시 3건 복귀(v0.6.33의 1건 제한 되돌림), 친구 선물 최대 2개 대기, 헬가나이트 성도 지하·라디오타워 밤 드롭, 다크라이 다크홀 수정, 포켓몬 칸 희귀도 빛.
- **`#guide-patch-notes`** — 기준을 **v0.6.331(2026-12-26) · 135건**으로 갱신했습니다. 최신 3개 버전(v0.6.331 / v0.6.33 / v0.6.32)은 3칸 상세, v0.6.313·v0.6.312는 한 줄(`gb-thread`)로 옮겼습니다(3 + 132 = 135건). 원문은 이제 언어별 `notes/ko.json`에서 읽는다는 점을 출처에 적었습니다.
- **`#guide-patch-market`** — v0.6.33 조정 셀을 추가하고, ‘수요 높음’ 7/10 문구를 “언제나 성사, 길어도 2시간”으로 갱신했습니다. 이로치 오퍼는 v0.6.33에서 동시 1건으로 줄었던 것이 v0.6.331 핫픽스로 **다시 3건**까지 가능해진 것까지 반영했습니다. 교환 목록·수요 가치 조정도 포함했습니다.
- **`#guide-type-top5`** (18개 타입별 최강 딜러 TOP 5) — v0.6.331 번들(`app.b8edcb9121.js`, 빌드 `3590dc75ba`)의 실제 데이터로 18타입을 다시 계산했습니다(v0.6.33 `app.b88fc5fa8a.js`와 순위 동일). 직전(v0.6.311) 계산에서 **6개 타입**이 바뀌었습니다.
  - 격투: 메가 요가램 5위 진입(무릎차기, 22,833, 공격 140), 메가 루카리오 5→6위.
  - 비행: 이벨타르 3위 진입(데스윙 150, 23,580), 메가 프테라 3→4위, 레쿠쟈 4→5위, 메가 리자몽 Y 5→6위.
  - 에스퍼: 굴레를 벗어난 후파 3위(이차원홀 130, 27,725, 4→3위), 메가 후딘 3→4위.
  - 바위: 메가 디안시 기술 메테오빔 → 다이아스톰(130), 24,611 → 26,095(2위).
  - 악: 굴레를 벗어난 후파 1위 진입(이차원러시 105, 22,222, 3→1위), 메가 마기라스 1→2, 메가 앱솔 2→3, 메가 갸라도스 3→4, 마기라스 4→5, 이벨타르 5→6.
  - 페어리: 메가 입치트 3위 진입(치근거리기 90, 18,041, 공격 147), 제르네아스 3→4, 아르세우스 4→5, 가디안 5→6.
  - 순위·수치 변화 없음: 노말·불꽃·물·전기·풀·얼음·독·땅·벌레·고스트·드래곤·강철.
- 확장 로직 변경 없음(버전 0.4.81 범프, Safari 유저스크립트 버전 0.4.81, Chrome ZIP 276엔트리 재빌드).

### 검증
- 라이브 부트(`https://pokecatch-online.app/boot.js`, 12/26 09:19 KST 확인)에서 번들 `app.b8edcb9121.js`(BUILD `3590dc75ba`) 확인. 먼저 확인한 v0.6.33은 `app.b88fc5fa8a.js`(BUILD `85caf67db8`, SHA-256 `b88fc5fa8a885616082db9fe458ee8b8216ec60a9ee9bbd3775764d9929c3dad`)였고, 작업 중 같은 날 핫픽스 v0.6.331이 배포돼 함께 반영했습니다. 번들 헤더 `t.CHANGELOG=[{date:"2026-12-26",title:"🐛 v0.6.331 · Correctifs"}]` + `notes/ko.json` 20건 + `notes/ko-old.json` 115건 = 135건. `SHINY_OFFERS:3`(v0.6.33의 1에서 복귀).
- 타입별 TOP 5 재계산: `audit_type_top5_v0633.js`가 번들의 `POKEDEX`·`MOVES`·`CONFIG`·`learnAll` 빌더와 이동 위력 함수를 그대로 실행해 계산(`type_top5_audit_v0633.json`). 데이터 `SIGNATURE_POWER`·메가입치트 `atk:147`·메가요가램 `atk:140`·학습 보정표 반영. v0.6.331 핫픽스에서 타입별 순위 변화 없음 확인.
- 번들 상수 대조: `GEM_SHARDS:[5,10,20,50]`, `LEGEND_PITY:{FROM:250,STEP:.001}`, `SIGNATURE_POWER`(데스윙 150·사우전드애로 110·코어퍼니셔 130·이차원러시 105 등), 메가입치트 `atk:147`·메가요가램 `atk:140`, 다크라이 `[66,"dark-void"]`, 학습 보정표(`389 leaf-storm 70·wood-hammer 75`, `475 leaf-blade 50`, `579 future-sight 60`, `503 megahorn 75`, `99 hammer-arm 52`, `468 aura-sphere 40`, `110 heat-wave 55`), `SHINY_OFFERS:1`, `SHINY_TARGET:[180,180,90,120]`, `SHINY_SURE:[0,0,0,1]`.
- 신규 `test_v0481_guide_patch_v0633.js`(패치 카드·타입별 TOP 5 값 대조 포함) + 기존 테스트 전부 통과.
- Chrome ZIP 276엔트리 재빌드, `extension/` 전 파일 바이트 일치, Safari 유저스크립트 버전 0.4.81.

### 설치 파일
- `pokecatch-guide-safari.user.js` — Safari 유저스크립트 (Userscripts / Stay)
- `pokecatch-guide-extension.zip` — Chrome 확장 (압축 해제 후 개발자 모드로 로드)

배포 페이지: https://lppresident.github.io/pokecatch-extension/

## 포케캐치 가이드 v0.4.80 · 배틀타워 시뮬레이터 상태이상 로직 반영 (화상·독·마비·수면·얼음·혼란)

배틀타워 시뮬레이터에 실게임 v0.6.32(`app-84d26a2ecc.js`)의 상태이상 로직을 반영했습니다. 배틀타워 층 전투는 일반 트레이너 전투(`kind: "trainer", tower: floor`)로 보스 전용 규칙 없이 공용 전투 엔진의 `a.STATUS` 규칙을 따릅니다.

### 반영한 실게임 규칙
- **능력치 보정** `STATUS_FX.STAT` — 화상 물리 공격 ×0.75, 독 특수 공격 ×0.75, 잠듦 방어 ×0.75, 얼음 특수 방어 ×0.75. 마비는 스피드 ×0.25(`Cn()`).
- **부여** `a.STATUS.MOVES` + `capOf` — 대표 기술(`spore`·`sacred-fire`·`nuzzle`·`zap-cannon`·`inferno`·`dynamic-punch`) 75%, 공격 기술 부가효과 30%, 상태이상기 75% 상한. `tri-attack`은 화상·마비·얼음 중 무작위.
- **면역** `STATUS.immune` — 불꽃은 화상, 독·강철은 독, 얼음은 얼음, **전기는 마비**를 막습니다. 이미 상태이상이 있으면 다른 상태이상은 걸리지 않고 혼란만 따로 쌓입니다.
- **저항** `STATUS_RESIST` — 잠듦·얼음·마비만 대상별로 ×0.6씩(하한 0.25) 확률이 줄어듭니다(`dn()`).
- **턴 처리** `ko()` — 잠듦 1~3턴(또는 깨어남), 얼음 20% 해동, 마비 25% 행동 불가, 혼란 2~5턴·33% 자해 `(2×Lv/5+2)×40×공격/방어/50+2`. 불꽃 기술에 맞으면 해동.
- **턴 종료** `cr()` — 화상·독은 최대 HP의 1/8 도트 피해를 5턴간, 마비는 3턴 뒤 해제.
- **상태이상기** `nr()`/`Sr()` — 확정 KO 기술이 없을 때 `STATUS_MOVE_CHANCE` 0.3(또는 발버둥일 때 확정)으로 마지막 유효 상태이상기를 사용.
- **배틀타워 승계** — 층 사이 `healTeam()`이 건너뛰어지므로 아군 HP·상태이상이 이월되고, 혼란은 층 시작(`Nt()`)과 교체(`Us()`) 때 초기화됩니다. 저항 카운터와 적 상태이상은 층마다 새로 시작합니다.

### 수정 내용
- `extension/tower-data.js` — `towerData.status` 추가: 실게임 `STATUS.MOVES` 80종의 상한 적용 확률·상태이상기 명중률·타입, `STATUS.immune`, 그리고 라이브 도감 학습 목록에서 뽑은 260종의 상태이상기 학습 표(`learned`).
- `extension/tower-simulation.js` — `towerStatusRules`·`towerStatusMove`·`towerStatusStat`·`towerSpeed`·`towerCanGet`·`towerInflict`·`towerResistFactor`·`towerResistRecord`·`towerStatusMoveList`·`towerSupportMove`·`towerBeforeMove`·`towerAfterMove`·`towerAct` 추가. `towerBenchmarks` 턴 루프에 상태이상 처리·스피드 정렬(마비 ×0.25)·교체 시 혼란 초기화·층별 저항/적 상태 초기화·`calm` 리셋(도트·상태이상 부여·자해 포함)을 반영하고, `pairs` 캐시 키에 피해에 영향을 주는 상태이상을 포함했습니다. 교체 점수(`switchScore`)는 실게임 `Wa()`처럼 상태이상을 제거한 값으로 계산합니다.
- `extension/simulation-worker.js` — `attack()`/`bestAttack()`에 상태이상 인자(`effects`)를 추가해 능력치 보정을 피해 공식에 반영하고, `hit.status`가 모든 상태이상 효과(상한 확률·타입 포함)를 담도록 했습니다. `damage()`의 화상·독 감쇠 인자는 호환을 위해 그대로 두고 배틀타워에서는 `null`로 넘겨 중복 적용이 없습니다.
- `extension/simulation-popup.js` — 배틀타워 결과 안내 문구를 상태이상 반영(층 사이 이월, 1/8 도트, 행동 불가)에 맞게 수정했습니다.
- 버전 범프 v0.4.80 — `extension/manifest.json`, `downloads/extension-version.json`, Safari 유저스크립트(`@version`·`mountSafariGuide`·코드 동기화), Chrome ZIP 276엔트리 재빌드(전 파일 바이트 일치), `index.html` 배지·업데이트 기록, `README.md`, `RELEASE_NOTES.md`, `extension/README.md`.

### 검증
- `node --check` — `tower-simulation.js`, `simulation-worker.js`, `tower-data.js`, `simulation-popup.js`, Safari 유저스크립트 통과.
- 신규 `test_v0480_tower_status.js` + 기존 테스트 전부 통과.
- 상태이상 전용 편성(다른 기술 금지)과 무상태 편성 모두 `autoSwitch` 켬/끔에서 유한한 결과로 완료되고, 아군·적 모두 상태이상이 실제로 부여됨을 확인했습니다.

### 설치 파일
- `pokecatch-guide-safari.user.js` — Safari 유저스크립트 (Userscripts / Stay)
- `pokecatch-guide-extension.zip` — Chrome 확장 (압축 해제 후 개발자 모드로 로드)

배포 페이지: https://lppresident.github.io/pokecatch-extension/

## 포케캐치 가이드 v0.4.79 · 지하통로 친구 대여 우선 추천 — 동점이면 친구 대여 → 우정 전리품 보너스 순

지하통로(지하탐험) 추천에서 내 포켓몬과 친구 대여 포켓몬의 전투 점수가 동점이면 **친구 대여를 먼저**, 대여가 여러 마리면 **우정 전리품 보너스(`lootBonus`)가 높은 순**으로 고르도록 타이브레이커를 추가했습니다.

### 수정 내용
- `extension/expedition.js` — `expeditionLootBonus`, `expeditionTieBreak`, `expeditionScoreCompare`, `expeditionScoreBetter`, `expeditionTeamLent`, `expeditionTeamLootBonus`, `expeditionTeamTieBreak`, `expeditionTeamCompare`, `expeditionTeamBetter`, `expeditionAllocationTieBreak` 추가. `expeditionPlans()`의 후보 정렬에 적용합니다. 기준: 점수 내림차순 → `lent` 우선 → `lootBonus` 높은 순 → 기존 순서(`Math.abs(aScore - bScore) <= 1e-9` 동점).
- `extension/expedition-daily-plan.js` — `ranked` 정렬, 오늘 전체(`recommend()`)의 팀원 선택·팀 비교, `adaptiveExpeditionPlan`의 `pick()`·`optimizerOrder`·후보 정렬·`verified` 정렬, 옵션 비교(`compare`/`strongest`/`best`), 다중 팀 배정 비교(`better()`·`options`)에 같은 타이브레이커를 반영했습니다.
- `extension/simulation-worker.js` — `slotTeams`의 후보·개체·팀 후보 정렬과 `compareExpeditionAssignments`·`assignSlots`(다중 슬롯 배정)·`expedition-peaks` 정렬에도 동일 기준(동점이면 lent 포함 팀 → 전리품 보너스 높은 팀)을 적용했습니다.
- 게임 규칙 유지 — `expeditionCompatible`의 `teamBeingKey` 중복 금지·팀당 대여 최대 1마리(`!(a.lent && b.lent)`), 팀 3마리 규칙은 바꾸지 않았습니다.
- 중복 누락 점검 — `roster.js`(내 개체 → 친구 대여 순 append, `f:` uid), `popup.js`(`rosterIndex` = `captured` 인덱스), `expedition-daily-plan.js`(`rosterIndex` 키 `unique`), `simulation-popup.js`·`recommendation-hints.js`(표시·강조는 `rosterIndex`/uid 기준, 대여는 `· 대여(친구)` 표시)에서 같은 종의 내 개체·대여 개체가 합쳐지거나 버려지는 곳이 없음을 확인했습니다.

### 검증
- `node --check` — `expedition.js`, `expedition-daily-plan.js`, `simulation-worker.js`, Safari 유저스크립트 통과.
- 신규 `test_v0479_expedition_friend_priority.js` 22개 + 기존 테스트 전부 통과.
- 동일 스펙 내 개체 vs 친구 대여(단일 팀)에서 대여 선택, 대여 2마리 동점 시 `lootBonus` 높은 쪽 선택, 전투 점수가 뚜렷하게 높은 내 개체는 유지, 다중 슬롯에서 내 개체·대여 개체가 각각 다른 팀에 사용됨을 확인했습니다.
- Chrome ZIP 276엔트리 재빌드, `extension/` 전 파일 바이트 일치, Safari 유저스크립트 버전 0.4.79.

### 설치 파일
- `pokecatch-guide-safari.user.js` — Safari 유저스크립트 (Userscripts / Stay)
- `pokecatch-guide-extension.zip` — Chrome 확장 (압축 해제 후 개발자 모드로 로드)

배포 페이지: https://lppresident.github.io/pokecatch-extension/

## 포케캐치 가이드 v0.4.78 · 디스코드 게임 업데이트 v0.6.32 공략 게시판 반영

공식 디스코드의 게임 업데이트 **v0.6.32 / v0.6.313 / v0.6.312**, 12/19 교환 시장 공식 설명, 12/22 개발자 공지를 공략 게시판(`index.html`의 `details.gb-post[data-guide-category="patch"]`)에 반영했습니다. 실게임 번들 v0.6.32의 `a.CHANGELOG` **133건**(2026-10-10 ~ 2026-12-25)을 기준으로 대조했습니다.

### 요약
- **`#guide-patch-notes`** — 기준을 **v0.6.32(2026-12-25)**로 갱신했습니다. 최신 3개 버전(v0.6.32 / v0.6.313 / v0.6.312)은 항목별 상세, v0.6.30~v0.6.311은 버전별 한 줄(`gb-thread`)로 옮겼습니다(3칸 그리드 + 130줄 = 133건).
- **새 카드 4개** (최신순, `#guide-patch-notes` 바로 아래):
  - `#guide-patch-0632` (12/25, v0.6.32) — 친구 정렬(최근·우정·최근 접속·이름)·친구 메모(나만·기기 저장)·빌려준 횟수, PC·키우미집·팀 선택기·도감 ‘메가’ 필터, 포록 보스 초록 배지, ‘출현’ 메가스톤 확률, 대여 포켓몬 ‘i’ 정보, 열매 8시간 연장, 지하탐험 우정 보너스(₽·조각·도구, 원석 제외), 친구 페이지 2열, 배틀타워 ‘누가 싸울까?’ 표, 트레이너 카드·전설 구역 기록·부재 요약 수정.
  - `#guide-patch-06313` (12/24, v0.6.313) — 전투별 최적 팀 복귀, 대여 포켓몬 목록 유지, 미스터리 이로치 중복 방지·교환 실패 환급, 온라인 저장 수정, 교환 이로치 비중 조정, 친구 추가 후 24시간 삭제 제한, 기술 목록 물리·특수 색.
  - `#guide-patch-06312` (12/23, v0.6.312) — 대여 목록 변경·삭제는 파리 자정(한국 오전 8시) 적용, 같은 친구 하루 최대 3마리, 빈 자리 즉시 채움, PC 표시 오류·트레이너 카드 번호·iPhone 기록 탭 수정.
  - `#guide-patch-06230` (12/22~23, v0.6.30–0.6.311) — 친구·빌려주기·트레이너 카드 대형 업데이트 4칸 요약 + 연말 개발자 공지(큰 업데이트 없음, 가끔 편의 패치, 2027 준비).
- **`#guide-patch-market`** — 12/19 공식 설명 반영: 매시간 시장 분위기(평소 대부분·한산/활발 가끔·북적 드물게; 코드 기준 60/20/15/5%), 수요 4단계, 성사 확률 = 수요 × 기다림이 끝나는 시각의 분위기(수요 높음은 평소 7/10, 활발·북적에서는 거의 항상), 대기 시간은 올린 시각 분위기 영향, 오퍼 3시간 유지 후 실패 시 포켓몬·수수료 반환, 시장 트렌드 채널·알림 역할 안내. 기존 ‘수요 높은 제안은 30분 이내 성사’ 문구를 정정했습니다.

### 검증
- 실게임 번들 `app.84d26a2ecc.js`(v0.6.32)의 `a.CHANGELOG`와 `SHINY_MOOD`·`SHINY_LIFE` 상수로 대조했습니다(CHANGELOG 133건, 오퍼 유지 180분=3시간).
- `node --check` — Safari 유저스크립트 포함 통과.
- 신규 `test_v0478_guide_patch_discord.js` 15개 + 기존 테스트 전부 통과.
- Chrome ZIP 276엔트리 재빌드, `extension/` 전 파일 바이트 일치, Safari 유저스크립트 버전 0.4.78.

### 설치 파일
- `pokecatch-guide-safari.user.js` — Safari 유저스크립트 (Userscripts / Stay)
- `pokecatch-guide-extension.zip` — Chrome 확장 (압축 해제 후 개발자 모드로 로드)

배포 페이지: https://lppresident.github.io/pokecatch-extension/

## 포케캐치 가이드 v0.4.77 · 도감 이로치 미등록 필터 확장 — 키우미집·교환 분기 포함 및 진화 필터 추가

도감의 **키우미집**·**교환** 필터가 조상 방향만 보던 것을 같은 진화 계열의 **분기 진화(형제·사촌)**까지 보도록 고치고, 현재 보유한 이로치에서 **정방향 진화로 얻는 미등록 이로치**를 모아 보는 **진화** 필터를 새로 추가했습니다.

### 동작 규칙
- `키우미집` — 현재 이로치를 보유한 종에서 정방향 후손을 제외한 같은 계열 미등록 이로치(조상·형제·사촌)가 있을 때 표시합니다. 예) `도롱충이(412)` 등록 + 이로치 `도롱마담(413)` 보유 + `나메일(414)` 미등록 → `도롱마담` 표시(`[414]`). `뚜벅초(43)` 등록 + 이로치 `라플레시아(45)` 보유 + `냄새꼬(44)`·`아르코(182)` 미등록 → `라플레시아` 표시(`[44, 182]`). 반대로 이로치 `파이리(4)`만 보유하고 `리자드(5)`·`리자몽(6)`이 미등록이면 후손이므로 키우미집에 뜨지 않습니다.
- `진화` (신규) — 현재 이로치를 보유한 종에서 정방향 진화 후손 중 이로치 미등록 종이 있을 때 표시합니다. 예) 이로치 `파이리(4)` 보유 → `진화 미등록 2종`(`[5, 6]`). 이로치 `도롱충이(412)` 보유 + `나메일(414)` 미등록 → 진화 필터 표시(`[413, 414]`).
- `교환` — 같은 계열(하위·분기) 미등록이 있으면서 지금 이로치를 보유하지 않은 종(상위 이로치 등록 후 미보유)입니다.
- 툴팁: 키우미집 `같은 계열(하위·분기) 이로치 미등록 · 현재 이로치 보유`, 진화 `상위 진화 단계 이로치 미등록 · 현재 이로치 보유`, 교환 `같은 계열(하위·분기) 이로치 미등록 · 상위 이로치 등록 후 미보유`.
- 배치: `이로치 미등록 · 키우미집 · 진화 · 교환 · Lv.100 미만 보유` (인게임 도감·가이드 팝업 공통). 짧은 뱃지는 `계열 미등록 N종` / `진화 미등록 N종`.

### 수정 내용
- `extension/shiny-dex-data.js`
  - `shinyDexEvolutionGraph`·`shinyDexReachable` 추가: 진화 엣지를 기본종(`shinyBonusBase`)으로 정규화한 정방향 그래프와 무방향 계열 그래프.
  - `shinyDexBreedingGaps(seen, evolutions)` — 같은 계열에서 자신과 정방향 후손을 제외하고 미등록 `shinyBonusSpecies`만 오름차순으로 반환합니다.
  - `shinyDexEvolutionGaps(seen, evolutions)` — 정방향 후손 중 미등록 `shinyBonusSpecies`만 오름차순으로 반환합니다.
- `extension/dex-registration.js`
  - 인게임 도감 필터에 `evolveOwned`(`진화`) 추가, `breedingGaps`/`evolutionGaps`를 각각 계산해 필터·뱃지(`계열 미등록 N종`/`진화 미등록 N종`)에 반영, 툴팁 문구 정리.
- `extension/dex-view.js`
  - 가이드 팝업 도감에 `진화`(`evolveOwned`) 모드 추가, `evolveOwned` 소스·버튼 비활성화·모드 초기화·`shinyOnly`·목록 문구(`계열 이로치 미등록`/`진화 이로치 미등록`)·범위 문구(`계열 미등록 · 이로치 보유`/`진화 미등록 · 이로치 보유`/`계열 미등록 · 이로치 미보유`) 반영.
- `extension/popup.html`
  - `키우미집` 바로 오른쪽에 `진화` 버튼 추가, 키우미집·교환 툴팁 문구를 `같은 계열(하위·분기)`로 정리.
- Safari 유저스크립트에 같은 코드를 동기화하고 Chrome ZIP을 재빌드했습니다(276 엔트리).

### 검증
- `node --check` — `shiny-dex-data.js`, `dex-registration.js`, `dex-view.js`, Safari 유저스크립트 통과.
- 신규 `test_v0477_breeding_family_gaps.js` 22개 + 기존 테스트 20개 파일 전부 통과.
- 도롱충이·도롱마담·나메일, 뚜벅초·냄새꼬·라플레시아·아르코, 랄토스·킬리아·가디안·엘레이드, 이브이 계열, 파이리 계열로 `shinyDexBreedingGaps`·`shinyDexEvolutionGaps`와 필터 분류를 검증했습니다.

### 설치 파일
- `pokecatch-guide-safari.user.js` — Safari 유저스크립트 (Userscripts / Stay)
- `pokecatch-guide-extension.zip` — Chrome 확장 (압축 해제 후 개발자 모드로 로드)

배포 페이지: https://lppresident.github.io/pokecatch-extension/

## 포케캐치 가이드 v0.4.76 · 최대 이로치 도감 채우기 타 지방 동시 등록 — 선택 지방 우선·동률이면 타 지방 합산

**최대 이로치 도감 채우기**에서 지방(예: `신오`)을 고정하면 그 지방만 노려, 같은 교환·진화 경로에서 함께 얻을 수 있는 **타 지방 이로치 등록**(예: `이브이(관동)→리피아/글레이시아(신오)`, `포푸니(성도)→포푸니라(신오)`, `로젤리아(호연)→로즈레이드(신오)`)을 버리던 문제를 고쳤습니다.

### 수정 내용
- `extension/shiny-trade-plan.js`
  - `withRegistration`이 지방과 무관하게 모든 미등록·비예약 기본종을 `gain`에 기록합니다. 선택 지방 등록은 `focusGain` 배열로도 노출합니다.
  - `compareTradeCoverage(a, b, focus)` 정렬: 지방 고정 시 **선택 지방 등록 수 내림차순 → 전체 신규 등록 수 내림차순 → 교환 횟수 → 준비 → 대기**. 지방이 비어 있으면 기존과 동일합니다.
  - 빔 탐색 후보 우선순위·빔 점수·`outcomes` 키·`combineShinyTradePaths` 병합이 선택 지방 등록을 먼저 보고, 타 지방 등록은 동률일 때 더 많은 쪽을 고릅니다. 여러 경로 병합 시 겹치는 타 지방 등록은 중복 없이 합칩니다.
  - `efficient` 사다리는 지방 고정 시 선택 지방 등록 수(`count`)와 타 지방 수(`otherCount`)를 함께 냅니다.
- `extension/shiny-trade-panel.js`
  - 결과 카드 요약: `신오 2종 + 타 지방 1종 · 총 3종 · 교환 1회 · …`, 타 지방 등록이 없으면 `신오 2종 · 교환 1회 · …`, 전체 지방은 기존 `신규 N종 · …`.
  - `새로 등록` 목록은 타 지방 종에 `(타 지방)`을 붙입니다(`shinyTradeGainNames`).
  - 상단 진행 요약의 효율 줄도 `1회 → 신오 2종 + 타 지방 1종` 형태로 표시합니다.
- Safari 유저스크립트에 같은 코드를 동기화하고 Chrome ZIP을 재빌드했습니다(276 엔트리).

### 검증
- `node --check` — `shiny-trade-plan.js`, `shiny-trade-panel.js`, Safari 유저스크립트 통과.
- 신규 `test_v0476_shiny_trade_focus_bonus.js` 31개 + 기존 테스트 19개 파일 전부 통과(총 20개 파일 441개, 실패 0).
- 지방 고정 신오: `포푸니(성도)+포푸니라(신오)` 경로가 `파치리스(신오)` 한 종만 얻는 경로보다 우선하고 `gain`에 두 종 모두 남음. `비버니→비버통`(신오 2종)이 `토게피→토게틱→토게키스`(신오 1종 + 성도 2종)보다 우선함. 전체 지방 결과는 수정 전과 동일함을 별도 대조로 확인.
- Chrome ZIP 재빌드(276 엔트리, `testzip` OK, `extension/`과 바이트 일치), Safari 유저스크립트 버전 동기화.

### 설치 파일
- `pokecatch-guide-safari.user.js` — Safari 유저스크립트 (Userscripts / Stay)
- `pokecatch-guide-extension.zip` — Chrome 확장 (압축 해제 후 개발자 모드로 로드)

배포 페이지: https://lppresident.github.io/pokecatch-extension/

## 포케캐치 가이드 v0.4.75 · 사탕공장 이상한사탕 보상 공식 수정 — 30층까지 10층마다·이후 20층마다 5개

사탕공장 시뮬레이터의 **이상한사탕(Rare Candy)** 보상 추정치가 예전 보상(10층마다 5개)으로 계산되던 문제를 고쳤습니다. 실게임 `app.js` v0.6.313 (build `9e78ef7b17`)의 `CANDY_RUN`과 보상 판정식 `ce(floor) ? SB_N : 0`에 맞춰 **30층까지 10층마다·이후 20층마다 5개**로 계산합니다.

### 수정 내용
- `extension/daily-event-simulation.js`: `candyRareRewards(from, cleared)`를 실게임 규칙으로 교체했습니다.
  - `CANDY_RUN`: `SB_N 5, SB_AT 10, SB_EVERY 10, SB_SLOW 30, SB_SLOW_EVERY 20, SB_DAY Infinity(일일 상한 없음)`
  - 보상 층 `f`: `f >= 10`이고 `f <= 30`이면 `(f - 10) % 10 === 0`(10·20·30층), `f > 30`이면 `(f - 30) % 20 === 0`(50·70·90·110층…)
  - 출발 층 `from`부터 클리어 층 `cleared`까지 해당 층 개수 × 5개. 예) 1→100층 = **30개**(예전 계산 50개), 11→30층 = 10개, 30→50층 = 10개, `cleared < from` = 0개
- `extension/simulation-popup.js`: 사탕공장 팝업 설명을 `10층마다 이상한사탕 5개` → `30층까지 10층마다·이후 20층마다 이상한사탕 5개`로 고쳤습니다.
- `index.html`·`extension/guide/index.html`: 패치 요약에 남아 있던 「10층마다 5개를 얻습니다」 문장을 현재 규칙(30층까지 10층마다·이후 20층마다)으로 정리했습니다. 날짜별 변경 이력 항목은 그대로 두었습니다.
- Safari 유저스크립트에 같은 수정을 동기화하고 Chrome ZIP을 재빌드했습니다(276 엔트리).

### 검증
- `node --check` — `daily-event-simulation.js`, `simulation-popup.js`, Safari 유저스크립트 통과.
- 신규 `test_v0475_candy_rare_rewards.js` 50개 + 기존 테스트 18개 파일 전부 통과.
- 실게임 확인: 라이브 번들 `app.d2ae51c7ab.js` = v0.6.313(build `9e78ef7b17`), `CANDY_RUN`과 `ne(Q)` 판정식이 로컬 v0.6.311과 동일.
- Chrome ZIP 재빌드(276 엔트리, `testzip` OK, `extension/`과 바이트 일치), Safari 유저스크립트 버전 동기화.

### 설치 파일
- `pokecatch-guide-safari.user.js` — Safari 유저스크립트 (Userscripts / Stay)
- `pokecatch-guide-extension.zip` — Chrome 확장 (압축 해제 후 개발자 모드로 로드)

배포 페이지: https://lppresident.github.io/pokecatch-extension/

## 포케캐치 가이드 v0.4.74 · 크롬 확장 가이드 링크 수정 — 오늘 브리핑·전체 가이드·맵 찾기를 라이브 GitHub Pages로 연결

크롬 확장 사이드패널/팝업 상단의 **오늘 브리핑**·**전체 가이드**·**맵·포켓몬 찾기** 링크가 라이브 GitHub Pages 대신 확장에 내장된 예전 가이드(`extension/guide/index.html`, `v0.4.29`)와 `extension/guide/locations.html`을 열어 구버전 화면이 보이던 문제를 고쳤습니다.

### 수정 내용
- `extension/popup.html`의 세 링크를 사파리 유저스크립트와 같은 라이브 주소로 변경했습니다.
  - `#open-briefing` (오늘 브리핑): `https://lppresident.github.io/pokecatch-extension/#briefing`
  - `#open-guide` (전체 가이드): `https://lppresident.github.io/pokecatch-extension/`
  - `맵·포켓몬 찾기`: `https://lppresident.github.io/pokecatch-extension/#locations`
- `extension/popup.js`와 확장 스크립트 전체를 확인해 `#open-briefing`·`#open-guide` 클릭을 가로채거나 `guide/index.html`·`guide/locations.html`로 보내는 핸들러가 없음을 확인했습니다.
- 팝업에서 쓰던 로컬 `guide/index.html`·`guide/locations.html` 링크를 모두 제거했습니다(확장 옵션 페이지 `manifest.json`의 `options_ui`는 Chrome 요구사항상 내장 `guide/index.html`을 그대로 유지).
- Safari 유저스크립트는 이미 라이브 링크를 사용 중이라 링크 수정 없이 버전만 `0.4.74`로 동기화했습니다.

### 검증
- `node --check` — `popup.js`, `panel-launcher.js`, Safari 유저스크립트 통과.
- 신규 `test_v0474_popup_guide_links.js` 15개 + 기존 테스트 17개 파일 전부 통과.
- Chrome ZIP 재빌드(276 엔트리, `testzip` OK, `extension/`과 바이트 일치), Safari 유저스크립트 버전 동기화.

### 설치 파일
- `pokecatch-guide-safari.user.js` — Safari 유저스크립트 (Userscripts / Stay)
- `pokecatch-guide-extension.zip` — Chrome 확장 (압축 해제 후 개발자 모드로 로드)

배포 페이지: https://lppresident.github.io/pokecatch-extension/

## 포케캐치 가이드 v0.4.73 · 로토무 조건 필터 수정 — 조건 맞는 미포획 폼만 표시

v0.4.72에서 일반 챕터이면 어디서나 `로토무 — 이번 모험에 없음 · 챕터 시작 때 25% 재판정`이 표시되던 문제를 고쳤습니다. 이제 로토무가 나올 수 있는 챕터·조건·미포획 폼이 실제로 있을 때만 그 폼 이름과 장소로 표시하고, 그 외에는 행을 숨깁니다.

### 1. 표시 조건 (roster.js `readAdventureRewards`)
- `adv.nodes`에 로토무 정적 노드(`{type:"static", id}` 479·47901~47905)가 있으면 기존처럼 `있음`/`이미 지나감`으로 표시합니다.
- 정적 노드가 없을 때는 `rotom.missing`으로 **아래 조건을 모두 만족하는 폼**만 내려줍니다. 하나도 없으면 `rotom: null`이라 패널·상태 목록·건수에서 완전히 빠집니다.
  - 일반 챕터(`!adv.zone && !adv.event && !adv.league && !adv.tower`)이고 현재 챕터가 그 폼의 챕터(49·52·55·65)와 같음
  - 그 폼의 `once` 선물(`rotom-tv`…`rotom-mow`)이 아직 없음(정적 조우로 아직 포획 안 함)
  - 가전 폼은 기본 로토무(479)가 도감에 있음(`caught:[479]`)
  - 지금 게임 시각(`pokecatch.clock` 보정 포함)의 시간대가 조건과 맞음(479 프로스트는 밤 20시~08시, 47905 커트는 낮)
  - 지금 게임 날씨가 조건과 맞음 — 실게임 v0.6.311 `WEATHER.current`와 같은 계산(챕터 기후 합산 `ch<장>` 해시, 노드 기후 검증, 낮에는 쾌청 제외)에 55장 abomasite 메가챕터의 눈보라→눈 완화(`Route 216`/`217`, 칼로스 리그 클리어 + 챕터 해금 + `mraid:abomasite` 활성 시에만 눈보라 고정)까지 적용
- 폼별 정의는 실게임 `CHAPTERS`의 정적 노드와 1:1입니다.

| id | 폼 | 장소 | 챕터 | 시간 | 날씨 | 선행 | 확률 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 479 | 로토무 | 숲의 양옥집 TV | 49 | 밤 | — | — | 100% (확률 판정 없음) |
| 47901 | 히트로토무 | 227번도로 | 65 | — | 화산재·쾌청 | 479 | 25% |
| 47902 | 워시로토무 | 213번도로 | 52 | — | 비·뇌우 | 479 | 25% |
| 47903 | 프로스트로토무 | 217번도로 | 55 | 밤 | 눈보라 | 479 | 25% |
| 47904 | 스핀로토무 | 골짜기 발전소 | 49 | — | 뇌우 | 479 | 25% |
| 47905 | 커트로토무 | 자랑의 뒷마당 | 52 | 낮 | — | 479 | 25% |

### 2. 표시 문구 (adventure-rewards.js `renderAdventureRewards`)
- `dailyFieldRotom` 옵션 ON일 때만 표시합니다.
- 가전 폼(확률 25%): `히트로토무 — 227번도로 · 이번 모험에 없음 · 챕터 시작 때 25% 재판정` (`waiting`)
- 기본 로토무(확률 1): `로토무 — 숲의 양옥집 TV · 이번 모험에 없음 · 챕터 시작 때 100% 등장` (`waiting`)
- 같은 챕터에 조건이 맞는 폼이 여러 개면 각각 따로 표시합니다(예: 49장 밤 뇌우 → 로토무 + 스핀로토무, 52장 낮 비 → 워시로토무 + 커트로토무).
- 정적 노드가 있는 경우의 `있음`/`이미 지나감` 행과 `count`·요약·`panel.hidden`·`status.hidden`·`signature` 처리는 그대로입니다.

### 3. 실게임 대조 (app.js v0.6.311)
- 정적 노드 생성 조건: `!(once && gifts[once])`, `!(caught && !caught.every(dex))`, 밤/낮(`DAYTIME` 밤 20시~08시), `skies` vs `WEATHER.current(node)`, `chance` 판정.
- 기본 479(`Télé du Vieux Château`)은 `night:!0`만 있고 `chance`·`skies` 필드가 없어 밤에 챕터를 시작하면 확정 등장입니다. 47901~47905는 모두 `chance:.25` & `caught:[479]`입니다.
- 로토무 서식지 6곳의 날씨를 실게임 `WEATHER` + `MegaChapters` 모듈과 14일 × 24시간 × 2(칼로스 완료 여부) = 4,032회 교차 검증해 불일치 0건이었습니다.

### 검증
- `node --check` — `roster.js`, `adventure-rewards.js`, Safari 유저스크립트 통과.
- 신규 `test_v0473_rotom_condition_filter.js` 26개 + 기존 테스트 전부 통과.
- Chrome ZIP 재빌드(276 엔트리, extension/과 바이트 일치), Safari 유저스크립트 동기화.

### 설치 파일
- `pokecatch-guide-safari.user.js` — Safari 유저스크립트 (Userscripts / Stay)
- `pokecatch-guide-extension.zip` — Chrome 확장 (압축 해제 후 개발자 모드로 로드)

배포 페이지: https://lppresident.github.io/pokecatch-extension/

## 포케캐치 가이드 v0.4.72 · 이번 모험 출현 개편 · 로토무 있음/없음 · 화강돌 퀘스트 시간대

모험 화면의 섹션 이름을 **"이번 모험 출현"**으로 바꾸고, 로토무 정적 조우 노드 표시와 화강돌(영혼) 퀘스트 시간대 필터를 넣었습니다.

### 1. 섹션 이름 — 이번 모험 출현
- `popup.html` 제목(`<h2 id="adventure-reward-title">이번 모험 출현</h2>`, `aria-labelledby="adventure-reward-title"` 유지), Safari 유저스크립트 내장 마크업, 배포 페이지 안내 문구를 모두 `이번 모험 출현`으로 통일했습니다.
- `획득 조건 보기 · N건` 요약에는 새 로토무 행도 포함됩니다.

### 2. 로토무 있음/없음 (설정 → 게임 전체 표시 → 오늘 브리핑 → 로토무 `dailyFieldRotom` ON일 때만)
- 지금 돌고 있는 **일반 챕터**(`!adv.zone && !adv.event && !adv.league && !adv.tower`)의 현재 모험 판 `adv.nodes`에 로토무 `?` 정적 조우 노드가 남아 있는지 표시합니다. 접히지 않은 상단 목록 `#adventure-stone-status` 맨 위에 나옵니다.
- 있음: `히트로토무 — 있음 · 227번도로 · 이번 모험 ? 노드` (`data-state="ready"`) / 이미 지나감: `히트로토무 — 이미 지나감 · 227번도로` (`waiting`) / 없음: `로토무 — 이번 모험에 없음 · 챕터 시작 때 25% 재판정` (`waiting`).
- 폼별 id→이름·장소 매핑은 게임 탭 isolated world에서 실행되는 `roster.js`의 `readAdventureRewards()` 안에 두었습니다(`dailyFieldData`는 팝업 전역이라 접근 불가): 479 로토무·숲의 양옥집 TV / 47901 히트로토무·227번도로 / 47902 워시로토무·213번도로 / 47903 프로스트로토무·217번도로 / 47904 스핀로토무·골짜기 발전소 / 47905 커트로토무·자랑의 뒷마당. `chapter.places`에 번역이 있으면 그 이름을 먼저 씁니다.
- 실게임 `app.js` v0.6.311 대조: 정적 조우 노드는 `adv.nodes`에 `{type:"static", id: <포켓몬 id>, ...}`로 저장되고, 세이브 형식 `fmt: 2`도 `adv`는 압축하지 않고 그대로 보존합니다. 로토무 정적 노드는 479가 밤(확률 1), 47901~47905가 날씨·시간 조건과 `chance: .25` 판정을 통과할 때만 챕터 시작 시 생성됩니다.
- 던전·이벤트·리그·배틀타워에서는 `rotom: null`로 두어 표시하지 않습니다. 옵션이 OFF면 기존 화면 그대로입니다.

### 3. 화강돌(영혼 108개) 퀘스트 — 고스트가 나올 수 있는 시간대에만
- 영혼은 **신오 지역 야생 고스트 타입 격파 시 20%** 드롭이라, 현재 시간대에 고스트가 나올 수 없는 챕터에서는 낮에 이 행을 숨깁니다.
- 게임의 밤 정의(`DAYTIME`: 아침 8시~, 낮 10시~, **밤 20시~08시**, 기기 로컬 시간)와 같은 `night = hour >= 20 || hour < 8` 기준을 사용합니다(`localStorage["pokecatch.clock"]` 보정 포함, 기존 지도 스톤과 동일).
- 실게임 v0.6.311 `HABITATS` + `CHAPTERS`에서 신오 챕터 48~65의 고스트 출현 시간대를 뽑아 `adventureItemData.souls.ghostChapters`에 넣었습니다:
  - 낮·밤 모두: **49, 51, 57** (Vieux Château·Tour Perdue·Source Adieu의 `base` 레이어에 고스트 92·93·200·355·356)
  - 밤만: **50** (Square Paisible night Drifloon 425), **53** (Route 210 north night/fog 92·200·355), **55** (Rive du Lac Savoir night Misdreavus 200), **65** (Route 225·226·227 night Drifblim 354)
  - 고스트 없음: 48, 52, 54, 58~64
- 날씨 전용 레이어(안개·눈·눈보라·뇌우 등)만 있는 고스트는 시간대 판정에서 제외했습니다(예: 55장 Lac Savoir의 눈/눈보라 Froslass 478). 로토무 폼(47901~47905)은 고스트 타입이 아니므로 대상이 아닙니다.
- 기존 조건(`currentWild` 존재, 영혼 108개 미만, `spiritomb` 미완료)은 그대로입니다.

### 검증
- `node --check` — `roster.js`, `adventure-rewards.js`, `adventure-item-data.js`, Safari 유저스크립트 통과.
- 신규 `test_v0472_adventure_rotom_souls.js` 31개 + 기존 테스트 전부 통과.
- Chrome ZIP 재빌드(276 엔트리, extension/과 바이트 일치), Safari 유저스크립트 동기화(내장 마크업 포함).

### 설치 파일
- `pokecatch-guide-safari.user.js` — Safari 유저스크립트 (Userscripts / Stay)
- `pokecatch-guide-extension.zip` — Chrome 확장 (압축 해제 후 개발자 모드로 로드)

배포 페이지: https://lppresident.github.io/pokecatch-extension/

## 포케캐치 가이드 v0.4.71 · Dax#3248·Koo#6670 친구를 위한 이스터에그 (모바일 접힘 아이콘)

친구를 위한 깜짝 이스터에그입니다. Safari 유저스크립트(모바일 가이드)에서 지정된 트레이너는 가이드를 접었을 때 낮·밤·옵션과 상관없이 **항상 자기 이모지**가 런처 버튼에 표시되고, 설정의 `접었을 때 해·달 아이콘` 스위치 자리에는 **"당신은 OO라 설정이 불가능합니다"** 문구만 보입니다.

| 트레이너 | 접힘 아이콘 | 설정 문구 |
|---|---|---|
| `Dax#3248` | 🍠 | 당신은 고구마라 설정이 불가능합니다 |
| `Koo#6670` | 🐷 | 당신은 돼지라 설정이 불가능합니다 |

### 친구 이모지 목록은 서버에서
- 친구 이모지 목록은 **`downloads/friend-emojis.json`** 이고 GitHub Pages가 그대로 서빙합니다: `https://lppresident.github.io/pokecatch-extension/downloads/friend-emojis.json`
- 새 친구는 이 파일에 `"아이디#태그": "이모지"` **한 줄만 추가**하면 됩니다(익스텐션·유저스크립트 재배포 불필요).
- 키는 게임 저장(`localStorage["gachamon-save-v1"]`)의 `save.trainer.name + "#" + save.trainer.tag`(앞뒤 공백 제거)와 정확히 일치할 때만 적용됩니다. 값은 이모지 문자열을 기본으로 하고, `{"emoji":"🦊","label":"여우"}` 같은 객체도 받습니다.
- 한글 이름은 이모지→이름 맵(`🍠` 고구마, `🐷` 돼지 …)에서 가져오고, 모르는 이모지는 `label`이 있으면 그 이름을, 없으면 `당신은 {이모지}라 설정이 불가능합니다`를 표시합니다.

### 받아오는 방식 (페이지 로드당 1회)
- 게임 페이지를 열 때 `mountSafariGuide` 초기화에서 **딱 1회만** `fetch(friendEmojisUrl, {cache:"no-store", credentials:"omit", redirect:"error", signal: AbortSignal.timeout(5000)})` 합니다 — `extension/update.js`의 업데이트 확인과 동일한 방식입니다. 폴링·인터벌·`visibilitychange`나 패널 열기 시 재요청은 없습니다.
- 성공하면 `localStorage["pokecatch-guide.friend-emojis.v1"]`에 `{version, emojis, fetchedAt}`으로 캐시해 두고 그 매핑을 사용합니다. 실패하면 조용히 기존 캐시 → 내장 기본값(`{"Dax#3248":"🍠","Koo#6670":"🐷"}`) 순으로 폴백하며 캐시를 지우지 않습니다.
- 페이지를 그리자마자는 캐시(없으면 내장 기본값)로 즉시 판별하고, 응답이 오면 새 매핑으로 다시 적용합니다.

### 적용 동작
- 대상 트레이너: 런처 버튼이 항상 🍠 / 🐷 이고(☀️·🌙·"가이드" 텍스트 전환 없음), `접었을 때 해·달 아이콘` 스위치는 숨김·비활성화되며 상태를 저장하지 않습니다.
- 일반 사용자: 기존 `접었을 때 해·달 아이콘` 스위치의 저장·복원과 낮 ☀️ / 밤 🌙 / 가이드(옵션 OFF) 전환은 그대로입니다.
- 수정 위치: Safari 유저스크립트 `downloads/pokecatch-guide-safari.user.js`의 `syncMobileLaunchIcon`(고정 이모지 인자 추가)·`mountSafariGuide`(설정 문구 전환, 스위치 잠금) 및 친구 이모지 헬퍼(`friendEmojiEntries`·`loadFriendEmojis` 등)와 `.pkc-mobile-emoji-note` / `[data-friend-emoji]` 스타일.
- Chrome 확장에는 "모바일 표시" 설정이 없어 로직 변경은 없고 버전만 0.4.71로 맞췄습니다. ZIP 재빌드(276개 엔트리, extension/과 바이트 일치).

### 검증
- `node --check` — 유저스크립트 통과.
- 기존 테스트 14종 262개 + 신규 `test_v0471_dax_sweet_potato.js`(26개) 전부 통과.

### 설치 파일
- `pokecatch-guide-safari.user.js` — Safari 유저스크립트 (Userscripts / Stay)
- `pokecatch-guide-extension.zip` — Chrome 확장 (압축 해제 후 개발자 모드로 로드)

배포 페이지: https://lppresident.github.io/pokecatch-extension/

## 포케캐치 가이드 v0.4.70 · 컨텐츠별 중복·이로치·폼 편성 규칙 실게임 대조

실게임 `app.js` v0.6.311(빌드 `3d4b31f6fd`)의 팀 편성 규칙(`FORMS.single` · `beingOf` · `speciesOf` · `TEAM_APART` · `ELITE.LEGENDS` · `RAID.LEGENDS` · 배틀타워 `ue`)을 끝까지 대조해, 컨텐츠마다 다른 중복·이로치·폼 규칙을 시뮬레이터 전반에 반영했습니다.

### 컨텐츠별 편성 규칙 (실게임 v0.6.311)
| 컨텐츠 | 중복 판정 키 | 같은 종 일반+이로치 | single 폼(폼·색 구분 없이 종당 1마리) | TEAM_APART | 메가 | 전설·환상 |
|---|---|---|---|---|---|---|
| 모험·파밍(내 팀) / 지하통로(3마리) / 포록 보스 / 사탕공장 / 일반 전설존 포획 / 아르세우스 포획전 / 시간제 메가 레이드 | `beingOf` | 가능 | 불가 | 불가 | 1마리 | 상한 없음 |
| 오늘의 레이드 · 지역 레이드(내 2 + 대여 4) | `beingOf` | 가능 | 불가 | 불가 | 1마리 | 1마리 (`RAID.LEGENDS`) |
| 엘리트 I~V · 이로치 V · 엘리트 리그 · 전설 메가 레이드(엘리트/이로치 포획/일반 포획) | `speciesOf` | 불가 | 불가 | 불가 | 1마리 | 1마리 (`ELITE.LEGENDS`) |
| 배틀타워 | `singleOf(id) || id` | 색 무시 종당 1마리(더 센 개체 자동 출전) | 불가(기본종 키) | 적용 안 함(자동 편성) | 폼 id별 별도 키 | 상한 없음 |

- **`single` 폼 12종(38개 폼)**: 테오키스(386, 어택·디펜스·스피드) · 로토무(479, 히트·워시·프로스트·스핀·커트) · 기라티나 오리진(48701) · 쉐이미 스카이(49201) · 아르세우스 17플레이트(49301~49317) · 토네로스·볼트로스·랜드로스 영물폼(64101·64201·64501) · 큐레무 블랙·화이트(64601·64602) · 메로엣타 스텝폼(64801) · 게노세크트 4카세트(64901~64904) · 해방 후파(72001). 이 종들은 일반·이로치·폼이 모두 같은 키라 **모든 컨텐츠에서 종당 1마리**입니다.
- **디아루가(483) 일반 + 이로치**: 모험·지하통로·일반 전설존 포획·아르세우스 포획전·시간제 메가·포록·사탕·오늘의 레이드에서는 **함께 출전 가능**, 엘리트·엘리트 리그·전설 메가 레이드에서는 **불가**.
- **화이트큐레무(64602)·블랙큐레무(64601) 일반 + 이로치**: `single` 폼이라 **어느 컨텐츠에서도 함께 출전 불가**(아르세우스 불꽃+물, 로토무 히트+워시 등도 동일).
- **TEAM_APART**: 레시라무(643)×화이트큐레무(64602), 제크로무(644)×블랙큐레무(64601)만 함께 편성 불가. 레시라무+블랙큐레무, 제크로무+화이트큐레무, 레시라무+기본 큐레무(646)는 가능.

### 시뮬레이터에서 틀렸다가 고친 것
- `expeditionCompatible`(지하통로·모험/파밍·일반 전설존 포획·아르세우스 포획전·시간제 메가·포록·사탕·지역 레이드): `single` 폼 종의 **일반+이로치를 같은 종으로 보지 않아** 함께 편성되던 문제를 `beingOf` 키 일치로 정정(64602·64601·아르세우스·로토무·테오키스·기라티나·쉐이미·영물폼·메로엣타·게노세크트·후파).
- **`TEAM_APART` 데이터 정정**: 기본 큐레무(646)가 잘못 포함돼 레시라무+큐레무(646)·제크로무+큐레무(646)가 막히던 것을 실게임과 같이 `[[643,[64602]],[644,[64601]]]`로 수정.
- **오늘의 레이드 대여 조합**(`raidTeamCompatible`): `single` 폼 일반+이로치를 허용하던 문제와 **전설 상한(1) 누락**을 `beingOf` + `RAID.LEGENDS=1`로 정정.
- **지역 레이드 포획**(`capture`, `encounter:"raid"`): 전설·환상 최대 1마리(`RAID.LEGENDS=1`) 제한이 없던 것을 추가.
- **엘리트 리그**(`eliteLeagueBenchmarks`) · **직접 편성 검증**(`projectionTeamError`) · `elitePlan` · `recommend.topTeam` · 표시 팀 필터를 공통 `eliteTeamCompatible`(`speciesOf` + 전설 1 + `TEAM_APART` + 대여 1)으로 통일.
- **데이터**: `dex-species-data.js`에 실게임 `FORMS.single`에서 추출한 `singleBases`(12종)·`single`(50종 매핑) 추가(배틀타워 `towerData.single`과 동일). `expedition-optimizer-data.js`의 `teamApart` 정정.
- **표시 문구**: 지역 레이드 포획·오늘의 레이드에도 `전설·환상 최대 1마리` 표시.
- Safari 유저스크립트·Chrome 확장 ZIP 재빌드(ZIP 276개 엔트리, extension/과 바이트 일치).

### 검증
- `node --check` — 변경된 확장 JS·유저스크립트 전부 통과.
- 실게임 `app.js` v0.6.311에서 `FORMS.single`(12기본종·38폼) · `TEAM_APART` · `beingOf`/`speciesOf` 스니펫을 직접 추출해, 확장 도감 909종 × 이로치 여부의 키 1,818건과 대표 조합 8,100쌍의 호환 판정이 전부 1:1 일치.
- 기존 테스트 13종 234개 + 신규 `test_v0470_team_rules.js`(28개) 전부 통과.

### 설치 파일
- `pokecatch-guide-safari.user.js` — Safari 유저스크립트 (Userscripts / Stay)
- `pokecatch-guide-extension.zip` — Chrome 확장 (압축 해제 후 개발자 모드로 로드)

배포 페이지: https://lppresident.github.io/pokecatch-extension/

## 포케캐치 가이드 v0.4.69 · 메가스톤 천장 카운트 지도·레이드 확장 (설정에서 켤 때만)

v0.4.68에서 야생 드롭에만 적용했던 `megaDropPity` 토글을 **지도 `?` 스톤(`spotPity`)**과 **시간제 메가 레이드(`timedStonePity`)**까지 넓혔습니다. 전룡나이트(`ampharosite`, 지도 `?` 스톤)처럼 토글을 켜도 카운트가 나오지 않던 항목이 이제 같은 토글로 표시됩니다. 토글은 여전히 **기본 OFF**이며, 꺼 두면 기존 표기와 완전히 같습니다.

### 변경 내용
- **지도 `?` 스톤 (`roster.js`)**: `mapStoneProgress` 결과에 `baseP`·`pityFrom`·`guaranteedAt`을 추가했습니다. 실게임 `app.js` v0.6.311 공식 `p = min(1, 0.01 + max(0, dry + 2 − 35) × 0.005)`과 세이브 필드(`state.mega.q` 판정 누적, `state.mega.qd` 연속 미획득, `state.mega.qb` 마지막 전투 수, `state.mega.wait`)를 대조했습니다. 100% 확정은 **232번째 판정**입니다(dry 231 → 다음 판정 확정).
- **시간제 메가 레이드 (`roster.js`)**: `timedStoneRates` 결과에 `baseP`·`pityFrom`·`guaranteedAt`을 추가했습니다. 실게임 `MEGA_CHAPTER.PITY`(일반 `FROM 30 · STEP 0.005`, 이로치 `SHINY_FROM 10 · SHINY_STEP 0.01`, `SHINY 0.1`)와 세이브 필드(`state.mega.r` 시도 누적, `state.mega.dry[key].n/.s` 연속 미획득)를 대조했습니다. 기본 3% 기준 100% 확정은 **일반 223번째·이로치 106번째 판정**이며, `lucarionite`(`p = 1`, `shiny: true`)는 기존처럼 `이로치 100%` 그대로입니다.
- **지도 스톤 행 표기 (`adventure-rewards.js`)**: `#adventure-reward-results`의 지도 스톤 행이 토글 ON일 때 `챕터 시작 시 1% (0/232회)` · `챕터 시작 시 1.5%↑ (34/232회)` · `챕터 시작 시 100% (다음 확정)` 형식으로 표시됩니다.
- **시간제 레이드 행 표기 (`adventure-rewards.js`)**: `megaStoneRatesLabel`이 토글 ON일 때 미획득 색상마다 `일반 3% (0/223회) · 이로치 3% (0/106회)` · `일반 3.5%↑ (29/223회)` · `일반 100% (다음 확정)` 형식을 표시합니다. 이미 획득한 색상은 `획득 완료` 그대로입니다.
- **지도 칩·상태 표기 (`mega-map-badges.js`)**: `mapStoneStatus`가 토글 ON일 때 `다시 시작 시 1% 판정 (0/232회) · 판정 누적 0회` · `다시 시작 시 1.5%↑ 판정 (34/232회) · 판정 누적 34회` · `다시 시작 시 100% 판정 (다음 확정) · 판정 누적 231회` 형식으로 표시합니다. 재판정 대기 등으로 확률 문구가 숨겨질 때는 `판정 누적 N회 (dry/232회)`로 붙습니다. 칩 시그니처에 토글 상태를 포함해 켜고 끄는 즉시 다시 그려지고, 게임 화면(콘텐츠 스크립트)에서도 `supplementalOptions.megaDropPity`를 동기화합니다.
- **설정 토글 (`popup.html`)**: 라벨을 `야생 메가스톤 연속 미획득·천장 표시` → **`메가스톤 연속 미획득·천장 표시`**로 넓히고, 툴팁에 야생 드롭·지도 `?` 스톤·시간제 메가 레이드 모두에 적용된다는 안내를 넣었습니다. 기본 꺼짐과 스포 방지 안내는 그대로입니다.
- **야생 드롭 (`dropPity`)**: v0.4.68 동작·문구를 그대로 유지했습니다.
- **Safari 유저스크립트·Chrome 확장 ZIP 재빌드**: v0.4.68 위에 다시 빌드했고, ZIP은 `extension/` 폴더와 276개 엔트리 모두 바이트 일치합니다.

### 공식 대조 (실게임 `app.js` v0.6.311, 빌드 `3d4b31f6fd`)
| 대상 | 기본 확률 | 확률 상승 시작(`from`) | 100% 확정 판정(`guaranteedAt`) | 세이브 필드 | 경계 확인 |
|---|---:|---:|---:|---|---|
| 지도 `?` 스톤 (`spotPity`) | 1% | 35번째 | 232번째 | `state.mega.q`(누적) · `state.mega.qd`(연속 미획득) | dry 33 → 1% · dry 34 → 1.5%↑ · dry 231 → 100%(다음 확정) |
| 시간제 레이드 일반 (`timedStonePity.normal`) | 3% | 30번째 | 223번째 | `state.mega.r` · `state.mega.dry[key].n` | dry 28 → 3% · dry 29 → 3.5%↑ · dry 222 → 100%(다음 확정) |
| 시간제 레이드 이로치 (`timedStonePity.shiny`) | 3% | 10번째 | 106번째 | `state.mega.r` · `state.mega.dry[key].s` | dry 8 → 3% · dry 9 → 4%↑ · dry 105 → 100%(다음 확정) |
| 시간제 레이드 `lucarionite` (`p = 1`) | 100% | — | — | — | 보정 없음 · `이로치 100%` |

### 검증
- `node --check` — 변경된 확장 JS(`roster.js`, `adventure-rewards.js`, `mega-map-badges.js`, `supplemental-info.js`)·유저스크립트 전부 통과.
- 기존 테스트 12종 212개 + 신규 `test_v0469_mega_all_pity.js`(22개: 전룡나이트 지도 `?` 스톤 OFF/ON·경계 232회, 시간제 레이드 일반·이로치 OFF/ON·경계 223·106회, 야생 드롭 회귀, 토글 저장·복원·실시간 갱신, 지도 칩 시그니처, 유저스크립트·ZIP 동기화) 전부 통과 — 총 234개.
- `downloads/pokecatch-guide-extension.zip`(extension/ 275개 파일 + 최상위 폴더, 276엔트리, manifest 0.4.69) 재빌드·`zipfile.testzip` 통과.

### 설치 파일
- `pokecatch-guide-safari.user.js` — Safari 유저스크립트 (Userscripts / Stay)
- `pokecatch-guide-extension.zip` — Chrome 확장 (압축 해제 후 개발자 모드로 로드)

배포 페이지: https://lppresident.github.io/pokecatch-extension/

## 포케캐치 가이드 v0.4.68 · 야생 메가스톤 연속 미획득·천장 표시 (설정에서 켤 때만)

조형래 님(@hyungrae-cho)의 [PR #5](https://github.com/lppresident/pokecatch-extension/pull/5)를 최신 `main`(v0.4.67) 기준으로 정리해 반영했습니다. 야생 메가스톤 드롭 행에 연속 미획득 횟수와 100% 확정(천장)까지 남은 판정 수를 한 줄로 표시하되, **설정에서 직접 켠 경우에만** 보이도록 토글(기본 OFF)을 추가했습니다.

### 변경 내용
- **야생 메가스톤 천장 카운트 (`roster.js`)**: `drops` 항목에 `pityFrom`(확률 상승 시작 판정)과 `guaranteedAt`(100% 확정 판정 번호)을 추가했습니다. 실게임 `app.js` v0.6.311 공식 `p = min(1, rate + max(0, dry + 2 − from) × 0.005)`·`FROM {0.01: 100, 0.015: 75, 0.03: 50}`과 같으며, 100% 확정은 1% 297번째·1.5% 271번째·3% 243번째 판정입니다.
- **한 줄 표기 (`adventure-rewards.js`)**: `megaStoneDropRateLabel(reward)`가 `격파당 1% (0/297회)` · `격파당 4.5%↑ (105/297회)` · `격파당 100% (다음 확정)` 형식으로 표시합니다. 드롭 보정이 없는 항목(`baseP = 1`·구버전 데이터)은 기존 표기를 유지합니다.
- **설정 토글 `megaDropPity` 추가 (기본 OFF)**: `⚙︎ → 게임 전체 표시 → 야생 메가스톤 연속 미획득·천장 표시`. `pokecatch-guide.supplemental-info.megaDropPity`에 저장하며, 켜는 즉시 화면이 갱신되고 끄면 기존처럼 `격파당 N% (연속 미획득 보정)`만 보입니다.
- **기본값을 OFF로 둔 이유**: 미획득·확정 횟수가 그대로 보이면 남은 판정 수가 스포일러가 되어 게임의 재미를 줄이기 때문에, 설정에서 직접 켠 경우에만 보이도록 기본 OFF로 적용했습니다. 토글 툴팁에도 같은 안내를 넣었습니다.
- **Safari 유저스크립트·Chrome 확장 ZIP 재빌드**: v0.4.67 변경(지하통로 상태이상) 위에 다시 빌드했고, ZIP은 `extension/` 폴더와 276개 엔트리 모두 바이트 일치합니다.

### 공식 대조 (실게임 `app.js` v0.6.311, 빌드 `3d4b31f6fd`)
| 기본 확률 | 확률 상승 시작(`from`) | 100% 확정 판정(`guaranteedAt`) | 경계 확인 |
|---:|---:|---:|---|
| 1% | 100번째 | 297번째 | dry 98 → 1% · dry 99 → 1.5%↑ · dry 296 → 100%(다음 확정) |
| 1.5% | 75번째 | 271번째 | dry 74 → 2%↑ · dry 270 → 100%(다음 확정) |
| 3% | 50번째 | 243번째 | dry 49 → 3.5%↑ · dry 242 → 100%(다음 확정) |

### 검증
- `node --check` — 변경된 확장 JS(`roster.js`, `adventure-rewards.js`, `supplemental-info.js`)·유저스크립트 전부 통과.
- 기존 테스트 11종 196개 + 신규 `test_v0468_mega_pity_toggle.js`(기본 OFF 숨김, ON 0회·105회·확정 296회, 1%·1.5%·3% 경계 297·271·243회, 토글 저장·복원·실시간 갱신, 유저스크립트·ZIP 동기화) 전부 통과.
- `downloads/pokecatch-guide-extension.zip`(extension/ 275개 파일 + 최상위 폴더, 276엔트리, manifest 0.4.68) 재빌드·`zipfile.testzip` 통과.

### 설치 파일
- `pokecatch-guide-safari.user.js` — Safari 유저스크립트 (Userscripts / Stay)
- `pokecatch-guide-extension.zip` — Chrome 확장 (압축 해제 후 개발자 모드로 로드)

배포 페이지: https://lppresident.github.io/pokecatch-extension/

## 포케캐치 가이드 v0.4.67 · 지하통로 시뮬레이터 상태이상 전면 반영 (마비·수면·얼음·혼란)

실게임 `app.js`(v0.6.311, 빌드 `3d4b31f6fd`)의 전투 엔진과 1:1 대조해 지하통로(지하탐험) 시뮬레이터의 상태이상 규칙을 완성했습니다. 기존에는 화상·독만(그것도 도트 턴 단순화) 반영했지만, 이제 **비데미지 상태이상기**(도깨비불·최면술·맹독·이상한빛·뱀눈초리 등)와 **마비·수면·얼음·혼란**까지 실게임 확률대로 계산합니다.

### 변경 내용
- **비데미지 상태이상기 선택 (`cr()`)**: 배움 순서에서 마지막으로 조건을 만족하는 `power === 0` 상태이상기를 고르고, 타입 면역(불꽃↔화상, 독·강철↔독, 얼음↔얼음, 전기↔마비, 유령↔노말 등)이나 이미 걸린 상태이상이면 앞선 기술로 내려갑니다. 레벨 조건과 `bannedMoves`도 실게임과 같게 적용하며, `(공격자, 방어자)` 쌍당 1회만 계산해 `unit.hits` 캐시에 저장하므로 매 턴 탐색 비용은 0입니다.
- **상태이상기 발동 (`Dr()`)**: 확정 KO가 가능한 기술(`Fn()`, 최소 굴림 ≥ 상대 현재 HP)이 없을 때만 `STATUS_MOVE_CHANCE`(0.3)로 상태이상기를 고릅니다. 상대에게 모든 공격이 무효여 필연적으로 발버둥(typeless)이면 확률과 무관하게 상태이상기를 씁니다. 명중률은 기술 정확도(최대 75%) × `STATUS_RESIST` 배율입니다.
- **STATUS_RESIST**: 수면·얼음·마비만 대상이며, 한 전투 안에서 같은 대상에게 성공할 때마다 ×0.6씩(하한 ×0.25) 줄어듭니다(1 → 0.6 → 0.36 → 0.25). 화상·독·혼란은 저항하지 않습니다.
- **수면·얼음·마비·혼란**: 수면은 1~3턴 행동 불가 후 기상, 얼음은 매 턴 20% 해동(불꽃 기술 피격 시 즉시 해동), 마비는 스피드 ×0.25·25% 행동 불가·3회 행동 후 해제, 혼란은 2~5턴 지속 중 33% 자해(자신의 공격/방어로 위력 40 물리 계산)입니다. 행동 순서는 마비 스피드까지 반영한 뒤 결정됩니다.
- **화상·독·스탯 보정**: 화상은 공격 ×0.75, 독은 특수공격 ×0.75, 수면은 방어 ×0.75, 얼음은 특수방어 ×0.75로 실게임 `STATUS_FX.STAT`와 같습니다. 화상·독 도트는 행동 뒤 최대 HP 1/8씩 5턴이며, 피격이 아닌 자기 행동 뒤에만 들어갑니다.
- **지속 규칙**: 상태이상은 전투 사이(층 사이)에 이월되며 캠프·가디언 전 회복(`healTeam`)에서만 해제됩니다. 혼란만은 실게임 `Dt()`처럼 전투 시작 시 초기화됩니다.
- **데이터 보정**: `statusData.moves["tri-attack"]`을 실게임과 같이 `tri`(화상·마비·얼음 중 랜덤)·20%로 맞췄습니다. 전기 타입의 마비 면역은 공유 `statusData.immune`을 건드리지 않고 지하통로 판정에만 적용해 엘리트·레이드 엔진 결과는 그대로 두었습니다.
- **성능**: 상태이상기 후보는 `(공격자, 방어자)` 쌍당 1회 계산(테스트로 캐시 재사용 확인). 6개 테마 × 100회 × 5반복 기준 실행 시간 합계 579.9ms → 754.7ms(+30.1%)로, 늘어난 판정(행동 전후 처리·확률 굴림)만큼의 비용입니다.

### 6개 테마 기준 측정 (가디언 상위 3종 Lv100·랭크3, 테마당 100회×5반복)
| 테마 | v0.4.66 평균 층 | v0.4.67 평균 층 | 변화 | v0.4.66 | v0.4.67 |
|---|---:|---:|---:|---:|---:|
| flooded(침수) | 112.28 | 110.25 | −2.03 | 166.1ms | 175.3ms |
| volcanic(화산) | 105.35 | 105.71 | +0.36 | 103.5ms | 127.2ms |
| crystal(수정) | 112.89 | 112.53 | −0.36 | 84.8ms | 119.6ms |
| dark(어둠) | 109.09 | 110.09 | +1.00 | 71.1ms | 109.6ms |
| ancient(고대) | 110.45 | 108.25 | −2.20 | 56.1ms | 75.9ms |
| galleries(갱도) | 112.38 | 111.71 | −0.67 | 98.3ms | 147.1ms |
| 평균/합계 | 110.41 | 109.76 | −0.65 | 579.9ms | 754.7ms |

### 검증
- `node --check` — 변경된 확장 JS·유저스크립트 전부 통과.
- 테스트 **196/196 통과**: 신규 `test_underground_status.js` 29 + 기존 10종 167(`test_friend_patch.js` 20, `test_v0458_collect.js` 32, `test_v0460_fill.js` 16, `test_v0462_exclude_friend.js` 14, `test_v0463_daily_raid.js` 14, `test_v0464_shiny_and_modes.js` 20, `test_briefing_rotom.js` 23, `test_briefing_split_options.js` 12, `test_type_top5_site.js` 8, `test_v0466_megastone_active_badges.js` 8).
- 신규 테스트: `app.js` 상수 대조, 가디언별 상태이상기 목록(야느와르몽 도깨비불·화강돌 최면술·로즈레이드 맹독·무우마직 이상한빛 등), 30% 분기·확정 KO 억제·typeless 강제, STATUS_RESIST 누적, 수면/얼음/마비/혼란/화상·독 경계, 타입 면역(불꽃-화상, 독·강철-독, 얼음-얼음, 전기-마비), 쌍 캐시 1회 계산, 어둠 테마 60회 실전 발동 확인.
- `downloads/pokecatch-guide-extension.zip`(extension/ 275개 파일 + 최상위 폴더, 276엔트리, manifest 0.4.67) 재빌드·`zipfile.testzip` 통과.

### 설치 파일
- `pokecatch-guide-safari.user.js` — Safari 유저스크립트 (Userscripts / Stay)
- `pokecatch-guide-extension.zip` — Chrome 확장 (압축 해제 후 개발자 모드로 로드)

배포 페이지: https://lppresident.github.io/pokecatch-extension/

## 포케캐치 가이드 v0.4.66 · 헬가나이트 불가 장소 6곳 정정 + 진행표 배지 실제 출현 중에만 표시

실게임 `app.js`(v0.6.311, 빌드 `3d4b31f6fd`)의 야생 출현표와 1:1 대조해 메가스톤 야생 드롭 정보를 다시 감사했고, 진행표(지도) 배지는 **지금 실제로 출현 중(`live`)일 때만** 표시하도록 바꿨습니다.

### 변경 내용
- **헬가나이트 불가 장소 6곳 제거** — 성도 지하(`Sous-sol`)·라디오타워(실내, 시간 조건 없음), 성도 22번도로, 신오 트로피가든·212번도로(북쪽), 칼로스 프렌드사파리(`night: {228: 0}`, 헬가 없음)를 드롭 목록에서 뺐습니다(47→41행).
- **v0.4.63 오추가 3곳 정정** — v0.4.63에서 추가했던 성도 22번도로·신오 트로피가든·212번도로(북쪽)는 조건부 야생(`CONDITIONAL_WILD`)이 `HABITATS` 표가 없는 경로에만 적용돼 실제로는 출현하지 않아, 오추가였던 것으로 확인해 되돌렸습니다.
- **입치트나이트 문구 보정** — 프렌드사파리 밤 출현표(`303: 1`)에 맞춰 `시간 제한 없음 (프렌드사파리는 밤)`으로 표기했습니다. 마기라스나이트·입치트나이트의 프렌드사파리 밤 드롭은 유효함을 확인했습니다.
- **가이드 표 동기화** — 루트 `index.html`과 확장 `extension/guide/index.html`의 메가스톤 야생 드롭 표를 실게임 기준으로 맞췄습니다.
- **진행표(지도) 배지** — 활화르바 · 달콤한꿀 나무 · 로토무 배지를 지역 배지·챕터 행·선택 챕터 칩에 **지금 출현 중(`live`)일 때만** 표시하고, 비활성이면 라벨 없이 기본 게임 UI 그대로 둡니다. 「오늘 브리핑」 패널의 다음 출현 창·예보는 그대로 유지합니다.

### 검증
- `node --check` — 변경된 확장 JS·루트 JS·사용자스크립트 전부 통과.
- 테스트 10종 **167/167 통과**: `test_friend_patch.js` 20, `test_v0458_collect.js` 32, `test_v0460_fill.js` 16, `test_v0462_exclude_friend.js` 14, `test_v0463_daily_raid.js` 14, `test_v0464_shiny_and_modes.js` 20, `test_briefing_rotom.js` 23, `test_briefing_split_options.js` 12, `test_type_top5_site.js` 8, `test_v0466_megastone_active_badges.js` 8.
- `downloads/pokecatch-guide-extension.zip`(extension/ 275개 파일 + 최상위 폴더, 276엔트리, manifest 0.4.66) 재빌드·`zipfile.testzip` 통과.

### 설치 파일
- `pokecatch-guide-safari.user.js` — Safari 유저스크립트 (Userscripts / Stay)
- `pokecatch-guide-extension.zip` — Chrome 확장 (압축 해제 후 개발자 모드로 로드)

배포 페이지: https://lppresident.github.io/pokecatch-extension/

## 포케캐치 가이드 v0.4.65 · 오늘 브리핑 항목별 표시 분리 (활화르바·달콤한꿀 나무·로토무)

`게임 전체 표시 › 오늘 브리핑` 옵션을 **활화르바 / 달콤한꿀 나무 / 로토무** 독립 체크박스 3개로 분리해, 원하는 항목만 골라 게임 화면에 표시할 수 있게 했습니다.

### 변경 내용
- **항목별 체크박스** — 기존 단일 `오늘 브리핑` 토글을 `활화르바`(`dailyFieldLarvesta`) · `달콤한꿀 나무`(`dailyFieldHoney`) · `로토무`(`dailyFieldRotom`, 로토무 6종) 3개로 교체했습니다.
- **기존 설정 하위 호환** — 이전 단일 키(`pokecatch-guide.supplemental-info.dailyField`) 값은 새 항목 키가 아직 없을 때 그대로 이어받습니다. `true`면 3개 모두 켜짐, `false`면 3개 모두 꺼짐, 키가 없으면 이전과 같이 기본 꺼짐입니다. 한 항목을 직접 바꾸면 그 항목 키만 저장됩니다.
- **게임 내 표시** — 켠 항목만 「오늘 브리핑」 패널과 지도 배지(지역·챕터·선택 챕터 칩)에 표시됩니다. 3개 모두 끄면 패널과 배지를 완전히 숨깁니다. 로토무를 켜면 로토무 6종(기본 479 + 히트·워시·프로스트·스핀·커트)과 칼로스 황폐해진 호텔 배지가 기존 그대로 표시됩니다.
- **즉시 반영** — 옵션을 바꾸면 바로 다시 그리고, 켜진 항목이 하나도 없으면 감시를 중지합니다.

### 검증
- `node --check` — 변경된 확장 JS·루트 JS·사용자스크립트 전부 통과.
- 테스트 9종 **159/159 통과**: `test_friend_patch.js` 20, `test_v0458_collect.js` 32, `test_v0460_fill.js` 16, `test_v0462_exclude_friend.js` 14, `test_v0463_daily_raid.js` 14, `test_v0464_shiny_and_modes.js` 20, `test_briefing_rotom.js` 23, `test_briefing_split_options.js` 12, `test_type_top5_site.js` 8.
- `downloads/pokecatch-guide-extension.zip`(extension/ 275개 파일 + 최상위 폴더, 276엔트리, manifest 0.4.65) 재빌드·`zipfile.testzip` 통과.

### 설치 파일
- `pokecatch-guide-safari.user.js` — Safari 유저스크립트 (Userscripts / Stay)
- `pokecatch-guide-extension.zip` — Chrome 확장 (압축 해제 후 개발자 모드로 로드)

배포 페이지: https://lppresident.github.io/pokecatch-extension/

## 포케캐치 가이드 v0.4.64 · 오늘의 파밍 브리핑 로토무 6종 + 공략 게시판 게임 공식 패치노트

**오늘의 파밍 브리핑**에 **로토무 6종**(기본 + 히트·워시·프로스트·스핀·커트로토무) 정보를 추가했고, 공략 게시판에 본 게임 개발자 공식 패치노트(인게임 `CHANGELOG`, v0.6.311 기준 **130건**) 정리 카드를 넣었습니다.

### 변경 내용
- **로토무 6종 브리핑** — 게임 내 「오늘 브리핑」 패널과 지도 배지, 가이드 `#briefing` 카드·조건 표·7일 예상 창에 로토무 6종의 장소·조건·현재 가능 여부와 다음 창을 표시합니다.
  - 로토무 (479): 신오 포리스트배지 → **숲의 양옥집**, 밤. 정적 조우(밤 1회 확정·Lv.20) 후 숲의 양옥집 밤 야생(가중치 5) + **칼로스 사이킥배지 → 황폐해진 호텔 실내** 상시 야생(가중치 1).
  - 히트로토무: 227번도로, 화산재·쾌청. 워시로토무: 213번도로, 비·뇌우. 프로스트로토무: 217번도로, 밤+눈보라. 스핀로토무: 골짜기 발전소, 뇌우. 커트로토무: 자랑의 뒷마당, 오전·낮(08~20시). 모두 로토무 포획(`caught:[479]`)이 선행 조건이며 정적 조우 확률 25%·1회.
  - 날씨는 실게임과 같은 챕터 집계 기후를 `"ch<챕터>|<시각>"` 해시로 뽑고 신오 지역 가중치·번역·밤(20~08, 쾌청 제외) 필터를 거칩니다. 칼로스 리그 클리어 후 217번도로는 자연 눈보라 대신 메가눈설왕 레이드 시간에만 눈보라가 생기는 보정을 반영했습니다.
  - 세이브 상태(`save.adv.gifts`의 `rotom-tv`…`rotom-mow`, `save.dex[479]`, 칼로스 클리어)를 읽어 현재 조건·다음 창·퀘스트 완료 시 칼로스 황폐해진 호텔 행을 보여줍니다.
  - 한계: 정적 조우의 25%·1회는 방문마다 별도 추첨이라 예보는 "조건이 맞는 시간대"를 보여줍니다. 가이드 페이지(`briefing.js`)는 세이브를 모르므로 칼로스 클리어 전 기준으로 7일 창을 표시하고 문구로 변경을 안내합니다.
- **공략 게시판 — 게임 공식 업데이트 내역** — 루트 `index.html` `#guides` `.gb-posts` 맨 위에 `#guide-patch-notes` 카드를 추가했습니다. 출처는 게임 클라이언트 `app.js`(v0.6.311)의 `CHANGELOG`(게임 안 **설정 → 변경 기록** 원문)로, **130건 · 2026-10-10 ~ 2026-12-23**을 전수 확인해 한국어로 정리했습니다. 최신 3개 버전(v0.6.311·v0.6.31·v0.6.30)은 항목별 상세, 나머지 127건은 버전별 한 줄 요약입니다.

### 검증
- `node --check` — 변경된 확장 JS·루트 JS·사용자스크립트 전부 통과.
- 테스트 8종 **147/147 통과**: `test_friend_patch.js` 20, `test_v0458_collect.js` 32, `test_v0460_fill.js` 16, `test_v0462_exclude_friend.js` 14, `test_v0463_daily_raid.js` 14, `test_v0464_shiny_and_modes.js` 20, `test_briefing_rotom.js` 23, `test_type_top5_site.js` 8.
- `downloads/pokecatch-guide-extension.zip`(extension/ 275개 파일 + 최상위 폴더, 276엔트리, manifest 0.4.64) 재빌드·`zipfile.testzip` 통과.

### 설치 파일
- `pokecatch-guide-safari.user.js` — Safari 유저스크립트 (Userscripts / Stay)
- `pokecatch-guide-extension.zip` — Chrome 확장 (압축 해제 후 개발자 모드로 로드)

배포 페이지: https://lppresident.github.io/pokecatch-extension/

## 포케캐치 가이드 v0.4.63 · 오늘의 이로치 레이드 6슬롯 추천 + 이로치만 추천 · 모드별 UI 정리 · 메가스톤 가이드 대조

**오늘의 색이 다른 레이드(이로치 레이드)** 편성 추천을 실게임 **v0.6.311**(빌드 `3d4b31f6fd`) 기준으로 고쳤고, **이로치만 추천** 필터·모드별 불필요 UI 숨김·**메가스톤 드롭 가이드** 실게임 대조 수정을 함께 넣었습니다.

### 변경 내용
- **오늘의 이로치 레이드 6슬롯 추천·대여 매칭** — 편성 추천이 내 2 + 친구 대여 4 = **6슬롯**을 기준으로 계산합니다(`capture` 레이드는 기존 2슬롯 유지). 대여 후보를 4마리에서 자르지 않고 전부 보스에 맞춰 평가해, 호환 규칙(메가 1·전설 1·동시 출전 불가·중복 금지, 대여끼리 공존 허용) 안에서 최대 4마리 최적 조합을 고릅니다. 대여 몬의 `guideUid`를 유지해 `#evt-lend`·`#evt-pc` 양쪽에 추천 테두리가 뜨고, 이미 팀 자리에 선 추천 대여 몬에 `×`가 붙던 오표시를 없앴습니다.
  - 한계: 대여 가능 후보가 4마리 미만일 때 실게임이 자동으로 채우는 당일 NPC는 시뮬레이터가 알 수 없어 제외하고 계산합니다.
- **이로치만 추천(`shinyOnly`)** — 가이드 설정 → 추천 후보 제한에 `이로치만 추천` 체크박스를 추가했습니다. `localStorage`(`pokecatch-guide.simulation-filters`)에 저장되며 `랭크 I 이상만 추천`·`최소 레벨·종족값 제한`·`친구 대여 포켓몬 제외`와 독립적으로 조합됩니다.
  - 적용: 시뮬레이션 전 모드 후보 풀(`eligibleSimulationCandidates`), 일일 레이드 대여 후보(`lentMons`), 배틀타워 후보, 육성 비교, 내 보유 랭크 V 후보 풀(제외 수 표시), 전체 도감 가상 편성(이로치 불가 종 제외), 직접 편성 빈 자리 탐색. 후보가 0마리면 모드별 이로치 안내 문구를 보여줍니다.
  - 한계: 랭크 V 직접 편성에서 사용자가 직접 고정한 자리는 비이로치여도 유지하고, 모험 파밍 분석 탭의 대체 후보 비교에는 적용되지 않습니다.
- **모드별 불필요 UI 숨김** — 실게임 v0.6.311에서 친구 대여(`stepBorrow`·`lootBorrow`)를 쓰지 않는 모드·뷰에서 친구 대여 요약(`#friend-lend-summary`)과 `친구 제안 제외` 스위치를 숨깁니다: 배틀타워(`tower`), 모험 파밍(`farm`), 포록 보스(`bloc`), 사탕공장(`candy`), 아르세우스 월드보스(`worldBoss`), fete15 이벤트 레이드, 육성 비교(`growth`), 랭크 V 전망. 랭크 입력 라이브러리(`#rank-entry-library`)는 지하탐험·일일 레이드에서도 숨기고, 파밍에서는 빈 동작 버튼 묶음(`#sim-actions`)도 제거했습니다.
- **메가스톤 가이드 실게임 대조 수정** — 실게임 v0.6.311과 전수 대조해 아래를 고쳤습니다.
  - 헬가나이트: 조건부 야생 출현으로 **성도 22번도로, 신오 트로피가든·212번도로(북쪽)** 3곳 추가.
  - 야생 드롭 천장(pity): `STEP 0.005`, `FROM {1%:100, 1.5%:75, 3%:50}` — 100/75/50번째부터 +0.5%p, 297/271/243번째 100%.
  - 시간제 메가 레이드 천장: `{일반 from 30, +0.5%p}`·`{이로치 from 10, +1%p}` — 일반 223번째·이로치 106번째 100% (기존 +2%p/+10%p 표기를 정정).
  - 지도 스톤 천장: 35번째부터 +0.5%p, 232번째 100%. 지도 확률을 반올림 없이 소수 둘째 자리까지 표기하고 보정 확률을 함께 보여줍니다.
  - 지하 지존의 원석: 10번째 개봉부터 +2.5%p, 45번째 100%와 랭크 V·배틀타워·캥카·다부니·후딘 획득처를 `stoneSources` 데이터로 정리.
  - 날씨·시간 라벨을 실게임 기준으로 수정(아침 08~10, 낮 10~20, 밤 20~08), 지도 날씨 지역 가중치(`REGION_OFF`·`REGION_WEIGHTS`) 추가, 가이드 기준 버전 표기를 `v0.6.311 · build 3d4b31f6fd`로 갱신.

### 검증
- `node --check` — 변경된 확장 JS·사용자스크립트 전부 통과.
- 테스트 7종 **124/124 통과**: `test_friend_patch.js` 20, `test_v0458_collect.js` 32, `test_v0460_fill.js` 16, `test_v0462_exclude_friend.js` 14, `test_v0463_daily_raid.js` 14, `test_v0464_shiny_and_modes.js` 20, `test_type_top5_site.js` 8.
- `downloads/pokecatch-guide-extension.zip`(extension/ 275개 파일 + 최상위 폴더, 276엔트리, manifest 0.4.63) 재빌드·`zipfile.testzip` 통과.

### 설치 파일
- `pokecatch-guide-safari.user.js` — Safari 유저스크립트 (Userscripts / Stay)
- `pokecatch-guide-extension.zip` — Chrome 확장 (압축 해제 후 개발자 모드로 로드)

배포 페이지: https://lppresident.github.io/pokecatch-extension/

## 포케캐치 가이드 v0.4.62 · 친구 제안 제외 버튼 + 타입별 최강 딜러 TOP 5 공략

시뮬레이터 추천에서 **친구 대여 포켓몬을 빼고** 계산하는 **친구 제안 제외** 버튼을 추가했고, 배포 페이지 공략 모음에 실게임 **v0.6.311**(빌드 `3d4b31f6fd`) 데이터로 다시 계산한 **18개 타입별 최강 딜러 TOP 5** 공략 카드를 넣었습니다.

### 변경 내용
- **친구 제안 제외 버튼** — `#friend-lend-summary` 요약 옆에 `친구 제안 제외` / `친구 다시 포함` 버튼을 추가했습니다. 켜면 추천·시뮬레이션 후보에서 대여(친구) 개체를 빼고, 일반 포획 레이드의 `lentMons`도 빈 배열로 넘깁니다. 설정은 `localStorage`(`pokecatch-guide.exclude-friend-lend`)에 저장되며, 요약 문구가 `친구 대여 후보 · 제외 중 (전체 N마리)`로 바뀝니다.
- **가이드 설정 연동** — `추천 후보 제한`의 `친구 대여 포켓몬 제외` 체크박스와 버튼이 양쪽으로 동기화됩니다. `hasSimulationRestrictions()`·`matchesSimulationFilters()`·`eligibleSimulationCandidates()`·`simulationInputs()`(daily-raid `lentMons`)에 반영했습니다.
- **18개 타입별 최강 딜러 TOP 5 공략** — 공략 모음(`#guides`)에 새 랭킹 카드(`#guide-type-top5`)를 추가했습니다. 18타입 칩 필터·검색·포켓몬 아이콘(`pokemonIcons` 스프라이트)·1위 대비 점수 막대·6~8위 펼침·계산식 안내를 담았습니다.
  - 공식: `점수 = 유효위력 × (명중률/100) × 자속 1.5 × (물리 ? 공격 : 특수공격)`, Lv.100·랭크 0·포록/이로치 보정 없는 종족값 기준. 게임 `mainMove`(`Os`)와 같은 식입니다.
  - 게임 `SIGNATURE_POWER`·`MOVE_POWER_OVERRIDES`·`MULTI_HIT`(트리플악셀 20+40+60, 2~5회 기대 3.1타)·`ACC_CURVE [40,150,80]`·`learnAll`(진화 전 계승·메가 전용 추가기)·`MOVE_BLACKLIST`를 그대로 적용.
  - 원문 목록 90개 항목을 감사한 결과 위력·명중률·점수 계산은 모두 게임 데이터와 일치(57/90은 순위까지 그대로). 11개 타입을 정정했습니다: 누락된 폼(메가 뮤츠 X, 화이트·블랙큐레무, 메가 쁘사이저, 테오키스 (어택폼), 굴레를 벗어난 후파, 기라티나 (오리진폼), 볼트로스·랜드로스 (영물폼)) 반영, 아르세우스는 플레이트 폼 표기, 동점(공동 순위) 표시.
  - 특성이 없는 게임 구조상 게을킹의 무기력·메가 캥카의 부모덕 등은 반영되지 않으며, 속임수·사이코브레이크도 게임 계산 그대로(시전자 공격/특수 공격) 계산합니다.

### 검증
- `node --check` — 변경된 JS 전부 통과(`type-top5.js`, 사용자스크립트, 확장 JS).
- `tmp/pokecatch/test_v0462_exclude_friend.js`, `test_v0458_collect.js`, `test_v0460_fill.js`, `test_friend_patch.js` 재실행 및 버전 기대값 0.4.62 갱신.
- `tmp/pokecatch/audit_type_top5.js`(Node.js)로 v0.6.311 실번들에서 18타입 랭킹·90개 대조 재현.
- `downloads/pokecatch-guide-extension.zip`(extension/ 275개 파일 + 최상위 폴더, manifest 0.4.62) 재빌드·`zipfile.testzip` 통과.

### 설치 파일
- `pokecatch-guide-safari.user.js` — Safari 유저스크립트 (Userscripts / Stay)
- `pokecatch-guide-extension.zip` — Chrome 확장 (압축 해제 후 개발자 모드로 로드)

배포 페이지: https://lppresident.github.io/pokecatch-extension/

## 포케캐치 가이드 v0.4.61 · 영물폼 일반 포획 시뮬 수정 + 직접 편성 빈 자리 조합 탐색

**볼트로스 (영물폼)** 등 영물폼 3종의 **일반 포획** 시뮬레이터가 "시뮬레이션을 마치지 못했어요"로 멈추던 문제를 고쳤습니다. 또 **직접 편성**에서 일부 자리만 고정해 두고 나머지 자리를 자동으로 채워 여러 조합을 찾을 수 있습니다.

### 변경 내용
- **영물폼 존 규칙 추가** — 실게임 번들(v0.6.311)의 `Reflet du Miroir Sacré` 존 배율을 `normalZoneRules`에 넣었습니다: 토네로스 (영물폼) `64101` hp 7.7 · power 0.59 / 볼트로스 (영물폼) `64201` hp 9.22 · power 0.36 / 랜드로스 (영물폼) `64501` hp 10.73 · power 0.269. 이 세 존만 빠져 있어 일반 포획 계산이 `Missing normal zone rules`로 실패하던 문제입니다.
- **직접 편성 빈 자리 조합 탐색** — 직접 편성에서 1~5자리를 채우면 `빈 자리 조합 탐색 · N자리` 버튼이 나타납니다. 채운 자리는 고정하고 빈 자리만 전체 도감 후보(최종진화체·진화 불가·메가, 랭크 V · Lv.100 · 이로치 아님 · 포록 없음)로 채워 상위 8개 조합을 순위대로 보여줍니다. 각 카드의 `이 편성 불러오기`로 직접 편성 자리에 넣거나, `이 조합 제외하고 다시 찾기`로 자동 선택된 멤버만 제외하고 다른 조합을 이어서 탐색합니다.
- **성스러운불꽃(sacred-fire) 위력 160 복구** — 실게임 `SIGNATURE_POWER`가 기본 위력보다 먼저 적용되는 것을 확인해, v0.4.58에서 100으로 내렸던 위력을 160으로 되돌렸습니다.
- **대체 추천 펼쳐 보기** — 전체 도감·내 보유 랭크 V 추천 결과의 대체 추천을 접힌 `<details>` 없이 펼쳐서 표시합니다.

### 검증
- `normalZoneRules` 3종 추가 후 64201·64101·64501 일반 포획 계산 성공, 기존 정상 존(144) 결과 불변 확인.
- 신규 `test_v0460_fill.js` 16/16, `test_friend_patch.js` 20/20 통과. `node --check` 전 JS 파일 통과.
- Chrome 확장 소스(`extension/`)·Safari 유저스크립트·확장 ZIP 동일 패치 반영·재빌드 확인.

### 설치 파일
- `pokecatch-guide-safari.user.js` — Safari 유저스크립트 (Userscripts / Stay)
- `pokecatch-guide-extension.zip` — Chrome 확장 (압축 해제 후 개발자 모드로 로드)

배포 페이지: https://lppresident.github.io/pokecatch-extension/

## 포케캐치 가이드 v0.4.59 · 친구 대여 목록 접이식 정리

시뮬레이터의 **친구 대여 후보** 목록이 길어 화면을 많이 차지하던 문제를 고쳤습니다. 이제 **접힌 한 줄 요약**으로 먼저 보이고, 누르면 상세 목록이 펼쳐집니다.

### 변경 내용
- **접이식 대여 목록** — `#friend-lend-summary`의 목록을 브라우저 기본 `<details>`로 감싸 기본 상태를 **접힘**으로 바꿨습니다. 크롬 확장 팝업과 Safari 유저스크립트 모두 같은 동작입니다.
- **한 줄 요약(`<summary>`)** — `친구 대여 후보 · 사용 가능 N / 전체 M마리 · 전리품 +3%`처럼 현재 모드 기준 사용 가능한 마릿수와 최대 우정 전리품 보너스(+3/6/10/15%)를 표시합니다.
- **펼침 상태 유지** — 사용자가 펼치거나 접은 상태를 기억해 `render()`가 다시 그려져도 접히거나 풀리지 않습니다.
- **빈 목록 안내** — 수집된 대여 목록이 없을 때는 빈 접이식 상자 대신 기존 안내 문구(`게임에서 '친구가 빌려준 포켓몬' 탭을 한 번 열면 전체 목록이 자동 반영돼요.`)만 표시합니다.
- **스타일** — 기존 다크 테마에 맞춰 포인터 커서, 접힘/펼침 화살표(`▸`/`▾`), 여백을 정리했습니다.
- **친구 대여 탭 추천 테두리** — 게임의 **친구가 빌려준 포켓몬** 탭(`#evt-lend`)에서도 추천된 대여 포켓몬에 내 PC 탭과 같은 추천 테두리(`outline 2px #e9b94f`)와 순번 배지가 표시됩니다. 저장된 `f:<friendUid>:<monUid>` uid가 같으면 바로 맞추고, uid가 다르면 친구(`friendUid`/이름)와 종·이로치가 일치하는 타일을 찾습니다.

### 검증
- 수정한 JS 파일 `node --check` 통과.
- `tmp/pokecatch/test_v0458_collect.js` 갱신·재실행 — 기본 접힘, 요약 문구, 펼침 후 재렌더 시 상태 유지, 빈 목록 안내, 친구 대여 탭 추천 테두리(uid·친구+종 매칭, 해제), 버전 0.4.59를 확인합니다.
- 라이브 게임·다른 사용자·`.github/workflows/`는 건드리지 않았습니다.

### 설치 파일
- `pokecatch-guide-safari.user.js` — Safari 유저스크립트 (Userscripts / Stay)
- `pokecatch-guide-extension.zip` — Chrome 확장 (압축 해제 후 개발자 모드로 로드)

배포 페이지: https://lppresident.github.io/pokecatch-extension/
