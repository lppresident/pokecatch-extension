const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const {createHash} = require("node:crypto");
const path = require("node:path");
const root = path.join(__dirname, "..");
const src = fs.readFileSync(path.join(root, "downloads/pokecatch-guide-safari.user.js"), "utf8");
const baseline = process.env.PKC_BASELINE && fs.readFileSync(process.env.PKC_BASELINE, "utf8");
const json = data => JSON.parse(JSON.stringify(data));
const goldenFile = path.join(__dirname, "v0485-goldens.json");
const goldens = fs.existsSync(goldenFile) ? JSON.parse(fs.readFileSync(goldenFile,"utf8")) : {};
// Stable across Node engines: tolerate only insignificant floating-point noise.
function checkGolden(name, result) {
  const digest = createHash("sha256").update(JSON.stringify(result, (_, value) =>
    typeof value === "number" && Number.isFinite(value) ? Number(value.toPrecision(12)) : value)).digest("hex");
  if (process.env.PKC_RECORD_BASELINE === "1") {
    assert.ok(baseline, "goldens must be recorded only with the v0.4.85 baseline comparison");
    goldens[name] = digest;
    fs.writeFileSync(goldenFile, JSON.stringify(goldens, null, 2)+"\n");
  } else assert.equal(digest, goldens[name], "reference result changed: "+name);
}
const pick = (s, start, end) => {
  const a = s.indexOf(start), b = s.indexOf(end, a);
  assert.ok(a >= 0 && b > a);
  return s.slice(a, b);
};
const workerSrc = s => pick(s, "function safariSimulation(", "\nfunction initialize(");
const wrapperSrc = pick(src, "function safariSimulationWorker(", '\n"use strict";');
const framework = {console, structuredClone, setTimeout, clearTimeout, Blob, URL};
function engine(s) {
  const scope = {postMessage() {}};
  const context = vm.createContext({...framework, self: scope});
  const source = workerSrc(s);
  const expose = `
    globalThis.api = {setTrials: n => {trials = n;}, mon: id => ({...expeditionBaselineMon(id), rosterIndex:id, expedition:true, elite:true, tower:true}),
      dex: gameData.dex, theme: Object.keys(themes)[0], themes: Object.keys(themes), dailyExpeditionPlan, slotTeams, farmForecast, farmPartyOptions, analyzeFarmTeam, compareFarmRankSubstitutes, eliteLeagueBenchmarks, growthGuide, expeditionGrowth, adventureGrowth, leagueGrowth, raidBenchmarks, blocBossBenchmarks, candyFactoryBenchmarks, dailyRaidBenchmarks, towerBenchmarks, planShinyTrades,
      tasks: {dailyExpeditionPlan: dailyExpeditionPlanTask, slotTeams: slotTeamsTask, farmForecast: typeof farmForecastTask === "function" && farmForecastTask, farmPartyOptions: typeof farmPartyOptionsTask === "function" && farmPartyOptionsTask, analyzeFarmTeam: typeof analyzeFarmTeamTask === "function" && analyzeFarmTeamTask, compareFarmRankSubstitutes: typeof compareFarmRankSubstitutesTask === "function" && compareFarmRankSubstitutesTask, eliteLeagueBenchmarks: typeof eliteLeagueBenchmarksTask === "function" && eliteLeagueBenchmarksTask, growthGuide: typeof growthGuideTask === "function" && growthGuideTask, expeditionGrowth: typeof expeditionGrowthTask === "function" && expeditionGrowthTask, adventureGrowth: typeof adventureGrowthTask === "function" && adventureGrowthTask, leagueGrowth: typeof leagueGrowthTask === "function" && leagueGrowthTask, raidBenchmarks: raidBenchmarksTask, blocBossBenchmarks: typeof blocBossBenchmarksTask === "function" && blocBossBenchmarksTask, candyFactoryBenchmarks: typeof candyFactoryBenchmarksTask === "function" && candyFactoryBenchmarksTask, dailyRaidBenchmarks: typeof dailyRaidBenchmarksTask === "function" && dailyRaidBenchmarksTask, towerBenchmarks: towerBenchmarksTask, planShinyTrades: planShinyTradesTask},
      eventEntry, makeEntry: mon => {const unit = fighter(mon);return {mon, unit, combatant:eliteCombatant(mon,unit.stats,unit.hp,unit.moves)};}, battle: mon => {const unit=fighter(mon);return makeEliteBattle(eliteCombatant(mon,unit.stats,unit.hp,unit.moves), mon.id, 1, false, {power:1});}
    };`;
  vm.runInContext(source.slice(0,source.lastIndexOf("}")) + expose + "}\nsafariSimulation();", context);
  const api=context.api;api.setTrials(3);
  return api;
}
const e=engine(src), old=baseline && engine(baseline);
const pool = [3,6,9,65,76,130].map(e.mon);
const settings = {chapter:0, activeRegion:"kanto", unlocked:0, badges:[], speed:4, autoSwitch:true, singleClear:true};
const growthSettings={currentTeam:pool, jewels:{},normalStones:{},shinyStones:{},owned:pool.map(m=>({id:m.id,quantity:1,shiny:0})),dexEnd:0,useCurrent:true,deep:false,autoSwitch:true};
const boss=e.mon(150);
const threat={target:boss.profile,foeTypes:boss.profile.types,tier:1,available:[]};
const screen={target:150,zone:150,size:6,level:100,currentTeam:pool,exactProjection:true};
function verify(name,args,{minSteps=2}={}) {
  test(name+" yields and returns identical results",()=>{
    const expected=json(e[name](...structuredClone(args)));
    // Keep the original plan golden intact: only strip the three added reward
    // fields, and restore the original ordering of reward properties for hashing.
    const originalPlan = result => JSON.parse(JSON.stringify(result, (_, value) => {
      if (value && typeof value === "object" && !Array.isArray(value) &&
          ["uncommon", "rare", "legendary", "mega"].every(key => key in value)) {
        const {from, uncommon, rare, legendary, mega, common, rareCandy, bigCandy, ...rest} = value;
        return {...(from === undefined ? {} : {from}), uncommon, rare, legendary, mega, ...rest};
      }
      return value;
    }));
    const reference = name === "dailyExpeditionPlan" ? originalPlan(expected) : expected;
    if(old) assert.deepEqual(reference,json(old[name](...structuredClone(args))),"v0.4.85 result changed");
    checkGolden(name,reference);
    if (name === "dailyExpeditionPlan") {
      assert.ok(expected.loot.length);
      for (const row of expected.loot) {
        for (const grade of ["common", "rareCandy", "bigCandy"]) assert.ok(Number.isFinite(row[grade]), grade);
      }
    }
    const task=e.tasks[name](...structuredClone(args));
    let count=0, step=task.next();
    while(!step.done){count++;step=task.next();}
    assert.ok(count>=minSteps,"expected meaningful checkpoints");
    assert.deepEqual(json(step.value),expected);
  });
}
verify("farmForecast",[pool,settings,3]);
verify("farmPartyOptions",[pool.slice(0,2),settings,[],false]);
verify("analyzeFarmTeam",[pool.slice(0,2),pool.slice(0,3),settings,{}]);
verify("compareFarmRankSubstitutes",[pool.slice(0,2),pool.slice(0,3),settings,[3],{}]);
verify("eliteLeagueBenchmarks",[pool,"kanto",1,false,pool,false,true]);
verify("slotTeams",[{theme:e.theme},pool.slice(0,3),151,false]);
verify("dailyExpeditionPlan",[{kind:"expedition-daily",candidates:pool,bays:[{bay:0,busy:false,theme:e.theme}],remaining:1,excludedThemes:e.themes.slice(2),undergroundBest:50,undergroundPlates:false,dexEnd:151,autoSwitch:true},false]);
verify("expeditionGrowth",[pool.slice(0,3),{...growthSettings,currentTeam:pool.slice(0,3),dexEnd:151},{theme:e.theme,from:1}]);
verify("adventureGrowth",[pool,growthSettings,settings]);
verify("leagueGrowth",[pool,growthSettings,"kanto",1]);
verify("raidBenchmarks",["elite",pool,threat,screen,false,undefined,false]);
verify("blocBossBenchmarks",[pool.slice(0,2).map(m=>e.eventEntry(m,false)),[],{target:143,size:2,taste:"atk"},false]);
verify("candyFactoryBenchmarks",[pool.slice(0,2).map(m=>e.eventEntry(m,false)),[],{type:"grass",size:2,dexEnd:151,from:210,day:"2026-12-26",autoSwitch:true},false]);
test("tower floor checkpoints preserve results",()=>{
  const args=[pool,{week:"2026-W52",autoSwitch:true},2,()=>{}];
  const expected=json(e.towerBenchmarks(...args));
  if(old)assert.deepEqual(expected,json(old.towerBenchmarks(...args)));
  checkGolden("towerBenchmarks",expected);
  const task=e.tasks.towerBenchmarks(...args);let n=0,step=task.next();
  while(!step.done){n++;step=task.next();}
  assert.ok(n>4);assert.deepEqual(json(step.value),expected);
});
test("daily raid team and helper search preserves results",()=>{
  function args(api){
    const mons=[3,6,9].map(api.mon), target=api.mon(150), unit=api.makeEntry(target).unit;
    return [mons.map(api.makeEntry),[],{size:2,selectedHelpers:[],availableHelpers:[],lentMons:[]},false,api.makeEntry,unit,api.battle(target)];
  }
  const expected=json(e.dailyRaidBenchmarks(...args(e)));
  if(old)assert.deepEqual(expected,json(old.dailyRaidBenchmarks(...args(old))));
  checkGolden("dailyRaidBenchmarks",expected);
  const task=e.tasks.dailyRaidBenchmarks(...args(e));let n=0,step=task.next();
  while(!step.done){n++;step=task.next();}
  assert.ok(n>4);assert.deepEqual(json(step.value),expected);
});
const snapshot={badges:[],pending:[],used:[0,0,0],normalDex:Array.from({length:151},(_,i)=>i+1),shinyDex:[19],held:[19],gifts:[],pendingTargets:[],dexEnd:151,unlocked:1,pool:[{id:19,iv:1,rank:0,level:100,inCare:false}]};
verify("planShinyTrades",[snapshot,{objective:"max",region:""}]);
test("ranked trade copies are protected unless opted in",()=>{
  const ranked={...snapshot,pool:[{...snapshot.pool[0],rank:1}]};
  assert.equal(e.planShinyTrades(ranked,{objective:"max"}).best.length,0);
  assert.ok(e.planShinyTrades(ranked,{objective:"max",includeRanked:true}).best.length>0);
});
function harness(behavior) {
  let native;
  const page={onmessage(){},postMessage(){}};
  const context=vm.createContext({...framework,self:page,document:{hidden:true},
    URL:{createObjectURL:()=>"blob:test",revokeObjectURL(){}},
    setTimeout:(fn,ms)=>setTimeout(fn,ms===30000?1:ms===5000?20:ms),
    Worker:class{
      constructor(){if(behavior==="throw")throw Error("CSP");native=this;this.sent=[];}
      postMessage(data){this.sent.push(data);}
      terminate(){this.terminated=true;}
    }});
  vm.runInContext(wrapperSrc+"\n"+workerSrc(src)+"\nthis.create=safariSimulationWorker;this.engine=safariSimulation;",context);
  return {context,page,native:()=>native};
}
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
for (const behavior of ["throw","error","timeout"]) test("CSP "+behavior+": queue snapshot, progress, result, no page-global writes",async()=>{
  const {context,page,native}=harness(behavior);
  const prior=[page.onmessage,page.postMessage];const messages=[];
  const w=context.create(context.engine);
  const input={kind:"shiny-trade",snapshot:structuredClone(snapshot),options:{objective:"max",region:""}};
  const result=new Promise((resolve,reject)=>{w.onmessage=({data})=>{messages.push(data);if(data.error)reject(Error(data.message));if(data.result)resolve(json(data.result));};w.onerror=reject;});
  w.postMessage(input);input.snapshot.pool.length=0;
  if(behavior==="error")native().onerror(new Error("CSP"));
  assert.equal(messages.length,0);
  const output=await result;
  assert.ok(output.best.length);
  assert.deepEqual(output,json(e.planShinyTrades(snapshot,{objective:"max",region:""})));
  assert.ok(messages.some(m=>m.searchProgress));
  assert.deepEqual([page.onmessage,page.postMessage],prior);
  w.terminate();
});
test("inline calculation can be cancelled mid-task, queued work is discarded",async()=>{
  const {context,page}=harness("throw");
  const prior=[page.onmessage,page.postMessage];
  const fn=vm.runInContext(`(scope)=>{scope.onmessage=()=> (function*(){for(let i=0;i<100;i++){scope.postMessage({progress:i});const end=Date.now()+2;while(Date.now()<end){}yield;}scope.postMessage({result:true});})();}`,context);
  const w=context.create(fn);let progress=0,done=false;
  w.onmessage=({data})=>{if(data.progress!==undefined)progress++;else done=true;};
  w.postMessage({});w.postMessage({});
  // Wait for a progress report, then cancel on the page event loop.
  while(!progress)await wait(3);
  w.terminate();const count=progress;
  await wait(50);
  assert.ok(count>0 && count<100);assert.equal(progress,count);assert.equal(done,false);
  assert.deepEqual([page.onmessage,page.postMessage],prior);
});
test("native handshake forwards only jobs and never the ready message",()=>{
  const {context,native}=harness("native");const w=context.create(context.engine);const m=native();const received=[];
  w.onmessage=({data})=>received.push(data);w.postMessage({kind:"test"});
  assert.equal(m.sent.length,0);
  m.onmessage({data:{__pkcWorkerReady:true}});
  assert.equal(m.sent.length,1);assert.equal(received.length,0);
  m.onmessage({data:{result:1}});assert.deepEqual(received,[{result:1}]);
  w.terminate();assert.ok(m.terminated);
});

