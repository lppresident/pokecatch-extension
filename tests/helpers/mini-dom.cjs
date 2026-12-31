"use strict";

// Minimal dependency-free DOM used by the morph stress test (CI runs `node --test` without
// installing packages). It parses HTML with whitespace text nodes preserved (the game's
// positional morph pairs childNodes by index, text nodes included), supports the selector
// subset the in-game calculator uses, and implements the Node methods t.UI.morph relies on.

class Node {
  constructor(nodeType, nodeName, ownerDocument) {
    this.nodeType = nodeType;
    this.nodeName = nodeName;
    this.ownerDocument = ownerDocument;
    this.parentNode = null;
    this.childNodes = [];
  }
  get parentElement() { return this.parentNode && this.parentNode.nodeType === 1 ? this.parentNode : null; }
  get isConnected() {
    for (let n = this; n; n = n.parentNode) if (n.nodeType === 9) return true;
    return false;
  }
  get children() { return this.childNodes.filter(n => n.nodeType === 1); }
  get childElementCount() { return this.children.length; }
  get firstElementChild() { return this.children[0] ?? null; }
  get lastElementChild() { const c = this.children; return c[c.length - 1] ?? null; }
  get nextElementSibling() {
    if (!this.parentNode) return null;
    const sibs = this.parentNode.childNodes;
    for (let i = sibs.indexOf(this) + 1; i < sibs.length; i++) if (sibs[i].nodeType === 1) return sibs[i];
    return null;
  }
  get previousElementSibling() {
    if (!this.parentNode) return null;
    const sibs = this.parentNode.childNodes;
    for (let i = sibs.indexOf(this) - 1; i >= 0; i--) if (sibs[i].nodeType === 1) return sibs[i];
    return null;
  }
  appendChild(node) {
    if (node.nodeType === 11) {
      for (const child of node.childNodes.slice()) this.appendChild(child);
      return node;
    }
    if (node.parentNode) node.parentNode.removeChild(node);
    node.parentNode = this;
    this.childNodes.push(node);
    return node;
  }
  insertBefore(node, ref) {
    if (!ref) return this.appendChild(node);
    if (node.nodeType === 11) {
      for (const child of node.childNodes.slice()) this.insertBefore(child, ref);
      return node;
    }
    if (node.parentNode) node.parentNode.removeChild(node);
    const index = this.childNodes.indexOf(ref);
    if (index < 0) return this.appendChild(node);
    node.parentNode = this;
    this.childNodes.splice(index, 0, node);
    return node;
  }
  removeChild(node) {
    const index = this.childNodes.indexOf(node);
    if (index >= 0) this.childNodes.splice(index, 1);
    node.parentNode = null;
    return node;
  }
  remove() { if (this.parentNode) this.parentNode.removeChild(this); }
  before(...nodes) {
    const parent = this.parentNode;
    if (!parent) return;
    for (const node of nodes) parent.insertBefore(toNode(this.ownerDocument, node), this);
  }
  after(...nodes) {
    const parent = this.parentNode;
    if (!parent) return;
    const ref = this.nextSibling ?? null;
    for (const node of nodes) parent.insertBefore(toNode(this.ownerDocument, node), ref);
  }
  replaceWith(...nodes) {
    const parent = this.parentNode;
    if (!parent) return;
    const ref = this.nextSibling ?? null;
    const converted = nodes.map(node => toNode(this.ownerDocument, node));
    parent.removeChild(this);
    for (const node of converted) parent.insertBefore(node, ref);
  }
  get nextSibling() {
    if (!this.parentNode) return null;
    const sibs = this.parentNode.childNodes;
    return sibs[sibs.indexOf(this) + 1] ?? null;
  }
  append(...nodes) {
    for (const node of nodes) this.appendChild(toNode(this.ownerDocument, node));
  }
  prepend(...nodes) {
    const ref = this.firstChild;
    for (const node of nodes) this.insertBefore(toNode(this.ownerDocument, node), ref);
  }
  replaceChildren(...nodes) {
    for (const child of this.childNodes.slice()) this.removeChild(child);
    this.append(...nodes);
  }
  get firstChild() { return this.childNodes[0] ?? null; }
  contains(node) {
    for (let n = node; n; n = n.parentNode) if (n === this) return true;
    return false;
  }
  addEventListener() {}
  dispatchEvent() { return true; }
}

