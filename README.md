# 포케캐치 가이드 (Poke'Catch Guide)

포케캐치 온라인(`pokecatch-online.app`)에서 편성 추천·미등록 도감·이로치 교환 경로·시뮬레이터를 제공하는 **사파리 유저스크립트**와 **크롬 확장**의 배포 저장소입니다.

| 항목 | 주소 |
| --- | --- |
| 배포 페이지 (GitHub Pages) | https://lppresident.github.io/pokecatch-extension/ |
| 사파리 유저스크립트 (최신) | https://lppresident.github.io/pokecatch-extension/downloads/pokecatch-guide-safari.user.js |
| 크롬 확장 ZIP (최신) | https://lppresident.github.io/pokecatch-extension/downloads/pokecatch-guide-extension.zip |
| 버전 확인 JSON (확장) | https://lppresident.github.io/pokecatch-extension/downloads/extension-version.json |
| 사이트 버전 JSON | https://lppresident.github.io/pokecatch-extension/site-version.json |
| Releases (버전별 백업) | https://github.com/lppresident/pokecatch-extension/releases |

GitHub Pages는 저장소의 Pages 설정에 따라 배포됩니다. PR에서 회귀 테스트와 설치 파일 검증을 실행합니다.

## 저장소 구조

```
.
├── index.html                         # 배포 페이지 — 원본 포케캐치 가이드 사이트 전체를 이관한 페이지 (v0.5.25 반영)
├── briefing/ locations/ mega-tiers/ rankings/ guides/ download/
│                                      # 탭별 딥링크 스텁 — 각 폴더의 index.html이 루트의 ../#<해시>로 보낸다(경로 주소)
├── style.css / location-search.css / pokemon-icons.css / guide-board.css
├── type-top5.css / type-top5.js       # 공략 모음 · 18개 타입별 최강 딜러 TOP 5 카드
├── type-stat-top5.css / type-stat-top5.js / type-stat-top5-data.json  # 공략 모음 · 18타입 종합 스텟 TOP 5 (화력+내구 가중치, 432카드 JSON 동적 렌더링, 생성 스크립트 scripts/audit_type_stat_top5_v06354.js)
├── site-improvements.css / site-improvements.js  # GitHub Pages 이관용 보완 (버전 배지·다운로드 카드·모바일 메뉴 등)
├── site-version.json                  # 사이트 버전 {"version":"YYYY.MM.DD"} — 사이트 코드가 바뀔 때만 올림 (확장 버전과 별개)
├── content/guide-board.json           # 공략 게시판 카드(패치 카드·공략 카드) — 사이트가 열 때 fetch로 읽어 렌더 (콘텐츠 추가 시 여기만 수정)
├── guide-content.js                   # 공략 게시판 콘텐츠 런타임 로더 (content/guide-board.json → .gb-posts 렌더 · 실패 안내 · 재시도)
├── data.js, app.js, navigation.js, briefing.js, location-index.js, location-search.js,
│   pokemon-icon-data.js, pokemon-icons.js, guide-art.js, guide-icons.js,
│   daily-field-data.js, daily-field.js, guide-board.js, visit.js
├── assets/                            # 가이드 이미지 (메가 스프라이트·아이템 아이콘·공략 원본 이미지·포켓몬 아이콘 시트)
├── downloads/
│   ├── pokecatch-guide-safari.user.js # 사파리 유저스크립트 최신본 (항상 이 파일명 유지)
│   ├── pokecatch-guide-extension.zip  # 크롬 확장 빌드 최신본 (manifest.json은 압축 안 최상위 폴더 안)
│   ├── extension-version.json         # 확장 업데이트 확인용 {"version":"x.y.z"}
│   ├── friend-emojis.json             # 친구 이모지 이스터에그 {"아이디#태그":"이모지"} — 한 줄 추가로 서버 반영
│   └── versions/<버전>/               # 이전 버전 보관본 (사이트의 "이전 버전 다운로드" 링크용)
├── extension/                         # 크롬 확장 압축 해제 소스 (ZIP과 바이트 단위 동일)
├── .github/workflows/verify.yml       # PR 자동 검증
├── tests/ 및 scripts/                 # 회귀 테스트·패키지 빌드/검증
└── README.md
```

## 버전 규칙 — 확장·사이트·콘텐츠 분리 (2026-12-30)

버전은 세 가지로 나뉘고, **바꾼 것에 해당하는 버전만** 올린다.

| 바꾼 것 | 올릴 버전 | 할 일 |
| --- | --- | --- |
| **공략·패치노트 콘텐츠만 추가** | 없음 | `content/guide-board.json`만 수정한다. 버전 범프·확장 재빌드·사이트 코드 변경 없음. |
| **사이트 코드 변경** (index.html 마크·CSS·사이트 JS) | 사이트 버전만 | `site-version.json`과 `index.html` 푸터의 `[data-site-version]` 배지를 오늘 날짜(`YYYY.MM.DD`)로 올린다. 확장 버전은 그대로 둔다. |
| **확장 코드 변경** (extension/ 소스·Safari 유저스크립트·ZIP) | 확장 버전만 | `extension/manifest.json` · `downloads/extension-version.json` · Safari `@version` · `index.html`의 **확장 다운로드 표기**(`nav-ver`·`version-badge`·`dl-ver`·`dl-meta`·유저스크립트 버전)를 올리고 ZIP을 재빌드한다. 사이트 버전은 그대로 둔다. |

- 정말 한 변경에서 사이트와 확장을 함께 고칠 때만 두 버전을 같이 올린다.
- `index.html`의 확장 다운로드 표기는 **확장 버전**을 보여 주고, 푸터의 `사이트 v….` 배지가 **사이트 버전**이다. 둘은 같을 필요가 없다.
- `python3 scripts/verify-release.py`는 확장 버전 묶음(manifest·extension-version.json·Safari `@version`·ZIP·index.html 확장 다운로드 표기)과 사이트 버전(`site-version.json` == 푸터 배지)을 따로 검사한다.
- `scripts/archive-release.sh`(main push 뒤 GitHub Releases 보관)는 확장 설치 파일(ZIP·Safari 유저스크립트)이 그대로면 새 릴리즈를 만들지 않고 끝난다. 확장 설치 파일을 바꾸고 버전을 안 올리면 실패한다.

### 공략·패치노트 콘텐츠 추가하기 (버전 범프 없음)

1. `content/guide-board.json`의 `cards` 배열을 고친다.
   - 카드 한 장 = `{ "id": "guide-…", "category": "ranking|underground|tower|training|patch", "html": "<details …>…</details>" }`.
   - **새 공략 카드**는 최신순이 되도록 `#guide-update-notes`와 그 패치 카드들 **뒤**(첫 공략 카드 앞)에 넣는다.
   - **새 패치 카드**는 `"parent": "guide-update-notes"`를 붙여 `#guide-update-notes` 항목 바로 뒤(맨 위)에 넣는다. 부모 html의 `<!--guide-children-->` 자리에 렌더된다.
   - `#guide-update-notes` 요약의 "패치 카드 N건 · vX까지"와 `updatedAt`도 그 카드 html 안에서 함께 고친다.
2. `python3 scripts/verify-release.py`(JSON 스키마·카드 id 중복·index.html에 카드 마크업이 남지 않았는지 검사)와 `node --test tests/*.test.cjs`를 돌린다.
3. 커밋·푸시·머지하면 끝. 버전·ZIP·Safari 스크립트는 건드리지 않는다.

- 사이트는 열 때 `content/guide-board.json`을 `fetch(…, {cache: "no-cache"})`로 읽어 렌더한다 — 캐시돼도 서버에 재검증(ETag)을 보내 새 콘텐츠가 바로 보인다.
- fetch 실패(오프라인·로컬 `file://`)에서는 게시판에 안내와 **다시 불러오기** 버튼이 나온다.

## 탭별 딥링크 주소 (2026-12-30)

상단 탭 6개는 기존 해시 주소(`#briefing` 등)와 함께 **경로 주소**로도 바로 열 수 있습니다. GitHub Pages는 정적 호스팅이라 서버 라우팅이 없으므로, 각 슬러그 폴더의 `index.html`은 루트 페이지의 해당 해시로 보내는 얇은 스텁입니다.

| 탭 | 경로 주소(공유용) | 기존 해시 주소 | 스텁 폴더 |
| --- | --- | --- | --- |
| 오늘 브리핑 | https://lppresident.github.io/pokecatch-extension/briefing/ | `#briefing` | `briefing/index.html` |
| 맵·포켓몬 찾기 | https://lppresident.github.io/pokecatch-extension/locations/ | `#locations` | `locations/index.html` |
| 메가·전설 | https://lppresident.github.io/pokecatch-extension/mega-tiers/ | `#mega-tiers` | `mega-tiers/index.html` |
| 18타입 랭킹 | https://lppresident.github.io/pokecatch-extension/rankings/ | `#type-rankings` | `rankings/index.html` |
| 공략 게시판 | https://lppresident.github.io/pokecatch-extension/guides/ | `#guides` | `guides/index.html` |
| 확장 다운로드 | https://lppresident.github.io/pokecatch-extension/download/ | `#extension` | `download/index.html` |

- 스텁 `index.html`은 `location.replace("../" + location.search + "#<해시>")` 스크립트(쿼리스트링 보존), `<noscript>` 안의 `<meta http-equiv="refresh">`, 본문 링크 폴백을 함께 둡니다. 모든 경로는 상대경로(`../`)라 하위 경로·로컬에서 열어도 루트 페이지를 가리킵니다.
- 루트 `index.html`·해시 라우팅(`navigation.js`)은 그대로 동작합니다. 해시 없는 루트는 예전처럼 오늘 브리핑(`#briefing`)을 보여 주며, 주소창에는 `history.replaceState`로 `#briefing`만 남깁니다(뒤로 가기 기록은 늘리지 않음).
- 각 탭 섹션 헤더 오른쪽의 **링크 복사** 버튼(`navigation.js`가 붙이며 `index.html` 마크업에는 없음 · `.section-link-copy` in `site-improvements.css`)은 그 탭의 경로 주소를 복사합니다. 클립보드가 막혀 있으면 예전 복사(`execCommand`) 방식을 거치고, 그래도 안 되면 주소를 프롬프트로 띄웁니다.
- 슬러그 표는 `navigation.js`의 `tabDeepLinks` 하나에만 두고, 회귀 테스트(`tests/site-tab-deeplink-urls.test.cjs`)가 스텁·해시·슬러그가 서로 같은지 검사합니다. `download/`는 확장 프로그램 소스 폴더(`extension/`)·다운로드 폴더(`downloads/`)와 겹치지 않도록 고른 슬러그입니다. 슬러그 폴더에는 `index.html`만 두며 확장 ZIP 구성에는 들어가지 않습니다.

