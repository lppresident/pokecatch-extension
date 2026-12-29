const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.join(__dirname, "..");
const css = fs.readFileSync(path.join(root, "guide-board.css"), "utf8");
const icons = fs.readFileSync(path.join(root, "pokemon-icons.js"), "utf8");

// v0.4.117: 모바일(iOS Safari)에서 업데이트 노트의 패치 카드를 펼치면
// 중첩 그리드 항목이 긴 코드·URL의 최소 폭을 밀어 좌우 스크롤이 생기던 문제를 막는다.
// 중첩 그리드 컨테이너는 min-width:0 / max-width:100%로 폭을 고정하고,
// 표(.gb-table)만 내부 가로 스크롤을 허용한다.

test("nested grid containers in the update notes cannot push the card wider than the viewport", () => {
  const guard = css.match(/\/\* v0\.4\.117 모바일 가로 넘침 방지[^*]*\*\/\s*([^{]+)\{([^}]*)\}/);
  assert.ok(guard, "missing v0.4.117 overflow guard rule");
  assert.match(guard[2], /min-width:\s*0/);
  assert.match(guard[2], /max-width:\s*100%/);
  const guarded = guard[1].split(",").map((s) => s.trim().replace(/\s+/g, " "));
  for (const selector of [
    ".gb-posts", ".gb-post", ".gb-body", ".gb-summary", ".gb-update-list",
    ".gb-update-list > .gb-post", ".gb-update-list > .gb-post > .gb-body",
    ".gb-patch-grid", ".gb-patch-grid > div", ".gb-patch-section", ".gb-patch-list",
  ]) {
    assert.ok(guarded.includes(selector), "overflow guard missing selector: " + selector);
  }
  // .gb-update-list의 직계 카드와 그 본문, 요약줄·본문의 모든 직계 항목도 같은 가드를 받는다.
  assert.match(css, /\.gb-post\s*>\s*summary\s*>\s*\*[^{]*\{[^}]*min-width:\s*0/s);
  assert.match(css, /\.gb-body\s*>\s*\*[^{]*\{[^}]*min-width:\s*0/s);
});

test(".gb-table scrolls only inside itself on touch", () => {
  const body = css.match(/\.gb-table\s*\{([^}]*)\}/)?.[1];
  assert.ok(body, "missing .gb-table rule");
  assert.match(body, /min-width:\s*0/);
  assert.match(body, /max-width:\s*100%/);
  assert.match(body, /overflow-x:\s*auto/);
  assert.match(body, /-webkit-overflow-scrolling:\s*touch/);
});

test("long code, URLs and images wrap inside patch cards", () => {
  assert.match(css, /\.gb-patch-list code[^{]*\{[^}]*overflow-wrap:\s*anywhere/s);
  assert.match(css, /\.gb-body a[^{]*\{[^}]*overflow-wrap:\s*anywhere/s);
  assert.match(css, /\.gb-body img\s*\{[^}]*max-width:\s*100%/s);
});

test("pokemonIcons.icon resolves form sprites to their own image files", () => {
  assert.match(icons, /sprites\?\.\[key\]/);
  assert.match(icons, /createElement\("img"\)/);
  assert.match(icons, /image\.src = sprites\[key\]/);
});