class Text extends Node {
  constructor(text, ownerDocument) {
    super(3, "#text", ownerDocument);
    this.nodeValue = text;
  }
  get textContent() { return this.nodeValue; }
  set textContent(value) { this.nodeValue = String(value); }
  get data() { return this.nodeValue; }
  set data(value) { this.nodeValue = String(value); }
  cloneNode() { return new Text(this.nodeValue, this.ownerDocument); }
  get outerHTML() { return escapeText(this.nodeValue); }
}

class Fragment extends Node {
  constructor(ownerDocument) {
    super(11, "#document-fragment", ownerDocument);
  }
  get textContent() { return this.childNodes.map(n => n.textContent).join(""); }
}

class Element extends Node {
  constructor(tagName, ownerDocument) {
    super(1, tagName.toUpperCase(), ownerDocument);
    this.tagName = tagName.toUpperCase();
    this.attrs = new Map();
    this.listeners = new Map();
    this.hidden = false;
    this.open = false;
    this.style = {setProperty() {}, removeProperty() {}};
    this.dataset = new Proxy({}, {
      get: (_, key) => this.getAttribute("data-" + camelToKebab(String(key))) ?? undefined,
      set: (_, key, value) => { this.setAttribute("data-" + camelToKebab(String(key)), String(value)); return true; },
      deleteProperty: (_, key) => { this.removeAttribute("data-" + camelToKebab(String(key))); return true; },
    });
    this.classList = {
      _set: () => new Set(String(this.getAttribute("class") ?? "").split(/\s+/).filter(Boolean)),
      _write: set => this.setAttribute("class", [...set].join(" ")),
      contains: name => this.classList._set().has(name),
      add: (...names) => { const s = this.classList._set(); names.forEach(n => s.add(n)); this.classList._write(s); },
      remove: (...names) => { const s = this.classList._set(); names.forEach(n => s.delete(n)); this.classList._write(s); },
      toggle: (name, force) => {
        const s = this.classList._set();
        const on = force === undefined ? !s.has(name) : Boolean(force);
        on ? s.add(name) : s.delete(name);
        this.classList._write(s);
        return on;
      },
    };
  }
  get id() { return this.getAttribute("id") ?? ""; }
  set id(value) { this.setAttribute("id", String(value)); }
  get className() { return this.getAttribute("class") ?? ""; }
  set className(value) { this.setAttribute("class", String(value)); }
  get attributes() { return [...this.attrs].map(([name, value]) => ({name, value})); }
  getAttribute(name) { return this.attrs.has(name) ? this.attrs.get(name) : null; }
  setAttribute(name, value) { this.attrs.set(name, String(value)); }
  removeAttribute(name) { this.attrs.delete(name); }
  hasAttribute(name) { return this.attrs.has(name); }
  toggleAttribute(name, force) {
    const on = force === undefined ? !this.hasAttribute(name) : Boolean(force);
    on ? this.setAttribute(name, "") : this.removeAttribute(name);
    return on;
  }
  get textContent() { return this.childNodes.map(n => n.textContent).join(""); }
  set textContent(value) {
    for (const child of this.childNodes.slice()) this.removeChild(child);
    if (String(value)) this.appendChild(new Text(String(value), this.ownerDocument));
  }
  get innerHTML() { return this.childNodes.map(n => n.outerHTML).join(""); }
  set innerHTML(html) {
    for (const child of this.childNodes.slice()) this.removeChild(child);
    if (this.tagName === "TEMPLATE") {
      if (!this._content) this._content = new Fragment(this.ownerDocument);
      for (const child of this._content.childNodes.slice()) this._content.removeChild(child);
      for (const child of parseFragment(String(html), this.ownerDocument)) this._content.appendChild(child);
      return;
    }
    for (const child of parseFragment(String(html), this.ownerDocument)) this.appendChild(child);
  }
  get content() {
    if (!this._content) this._content = new Fragment(this.ownerDocument);
    return this._content;
  }
  get outerHTML() {
    const attrs = [...this.attrs].map(([name, value]) => ` ${name}="${escapeAttr(value)}"`).join("");
    const tag = this.tagName.toLowerCase();
    if (VOID_TAGS.has(tag)) return `<${tag}${attrs}>`;
    return `<${tag}${attrs}>${this.innerHTML}</${tag}>`;
  }
  addEventListener(type, fn) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(fn);
  }
  dispatchEvent(event) {
    if (!event.target) event.target = this;
    for (let node = this; node; node = node.parentNode) {
      if (typeof node.listeners?.get === "function") {
        for (const fn of node.listeners.get(event.type) ?? []) fn(event);
      }
      if (!event.bubbles) break;
    }
    return !event.defaultPrevented;
  }
  click() {
    this.dispatchEvent({type: "click", target: this, bubbles: true, stopPropagation() {}, preventDefault() {}});
  }
  getClientRects() { return this.isConnected && !this.hidden ? [{}] : []; }
  matches(selector) { return matchesSelector(this, selector, this.ownerDocument); }
  closest(selector) {
    for (let n = this; n && n.nodeType === 1; n = n.parentNode) if (matchesSelector(n, selector, this.ownerDocument)) return n;
    return null;
  }
  querySelector(selector) { return querySelectorAll(this, selector, this)[0] ?? null; }
  querySelectorAll(selector) { return querySelectorAll(this, selector, this); }
  cloneNode(deep = false) {
    const copy = this.ownerDocument.createElement(this.tagName.toLowerCase());
    for (const [name, value] of this.attrs) copy.attrs.set(name, value);
    copy.hidden = this.hidden;
    copy.open = this.open;
    if (deep) for (const child of this.childNodes) copy.appendChild(child.cloneNode(true));
    return copy;
  }
}

