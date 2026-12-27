# 포케캐치 v0.6.342 번들 대조 — 제안 취소 수수료 안내·교환 가이드 문구·iPad 메뉴 (v0.4.99)

- 라이브 번들: `https://pokecatch-online.app/bundle/app.9cd34683c1.js` — v0.6.342, 빌드 `89eb0ac82c` (boot.js `BUILD`), CSS `app.dd1e1055b1.css`
  (직전: `app.69ed3ef602.js` — v0.6.341, 빌드 `2211e63b0a`, CSS `app.168d84015c.css`)
  - SHA-256 `app.9cd34683c1.js` `9cd34683c1bceb74f19f53de068e52e0629d502dc4a2f80499b1b9dacac8727b` (3,748,356 B)
  - SHA-256 `app.69ed3ef602.js` `69ed3ef6022f3442df2b899b8e1384fe3d2a2f35f79162f29a229f4ecad91bb2` (3,747,829 B)
  - SHA-256 `app.dd1e1055b1.css` `dd1e1055b1c9f85eb34aa94a5b796a9c6e9db74455ab2165901e759ba1abe71b` (857,222 B)
  - SHA-256 `app.168d84015c.css` `168d84015cce02490da8559c9aca0f8fdda8bd90c6f5fefab87c9039786ef59d` (857,122 B)
- 공식 변경 기록: `notes/ko.json` 20건 + `notes/ko-old.json` 119건 = **139건** (직전 138건), 2026-10-10 ~ 2026-12-27
- 새 기록(2026-12-27 파리 · 12/27 낮 KST): `🧭 v0.6.342 · 편의성 개선` — 한 줄 요약 "교환 수수료 설명이 더 알기 쉬워졌고, iPad 버그도 수정했어."

## 1. 바뀐 범위

| 항목 | 결과 |
|---|---|
| POKEDEX · EVOLUTIONS · MOVES · BASE_EXP · TYPES · KALOS · FORMS · STATUS | 직전과 **완전 동일** (스냅샷 deep diff 0건) |
| `CONFIG` | **변경 0건** (공식 기록에 없는 상수 추가·수정 없음) |
| 언어 데이터(`lang-ko`) | 포켓몬·기술·아이템 이름 1,461개 v0.6.34와 **동일** (UI 문자열은 번들 안) |
| 코드 | 교환 철회 창 수수료 경고, 게임 가이드 수요 표 위 안내 한 줄, iPad 메뉴 CSS, **미기재: 게임 시계 보정(`Clock`) 강화와 교환·도감 시간 계산의 `Clock.steady` 전환** |
| 타입별 최강 딜러 TOP 5 | 번들 데이터가 v0.6.341과 같아 18타입 모두 변동 없음 (재계산 불필요) |
| 확장 계산(시뮬레이터) | 변경 없음. `shiny-trade-data.js`는 빌드 표기만 갱신 |

## 2. 바뀐 코드

### 2.1 교환: 제안 철회 창의 수수료 경고 (공식 "제안 취소" 항목)

교환 화면의 내 제안 철회 확인 창 `zn(n)`에 `warn` 한 줄이 추가됐습니다.

```js
// v0.6.342 (새 문구)
warn: !O && n.paid > 0 && e("Tu perds les {n} ₽ de frais : ils ne sont rendus que si l'offre se termine sans preneur.", {n: B(n.paid)})
// O = !n.id (아직 서버에 올리지 않은 제안)
```

- 한국어 뜻: **“수수료 {n} ₽를 잃습니다. 수수료는 아무도 받지 않은 채 제안이 끝나야만 돌려받습니다.”**
- v0.6.341에는 이 `warn` 항목이 없었습니다(확인 창은 제목·설명·‘팀으로 복귀’ 사실·보관/철회 버튼만).
- 수수료 반환 로직 `on(n)`(`n?.paid>0`이면 지갑에 `moneyIn`·`unspend`)과 `paid` 필드, 수수료 금액 계산은 **변경 없음**. 이미 올린 제안을 사용자가 먼저 철회하면 `paid`가 돌아오지 않고, 아무도 받지 않고 제안이 끝날 때만 환불된다는 사실을 창에 미리 보여 주는 안내문 추가입니다.
- 같은 교환 화면의 다른 문구·버튼·수수료 공식은 그대로입니다.

### 2.2 게임 가이드 교환 페이지 — 수요 표 위 안내 문구 (공식 "가이드의 교환 페이지: 문구 조정")

`t.Guide`의 수요 표 설정(`WORLD_TRADE.ON` 분기)에 `note`가 추가됐습니다.

```js
// v0.6.342
note: e("Une offre a le plus de chances de partir dans le temps indiqué. Passé ce délai, ses chances diminuent.")
```

