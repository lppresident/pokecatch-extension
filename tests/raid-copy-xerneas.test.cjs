const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const root=path.join(__dirname,"../extension");
const worker=fs.readFileSync(path.join(root,"simulation-worker.js"),"utf8");
const imports=worker.match(/importScripts\(([\s\S]*?)\);/);
const files=[...imports[1].matchAll(/"([^"]+)"/g)].map(x=>x[1]);
const code=files.map(n=>fs.readFileSync(path.join(root,n),"utf8")).join("\n")+"\n"+worker.replace(imports[0],"");
const api=new Function("self", code+"\nreturn {gameData,fighter,eliteCombatant,makeEliteBattle,raidCopyRecheckTask,compareBattleSuccess,pkcDrainTask,eliteGrowthCompatible};")({postMessage(){}});
test("Xerneas: borrowed vs own is rechecked with the new learnsets and powers",()=>{
  const {gameData,fighter,eliteCombatant,makeEliteBattle,raidCopyRecheckTask,compareBattleSuccess,pkcDrainTask,eliteGrowthCompatible}=api;
  const tier=5, level=100, target=gameData.dex[716];
  const boss=fighter({id:716,profile:target,level,rank:tier,shiny:true,shinyBonus:.1},false,tier);
  boss.hp=54000;
  const combatant=eliteCombatant({id:716,profile:target,level},boss.stats,boss.hp,boss.moves);
  const battle=makeEliteBattle(combatant,716,5,false,{power:.97});
  const specs=[
    [70031,.14,{h:"spe",up:{spa:25}}],
    [3,.14,{}],
    [589,.12,{h:"spa",up:{atk:25}}],
    [437,.18,{}],
    [250,0,{h:"spa",up:{atk:25}}],
    [376,.04,{h:"spe",up:{atk:25}}],
    [376,.12,{h:"spa",up:{atk:25}}]
  ];
  const entries=specs.map(([id,sb,taste],rosterIndex)=>{
    const mon={id,profile:gameData.dex[id],rosterIndex,level,rank:5,shiny:sb>0,shinyBonus:sb,taste,lent:rosterIndex===5};
    const unit=fighter(mon,false,tier);
    return {mon,unit,combatant:eliteCombatant(mon,unit.stats,unit.hp,unit.moves)};
  });
  const base=entries.slice(0,6),alt=[...base.slice(0,5),entries[6]];
  const run=(team,n)=>battle(team.map(e=>e.combatant),n);
  const rBase=run(base,100),rAlt=run(alt,100);
  // v0.4.104 corrected hyper-beam/giga-impact to the live effective 90 power, which changes this seeded run
  // (previously base 100, alt 97, total 1966). The recheck still reverses the base result in favour of alt.
  // v0.6.354 boss rage scales with surviving allies; this seeded run shifts to base 93 / alt 95.
  // v0.6.40 Xerneas burst moonblast -> geomancy (fairy 130); the fixed inputs now give base 52 / alt 51
  // and the targeted recheck still reverses in favour of the owned copy (1141/2000).
  // Combined v0.6.40 learnsets + HP/status-dependent powers: owned copy now leads the initial sample.
  assert.equal(rBase.wins,43);assert.equal(rAlt.wins,57);
  const checked=pkcDrainTask(raidCopyRecheckTask(base,rBase,entries,
    (a,b)=>a!==b&&eliteGrowthCompatible(a.mon,b.mon),[{team:base,result:rBase},{team:alt,result:rAlt}],
    function*(team,n){return yield* battle.task(team.map(e=>e.combatant),n);},compareBattleSuccess));
  assert.equal(checked.team[5],entries[6]);
  assert.equal(checked.result.wins,1141); // v0.6.40 geomancy: was 1924 in v0.6.354
});
