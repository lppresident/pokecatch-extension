# 포케캐치 v0.6.42 번들 대조 — 트레이너 20만 명 이벤트 · 최적화 엔진 개편 · 지하통로 테마 변경 · 가이드 9페이지 (v0.5.43)

- 라이브 번들: `https://pokecatch-online.app/bundle/app.5af94fde34.js` — v0.6.42, 빌드 `25df107092` (`boot.js BUILD`), 4,542,533 B
  (직전: `app.b24eef4629.js` — v0.6.41, 빌드 `8d943327fc`, 4,492,859 B)
- 공식 변경 기록 `notes/ko.json` 최신 항목 `✨ v0.6.42 · 새로운 기능` (2027-01-01, 2027-01-02 07:07 KST 게시)
- 방법: IIFE 본문을 최상위 문장 51덩어리로 나눠 정규화 토큰 비교, `POKEDEX`·`MOVES`·`CONFIG`·`FORMS`·`ELITE_ADJ`·`ELITE_CHROMA`는 번들에서 직접 평가해 이전/이후 스냅숏을 deep-diff.

## 1. 바뀐 범위

| 항목 | 결과 |
|---|---|
| `POKEDEX` 910종 (stats·learn·`learnAll` 빌더) | **0건 차이** |
| `MOVES` 685 · `EVOLUTIONS` · `BASE_EXP` · `TYPES` · `KALOS` · `STATUS` · `SPECIALS` · `UNOWN` · `FORMS` | **완전 동일** → 18타입 최강 딜러 TOP 5 · 종합 스텟 TOP 5 변동 없음 |
| `ELITE_ADJ` 89키 · `ELITE_CHROMA` 90키 | **0건 차이** — 엘리트·색이 다른 보스 배율 변경 없음 |
| `CONFIG` | **6건** — `FETE200` 신설, `UNDERGROUND.THEME_REROLL` 신설, `WHATS_NEW.FROM`·`SHOW` |
| 동작 변경 | 지하통로 테마 전체 변경, 색다른 메타몽 이관, 나무열매 버프 `side`, 가이드 버튼·9페이지, 진화 선택, 교환 지방 규칙·회색 표시, 파일 게임 가져오기, 온라인 저장 충돌 |
| 확장 반영 | `daycare-xp.js` · `expedition-loot.js` · `simulation-popup.js` (아래 5절) |

## 2. `CONFIG` 변경 6건

```json
FETE200:            {"ON": true, "FROM": "2027-01-02T00:00:00+01:00", "DAYS": 14}
UNDERGROUND.THEME_REROLL: 20
WHATS_NEW.FROM:     1798673400000 → 1798844400000
WHATS_NEW.SHOW:     ["pension","arceus","mega"] → ["fete","optimiser","souterrain"]
```

- `FETE200`은 「트레이너 20만 명」 이벤트(1/2 파리 자정부터 14일)입니다. 기존 `FETE`(10,000명)는 그대로 남아 있고, `bs.Fete` 모듈이 `FETE200 || FETE`를 함께 읽어 **이벤트 이름을 “Fête des 200 000 / 10 000”로 분기**합니다.
- 지하통로 테마 전체 변경 비용: `THEME_REROLL * ((+save.rr || 0) + 1)` → **20 / 40 / 60 …**, `rr`(오늘 바꾼 횟수)은 저장되며 하루 단위로 초기화됩니다.

## 3. 동작 변경 (패치노트 → 코드 대응)

### 3.1 최적화 엔진
- 개발자 설명: 실제 배틀 **935팀** 검증으로 이전 대비 약 **1.5배** 승률, 예상 오차 4~9%p → **약 1%p**.
- 쓰는 곳에 **엘리트 리그**가 추가되고, 오늘의 레이드·메가 레이드 **포획 승률**, 지하통로·사탕 공장 **예상 층**, 포록 보스 **예상 단계**가 표시됩니다.
- 친구 대여 1마리 허용, 키우미집·지하통로 파견 개체 제외 — 확장의 편성 추천과 같은 방향이라 **확장 계산 로직은 그대로** 둡니다.

### 3.2 지하통로
- 비어 있는 모든 자리 테마 전체 변경(2절), **「추천 포켓몬」 12마리**(테마별 최적), 시작 층·보너스가 「출발」 옆으로 이동.
- 팀 편성 규칙(전설 1·메가 1)은 그대로 — 확장 `expedition.js`의 `teamApart`/`profile.mega` 검사와 일치합니다.

