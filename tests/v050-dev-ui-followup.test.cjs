const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const {createDocument} = require("./helpers/mini-dom.cjs");
const read = name => fs.readFileSync(path.join(__dirname,"..",name),"utf8");
const markup = read("extension/popup.html");
const safari = read("downloads/pokecatch-guide-safari.user.js");
const match = safari.indexOf("mountSafariGuide({markup: ") + "mountSafariGuide({markup: ".length;
const safariMarkup = JSON.parse(safari.slice(match).match(/^"(?:[^"\\]|\\.)*"/)[0]);
test("boss search directly selects one result, independently of region", () => {
  const html = markup.slice(markup.indexOf('<section id="fixed-simulator"'),markup.indexOf('</section>',markup.indexOf('<section id="fixed-simulator"'))+10);
  const doc = createDocument(html);
  const simSettings = {bossAnalysis:{kind:"elite",target:null,stage:5,region:"kanto",tier:5}};
  const context = vm.createContext({document:doc,simSettings,
    saveSimSettings: patch => Object.assign(simSettings,patch),
    eliteData:{zones:{150:{region:"kanto"},151:{region:"johto"},144:{region:"kanto"},493:{region:"sinnoh"}}},
    gameData:{dex:{150:{name:"뮤츠"},151:{name:"뮤"},144:{name:"프리져"},493:{name:"아르세우스"}}},
    simulationData:{knobs:{150:{},151:{},144:{}}}, currentGuideTab:()=>"boss"});
  vm.runInContext(read("extension/fixed-simulator.js")+"\nbindFixedSimulator();",context);
  const query = doc.getElementById("fixed-boss-query");
  const results = doc.getElementById("boss-picker-results");
  doc.getElementById("boss-picker-toggle").click();
  assert.equal(results.hidden,false);
  query.value="뮤";
  query.dispatchEvent({type:"input",target:query});
  const rows = [...results.querySelectorAll("button")];
  assert.deepEqual(rows.map(b=>b.textContent).sort(),["뮤","뮤츠"]);
  rows.find(b=>b.textContent==="뮤츠").click();
  assert.equal(simSettings.bossAnalysis.target,150);
  assert.equal(query.value,"뮤츠");
  assert.equal(results.hidden,true);
  assert.equal(doc.getElementById("fixed-boss").value,"150");
  const kind = doc.getElementById("boss-kind");
  kind.value="elite-league";
  kind.dispatchEvent({type:"change",target:kind});
  assert.equal(doc.getElementById("boss-target-controls").hidden,true);
  assert.equal(doc.getElementById("boss-league-controls").hidden,false);
});
test("Chrome and Safari share the five dex modes, six rarity toggles, and trade gear options",()=>{
  for (const html of [markup,safariMarkup]) {
    for (const id of ["dex-shiny-missing","dex-breed-owned","dex-evolve-owned","dex-breed-missing","dex-completion"]) assert.ok(html.includes('id="'+id+'"'));
    for (const id of ["dex-owned","dex-missing","dex-send","dex-receive","dex-level100","fixed-boss-group"]) assert.ok(!html.includes('id="'+id+'"'));
    assert.deepEqual([...html.matchAll(/data-dex-tier="(\d)"/g)].map(m=>m[1]),["0","1","2","3","4","5"]);
    const settings = html.slice(html.indexOf('id="shiny-trade-settings"'),html.indexOf("</details>",html.indexOf('id="shiny-trade-settings"')));
    assert.ok(settings.includes('id="shiny-trade-include-ranked"'));
    assert.ok(settings.includes("교환 규칙"));
  }
});
test("dex rarity chips combine selections and clearing restores all results",()=>{
  const doc = createDocument(markup);
  const region = doc.getElementById("dex-region");
  Object.defineProperty(region,"options",{get(){return [...region.children];}});
  region.value="kanto";
  doc.getElementById("dex-query").value=""; doc.getElementById("dex-copies").value="";
  const data={ownedDex:[],registeredDex:[],registeredShinyDex:[],registeredCompletion:[],dexEnd:151};
  const context=vm.createContext({document:doc,
    gameData:{dex:{1:{name:"이상해씨"},2:{name:"이상해풀"},3:{name:"이상해꽃"}}},
    pokecatchDexFilters:{rarity:{1:0,2:1,3:2},baseOf:id=>id,familyOf:id=>id,regionOf:()=>"kanto",fillRegions:select=>{const o=doc.createElement("option");o.value="kanto";select.append(o);}},
    normalize:s=>String(s??"").toLowerCase(), registerSet:x=>new Set(x),
    shinyDexOwnedSpecies:()=>new Map(),shinyDexSeen:()=>new Set(),shinyDexData:{formBase:{}},
    shinyBonusSpecies:new Set([1,2,3]),shinyTradeData:{evolutions:{}},shinyDexBreedingGaps:()=>new Map(),shinyDexEvolutionGaps:()=>new Map(),
    pokemonIcons:{icon:()=>null}});
  vm.runInContext(read("extension/dex-view.js")+"\nglobalThis.update=setupDexView("+JSON.stringify(data)+");",context);
  context.update.show(false);
  const count=doc.getElementById("dex-count");
  const chips=[...doc.querySelectorAll("[data-dex-tier]")];
  assert.match(count.textContent,/3종/);
  chips[0].click();assert.match(count.textContent,/1종/);
  chips[2].click();assert.match(count.textContent,/2종/);
  assert.equal(chips[0].getAttribute("aria-pressed"),"true");
  chips[0].click();chips[2].click();assert.match(count.textContent,/3종/);
});
