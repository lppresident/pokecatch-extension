const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.join(__dirname, "..");
const {loadSiteIndexHtml} = require("./helpers/guide-board-content.cjs");
const index = loadSiteIndexHtml(); // index.html + content/guide-board.json 카드를 브라우저처럼 렌더한 HTML

// v0.4.116: 공략 게시판 #guide-update-notes 안의 중복 </div> 하나가 .gb-update-list를 일찍 닫아
// 패치 카드 15개와 공략 카드가 접이식 밖으로 빠져나오던 회귀를 막는다.

const PATCH_IDS = [
  "guide-patch-06421", "guide-patch-0642", "guide-patch-0641", "guide-patch-06401", "guide-patch-0640", "guide-patch-06354", "guide-patch-06353", "guide-patch-06352", "guide-patch-06351", "guide-patch-notes",
  "guide-patch-0635", "guide-patch-06342", "guide-patch-06341", "guide-patch-0634",
  "guide-patch-06332", "guide-patch-06331", "guide-patch-0633", "guide-patch-0632",
  "guide-patch-06313", "guide-patch-06312", "guide-patch-06230", "guide-patch-06292",
  "guide-patch-market", "guide-patch-mega", "guide-patch-activities",
];
const GUIDE_IDS = [
  "guide-shiny-diancie-0102", "guide-shiny-mewtwo-0102", "guide-shiny-latias-latios-0102",
  "guide-shiny-kyogre-groudon-rayquaza-0102", "guide-legendary-pity-0102",
  "guide-rare-uncommon-1231", "guide-daycare-supports-1231",
  "guide-arceus-raid-1230", "guide-daycare-supports-1230", "guide-slaking-nerf-1230",
  "guide-elite-rebalance-v06401", "guide-daycare-v0640", "guide-type-stat-top5", "guide-type-top5", "guide-battle-tower-forms", "guide-underground-top10", "guide-legendary-rank", "guide-mega-top20", "guide-rare-uncommon",
  "guide-underground-teams", "guide-mega-raids", "guide-arceus-boss", "guide-candy-rankup",
  "guide-battle-tower", "guide-rank-candies", "guide-underground-start", "guide-raid-tiers",
];

const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"]);
const RAW = new Set(["script", "style", "textarea", "title"]);

function parseAttrs(source) {
  const attrs = {};
  const re = /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
  let m;
  while ((m = re.exec(source))) attrs[m[1].toLowerCase()] = m[2] ?? m[3] ?? m[4] ?? "";
  return attrs;
}

// index.html 전체를 태그 스택으로 읽어 div/details 중첩을 검증한다.
// 주석·script/style 원문과 따옴표 안의 '>'는 태그로 세지 않는다.
function parseHtml(html) {
  const lineStarts = [0];
  for (let i = 0; i < html.length; i++) if (html.charCodeAt(i) === 10) lineStarts.push(i + 1);
  const lineAt = (pos) => {
    let lo = 0, hi = lineStarts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (lineStarts[mid] <= pos) lo = mid; else hi = mid - 1;
    }
    return lo + 1;
  };
  const rootNode = {tag: "#root", attrs: {}, children: [], parent: null, line: 1};
  const stack = [rootNode];
  let cur = rootNode;
  const errors = [];
  let i = 0;
  while (i < html.length) {
    const lt = html.indexOf("<", i);
    if (lt < 0) break;
    i = lt;
    if (html.startsWith("<!--", i)) {
      const end = html.indexOf("-->", i + 4);
      i = end < 0 ? html.length : end + 3;
      continue;
    }
    if (html.startsWith("<!", i) || html.startsWith("<?", i)) {
      const end = html.indexOf(">", i);
      i = end < 0 ? html.length : end + 1;
      continue;
    }
    let j = i + 1, quote = null;
    while (j < html.length) {
      const ch = html[j];
      if (quote) { if (ch === quote) quote = null; }
      else if (ch === '"' || ch === "'") quote = ch;
      else if (ch === ">") break;
      j++;
    }
    if (j >= html.length) { errors.push(`${lineAt(i)}: 닫히지 않은 태그`); break; }
    const raw = html.slice(i + 1, j);
    const closing = raw.startsWith("/");
    const body = closing ? raw.slice(1).trim() : raw;
    const m = body.match(/^([A-Za-z][A-Za-z0-9-]*)/);
    if (m) {
      const tag = m[1].toLowerCase();
      const line = lineAt(i);
      if (closing) {
        let k = stack.length - 1;
        while (k > 0 && stack[k].tag !== tag) k--;
        if (k === 0) errors.push(`${line}: 짝 없는 </${tag}>`);
        else {
          if (k !== stack.length - 1) {
            const open = stack.slice(k + 1).map((x) => `${x.tag}@${x.line}`).join(", ");
            errors.push(`${line}: </${tag}>가 ${open}를 닫지 않은 채 닫힘`);
          }
          stack.length = k;
          cur = stack[k - 1];
        }
      } else if (!VOID.has(tag)) {
        const node = {tag, attrs: parseAttrs(body.slice(m[1].length)), children: [], parent: cur, line};
        cur.children.push(node);
        if (!body.trimEnd().endsWith("/")) {
          stack.push(node);
          cur = node;
        }
        if (RAW.has(tag)) {
          const closeAt = html.toLowerCase().indexOf("</" + tag, j + 1);
          i = closeAt < 0 ? html.length : closeAt;
          continue;
        }
      }
    }
    i = j + 1;
  }
  if (stack.length > 1) errors.push(`EOF: 닫히지 않은 태그 ${stack.slice(1).map((x) => `${x.tag}@${x.line}`).join(", ")}`);
  return {root: rootNode, errors};
}