class Document extends Node {
  constructor() {
    super(9, "#document", null);
    this.ownerDocument = this;
    this.hidden = false;
    this.documentElement = new Element("html", this);
    this.head = new Element("head", this);
    this.body = new Element("body", this);
    this.documentElement.appendChild(this.head);
    this.documentElement.appendChild(this.body);
    this.appendChild(this.documentElement);
    this.listeners = new Map();
  }
  createElement(tag) { return new Element(tag, this); }
  createTextNode(text) { return new Text(String(text), this); }
  createDocumentFragment() { return new Fragment(this); }
  getElementById(id) {
    let found = null;
    walkElements(this, el => { if (!found && el.getAttribute("id") === id) found = el; });
    return found;
  }
  querySelector(selector) { return querySelectorAll(this, selector, this)[0] ?? null; }
  querySelectorAll(selector) { return querySelectorAll(this, selector, this); }
  addEventListener(type, fn, capture = false) {
    const key = type + (capture ? ":capture" : "");
    if (!this.listeners.has(key)) this.listeners.set(key, []);
    this.listeners.get(key).push(fn);
  }
  dispatchEvent(event) {
    if (!event.target) event.target = this;
    event.stopPropagation = event.stopPropagation ?? (() => {});
    event.preventDefault = event.preventDefault ?? (() => { event.defaultPrevented = true; });
    for (const fn of this.listeners.get(event.type + ":capture") ?? []) fn(event);
    for (const fn of this.listeners.get(event.type) ?? []) fn(event);
    return !event.defaultPrevented;
  }
  get outerHTML() { return this.documentElement.outerHTML; }
}

const VOID_TAGS = new Set(["img", "br", "input", "hr", "meta", "link", "source", "area", "base", "col", "embed", "param", "track", "wbr"]);

function toNode(doc, value) {
  return typeof value === "string" ? new Text(value, doc) : value;
}

function camelToKebab(name) { return name.replace(/[A-Z]/g, ch => "-" + ch.toLowerCase()); }
function escapeText(text) { return String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }
function escapeAttr(text) { return String(text).replace(/&/g, "&amp;").replace(/"/g, "&quot;"); }
function decodeEntities(text) {
  return text.replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_, name) => ({
    amp: "&", lt: "<", gt: ">", quot: "\"", "#39": "'", nbsp: "\u00a0",
  })[name]);
}

function parseAttrs(source, element) {
  let i = 0;
  while (i < source.length) {
    while (i < source.length && /\s/.test(source[i])) i++;
    if (i >= source.length) break;
    const nameMatch = /^[^\s=/>]+/.exec(source.slice(i));
    if (!nameMatch) { i++; continue; }
    const name = nameMatch[0].toLowerCase();
    i += nameMatch[0].length;
    while (i < source.length && /\s/.test(source[i])) i++;
    if (source[i] === "=") {
      i++;
      while (i < source.length && /\s/.test(source[i])) i++;
      const quote = source[i];
      if (quote === "\"" || quote === "'") {
        const end = source.indexOf(quote, i + 1);
        const value = source.slice(i + 1, end < 0 ? source.length : end);
        element.setAttribute(name, decodeEntities(value));
        i = end < 0 ? source.length : end + 1;
      } else {
        const valueMatch = /^[^\s>]+/.exec(source.slice(i));
        if (valueMatch) { element.setAttribute(name, decodeEntities(valueMatch[0])); i += valueMatch[0].length; }
      }
    } else element.setAttribute(name, "");
  }
}

