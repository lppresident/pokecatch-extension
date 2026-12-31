const {test}=require("node:test"), assert=require("node:assert/strict"), fs=require("node:fs"), vm=require("node:vm"), path=require("node:path");
const root=path.join(__dirname,"../extension");
const read=name=>fs.readFileSync(path.join(root,name),"utf8");
const now=1798460000000, origin="https://pokecatch-online.app";
const api=vm.runInNewContext(read("game-alerts.js")+"\n({readGameAlertSnapshot,gameAlertEvents,gameAlertSchedule,gameAlertPrefs,gameAlertKinds})");
const prefs=api.gameAlertPrefs(Object.fromEntries(api.gameAlertKinds.map(x=>[x,true])));
const mon=(uid,level,id=25)=>({uid,level,id});
const save={trainer:{id:"test"},mons:[mon("a",99),mon("b",99),mon("c",99),mon("d",100),mon("e",99),mon("f",99)],team:["a","b","c","d","e","f"],
pension:{mons:[{mon:mon("p",99)}]},under:{slots:[{bay:2,start:now-3600000,end:now+120000}]},
worldOuts:[{id:"o",mon:mon("w",50),want:6,expires:now+180000,no:false,ready:now-1000}],tradeLog:[]};
const snap=(data,time=now)=>api.readGameAlertSnapshot(data,origin,time);
const json=x=>JSON.parse(JSON.stringify(x));
test("only observed Lv100 transitions; daycare and all six adventure slots independently",()=>{
  const old= snap(save), next=structuredClone(save);
  next.mons.forEach(m=>m.level=100);next.pension.mons[0].mon.level=100;
  next.team[4]="new";next.mons.push(mon("new",100));
  assert.deepEqual(json(api.gameAlertEvents(old,snap(next,now+1000),prefs).map(x=>[x.kind,x.mon?.uid])),[["pension100","p"],["adventure100","a"],["adventure100","b"],["adventure100","c"],["adventure100","f"]]);
  assert.equal(api.gameAlertEvents(null,snap(next),prefs).length,0);
  assert.equal(api.gameAlertEvents(old,snap(next),api.gameAlertPrefs({})).length,0);
  assert.equal(api.gameAlertEvents(old,snap({...next,trainer:{id:"other"}}),prefs).length,0);
});
test("daycare helpers (sup:1) share the pension list but never count as Lv100 alerts",()=>{
  const base={...save,pension:{mons:[{mon:mon("p",99)},{mon:mon("help",99),candy:0,sup:1}]}};
  const old=snap(base), next=structuredClone(base);
  next.pension.mons[1].mon.level=100;
  assert.equal(api.gameAlertEvents(old,snap(next,now+1000),prefs).length,0);
  assert.deepEqual(json(snap(next).pension.map(m=>m.uid)),["p"]);
  next.pension.mons[0].mon.level=100;
  assert.deepEqual(json(api.gameAlertEvents(old,snap(next,now+1000),prefs).map(x=>[x.kind,x.mon.uid])),[["pension100","p"]]);
});
test("packed saves and exact slot numbering",()=>{
  const s=snap({...save,fmt:2,mz:{m:save.mons.map(m=>[m.uid,m.id,m.level,0,0,0,0,{}])}});
  assert.deepEqual(json(s.adventure.map(m=>m.slot)),[1,2,3,4,5,6]);
});
test("the Lv100 carrier may occupy any slot; moving teammates never resets their level baseline",()=>{
 for(let carrier=0;carrier<6;carrier++){
  const initial=structuredClone(save);
  initial.mons.forEach(m=>m.level=99);
  initial.mons[carrier].level=100;
  initial.mons.push(mon("pc",99));
  const old=snap(initial), next=structuredClone(initial);
  next.team.reverse(); // same UIDs, different slot positions
  next.mons.forEach(m=>m.level=100);
  const events=api.gameAlertEvents(old,snap(next,now+1000),api.gameAlertPrefs({adventure100:true}));
  assert.equal(events.length,5);
  assert.equal(events.some(e=>e.mon.uid==="pc"||e.mon.uid===initial.mons[carrier].uid),false);
  assert.ok(events.every(e=>e.mon.slot===next.team.indexOf(e.mon.uid)+1));
 }
});
test("only current adventure members qualify; already-Lv100 replacements do not alert",()=>{
 const initial=structuredClone(save);
 initial.mons.push(mon("pc",99),mon("already",100));
 const next=structuredClone(initial);
 next.mons.find(m=>m.uid==="pc").level=100;
 next.team[0]="already";
 next.mons.find(m=>m.uid==="a").level=100; // now out of current team
 assert.equal(api.gameAlertEvents(snap(initial),snap(next,now+1000),api.gameAlertPrefs({adventure100:true})).length,0);
});
test("trade receipt is required; predicted flags and incoming exchanges never trigger",()=>{
 const old=snap(save), next=structuredClone(save);
 next.worldOuts=[];next.tradeLog=[{step:"done",id:6,at:now+2000},{step:"out-done",id:25,shiny:true,at:now+2000}];
 const current=snap(next,now+3000);
 const events=api.gameAlertEvents(old,current,prefs);
 assert.equal(events.length,1);assert.equal(events[0].kind,"tradeSuccess");assert.equal(events[0].receipt.id,25);
 assert.equal(api.gameAlertEvents(current,current,prefs).length,0);
 assert.equal(api.gameAlertEvents(old,snap(save,now+2000),prefs).length,0);
});
test("schedule exact end and one minute before expiry; cancel on recall/removal",()=>{
 const old=snap(save);
 assert.deepEqual(json(api.gameAlertSchedule(old,prefs,now).map(e=>[e.kind,e.when])),[["expeditionDone",now+120000],["tradeEnding",now+120000]]);
 const next=structuredClone(save);next.under.slots[0].recalled=now;next.worldOuts=[];
 assert.equal(api.gameAlertSchedule(snap(next),prefs,now).length,0);
 assert.equal(api.gameAlertSchedule(snap(save,now+200000),prefs,now+200000).length,0);
});
test("worker persists baselines, handles scheduled alarms, and suppresses duplicate notifications",async()=>{
 let clock=now;const db={}, alarms=new Map(), native=[];
 const event=()=>({addListener(){}});
 const chrome={storage:{local:{get:async keys=>Object.fromEntries((Array.isArray(keys)?keys:[keys]).map(k=>[k,db[k]])),set:async entries=>Object.assign(db,structuredClone(entries)),remove:async key=>delete db[key]},onChanged:event()},
 alarms:{getAll:async()=>[...alarms.values()],create:async(name,{when})=>alarms.set(name,{name,scheduledTime:when}),clear:async name=>alarms.delete(name),onAlarm:event()},
 notifications:{getPermissionLevel:async()=>"granted",create:async data=>native.push(data)},runtime:{getURL:path=>path,onMessage:event(),onStartup:event(),onInstalled:event()}};
 const ctx=vm.createContext({chrome,gameData:{dex:{25:{name:"피카츄"},6:{name:"리자몽"}}},Date:{now:()=>clock},console});
 vm.runInContext(read("game-alerts.js")+"\n"+read("game-alert-worker.js")+"\nglobalThis.run=reconcileGameAlerts; globalThis.prefkey=gameAlertPrefsKey;",ctx);
 db[ctx.prefkey]=json(prefs);
 await ctx.run(snap(save));assert.equal(native.length,0);assert.equal(alarms.size,2);
 const next=structuredClone(save);next.pension.mons[0].mon.level=100;
 clock+=1000;await ctx.run(snap(next,clock));await ctx.run(snap(next,clock));assert.equal(native.length,1);
 clock=now+120000;await ctx.run();await ctx.run();assert.equal(native.length,3);assert.equal(alarms.size,0);
 db[ctx.prefkey]=json(api.gameAlertPrefs({}));await ctx.run();assert.equal(alarms.size,0);
});
test("desktop panel uses the actual loaded elite compatibility function, not worker-only alias",()=>{
 const html=read("popup.html"), source=read("simulation-popup.js");
 const fn=source.slice(source.indexOf("function renderRaidDiagnostics("),source.indexOf("function renderDailyExpedition("));
 assert.match(html,/src="expedition\.js"/);
 const ctx=vm.createContext({game:{screen:{}},chosenOpponentTier:()=>null,raidOpponentStage:()=>1,hasOfflineBossTiming:()=>false,eliteTeamCompatible:()=>true,teamRaidCompatible:()=>true,expeditionCompatible:()=>true,raidComparisonSummary:()=>null,renderRaidTeam:()=>({}),renderEstimatedFriendBonus:()=>{},renderRaidCachedCopies:()=>{},candidates:[],simulationCard:()=>({}),simulationLine:()=>{},raidTimingNote:"",gameData:{dex:{}},renderRaidClones:()=>{}});
 vm.runInContext(fn+"\nglobalThis.render=renderRaidOutput",ctx);
 assert.doesNotThrow(()=>ctx.render("elite",{rows:[],size:6,best:null,current:null},{},false,()=>{}));
});