const walk = (node, visit) => {
  visit(node);
  for (const child of node.children) walk(child, visit);
};
const hasClass = (node, name) => (node.attrs.class || "").split(/\s+/).includes(name);
const byId = (rootNode, id) => {
  let found = null;
  walk(rootNode, (n) => { if (n.attrs.id === id) found = n; });
  return found;
};
const isAncestor = (ancestor, node) => {
  for (let x = node.parent; x; x = x.parent) if (x === ancestor) return true;
  return false;
};

const {root: doc, errors} = parseHtml(index);

test("index.html has balanced div/details nesting", () => {
  assert.deepEqual(errors, []);
});

test("#guide-update-notes keeps all 25 patch cards as direct children of .gb-update-list", () => {
  const update = byId(doc, "guide-update-notes");
  assert.ok(update, "#guide-update-notes missing");
  assert.equal(update.parent && hasClass(update.parent, "gb-posts"), true, "update-notes must be a direct child of .gb-posts");
  const list = update.children.find((c) => c.tag === "div" && hasClass(c, "gb-body") && hasClass(c, "gb-update-list"));
  assert.ok(list, ".gb-body.gb-update-list missing");
  assert.equal(update.children.filter((c) => c.tag === "div").length, 1, "update-notes should have only the list body div");
  assert.ok(list.children.some((c) => c.tag === "p" && hasClass(c, "muted")), "guide paragraph missing");
  const cards = list.children.filter((c) => c.tag === "details");
  assert.deepEqual(cards.map((c) => c.attrs.id), PATCH_IDS);
  assert.equal(cards.filter((c) => hasClass(c, "gb-post") && c.attrs["data-guide-category"] === "patch").length, 25);
  assert.equal(list.children.filter((c) => !["details", "p"].includes(c.tag)).length, 0);
});

test(".gb-posts holds the update-notes fold and all 27 guide cards directly, newest first", () => {
  let posts = null;
  walk(doc, (n) => { if (hasClass(n, "gb-posts")) posts = n; });
  assert.ok(posts, ".gb-posts missing");
  const ids = posts.children.filter((c) => c.tag === "details").map((c) => c.attrs.id);
  assert.deepEqual(ids, ["guide-update-notes", ...GUIDE_IDS]);
  // 12/31 @destryyy 새 가이드 3종(아르세우스 레이드·키우미집 도우미·게을킹 너프)이 공략 카드 맨 위, 그 아래 12/31 엘리트 재조정 카드, 12/31 새 키우미집 공략(v0.6.40), 12/30 18타입 종합 스텟 TOP 5, 18타입 최강 딜러 TOP 5, 12/29 배틀타워 폼 가이드가 온다.
  assert.equal(ids[1], "guide-shiny-diancie-0102");
  assert.equal(ids[2], "guide-shiny-mewtwo-0102");
  assert.equal(ids[3], "guide-shiny-latias-latios-0102");
  assert.equal(ids[4], "guide-shiny-kyogre-groudon-rayquaza-0102");
  assert.equal(ids[5], "guide-legendary-pity-0102");
  assert.equal(ids[6], "guide-rare-uncommon-1231");
  assert.equal(ids[7], "guide-daycare-supports-1231");
  assert.equal(ids[8], "guide-arceus-raid-1230");
  assert.equal(ids[9], "guide-daycare-supports-1230");
  assert.equal(ids[10], "guide-slaking-nerf-1230");
  assert.equal(ids[11], "guide-elite-rebalance-v06401");
  assert.equal(ids[12], "guide-daycare-v0640");
  assert.equal(ids[13], "guide-type-stat-top5");
  assert.equal(ids[14], "guide-type-top5");
  assert.equal(ids[15], "guide-battle-tower-forms");
  assert.equal(ids[16], "guide-underground-top10");
});

test("every gb-post card stays nested inside .gb-posts or the update-notes list", () => {
  const cards = [];
  walk(doc, (n) => { if (n.tag === "details" && hasClass(n, "gb-post")) cards.push(n); });
  let posts = null;
  walk(doc, (n) => { if (hasClass(n, "gb-posts")) posts = n; });
  const update = byId(doc, "guide-update-notes");
  const list = update.children.find((c) => hasClass(c, "gb-body") && hasClass(c, "gb-update-list"));
  assert.equal(cards.length, 53);
  for (const card of cards) {
    assert.ok(card.parent === posts || card.parent === list, `${card.attrs.id} escaped its board container (parent: ${card.parent.tag}@${card.parent.line})`);
    assert.ok(isAncestor(posts, card), `${card.attrs.id} is outside .gb-posts`);
  }
});