function parseFragment(html, doc) {
  const root = new Fragment(doc);
  const stack = [root];
  let i = 0;
  while (i < html.length) {
    if (html[i] === "<") {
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
      if (html[i + 1] === "/") {
        const end = html.indexOf(">", i);
        const name = html.slice(i + 2, end).trim().toLowerCase();
        for (let k = stack.length - 1; k > 0; k--) {
          if (stack[k].tagName.toLowerCase() === name) { stack.length = k; break; }
        }
        i = end < 0 ? html.length : end + 1;
        continue;
      }
      const tagMatch = /^<([a-zA-Z][\w:-]*)/.exec(html.slice(i));
      if (!tagMatch) {
        stack[stack.length - 1].appendChild(new Text("<", doc));
        i++;
        continue;
      }
      const tag = tagMatch[1].toLowerCase();
      let j = i + tagMatch[0].length;
      let quote = null;
      for (; j < html.length; j++) {
        const ch = html[j];
        if (quote) { if (ch === quote) quote = null; }
        else if (ch === "\"" || ch === "'") quote = ch;
        else if (ch === ">") break;
      }
      const attrSource = html.slice(i + tagMatch[0].length, j);
      const selfClosing = /\/\s*$/.test(attrSource);
      const element = doc.createElement(tag);
      parseAttrs(attrSource.replace(/\/\s*$/, ""), element);
      stack[stack.length - 1].appendChild(element);
      if (!selfClosing && !VOID_TAGS.has(tag)) stack.push(element);
      i = j + 1;
      continue;
    }
    let next = html.indexOf("<", i);
    if (next < 0) next = html.length;
    const text = decodeEntities(html.slice(i, next));
    if (text) stack[stack.length - 1].appendChild(new Text(text, doc));
    i = next;
  }
  return root.childNodes.slice();
}

function walkElements(root, visit) {
  for (const child of root.childNodes ?? []) {
    if (child.nodeType !== 1) continue;
    visit(child);
    walkElements(child, visit);
  }
}

// --- selectors: tag, #id, .class, [attr], [attr="v"], :has(...), :not(...), :scope, descendant/child combinators
function splitTopLevel(text, separator) {
  const parts = [];
  let depth = 0, quote = null, start = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quote) { if (ch === quote) quote = null; continue; }
    if (ch === "\"" || ch === "'") { quote = ch; continue; }
    if (ch === "[" || ch === "(") depth++;
    else if (ch === "]" || ch === ")") depth--;
    else if (ch === separator && depth === 0) { parts.push(text.slice(start, i)); start = i + 1; }
  }
  parts.push(text.slice(start));
  return parts.map(part => part.trim()).filter(Boolean);
}

function parseCompound(source) {
  const parts = [];
  let i = 0;
  while (i < source.length) {
    const ch = source[i];
    if (/\s/.test(ch)) { i++; continue; }
    if (ch === "*") { parts.push({kind: "any"}); i++; continue; }
    if (ch === "#") {
      const m = /^#([\w-]+)/.exec(source.slice(i));
      parts.push({kind: "id", value: m[1]}); i += m[0].length; continue;
    }
    if (ch === ".") {
      const m = /^\.([\w-]+)/.exec(source.slice(i));
      parts.push({kind: "class", value: m[1]}); i += m[0].length; continue;
    }
    if (ch === "[") {
      const end = findClosing(source, i, "[", "]");
      const body = source.slice(i + 1, end);
      const eq = body.indexOf("=");
      if (eq < 0) parts.push({kind: "attr", name: body.trim()});
      else {
        const name = body.slice(0, eq).trim();
        let value = body.slice(eq + 1).trim();
        if ((value[0] === "\"" && value.at(-1) === "\"") || (value[0] === "'" && value.at(-1) === "'")) value = value.slice(1, -1);
        parts.push({kind: "attr-value", name, value});
      }
      i = end + 1; continue;
    }
    if (ch === ":") {
      const m = /^:([\w-]+)/.exec(source.slice(i));
      const name = m[1];
      i += m[0].length;
      if (source[i] === "(") {
        const end = findClosing(source, i, "(", ")");
        const inner = source.slice(i + 1, end);
        parts.push({kind: name, selector: inner});
        i = end + 1; continue;
      }
      parts.push({kind: name});
      continue;
    }
    const m = /^[\w-]+/.exec(source.slice(i));
    if (m) { parts.push({kind: "tag", value: m[0].toUpperCase()}); i += m[0].length; continue; }
    i++;
  }
  return parts;
}

