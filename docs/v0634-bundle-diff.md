# 포케캐치 v0.6.34 번들 대조 — 키우미집 마나피 퀘스트·교환 규칙 정리 (v0.4.93)

- 라이브 번들: `https://pokecatch-online.app/bundle/app.dcec7d513c.js` — v0.6.34, 빌드 `3a36937a76` (boot.js `window.BUILD`), CSS `app.ab4a90f7c1.css`
  (직전: `app.c66a5bfb29.js` — v0.6.332, 빌드 `e2057e16bb`)
  - SHA-256 `app.dcec7d513c.js` `dcec7d513cc8e3afb8e151cc4789b906e0697693f03aaa607b09e25ece2aa7db` (3,742,953 B)
  - SHA-256 `app.c66a5bfb29.js` `c66a5bfb2905558a9461b7262ca97c0689b6693031aa5c8d346c11de140b5734` (3,733,754 B)
- 공식 변경 기록: `notes/ko.json` 20건 + `notes/ko-old.json` 117건 = **137건** (직전 136건), 2026-10-10 ~ 2026-12-26
- 새 기록(2026-12-26 파리 · 12/27 04시경 KST): `✨ v0.6.34 · 새 기능` — 한 줄 요약 "키우미집에 새 퀘스트가 생기고, 여러 버그를 고쳤어."

## 1. 바뀐 범위

| 항목 | 결과 |
|---|---|
| POKEDEX · EVOLUTIONS · MOVES · BASE_EXP · TYPES · KALOS · FORMS · STATUS | 직전과 **완전 동일** (스냅샷 deep diff 0건) |
| `CONFIG` | **4곳 추가** — `PENSION.SHINY_LOCK [490]`, `UNDERGROUND.RECORD_FROM 1796688000000`, `WORLD_TRADE.SHINY_MORE 3`, `WORLD_TRADE.SHINY_MYST {...}` (공식 기록에 없는 상수, 아래 4절) |
| 코드 | 키우미집(알·오프라인 사탕 XP), 세계 교환(이로치 오퍼 생성·미스터리·일반 모습 조건), 지하통로 기록, 알 메시지 표시 시간, 이미지 재시도·레이아웃 |
| 타입별 최강 딜러 TOP 5 | v0.6.34 번들로 재계산 — 18타입 모두 v0.6.332와 **동일** |
| 확장 계산(시뮬레이터) | 수요 등급·대기 시간·가중치·전투·레이드·지하통로 상수 변경 없음. `shiny-trade-data.js` 상수 스냅샷만 v0.6.34로 동기화 |

## 2. 바뀐 코드

### 2.1 키우미집 — 마나피 두 번째 퀘스트 (새 기능)

- 신오 수로 3곳(`Chenal 220` · `Chenal 223` · `Chenal 226`)의 `loot`에 `"egg:490:shiny"` 추가:
  `{p:1, sure:true, badge:"Maître Sinnoh", after:490, eggs:100, team:[490], shiny:true, plain:"…", text:"…"}`
- 도감 페이지 퀘스트 표시: `questEggs("egg:490:shiny", badge, after)` — `after=490`이면 **마나피 알을 얻은 시점(알 번호) 이후 부화한 알 수**부터 세므로, 이미 마나피가 있어도 그 뒤 부화한 알이 세어진다.
- 알 받기(`Yo(...)`)가 `shiny` 플래그를 받아 대기 목록(`wait`)과 알 개체에 `shiny:true`를 기록. 부화 시 `so`/`shiny`/`SHINY_LOCK` 순으로 이로치 여부를 결정.
- 마나피가 이로치뿐이면(`lacksPlain(490)`) 두 번째 알은 `plain`(일반)으로 지급.
- `PENSION.SHINY_LOCK: [490]` — 490(마나피)은 알 부화 이로치 판정(`ro(m)`)에서 항상 false. 첫 번째 마나피 알(`egg:490`, 알 20개)은 일반만 나오고, 두 번째 퀘스트 알만 확정 이로치.

### 2.2 키우미집 — 오프라인 사탕 경험치 계산 수정

v0.6.332: 오프라인 사탕 수 `Nn`을 한 번에 `ya(...)`로 반영.
v0.6.34: 사탕을 하나씩 순서대로 `Ya(계열, mult, pool)`로 먹이며 `level`·`levels`·`evolve`를 누적(`fed` 맵)한 뒤 이벤트(`{type:"candy", id, n:k*mult, family, amount, fed:[...]}`)로 반영. 오래 비워 둘 때 경험치가 훨씬 적게 나오던 문제 수정.

### 2.3 세계 트레이너 교환

- **일반 모습 보유 조건 삭제**: v0.6.332의 `normalCaught(...)` 검사 전부 제거 — 거래 화면의
  `"Capture d'abord un {name} normal pour recevoir sa version shiny."` 차단 메시지 삭제, `haveT`는 "이로치를 보유한 종" 기준으로 변경.
  `shinyTradeOk`(퀘스트·NO_SHINY·퀘스트 이로치 조건)와 수요·대기 공식은 그대로.