## 가상 편성 탐색 풀 UX·Lv.100 가정 (v0.5.7)
- 가상 편성이 **0/6(전체 비움)**이어도 하단에 `이 풀에서 전체 팀 찾기 · <풀>` 버튼이 보이고, 누르면 고른 후보 풀에서 전체 팀을 탐색합니다(6/6은 `이 풀에서 팀 다시 찾기` 그대로).
- **`내 보유 V · Lv.100`** 풀은 보유(비대여) 개체를 **Lv.100 · 랭크 V**로 가정합니다. 빈 자리 조합 탐색·전체 팀 탐색과 워커(`elite-rank-five`) 모두 같은 규칙이며, 대여 개체는 실제 랭크·레벨을 유지합니다.
- `탐색 후보 풀` 라디오 그룹을 하단에서 상단 `탐색 옵션 · 후보 풀 · 가정` 접기 안(`이로치 가정`·`공격형 포록` 옆)으로 옮겼습니다. 하단에는 액션 버튼과 상태·진행률·결과만 남겼습니다.
- 예전 v0.4.118 가상 편성 초안을 복원할 때 뜨던 안내 문구를 제거했습니다(복원 동작은 유지).
- 회귀 테스트 `tests/v057-lineup-pool-ux.test.cjs` 추가(6건).

## 키우미집 교체 대상 빨간 테두리 (v0.5.6)
- 게임 키우미집 화면에서 교체로 빠지는 현재 입소 개체에 빨간 테두리를 표시합니다(금색 = 입소 추천, 빨간색 = 교체 대상). 읽기 전용이며 게임 상태를 바꾸지 않습니다.

## 게임 v0.6.354 반영 — 보스의 분노 수정·엘리트 전설·메가 공격력 조정 (v0.5.5)
- 게임 v0.6.354(빌드 `94ea9c5723`, `app.a1d85fb417.js`)·v0.6.353 번들 대조: POKEDEX·EVOLUTIONS·MOVES·BASE_EXP·TYPES·KALOS·FORMS·STATUS는 **직전과 동일**, `CONFIG`에는 `ELITE.CHROMA.STAT: 0.15` 1건 추가.
- **보스의 분노**: 기절한 포켓몬까지 세던 출전 팀 수(`brought`) 기준을 없애고, 매 타격마다 `TEAM_SIZE / max(1, min(TEAM_SIZE, 생존 아군 수))`만큼 오르도록 `elite-battle.js`를 변경했습니다(6마리 생존 +1, 1마리 생존 +6).
- **전투 배율**: `simulationData.knobs` 60종 공격력 배율(HP 그대로), `shinyEliteKnobs` 71종 전체(칼로스 716~721·72001 7종 추가), `timedMegaRaids` 4종(메가야도란 0.60→0.56 · 메가피죤투 0.896→0.82 · 메가파비코리 0.82→0.755 · 메가루카리오 0.42→0.40)을 v0.6.354 번들 값으로 갱신했습니다.
- **색이 다른 엘리트 보스 보정**: `S.chroma` 정적 조우에 `sb = ELITE.CHROMA.STAT × 100 = 15`(%)가 적용되도록 `simulation-worker.js` 보스 생성의 `shinyBonus`를 0.15로 올렸습니다(기본 10% → 15%).
- 공식 변경 기록 **144건**(`notes/ko.json` 20 + `notes/ko-old.json` 124, 2026-10-10 ~ 2026-12-29): 챕터 날씨 48시간 이후 표시·낮·밤 필터, 지하통로 결과 동굴 배경, 무지개배지 색, 로그인 거부 안내, 복귀 포획 배너·색이 다른 전설 실제 색, 친구 대여 종료, 트레이너 카드 색이 다른 종 수, 모바일·태블릿 탭 잘림.
- 공략 게시판: `#guide-patch-06354` 카드를 `#guide-update-notes` 맨 위에 추가(패치 카드 20건), `#guide-patch-06354`·`#guide-patch-06353`·`#guide-patch-06352` 최신 3개 상세, v0.6.351은 한 줄 요약으로 이동, `#guide-patch-06354`는 핵심 요약 박스+카테고리별 불릿으로 정리.
- 교환 데이터 `shiny-trade-data.js`(Safari 사본 2곳 포함) 빌드 표기만 `v0.6.354 (build 94ea9c5723)`으로 갱신. 회귀 테스트 `tests/v06354-guide-patch.test.cjs` 추가, 기존 고정시드·골든 4건 갱신. 자세한 대조표: [docs/v06354-bundle-diff.md](docs/v06354-bundle-diff.md)

## 전체 UI·시뮬레이터 정리 — 6탭·보스 분석·가상 편성 통합·지하통로 컴팩트화 (v0.5.0)
- 헤더를 **포케캐치 가이드 [사이트 ↗] [⚙] [접기]**로 단순화하고 **6개 동등 최상위 탭([현재 화면][보스 분석][내 도감][교환][전설 기록][재화 실측])**으로 재구성했습니다. 보스 분석은 독립 상태(`simSettings.bossAnalysis`)로 종류·대상·상대 단계를 어느 탭에서나 보존합니다.
- Dev 검수 후 보스 단계 기억, 직접 검색·선택, 도감 희귀도 복수 선택·6열 카드, 교환 계산 방식 통합, Safari 보상 미리보기·헤더 개선을 반영했습니다.
- `sim-policy.js`: 자동 추천 후보를 실제 보유 랭크 I 이상으로 고정(현재팀·직접 고정 슬롯·전체 도감 가상 V 탐색 예외). 랭크 0과 랭크 미확인을 구분 표기하고 부족 안내를 제공합니다.
- `sim-settings.js`: `pokecatch-guide.sim-settings.v2` 스키마와 1회 마이그레이션(일반 검증 100~500 기본 500, 직접 편성 검증 500~20,000 기본 20,000, 모험 분석 검증량, 친구 대여 포함, 브라우저 알림, 버전·디버그). 구버전 저장 키는 삭제하지 않습니다.
- 가상 편성 편집기(`rank-five-panel.js`) 통합: 추천팀/현재팀/부분팀/대체/저장 엔트리 카드에서 열고, 원본 스냅샷과 가상 override를 분리, 개별 랭크·전원 V·원본 복원·다른 팀 찾기(내 보유 V / 전체 도감 V)·자리 비우기/제외하고 대체 추천·빈 자리 조합 탐색·엔트리 v2 저장(v1 보존)을 제공합니다.
- 지하통로: v0.4.118 개편을 유지하며 기본 원석 표에서 조금 드묾 열만 숨기고 `▸ 전체 원석 상세 (조금 드묾 포함)`에 모두 표시합니다. 전체 소요 시간은 미검증 안내로 남기고 예상 채굴을 유지합니다.
- 제거: 육성 효과 비교(`sim-view-growth`, `farm-grow` — 랭크업 중 대체 편성은 유지), Lv.100 가정(`sim-level-basis`), 일반 후보 필터(`simulation-candidate-settings`), 상시 가상 편성 탭.
- Safari 유저스크립트 내장 사본·CSS·마크업 동기화, Chrome ZIP 재빌드, v0.5.0 테스트 추가.

## 지하통로 시뮬레이터 개편 — 현재 편성·전용 계산·공통 결과 카드 (v0.4.118)
- 지하통로 시뮬레이터 상단에 **[현재 편성] [팀 추천]** 두 탭을 추가했습니다. 첫 방문에 읽을 수 있는 편성이 있으면 현재 편성을 기본으로 하며, 첫 진입에서만 완성된 팀을 자동 계산하고 이후에는 다시 계산 버튼으로 실행합니다.
- `roster.js`가 `currentExpedition` 스냅샷(갱도별 테마·탐험 중 여부·UID 순서·전투 정보·스냅샷 키)을 만듭니다. 탐험 중 팀은 `occupied.slots`의 `team`(순서 있는 UID 배열)을 우선 사용하고 없으면 `mons` 순서를 쓰며, `slot.res`·도달층·미리보기 기록은 계산에 쓰지 않습니다. 0~2마리는 n/3, 중복·초과·누락·알 수 없는 테마·프로필 없음은 해당 행만 오류로 표시합니다.
- `simulation-worker.js`에 독립 `expedition-current` 요청을 추가했습니다. `slotTeamsTask.currentTeams`의 측정 로직을 공유 함수로 분리해 `fighter`+`undergroundRoute(1층)`+`expeditionCachedSampleTask`를 그대로 재사용하며, 기본 100회·시드 0으로 모든 갱도의 기본 결과를 먼저 보낸 뒤 순서 검증을 수행합니다. 순서 검증은 6 순열×24 탐색 시드로 대안 1개를 고르고, 기본 계산과 겹치지 않는 두 시드 구간에서 각 100회 짝지어 비교해 두 구간 모두 1.0층 이상일 때만 노출합니다.
- 팀 추천의 모든 모드(현재 빈자리·오늘 전체·테마 최고·제외 점검·가상 편성·레이드 고려·테마별 최고)가 공통 카드 렌더러를 사용합니다. 같은 조건의 현재 결과가 있을 때만 “현재 x → 추천 y (+z층)”를 표시하고, 원석/보상표·동일 종 교체 비교·탐험 일지·세부 통계는 상세 펼침에 보존합니다. 고급 설정(검증 횟수·배정 기준)은 접었습니다.
- 반응형: 320px에서 스프라이트 28px 유지, 수치 1자리 고정·줄바꿈 방지, 상태를 글자로 표시, 결과 영역 가로 스크롤 제거. 설계서의 예시값(100회·24시드·1.0층 두 구간)은 제안값을 그대로 사용했습니다.
- 지존의 원석 기댓값 추가 (요청사항): 원석 기댓값 표에 **지존** 열을 추가했습니다(`출발 | 조금 드묾 | 드묾 | 전설 | 지존 | 예상 채굴`). 게임 v0.6.354 번들 기준 150층 미만 0·150~199층 0.1·200층 이상 0.3, 게임이 `Mega.open()`일 때만 드롭 풀에 넣는 필터를 그대로 반영했고, 대여 전리품 보너스는 게임 정산대로 원석 수량에 곱하지 않습니다.
- Safari 유저스크립트 내장 사본·CSS·마크업 동기화, Chrome ZIP 재빌드, `tests/v04118-underground-current.test.cjs`·`tests/v04118-supreme-geode-loot.test.cjs` 추가.

