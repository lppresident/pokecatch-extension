# 포케캐치 v0.6.421 번들 대조 — Google·Discord 계정 연결 · 지존의 원석 18타입 · 아르세우스 방패 최적화 · 지하통로 예상 층 수정 (v0.5.44)

- 라이브 번들: `https://pokecatch-online.app/bundle/app.f69a4c4cb9.js` — v0.6.421, 빌드 `7f173c6f82` (`boot.js BUILD`), 4,550,945 B
  sha256 `f69a4c4cb9f1f9c219c236d05f53e88977d3eb1d6f316399520e4f836f592e47`
  (직전: `app.5af94fde34.js` — v0.6.42, 빌드 `25df107092`, 4,542,533 B, sha256 `5af94fde344872f0a30bde49125fdb702b36acd4be675f5190cf3ba27773d36e`)
- 언어팩: `https://pokecatch-online.app/bundle/lang-ko.bd3d8a9cc5.js` (547,531 B, sha256 `bd3d8a9cc53c55d9fc8a2186ad9f11016392564e59b14d2ec7ab84f41941ef6d`; 직전 `lang-ko.5a8e10b383.js` 545,490 B)
- 공식 변경 기록 `notes/ko.json` 최신 항목: `🧭 v0.6.421 · 편의성 개선` (2027-01-02, 2027-01-02 10:15 KST 게시)
- 방법: IIFE 본문을 최상위 문장 51덩어리로 나눠 정규화 토큰 비교, `POKEDEX`·`MOVES`·`CONFIG`·`FORMS`·`ELITE_ADJ`·`ELITE_CHROMA`는 번들에서 직접 평가해 이전/이후 스냅숏을 deep-diff. `FightSim`·`EventTeam`·`WorldBossView`·설정(`Options`)·`Cloud` 모듈은 Babel로 정규화한 토큰/문장 단위 대조.
- 근거 문서: 이 파일(`docs/v06421-bundle-diff.md`).

## 1. 바뀐 범위

| 항목 | 결과 |
|---|---|
| `POKEDEX` 910종 (stats·learn·`learnAll` 빌더) | **0건 차이** |
| `MOVES` 685 · `EVOLUTIONS` · `BASE_EXP` · `TYPES` · `KALOS` · `STATUS` · `SPECIALS` · `UNOWN` · `FORMS` | **완전 동일** → 18타입 최강 딜러 TOP 5 · 종합 스텟 TOP 5 변동 없음 |
| `ELITE_ADJ` 89키 · `ELITE_CHROMA` 90키 | **0건 차이** — 엘리트·색이 다른 보스 배율 변경 없음 |
| `CONFIG` | **1건** — `LINK_ACCOUNTS: true` 추가 |
| `CHANGELOG` | `{date:"2027-01-02", title:"🧭 v0.6.421 · Confort"}` |
| `lang-ko` | 새 문자열 **22개** (계정 연결 16 · 모험 팀 최적화 4 · 대미지 표시 2), 변경 0건 |
| 동작 변경 | Google·Discord 계정 연결, 지하통로 모험 팀 최적화(`#evt-advline`), 지존의 원석 18타입 풀, 아르세우스 방패 대미지 최적화(`hit` 모드), 아르세우스 타입 전환 애니메이션 분할 |
| 확장 반영 | `expedition-loot.js` 지존의 원석 18타입 풀 (아래 6절) |

## 2. `CONFIG`·언어팩

```json
CONFIG.LINK_ACCOUNTS: true   // 최상위 키 1개 추가, 다른 키 변경/삭제 없음
```

`lang-ko`에 추가된 22개(프랑스어 → 한국어):

