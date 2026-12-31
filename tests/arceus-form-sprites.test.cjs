const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.join(__dirname, "..");

// v0.6.40 아르세우스 18폼: 노말 493은 시트 아이콘 그대로, 플레이트 17폼(49301~49317)은
// 시트에 폼별 그림이 없어 실게임 스프라이트(assets/pokemon/[shiny/]{id}.png?i=2012)를 쓴다.
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const ICON_SOURCES = [
  ["extension", "extension/pokemon-icons.js", "extension/pokemon-icon-data.js"],
  ["site", "pokemon-icons.js", "pokemon-icon-data.js"],
];
const ARCEUS_FORMS = {
  49301: "불꽃", 49302: "물", 49303: "풀", 49304: "전기", 49305: "얼음", 49306: "격투",
  49307: "독", 49308: "땅", 49309: "비행", 49310: "에스퍼", 49311: "벌레", 49312: "바위",
  49313: "고스트", 49314: "드래곤", 49315: "악", 49316: "강철", 49317: "페어리",
};
const SPRITE = (id, shiny) => `https://pokecatch-online.app/assets/pokemon/${shiny ? "shiny/" : ""}${id}.png?i=2012`;

function parseData(rel) {
  const text = read(rel);
  return JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
}

function fakeDocument() {
  return {
    createElement(tag) {
      return {
        tagName: String(tag).toUpperCase(),
        className: "",
        alt: "",
        width: 0,
        height: 0,
        loading: "",
        decoding: "",
        referrerPolicy: "",
        src: "",
        textContent: "",
        attributes: {},
        style: {},
        listeners: {},
        parent: null,
        children: [],
        replacedWith: null,
        setAttribute(name, value) { this.attributes[name] = String(value); },
        addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); },
        dispatch(type) { for (const fn of (this.listeners[type] || []).slice()) fn({type, target: this}); },
        append(...nodes) { for (const node of nodes) { if (node && typeof node === "object") node.parent = this; this.children.push(node); } },
        replaceWith(node) {
          this.replacedWith = node;
          if (!this.parent) return;
          const index = this.parent.children.indexOf(this);
          if (index >= 0) { this.parent.children[index] = node; node.parent = this.parent; }
        },
        remove() { this.removed = true; },
      };
    },
  };
}

function loadIcons(relIcons, relData, doc) {
  const ctx = vm.createContext({document: doc});
  vm.runInContext(read(relData), ctx, {filename: relData});
  vm.runInContext(read(relIcons), ctx, {filename: relIcons});
  return ctx.pokemonIcons;
}

test("아르세우스 플레이트 17폼(49301~49317)은 노말·이로치 모두 실게임 스프라이트를 쓴다", () => {
  for (const [label, iconsPath, dataPath] of ICON_SOURCES) {
    const icons = loadIcons(iconsPath, dataPath, fakeDocument());
    for (const id of Object.keys(ARCEUS_FORMS).map(Number)) {
      for (const shiny of [false, true]) {
        const el = icons.icon(id, shiny);
        const who = `${label} ${id} shiny=${shiny}`;
        assert.ok(el, who);
        assert.equal(el.tagName, "IMG", who);
        assert.equal(el.className, "pokemon-icon-form", who);
        assert.equal(el.src, SPRITE(id, shiny), who);
        assert.equal(el.alt, "", who);
        assert.equal(el.width, 40, who);
        assert.equal(el.height, 30, who);
        assert.equal(el.loading, "lazy", who);
        assert.equal(el.decoding, "async", who);
        assert.equal(el.referrerPolicy, "no-referrer", who);
      }
    }
  }
});

test("격투 49306과 문자열 폼 이름('아르세우스 (격투)' 등)도 같은 실게임 스프라이트로 연결된다", () => {
  for (const [label, iconsPath, dataPath] of ICON_SOURCES) {
    const icons = loadIcons(iconsPath, dataPath, fakeDocument());
    assert.equal(icons.icon(49306).src, SPRITE(49306, false), label);
    assert.equal(icons.icon(49306, true).src, SPRITE(49306, true), label);
    assert.equal(icons.icon("아르세우스 (격투)").src, SPRITE(49306, false), label);
    assert.equal(icons.icon("아르세우스 (격투)", true).src, SPRITE(49306, true), label);
    assert.equal(icons.icon("✦ 아르세우스 (페어리)").src, SPRITE(49317, false), label);
    assert.equal(icons.icon("아르세우스(불꽃)").src, SPRITE(49301, false), label);
    assert.equal(icons.icon("49315").src, SPRITE(49315, false), label);
    assert.equal(icons.icon("49315", true).src, SPRITE(49315, true), label);
    // 게임 도감 이름(gameData.dex[id].name)이 그대로 와도 폼별 스프라이트로 떨어진다.
    const gameCtx = vm.createContext({});
    vm.runInContext(read("extension/game-data.js"), gameCtx, {filename: "game-data.js"});
    const dex = JSON.parse(vm.runInContext("JSON.stringify(gameData.dex)", gameCtx));
    for (const [id, type] of Object.entries(ARCEUS_FORMS)) {
      assert.equal(dex[id].name, `아르세우스 (${type})`);
      assert.equal(icons.icon(dex[id].name).src, SPRITE(id, false), `${label} ${dex[id].name}`);
      assert.equal(icons.icon(dex[id].name, true).src, SPRITE(id, true), `${label} ${dex[id].name} shiny`);
    }
  }
});

