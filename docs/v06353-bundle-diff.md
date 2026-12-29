# 포케캐치 v0.6.353 번들 대조 — X(트위터) 브라우저 저장 안내·트레이너 카드·친구 게이지·교환 배지·지하통로·팀 선택 (v0.4.117)

- 라이브 번들: `https://pokecatch-online.app/bundle/app.a8d6877e98.js` — v0.6.353, 빌드 `fcec65bbe0` (boot.js `BUILD`), CSS `app.0c8d40560e.css`, `lang-ko.33f7decaf5.js`
  (직전: `app.a01ad7ce1a.js` — v0.6.351, 빌드 `ab134b0fa7`, CSS `app.956bc92a02.css`, `lang-ko.2a63598d75.js`)
  - SHA-256 `app.a8d6877e98.js` `a8d6877e98abb0276c9a0520c0fdcd29f847709432fad74938eeda8596b06623` (3,785,913 B)
  - SHA-256 `app.a01ad7ce1a.js` `a01ad7ce1a7f443b350689f72798802ebdee72b76c618d8e12c45731b1923ee4` (3,783,767 B)
  - SHA-256 `app.0c8d40560e.css` `0c8d40560eda3ec3f61e1c51d5513f4e07a0555a120a3da05ada5f1bf15c0e93` (887,045 B)
  - SHA-256 `app.956bc92a02.css` `956bc92a029c1baa9fea9b1d98753169b0624829520359f2aa2ac4ed308c0f74` (886,879 B)
  - SHA-256 `lang-ko.33f7decaf5.js` `33f7decaf563bcf0831e6db1f220e2d039dc58904dfcb71c259a0f752d32ed75` (509,955 B)
  - SHA-256 `lang-ko.2a63598d75.js` `2a63598d75fd5523e33bebfafec33d02fc2da12c86224c831db6db81ae040f6d` (509,356 B)
- 공식 변경 기록: `notes/ko.json` 20건 + `notes/ko-old.json` 123건 = **143건** (직전 141건), 2026-10-10 ~ 2026-12-28
- 새 기록(모두 2026-12-28 파리 날짜 · 디스코드 게시는 12/29 새벽 KST):
  1. `🐛 v0.6.353 · 버그 수정` — X(트위터) 브라우저 저장 안내·Discord 온라인 저장 이어하기·X에서 Google 로그인 불가 안내·‘버그 신고’ 채널·가로 모드 초상 미리보기 (12/29 04:28 KST)
  2. `🐛 v0.6.352 · 버그 수정` — 트레이너 카드 초상 미리보기·빈 공간, 친구 우정 게이지, 교환 위시리스트 배지, 지하통로 타입 아이콘, 팀 선택 큰 포켓몬 (12/29 03:01 KST)

## 1. 바뀐 범위

| 항목 | 결과 |
|---|---|
| POKEDEX · EVOLUTIONS · MOVES · BASE_EXP · TYPES · KALOS · CONFIG · FORMS · STATUS | 직전과 **완전 동일** (스냅샷 deep diff 0건, `learnAll` 값 포함) |
| 언어 데이터(`lang-ko`) | 새 문자열 **8개**(프랑스어/한국어 4쌍)만 추가, 삭제 0 — X 브라우저 Google 로그인 안내·주소 복사 문구. 포켓몬·기술·이름 동일 |
| CSS | 클래스 집합 **완전 동일(2,752개)**. 규칙 7개 추가·6개 삭제 — 전부 트레이너 카드 접기/가로 모드와 지하통로 타입 축소 언어 한정 |
| 코드 | X(트위터) 감지·Google 로그인 안내 모달, 버그 신고 Discord 채널 링크, 우정 게이지 공식, 위시리스트 알림 배지 조건, PC 팀 선택 타일 크기 |
| 타입별 최강 딜러 TOP 5 | 번들 데이터가 v0.6.351과 같아 18타입 모두 변동 없음 (재계산 불필요) |
| 확장 데이터·시뮬레이터·DOM 셀렉터 | **영향 없음** (아래 8장) — 교환 데이터 `shiny-trade-data.js`의 빌드 표기만 `fcec65bbe0`으로 갱신 |

### 1.1 CSS 규칙 차이 (7 추가 / 6 삭제 → 실질 4묶음)

| 선택자 | v0.6.351 | v0.6.353 |
|---|---|---|
| `.tc-breg` | `container-type:inline-size` | `container-type:inline-size;overflow:clip` |
| `.tc-face` | `…;transition:visibility 0s 70ms` | `…;max-height:6000px;transition:visibility 0s 70ms,max-height 0s 70ms` |
| `.tc-flip.back .tc-face:not(.verso), .tc-flip:not(.back) .tc-face.verso` | `visibility:hidden` | `visibility:hidden;max-height:0;overflow:hidden` |
| `@media (max-height: 500px)` | (없음) | `.tc-pin.on>div{display:none}` 추가 |
| `@container (max-width: 300px) …` | `.ug-tl .ug-theme…`·`.ug-tl .ug-foes`·`.ug-tl .ug-foes .type` 축소 규칙이 모든 언어에 적용 | 기준 폭 310px로 바뀌고 **`:lang(ja)`에만** 적용 — 한국어 등 다른 언어는 타입 아이콘 원래 크기 |

## 2. X(트위터) 브라우저 — 저장 경고와 Google 로그인 안내

