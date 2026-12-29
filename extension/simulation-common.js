"use strict";

// One registry for panel eligibility, modes, labels and the worker protocol.
// Distinct combat engines still keep their own mechanics.
const simulationModes = Object.freeze({
  farm:{title:"모험", eligibility:"farmEligible", compare:"팀·개체 비교"},
  expedition:{title:"지하탐험", eligibility:"expedition", compare:"편성·시작 층 추천"},
  capture:{title:"일반 포획 레이드", eligibility:"captureEligible", compare:"팀·개체 비교", raid:true},
  elite:{title:"엘리트", eligibility:"elite", compare:"팀·개체 비교", raid:true},
  "elite-league":{title:"엘리트 리그", eligibility:"eliteLeague", compare:"리그 추천팀 계산"},
  "daily-raid":{title:"오늘의 레이드", eligibility:"eventEligible", compare:"내 팀·동료 추천", event:true, raid:true},
  bloc:{title:"포록 보스", eligibility:"eventEligible", compare:"추천팀 계산", event:true},
  candy:{title:"사탕공장", eligibility:"eventEligible", compare:"추천팀 계산", event:true},
  tower:{title:"배틀타워", eligibility:"tower", compare:"전체 포켓몬으로 예상 층수 계산"},
});
const optimizationModes = Object.keys(simulationModes);
const dailyEventModes = optimizationModes.filter(mode => simulationModes[mode].event);
const raidSimulationModes = optimizationModes.filter(mode => simulationModes[mode].raid);
const finalSimulationTrials = 100;
const directProjectionTrials = 20000;
function simulatorEligibility(mode) { return simulationModes[mode]?.eligibility ?? mode; }
function simulatorTrials(kind, requested) {
  // Farming has its own sample-time control. Battle modes share the selected
  // validation count and retain short samples during candidate search.
  const count = Number(requested);
  if (["elite-rank-five-custom", "elite-rank-five-fill", "lineup-exact", "lineup-fill"].includes(kind)) {
    return [100,200,300,400,500,2000,5000,10000,20000].includes(count) ? count : directProjectionTrials;
  }
  return [100,200,300,400,500].includes(count) ? count : finalSimulationTrials;
}