## 게임 v0.6.353 반영·배틀타워 폼 가이드 (v0.4.117)
- 게임 v0.6.353(빌드 `fcec65bbe0`, `app.a8d6877e98.js`)·v0.6.352 번들 대조: 데이터 스냅샷 9종(POKEDEX·EVOLUTIONS·MOVES·BASE_EXP·TYPES·KALOS·CONFIG·FORMS·STATUS)이 v0.6.351과 **완전 동일**(deep diff 0건), CSS 클래스 집합도 동일(2,752개) → **확장 데이터·시뮬레이터·DOM 셀렉터 영향 없음**, 18타입 TOP 5 변동 없음.
- 공식 변경 기록 143건(`notes/ko.json` 20 + `notes/ko-old.json` 123, 2026-10-10 ~ 2026-12-28) — 직전 141건에서 2건 추가(`v0.6.353`, `v0.6.352`).
- 게임 변경: X 브라우저 저장 경고·Discord 이어하기 안내·X에서 Google 로그인 불가 안내, 버그 신고 Discord 채널 링크 변경, 트레이너 카드 남는 면 접기·가로 모드 초상 미리보기, 친구 우정 게이지 공식(`D/다음×100`), 교환 위시리스트 배지에서 오늘 교환을 마친 희귀도 이로치 제외, 지하통로 타입 축소를 `:lang(ja)`로 한정, PC 팀 선택 타일 최대 72→66.
- 공략 게시판: `#guide-patch-06353`·`#guide-patch-06352` 카드를 `#guide-update-notes` 맨 위에 추가(패치 카드 19건), `#guide-patch-notes` 143건·v0.6.353 기준 갱신(v0.6.35·v0.6.342는 한 줄 요약으로 이동), InsomniacPillow `BATTLE TOWER FORMS GUIDE`를 인포그래픽 카드 `#guide-battle-tower-forms`로 한국어화(`assets/guide-1229/battle-tower-forms.webp`), `#sources`에 출처 카드 추가.
- 교환 데이터 `shiny-trade-data.js`(Safari 사본 2곳 포함) 빌드 표기만 `v0.6.353 (build fcec65bbe0)`으로 갱신. 회귀 테스트 `tests/v06353-guide-patch.test.cjs` 추가, 전체 통과. 자세한 대조표: [docs/v06353-bundle-diff.md](docs/v06353-bundle-diff.md)
- 같은 v0.4.117 후속 수정(사이트 전용, 확장 바이너리 동일): `guide-board.css` 중첩 그리드 가드(`min-width:0`/`max-width:100%`, `.gb-table` 내부 스크롤)로 모바일 업데이트 카드 가로 넘침 차단, `#guide-battle-tower-forms`를 `#guide-update-notes` 바로 아래 공략 카드 1번으로 이동, 로토무 5폼(`assets/pokemon-icons/rotom-*.png`)·게노세크트 드라이브 4종(`genesect-*.png`) 폼 스프라이트를 `pokemon-icon-data.js`의 `sprites` 맵으로 연결.

## 게임 v0.6.351 반영 — 제작자 한마디 창·교환 수요별 정리·친구 3시간 새로고침 (공략 카드) (v0.4.109)
- 게임 v0.6.351(빌드 `ab134b0fa7`, `app.a01ad7ce1a.js`) 번들 대조: 데이터 스냅샷(POKEDEX·EVOLUTIONS·MOVES·BASE_EXP·TYPES·KALOS·FORMS·STATUS)이 v0.6.35와 같고, `CONFIG`도 `DEV_WORD.ALL_BEFORE = Date.UTC(2026, 11, 29)` 한 항목만 추가됐습니다 → **확장 데이터·시뮬레이터·DOM 셀렉터 영향 없음**, 18타입 TOP 5 변동 없음.
- 공식 변경 기록 141건(`notes/ko.json` 20 + `notes/ko-old.json` 121, 2026-10-10 ~ 2026-12-28) — 직전 140건에서 1건 추가(`🐛 v0.6.351 · 버그 수정`).
- 게임 변경: 제작자 한마디 1회 팝업, 교환 후보 목록 수요별 구분·즐겨찾기 맨 아래·제안 3건 최대 안내, 친구 목록 3시간 새로고침과 남은 시간, 레이드 대여 합류(`Raids.lentJoin`)·`rl-…` uid, 이로치 알 `neverShiny` 규칙, 챕터 메가 레이드 복귀, 도감 빈 지방 숨김, 팀 선택·검색·시작 층·PC 순서·실루엣 수정.
- 공략 게시판 `#guide-patch-06351` 추가(`#guide-update-notes` 맨 위), `#guide-patch-notes` 141건·v0.6.351 기준 갱신(v0.6.341 상세는 한 줄 요약으로 이동), `shiny-trade-data.js` 빌드 표기 `ab134b0fa7`.
- 회귀 테스트 `tests/v06351-guide-patch.test.cjs` 5개 추가(총 186개). 자세한 대조표: [docs/v06351-bundle-diff.md](docs/v06351-bundle-diff.md)

## 인라인 계산 바 제거 — 게임 화면 DOM 섞임 수정·Safari 계산기 동기화 (v0.4.106)
- 게임 화면(엘리트 모드·전설 구역·엘리트 리그·지하통로·레이드·팀 선택창)에 끼워 넣던 인라인 ‘현재 레벨 · 100회 · 계산 시작’ 바(`data-pkc-calc-action`)를 전 화면에서 제거했습니다. 게임 `t.UI.morph`가 자식 노드를 인덱스로 짝지어 제자리 변형하며 공용 `action` DIV를 챕터 `div.ttl-t`로 바꿔 테오키스/레지아이스 상세·팀 선택창 빈 슬롯에 이전 챕터 제목(`웅·바위·스톤배지` 등)이 섞이던 문제의 원인을 없앴습니다.
- 추천 요약(`details[data-pkc-calc-summary]`)은 헤더 행(`.ttl / .evt-ttl / .map-head`) 바깥에 배치하고, 게임 morph가 노드를 제자리 변형했는지 확인하는 무결성 가드(소유 확인 후 재생성)를 추가해 그대로 표시됩니다. 사이드패널/팝업 수동 시뮬레이터, 팀 선택창 추천 카드·배지(`recommendation-hints.js`), 지하통로 가방 미리보기는 유지됩니다.
- `extension/in-game-calculator.js`의 공용 코어 `pkcInGameCalculator({doc, readScreen})`를 `downloads/pokecatch-guide-safari.user.js`의 `mountInlineCalculator()`에 바이트 동일로 내장(`@version 0.4.106`), Chrome ZIP 재빌드.
- 회귀 테스트 `tests/v04104-remove-inline-calc-bar.test.cjs`(+ `tests/helpers/mini-dom.cjs`) 추가: Safari ↔ Chrome 코어 동기화·인라인 바 잔존 0, 실제 `t.UI.morph`로 55회×5화면 반복 전환(Chrome·Safari)에서 `div.ttl-t` 잔류 0·액션 바 삽입 0·요약 정상 표시·게임 DOM 무-확장 대조 동일, compact 템플릿 `<details>` 충돌 가드.

## v0.4.105 · 지하탐험 추천·테마 점검·시뮬레이터 비교 개선

- 지하탐험 추천은 현재 빈자리·오늘 전체·테마별 최고층·테마 제외 점검을 중심으로 정리하고, 가상 배정과 레이드 종료를 고려한 계획은 고급 메뉴에서 유지합니다. 원석 파밍 전용 목표는 추가하지 않습니다.
- 제외 점검은 실제 오늘 남은 횟수와 갱도 기준으로 예상 출발 횟수·합계 도달층을 비교합니다. 추천 후보는 출발 가능성과 합계를 함께 고려합니다.
- 보상표에 출발층별 예상 채굴 시간을 추가합니다. 1층 출발 전투 표본을 바탕으로 실제 표본의 생존 수와 게임 바위 채굴 시간 공식을 적용합니다. 전투·이동 시간은 포함하지 않습니다.
- 탐험 일지의 최고·최근 기록과 해당 개체들의 현재 출전 가능 여부를 표시하며, 이미 출전 중인 개체는 추천 표시에서 제외합니다.
- 정밀 추천에서 자동 교대가 꺼졌을 때 대표 팀의 순서 대안을 검증합니다. 서로 다른 24회 표본 두 묶음에서 각각 평균 1층 이상 개선된 경우만 대안으로 표시하며 직접 편성이나 추천 기존 순서를 자동으로 바꾸지 않습니다.
- 팀 비교 결과의 표본 수, 대여 이로치 보정 추정 여부를 명확히 표시하고 Safari에서 탐색·검증 도중 UI가 갱신·취소될 수 있도록 계산을 나눕니다.
- 계산기와 게임 제목 줄을 분리하고, 추천 배지가 랭크·레벨을 덮지 않도록 조정합니다. Chrome·Safari에서 활성 VGrid 변경을 감시합니다.
- 성스러운불꽃의 실제 명중률 80%, 파괴광선·기가임팩트의 유효 위력 90/명중률 90.909%를 계산과 추천에 반영합니다. 현재 라이브에서 동작하지 않는 교환 브리지 소비 경로를 정리합니다.
- Safari에서 설치 버전과 새 버전을 확인하며, 새 버전 또는 버전 조회 실패 시 공식 유저스크립트 링크로 직접 이동할 수 있습니다. 조회는 시작 시 및 수동 확인 시에만 수행합니다.