- 새 감지: `const Ns=/Twitter/.test(navigator.userAgent)` → `Cloud.inX`로 노출. Cloud 내보내기에 `inX: Ns`가 추가됐습니다.
- Google 로그인 버튼 처리: `t.Cloud.inX && N(null), t.Cloud.signIn("google")` — X 브라우저에서는 로그인 대신 안내 모달(`na-modal`)을 엽니다.
- 안내 모달 제목/문구(새 `lang-ko` 문자열): “Google ne marche pas dans X”(X에서는 Google을 쓸 수 없어) · “Pour garder ta partie, connecte-toi ici avec Discord. Ouvre ensuite cette adresse dans {app} et connecte-toi avec le même compte :” · “Ouvre cette adresse dans {app} pour te connecter avec Google, ou connecte-toi ici avec Discord :” · “Adresse copiée !”(주소를 복사했어!) — 게임 진행이 있으면 Discord 로그인·다른 브라우저 이어하기, 새 게임이면 Google/Discord 안내를 분기하고 현재 주소를 복사해 줍니다.
- 공식 변경 기록의 “Discord로 로그인하면 온라인에 저장 → Safari·Chrome에서 같은 Discord 계정으로 이어하기”에 해당하는 안내입니다.

## 3. 설정 ‘버그 신고’ Discord 채널

- 번들의 Discord 채널 링크가 `https://discord.com/channels/1558172928649207899/1558176197089689610` → `…/1577658665635291146`로 바뀌었습니다(`discord.gg/PZfZw2n3Vr` 초대 링크는 그대로).

## 4. 트레이너 카드 — 빈 공간·가로 모드 초상 미리보기

- 위 1.1 표의 CSS가 전부입니다. 보이지 않는 면(`.tc-flip` 뒤집힘 상태)의 `max-height:0;overflow:hidden`, 앞면 `.tc-face`의 `max-height:6000px`·전환, `.tc-breg`의 `overflow:clip`, 화면 높이 500px 이하에서 `.tc-pin.on>div{display:none}`.
- 새 클래스·DOM 구조 변화는 없습니다(클래스 집합 동일).

## 5. 친구 — 우정 게이지

- `FriendGifts`의 게이지 계산이 바뀌었습니다:
  - v0.6.351: `이전=레벨[k-1](없으면 0), 다음=LEVELS[k]`, 채움 `(points-이전)/(다음-이전)*100`
  - v0.6.353: `다음=LEVELS[k]`, 채움 `Math.max(0, Math.min(100, points/다음*100))` (최대 레벨이면 100%)
- 그래서 21 / 40 포인트면 52.5%로 절반을 조금 넘게 채워집니다. 남은 포인트 계산(`다음-points`)과 레벨 이름은 그대로입니다.

## 6. 교환 — 위시리스트 알림 배지

- 위시리스트와 맞는 세계 트레이너 오퍼를 모을 때, 이제 **오늘 그 희귀도의 이로치 교환을 모두 마친 경우**(`give_shiny && fe(give_id) <= 0`)를 배지 집계에서 제외합니다.
- `fe(p) = shinyLeft(p) − (오늘 올린 오퍼 중 이로치이면서 같은 희귀도 tier인 것의 수)` — 기존에 있던 “남은 오늘의 이로치 교환 수” 헬퍼를 그대로 씁니다.
- 오퍼 목록·후보 버튼·`.ot-wish-ic` 마크업은 그대로입니다.

## 7. 지하통로 타입 아이콘 · PC 팀 선택

- **지하통로**: 작은 화면에서 상대 타입 아이콘을 줄이던 `@container` 규칙이 `:lang(ja)`(310px)로 한정됐습니다. 한국어 UI에서는 작은 휴대폰에서도 타입 아이콘이 원래 크기로 보입니다.
- **팀 선택(이벤트 팀 창)**: PC 2열 타일 최대 크기가 `tileScale(id, 2, 72)` → **`tileScale(id, 2, 66)`**로 줄어 큰 포켓몬이 이름에 바짝 붙지 않습니다. 모바일(2열 92px·3열 132px) 분기는 그대로입니다.

## 8. 확장 앱 영향 점검 (v0.4.117)

| 점검 | 결과 |
|---|---|
| 데이터 스냅샷 (`game-data.js`·`dex-species-data.js`·`status-data.js`·`simulation-data.js` 등) | 번들 스냅샷 deep diff 0건, `CONFIG`도 변화 없음 → **갱신·시뮬레이터 수정 없음** |
| 시뮬레이터 공식 | 전투·채굴·교환·레이드·지하통로·키우미집·배틀타워 상수 변화 없음. 바뀐 것은 우정 게이지 표시 비율·위시리스트 알림 배지·팀 선택 타일 크기(표시)뿐이라 계산 입력·공식에 영향 없음 |
| 확장 DOM 셀렉터 | `extension/*.js`가 쓰는 선택자 토큰 171개 중 v0.6.351에 없던 33개(확장 자체 UI 클래스)를 뺀 게임 DOM 토큰은 새 번들·CSS에서도 모두 유지. 사라진 토큰 **0개**. CSS 클래스 집합도 2,752개 그대로 |
| 트레이너 카드·친구·교환·지하통로·팀 선택 | 확장이 꾸미는 대상(`.tc-*`·`.fg-g`·`.ot-*`·`.ug-tl .ug-foes`·`.pc-cell`)의 클래스·구조 변화 없음. CSS 변경은 시각 레이아웃만 |
| 교환 데이터 build 표기 | `extension/shiny-trade-data.js`·Safari 사본 2곳 `PokéCatch v0.6.353 (build fcec65bbe0)`·`build: "fcec65bbe0"`로 갱신 (상수 값은 v0.6.351과 동일) |

**결론: 번들 대조 결과 확장 데이터·시뮬레이터·DOM 셀렉터 영향 없음.** 빌드 표기만 갱신했고, 공략 게시판에 `#guide-patch-06353`·`#guide-patch-06352` 카드, `#guide-patch-notes` 143건 기준, InsomniacPillow의 `#guide-battle-tower-forms` 인포그래픽 카드를 반영했습니다.
