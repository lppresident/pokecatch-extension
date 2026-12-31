"use strict";
// 포케캐치 v0.6.40 기타 UI 호환 (#124): 도크 레이아웃 CSS와 알림 모델.
const {test}=require("node:test"), assert=require("node:assert/strict"), fs=require("node:fs"), path=require("node:path");
const root=path.join(__dirname,"..","extension");
const read=name=>fs.readFileSync(path.join(root,name),"utf8");

function dockLayoutCss(){
  const source=read("panel-launcher.js");
  const start=source.indexOf("layout.textContent = `");
  const end=source.indexOf("`;",start);
  assert.ok(start>=0&&end>start,"dock layout CSS template not found");
  return source.slice(start+"layout.textContent = `".length,end);
}

test("v0.6.40 지역 이동 배경(.rm-back)이 도크 오프셋 목록에 있다",()=>{
  const css=dockLayoutCss();
  const rules=[...css.matchAll(/html\[data-pokecatch-guide-dock\] :is\(([^)]*)\)\s*\{([^}]*)\}/g)]
    .map(m=>({selectors:m[1].split(",").map(s=>s.trim()),body:m[2]}));
  const offset=rules.filter(r=>r.selectors.includes(".modal-root"));
  assert.equal(offset.length,1,"expected one modal-root overlay offset rule");
  assert.match(offset[0].body,/right:\s*var\(--pkc-dock-space\);/);
  for(const sel of [".modal-root",".evt-pick-back",".cu-veil",".rm-back"])
    assert.ok(offset[0].selectors.includes(sel),`${sel} missing from dock offset rule`);
  // .rm-back 은 position:fixed inset:0 (게임 CSS z-index:46) 이므로 right 만 오프셋하면 도크 앞에서 끝난다.
  assert.doesNotMatch(css,/\.rm-back[^{}]*\{[^}]*z-index/i,"dock CSS must not change .rm-back stacking");
  const source=read("panel-launcher.js");
  assert.match(source,/z-index:\s*2147483647/);
});