| 원문 | 한국어 |
|---|---|
| `Comptes liés` | 연결된 계정 |
| `Lier {app}` | {app} 연결 |
| `Pour ouvrir la même partie` | 같은 게임을 열 수 있어 |
| `Une seule partie si tes deux comptes sont liés` | 두 계정이 연결되어 있으면 게임은 하나 |
| `{app} lié à ta partie` | {app} 계정을 네 게임에 연결했어 |
| `{app} retiré` | {app} 연결 해제됨 |
| `Ce compte {app} a déjà une partie` | 이 {app} 계정에는 이미 게임이 있어 |
| `Il ne peut pas être lié à celle-ci. <b>Tes deux parties sont intactes.</b>` | 이 게임에는 연결할 수 없어. <b>두 게임 모두 그대로야.</b> |
| `Pour ouvrir l'autre : déconnecte-toi, puis connecte-toi avec {app}.` | 다른 게임을 열려면 로그아웃한 다음 {app} 계정으로 로그인해. |
| `Retirer {app} ?` | {app} 연결을 해제할까? |
| `{app} n'ouvrira plus cette partie. <b>{other} l'ouvre toujours.</b>` | {app} 계정으로는 더 이상 이 게임을 열 수 없어. <b>{other} 계정으로는 계속 열 수 있어.</b> |
| `La liaison n'a pas abouti` | 연결하지 못했어 |
| `Ta partie est intacte. Réessaie plus tard.` | 네 게임은 그대로야. 나중에 다시 시도해 봐. |
| `Impossible de retirer {app} pour l'instant.` | 지금은 {app} 연결을 해제할 수 없어. |
| `Ouvre cette adresse dans {app} et connecte-toi avec Discord : tu pourras y lier Google.` | 이 주소를 {app}에서 열고 Discord로 로그인하면 거기서 Google을 연결할 수 있어. |
| `Avec ton équipe d'Aventure : <b>étage ~{n}</b>` | 모험 팀도 함께: <b>약 {n}층</b> |
| `Optimiser laisse ton équipe d'Aventure de côté.` | 최적화는 모험 팀을 쓰지 않아. |
| `Un Pokémon quittera ton équipe d'Aventure au départ.` | 출발하면 포켓몬 1마리가 모험 팀에서 빠져. |
| `{n} Pokémon quitteront ton équipe d'Aventure au départ.` | 출발하면 포켓몬 {n}마리가 모험 팀에서 빠져. |
| `~{n} dégâts` | 대미지 약 {n} |
| `Dégâts ?` | 대미지? |
| `Dégâts moyens d'une attaque de cette équipe` | 이 팀의 공격 1회 평균 대미지 |

## 3. 동작 변경 (패치노트 → 코드 대응)

### 3.1 Google·Discord를 같은 게임에 연결 (`Options`, `Cloud`)
- `CONFIG.LINK_ACCOUNTS = true`일 때 로그인 버튼 설명이 **`Une seule partie si tes deux comptes sont liés`**로 바뀝니다.
- 설정 › 계정 아래 새 `.op-links` 묶음(제목 `Comptes liés`): 로그인한 계정이 있는 쪽은 `✓ Lié` + 그 계정 식별자, 다른 쪽은 `Lier Google` / `Lier Discord`(`data-act="link-google" | "link-discord"`). 두 계정이 모두 연결돼 있을 때만 각 줄에 `Retirer`(`data-act="unlink-…"`) 버튼이 붙습니다.
- 연결: `a.Cloud.linkAccount(provider)` → 내부적으로 Supabase `linkIdentity`를 호출합니다(무키 패치 목록에 `linkIdentity` 추가). Cloud 계정 제공자 표시는 `app_metadata.provider`가 `identities`에 없으면 `identities[0].provider`를 쓰도록 보정합니다.
- 연결 해제: 확인 모달(`Retirer {app} ?`) 뒤 `a.Cloud.unlinkAccount(provider)`. 다른 쪽 계정으로는 계속 로그인됩니다.
- 연결 실패/계정에 이미 게임이 있을 때: `inline` 안내 문구로 거부되며 **두 게임 모두 변경하지 않습니다**(다른 게임을 열려면 로그아웃 후 그 계정으로 로그인).

