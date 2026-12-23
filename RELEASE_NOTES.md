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