## 공략 게시판 8종 인포그래픽 리디자인 — 색·티어표·테마 카드·배지·스프라이트 (v0.4.103)
- @destryyy 공략 카드 8종의 펼친 본문(`.gb-body`)을 텍스트·불릿 나열에서 원본 인포그래픽 느낌의 리치 비주얼 HTML/CSS로 개편했습니다. 접힌 목록 줄·카드 id·분류·공유 버튼·출처·디스코드 원문 링크·`#guide-update-notes` 접이식과 '업데이트' 필터 자동 펼침은 그대로입니다.
- `#guide-underground-top10`: 12개 구역 테마 카드(구역별 색 그라디언트 헤더·상대 타입 배지·1~10위 랭킹·금색 베스트 3인·평균 도달 층)와 '먼저 키울 6마리' 스트립. `#guide-legendary-rank`: S/A/B/C/D/F 컬러 티어표와 전설 1마리 제한·조합 금지 callout. `#guide-mega-top20`: 지하통로·엘리트 V 1~5위 2단 패널 + 통합 S/A/B 티어표. `#guide-rare-uncommon`: 조금 드묾·드묾 컬러 TOP 10. `#guide-underground-teams`: 6개 테마 카드(메가 있음/없음 2행·공격/특공 배지·평균 도달 층)와 v0.6.35 12개 테마 경고. `#guide-mega-raids`: KPI 배지 스트립 + 메가 레이드 10종 카드(장소·날씨 배지·날씨 추가 개방·메가루카리오 팁). `#guide-arceus-boss`: 실드/포획 단계 카드 + 첫 공격 추천 6마리 + 격투 최적 팀(24/25/26초). `#guide-candy-rankup`: 랭크 I~V 전환 막대 + '이상한사탕 = 특대 몇 개 가치' 표 + 기준별 필요량 전체 표(지역별 필요 EXP·랭크별 전환 레벨).
- `guide-board.js`: `data-guide-pokemon`에 한국어 이름·폼 키(예: `메가뮤츠 X`, `테오키스 (deoxys-attack)`)를 넘기면 로컬 스프라이트 시트(`pokemon-icons.js`)에서 먼저 찾고, 없으면 기존 `assets/mega-sprites/<slug>-mega.png`로 폴백합니다. 숫자 도감번호는 그대로입니다. 아이콘이 없을 때를 위한 이니셜 폴백을 HTML에 두어 깨진 이미지가 0개입니다.
- 원본 인포그래픽 이미지는 각 카드 하단 <details> **원본 인포그래픽 보기** 접이식으로 정리했습니다(누르면 새 창에서 원본). CSS는 `guide-board.css` 끝의 `v0.4.103` 블록에 추가했고, ≤700px/≤560px에서 1~3열로 접힙니다.
- 회귀 테스트 `tests/v04103-guide-board-infographics.test.cjs` 추가, Safari 유저스크립트·`extension/manifest.json`·`downloads/extension-version.json` 버전 범프(v0.4.103)·Chrome ZIP 재빌드.

## 디스코드 공략 8종 게시·공략 게시판 정리 — 업데이트 노트 접이식·최신 배너 제거 (v0.4.102)
- 디스코드 `#guide-and-tips`의 @destryyy 최신 공략 이미지 8종(12/19~28)을 공략 게시판에 게시했습니다: `#guide-underground-top10`(지하통로 12개 구역 TOP 10, v0.6.35) · `#guide-legendary-rank`(전설 랭크업 티어표, v0.6.33) · `#guide-mega-top20` · `#guide-rare-uncommon` · `#guide-underground-teams`(6개 테마, v0.6.33) · `#guide-mega-raids` · `#guide-arceus-boss` · `#guide-candy-rankup`(12/18 코드 기준). 원본 webp는 `assets/guide-1228/`, 썸네일은 `assets/source-thumbnails/*-thumb.webp`.
- 패치 카드 16건을 맨 위 `#guide-update-notes` 접이식(기본 닫힘)으로 묶고, 그 아래에 공략 카드 13개를 최신순으로 배치했습니다. 새 패치 카드는 접이식 안 맨 위에 추가합니다.
- `guide-board.js`: '업데이트' 필터에서 접이식 자동 열기, '전체'에서 닫기, `#guide-patch-*`·`#guide-update-notes` 해시로 중첩 카드·조상 접이식 열기. 상단 `.gb-feature` 배너와 관련 CSS를 제거하고 JS 참조를 가드했습니다.
- `#sources`: 12/26~28 갱신본 8종 추가, v0.6.01 원본 4종은 '이전 버전' 표시. 회귀 테스트 `tests/v04102-guide-board-guides.test.cjs` 8개 추가(총 134개). Safari 유저스크립트·`extension/manifest.json`·`downloads/extension-version.json` 버전 범프(v0.4.102)·Chrome ZIP 재빌드.

## 도감 VGrid 가상 스크롤 대응 — 등록 배지 오버레이·필터 흐림·즉시 반영 (v0.4.101)
- 게임 v0.6.35(`app.443c0fff1a.js`)에서 `#dex-regions .dex-grid`가 4줄 단위 `.vg-block`을 `position: absolute`로 배치하는 가상 스크롤 그리드 `VGrid`로 바뀌었습니다. `VGrid`는 배지 없는 `.dex-cell` 높이로 모든 줄의 `top`을 한 번만 고정합니다.
- 기존 `extension/dex-registration.js`는 등록 칩·레벨 배지를 일반 흐름으로 붙여 셀 높이를 키워 아랫줄과 겹치고(모바일 58→93px, 데스크톱 98→116px), 필터 `display: none`은 빈 구멍을 남기고, 스크롤로 새로 마운트된 셀의 배지는 최대 1초 지연되었습니다.
- `[data-pkc-dex-registration]`·`[data-pkc-dex-level]`을 `position: absolute` 오버레이로 배치해 셀 높이를 그대로 유지합니다. 데스크톱은 왼쪽 위 한 줄 등록 칩 + 아래 레벨 배지, 모바일(≤640px)은 계단식 등록 칩 + 도감 번호 위 레벨 배지이며, 레벨 배지가 있는 모바일 셀은 등록 칩을 숨깁니다.
- `#dex-regions`에 `MutationObserver(childList, subtree)`를 연결해(도감 화면 활성 시에만) 새 `.vg-block`·교체된 `.dex-cell`에 `requestAnimationFrame`으로 즉시 배지·필터를 적용합니다. 화면을 닫으면 관찰을 해제하고 cleanup에서도 `disconnect()`·`cancelAnimationFrame()`을 정리합니다.
- 필터는 `VGrid`의 절대 좌표를 건드리지 않도록 비일치 셀을 `opacity: .18` + `filter: grayscale(1)`로 제자리에서 흐리게 표시합니다.
- `downloads/pokecatch-guide-safari.user.js` 동기화·`extension/manifest.json`·`downloads/extension-version.json` 버전 범프(v0.4.101)·Chrome ZIP 재빌드. 회귀 테스트 4개 추가(총 126개).

## 게임 v0.6.35 반영 — 지하통로 테마 12개·바위 채굴 30초·테마별 탐험 일지 (공략 카드·지하통로 데이터) (v0.4.100)
- 게임 v0.6.35(빌드 `4683d5b759`, `app.443c0fff1a.js`) 번들 대조: 데이터 스냅샷은 v0.6.342와 동일, 타입 TOP 5 변동 없음. `CONFIG`는 지하통로 테마 6개 추가·`WALL_MS` 30000·`WALL_FROM` 단축·`WALL_DEEP {FROM:250, MS:5000}`·`SHINY_MYST.POP` 2/3·`SAVE_BLOB`·`DEV_WORD`가 바뀌었습니다.
- 지하통로 테마가 6→12개(수풀·공업·빙결·유골·아지트·운석)가 되어 18타입 모두 두 테마에 등장합니다. 확장 `recommend.js`·`simulation-data.js`(6구간 야생 풀)·`expedition-optimizer-data.js`(수호자 풀)를 게임 규칙으로 재생성하고, 고대 테마에 빠져 있던 fairy(토게키스 포함)와 갤러리의 폴리곤 137도 바로잡았습니다.
- 바위 채굴 시간(v0.6.35): 층마다 30초, 25·50·75·100층 출발 28·25·22·18초, 150층 10초, 250층부터 5초(생존 인원 배율 그대로). `expeditionWallMs`·`expeditionWallSteps` 추가, 지하통로 가이드 소요 시간 재계산.
- 공략 게시판 `#guide-patch-0635` 추가, `#guide-patch-notes` 140건·v0.6.35 기준 갱신(v0.6.34 상세는 한 줄 요약으로 이동), `shiny-trade-data.js` 빌드 `4683d5b759`·`shinyMyst.POP` 2/3 반영.
- 회귀 테스트 9개 추가(총 122개). 자세한 대조표: [docs/v0635-bundle-diff.md](docs/v0635-bundle-diff.md)

## 게임 v0.6.342 반영 — 제안 취소 수수료 안내·교환 가이드 문구·iPad 메뉴 (공략 카드·교환 데이터) (v0.4.99)
- 게임 v0.6.342(빌드 `89eb0ac82c`, `app.9cd34683c1.js`) 번들 대조: 데이터 스냅샷·`CONFIG` 변경 0건, 타입 TOP 5 변동 없음.
- 교환 철회 창에 잃게 되는 수수료 경고(아무도 받지 않고 제안이 끝날 때만 환불)가 추가됐고, 게임 가이드 수요 표 위 문구와 iPad 왼쪽 메뉴 스크롤(`100dvh`·`overscroll-behavior-y: contain`)이 수정됐습니다.
- 게임 `Clock` 보정·`Clock.steady` 전환은 교환·도감 시간 계산에만 쓰이며 확장 계산에는 영향이 없습니다. `extension/shiny-trade-data.js`는 빌드 표기만 `89eb0ac82c`로 갱신.
- 공략 게시판 `#guide-patch-06342` 추가, `#guide-patch-notes` 139건·v0.6.342 기준 갱신(v0.6.332 상세는 한 줄 요약으로 이동), 교환 안내·시장 카드 보강.
- 회귀 테스트 5개 추가(총 113개). 자세한 대조표: [docs/v06342-bundle-diff.md](docs/v06342-bundle-diff.md)