- 한국어 뜻: **“오퍼는 표시된 시간 안에 성사될 가능성이 가장 높습니다. 그 시간이 지나면 가능성이 낮아집니다.”**
- 렌더링은 기존 시장 분위기 표의 `note2`와 같은 `<p class="gd-note">` 경로로 통합됐습니다(`[rulesT, rules, rulesCls, rulesH, note]` 5번째 항목).
- v0.6.341에 공개된 수요 등급별 확률·시간표(수요 높음~아무도 원하지 않음)와 시장 분위기 효과표의 **수치·라벨은 그대로**입니다.

### 2.3 iPad — 왼쪽 메뉴 스크롤·잘림 수정 (공식 "🐛 버그 수정")

CSS 번들 `app.168d84015c.css` → `app.dd1e1055b1.css`에서 규칙 2개만 바뀌었습니다.

```css
/* v0.6.341 */
.side{top:var(--topbar-h);height:calc(100vh - var(--topbar-h))}
/* v0.6.342 */
.side{top:var(--topbar-h);height:calc(100vh - var(--topbar-h));height:calc(100dvh - var(--topbar-h))}
@media (pointer: coarse){.side{overscroll-behavior-y:contain}}
```

- 왼쪽 메뉴(`.side`) 높이를 동적 뷰포트(`100dvh`)로 잡아 iPad 브라우저 툴바 때문에 맨 아래 항목이 잘리던 문제를 고쳤습니다.
- 터치 기기(`pointer: coarse`)에서는 메뉴 스크롤이 바깥으로 넘치지 않게(`overscroll-behavior-y: contain`) 막았습니다. 나머지 CSS 규칙 7,060개는 동일합니다.

### 2.4 미기재 변경 — 게임 시계 보정(`Clock`) 강화와 `Clock.steady`

공식 기록에는 없지만 `t.Clock` 모듈과 이를 쓰는 교환·도감 계산이 바뀌었습니다.

- **새 동작**: `Clock.now()`가 호출될 때마다 실제 시계 진행(`Date.now()`)과 성능 시계 진행(`performance.now()`)의 차이를 계산합니다. 차이가 30초(`3e4`)를 넘으면
  - 서버 시각 요청이 진행 중이면 기준점만 갱신하고 시계 오프셋에서 그 차이를 빼고,
  - 진행 중이 아니면 저장된 기준으로 보정(`$e`)한 뒤 서버 시각을 다시 확인합니다.
- **새 API `Clock.steady()`**: 서버 시각을 아직 확인하지 않았고 저장된 마지막 시각(`localStorage["pokecatch.clock"]`)이 있으면 그 값으로 고정해 돌려주고, 확인이 끝났으면 보정된 `now()`를 돌려줍니다.
- **사용처**: 세계 트레이너 교환(`WorldTrade`)의 분위기·성사·남은 시간 계산, 도감 이로치 확률의 기준 시각(`BerryBites`), 교환 UI의 시간 표시와 만료 처리(`MarketFx`)가 `t.Clock?.steady?.() ?? Date.now()`로 전환됐습니다.
- 일일 초기화(`WorldTrade.day`)도 서버 시각이 확인된 상태(`Clock.sure`)에서 날짜가 뒤로 돌아가면 다시 맞추도록 보강됐습니다.
- **게임 규칙·상수에는 영향 없음**: `SHINY_MOOD`·`WORLD_TRADE`·수요·대기 공식, `CONFIG` 값은 v0.6.341과 같습니다. 확장은 이 시계를 계산에 쓰지 않으므로 변경 없음.

### 2.5 그 밖의 변경(게임 계산과 무관)

- 빌드마다 바뀌는 난독화 안티 디버그 페이로드(해시 시드·문자 코드 배열·`Symbol.for` 키·`Perf`/FX 모듈의 난독화 코드)가 새 빌드 값으로 회전했습니다. 게임 계산과 무관합니다.

## 3. 확장 반영 (v0.4.99)

- `extension/shiny-trade-data.js`(및 Safari 유저스크립트 2곳): `build` `2211e63b0a` → `89eb0ac82c`, 주석만 v0.6.342로 갱신. 상수와 수요·대기·시장 공식 변경 없음.
- `index.html`: 새 패치 카드 `#guide-patch-06342`, `#guide-patch-notes` 기준 v0.6.342·139건 갱신(v0.6.332 상세 → 한 줄 요약), 교환 안내 문단과 `#guide-patch-market`에 철회 수수료·가이드 문구 반영, 버전 배지 v0.4.99.
- 회귀 테스트 `tests/v06342-trade-fee-guide.test.cjs` 5개 추가(총 113개). `tests/v0634-shiny-trade-data.test.cjs`·`tests/v06341-elite-chroma-knobs.test.cjs`는 빌드 기대값만 v0.6.342로 갱신.
- Chrome ZIP 276엔트리 재빌드, Safari 유저스크립트 동기화.
