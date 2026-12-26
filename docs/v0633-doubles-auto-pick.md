# 포케캐치 v0.6.33 번들 대조 — 2대2 배틀 자동 선택(ya) 실게임 반영 (v0.4.94)

- 비교 번들: `app.84d26a2ecc.js` (**v0.6.32**, 빌드 `84d26a2ecc`) → `app.dcec7d513c.js` (**v0.6.34**, 빌드 `3a36937a76`)
  - SHA-256 `app.dcec7d513c.js` `dcec7d513cc8e3afb8e151cc4789b906e0697693f03aaa607b09e25ece2aa7db` (3,742,953 B)
  - SHA-256 `app.84d26a2ecc.js` (v0.6.32)
- 해당 패치노트: v0.6.33(2026-12-25 파리 · 12/26 KST) `🧭 편의성`
  - 한국어: **"2대2 배틀: 자동 선택이 두 상대를 모두 고려해서, 상대에게 아주 약한 포켓몬을 더 잘 피해."**
  - 영어: "2-on-2 battles: the automatic pick takes both opponents into account and better avoids Pokémon that are very weak to them."
- v0.6.33 번들(`app.b88fc5fa8a.js`)과 v0.6.34 번들의 이 로직은 같은 식입니다(난독화 식별자만 다름).

## 1. 바뀐 함수 (v0.6.32 → v0.6.34, 전투 자동 선택/교체)

| 역할 | v0.6.32 (`app-84d26a2ecc.js`) | v0.6.34 (`app-dcec7d513c.js`) | 변화 |
|---|---|---|---|
| 한 쌍의 점수 캐시 | `Wa(l,b)` @ `1227157–1227702` | `xt(c,k)` @ `1233893–1234502` | 반환값 `v` 숫자 → `{v,in,out,weak}` |
| 한 쌍의 점수 `Sa` | (Wa 반환값) | `Sa=(c,k)=>xt(c,k).v` @ `1234502`, `Ca={4:1.5,2:.5}` @ `1234528` | 식 동일 `log2(in/out)` |
| 교체 점수 `ya`·정렬 `ns` | `Gt(l,b,Ke=[])` @ `1227702–1227947` | `ya(c,k)` @ `1234544–1234813`, `ns(c,k,He=[])` @ `1234813–1235024` | **핵심 변경** (2절) |
| 배틀타워 폼 선택 | `Xt(l)` @ `1227947–1228428` | `Os(c)` @ `1235024–1235505` | 변경 없음 — 여전히 `Sa` 평균 + 현재 폼 `.05` |
| 전투 시작 출전 순서 | `Us(l)` @ `1229123–1229822` | `Ts(c)` @ `1236200–1236899` | 변경 없음 — `ns(...)` 호출 |

### v0.6.32 (이전)

```js
function Wa(l,b){ ...
  const st=(It,Jt,vs)=>{ ...; return Rt>0?Math.max(1,vs/Rt):1e3 };
  Ue=Math.log2(st(b,l,o.maxHp(l))/st(l,b,o.maxHp(b))),fa.m.set(ua,Ue) ... return Ue }
function Gt(l,b,Ke=[]){if(o.S.autoSwitch===!1||!b.length)return l;
  const ua=Ue=>b.reduce((yt,st)=>yt+Wa(Ue,st),0)/b.length+(Ke.includes(Ue.uid)?.1:0);
  return l.map((Ue,yt)=>({m:Ue,i:yt,s:ua(Ue)})).sort((Ue,yt)=>yt.s-Ue.s||Ue.i-yt.i).map(Ue=>Ue.m)}
```

### v0.6.34 (이후)

```js
function xt(c,k){ ...
  let pa=0;
  const Na=(fs,bs,Hs)=>{ ...; const sn=_s.power<=0?0:_s.typeless?1:os(_s.type,n.DEX[bs.id].types);
    pa=sn;
    const En=sn?kn(Ba,bs,_s,sn,!1,.925)*(_s.acc??100)/100:0;
    return En>0?Math.max(1,Hs/En):1e3 },
  Ka=Na(c,k,n.maxHp(k)), hs=Na(k,c,n.maxHp(c));
  ze={v:Math.log2(hs/Ka),in:hs,out:Ka,weak:pa}, Xe.m.set(at,ze) ... return ze }
const Sa=(c,k)=>xt(c,k).v,Ca={4:1.5,2:.5};
function ya(c,k){if(k.length<2||F()?.battle?.horde)return k.reduce((ha,pa)=>ha+Sa(c,pa),0)/k.length;
  let He=0,at=0,ze=0;
  for(const ha of k){const pa=xt(c,ha); He+=1/pa.in,at=Math.max(at,1/pa.out),ze=Math.max(ze,pa.weak)}
  return Math.log2(at/He)-(ze>=4?Ca[4]:ze>=2?Ca[2]:0)}
function ns(c,k,He=[]){if(n.S.autoSwitch===!1||!k.length)return c;
  const at=ze=>ya(ze,k)+(He.includes(ze.uid)?.1:0);
  return c.map((ze,ha)=>({m:ze,i:ha,s:at(ze)})).sort((ze,ha)=>ha.s-ze.s||ze.i-ha.i).map(ze=>ze.m)}
```