## v0.4.98 · 친구 대여 실측 이로치 보정 및 버전 보관
- 게임이 직접 저장한 친구 목록에서 실제 이로치 보정·랭크·포록을 읽습니다. 최신 서버 스냅샷을 우선하고 오래된 캐시가 덮어쓰지 않도록 합니다.
- 최신 전체 목록이 비어 있으면 이전 대여를 복원하지 않으며, 서로 다른 종/폼·이로치 상태의 숨은 능력치를 섞지 않습니다. Safari와 Chrome 양쪽 적용.
- 실제 보정이 없는 경우에만 +10% 추정으로 표시합니다. 친구 탭 새로고침 이후 재계산하세요.
- main 검증 성공 후 GitHub 버전 태그와 Chrome ZIP·Safari 스크립트 릴리즈를 자동 보관합니다. 이전 v0.4.96·v0.4.97은 원래 커밋으로 복원합니다.

## v0.4.97 · 친구 대여 이로치 보정 수집 수정
- Safari에 Chrome과 같은 읽기 전용 친구 목록 응답 수집기를 포함하고 document-start/auto로 실행, 기존 가이드는 DOM 준비 뒤 시작합니다.
- Chrome/Safari fetch·XHR 응답 수집, DOM 캐시의 폼·이로치 일치 확인, 누락 필드와 명시 null 구분, 실제 +0%·+10% 유지.
- 지하통로 개체 교체 비교 및 대여 목록에 실제 보정 미확인 시 +10% (추정) 표기; 친구 탭에서 재수집 안내. 페이지 접근 제한 시 저장본 폴백.

## 2대2 자동 선택 및 친구 대여 능력치 동기화 (v0.4.96)

- 2대2·3대3 트레이너 전투 자동 선택에 상대 전체의 KO 압력·최적 공격과 4배/2배 약점 벌점을 반영합니다. 배틀타워·사탕공장에서도 현재 출전 가산점 +0.1과 동점 순서를 유지합니다.
- 저장된 대여 복사본보다 최신 friends_list 오퍼의 이로치 보너스·랭크·레벨·포록을 우선합니다. DOM에서 확인 불가능한 값은 저장본을 유지하고, 실제 null 보너스는 +10% 기본값으로 처리합니다. 포록만 변경된 경우에도 로스터 갱신을 감지합니다.
- v0.4.95의 게임 v0.6.341 데이터·가이드 변경은 유지합니다. Chrome/Safari 동기화 및 설치 ZIP 재빌드.

## 게임 v0.6.341 반영 — 전설 메가 이로치 조정·교환 편의성 (공략 카드·시뮬레이터 배율) (v0.4.95)
- 게임 v0.6.341(빌드 `2211e63b0a`, `app.69ed3ef602.js`) 번들 대조: 데이터 스냅샷·`CONFIG` 변경 0건, 타입 TOP 5 변동 없음.
- 밸런스 "전설 메가 레이드의 색이 다른 버전" = 엘리트 이로치 배율표에 8종 추가: HP ×0.8 공통, 공격력 ×0.96~0.98(메가뮤츠X 0.965·메가뮤츠Y 0.97·메가라티아스 0.97·메가라티오스 0.98·원시가이오가·원시그란돈·메가레쿠쟈·메가디안시 0.96).
- `extension/raid-rules-data.js`(Safari 포함) `shinyEliteKnobs`에 8종 추가 이로치 전설 메가 시뮬레이션에 적용, `extension/shiny-trade-data.js`는 빌드 표기만 v0.6.341로 갱신.
- 공략 게시판 `#guide-patch-06341` 추가, `#guide-patch-notes` 138건·v0.6.341 기준 갱신(v0.6.331 상세는 한 줄 요약으로 이동), `#guide-patch-market`에 게임 가이드 수요·시장 확률표 추가.
- 회귀 테스트 6개 추가(총 80개). 자세한 대조표: [docs/v06341-bundle-diff.md](docs/v06341-bundle-diff.md)

## 게임 v0.6.34 반영 — 마나피 이로치 알·교환 규칙 정리 (공략 카드·교환 데이터) (v0.4.93)
- 게임 v0.6.34(빌드 `3a36937a76`) 번들 대조: 데이터 스냅샷 동일, `CONFIG` 4곳 추가(`PENSION.SHINY_LOCK`·`UNDERGROUND.RECORD_FROM`·`WORLD_TRADE.SHINY_MORE`·`WORLD_TRADE.SHINY_MYST`), 타입 TOP 5 변동 없음.
- 공략 게시판 `#guide-patch-0634` 추가, `#guide-patch-notes` 137건·v0.6.34 기준 갱신(v0.6.33 상세는 한 줄 요약으로 이동), 교환 규칙·마나피 퀘스트·리그 XP 배율 안내 정정.
- `extension/shiny-trade-data.js`(Safari 사본 포함)를 v0.6.34 상수로 동기화(수요·대기 공식은 그대로). 회귀 테스트 3개 추가.
- 자세한 대조표: [docs/v0634-bundle-diff.md](docs/v0634-bundle-diff.md)

## 지하통로 개체·친구 대여 교체 비교 · 폴링 중 계산 보호 (v0.4.92)

- 지하통로 현재/추천팀, 하루 배정, 테마별 최고층, 레이드 고려 모드에서 같은 종·폼 내 내 개체/친구 대여 개체 교체 비교를 표시합니다. 기존 탐색·검증 결과만 재사용하며 추가 전투는 0회입니다.
- 다른 추천팀에 배정된 개체·이미 출전/대여 중인 개체는 제외하고 팀당 대여 1마리 규칙을 유지합니다. 미계산·출전 불가·표본 수를 함께 표시합니다.
- Safari 1.5초 폴링이 진행 중 시뮬레이션을 리셋하지 않도록 같은 전투(`battleKey`)면 계산을 유지하고, 보스·단계·이로치·날씨·레벨·크기·동료 등 계산 입력이 바뀌면 다시 계산합니다.
- 완료 결과를 계산 시점 로스터와 함께 보관해 레벨 토글·뷰 전환·원정 스냅샷 복원 후 다시 그리기와 추천 엔트리 저장·편성 가져오기에서 개체가 어긋나지 않습니다.
- 회귀 테스트 20개 추가(총 71개), `manifest.json`·Safari `@version`·`extension-version.json`·`index.html` 배지 0.4.92, Chrome ZIP 재빌드.

## 챕터 메가 레이드 날씨 출현 반영 (게임 v0.6.332) (v0.4.91)
- 게임 v0.6.332(빌드 `e2057e16bb`) 번들 대조: 챕터 메가 레이드 등장 판정에 비·눈 노드 날씨 일치가 추가(메가야도란·메가샤크니아 비, 메가얼음귀신 눈).
- `daily-field.js`의 `megaRaidActive`·새 `megaRaidWeather`와 `briefing.js` 타임테이블이 같은 규칙으로 계산합니다(데이터 `dailyFieldData.megaChapter`).
- 공략 게시판 `#guide-patch-06332` 추가, `#guide-patch-notes` 136건·v0.6.332 기준 갱신, 타입 TOP 5 변동 없음, 회귀 테스트 6개 추가.
- 자세한 대조표: [docs/chapter-mega-raid-weather-v06332.md](docs/chapter-mega-raid-weather-v06332.md)

## 같은 종 교체 비교 (v0.4.90)

- 동일 개체 비교 표에서 같은 종·폼의 내 포켓몬/친구 대여 개체를 묶어 펼쳐 볼 수 있습니다.
- 현재/추천팀의 같은 종 교체 비교는 기존 탐색·최종 검증 결과만 재사용합니다. 나머지 팀원과 순서가 완전히 일치할 때만 표시하고, 표본 횟수 및 미계산 상태를 명시합니다. 교체 보기 자체는 추가 전투 시뮬레이션을 실행하지 않으며, 여러 슬롯을 함께 바꿔도 이미 검증된 편성만 표시합니다.
- 동일 종 후보의 승률이 근소할 경우 추천 계산의 마지막에 최대 2개 교체 후보와 기준 편성을 각각 2,000회로 재검증합니다. 승률은 표본 수로 정규화하며, 소유/대여 여부만으로 우선순위를 강제하지 않습니다.

## 오프라인 리그 파밍 시간 (v0.4.89)

- 완료한 일반 리그의 파밍 분석에 온라인(기본)/오프라인 선택을 추가했습니다. 오프라인은 1.12초/행동, 관장전 및 화면 연출 제외 기준을 적용하며 편성 추천에도 같은 조건을 사용합니다.
- 완료한 리그의 일반 트레이너 첫 클리어 XP 배수(관동 2.4, 성도 2.2, 나머지 2.0)를 제거합니다. 관장·엘리트 XP는 그대로 유지합니다.
- 포획/이로치·구역형 시간제 메가·지역/일일 레이드 보스의 승리 전투 시간을 1배속과 오프라인 기준으로 구분 표시합니다. 포획 성공까지의 총 시간은 아닙니다.
- 자세한 근거와 한계: [오프라인 시간 모델](docs/offline-timing-v06332.md).

## 레이드 날씨 및 상태이상 재검증 (v0.4.88)

- 실게임 v0.6.331 전설 메가 8종의 개별 weatherDamage 적용 (v0.6.33에서 추가).
- 현재 일치하는 전설 구역의 노드 날씨를 전투 엔진까지 전달. 고정 보스/미리보기의 동적 날씨는 관측할 수 없으므로 기본값 유지.
- 행동 불가 턴에도 살아 있는 개체의 Mo() 도트/마비 종료 처리. 직전 버전의 해석을 정정하며 72.3% 외부 모델은 실게임 검증값으로 간주하지 않음.
- 근거 및 제한: [실게임 v0.6.331 교차검증](docs/weather-status-audit-v06331.md).

