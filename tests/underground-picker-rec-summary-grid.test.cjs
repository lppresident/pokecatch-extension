// v0.5.28 fix: underground team picker (#evt-pick.open) blank slate box.
//
// Live game (v0.6.401, app.9cc17101a0.css) builds the picker as:
//   .evt-pick-back#evt-pick.open > .evt-pick > .evt-head > .map-region.team-panel >
//     .rp-fuse#evt-fuse > (#evt-team.team-slots, span.rp-div, #evt-pop-side)
// On desktop (min-width: 1000px) the underground picker passes `log`, so the game adds
// `.rp-fuse.rp-log` and its CSS grid is `minmax(0,1fr) 2px minmax(0,1fr)` — exactly three
// grid items (slots | divider | run log). The evolution side preview uses
// `.rp-fuse.rp-right` with `auto 2px minmax(0,1fr)` and the same three items.
//
// recommendation-hints inserts <details data-pkc-rec-summary> right after #evt-team
// (inside #evt-fuse). That 4th grid item shifted auto-placement: the summary landed on its
// own full-width row (grid-column:1/-1), .rp-div (background: var(--line) #333a52) was
// pushed into the 1fr right column and stretched to the row height (~245px tall, half the
// picker width — the blank slate box from the screenshot), and #evt-pop-side fell into the
// 2px divider column where its log text is clipped to nothing.
//
// Fix: pin the summary to row 2 across all columns on those two grid modes so the game's
// three items stay together in row 1 with their native columns.
const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {createDocument} = require("./helpers/mini-dom.cjs");

const root = path.join(__dirname, "..");
const hints = fs.readFileSync(path.join(root, "extension/recommendation-hints.js"), "utf8");
const safari = fs.readFileSync(path.join(root, "downloads/pokecatch-guide-safari.user.js"), "utf8");

function summaryStyle() {
  const start = hints.indexOf("style.textContent = `");
  const end = hints.indexOf("`;", start);
  assert.ok(start >= 0 && end > start, "recommendation-hints style block missing");
  return hints.slice(start, end).replace(/\/\*[\s\S]*?\*\//g, "");
}

test("summary stays pinned to its own full-width row inside the picker's rp-log / rp-right grid", () => {
  const css = summaryStyle();
  // Base rule keeps the summary spanning every column of a grid parent.
  assert.match(css, /\[data-pkc-rec-summary\] \{[^}]*grid-column:1\/-1;/);
  // Grid modes used by #evt-fuse on desktop must place the summary on row 2 so the game's
  // #evt-team / .rp-div / #evt-pop-side keep row 1 columns 1 / 2 / 3.
  assert.ok(css.includes(
    ".evt-pick .rp-fuse:is(.rp-log, .rp-right) > [data-pkc-rec-summary] { grid-row:2; }"),
    "the rp-log/rp-right grid row rule is missing");
  // Guard against the regression: the rule must target the grid container itself (.rp-fuse)
  // and must not set grid-row on other layouts (farm screen etc.).
  assert.equal(css.match(/grid-row\s*:/g).length, 1, "only the picker grid rule may set grid-row");
  const baseRule = css.split("[data-pkc-rec-summary] {")[1]?.split("}")[0] ?? "";
  assert.ok(baseRule.includes("grid-column:1/-1"), "base summary rule lost grid-column:1/-1");
  assert.ok(!baseRule.includes("grid-row"), "grid-row must not be on the unscoped base summary rule");
});

test("summary insertion point is the direct child after #evt-team inside #evt-fuse", () => {
  // Mirror the game's picker template and the extension's `anchor.insertAdjacentElement("afterend", card)`.
  const doc = createDocument(`<div class="evt-pick-back open" id="evt-pick"><div class="evt-pick">
    <div class="evt-head"><div class="map-region team-panel">
      <div class="map-head" id="evt-pick-head"></div>
      <div class="rp-fuse rp-log" id="evt-fuse">
        <div class="team-slots" id="evt-team"><div class="slot filled"></div><div class="slot empty"></div><div class="slot empty"></div></div>
        <span class="rp-div"></span>
        <div id="evt-pop-side"><div class="evt-log"></div></div>
      </div>
    </div></div>
  </div></div>`);
  const fuse = doc.querySelector("#evt-fuse");
  const team = doc.querySelector("#evt-team");
  const details = doc.createElement("details");
  details.setAttribute("data-pkc-rec-summary", "");
  team.after(details); // what anchor.insertAdjacentElement("afterend", card) does in the browser
  const kids = fuse.children.map(child => child.id || (child.tagName === "SPAN" ? "rp-div" : child.tagName.toLowerCase()));
  assert.deepEqual(kids, ["evt-team", "details", "rp-div", "evt-pop-side"]);
  assert.equal(details.parentElement, fuse);
  assert.equal(details.previousElementSibling, team);
  // With the summary explicitly placed on row 2, the three auto-placed items still fill
  // row 1 in document order: #evt-team -> col 1, .rp-div -> col 2, #evt-pop-side -> col 3.
  assert.deepEqual(fuse.children.filter(child => child !== details).map(child => child.id || child.tagName),
    ["evt-team", "SPAN", "evt-pop-side"]);
});

test("Safari userscript embeds the fixed recommendation-hints module verbatim", () => {
  assert.ok(safari.includes(hints), "recommendation-hints.js is out of sync in the Safari userscript");
  assert.ok(safari.includes(".evt-pick .rp-fuse:is(.rp-log, .rp-right) > [data-pkc-rec-summary] { grid-row:2; }"));
});
