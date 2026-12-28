"use strict";

// Underground Expedition Picks, v0.5.19. Mean floor from floor 1 with three
// copies of the same Pokémon at Lv.100, Rank 0, without stat boosts.
const expeditionBenchmarks = {
  flooded: {
    overall: {64602:114, 643:111, 483:110, 48701:105, 49311:104, 644:104, 250:104, 486:103},
    nonLegendary: {289:101, 598:100, 3:99, 635:99, 373:99, 407:98, 376:98, 45:98},
  },
  volcanic: {
    overall: {382:112, 49302:108, 484:108, 383:103, 647:103, 245:103, 48701:102, 486:102},
    nonLegendary: {445:101, 289:100, 365:99, 134:99, 230:99, 160:98, 350:98, 80:98},
  },
  crystal: {
    overall: {250:111, 643:111, 483:106, 244:106, 48701:105, 484:104, 49313:104, 382:104},
    nonLegendary: {289:102, 376:100, 609:99, 555:99, 589:98, 230:98, 475:98, 477:97},
  },
  dark: {
    overall: {64602:112, 250:110, 643:110, 483:106, 244:106, 49316:104, 289:104, 644:104},
    nonLegendary: {289:104, 555:100, 248:99, 59:99, 628:99, 445:99, 130:98, 500:98},
  },
  ancient: {
    overall: {249:107, 250:106, 49310:105, 48701:104, 64501:103, 384:103, 644:103, 150:103},
    nonLegendary: {130:101, 445:100, 373:100, 149:99, 80:98, 518:98, 628:98, 472:98},
  },
  galleries: {
    overall: {64602:119, 250:110, 643:110, 644:108, 483:107, 486:107, 244:106, 487:105},
    nonLegendary: {289:102, 464:102, 462:101, 526:100, 149:100, 609:100, 348:99, 409:99},
  },
};

// UNDERGROUND rock dig time from game v0.6.35 (CONFIG.UNDERGROUND):
// WALL_MS 30 s (45 s before), WALL_FROM start-floor shortcuts below floor 250,
// WALL_DEEP 5 s from floor 250, and WALL_SLOW[0..3] by conscious team members.
const expeditionWall = {
  stepMs: 2800,
  floorExtra: 0.83,
  wallMs: 30000,
  wallFrom: {25: 28000, 50: 25000, 75: 22000, 100: 18000, 150: 10000},
  wallDeep: {from: 250, ms: 5000},
  wallSlow: [1.8, 1.8, 1.2, 1],
};
function expeditionWallMs(alive = 1, startFloor = 1, floor = startFloor) {
  const base = floor >= expeditionWall.wallDeep.from
    ? expeditionWall.wallDeep.ms
    : expeditionWall.wallFrom[startFloor] ?? expeditionWall.wallMs;
  return base * expeditionWall.wallSlow[Math.max(0, Math.min(3, alive))];
}
// Game steps (STEP_MS ticks) spent digging one floor's rock.
function expeditionWallSteps(alive = 1, startFloor = 1, floor = startFloor) {
  return expeditionWallMs(alive, startFloor, floor) / expeditionWall.stepMs;
}
