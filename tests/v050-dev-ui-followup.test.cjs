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
  assert.deepEqual(rows.map(b=>b.textContent).sort(),["뮤 · 엘리트","뮤츠 · 엘리트"]);
  rows.find(b=>b.textContent==="뮤츠 · 엘리트").click();
  assert.equal(simSettings.bossAnalysis.target,150);
  assert.equal(query.value,"뮤츠 · 엘리트");
  assert.equal(results.hidden,true);
  assert.equal(doc.getElementById("fixed-boss").value,"elite:150");
  doc.getElementById("boss-picker-toggle").click();
  query.value="아르세우스";
  query.dispatchEvent({type:"input",target:query});
  // v0.6.40: the world boss now opens elite I~V / chroma as well as the capture fight.
  assert.deepEqual([...results.querySelectorAll("button")].map(b=>b.textContent),["아르세우스 · 엘리트", "아르세우스 · 포획전"]);
  [...results.querySelectorAll("button")].find(b=>b.textContent==="아르세우스 · 포획전").click();
  assert.equal(simSettings.bossAnalysis.kind,"capture");
  assert.equal(simSettings.bossAnalysis.target,493);
  doc.getElementById("boss-picker-toggle").click();
  query.value="리그";
  query.dispatchEvent({type:"input",target:query});
  results.querySelectorAll("button")[0].click();
  assert.equal(doc.getElementById("boss-target-controls").hidden,false);
  assert.equal(doc.getElementById("boss-league-controls").hidden,false);
  assert.equal(doc.getElementById("fixed-stage-row").hidden,true);

});
test("Chrome and Safari share the six dex modes, six rarity toggles, and trade gear options",()=>{
  for (const html of [markup,safariMarkup]) {
    for (const id of ["dex-shiny-missing","dex-breed-owned","dex-evolve-owned","dex-breed-missing","dex-family-missing","dex-completion"]) assert.ok(html.includes('id="'+id+'"'));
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

test("trade objective scope sends the selected region to the optimizer without reading the dex filter",async ()=>{
  const doc=createDocument(markup);
  const dexRegion=doc.getElementById("dex-region");
  for(const select of doc.querySelectorAll("select")){
    Object.defineProperty(select,"options",{get(){return [...select.children];}});
    select.value=select.children[0]?.getAttribute("value")??"";
  }
  for(const [value,label] of [["kanto","관동"],["johto","성도"]]){
    const option=doc.createElement("option");
    option.value=value;option.textContent=label;dexRegion.append(option);
  }
  dexRegion.value="johto";
  doc.getElementById("dex-query").value="도감 전용 검색어";
  const query=doc.getElementById("shiny-trade-query");
  query.value="";
  doc.getElementById("shiny-trade").hidden=false;
  doc.getElementById("dex-view").hidden=false;
  const game={shinyTrade:{pool:[],offers:0},ownedDex:[],registeredShinyDex:[]};
  let request;
  let guide;
  class Worker{postMessage(data){request=data;}terminate(){}}
  const context=vm.createContext({document:doc,game,
    gameData:{dex:{150:{name:"뮤츠"}}},shinyDexData:{members:{kanto:[1],johto:[2]},formBase:{}},
    shinyTradeData:{offers:5,noShiny:[],oneOnly:[]},shinyTradeGrades:["흔함","조금 드묾","드묾"],
    shinyTradeQuota:()=>({left:[5,2,1],caps:[5,2,1],pending:[0,0,0],used:[0,0,0]}),
    localStorage:{getItem:()=>JSON.stringify({displayVersion:2}),setItem(){}},
    refreshGame:async()=>true,Worker,publishTradeGuide:value=>{guide=value;}});
  vm.runInContext(read("extension/shiny-trade-panel.js")+"\nglobalThis.trade=shinyTradePanel;",context);
  context.trade.update(game);
  const objective=doc.getElementById("shiny-trade-objective");
  assert.deepEqual([...objective.options].map(o=>o.textContent),["전체 도감 채우기","관동 지방 채우기","성도 지방 채우기","특정 포켓몬 등록"]);
  objective.value="max:kanto";objective.dispatchEvent({type:"change",target:objective});
  assert.equal(doc.getElementById("shiny-trade-query-row").hidden,true);
  assert.equal(dexRegion.value,"johto");
  doc.getElementById("calculate-shiny-trade").click();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(request.options.objective,"max");
  assert.equal(request.options.region,"kanto");
  assert.equal(request.options.query,"");
  assert.equal(guide.region,"kanto");
  // Cancel the mock run by selecting a specific target.
  context.trade.setTarget("shiny",150);
  assert.equal(objective.value,"target");
  assert.equal(query.value,"뮤츠");
  assert.equal(doc.getElementById("shiny-trade-query-row").hidden,false);
  doc.getElementById("calculate-shiny-trade").click();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(request.options.objective,"target");
  assert.equal(request.options.region,"");
  assert.equal(request.options.query,"뮤츠");
  assert.equal(dexRegion.value,"johto");
});


test("native shiny market no longer gets a custom filter or hidden cards",()=>{
  const card = {classList:{contains:name=>name==="ot-sp"},dataset:{k:"150:1"},
    getClientRects:()=>[{}],closest:()=>null};
  let nativeQueries=0;
  const screen = {querySelectorAll:()=>[card],querySelector:()=>{nativeQueries++;throw Error("must not query wishlist");}};
  const doc = {hidden:false,querySelector:()=>screen,querySelectorAll:()=>[],
    defaultView:{getComputedStyle:()=>({visibility:"visible"})}};
  const ctx=vm.createContext({document:doc});
  vm.runInContext(read("extension/shiny-market-marks.js")+"\ncreateShinyMarketMarks(document,()=>new Set(),()=>[]).sync();",ctx);
  assert.equal(nativeQueries,0);
  assert.ok(!read("extension/shiny-market-marks.js").includes('shiny?"미등록"'));
});
