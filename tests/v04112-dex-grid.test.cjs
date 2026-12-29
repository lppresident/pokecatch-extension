const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.join(__dirname, "..");
const read = name => fs.readFileSync(path.join(root,name),"utf8");
const ui = read("extension/dex-view.js");
const css = read("extension/popup.css");
const safari = read("downloads/pokecatch-guide-safari.user.js");
const block = source => source.slice(source.indexOf("  function createDexCard(row)"),source.indexOf("  function shownCopies"));
class Element {
  constructor(tag) { this.tag = tag; this.children=[]; this.dataset={}; this.attrs={}; this.listeners={}; this.isConnected=true; this.classList={add:x=>{this.className=[this.className,x].filter(Boolean).join(" ");}}; }
  append(...nodes) { for (const node of nodes) this.children.push(...(node.tag==="fragment"?node.children:[node])); }
  setAttribute(k,v) { this.attrs[k]=v; }
  addEventListener(k,v) { this.listeners[k]=v; }
}
function run(mode, rows, grouped=false, closed=[], useSafariAdapter=false, completedProgress=null, unlocked=["kanto","johto","hoenn"], showProgress=Boolean(completedProgress)) {
  const list=new Element("ul"),targets=[],calls=[];
  const ctx=vm.createContext({document:{createElement:t=>new Element(t),createDocumentFragment:()=>new Element("fragment")},mode,matches:rows,list,
    labels:["흔함","조금 드묾","드묾","전설","유일","지존"],rarity:{1:0,2:1,3:2},
    baseOf:id=>id, regionOf:id=>id<=151?"kanto":id<=251?"johto":"hoenn", regionLabels:new Map([["kanto","관동"],["johto","성도"],["hoenn","호연"],["other","기타"]]),closedRegions:new Set(closed), regionalShinyProgress:new Map(completedProgress ?? []), copies:{value:""},gameData:{dex:{4:{name:"파이리"}}},
    openFamily:(id)=>targets.push(["family",id]), searchUrl:"https://example.test/", activateTab:x=>targets.push(x),shinyTradePanel:{setTarget:(...a)=>targets.push(a)},
    pokemonIcons:{icon:(...a)=>{calls.push(a);return new Element("img");}}
  });
  if (useSafariAdapter) {
    const a=safari.indexOf("function safariPanelDocument(");
    const b=safari.indexOf("// The game page can send",a);
    vm.runInContext(safari.slice(a,b)+"\ndocument = safariPanelDocument(document, {}, {roots:[]}, {});",ctx);
  }
  vm.runInContext(ui.slice(ui.indexOf("function dexShinyBonusLabel"),ui.indexOf("// The family"))+block(ui)+(grouped?"\nrenderRegionGroups("+showProgress+", new Set("+JSON.stringify(unlocked)+"));":"\nappendRows();"),ctx);
  return {list,targets,calls,ctx};
}
test("guide grid keeps sprite, small name/number, rarity and trade action",()=>{
  const {list,targets,calls}=run("shiny", [{id:1,name:"이상해씨"},{id:2,name:"이상해풀"},{id:3,name:"이상해꽃"}]);
  assert.deepEqual(list.children.map(x=>x.dataset.rarity),["0","1","2"]);
  const card=list.children[0];
  const name=card.children[0];
  assert.equal(name.children[1].textContent,"No.001");
  assert.equal(name.children[0].children[0].tag,"img");
  assert.equal(name.children[2].textContent,"이상해씨");
  assert.ok(card.title.includes("흔함"));
  assert.ok(calls.every(c=>c[1]===true));
  card.children.at(-1).listeners.click();
  assert.deepEqual(targets,[["family",1]]);
});
test("owned and evolution details remain available in tiles",()=>{
  const {list}=run("owned",[{id:1,name:"이상해씨",quantity:2,shiny:1,maxLevel:100,count:2,level100Count:2,level100Spare:1,evolutionSources:[{target:4,count:1}]}]);
  const tile=list.children[0];
  assert.equal(tile.className,"dex-card dex-level100-row");
  assert.ok(tile.children[1].children[0].textContent.includes("최고 Lv.100"));
  assert.ok(tile.children[0].children.at(-1).textContent.includes("파이리"));
  assert.ok(tile.children[1].children[1].children[1].textContent.includes("교환 가능"));
});
test("Chrome and Safari share grid renderer and CSS, no game VGrid hook remains",()=>{
  assert.equal(block(ui),block(safari));
  const start=safari.lastIndexOf("mountSafariGuide({markup:");
  const embedded=JSON.parse(safari.slice(start).match(/, css: ("(?:[^"\\]|\\.)*"), assets:/)[1]);
  // Platform overrides may sit between shared blocks, but each shared block
  // should still be byte-identical in Chrome and Safari.
  const markers = ["/* Compact guide dex only:", "/* Direct searchable boss picker,", "/* The trade calculation scope", "/* Collectible cards", "/* v0.5.1 compact district bonus"];
  for (let i=0;i<markers.length;i++) {
    const start=css.indexOf(markers[i]);
    const end=i+1<markers.length?css.indexOf(markers[i+1]):css.indexOf("/* Chrome desktop:");
    assert.ok(start>=0 && embedded.includes(css.slice(start,end).trim()), markers[i]);
  }
  assert.match(css,/#dex-list > \.dex-modes \{ grid-template-columns: repeat\(5,/);
  for(const grade of [0,1,2]) assert.ok(css.includes('data-rarity="'+grade+'"'));
  const manifest=read("extension/manifest.json");
  assert.ok(!manifest.includes("dex-vgrid-main"));
  assert.ok(!safari.includes("pkcg.dex-vgrid.v1"));
  assert.ok(!safari.includes("data-pkc-dex-guide-view"));
});

test("all-region sections show every matching card and defer closed regions",()=>{
  const rows=[{id:152,name:"치코리타"}, ...Array.from({length:19},(_,i)=>({id:i+1,name:"포켓몬"+i})), {id:252,name:"나무지기"}];
  const {list,ctx}=run("normal",rows,true);
  assert.deepEqual(list.children.map(li=>li.children[0].children[0].children[0].textContent),["관동","성도","호연"]);
  const kanto=list.children[0].children[0];
  assert.equal(kanto.children[0].children[1].textContent,"19종");
  assert.equal(kanto.children[1].children.length,19);
  assert.equal(kanto.children.length,2);
  kanto.open=false; kanto.listeners.toggle();
  assert.equal(ctx.closedRegions.has("kanto"),true);
  const johto=list.children[1].children[0];
  assert.equal(johto.children[1].children.length,1);
  assert.equal(johto.children.length,2);
  const closed=run("normal",rows,true,["kanto"]).list.children[0].children[0];
  assert.equal(closed.children[1].children.length,0);
  closed.open=true;closed.listeners.toggle();
  assert.equal(closed.children[1].children.length,19);
  closed.listeners.toggle();
  assert.equal(closed.children[1].children.length,19);
});
test("larger existing sprite, image-first card and full-card trade action",()=>{
  assert.match(css,/height: 46px; min-width: 0/);
  assert.match(css,/transform: scale\(1\.28\)/);
  assert.match(css,/\.dex-card-action \{[\s\S]*?position: absolute; inset: 0/);
  const {list}=run("shiny",[{id:1,name:"이상해씨"}]);
  const tile=list.children[0];
  assert.equal(tile.children[0].children[0].className,"dex-card-icons");
  assert.equal(tile.children.at(-1).attrs["aria-label"],"이상해씨 계열 보기");
});


test("full single region list renders more than the old page cap and no more buttons remain",()=>{
  const rows=Array.from({length:151},(_,i)=>({id:i+1,name:"포켓몬"+i}));
  assert.equal(run("normal",rows).list.children.length,151);
  assert.ok(!ui.includes('get("dex-more")'));
  assert.ok(!ui.includes("dex-region-more"));
  assert.ok(!read("extension/popup.html").includes('id="dex-more"'));
  assert.ok(!safari.includes('dex-more'));
  assert.ok(ui.includes("signature === renderedSignature"));
});
test("compact grids constrain width and grow rows for long card content",()=>{
  assert.match(css,/repeat\(auto-fill,minmax\(min\(68px,100%\),1fr\)\)/);
  assert.match(css,/grid-auto-rows: auto/);
  assert.match(css,/#dex-results \{ max-height: 24rem; overflow-x: hidden; overflow-y: auto;/);
  assert.doesNotMatch(css,/touch-action: pan-y pinch-zoom/);
  assert.match(css,/height: auto; aspect-ratio: auto/);
  assert.doesNotMatch(css,/#dex-results[^\n]*aspect-ratio: 1/);
  assert.match(css,/\.pkc-mobile-content:has\(#dex-view[^\n]*overflow-x: hidden/);
});

test("actual Safari panel document adapter supports full single and grouped results",()=>{
  const rows=Array.from({length:151},(_,i)=>({id:i+1,name:"포켓몬"+i}));
  assert.equal(run("normal",rows,false,[],true).list.children.length,151);
  const grouped=run("normal",rows,true,[],true).list.children[0].children[0];
  assert.equal(grouped.children[1].children.length,151);
  const closed=run("normal",rows,true,["kanto"],true).list.children[0].children[0];
  assert.equal(closed.children[1].children.length,0);
  closed.open=true;closed.listeners.toggle();
  assert.equal(closed.children[1].children.length,151);
});
test("render result cache is committed only after cards render successfully",()=>{
  for(const source of [ui,safari]){
    const start=source.indexOf("    const signature = JSON.stringify([mode, region.value, copies.value, [...selectedTiers].sort(), matches, [...regionalShinyProgress], showRegionProgress, [...unlockedRegions]]);");
    const end=source.indexOf("  function activateTab(exchange)",start);
    const render=source.slice(start,end);
    assert.ok(render.indexOf("renderedSignature = signature;")>render.indexOf("else appendRows();"));
    assert.ok(render.includes("list.childElementCount"));
  }
});


test("active dex cards omit quantity and evolution captions; legacy cards retain details",()=>{
  for (const mode of ["shiny","breedOwned","evolveOwned","breedMissing","completion"]) {
    const tile=run(mode,[{id:1,name:"이상해씨",quantity:3,shiny:1,maxLevel:100,missingStages:[4],evolutionSources:[{target:4,count:2}]}]).list.children[0];
    assert.equal(tile.children[0].children.some(child=>child.className==="dex-evolution-replacement"),false);
    assert.equal(tile.children.some(child=>child.className==="dex-card-details"),false);
  }
});
test("regional shiny bonus uses historical members, not visible cards, and never guesses unknown registrations",()=>{
  const context=vm.createContext({gameData:{dex:{}},Map,Set});
  vm.runInContext(read("extension/shiny-dex-data.js")+ui.slice(ui.indexOf("function dexShinyRegionProgress"),ui.indexOf("function setupDexView"))+
    '\nthis.p = dexShinyRegionProgress; this.label = dexShinyBonusLabel; this.members=shinyDexData.members;',context);
  for (const [key,caught,bonus,left] of [["kanto",114,14,3],["johto",60,12,6],["hoenn",88,14,12],["sinnoh",86,18,5]]) {
    const result=context.p(context.members[key].slice(0,caught)).get(key);
    assert.equal(result.bonus,bonus); assert.equal(result.left,left);
    assert.equal(context.label(result),`+${bonus}% · ${left}종 남음`);
  }
  assert.equal(context.p(null).size,0);
  assert.equal(context.label(context.p(context.members.kanto).get("kanto")),"+20% · 최대");
});

test("empty unlocked regions keep bonus progress without falsely claiming completion",()=>{
  const progress=[["johto",{bonus:20,left:0}],["hoenn",{bonus:12,left:3}]];
  const {list}=run("shiny",[{id:1,name:"이상해씨"}],true,[],false,progress);
  assert.deepEqual(list.children.map(section=>section.dataset.region),["kanto","johto","hoenn"]);
  const done=list.children[1].children[0];
  assert.equal(done.className,"dex-region-completed");
  assert.equal(done.children[1].textContent,"+20% · 완료 ✓");
  assert.equal(done.tag,"div");
  assert.equal(list.children[1].children.length,1);
  const filtered=list.children[2].children[0];
  assert.equal(filtered.className,"dex-region-empty");
  assert.equal(filtered.children[1].textContent,"+12% · 3종 남음");
  assert.equal(filtered.children[2].textContent,"0종");
  assert.equal(filtered.tag,"div");
  assert.equal(run("shiny",[],true,[],true,progress,["hoenn"]).list.children.length,1);
  assert.equal(run("shiny",[],true,[],false,progress,["johto","hoenn"],false).list.children.length,0);
});
test("family status distinguishes historic shiny, owned, missing, evolution and breeding routes",()=>{
  const ctx=vm.createContext({gameData:{dex:{43:{name:"뚜벅쵸"},44:{name:"냄새꼬"},45:{name:"라플레시아"},182:{name:"아르코"},150:{name:"뮤츠",legendary:true}}},Map,Set});
  vm.runInContext(read("extension/shiny-dex-data.js"),ctx);
  vm.runInContext('globalThis.pokecatchDexFilters = {baseOf:id=>id,familyOf:id=>id===150?150:43,rarity:{43:0,44:1,45:2,182:2,150:3},shinyUnavailable:new Set()}; const shinyTradeData={evolutions:{43:[{to:44}],44:[{to:45},{to:182}]}};',ctx);
  vm.runInContext(ui.slice(ui.indexOf("function dexFamilyStatus("),ui.indexOf("function setupDexView("))+'\nthis.f=dexFamilyStatus;',ctx);
  const result=JSON.parse(JSON.stringify(ctx.f({dexEnd:721,registeredDex:[43,45],registeredShinyDex:[43,182],ownedDex:[{id:44,quantity:2,shiny:1}]},45)));
  assert.deepEqual(result.map(r=>r.id),[43,44,45,182]);
  assert.equal(result[0].shinyRegistered,true);
  assert.equal(result[0].shiny,0);
  assert.equal(result[1].shinyRegistered,true);
  assert.equal(result[1].normal,1);
  assert.match(result[2].method,/진화 경로/);
  assert.equal(result[2].trade,false);
  assert.equal(result[3].shinyRegistered,true);
  const none=JSON.parse(JSON.stringify(ctx.f({dexEnd:721,registeredDex:[],registeredShinyDex:[],ownedDex:[]},45)));
  assert.ok(none.every(row=>row.trade));
});