### 3.2 지하통로 — 모험 팀과 최적화, 예상 층 수정 (`EventTeam`, `FightSim`)
- 팀 선택창(`#evt-pick`)의 `.evt-head` 아래에 새 줄 **`<div class="evt-lendline" id="evt-advline" hidden></div>`**가 생겼습니다(`#evt-lendline` 바로 위).
- 지하통로(`De.depth`)에서 최적화를 돌리면, 모험에 나가 있는 개체(`De.busy`)를 후보에 더해 `DepthSearch.start`를 한 번 더 돌립니다. 그 결과가 **현재 팀보다 5층 이상 깊으면**(`nt = 5`) `모험 팀도 함께: 약 N층`(5층 단위 반올림)과 **「사용」** 버튼을 보여 줍니다. 버튼을 누르면 그 팀(내 개체 먼저, 대여 개체 다음)으로 교체하고 저장합니다.
- 버튼을 누르지 않으면 모험 팀은 그대로이고, 현재 편성에 모험 중인 개체가 있으면 `출발하면 포켓몬 N마리가 모험 팀에서 빠져` 안내가 먼저 나옵니다. 모험 팀을 써도 더 깊지 않으면 `최적화는 모험 팀을 쓰지 않아` 한 줄만 보입니다.
- 팀 선택창의 「최적화」는 `$e.hit`이 있으면 새 `hit` 경로(3.4절), 지하통로·리그·보스 등 기존 모드는 그대로입니다. 최적화 시작 시 이전 모험 팀 계산(`qe`)과 이전 결과를 정리합니다.
- **전투 피해식 변경(`FightSim`)** — 지하통로·리그의 `duel`/`clash`가 쓰는 더하기 항이 바뀌었습니다.
  - 피해 함수 `ie(..., Yt = 2)`의 7번째 인자가 상수 `2` 대신 모듈 변수 `ue`(기본 2)를 받습니다: `floor((L × 위력 × A/D / 50 + ue) × …)`.
  - `fight()`(보스전) 시작 시 `ue = 2, oe = 1`로 초기화(기존과 동일).
  - `duel()`(지하통로 3대1): 아군 공격 전 `ue = 2 × v, oe = 1`, 적 공격 전 `ue = 2 / v, oe = v` (`v` = 노드 배율 `DepthSearch.scaled().v`). 지속 피해(화상·독) 계산에 `× oe`가 붙습니다.
  - `clash()`(리그)도 같은 방식(`ue = 2 × 양쪽 배율`, `oe = 배율`).
  - 공지와 일치: **지하통로 최적화 예상 층이 3~6층 낮게 나오던 것 수정**, 공식 개발자 공지의 탐험 120번 시험 평균 1층 차이(확장 시뮬레이터 검증 수치가 아님). 공식 예상 층은 이전보다 **조금 높아졌습니다**(아래 5절 실측).

### 3.3 지존의 원석 — 18타입 주얼 (`Underground.En()`)
- `En()`의 지존의 원석(geode tier 4) 풀 `T[4]`가
  - 이전: `(KALOS.megas).map(id).filter(id => DEX[id] && isSupreme(id))` — 지존 메가 **8종**(메가뮤츠 X·Y, 메가라티아스, 메가라티오스, 원시가이오가, 원시그란돈, 메가레쿠쟈, 메가디안시) → 타입 **9가지**
  - 이후: `[...(KALOS.megas).map(id).filter(isSupreme), ...FORMS.formsOf(493)].filter(id => DEX[id])` — 여기에 **아르세우스 18폼**(`493`, `49301`~`49317` = 노말 포함 18타입)이 더해져 **26종 · 18타입**
- 주얼 타입은 `Ss(종족)`가 `DEX[종].types` 전부를 `타입:4`로 뽑습니다. 이제 18가지 타입이 모두 원석 풀에 있어 **아르세우스 없이도** 지존의 원석에서 18타입 주얼이 같은 확률로 나옵니다.
- 원석 드롭 확률(가중치·밴드·`GEODE_UP`)은 v0.6.40/v0.6.42와 같습니다 — 바뀐 것은 원석 안의 **내용 풀**뿐입니다.