function findClosing(text, start, open, close) {
  let depth = 0, quote = null;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (quote) { if (ch === quote) quote = null; continue; }
    if (ch === "\"" || ch === "'") { quote = ch; continue; }
    if (ch === open) depth++;
    else if (ch === close) { depth--; if (depth === 0) return i; }
  }
  return text.length - 1;
}

function parseComplex(source) {
  const tokens = [];
  let depth = 0, quote = null, current = "";
  const flush = () => { if (current.trim()) tokens.push({type: "compound", compound: parseCompound(current)}); current = ""; };
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (quote) { current += ch; if (ch === quote) quote = null; continue; }
    if (ch === "\"" || ch === "'") { quote = ch; current += ch; continue; }
    if (ch === "[" || ch === "(") depth++;
    else if (ch === "]" || ch === ")") depth--;
    if (depth === 0 && (/\s/.test(ch) || ch === ">")) {
      flush();
      if (ch === ">") tokens.push({type: "combinator", value: ">"});
      else if (tokens.length && tokens.at(-1).type === "compound") tokens.push({type: "combinator", value: " "});
      continue;
    }
    current += ch;
  }
  flush();
  // collapse duplicate combinators / remove trailing combinator
  const cleaned = [];
  for (const token of tokens) {
    if (token.type === "combinator" && (!cleaned.length || cleaned.at(-1).type === "combinator")) continue;
    cleaned.push(token);
  }
  if (cleaned.at(-1)?.type === "combinator") cleaned.pop();
  return cleaned;
}

function matchesCompound(el, compound, scopeEl, doc) {
  if (el.nodeType !== 1) return false;
  for (const part of compound) {
    switch (part.kind) {
      case "any": break;
      case "tag": if (el.tagName !== part.value) return false; break;
      case "id": if (el.getAttribute("id") !== part.value) return false; break;
      case "class": if (!el.classList.contains(part.value)) return false; break;
      case "attr": if (!el.hasAttribute(part.name)) return false; break;
      case "attr-value": if (el.getAttribute(part.name) !== part.value) return false; break;
      case "scope": if (el !== scopeEl) return false; break;
      case "has": if (!querySelectorAll(el, part.selector, scopeEl ?? doc).length) return false; break;
      case "not": if (matchesSelector(el, part.selector, doc, scopeEl)) return false; break;
      default: return false;
    }
  }
  return true;
}

function matchesComplex(el, tokens, scopeEl, doc) {
  // Match right-to-left over compounds separated by combinators.
  function matchFrom(node, index) {
    const token = tokens[index];
    if (!token || token.type !== "compound") return false;
    if (!matchesCompound(node, token.compound, scopeEl, doc)) return false;
    if (index === 0) return true;
    const combinator = tokens[index - 1];
    if (!combinator) return true;
    if (combinator.value === ">") {
      return node.parentElement ? matchFrom(node.parentElement, index - 2) : false;
    }
    for (let ancestor = node.parentElement; ancestor; ancestor = ancestor.parentElement) {
      if (matchFrom(ancestor, index - 2)) return true;
    }
    return false;
  }
  return matchFrom(el, tokens.length - 1);
}

function parseSelectorList(selector) {
  return splitTopLevel(selector, ",").map(source => ({
    source,
    tokens: parseComplex(source),
  }));
}

function matchesSelector(el, selector, doc, scopeEl = null) {
  return parseSelectorList(selector).some(complex => matchesComplex(el, complex.tokens, scopeEl, doc));
}

function querySelectorAll(root, selector, doc) {
  const list = parseSelectorList(selector);
  const results = [];
  walkElements(root, el => {
    if (list.some(complex => matchesComplex(el, complex.tokens, root, doc))) results.push(el);
  });
  return results;
}

function createDocument(bodyHtml = "") {
  const doc = new Document();
  if (bodyHtml) doc.body.innerHTML = bodyHtml;
  return doc;
}

module.exports = {createDocument, Document, Element, Text, Fragment, parseFragment, matchesSelector};