### 3.3 가이드·편의성
- 상단 `?` → **가이드 버튼**(`gd-btn`, `Guide.open(page)`), 페이지 9개 추가(이벤트·월드 보스·전설 메가 레이드·사탕 공장·전설의 구역·엘리트·가방·배지 케이스·업적).
- 진화 선택 창, 교환 지방 규칙(그 지방에서 얻은 개체는 리그 승리 전에도 제시 가능), 한도·중복 회색 표시, 파일 게임 가져오기(14일 보관·되돌리기), 온라인 저장 충돌 안내.
- 키우미집: 도우미 카드에 준비된 주스·부화 횟수, 애니메이션 꺼짐 표시, 큰 화면 전체 너비.

### 3.4 버그 수정
- **색다른 메타몽**: 전용 자리(`lay:1`)에 있으면 **빈 도우미 자리로 옮기고**(색다른 알 배율 유지), 자리가 없거나 같은 효과를 이미 다른 도우미가 쓰고 있으면 PC로 복귀 — `ul()`가 `supIn` 여부와 무관하게 매 실행마다 처리합니다.
- **나무열매 버프 지방 분리**: 버프 객체에 `side`를 저장하고, 여행 시 `stash.buffs`와 현재 지방 버프를 서로 옮기지 않습니다(`R(side)` 스왑·`Hn()` 귀환에서 `buffs` 교체). 예전 세이브는 첫 로드에서 `stash.buffs`가 없으면 현재 버프 중 `side:"from"`만 stash로 옮깁니다.
- 지하통로·전설의 구역에서 예전 팀을 다시 써도 메가진화는 한 팀 1마리, 모험 반복 아님 챕터 유지, 상단 바 지방 표시, 게임코너 경품 지방 고정, 지라치 소원 애니메이션, 아르세우스 타입 전환, iPhone 바 위치.

## 4. DOM·훅 확인

확장이 쓰는 선택자는 모두 그대로입니다: `#evt-pick`·`#evt-pick-head`·`#evt-team`·`#evt-pc`·`#evt-lend`·`#evt-lv`·`.rc-hero`·`.rc-grp[data-raid-slot]`·`.lz-hero`·`.lz-elite`·`[data-lz-moves]`·`[data-lz-elite]`·`.mp-chips`·`.fg-g`·`#tower-root .map-region.tw`·`.ot-pair .ot-box.get`·`.ot-pickdlg button.ot-cell`·`.pc-cell[data-uid]`·`.sprbox img`·`.cr-type [data-type]`.
새로 생긴 `dc-sum > .gd-btn`(가이드 버튼)은 확장이 건드리지 않는 영역입니다.

## 5. 확장 반영 목록

- `extension/daycare-xp.js` — v0.6.42 `ul()`의 **색다른 메타몽 도우미 이관**을 스냅숏 이관 단계에 추가(도우미 자리 상한 `daycarePensionOpen("support")`·같은 효과 보유 여부 확인 후 `lay` 해제 또는 PC 복귀), 헤더 주석을 v0.6.42 빌드로 갱신.
- `extension/expedition-loot.js` — `expeditionThemeReroll`(20조각, +20씩)과 `expeditionThemeRerollCost(rerollsToday)` 추가.
- `extension/simulation-popup.js` — 제외 테마를 쓰는 지하탐험 결과에 게임의 테마 전체 변경 비용 안내 한 줄 추가.
- `content/guide-board.json` — `#guide-patch-0642` + 디코 신규 공략 5장(`#guide-shiny-diancie-0102`, `#guide-shiny-mewtwo-0102`, `#guide-shiny-latias-latios-0102`, `#guide-shiny-kyogre-groudon-rayquaza-0102`, `#guide-legendary-pity-0102`) 46→52장, `#guide-update-notes` 요약 24건·v0.6.42.
- `assets/guide-0102/*.webp` 9장(원본 3550px → 1200px webp)과 `assets/source-thumbnails/*-thumb.webp` 9장.
- `index.html` — `#sources` 9건 추가(23→32), 버전 표기 v0.5.43, 사이트 버전 v2027.01.02, 업데이트 기록 항목.
- `extension/native-guide-data.js` 재생성, Safari 유저스크립트 내장 사본 동기화, Chrome ZIP 재빌드, `manifest.json`·`downloads/extension-version.json` 0.5.43.
- 테스트: `tests/v0642-sync-and-guides.test.cjs` 추가, 카드·출처 수를 세던 기존 테스트 갱신.

## 6. 확장에 넣지 않은 것

- **교환 지방 규칙**(그 지방에서 얻은 개체는 리그 승리 전에도 제시 가능)은 확장이 계산하는 경로·쿼터와 무관합니다(입수 지방 정보는 세이브에 없음) — 게임 UI의 회색 표시가 그대로 판단합니다.
- **최적화 엔진**은 게임 내부 계산이라 확장 시뮬레이터와 별개입니다. 확장은 자체 표본 시뮬레이션을 유지합니다(승률 차이 안내 문구는 공략 카드에 있음).
