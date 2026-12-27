# 포케캐치 v0.6.341 번들 대조 — 전설 메가 이로치 조정·교환 편의성 (v0.4.95)

- 라이브 번들: `https://pokecatch-online.app/bundle/app.69ed3ef602.js` — v0.6.341, 빌드 `2211e63b0a` (boot.js `BUILD`), CSS `app.168d84015c.css`
  (직전: `app.dcec7d513c.js` — v0.6.34, 빌드 `3a36937a76`)
  - SHA-256 `app.69ed3ef602.js` `69ed3ef6022f3442df2b899b8e1384fe3d2a2f35f79162f29a229f4ecad91bb2` (3,747,829 B)
  - SHA-256 `app.dcec7d513c.js` `dcec7d513cc8e3afb8e151cc4789b906e0697693f03aaa607b09e25ece2aa7db` (3,742,953 B)
- 공식 변경 기록: `notes/ko.json` 20건 + `notes/ko-old.json` 118건 = **138건** (직전 137건), 2026-10-10 ~ 2026-12-26
- 새 기록(2026-12-26 파리 · 12/27 08시경 KST): `🧭 v0.6.341 · 편의성 개선` — 한 줄 요약 "교환 준비가 더 쉬워졌고, 버그도 수정했어."

## 1. 바뀐 범위

| 항목 | 결과 |
|---|---|
| POKEDEX · EVOLUTIONS · MOVES · BASE_EXP · TYPES · KALOS · FORMS · STATUS | 직전과 **완전 동일** (스냅샷 deep diff 0건) |
| `CONFIG` | **변경 0건** (공식 기록에 없는 상수 추가·수정 없음) |
| 코드 | 엘리트 이로치 배율표 8종 추가, 교환 화면 개편, 게임 가이드 교환 페이지 수요·시장 표, 도감 장소 → 챕터 바로 열기, 키우미집 시간 줄바꿈, iPhone·iPad 오래된 캐시 정리 |
| 타입별 최강 딜러 TOP 5 | 번들 데이터가 v0.6.34와 같아 18타입 모두 변동 없음 (재계산 불필요) |
| 확장 계산(시뮬레이터) | `shinyEliteKnobs` 8종 추가. 확률·전투·레이드·지하통로 상수 변경 없음. `shiny-trade-data.js`는 빌드 표기만 갱신 |

## 2. 바뀐 코드

### 2.1 전설 메가 레이드 이로치 배율 (공식 "⚖️ 밸런스" 항목의 실제 내용)

`t.Elite`의 상대 능력치 계산 `F(target, zone, tier, chroma)`:

```js
[ht, oa] = (Ie[zone] || Ie[target] || Ie[cfg.chromaOf])?.[tier-1] || [1,1]   // 엘리트 I~V 배율 (변경 없음)
[ma, Nt] = chroma && (De[zone] || De[target] || De[cfg.chromaOf]) || [1,1]   // 색이 다른(이로치) 추가 배율
hp = BASE.hp * ht * ma * HP[tier];  power = BASE.power * oa * Nt * POWER[tier]
```

- `De`(색이 다른 배율표)에 **전설 메가 8종이 새로 추가**됐습니다. v0.6.34까지는 이 8종이 표에 없어 기본값 `[1, 1]`(×1.0)이었습니다.

| 종 (게임 ID) | HP 배율 | 공격력 배율 |
|---|---|---|
| 메가뮤츠X (`71501`) | ×0.8 | ×0.965 |
| 메가뮤츠Y (`71502`) | ×0.8 | ×0.97 |
| 메가라티아스 (`73801`) | ×0.8 | ×0.97 |
| 메가라티오스 (`73811`) | ×0.8 | ×0.98 |
| 원시가이오가 (`73821`) | ×0.8 | ×0.96 |
| 원시그란돈 (`73831`) | ×0.8 | ×0.96 |
| 메가레쿠쟈 (`73841`) | ×0.8 | ×0.96 |
| 메가디안시 (`77191`) | ×0.8 | ×0.96 |

- 일반(비이로치) 버전, 엘리트 I~V의 `Ie` 배율표(70종)는 변경 없습니다.
- 확장 `simulation-worker.js`의 `elite && screen.chroma` 계산(`boss.hp … * shinyHp`, `power: powerFactor * shinyPower`)이 같은 `shinyEliteKnobs` 표를 쓰므로, 이 8종 이로치 전설 메가 레이드 시뮬레이션에 자동 적용됩니다.

### 2.2 교환 화면 개편

- **내 제안 탭에서 바로 제안 만들기**: ✨ Shiny 버튼(`ot-kind`, `data-shiny`, `aria-pressed`)으로 일반/이로치 목록을 그 자리에서 전환.
- **내 제안 한 줄 표시**: 진행 중 제안 카드 `ot-link on mini` (미니 한 줄 레이아웃), 내 제안 목록 `ot-mybox` 그리드.
- **받고 싶은 포켓몬 고르기**: 내 포켓몬을 먼저 고르면 종을 수요 순으로 정렬(`ot-dem-sep` 구분선), 필터(`ot-pick-sf`)로 **수요(Demande)·지방(Régions)·도감 미등록(Manquants au Pokédex)**만 표시.
- 새 필터 문구: `Demande`, `Régions`, `Pokédex`, `Manquants au Pokédex`; 수요 등급 이름 4개(`Personne n'en voudra`·`Peu demandé`·`Demandé`·`Très demandé`)는 v0.6.34와 동일.

### 2.3 게임 가이드 교환 페이지 — 수요·시장 확률표 (새 문구)

게임 가이드 `Échanges` 페이지에 `La demande`(수요)와 `Le marché`(시장) 표가 추가됐습니다.