test("다른 폼·노말 아르세우스(493)는 기존 시트/이로치 경로 그대로다", () => {
  for (const [label, iconsPath, dataPath] of ICON_SOURCES) {
    const data = parseData(dataPath);
    const icons = loadIcons(iconsPath, dataPath, fakeDocument());
    // 노말 아르세우스와 기존 폼은 시트 스프라이트(span.pokemon-icon) 유지
    for (const id of [493, 38601, 41201, 48701, 70031, 25]) {
      const index = data.forms[String(id)] ?? id;
      const el = icons.icon(id);
      assert.equal(el.tagName, "SPAN", `${label} ${id}`);
      assert.equal(el.className, "pokemon-icon", `${label} ${id}`);
      assert.equal(el.attributes["aria-hidden"], "true", `${label} ${id}`);
      assert.equal(el.style.backgroundPosition, `${-(index % 12) * 40}px ${-Math.floor(index / 12) * 30}px`, `${label} ${id}`);
    }
    assert.equal(icons.icon(493).style.backgroundPosition, "-40px -1230px", label);
    // 기존 폼의 이로치 경로는 그대로(쿼리 없음, pokemon-icon-shiny)
    const shinyForm = icons.icon(38601, true);
    assert.equal(shinyForm.tagName, "IMG", label);
    assert.equal(shinyForm.className, "pokemon-icon-shiny", label);
    assert.equal(shinyForm.src, "https://pokecatch-online.app/assets/pokemon/shiny/38601.png", label);
    // 범위 밖 493xx는 폼이 아니다
    assert.equal(icons.icon(49300), null, label);
    assert.equal(icons.icon(49318), null, label);
    // 데이터: 49301~49317은 493 시트 아이콘을 폴백 인덱스로 가진다
    for (const id of Object.keys(ARCEUS_FORMS)) assert.equal(data.forms[id], 493, `${label} forms[${id}]`);
  }
  // 사이트 전용 sprites 경로(로토무 폼)는 그대로 유지된다
  const siteIcons = loadIcons("pokemon-icons.js", "pokemon-icon-data.js", fakeDocument());
  const rotom = siteIcons.icon("로토무 (rotom-heat)");
  assert.equal(rotom.tagName, "IMG");
  assert.equal(rotom.src, "assets/pokemon-icons/rotom-heat.png");
});

test("스프라이트 로드에 실패하면 기존 493 시트 아이콘으로 폴백한다", () => {
  for (const [label, iconsPath, dataPath] of ICON_SOURCES) {
    for (const shiny of [false, true]) {
      const doc = fakeDocument();
      const icons = loadIcons(iconsPath, dataPath, doc);
      const image = icons.icon(49306, shiny);
      const parent = doc.createElement("span");
      parent.append(image);
      assert.equal(parent.children[0], image, label);
      assert.equal((image.listeners.error || []).length, 1, `${label} error listener`);
      image.dispatch("error");
      const fallback = parent.children[0];
      assert.notEqual(fallback, image, `${label} shiny=${shiny}`);
      assert.equal(fallback.tagName, "SPAN", `${label} shiny=${shiny}`);
      assert.equal(fallback.className, "pokemon-icon", `${label} shiny=${shiny}`);
      assert.equal(fallback.attributes["aria-hidden"], "true", `${label} shiny=${shiny}`);
      assert.equal(fallback.style.backgroundPosition, "-40px -1230px", `${label} shiny=${shiny}`);
    }
  }
});

test("CSS와 Safari 유저스크립트가 pokemon-icon-form 스타일과 아이콘 소스를 함께 갖는다", () => {
  for (const rel of ["extension/pokemon-icons.css", "pokemon-icons.css"]) {
    const css = read(rel);
    const rule = css.match(/\.pokemon-icon-shiny,\s*\n\.pokemon-icon-form\s*\{([^}]*)\}/);
    assert.ok(rule, "missing .pokemon-icon-form rule in " + rel);
    assert.match(rule[1], /width:\s*40px/);
    assert.match(rule[1], /height:\s*30px/);
    assert.match(rule[1], /object-fit:\s*contain/);
    assert.match(rule[1], /image-rendering:\s*pixelated/);
  }
  const popup = read("extension/popup.css");
  assert.ok(popup.includes("#dex-results .dex-card-icons > .pokemon-icon-form, #daycare-target-picker .dex-card-icons > .pokemon-icon-form { width: 60px; height: 50px; max-width: 100%; object-fit: contain; }"));
  assert.ok(popup.includes("#daycare-target-picker .dex-card-icons > .pokemon-icon-form { width: 44px; height: 39px; }"));
  assert.ok(popup.includes(".exp-sprite-icon .pokemon-icon, .exp-sprite-icon .pokemon-icon-shiny, .exp-sprite-icon .pokemon-icon-form { display: block; }"));
  // Safari 유저스크립트: 확장 아이콘 소스·데이터(2곳)·CSS(이스케이프된 \n) 동기화
  const safari = read("downloads/pokecatch-guide-safari.user.js");
  const iconsJs = read("extension/pokemon-icons.js");
  const dataJs = read("extension/pokemon-icon-data.js");
  assert.equal(safari.split(iconsJs).length - 1, 1, "safari pokemon-icons.js copy");
  assert.equal(safari.split(dataJs).length - 1, 2, "safari pokemon-icon-data.js copies");
  assert.ok(safari.includes(".pokemon-icon-shiny,\\n.pokemon-icon-form {"));
  assert.ok(safari.includes("#dex-results .dex-card-icons > .pokemon-icon-form, #daycare-target-picker .dex-card-icons > .pokemon-icon-form {\\n  width: 100%; max-width: 54px; height: 46px; object-fit: contain;"));
});
