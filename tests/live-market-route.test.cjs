const {test}=require("node:test"), assert=require("node:assert/strict"), fs=require("node:fs"), vm=require("node:vm"), path=require("node:path");
const read=f=>fs.readFileSync(path.join(__dirname,"..",f),"utf8");
const now=Date.now();
const row=(id,want,give,extra={})=>({id,want,give,level:20,rank:0,expires:now+600000,validUntil:now+240000,...extra});
const seed=(uid,id,extra={})=>({uid,id,marketEligible:true,level:20,rank:0,...extra});
const snapshot=(offers,opts={})=>({market:{loaded:6,available:10,quota:[{left:5},{left:2},{left:1}],offers},dexEnd:721,
  normalDex:[1,2,3,4,5,6,7,8,9],shinyDex:[1,4,7],held:[1,7],pool:[seed("a",1),seed("b",7)],pendingTargets:[],...opts});
const context=vm.createContext({gameData:{dex:Object.fromEntries(Array.from({length:9},(_,i)=>[i+1,{name:"mon"+(i+1)}]))},
  dexSpeciesData:{formBase:{},family:{}},shinyTradeData:{rarity:{1:0,2:0,3:0,4:0,5:0,6:0,7:0,8:0,9:1},noShiny:[],oneOnly:[],evolutions:{}},Date});
vm.runInContext(read("extension/shiny-trade-plan.js")+"\nglobalThis.plan=planLiveShinyTradesTask;",context);
function plan(s,options){const task=context.plan(s,options);let next;do{next=task.next()}while(!next.done);return JSON.parse(JSON.stringify(next.value));}
test("live target prefers unregistered intermediates, permits registered fallback only when needed",()=>{
 let s=snapshot([row("a1",1,2),row("a2",2,3),row("b1",1,4),row("b2",4,3)]);
 let r=plan(s,{objective:"target",query:"mon3"});
 assert.deepEqual(r.best[0].offerIds,["a1","a2"]); assert.deepEqual(r.best[0].gain,[2,3]);
 s.market.offers=s.market.offers.slice(2); r=plan(s,{objective:"target",query:"mon3"});
 assert.deepEqual(r.best[0].offerIds,["b1","b2"]); assert.equal(r.best[0].registeredHops,1);
});
test("automatic goal bundles distinct donors and offers within per-grade daily quota",()=>{
 const s=snapshot([row("x",1,2),row("y",2,3),row("z",7,5),row("t",5,6),row("expired",1,8,{expires:now-1}),row("bad",1,9),row("old",1,8,{validUntil:now-1})]);
 const r=plan(s,{objective:"max"}), best=r.best[0];
 assert.deepEqual([...best.gain].sort((a,b)=>a-b),[2,3,5,6]); assert.equal(best.tradeCount,4);
 assert.equal(new Set(best.offerIds).size,4);assert.equal(new Set(best.uids).size,2);assert.equal(best.spend[0],4);
 s.market.quota[0].left=2;assert.equal(plan(s,{objective:"max"}).best[0].tradeCount,2);
});
test("unknown quota, absent offers, protected donors, held/pending, stale and mystery are conservative",()=>{
 let s=snapshot([row("q",0,2,{have:[1,7]}),row("r",0,3,{have:[7]}),row("s",1,5),row("t",1,7),row("u",1,6,{validUntil:now-1})],
 {pendingTargets:[5],pool:[seed("a",1),seed("b",7,{marketEligible:false})]});
 const r=plan(s,{objective:"max"});assert.deepEqual(r.best[0].offerIds,["r","q"]);
 s.market.quota=null;assert.equal(plan(s,{objective:"max"}).reason,"quota");
 s.market.quota=[{left:1},{left:0},{left:0}];s.market.offers=[];assert.equal(plan(s,{objective:"max"}).reason,"offers");
});
test("native detail cache uses current account, side, actual quota, freshness and individual listing only",()=>{
 const source=read("extension/roster.js"); const start=source.indexOf("  function readLiveTradeMarket()"); const end=source.indexOf("  const shinyTrade = {",start);
 const raw=(id,give,want,extra={})=>({id,give_id:give,want_id:want,give_shiny:1,give_mon:{level:20},expires_at:new Date(now+600000).toISOString(),...extra});
 const store={"pokecatch-trades-sp-user-to":{at:now-2000,species:[[2,1,3,1],[3,1,1,0]]},
  "pokecatch-trades-sh-user-to":{"2:1":{at:now-1000,offers:[raw("ok",2,1),raw("self",2,1),raw("ended",2,1,{expires_at:new Date(now-1).toISOString()})]},
    "3:1":{at:now-310000,offers:[raw("stale",3,1)]}},
  "pokecatch-trades-sh-other-to":{"2:1":{at:now-1000,offers:[raw("other",2,1)]}}};
 const ctx=vm.createContext({Date,gameClock:now,account:"user",dexEntries:[],state:{link:{side:"to"},worldOuts:[{id:"self"}]},
  localStorage:{getItem:k=>JSON.stringify(store[k]??null)},document:{querySelectorAll:()=>["1 / 5","1 / 2","0 / 1"].map(textContent=>({textContent}))}});
 vm.runInContext(source.slice(start,end)+"\nglobalThis.market=readLiveTradeMarket();",ctx);
 const m=JSON.parse(JSON.stringify(ctx.market));assert.deepEqual(m.offers.map(o=>o.id),["ok"]);assert.equal(m.loaded,1);assert.equal(m.available,2);
 assert.deepEqual(m.quota.map(r=>r.left),[4,1,1]);
});