**수요 등급별 성사 확률 · 대기 시간** (일반 / 이로치):

| 수요 | 일반 | 이로치 |
|---|---|---|
| Très demandé (수요 높음) | 100% · 1~5분 | 100% · 10~40분 |
| Demandé (수요 있음) | 100% · 5~25분 | 40~50% · 10분~1시간 30분 |
| Peu demandé (수요 낮음) | 95~100% · 20분~1시간 | 5~20% · 1~3시간 |
| Personne n'en voudra (아무도 원하지 않음) | 끝나면 포켓몬·수수료 반환 | 끝나면 포켓몬·수수료 반환 |

**시장 분위기 효과** (매시간 바뀌고 전 세계 동일, 이로치 오퍼에만):

| 분위기 | 받을 수 있는 이로치 오퍼 (Offres shiny pour toi) | 내 이로치 오퍼 (Tes offres shiny) |
|---|---|---|
| 조용 (calme) | −35% | 덜 자주 · 최대 40% 느리게 |
| 보통 (normal) | 효과 없음 | 효과 없음 |
| 활발 (animé) | +25% | 더 자주 · 최대 1.6배 빠르게 |
| 북적 (affluence) | +75% | 더 자주 · 최대 2.5배 빠르게 |

- ※ 위 표는 게임 가이드 문구 그대로입니다. 클라이언트 상수 `WORLD_TRADE.SHINY_MOOD`(분위기 확률 15·60·20·5%, 성사 확률 배율 0.3·1·2·3, 속도 배율 0.6·1·1.6·2.5)와 `WORLD_TRADE`·수요·대기 공식은 v0.6.34와 **동일**합니다. 속도 배율(0.6·1.6·2.5)은 가이드의 "40% 느리게 / 1.6배 / 2.5배"와 일치하고, −35%·+25%·+75%에 정확히 대응하는 별도 상수는 번들에 없습니다(가이드 표기 그대로 안내).

### 2.4 도감(휴대폰) — 발견 장소를 누르면 챕터 페이지 바로 열기

`t.Screens.map.open(region, chapter)`가 챕터를 받으면 지도 첫 화면(0단계)을 건너뛰고 **챕터 상세(2단계)**로 바로 엽니다.

- v0.6.34: `open(region, chapter = null) { …, depth = 0, App.show("map") }`
- v0.6.341: `open(region, chapter = null) { …, depth = chapter != null ? 2 : 0, App.show("map") }`

도감 카드 `Où le trouver`(발견 장소)의 `li[data-ch]` 클릭이 같은 함수를 호출하므로, 목록을 한 번 더 거치지 않고 해당 챕터 페이지가 열립니다.

### 2.5 키우미집(휴대폰) — 부화까지 남은 시간 한 줄 표시

시간 문자열의 공백을 줄바꿈 없는 공백(`\u00a0`)으로 바꿨습니다.

- `` `${Math.floor(m/60)} h ${pad(m%60)}` `` → `` `${…}\u00a0h\u00a0${…}` ``
- `` `${m} min` `` → `` `${m}\u00a0min` ``

### 2.6 iPhone·iPad — 오래된 파일 자동 정리

- 이미지 `error` 재시도 간격 `[2초, 8초, 30초]`로 3번 재시도한 뒤에도 실패하면 새 함수 `Q(src)` 호출.
- `Q(src)` 조건: `navigator.serviceWorker.controller`가 있고, `localStorage["pokecatch.fresh"]`가 7일 이상 지났고, `fetch("/sw.js", {cache:"no-store"})`가 OK이고, `fetch(src, {cache:"no-store"})`가 **404**일 때.
- 동작: `caches.keys()` 중 `/^pokecatch-(shell-|packs$)/` 캐시 삭제 → `serviceWorker.getRegistrations()` 전부 `unregister()` → `pokecatch.fresh`에 시각 기록. 저장 데이터(`localStorage`·클라우드)는 건드리지 않습니다.

### 2.7 그 밖의 미기재 소소한 변경

- 포켓몬 필터 격자(`sf-grid`) 2열용 `w2` 클래스 추가(선택 개수가 2일 때).
- 안티 디버그 해시·난수 상수는 빌드마다 바뀌며 게임 계산과 무관합니다.

## 3. 확장 반영 (v0.4.95)

- `extension/raid-rules-data.js`(및 Safari 유저스크립트 1곳): `shinyEliteKnobs`에 전설 메가 8종 추가 — `71501:[0.8,0.965]`, `71502:[0.8,0.97]`, `73801:[0.8,0.97]`, `73811:[0.8,0.98]`, `73821:[0.8,0.96]`, `73831:[0.8,0.96]`, `73841:[0.8,0.96]`, `77191:[0.8,0.96]` (총 56 → 64종).
- `extension/shiny-trade-data.js`(및 Safari 유저스크립트 2곳): `build` `3a36937a76` → `2211e63b0a`, 주석만 v0.6.341로 갱신. 상수와 수요·대기·시장 공식 변경 없음.
- `simulation-data.js`의 엘리트 I~V 배율(`knobs`)은 변경 없음.
- 회귀 테스트 `tests/v06341-elite-chroma-knobs.test.cjs` 6개 추가(총 80개). `tests/v0634-shiny-trade-data.test.cjs`는 빌드 기대값만 v0.6.341로 갱신.
- `index.html`: 새 패치 카드 `#guide-patch-06341`, `#guide-patch-notes` 기준 v0.6.341·138건 갱신(v0.6.331 상세 → 한 줄 요약), `#guide-patch-market`에 수요·시장 표 추가, 교환 안내 문단 보강.