## 엘리트 전투 상태이상 타이밍 수정 (v0.4.87)
- 행동 불가 턴 도트 피해·마비 해제 생략, 마비의 매 턴 카운트 및 행동 가능 시 해제를 반영합니다.
- 제르네아스 이로치 V 고정 조건에서 모델과의 승률 차이가 줄었습니다. 실제 전투와 완전히 동일한 결과를 보장하지는 않습니다.

## Safari 시뮬레이션 응답성 및 회귀 검증 (v0.4.86)
- 육성·엘리트 리그·파밍·오늘의 레이드·포록·사탕공장의 작업을 분할하며, 지하통로 표본과 편성 탐색, 타워 층, 레이드 표본에도 재개 지점을 추가합니다.
- Safari 인라인 작업은 페이지 메시지 핸들러와 분리되며 취소와 첫 렌더링 양보를 지원합니다.
- 로컬에서 `node --test tests/*.test.cjs`와 `python3 scripts/verify-release.py`를 실행해 회귀와 Chrome/Safari 패키지 일치를 검증하세요. Chrome ZIP 재빌드는 `python3 scripts/build-extension.py`로 실행할 수 있습니다.

## Safari 인라인 폴백 프로그레스·양보 개선, 이로치 교환 랭크 있는 포켓몬 보내기 옵션 (v0.4.85)
- **Safari 인라인 폴백 프로그레스·양보**: `safariSimulationWorker` 인라인 실행을 ~16ms 조각으로 나눠(생성기 작업 `__pkcTask` + `pumpInline` + `requestAnimationFrame`) 프로그레스 바·경과 시간이 계산 중에 그려지고 `terminate()`가 즉시 먹게 했습니다. 대상: `planShinyTradesTask`·`raidBenchmarksTask`·`rankFiveFillBenchmarkTask`·`raidShortTeamTask`·`raidMegaAlternativesTask`·`raidEntryAlternativesTask`·`slotTeamsTask`·`completeExpeditionPlansTask`·`addExpeditionExchangesTask`·`dailyExpeditionPlanTask`·`expeditionThemeAuditTask`·`towerBenchmarksTask`. 동기 래퍼(`pkcDrainTask`)와 Chrome/정상 blob 워커 경로·결과는 그대로.
- **이로치 교환 랭크 옵션**: 기본 OFF로 `rank > 0` 이로치는 보내기 후보(`snapshot.pool`)·시작 이로치 목록에서 제외, 계산 방식 아래 “랭크 있는 포켓몬도 보내기” 체크 시(`includeRanked: true`) 기존처럼 포함.
- 버전 0.4.85 범프, Safari 유저스크립트 동기화, Chrome ZIP 276엔트리 재빌드.

## 이로치 교환 계산 실패 수정 — 페이지 CSP의 blob 워커 차단 대응 (v0.4.84)
- **원인**: 게임 페이지 CSP(`worker-src 'self'`)가 Safari 유저스크립트의 blob: 워커를 조용히 차단 → `safariSimulationWorker` 워커가 로드 실패(`onerror`) → 이로치 교환 계산 `"교환 경로를 계산하지 못했어요"`. 확장 업데이트 전에도 동일, Chrome 확장은 영향 없음.
- **수정**: `safariSimulationWorker`에 ready 핸드셰이크 + 로드 실패 시 `safariSimulation` 인라인 실행 폴백(정상 환경은 blob 워커 그대로). `simulation-worker.js` catch `{error, message}` + 패널 `console.warn` 진단.
- 버전 0.4.84 범프, Safari 유저스크립트 동기화, Chrome ZIP 276엔트리 재빌드.

## 포케캐치 v0.6.331 전체 동기화 — 친구 등급·대여 이로치 보너스·전용기·밤 보너스·교환 공식 (v0.4.83)
- `extension/` 데이터·로직을 게임 v0.6.331(빌드 3590dc75ba)과 동기화: 친구 우정 등급 복원(단짝 친구 +6%·베스트 프렌드 +15%), 대여 이로치 `sb` 보너스, 메가입치트 147·메가요가램 140, 전용기 7종+`hyperspace-fury`, 10종 학습표, `dark-void`, 밤 보너스 7개 전설 구역 한정, 엘리트 V 재도전 no-lend, 헬가나이트 실내(성도 지하·라디오타워) 밤 드롭, 전설 구역 hp/power 5종·elite knobs 12키+72001, `WORLD_TRADE` 상수·`WORLD_SHINY` 가중치·새 대기식/수요 등급, 새 날씨 `psyche`.
- 공략 게시판: `guide-board.js`+`guide-board.css` — 카드별 **공유**(링크 복사·모바일 공유 시트) 버튼, 해시 링크(`#guides`·`#guide-patch-notes`·`#guide-type-top5` 등) 자동 펼침+스크롤. `extension/popup.html`·사이트 헤더에 공략 게시판(`#guides`) 바로가기.
- 버전 0.4.83 범프, Safari 유저스크립트 동기화, Chrome ZIP 276엔트리 재빌드.

## 공략 게시판 최신 패치노트 모바일 가독성 개선 (v0.4.82)
- `index.html` 공략 게시판: `#guide-patch-notes` 최신 3개 상세(v0.6.331 / v0.6.33 / v0.6.32)와 `#guide-patch-0633` · `#guide-patch-06331` · `#guide-patch-0632` · `#guide-patch-market` 카드의 통짜 문단을 카테고리 소제목 + 짧은 불릿 리스트로 분리. 최신 3개 상세와 최근 패치 카드 맨 위에 ‘한눈에 보기’ 요약 박스 추가(내용·수치 변경 없음).
- `guide-board.css`: `.gb-key-points`(요약 박스) · `.gb-patch-section`(소제목) · `.gb-patch-list`(불릿) · `.gb-patch-grid--detail`(1열 상세) 스타일과 390px 폭 줄간격·여백 추가.
- 확장 로직 변경 없음(버전 0.4.82 범프·manifest/README만 갱신, Safari 유저스크립트 버전 0.4.82, Chrome ZIP 276엔트리 재빌드).

## 디스코드 게임 업데이트 v0.6.33·v0.6.331 공략 게시판 반영 (v0.4.81)
- `index.html` 공략 게시판(`details.gb-post[data-guide-category="patch"]`): 새 카드 `#guide-patch-0633`(주얼 분쇄·전설 밸런스와 이로치 교환 조정, 8칸)와 핫픽스 카드 `#guide-patch-06331`(v0.6.331, PC 성능·이로치 오퍼 3건 복귀·친구 선물·헬가나이트 밤 드롭) 추가, `#guide-patch-notes` 기준을 v0.6.331(12/26) · 변경 기록 135건으로 갱신(최신 3개 v0.6.331 / v0.6.33 / v0.6.32 상세 + v0.6.313·v0.6.312 한 줄, 3 + 132 = 135), `#guide-patch-market`에 v0.6.33·v0.6.331 교환 조정(‘수요 높음’ 최대 2시간, 이로치 오퍼 동시 1건→다시 3건) 반영.
- `#guide-type-top5`(18개 타입별 최강 딜러 TOP 5): v0.6.331 번들(`app.b8edcb9121.js`, 빌드 `3590dc75ba`) 데이터로 재계산 — 격투(메가 요가램 5위)·비행(이벨타르 3위)·에스퍼(굴레를 벗어난 후파 3위)·바위(메가 디안시 다이아스톰)·악(굴레를 벗어난 후파 1위)·페어리(메가 입치트 3위) 6개 타입 변경, 나머지 12개 유지(v0.6.33과 동일). 검증 스크립트 `audit_type_top5_v0633.js`, 결과 `type_top5_audit_v0633.json`.
- 확장 로직 변경 없음(버전 0.4.81 범프·manifest/README만 갱신, Safari 유저스크립트 버전 0.4.81, Chrome ZIP 276엔트리 재빌드).

## 배틀타워 시뮬레이터 상태이상 로직 반영 (화상·독·마비·수면·얼음·혼란) (v0.4.80)
- `extension/tower-data.js`: `towerData.status` 추가 — 실게임 v0.6.32 `STATUS.MOVES` 80종(상한 확률·상태이상기 명중률·타입), `STATUS.immune`(전기 마비 면역 포함), 라이브 도감 학습 목록 기반 260종 상태이상기 학습 표.
- `extension/tower-simulation.js`: `towerStatusRules`·`towerStatusMove`·`towerStatusStat`·`towerSpeed`·`towerCanGet`·`towerInflict`·`towerResistFactor`·`towerResistRecord`·`towerStatusMoveList`·`towerSupportMove`·`towerBeforeMove`·`towerAfterMove`·`towerAct` 추가, `towerBenchmarks` 턴 루프에 상태이상 부여·유지·해제·도트·행동 불가·마비 스피드·혼란 초기화·층별 저항 초기화 반영.
- `extension/simulation-worker.js`: `attack()`/`bestAttack()`에 상태이상 인자 추가(화상 공격·독 특공·잠듦 방어·얼음 특방 ×0.75) 및 `hit.status` 전달 보강.
- `extension/simulation-popup.js`: 배틀타워 결과 안내 문구에 상태이상 반영 안내.

## 지하통로 친구 대여 우선 추천 — 동점이면 친구 대여 → 우정 전리품 보너스 순 (v0.4.79)
- `extension/expedition.js`: 동점 타이브레이커 헬퍼(`expeditionTieBreak`·`expeditionScoreCompare`·`expeditionScoreBetter`·`expeditionTeamTieBreak`·`expeditionTeamCompare`·`expeditionTeamBetter`·`expeditionAllocationTieBreak`) 추가, `expeditionPlans()` 후보 정렬에 적용.
- `extension/expedition-daily-plan.js`: `ranked`·`recommend()`·`adaptiveExpeditionPlan`의 `pick()`/`optimizerOrder`/`verified`/옵션 비교·다중 팀 `better()`에 같은 기준(점수 내림차순 → `lent` 우선 → `lootBonus` 높은 순) 반영.
- `extension/simulation-worker.js`: `slotTeams`·`compareExpeditionAssignments`·`assignSlots`·`expedition-peaks`에서 팀·다중 슬롯 동점 시 lent 포함 팀 → 전리품 보너스 높은 팀 우선.
- 중복 누락 점검: 같은 종의 내 개체·친구 대여 개체는 `rosterIndex`로 구분되어 합쳐지지 않으며, 한 팀 내 `teamBeingKey` 중복 금지·대여 최대 1마리 규칙은 유지.

