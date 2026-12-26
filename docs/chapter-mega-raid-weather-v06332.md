# 포케캐치 v0.6.332 번들 대조 — 챕터 메가 레이드 날씨 출현 (v0.4.91)

- 라이브 번들: `https://pokecatch-online.app/bundle/app.c66a5bfb29.js` — v0.6.332, 빌드 `e2057e16bb`
  (직전: `app.b8edcb9121.js` — v0.6.331, 빌드 `3590dc75ba`)
- 공식 변경 기록: `notes/ko.json` 20건 + `notes/ko-old.json` 116건 = **136건** (직전 135건), 2026-10-10 ~ 2026-12-26
- 새 기록(2026-12-26): `🐛 v0.6.332 · 버그 수정` — "챕터의 메가 레이드가 이제 항상 해당 날씨에 맞춰 나타나. / 챕터의 메가 레이드: 해당 날씨가 되어도 레이드가 나타나지 않을 때가 있었어(메가야도란, 메가샤크니아, 메가얼음귀신). 버그를 수정했어."

## 1. 바뀐 범위

| 항목 | 결과 |
|---|---|
| POKEDEX · EVOLUTIONS · MOVES · BASE_EXP · TYPES · KALOS · FORMS · STATUS | 직전과 **완전 동일** (스냅샷 해시 비교, deep diff 0건) |
| `MegaChapters.RAIDS` (10종: key·mega·reg·chapter·at·when·power·hp) | 동일 |
| `CONFIG` | **`WORLD_TRADE.SHINY_NEW`: `[[0, .05]]` → `[[0, .15]]`** 한 곳 (공식 기록에 없는 상수 변경) |
| 코드 | `MegaChapters` 모듈의 등장 판정(`active`)·시간창(`here`)만 변경 |

## 2. 바뀐 코드 (게임 `MegaChapters`)

v0.6.331:

```js
function m(key, slot) { /* "mraid:<key>|<slot>" < 0.075 연속 길이, 홀수면 등장 */ }
const active = (key, slot) => m(key, slot) || (m(key, slot - 1) && roamBuff(slot - 1));
// here(): until = endsAt() + (다음 시간대도 active ? 1시간 : 0), ep = m(key,slot) ? slot : (m(key,slot-1) ? slot-1 : slot)
```

v0.6.332:

```js
const WEATHER_WHEN = ["rain", "snow"];
const weatherMatch = (raid, slot) => WEATHER_WHEN.includes(raid.when)
  && WEATHER.roll(nodeOf(raid), slot) === raid.when;          // 노드의 자연 날씨 롤
const he = (key, slot) => m(key, slot) || weatherMatch(raidOf(key), slot);
const active = (key, slot) => he(key, slot) || (he(key, slot - 1) && roamBuff(slot - 1));
// here(): 연속으로 active인 시간대를 앞으로 최대 12개까지 세어 until = endsAt() + H*SLOT_MS,
//         거꾸로 최대 12개까지 세어 ep(시작 시간대)을 정한다.
```

- `WEATHER.roll(node, slot)`(= 내부 `Fe`)은 그대로: 노드 기후(`rt`, `REGION_OFF`·`REGION_WEIGHTS` 적용)이 있어야 하고,
  `ch<chapter>|<slot>` 해시 `< 0.54` 연속 길이가 홀수일 때만 날씨가 있고, 장 전체 기후 합(`F(ch)`)에서 뽑아(밤에는 `sun` 제외)
  노드 기후로 검증(`TRANSLATE` 폴백)합니다.
- `when`이 `storm`·`blizzard`인 raid(메가갸라도스·메가앱솔·메가썬더볼트·메가눈설왕)는 자연 날씨가 `calm`으로 각각 `rain`·`snow`로 바뀌어 표시되므로 대상이 아니고, `gale`(메가피죤투·메가파비코리)은 자연 날씨에 없습니다. 그래서 공지에 적힌 3종만 영향을 받습니다.

## 3. 세 raid의 장·절 기후 (번들에서 추출)