### 3.4 월드 보스 아르세우스 — 두 방패 대미지 최적화 (`WorldBoss`, `WorldBossView`, `EventTeam`)
- `WorldBoss`가 방패 전투용 값을 노출합니다: `mean(team, face)`(팀 평균 대미지 = `damage(team, boost, 0.5, face).dmg`), `autoTeam(face)`(대미지 최대 팀).
  - `autoTeam`: 오늘 이미 쓴 개체·아르세우스 제외 → 각 개체의 공격지수(`atk`/`spa` 중 큰 쪽, 색다른 보너스·랭크·레벨 반영)와 타입 보너스(×1.5, 방패 타입에 효과가 굉장한 타입)로 정렬 → 팀 인원 0~3마리 각각에 대해 효과가 굉장한 개체를 먼저 채우고 나머지를 채운 뒤 평균 대미지 비교 → 최댓값 팀.
  - `took`: 고른 방패 타입별로 그 팀을 기억해 다시 조회할 때 같은 팀을 보여 줍니다.
- `WorldBossView`의 `EventTeam` 설정에 **`hit: {best, dmg, took}`**가 붙고, `EventTeam`의 「최적화」 버튼이 `$e.hit`이 있으면 이 `hit.best()`를 호출합니다. 팀 테두리(`evt-win`)에는 **`대미지 약 N`**(툴팁 `이 팀의 공격 1회 평균 대미지`)이 표시되고, 계산 전에는 `대미지?`가 보입니다(값은 5% 단위 반올림 없이 대미지 그대로, 예상 승률의 5~95% 반올림과 다름).
- 아르세우스 포획 후 **두 번째 방패가 열리지 않던 버그**는 공지대로 **이미 서버 쪽에서 모두에게 수정**됐습니다(클라이언트 번들에 별도 분기 없음).

### 3.5 아르세우스 타입 전환 끊김 완화 (`ArceusMorph`)
- 저사양 기기에서 타입 변신 장면을 **3단계**(`steps = 3`)로 나눠 `requestAnimationFrame` 사이에 `await` 양보를 넣습니다. 캔버스/이미지 전환 부담이 한 프레임에 몰리지 않게 바뀌었습니다.

### 3.6 그 밖 (`BattleFX`·`CaptureFX`·`LinkFx` 등)
- 각 연출 모듈의 무결성 확인(난독화 상수·`Symbol.for("99ozgh")`)만 빌드마다 바뀝니다(`fvmpko` → `99ozgh`). 기능·동작 변경 없음.

## 4. DOM·훅 확인

확장이 쓰는 선택자는 모두 그대로입니다: `#evt-pick`·`#evt-pick-head`·`#evt-team`·`#evt-pc`·`#evt-lend`·`#evt-lv`·`#evt-fuse`·`#evt-opt`·`#evt-search`·`.evt-lend-lv`·`.evt-lend-grid`·`.pc-cell[data-uid]`·`.slot`·`.rp-fuse`·`.rc-hero`·`.lz-hero`·`.lz-elite`·`[data-lz-moves]`·`.mp-chips`·`.wb-*`·`.wb-capv`·`#tower-root .map-region.tw`·`.ot-pair .ot-box.get`·`.ot-pickdlg button.ot-cell`·`.sprbox img`·`.cr-type [data-type]`.
새로 생긴 `#evt-advline`(모험 팀 줄, `evt-lendline` 재사용)·설정 `.op-links`/`.op-google`/`.op-discord`/`[data-act="link-…"]`·팀 선택 `hit` 모드는 확장이 건드리지 않는 영역입니다.

## 5. 공식 예상 층 실측 (v0.6.42 → v0.6.421, 같은 팀·같은 시드)

`DepthSearch.depth(ground(dark), mons, from=1, count=20, seed)` 20회 평균(= 400회 탐험). 테마 `dark`, Lv.100, 랭크는 몬 `rank`로 부여.

| 팀(도감 id) | 랭크 | v0.6.42 공식 | v0.6.421 공식 | 차이 | 확장 `estimateTask` 100회 |
|---|---|---|---|---|---|
| 150,249,250 | 0 | 108.69 | 109.48 | **+0.79** | 104.70 |
| 130,131,134 | 0 | 95.36 | 95.65 | +0.29 | 96.91 |
| 25,26,65 | 0 | 90.09 | 90.36 | +0.27 | 88.58 |
| 150,249,250 | III | 199.25 | 198.23 | −1.02 | 174.81 |
| 130,131,134 | III | 105.35 | 106.49 | **+1.14** | 110.00 |
| 25,26,65 | III | 99.36 | 99.72 | +0.36 | 98.73 |
| 150,249,250 | V | 274.82 | 275.10 | +0.28 | 267.00 |
| 130,131,134 | V | 139.82 | 140.51 | +0.69 | 156.26 |
| 25,26,65 | V | 109.33 | 110.93 | **+1.60** | 107.62 |