## 2. 새 자동 선택 식 (`ya`)

- `in` = 상대가 아군을 쓰러뜨리는 행동 수 = `max(1, allyHp / (damage(상대→아군) × accuracy × .925))`, 피해 0이면 1000
- `out` = 아군이 상대를 쓰러뜨리는 행동 수 = `max(1, enemyHp / (damage(아군→상대) × accuracy × .925))`, 피해 0이면 1000
- `weak` = `xt` 안에서 두 번째 방향 `Na(k,c)`가 남기는 타입 배율, 즉 **상대 최적 기술이 아군에게 주는 배율**(`os(type, allyTypes)`; 무효·기술 없음이면 0). `weak:pa`는 `Na(k,c)` 호출 뒤의 값입니다.
- 상대가 **1마리**(`k.length < 2`) 또는 **무리 배틀**(`battle.horde`)이면 기존과 같이 `Sa` 평균.
- 상대가 **2마리 이상**(2대2, 트리플 3대3)이면:

  ```
  score = log2( max_i(1 / out_i) / Σ_i(1 / in_i) )
          − (weak ≥ 4 ? 1.5 : weak ≥ 2 ? 0.5 : 0)
  ```

  - 분자 `max_i(1/out_i)` — 상대 중 하나라도 가장 빨리 쓰러뜨릴 수 있는 아웃 속도(최선의 레이스)
  - 분모 `Σ_i(1/in_i)` — 모든 상대에게서 오는 KO 속도의 합(들어오는 압력 총량)
  - 4배 약점이면 −1.5, 2배 약점이면 −0.5. 두 상대 중 하나라도 아군에게 4배/2배로 박히면 그대로 벌점.
- 정렬은 `ya + (지금 출전 중인 아군이면 .1)` 내림차순, 동점은 원래 순서(`|| ze.i - ha.i`).
- `Ts(c)`는 살아 있는 상대를 `cn(c) = foeSlots || min(slots, 3)`만큼 잘라 `ns(Pt(), He, c.allies)`를 부릅니다. `slots`는 `In(kind, enemies.length, gym.double, region)` — 트레이너 배틀은 2마리 이상일 때 30%로 2대2, 우노바 지역은 3마리 이상일 때 15%로 3대3. 타워·사탕공장 배틀(`kind:"trainer"`, `tower` 지정)은 지역이 `null`이라 30% 2대2만 씁니다.

### 4배 약점 개체를 피하는 예 (확장 테스트와 같은 수치)

| 개체 | 상대 1 `(out, in, weak)` | 상대 2 `(out, in, weak)` | 이전 평균 `Sa` | 새 `ya` |
|---|---|---|---|---|
| A | `(1, 2, 1)` → `+1` | `(1, 1, 4)` → `0` | `0.5` | `log2(1 / 1.5) − 1.5 = −2.08` |
| B | `(4, 4, 1)` → `0` | `(4, 4, 1)` → `0` | `0` | `log2(0.25 / 0.5) = −1` |

이전 평균식은 A를 1순위로 골랐지만(0.5 > 0), v0.6.33 이후는 B가 1순위입니다(−1 > −2.08).

## 3. 확장 반영 위치

| 파일 | 이전 | 이후 |
|---|---|---|
| `extension/simulation-worker.js` | `switchScore()` — `Sa` 한 쌍만 | `switchPair(ally, enemy, outgoing, incoming)` → `{score, out, in, weak}` · `switchScore()` 유지(`.score`) · `switchScoreAll(pairs, horde=false)` = `ya` · `doubleSwitchWeakPenalty = {4: 1.5, 2: .5}` |
| `extension/farm-simulation.js` | `chooseAllies`: `enemy.reduce((sum,id)=>sum+matchupFor(...).switchScore,0)/enemy.length` | `switchScoreAll(enemy.map((id) => matchupFor(foes[id], i).switchPair)) + (현재 출전 .1)` · `matchupFor`가 `switchPair`(게임의 상태 무관 `xt`)를 함께 저장 |
| `extension/tower-simulation.js` | `foes.reduce((total, foe) => total + pair(foe, i).score, 0)` | `switchScoreAll(foes.map(foe => pair(foe, i).switchPair))` · 폼 선택 `towerChooseForm`은 `pair(...).score`(`Sa`) 평균 그대로(게임 `Os`) |
| `extension/daily-event-simulation.js` (사탕공장) | 자체 근사식 `Σ (damage/foe.hp − 0.45 × damage/own.hp)` (게임 `Wa/Gt`와 무관) | `switchScoreAll(enemy.map((index) => switchPair(own[i], enemies[index], strikes(...), strikes(...))))` |