test("Chrome and Safari worker entry produce equal farming and shiny-trade results",()=>{
  const received=[];const self={postMessage:data=>received.push(data)};
  const context=vm.createContext({...framework,self});
  context.importScripts=(...files)=>{for(const name of files)vm.runInContext(fs.readFileSync(path.join(root,"extension",name),"utf8"),context,{filename:name});};
  vm.runInContext(fs.readFileSync(path.join(root,"extension/simulation-worker.js"),"utf8"),context);
  const other=[];const safari=vm.createContext({...framework,self:{postMessage:data=>other.push(data)}});
  vm.runInContext(workerSrc(src)+"\nsafariSimulation();",safari);
  for(const data of [{kind:"shiny-trade",snapshot,options:{objective:"max",region:""}},{kind:"farm",scenario:"current",candidates:pool,currentTeam:pool,settings,trials:100}]){
    received.length=0;other.length=0;
    self.onmessage({data:structuredClone(data)});safari.self.onmessage({data:structuredClone(data)});
    assert.ok(received.at(-1)?.result);assert.ok(other.at(-1)?.result);
    assert.deepEqual(json(received.at(-1)),json(other.at(-1)));
  }
});
test("actual farming worker accepts cancellation before its final result",async()=>{
  const {context}=harness("throw");const w=context.create(context.engine);
  let progress=false,done=false;
  const first=new Promise((resolve,reject)=>{w.onerror=reject;w.onmessage=({data})=>{if(data.error)reject(Error(data.message));if(data.searchProgress){progress=true;resolve();}if(data.result)done=true;};});
  w.postMessage({kind:"farm",scenario:"current",candidates:pool,currentTeam:pool,settings:{...settings,singleClear:false},trials:500});
  await first;w.terminate();await wait(50);
  assert.ok(progress);assert.equal(done,false);
});
