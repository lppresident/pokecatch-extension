const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const {createDocument} = require("./helpers/mini-dom.cjs");
const read = p => fs.readFileSync(path.join(__dirname, "..", p), "utf8");
const src = read("extension/dex-view.js");
const safari = read("downloads/pokecatch-guide-safari.user.js");
const helper = source => source.slice(source.indexOf("function dexMissingFamilies("), source.indexOf("function setupDexView("));
const context = vm.createContext({});
for (const file of ["game-data.js","dex-species-data.js","shiny-dex-data.js","shiny-trade-data.js","dex-filters.js"]) {
  vm.runInContext(read("extension/"+file), context);
}
vm.runInContext(helper(src) + `
  this.rows = (data, limit=721) => dexMissingFamilies(data, Object.entries(gameData.dex)
    .map(([id, mon]) => ({id:Number(id),name:mon.name,mega:mon.mega}))
    .filter(row => row.id>=1 && row.id<=721 && !row.mega),limit);
`,context);
const ids = (data,limit) => new Set(context.rows(data,limit).map(row=>row.id));
test("families ignore all registration histories and show one lowest evolutionary root",()=>{
  const data={ownedDex:[],registeredDex:[1,2,3,25,26,172,133],registeredShinyDex:[1,3,25],registeredCompletion:[1,2,3]};
  const result=ids(data);
  assert.ok(result.has(1) && !result.has(2) && !result.has(3));
  assert.ok(result.has(172) && !result.has(25) && !result.has(26));
  assert.ok(result.has(133) && !result.has(134) && !result.has(700));
  assert.ok(result.has(132));
  assert.ok(!result.has(150) && !result.has(151) && !result.has(493));
  assert.deepEqual([...result],[...ids({ownedDex:[]})]);
  const early=ids(data,151);
  assert.ok(early.has(25) && !early.has(172) && !early.has(26));
  assert.ok([...early].every(id=>id<=151));
  assert.ok([...result].every(id=>vm.runInContext("shinyBonusSpecies.has("+id+")",context)));
});
test("only shiny ownership removes its whole family, including evolved forms, megas and other regions",()=>{
  const result=ids({ownedDex:[{id:3,quantity:1,shiny:0},{id:700,quantity:1,shiny:1},{id:71811,quantity:1,shiny:1},{id:49301,quantity:1,shiny:1},{id:47901,quantity:1,shiny:1},{id:17201,quantity:1,shiny:1},{id:132,quantity:0}]});
  assert.ok(result.has(1), "normal evolved member must not hide its shiny family");
  for (const id of [133,179,493,479,172]) assert.ok(!result.has(id), "unexpected family "+id);
  assert.ok(result.has(132));
  assert.ok(!ids({ownedDex:[{id:132,quantity:1,shiny:1}]}).has(132));
  assert.ok(ids({ownedDex:[{id:172,quantity:1,shiny:0}]},151).has(25));
  assert.ok(!ids({ownedDex:[{id:172,quantity:1,shiny:1}]},151).has(25));
  assert.ok(ids({ownedDex:[{id:3,quantity:1,shiny:0}],registeredShinyDex:[1,2,3]}).has(1));
  assert.ok(!ids({ownedDex:[{id:3,count:1,shinyCount:1}]}).has(1));
  assert.equal(ids({ownedDex:null}).size,0);
});
test("Ditto is eligible for shiny bonus display but is not newly enabled for trade",()=>{
  const block=src.slice(src.indexOf("function dexFamilyStatus("),src.indexOf("function dexMissingFamilies("));
  const c=vm.createContext({});
  for(const file of ["game-data.js","dex-species-data.js","shiny-dex-data.js","shiny-trade-data.js","dex-filters.js"])vm.runInContext(read("extension/"+file),c);
  const row=vm.runInContext(block+"\ndexFamilyStatus({dexEnd:721,ownedDex:[],registeredDex:[],registeredShinyDex:[]},132)[0]",c);
  assert.equal(row.id,132);
  assert.equal(row.available,true);
  assert.equal(row.trade,false);
});
test("the family mode works without dex registration and updates after acquisition",()=>{
  const doc=createDocument(read("extension/popup.html"));
  const region=doc.getElementById("dex-region");
  Object.defineProperty(region,"options",{get(){return [...region.children];}});
  region.value="kanto";doc.getElementById("dex-query").value="";doc.getElementById("dex-copies").value="";
  const ctx=vm.createContext({document:doc,
    gameData:{dex:{1:{name:"이상해씨"},2:{name:"이상해풀"},3:{name:"이상해꽃"},4:{name:"파이리"}}},
    pokecatchDexFilters:{rarity:{1:0,4:1},baseOf:id=>id,familyOf:id=>id<=3?1:id,regionOf:()=>"kanto",fillRegions:select=>{const o=doc.createElement("option");o.value="kanto";select.append(o);}},
    shinyDexOwnedSpecies:()=>new Map(),shinyDexSeen:()=>new Set(),shinyDexData:{formBase:{}},
    shinyBonusSpecies:new Set([1,2,3,4]),shinyTradeData:{evolutions:{}},shinyDexBreedingGaps:()=>new Map(),shinyDexEvolutionGaps:()=>new Map(),pokemonIcons:{icon:()=>null}});
  const data={ownedDex:[],dexEnd:151};
  vm.runInContext(src+"\nthis.update=setupDexView("+JSON.stringify(data)+");",ctx);
  ctx.update.show(false);
  const button=doc.getElementById("dex-family-missing"), count=doc.getElementById("dex-count");
  button.click();
  assert.equal(button.getAttribute("aria-pressed"),"true");assert.equal(count.textContent,"이로치 가족 미보유 · 2종");
  const query=doc.getElementById("dex-query");query.value="이상해꽃";query.dispatchEvent({type:"input",target:query});
  assert.equal(count.textContent,"이로치 가족 미보유 · 1종");
  query.value="";query.dispatchEvent({type:"input",target:query});
  ctx.update({...data,ownedDex:[{id:2,quantity:1,shiny:0}]});
  assert.equal(count.textContent,"이로치 가족 미보유 · 2종");
  ctx.update({...data,ownedDex:[{id:2,quantity:2,shiny:1}]});
  assert.equal(button.getAttribute("aria-pressed"),"true");assert.equal(count.textContent,"이로치 가족 미보유 · 1종");
  doc.querySelectorAll("[data-dex-tier]")[0].click();
  assert.equal(count.textContent,"이로치 가족 미보유 · 0종");
});
test("Chrome and Safari family algorithm, six buttons and split labels match; borrowed units don't count as owned",()=>{
  assert.equal(helper(src),helper(safari));
  const m=safari.match(/mountSafariGuide\(\{markup: ("(?:[^"\\]|\\.)*"), css: ("(?:[^"\\]|\\.)*")/);
  const markup=JSON.parse(m[1]), css=JSON.parse(m[2]);
  for (const html of [read("extension/popup.html"),markup]){
    assert.match(html,/id="dex-family-missing"[^>]*><span>이로치<\/span><span>가족 미보유<\/span>/);
    assert.match(html,/id="dex-shiny-missing"[^>]*><span>이로치<\/span><span>미등록<\/span>/);
  }
  for (const styles of [read("extension/popup.css"),css]){
    assert.match(styles,/#dex-list > \.dex-modes \{ grid-template-columns: repeat\(6,minmax\(0,1fr\)\)/);
    assert.doesNotMatch(styles,/#dex-list > \.dex-modes \{ grid-template-columns: repeat\(5,/);
  }
  for (const roster of [read("extension/roster.js"),safari]){
    const block=roster.slice(roster.indexOf("  function countOwned("),roster.indexOf("  // Zone/roaming attempts"));
    const probe=vm.runInNewContext("const owned=new Map(),countedOwned=new Set();"+block+"countOwned('f:friend:1',1,{});countOwned('loan',2,{lent:true});countOwned('mine',3,{shiny:true});[...owned.keys()]");
    assert.deepEqual([...probe],[3]);
  }
});