- 공식 예상 층은 방향이 대체로 **상향**(표본 노이즈 ±1층 안팎, 최대 +1.6층) — 공지의 "3~6층 낮게 나오던 것"이 이번 수식 수정으로 실제에 가까워졌다는 설명과 방향이 맞습니다.
- 확장 `simulation-worker.js`의 `undergroundRoute`는 공식 `DepthSearch`의 `a/h/v` 배율 구조를 쓰지 않는 **자체 모델**(레벨·랭크·`statMult` 직접 적용)이라, `ue/oe` 상수 변화에 그대로 대응하는 항이 없습니다. 위 9개 조합에서 확장 예상 층과 v0.6.421 공식 예상 층의 차이(확장 − 공식)는 **−23.42~+15.75층**, 평균 절대 차이는 **6.99층**(평균 부호 있는 차이 −2.43층)입니다. 특히 III 랭크 150·249·250팀은 −23.42층, V 랭크 130·131·134팀은 +15.75층입니다. 표본 수와 모델이 달라 실제 탐험 오차 또는 이전 대비 오차 개선을 단정할 수 없습니다. 이번에는 **전투식을 변경하지 않고** 후속 검증(#174) 대상으로 남깁니다.

## 6. 확장 반영 목록

- `extension/expedition-loot.js` — `expeditionSupremeGeodeTypes`(18타입) 추가: v0.6.421의 지존의 원석 풀이 `isSupreme` 메가 8종 9타입 → 아르세우스 18폼 포함 26종·18타입이 된 것을 데이터로 남긴다. 원석 드롭 가중치·밴드는 변경 없음.
- `extension/native-guide-data.js` 재생성(공략 카드 52→53장, `#guide-patch-06421` 추가·`#guide-update-notes` 요약 25건·v0.6.421).
- `downloads/pokecatch-guide-safari.user.js` — 내장 `expedition-loot.js` 2부와 새 오프라인 스냅숏 반영, 버전 `0.5.44`.
- `downloads/pokecatch-guide-extension.zip` 재빌드, `manifest.json`·`downloads/extension-version.json` `0.5.44`.
- `content/guide-board.json` — `#guide-patch-06421` 카드 추가, `#guide-update-notes` 대표 요약 갱신, `#guide-patch-notes`의 "최신은 위 패치 카드" 포인터 갱신.
- `index.html` — 확장 버전 표기 `v0.5.44`, 확장 업데이트 기록에 v0.5.44 항목 추가(사이트 버전은 `v2027.01.02` 그대로).
- `RELEASE_NOTES.md`·`extension/README.md` — v0.5.44 항목 추가.
- 테스트: `tests/v06421-sync.test.cjs` 추가, 카드·버전 수를 세던 기존 테스트 갱신.

## 7. 확장에 넣지 않은 것

- **`FightSim`의 `ue/oe` 피해 배율** — 확장 지하통로 시뮬레이터는 자체 모델이며 공식 `v` 배율에 대응하는 항이 없습니다(5절 실측 참고). 위 비교의 평균 절대 차이는 6.99층이며 조합별 편차가 큽니다. 이번에는 확장 모델을 그대로 두고 #174에서 표본 수를 맞춘 검증과 정확도·속도 개선을 검토합니다.
- **Google·Discord 계정 연결** — 게임 계정(Supabase·OAuth) 기능으로 확장은 관여하지 않습니다(확장은 `a.Cloud`를 쓰지 않음).
- **모험 팀 최적화 줄(`#evt-advline`)·아르세우스 방패 `hit` 최적화** — 게임 내부 UI·계산이라 확장 훅과 겹치지 않습니다. 확장의 자체 추천 카드는 기존 경로를 그대로 씁니다.
- **아르세우스 타입 전환 3단계 애니메이션** — 연출 코드만 변경, 확장은 관여하지 않습니다.