## 디스코드 게임 업데이트 v0.6.32 공략 게시판 반영 (v0.4.78)
- `index.html` 공략 게시판(`details.gb-post[data-guide-category="patch"]`): `#guide-patch-notes` 기준을 v0.6.32(2026-12-25) · CHANGELOG 133건으로 갱신하고 최신 3개 버전(v0.6.32 · v0.6.313 · v0.6.312) 상세 + 기존 v0.6.30~v0.6.311 한 줄 요약으로 재구성했습니다.
- 새 카드 4개 추가: `#guide-patch-0632`(친구 정렬·메모와 ‘메가’ 필터), `#guide-patch-06313`(최적화·대여 목록·온라인 저장 수정), `#guide-patch-06312`(대여 목록 변경은 파리 자정부터), `#guide-patch-06230`(친구·빌려주기·트레이너 카드 대형 업데이트 + 연말 개발자 공지).
- `#guide-patch-market`: 12/19 공식 설명 기준으로 매시간 분위기·수요 4단계·성사 확률(수요 × 기다림이 끝나는 시각의 분위기, 수요 높음은 평소 7/10)·오퍼 3시간 유지 후 환불을 반영하고 ‘30분 이내 성사’ 문구를 정정했습니다.
- 확장 로직 변경 없음(버전 0.4.78 범프·manifest/README만 갱신, Safari 유저스크립트 버전 0.4.78, Chrome ZIP 276엔트리 재빌드).

## 도감 이로치 미등록 필터 확장 — 키우미집·교환 분기 포함 및 진화 필터 추가 (v0.4.77)
- `extension/shiny-dex-data.js`: `shinyDexBreedingGaps(seen, evolutions)`가 같은 진화 계열에서 자신·정방향 후손을 제외한 미등록 이로치(하위·분기)를 반환하도록 수정하고, 정방향 후손의 미등록 이로치를 반환하는 `shinyDexEvolutionGaps(seen, evolutions)`를 추가했습니다(진화 그래프는 `shinyBonusBase` 기준으로 정규화).
- `extension/dex-registration.js`: 인게임 도감에 `진화`(`evolveOwned`) 필터 추가, 뱃지 `계열 미등록 N종`/`진화 미등록 N종`, 툴팁 문구 정리.
- `extension/dex-view.js`·`extension/popup.html`: 가이드 팝업에 `진화` 버튼(`키우미집` 바로 오른쪽)과 `evolveOwned` 모드 추가, 목록·범위 문구 갱신.

## 최대 이로치 도감 채우기 타 지방 동시 등록 (v0.4.76)
- `extension/shiny-trade-plan.js`: `최대 도감 채우기`에서 지방을 고정해도 `withRegistration`이 모든 지방의 미등록 종을 `gain`에 기록하고, `compareTradeCoverage(a, b, focus)`가 선택 지방 등록 수 → 전체 신규 등록 수 → 교환 횟수 → 준비 → 대기 순으로 정렬합니다. 결과에는 선택 지방만 담은 `focusGain`을 함께 내려줍니다.
- `extension/shiny-trade-panel.js`: 결과 카드에 `신오 2종 + 타 지방 1종 · 총 3종` 내역과 `(타 지방)` 표시를 추가했습니다. 전체 지방을 고르면 기존 `신규 N종` 표시와 정렬이 그대로입니다.

## 사탕공장 이상한사탕 보상 공식 수정 (v0.4.75)
- 실게임 `app.js` v0.6.313 `CANDY_RUN`(`SB_N 5, SB_AT 10, SB_EVERY 10, SB_SLOW 30, SB_SLOW_EVERY 20, SB_DAY ∞`) 기준으로 `extension/daily-event-simulation.js`의 `candyRareRewards(from, cleared)`를 고쳤습니다. 30층까지 10층마다(10·20·30층), 이후 20층마다(50·70·90층…) 5개이며 1→100층은 30개입니다.
- `extension/simulation-popup.js` 설명 문구를 `30층까지 10층마다·이후 20층마다 이상한사탕 5개`로 바꿨고, `index.html`·`extension/guide/index.html`의 오래된 「10층마다 5개」 문장도 정리했습니다.

## 크롬 확장 가이드 링크 수정 (v0.4.74)
- `extension/popup.html` 상단의 **오늘 브리핑**·**전체 가이드**·**맵·포켓몬 찾기** 링크를 내장 `guide/index.html`(`v0.4.29`)·`guide/locations.html` 대신 라이브 GitHub Pages(`https://lppresident.github.io/pokecatch-extension/#briefing`, `/`, `/#locations`)로 연결했습니다. 사파리 유저스크립트와 같은 주소입니다.
- `extension/popup.js`·확장 스크립트에는 세 링크의 클릭을 가로채는 핸들러가 없음을 확인했습니다. Chrome 확장 옵션 페이지(`manifest.json` `options_ui`)는 내장 `guide/index.html`을 그대로 참조합니다.

## 로토무 조건 필터 (v0.4.73)
- `extension/roster.js`의 `readAdventureRewards()`가 `adv.nodes`에 로토무 정적 노드가 없을 때, **로토무 챕터(49·52·55·65)·미포획(`once`)·선행(479)·현재 시간/날씨(실게임 `WEATHER.current` + abomasite 메가캘린지 눈보라→눈 완화)**를 모두 만족하는 폼만 `rotom.missing`으로 내려줍니다. 조건에 맞는 폼이 없으면 `rotom: null`이라 행이 숨겨집니다.
- `extension/adventure-rewards.js`는 `missing` 폼을 `이름 — 장소 · 이번 모험에 없음 · 챕터 시작 때 25% 재판정`(기본 로토무는 확률 1이라 `100% 등장`)으로 표시합니다. 정적 노드가 있을 때의 있음/이미 지나감 행은 그대로입니다.

## 이번 모험 출현 표시 (v0.4.72)
- 섹션 이름을 **`이번 모험 출현`**으로 바꿨습니다(`popup.html` `<h2 id="adventure-reward-title">`, Safari 유저스크립트 내장 마크업, `index.html` 안내).
- 설정 → 게임 전체 표시 → 오늘 브리핑 → **로토무**(`dailyFieldRotom`)를 켠 경우에만, 지금 돌고 있는 일반 챕터의 모험 판(`adv.nodes`)에 로토무 `?` 정적 조우 노드가 남아 있는지 상단 목록(`#adventure-stone-status`)에 표시합니다(있음 · 이미 지나감 · 없음). 폼 id 매핑은 `extension/roster.js`의 `readAdventureRewards()` 안에 있습니다.
- 화강돌(영혼 108개) 퀘스트는 `extension/adventure-item-data.js`의 `souls.ghostChapters`로 신오 챕터별 고스트 출현 시간대(밤 20시~08시, 기기 로컬)에 맞을 때만 표시합니다. 실게임 v0.6.311 `HABITATS` 기준: 낮·밤 49·51·57, 밤만 50·53·55·65.

## 친구 이모지 이스터에그 (v0.4.71)
- `downloads/friend-emojis.json`에 `"아이디#태그": "이모지"` 한 줄을 추가하면 GitHub Pages(`https://lppresident.github.io/pokecatch-extension/downloads/friend-emojis.json`)에서 다음 페이지 로드부터 바로 적용됩니다(익스텐션 재배포 불필요). 값은 `{"emoji":"🦊","label":"여우"}` 객체도 허용합니다.
- 기본 목록: `Dax#3248` → 🍠 (`당신은 고구마라 설정이 불가능합니다`), `Koo#6670` → 🐷 (`당신은 돼지라 설정이 불가능합니다`).
- Safari 유저스크립트는 게임 페이지를 열 때 1회만 받아오고(업데이트 확인과 동일), 성공 시 캐시, 실패 시 캐시 → 내장 기본값 순으로 조용히 폴백합니다. 새 유저스크립트를 배포하지 않고 친구를 늘리려면 위 JSON만 고치면 됩니다.

> 원본 사이트(`https://pokecatch-guide.lppresident91.chatgpt.site/`, 2026-12-23 기준 v0.4.56 콘텐츠)의 HTML·CSS·JS·이미지·데이터를 정적으로 그대로 이관한 뒤, 다운로드 섹션만 v0.4.57 파일과 맞추고 버전 표기·업데이트 기록·릴리스 링크를 갱신했습니다. 모든 경로는 GitHub Pages 하위 경로(`/pokecatch-extension/`)에서 동작하도록 상대 경로만 사용합니다.

- `downloads/pokecatch-guide-safari.user.js`는 버전별 파일명으로 나누지 **않습니다**. 유저스크립트의 `@updateURL`이 이 고정 주소를 가리키기 때문입니다. 버전별 백업은 Releases 첨부 파일로 남깁니다.
- `extension/`은 `downloads/pokecatch-guide-extension.zip`을 압축 해제한 것과 **같은 내용**으로 유지합니다. 소스는 `extension/`에서 고치고, 빌드한 ZIP을 `downloads/`에 둡니다.

## 18타입 랭킹 — 확장 팝업 `랭킹` 탭 · 사이트 상단 `18타입 랭킹` 섹션 (v0.5.16)

