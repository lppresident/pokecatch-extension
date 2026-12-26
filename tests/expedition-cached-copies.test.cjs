const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const path=require("node:path");
const root=path.resolve(__dirname,"..");
const worker=fs.readFileSync(path.join(root,"extension/simulation-worker.js"),"utf8");
const code=worker.slice(worker.indexOf("function expeditionCopyComparison("),worker.indexOf("function slotTeams("));
const context={expeditionCompatible:(a,b)=>a.id!==b.id&&!(a.lent&&b.lent),
  friendLootBonus:mons=>Math.max(0,...mons.map(m=>m.lootBonus??0)),
  expeditionLootForecast:()=>{throw Error("unexpected forecast")}};
const compare=vm.runInNewContext(code+"\nexpeditionCopyComparison",context);
const mon=(i,id,lent=false,extra={})=>({rosterIndex:i,id,lent,expedition:true,level:100,profile:{name:String(id)},...extra});
const pool=[mon(0,10,true,{lootBonus:.1,friendName:"A"}),mon(1,20),mon(2,30),mon(3,10),mon(4,10,true,{friendName:"B"}),mon(5,20,true),mon(6,10,true,{usedToday:true}),mon(7,10,true,{away:true}),mon(8,10,true)];
const sample=(team,mean,trials)=>({team,mean,trials,low:10,high:300});
test("same species copy, exact order, highest trial count and no extra battle",()=>{
  const {groups,multi}=compare([0,1,2],pool,[sample([3,1,2],250,5),sample([3,1,2],255,100),
    sample([1,4,2],300,100),sample([3,5,2],260,32),sample([0,5,2],999,100)],{blocked:new Set([8])}).copyComparison;
  const rows=groups[0].alternatives;
  assert.deepEqual(Array.from(rows,r=>r.member.id),[3,4]);
  assert.equal(rows[0].result.mean,255);
  assert.equal(rows[0].result.trials,100);
  assert.equal(rows[1].result,null);
  assert.equal(groups[1].alternatives[0].legal,false);
  assert.equal(multi.length,1);
  assert.equal(multi[0].key,"0:3,1:5");
  assert.equal(multi[0].result.mean,260);
});
test("no same species borrowed alternative produces no new result fields",()=>{
  assert.equal(compare([0,1,2],pool.slice(0,3),[]).copyComparison,undefined);
});
test("Safari embeds the same comparison implementation",()=>{
  const safari=fs.readFileSync(path.join(root,"downloads/pokecatch-guide-safari.user.js"),"utf8");
  assert.ok(safari.includes(code));
});
