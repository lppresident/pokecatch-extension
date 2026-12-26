const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ext = path.resolve(__dirname, "../extension");
function engine() {
  const context = vm.createContext({console, structuredClone, setTimeout, clearTimeout, self:{postMessage(){}}});
  context.importScripts = (...files) => {
    for (const name of files) vm.runInContext(fs.readFileSync(path.join(ext,name),"utf8"),context,{filename:name});
  };
  vm.runInContext(fs.readFileSync(path.join(ext,"simulation-worker.js"),"utf8"),context);
  return vm.runInContext("({farmData,farmForecast,farmReplayRoutes,farmOfflineLeague,expeditionBaselineMon})",context);
}
const e = engine();
const base = {chapter:9,activeRegion:"kalos",unlocked:100,badges:[],speed:4,autoSwitch:true,singleClear:true};
const offline = {...base,timingMode:"offline",completedLeagueRegions:["kanto"]};
test("completed league removes exactly one terminal leader per chapter in all six regions",()=>{
  for (const [region, ids] of Object.entries(e.farmData.leagues)) {
    const settings = {...offline,chapter:ids[0],completedLeagueRegions:[region]};
    const online = e.farmReplayRoutes({...settings,timingMode:"online"});
    const replay = e.farmReplayRoutes(settings);
    assert.equal(replay.length,online.length);
    for (let i=0;i<replay.length;i++) {
      assert.equal(online[i].steps.at(-1)[0],2);
      assert.equal(replay[i].steps.length,online[i].steps.length-1);
      assert.equal(replay[i].steps.filter(s=>s[0]===2).length,4);
      assert.deepEqual(replay[i].steps,online[i].steps.slice(0,-1));
    }
  }
});
test("offline selection cannot skip unfinished league, other route, or elite replay",()=>{
  for (const settings of [{...offline,completedLeagueRegions:[]},{...offline,chapter:0},{...offline,eliteReplay:e.farmReplayRoutes(base)}]) {
    assert.equal(e.farmOfflineLeague(settings),false);
    assert.deepEqual(e.farmReplayRoutes(settings),e.farmReplayRoutes({...settings,timingMode:"online"}));
  }
});
test("Kanto example: fixed offline clock, smaller XP per clear and faster cycling",()=>{
  const team = [589,483,637,248,609,289].map(id=>({...e.expeditionBaselineMon(id),rosterIndex:id,rank:5,shiny:true,shinyBonus:.1}));
  const on=e.farmForecast(team,base,30);
  const off=e.farmForecast(team,offline,30);
  const off1=e.farmForecast(team,{...offline,speed:1},30);
  assert.deepEqual(off,off1);
  assert.deepEqual(on,e.farmForecast(team,{...offline,completedLeagueRegions:[]},30));
  assert.equal(on.wins,30);
  assert.equal(off.wins,30);
  assert.ok(off.clearSeconds<on.clearSeconds);
  assert.ok(off.trainingXpPerClear<on.trainingXpPerClear);
  assert.ok(off.trainingXpPerClear/off.clearSeconds>on.trainingXpPerClear/on.clearSeconds);
  console.log(JSON.stringify({online:on,offline:off}));
});
