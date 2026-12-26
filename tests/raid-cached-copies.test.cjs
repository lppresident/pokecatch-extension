const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const worker = fs.readFileSync(path.resolve(__dirname,"../extension/simulation-worker.js"),"utf8");
const code = worker.slice(worker.indexOf("function raidMember("),worker.indexOf("function raidCanEvolve("));
const {raidCachedCopyGroups,raidLineupKey} = vm.runInNewContext(code+"\n({raidCachedCopyGroups,raidLineupKey})");
const copy=(rosterIndex,id=376)=>({mon:{rosterIndex,id,level:100}});
const mine=copy(1), friend=copy(2), other=copy(3), absent=copy(4), distinct=copy(5,437), blocked=copy(6);
const team=[friend,distinct];
const result=(trials,wins)=>({trials,wins,clearSeconds:10,damage:.9});
test("only exact ordered same-species swap results are reused; biggest sample wins",()=>{
  const groups=raidCachedCopyGroups(team,[mine,friend,other,absent,distinct,blocked],(a,b)=>a!==blocked&&a!==b,[
    {team:[mine,distinct],result:result(20,18)},
    {team:[mine,distinct],result:result(100,99)},
    {team:[mine,distinct],result:result(48,47)},
    {team:[distinct,other],result:result(100,100)}
  ]);
  assert.equal(groups.length,1);
  const {member,alternatives}=groups[0];
  assert.equal(member.id,2);
  assert.equal(alternatives.length,3);
  assert.equal(alternatives[0].member.id,1);
  assert.equal(alternatives[0].result.trials,100);
  assert.equal(alternatives[0].result.wins,99);
  assert.equal(alternatives[1].result,null);
  assert.equal(alternatives[2].result,null);
  assert.notEqual(raidLineupKey([mine,distinct]),raidLineupKey([distinct,mine]));
  assert.notEqual(raidLineupKey([mine,distinct]),raidLineupKey([copy(1,70031),distinct]));
});
test("no new work or output when no compatible same-species copy",()=>{
  assert.equal(raidCachedCopyGroups(team,[friend,distinct],()=>true,[]).length,0);
  assert.equal(raidCachedCopyGroups([],[],()=>true,[]).length,0);
});

const extended=worker.slice(worker.indexOf("function raidMember("),worker.indexOf("function raidCanEvolve("));
const compareCode=worker.slice(worker.indexOf("function compareBattleSuccess("),worker.indexOf("// v0.4.85: cooperative"));
const {raidCopyRecheckTask,raidCachedMultiCopies,compareBattleSuccess}=vm.runInNewContext(compareCode+extended+"\n({raidCopyRecheckTask,raidCachedMultiCopies,compareBattleSuccess})");
test("near-tie recheck can reverse 100-trial noise without comparing raw win counts",()=>{
  friend.mon.lent=true;
  const base=result(100,100),alt=result(100,97);
  const calls=[];
  function* bench(lineup,n) {
    calls.push([lineup[0].mon.rosterIndex,n]);
    return lineup[0]===friend ? {...result(n,1947),clearSeconds:494} : {...result(n,1966),clearSeconds:489};
  }
  const task=raidCopyRecheckTask(team,base,[friend,mine,distinct],(a,b)=>a!==b,[
    {team,result:base},{team:[mine,distinct],result:alt}
  ],bench,compareBattleSuccess);
  let step=task.next();while(!step.done)step=task.next();
  assert.equal(step.value.team[0],mine);
  assert.equal(step.value.result.wins,1966);
  assert.deepEqual(calls,[[2,2000],[1,2000]]);
  assert.ok(compareBattleSuccess(result(2000,1966),result(100,100))>0);
});
test("clearly inferior copies do not consume additional simulation",()=>{
  const task=raidCopyRecheckTask(team,result(100,100),[friend,mine,distinct],(a,b)=>a!==b,[
    {team:[mine,distinct],result:result(100,20)}
  ],function*(){throw Error("unexpected simulation");},compareBattleSuccess);
  assert.equal(task.next().value,null);
});
test("multi-slot selection looks up only existing exact lineups",()=>{
  const replacement=copy(8,437);
  const groups=raidCachedCopyGroups(team,[friend,mine,distinct,replacement],(a,b)=>a!==b,[]);
  const variants=raidCachedMultiCopies(team,groups,[
    {team:[mine,replacement],result:result(20,18)},
    {team:[mine,replacement],result:result(100,95)},
    {team:[replacement,mine],result:result(200,200)}
  ]);
  assert.equal(variants.length,1);
  assert.equal(variants[0].key,"0:1,1:8");
  assert.equal(variants[0].result.trials,100);
});
