"use strict";

const expeditionPicks = [
  { id: "flooded", name: "침수", icon: "≋", types: "물 · 풀 · 전기",
    overall: [["레시라무", 290], ["디아루가", 262], ["블랙큐레무", 252]],
    nonLegendary: [["게을킹", 224], ["너트령", 213], ["헤라크로스", 202]] },
  { id: "volcanic", name: "화산", icon: "▲", types: "불꽃 · 바위 · 땅",
    overall: [["가이오가", 308], ["펄기아", 270], ["스이쿤", 263]],
    nonLegendary: [["게을킹", 221], ["샤미드", 215], ["장크로다일", 207]] },
  { id: "crystal", name: "수정", icon: "◇", types: "얼음 · 에스퍼 · 강철",
    overall: [["레시라무", 287], ["칠색조", 285], ["앤테이", 277]],
    nonLegendary: [["게을킹", 225], ["샹델라", 220], ["메타그로스", 213]] },
  { id: "shadow", name: "어둠", icon: "◐", types: "고스트 · 악 · 독",
    overall: [["칠색조", 275], ["디아루가", 271], ["화이트큐레무", 267]],
    nonLegendary: [["게을킹", 228], ["불비달마", 204], ["윈디", 182]] },
  { id: "ancient", name: "고대", icon: "▥", types: "드래곤 · 격투",
    overall: [["이벨타르", 251], ["그란돈", 247], ["제크로무", 240]],
    nonLegendary: [["갸라도스", 221], ["한카리아스", 209], ["보만다", 201]] },
  { id: "tunnels", name: "갱도", icon: "⛏", types: "노말 · 벌레 · 비행",
    overall: [["화이트큐레무", 315], ["칠색조", 297], ["레시라무", 296]],
    nonLegendary: [["게을킹", 261], ["샹델라", 234], ["글레이시아", 225]] },
];

const farmingRoutes = [
  { name: "자이언트홀", money: 74, battle: 3300, candy: 2200, total: 5500 },
  { name: "하드마운틴", money: 87, battle: 4000, candy: 1300, total: 5300 },
  { name: "관동 챔피언로드", money: 91, candy: 1700, total: 4100 },
  { name: "리그 이후", money: 115, total: 4400 },
  { name: "칼로스 리그", money: 79, battle: 6400, total: 6400 },
  { name: "갤럭시단 본부", money: 93, total: 2300 },
  { name: "은빛산", money: 91, total: 3800 },
  { name: "플레어단 비밀기지", money: 111, total: 2000 },
  { name: "관동 리그", money: 46, battle: 7300, total: 7300 },
  { name: "성도 리그", money: 46, battle: 7100, total: 7100 },
  { name: "하나 리그", money: 47, battle: 6600, total: 6600 },
  { name: "칼로스 챔피언로드", money: 79, total: 2800 },
  { name: "신오 리그", money: 47, battle: 6300, total: 6300 },
  { name: "호연 리그", money: 45, battle: 6400, total: 6400 },
  { name: "비컨배지", money: 87, total: 2300 },
  { name: "아이스버그배지", money: 87, total: 2300 },
];

const farmingGoals = [
  { id: "balanced", label: "균형", route: "자이언트홀", stat: "₽74만 · 전투 XP 3,300만" },
  { id: "money", label: "돈", route: "리그 이후", stat: "₽115만" },
  { id: "battle", label: "전투 XP", route: "관동 리그", stat: "7,300만 XP" },
  { id: "candy", label: "사탕 XP", route: "자이언트홀", stat: "2,200만 XP" },
];

const arceusTeams = [
  { name: "시작 조합", scope: "관동~신오 · 전설 없음", win: 34, wins: 11, half: "6.4", nine: "21", team: "야느와르몽 · 괴력몬 · 엘레이드 · 버섯모 · 잠만보 · 화강돌" },
  { name: "기라티나 추가", scope: "관동~신오 · 전설 1마리", win: 48, wins: 15, half: "4.7", nine: "16", team: "기라티나 · 야느와르몽 · 엘레이드 · 버섯모 · 잠만보 · 괴력몬" },
  { name: "신오까지 전설 활용", scope: "관동~신오 · 전설 3마리", win: 64, wins: 19, half: "3.7", nine: "12", team: "기라티나 · 디아루가 · 가이오가 · 야느와르몽 · 엘레이드 · 버섯모" },
  { name: "하나 고스트 조합", scope: "하나 해금 · 전설 없음", win: 81, wins: 20, half: "3.4", nine: "11", team: "야느와르몽 · 골루그 · 탱탱겔 · 샹델라 · 엘레이드 · 화강돌" },
  { name: "관동~신오 최고 기록", scope: "관동~신오 · 전설 포함", win: 94, wins: 35, half: "2", nine: "6.6", team: "기라티나 오리진폼 · 칠색조 · 가이오가 · 디아루가 · 레지기가스 · 엘레이드" },
  { name: "실험 전체 최고 기록", scope: "칼로스 이전 · 전설 포함", win: 95, wins: 35, half: "2", nine: "6.6", team: "엘레이드 · 골루그 · 탱탱겔 · 테라키온 · 칠색조 · 샹델라" },
];
