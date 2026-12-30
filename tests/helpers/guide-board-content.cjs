"use strict";

// 공략 게시판 콘텐츠(content/guide-board.json)를 테스트용 HTML로 합치는 도우미.
// 브라우저에서는 guide-content.js가 같은 규칙으로 .gb-posts 안에 카드를 렌더한다:
//   · parent가 있는 카드(패치 카드)는 부모 html의 <!--guide-children--> 자리에 들어간다.
//   · top-level 카드는 cards 배열 순서대로 이어 붙인다.
const fs = require("node:fs");
const path = require("node:path");
const ROOT = path.join(__dirname, "..", "..");
const STATUS_RE = /<p class="gb-content-status" data-guide-content-status role="status">[^<]*<\/p>/;

function loadContent(root = ROOT) {
  return JSON.parse(fs.readFileSync(path.join(root, "content", "guide-board.json"), "utf8"));
}

function renderCards(data) {
  const cards = Array.isArray(data?.cards) ? data.cards : [];
  const children = new Map();
  for (const card of cards) {
    if (!card || !card.parent) continue;
    if (!children.has(card.parent)) children.set(card.parent, []);
    children.get(card.parent).push(card);
  }
  const html = [];
  for (const card of cards) {
    if (!card || card.parent) continue;
    const kids = children.get(card.id) || [];
    html.push(kids.length
      ? String(card.html).replace("<!--guide-children-->", () => kids.map((kid) => kid.html).join("\n"))
      : String(card.html));
  }
  return html.join("\n");
}

// index.html에 content/guide-board.json 카드를 렌더해 넣은 HTML — 브라우저가 로드 직후 보여 주는 상태와 같다.
function loadSiteIndexHtml(root = ROOT) {
  const index = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const rendered = renderCards(loadContent(root));
  if (!STATUS_RE.test(index)) throw new Error("guide content status placeholder not found in index.html");
  return index.replace(STATUS_RE, () => rendered);
}

module.exports = {loadContent, renderCards, loadSiteIndexHtml, STATUS_RE};
