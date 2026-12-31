const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.join(__dirname, "..");
const scope = {postMessage() {}};
const context = vm.createContext({console, self:scope});
context.importScripts = (...files) => files.forEach(file => vm.runInContext(fs.readFileSync(path.join(root,"extension",file),"utf8"),context));
vm.runInContext(fs.readFileSync(path.join(root,"extension","simulation-worker.js"),"utf8"),context);
const run = code => JSON.parse(vm.runInContext("JSON.stringify("+code+")",context));
vm.runInContext(`
trials=3;
const specimen = (id, rank, shinyBonus, rosterIndex) => ({
  id, rank, level:100, rosterIndex, profile:gameData.dex[id], shiny:shinyBonus>0,
  shinyBonus, statMult:1, guideUid:"private-uid-"+rosterIndex, friendName:"private-friend",
  lent:rosterIndex===0, elite:true, bannedMoves:[],
});
const lineup = [[74451,5,.2],[483,5,0],[76,5,.12],[323,5,0],[635,5,.06],[700,5,.04]].map((x,i)=>specimen(...x,i));
const screen = {mode:"elite",target:644,zone:644,tier:4,level:100,size:6,night:true,currentTeam:lineup};
const threat = makeEliteThreat(screen);
`, context);
test("borrowed shiny bonus does not alter another member or apply twice",()=>{
  const before=run("lineup.map(mon=>fighter(mon,false,4).stats)");
  const changed=run("lineup.map((mon,i)=>fighter(i===0?{...mon,shinyBonus:0}:mon,false,4).stats)");
  assert.deepEqual(before.slice(1),changed.slice(1));
  assert.equal(before[0].atk, Math.floor((2*170+5)*1.2*1.15**4.1));
  assert.equal(changed[0].atk, Math.floor((2*170+5)*1.15**4.1));
  assert.deepEqual(run("fighter({...lineup[1],shinyBonus:.2},false,4).stats"),before[1]);
});
test("diagnostic snapshot uses actual final combatants, leaves search result identical and omits private identifiers",()=>{
  const original=run("raidBenchmarks('elite',lineup,threat,screen,false)");
  const debug=run("raidBenchmarks('elite',lineup,threat,{...screen,diagnosticCapture:true},false)");
  const {diagnostics,...result}=debug;
  assert.deepEqual(result,original);
  assert.equal(diagnostics.boss.maxHp,12248); // v0.6.40: ELITE.BASE.hp 2.7 + ELITE_ADJ 644 tier 4
  assert.equal(diagnostics.boss.finalStats.atk,533);
  assert.equal(diagnostics.current.members[0].shinyBonus,.2);
  assert.equal(diagnostics.current.members[1].shinyBonus,0);
  assert.equal(diagnostics.current.members[0].statMult,1);
  assert.equal(diagnostics.current.members[0].effectiveRank,4.1);
  assert.deepEqual(diagnostics.current.members.map(m=>m.finalStats),run("lineup.map(mon=>fighter(mon,false,4).stats)"));
  assert.ok(diagnostics.current.sample.hits.length>0);
  assert.equal(diagnostics.current.sample.bossHp,12248);
  assert.equal(diagnostics.current.sample.survivors.length,6);
  assert.equal(diagnostics.recommended.result.wins,result.best.wins);
  assert.ok(!JSON.stringify(diagnostics).includes("private-"));
  assert.ok(!JSON.stringify(diagnostics).includes("guideUid"));
});
test("Chrome and Safari expose the diagnostic copy surface",()=>{
  const safari=fs.readFileSync(path.join(root,"downloads","pokecatch-guide-safari.user.js"),"utf8");
  const ui=fs.readFileSync(path.join(root,"extension","simulation-popup.js"),"utf8");
  const excerpt=ui.slice(ui.indexOf("function renderRaidDiagnostics("),ui.indexOf("function renderRaidOutput("));
  assert.ok(safari.includes(excerpt));
  assert.match(ui,/renderRaidDiagnostics\(parent, result\.diagnostics\)/);
  assert.match(ui,/diagnosticCapture: mode === "elite"/);
  assert.match(safari,/diagnosticCapture: mode === "elite"/);
});