| 스톤 | 보스 | 장 · 노드 | when | salt | 노드 기후 `rt(node)` | 장 종합 기후 `F(ch)` |
|---|---|---|---|---|---|---|
| `slowbronite` | 메가야도란 | 관동 · Badge Âme · Route 12-13 (`bg lake`) | rain | `ch4` | `{rain:3, storm:1}` | `{rain:8, storm:2}` |
| `glalitite` | 메가얼음귀신 | 호연 · Mont Mémoria · Sommet du Mont Mémoria (`{fog:3, rain:1, snow:1}`) | snow | `ch38` | `{fog:3, rain:1, snow:1}` | `{rain:8, sun:5, storm:2, fog:3, snow:1}` |
| `sharpedonite` | 메가샤크니아 | 호연 · Badge Esprit · Route 124 (`bg pier`) | rain | `ch39` | `{rain:3, sun:1, storm:1}` | `{rain:6, sun:5, storm:1.5}` |

- 관동은 `REGION_OFF.kanto = ["sun"]`이라 `sun`이 빠진 값입니다. 세 장 모두 `day`(실내 고정 낮) 장이 아니고, 세 노드는 `indoor`가 아닙니다.
- 2026-12-01부터 120일(2,880시간) 모의 비교:

| 스톤 | 기존 해시 판정만 | v0.6.332 (해시 또는 노드 날씨) |
|---|---|---|
| slowbronite (메가야도란) | 177시간 | **947시간** |
| glalitite (메가얼음귀신) | 202시간 | **254시간** |
| sharpedonite (메가샤크니아) | 202시간 | **807시간** |

- 나머지 7종의 등장 시간대는 종전과 같습니다(해시 판정 그대로).

## 4. 확장·사이트 반영 (v0.4.91)

- `daily-field-data.js` / `extension/daily-field-data.js` — `megaChapter: {weatherWhen: ["rain","snow"], raids: {slowbronite, glalitite, sharpedonite}}`(위 표의 `ch`·`climate`·`node`).
- `daily-field.js` / `extension/daily-field.js` / Safari 유저스크립트(내장 사본) — `megaRaidWeather(raid, slot, hourAt)`(게임 `WEATHER.roll` 이식) 추가, `megaRaidActive(key, slot, hourAt)`가 해시 판정에 비·눈 노드 날씨 일치를 더해 판정.
- `briefing.js` / `extension/guide/briefing.js` — `megaRaidWindows`가 `dailyField.megaRaidActive(key, slot)`를 사용(자체 `mraid:` 계산 제거).
- `roster.js` `mapRotationWeather`·`rotomWeather`·`rotomRaidActive` — 변경 없음. 새 조건이 참인 시간대의 자연 날씨는 이미 raid의 `when`과 같아 지도 스톤 순회 날씨 결과가 같고, 로토무 쪽 `megaCalm`은 메가눈설왕(`blizzard`)뿐이라 대상이 아닙니다.
- 모델 검증: 번들 데이터로 만든 기준 구현과 확장 `megaRaidActive`·`megaRaidWeather`를 120일 전 시간대에서 비교해 불일치 0건. 고정 구간(2026-12-26 00:00 KST부터 72시간) 비트열을 `tests/chapter-mega-raid-weather.test.cjs`의 골든으로 넣었습니다.
- 타입별 최강 딜러 TOP 5: v0.6.332 번들로 재계산해 18타입 모두 v0.6.331 결과와 동일(변경 없음).

## 5. 참고 (공식 기록에 없는 변경)

- `CONFIG.WORLD_TRADE.SHINY_NEW` `[[0, .05]]` → `[[0, .15]]` — 세계 트레이너 교환의 이로치 오퍼 생성에서 `newKeep`(티어별 이로치 도감 비율로 계산) 값이 0.05에서 0.15로 오릅니다. v0.6.33의 "교환으로 얻는 이로치 비중 조정"과 같은 맥락의 후속 수치로 보이지만 공식 기록에는 없습니다.