- **확장 팝업**: 7번째 탭 **`랭킹`**(`data-guide-tab="typerank"`, 툴팁 `타입 랭킹`) 안에서 `공격`(최강 딜러) / `스탯`(종합 스텟) 세그먼트를 고르고, 타입 칩 18개+전체와 `옵션` 접이식(전체/물리/특수 · 메가 포함/제외 · 전설 포함/제외 · 스탯의 공포록 OFF/ON)을 쓴다. 기본값은 사이트와 같은 `전체 · 메가 포함 · 전설 포함 · 공포록 OFF`(공격은 공포록 토글 없음). 게임 연결·로그인과 무관하게 항상 활성이고, 데이터는 `extension/type-rankings-data.js`에 내장한다(네트워크 요청 없음). 탭 표시 라벨은 `화면·보스·도감·교환·전설·육성·랭킹` 7개 한 줄(짧은 라벨, 풀 이름은 `aria-label`·`title`).
- **사이트**: 상단 `<nav class="guide-nav">`의 **`18타입 랭킹`**(`#type-rankings`) 섹션 — `main > section[id]`라 기존 해시 이동·스크롤 스파이가 그대로 동작한다. 공략 게시판 카드 `#guide-type-top5`·`#guide-type-stat-top5`는 그대로 두고, 새 섹션은 같은 데이터를 재사용한다(공격 = `#guide-type-top5` 정적 카드 복제, 스탯 = `type-stat-top5-data.json`). 렌더러는 `type-rankings.js` + `type-rankings.css`.
- **행 안의 센 기술**: 모든 랭킹 행(사이트 두 카드·새 섹션·확장 팝업)에 그 포켓몬의 **자속 상위 기술 2개**를 바로 붙인다(`type-stat-top5-data.json`의 `moveNames`·`signatureMoves[id] = [moveNameIdx, typeIdx, cat(0=물리·1=특수), 위력, 명중×10, ...]`). 공격 행은 그 카드의 주력 기술을 빼고, 스탯 행은 보는 뷰(전체=점수순, 물리=물리 기술만, 특수=특수 기술만)에 맞춰 최대 2개. `scripts/audit_type_stat_top5_v06354.js`가 게임 번들(v0.6.354) `MOVES`/`learn`에서 공격 랭킹과 같은 공식(유효위력×명중÷100×자속1.5×공/특공)으로 뽑는다.
- **공포록 ON 규칙(v0.5.16)**: 높은 쪽 **×1.2(올림)**, 낮은 쪽 **×0.8(버림)** — 예 97 → 117 / 77. 공＝특공 동률이면 **보고 있는 뷰의 스탯을 올림**(전체·물리 뷰 = 공격↑·특공↓, 특수 뷰 = 특공↑·공격↓; 기라티나 100/100 → 공 120↑·특공 80↓, 390.0). 생성기 `scripts/audit_type_stat_top5_v06354.js` · `type-stat-top5.js` · `type-rankings.js` · `extension/type-rankings.js`가 같은 규칙을 쓴다.

### 타입 랭킹 데이터 갱신 (패치·랭킹 재계산 시)

1. 공략 카드 갱신: `#guide-type-top5`(`content/guide-board.json`의 `guide-type-top5` 카드, 정적 216카드)와 `type-stat-top5-data.json`(스탯 432카드 + `moveNames`/`signatureMoves`)을 각 생성 스크립트로 다시 만든다 — `POKECATCH_APP=… POKECATCH_LANG=… node scripts/audit_type_stat_top5_v06354.js`.
2. 확장 데이터 사본: `node scripts/build_type_rankings_data.js` → `extension/type-rankings-data.js` 재생성(`--check`로 최신 여부 확인, 테스트가 검사).
3. `extension/popup.html`(탭·패널) · `popup.css` · `type-rankings.js`가 바뀌었으면 Safari 유저스크립트 내장 사본(마크업·CSS·데이터·렌더러)도 같은 내용으로 맞추고, `python3 scripts/build-extension.py`로 ZIP 재빌드 후 `python3 scripts/verify-release.py`.

## 설치 (사용자 안내)

- **Safari**: App Store의 Userscripts(또는 Stay for Safari) 설치 → 위 `.user.js` 주소를 열어 설치. 이미 설치한 경우 Userscripts의 *Check for Updates*로 갱신됩니다.
- **Chrome / Edge / 웨일**: `downloads/pokecatch-guide-extension.zip` 압축 해제 → `chrome://extensions` → 개발자 모드 ON → *압축해제된 확장 프로그램을 로드합니다*로 `manifest.json`이 있는 폴더 선택. 업데이트 시 새 ZIP을 같은 폴더에 덮어쓰고 확장 목록에서 새로고침.

## 버전 올리기 (릴리즈 절차)

1. **사파리 유저스크립트**
   - `downloads/pokecatch-guide-safari.user.js`를 새 빌드로 교체하고 헤더의 `@version`을 올립니다.
   - `@downloadURL`·`@updateURL`은 아래 고정 주소를 유지합니다: `https://lppresident.github.io/pokecatch-extension/downloads/pokecatch-guide-safari.user.js`
   - `@namespace`는 기존 값 그대로 둡니다(유저스크립트 관리자가 같은 스크립트로 인식해 업데이트·중복 설치 방지).
   - `node --check downloads/pokecatch-guide-safari.user.js`로 문법 확인.
2. **크롬 확장**
   - `extension/` 소스 수정 → `extension/manifest.json`의 `version`을 올림 → `extension/README.md` 맨 위에 새 버전 변경사항 추가.
   - 폴더를 다시 ZIP으로 묶어 `downloads/pokecatch-guide-extension.zip`을 교체합니다. 압축 안 최상위에 `pokecatch-guide-extension/` 폴더가 있고 그 안에 `manifest.json`이 오게 합니다.
   - `downloads/extension-version.json`을 `{"version":"새 버전"}`으로 갱신합니다.
   - 모든 JS 파일 `node --check` 통과 확인.
3. **페이지** — `index.html`의 확장 다운로드 표기(`nav-ver`·`version-badge`·`dl-ver`·`dl-meta`·유저스크립트 버전)를 새 **확장** 버전으로 갱신하고 `#extension-changelog` 맨 위에 새 버전 항목을 추가합니다. 사이트 버전(`site-version.json`)은 확장 버전과 별개이므로 이때 올리지 않습니다(사이트 코드를 고쳤을 때만 올립니다).
4. **커밋 & PR** — 회귀 테스트와 패키지를 검증하고 PR을 머지합니다. Pages 설정에 따라 배포됩니다.
5. **릴리즈(자동)** — main push 회귀 검증 성공 후 `scripts/archive-release.sh`가 버전 태그와 Chrome/Safari 설치 파일을 GitHub Releases에 보관합니다. 기존 태그와 파일은 덮어쓰지 않습니다. [버전별 릴리즈](https://github.com/lppresident/pokecatch-extension/releases).
6. 배포 확인 — https://lppresident.github.io/pokecatch-extension/ 와 Actions 실행 결과를 확인합니다. Pages 반영에 수십 초~1분 정도 걸릴 수 있습니다.

## 협업자(`hyungrae-cho`) 배포 방법

저장소 Collaborator(쓰기 권한)면 별도 설정 없이 배포할 수 있습니다.

```bash
git clone https://github.com/lppresident/pokecatch-extension.git
cd pokecatch-extension

# 1) 수정 (예: extension/ 소스, userscript, index.html)
git checkout -b feature/설명
# ... 수정 후 ...
git add -A && git commit -m "설명" && git push -u origin feature/설명
# → GitHub에서 Pull Request 생성, 리뷰 후 main에 머지
```

- **`main`에 머지(또는 직접 푸시)되는 순간** `.github/workflows/deploy-pages.yml`이 실행되어 GitHub Pages가 자동으로 갱신됩니다. 별도 빌드 서버나 토큰이 필요 없습니다.
- 브랜치에서 바로 미리 보려면 Actions 탭에서 *Deploy GitHub Pages*를 수동 실행할 수 있지만, 기본은 `main` 푸시입니다.
- Pages를 처음 켤 때만 저장소 설정이 필요합니다: **Settings → Pages → Build and deployment → Source: GitHub Actions** (아래 "Pages 설정" 참고).
- 릴리즈를 낼 때는 위 5번의 `gh release create` 명령을 그대로 쓰면 됩니다.

## Pages 설정 (저장소 관리자, 최초 1회)

1. **워크플로우 파일 추가** — 이 저장소의 `.github/workflows/deploy-pages.yml`이 `main`에 있는지 확인합니다. (GitHub App 연결 권한으로는 워크플로우 파일을 푸시할 수 없어, 비어 있다면 GitHub 웹에서 **Add file → Create new file**로 경로 `.github/workflows/deploy-pages.yml`에 파일 내용을 붙여 넣어 한 번만 추가합니다.)
2. **Settings → Pages → Build and deployment → Source**를 **GitHub Actions**로 선택합니다.
3. 한 번만 켜 두면 이후에는 `main` 푸시마다 자동 배포됩니다.
4. 배포 URL: https://lppresident.github.io/pokecatch-extension/

> 워크플로우 파일 없이 바로 켜고 싶다면 **Source: Deploy from a branch → `main` / `(root)`**를 선택해도 됩니다. 이 경우에도 `main` 푸시마다 자동 배포되며, `index.html`·`downloads/`가 그대로 서빙됩니다. (단, 이 상태에서는 `.github/workflows/deploy-pages.yml`의 Actions 배포 작업은 실행하지 않도록 두거나, Source를 GitHub Actions로 바꿔 주세요.)

## 이전 `chatgpt.site` 주소 정리 (v0.4.58)

v0.4.57 이관 직후까지 남아 있던 구 ChatGPT Sites 주소(`https://pokecatch-guide.lppresident91.chatgpt.site`)는 v0.4.58에서 모두 GitHub Pages 주소(`https://lppresident.github.io/pokecatch-extension/`)로 교체했습니다.

- `extension/manifest.json` — `content_security_policy`의 `connect-src`, `host_permissions`
- `extension/update.js` — 업데이트 확인·다운로드 주소
- `extension/popup.html`, `extension/dex-view.js` — 업데이트 기록·다운로드·교환 규칙 링크
- `extension/guide/index.html` — 가이드 이미지 원본 링크
- `downloads/pokecatch-guide-safari.user.js` 본문 — 게임 탭 가이드 바로가기(`#briefing`, `#locations`, `#shiny-trade-guide`), 도감 검색 URL, 헤더 `@namespace`

> `extension/`은 `downloads/pokecatch-guide-extension.zip`과 같은 내용을 유지합니다. v0.4.58에는 세계관 데이터 테이블 일부(`daily-field-data.js`, `adventure-item-data.js`, `guide/location-index.js`)의 게임 빌드 주석이 `0f1c482e35`로 남아 있습니다(동작에는 영향 없음).

## 문의·라이선스

- 비영리 팬 프로젝트입니다. 포케캐치(Poke'Catch Online) 및 포켓몬 관련 상표는 각 권리자에게 있습니다.
- 저장소: https://github.com/lppresident/pokecatch-extension