- 지하통로(`undergroundRoute`)는 상대가 항상 1마리 → `switchScore`(=`Sa`) 그대로.
- `elite-battle.js`(전설 구역·레이드 보스)는 보스 1마리 전용 엔진이라 자동 선택 정렬 없음 → 변화 없음.
- 엘리트 리그(`eliteLeagueData`)는 모든 상대 `slots: 1` → 변화 없음.
- 사탕공장 시뮬레이터는 초기 이관(v0.4.57)부터 위 근사식을 쓰고 있었습니다. 실게임의 사탕공장 배틀은 일반 트레이너 배틀(`kind:"trainer"`, `tower` 지정)과 같은 `Ts → ns → ya` 경로를 타므로, 이번에 `ya`와 1:1로 맞추면서 **1대1 정렬식도** 게임식으로 바뀝니다.

타워와 사탕공장에서도 `rankSwitchCandidates`로 `ns`의 현재 출전 +0.1 가산점 및 동점 원래 순서를 반영합니다. 새 전투에서는 출전 목록이 비어 있고, 이후 선택된 개체를 추적합니다. 후보당 점수는 한 번만 계산합니다.

## 4. 골든·동작 변화

- `tests/v0485-goldens.json`: `towerBenchmarks`만 변경 — `ca8fbc57…` → `7da127f65caf916a6cc9a54de4a036038a80dcfacb3de51d400834d1b5541648` (`mean 31.5 → 32.5`, `next.floor 32 → 33`). 이후 현재 출전 +0.1 가산점 반영으로 `dce0b089a01809aa1fd24458ec111836f649cb62f47779e53a11560ac8b168eb`가 됐습니다(`mean 32.5 → 31.5`, `next.floor 33 → 31`; 동일 2회 시드 직접 비교). 결과 개선을 보장하는 변경이 아니라 실게임 선택 규칙 정합성을 위한 변경입니다.
- 나머지 골든은 그대로입니다.
  - `farmForecast` 골든의 챕터 0(관동 첫 루트)은 2대2 스텝이 없고, `eliteLeagueBenchmarks`·`leagueGrowth`는 슬롯 1인 엘리트 리그, `adventureGrowth`는 챕터 0 기준입니다.
  - 2대2·3대3 스텝이 있는 일반 챕터(블루배지 등 — 전체 102개 루트의 배틀 스텝 1,888개 중 2마리 160개·3마리 9개)의 파밍 계산은 새 식을 씁니다.
  - `candyFactoryBenchmarks` 골든 인자(`from:210`)에서는 정렬 결과가 같아 변동 없음. 시작 층이 낮은 경우(예: `from:60`, fire)에서는 결과가 달라짐을 확인했습니다.

## 5. 검증

- 신규 `tests/doubles-auto-pick.test.cjs` 5개
  - `switchPair` — `xt()`의 행동 수·`log2(in/out)`·`weak`·피해 0/무효/1행동 하한/명중률 반영
  - `switchScoreAll` — 1대1=`Sa`, horde=평균, 2대2·3대3=`ya`, 약점 벌점 1.5/0.5/0
  - 4배 약점 개체 회피 — 이전 평균식은 A를 1순위, 새 식은 B를 1순위
  - 현재 출전 가산점 +0.1, 동점 순서, 후보별 점수 1회 계산
  - 확장 3개 시뮬레이터의 `switchScoreAll` 호출과 Safari 사본 4곳 확인
  - 수정 전 HEAD(`88361e6`)에서 실패(`ReferenceError: switchPair is not defined`) → 수정 후 통과
- `node --test tests/*.test.cjs` 79개 검증 대상 (최종 CI 결과는 PR 체크 참조)
- `python3 scripts/verify-release.py` 통과(ZIP 275파일=276엔트리 일치, Safari 임베드 엔진 = extension 소스, JS 구문 검사)
