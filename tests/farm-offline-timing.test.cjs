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
  return vm.runInContext("({farmData,farmForecast,farmReplayRoutes,farmOfflineLeague,farmReplayXp,expeditionBaselineMon})",context);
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
  const on=e.farmForecast(team,{...offline,timingMode:"online"},30);
  const first=e.farmForecast(team,base,30);
  const off=e.farmForecast(team,offline,30);
  const off1=e.farmForecast(team,{...offline,speed:1},30);
  assert.deepEqual(off,off1);
  assert.deepEqual(first,e.farmForecast(team,{...offline,completedLeagueRegions:[]},30));
  assert.equal(on.clearSeconds,first.clearSeconds);
  assert.ok(on.trainingXpPerClear<first.trainingXpPerClear);
  assert.equal(on.wins,30);
  assert.equal(off.wins,30);
  assert.ok(off.clearSeconds<on.clearSeconds);
  assert.ok(off.trainingXpPerClear<on.trainingXpPerClear);
  assert.ok(off.trainingXpPerClear/off.clearSeconds>on.trainingXpPerClear/on.clearSeconds);
  const expectedXp = settings => e.farmReplayRoutes(settings).reduce((sum, chapter) =>
    sum + chapter.steps.filter(step=>step[0]===2).reduce((total, step) =>
      total + step[2].reduce((xp, foe) => xp + Math.round(
        settings.timingMode === "offline" || step !== chapter.steps.at(-1) ? foe[6] / 2.4 : foe[6]),0),0),0);
  assert.equal(on.trainingXpPerClear,expectedXp({...offline,timingMode:"online"}));
  assert.equal(off.trainingXpPerClear,expectedXp(offline));
  console.log(JSON.stringify({firstClear:first,online:on,offline:off}));
});

test("all league XP factors apply only to cleared ordinary route trainers",()=>{
  for (const [region,factor] of Object.entries({kanto:2.4,johto:2.2,hoenn:2,sinnoh:2,unova:2,kalos:2})) {
    assert.ok(Math.abs(e.farmReplayXp(1000*factor,region,true,false,null)-1000)<1e-9);
    assert.equal(e.farmReplayXp(1000*factor,region,false,false,null),1000*factor);
    assert.equal(e.farmReplayXp(1000,region,true,true,null),1000);
    assert.equal(e.farmReplayXp(1000,region,true,false,[]),1000);
  }
});
test("offline boss labels cover special zones and raids but not chapter mega, world boss or regular elite",()=>{
  const popup=fs.readFileSync(path.join(ext,"simulation-popup.js"),"utf8");
  const code=popup.slice(popup.indexOf("function battleTime("),popup.indexOf("function regionalRaidNote("));
  const ui=vm.runInNewContext(code+"\n({hasOfflineBossTiming,clearTimeLabel,offlineBossTimeLabel})");
  assert.equal(ui.hasOfflineBossTiming("capture",{timedMega:true},null),true);
  assert.equal(ui.hasOfflineBossTiming("capture",{timedMega:true,megaInChapter:true},null),false);
  assert.equal(ui.hasOfflineBossTiming("capture",{encounter:"raid"},null),true);
  assert.equal(ui.hasOfflineBossTiming("daily-raid",{},null),true);
  assert.equal(ui.hasOfflineBossTiming("capture",{worldBoss:true},null),false);
  assert.equal(ui.hasOfflineBossTiming("elite",{},5),false);
  assert.equal(ui.hasOfflineBossTiming("elite",{},6),true);
  assert.match(ui.clearTimeLabel({clearSeconds:28},true),/1배속.*28초/);
  assert.match(ui.offlineBossTimeLabel({clearActions:10}),/오프라인.*11초/);
  assert.equal(ui.offlineBossTimeLabel({clearActions:null}),"");
});