- **이로치 오퍼 생성 확대**: `ee(...)`(트레이너 오퍼 배치 생성)에 `perMin × BOARD_SHINY(0.2) × SHINY_MORE(3)` = `perMin × 0.6`개의 **확정 이로치 배치**를 추가 생성(기존 무작위 20% 위에 더해짐).
- **미스터리 이로치**: 새 `SHINY_MYST` 상수(`EVERY [7.5,15,10]` · `FIRST [2,8]` · `P [0.02,0.108]` · `BANDS [[0.8,1.25],[0.5,1],[0,0.8]]` · `POP [1/3,2/3]`)로 `mystPop`·`mystPick`(대기 중 시점별 후보 선택)·진행(`te`)을 계산. 오퍼에 `myst`·`mb`·`pop` 필드.
- **새 이로치 기록**: 세이브 `S.shinyNew`가 `[종ID, 시각]` 배열로 바뀌어 최근 `LIFE_MAX+5`분 안에 처음 얻은 이로치를 "신규 보유" 집계에서 제외(`newKeep` 계산용). 구버전 숫자 값 마이그레이션 포함.
- 가이드 문구의 이로치 교환 유지 시간은 `SHINY_LIFE/60`(180분 = 3시간)으로 표시 수정.

### 2.4 지하통로 기록 초기화

- `UNDERGROUND.RECORD_FROM = Date.UTC(2026, 11, 8)`(2026-12-08 00:00 UTC, 한국 12/8 09:00).
- 기록 함수 `Ge(depth, start)`: `top = max(top, depth)`는 항상 갱신, `best`는 `start >= RECORD_FROM`일 때만 갱신. 표시용 기록은 `max(top, best)`.
- 출발 층·의상·`vein`(주얼 광맥) 테두리 데이터는 그대로. 난이도 상수(`DEEP_FROM`·`DEEP_OVER` 등) 변경 없음.

### 2.5 그 밖의 수정 (UI·표시)

- 길에서 받은 알 메시지: `toast(text, 1400, "item")` → `toast(text, 1400, "item", 2600)`(×3 속도에서도 충분히 표시).
- 이미지 `error` 리스너에서 자동 재시도 추가, iPhone·iPad 배경·큰 이미지 CSS 수정, 같은 줄 글자 높이·챕터 보상 금액만 표시, 프랑스어 큰 숫자 천 단위.
- `Perf` 모듈의 안티 디버그 해시·`cloud` 재연결(`toolCut` RPC 필터) 등은 서버·진단용으로 게임 계산과 무관.

## 3. 직전 v0.6.33 잠수함 변경 (이번에 안내에 보강)

- `LEAGUE_TRAINERS.xp = {kanto:2.4, johto:2.2, hoenn:2, sinnoh:2, unova:2, kalos:2}`는
  `c.league && !regionDone(region)`일 때만 곱해진다(v0.6.332에서도 동일).
- 즉 **그 지방 리그를 클리어하면 리그 트레이너 XP 배율이 ×1.0**으로 떨어진다(관동 ×2.4 → ×1.0). `regionDone(key)`는 해당 지방의 리그 챕터가 모두 끝났는지다.
- 확장의 오프라인 리그 파밍 계산(`farmReplayXp` — 완료한 리그의 일반 트레이너 표본 XP를 첫 클리어 배율로 나눔)은 v0.4.89에서 이미 이 규칙을 반영하고 있었다. 공략 게시판에는 이번 v0.4.93에서 표기했다.

## 4. 공식 기록에 없는 CONFIG 추가 4곳 (v0.6.332 → v0.6.34)

| 키 | 값 | 의미 |
|---|---|---|
| `PENSION.SHINY_LOCK` | `[490]` | 마나피 알은 부화로 이로치 불가 |
| `UNDERGROUND.RECORD_FROM` | `1796688000000` (`Date.UTC(2026,11,8)`) | 이 시각 전 시작 탐험의 깊이는 `best`에 반영 안 함 |
| `WORLD_TRADE.SHINY_MORE` | `3` | 트레이너 확정 이로치 배치 `perMin × BOARD_SHINY × 3` |
| `WORLD_TRADE.SHINY_MYST` | `{"EVERY":[7.5,15,10],"FIRST":[2,8],"P":[0.02,0.108],"BANDS":[[0.8,1.25],[0.5,1],[0,0.8]],"POP":[1/3,2/3]}` | 미스터리 이로치 오퍼 계산 값 |

## 5. 확장 반영

- `extension/shiny-trade-data.js`(+ Safari 유저스크립트 두 사본): `build` `3590dc75ba` → `3a36937a76`, `shinyNew` `[[0,0.05]]` → `[[0,0.15]]`(v0.6.332 변경분), `shinyMore: 3`, `shinyMyst` 추가.
- `shiny-trade-plan.js`의 수요·대기·가중치 계산은 변경 없음(공식 동일).
- 회귀 테스트 `tests/v0634-shiny-trade-data.test.cjs` 3개 추가.
