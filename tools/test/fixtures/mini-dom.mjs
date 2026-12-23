// A small DOM for drawing the panel's parts in node (tools/test/one-primary.test.mjs).
// Enough of document, elements, events, classes, attributes, and simple
// selectors for the panel's own drawing code to run; layout is not modeled,
// so getClientRects says only whether a node would be drawn at all: nothing
// under a hidden node, a closed <details> (except its summary), or a node
// with style.visibility "hidden".
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

class Node {
  constructor(doc) { this.ownerDocument = doc; this.parentNode = null; this.childNodes = []; }
  get firstChild() { return this.childNodes[0] || null; }
  get lastChild() { return this.childNodes[this.childNodes.length - 1] || null; }
  get nextSibling() { const p = this.parentNode; if (!p) return null; const i = p.childNodes.indexOf(this); return p.childNodes[i + 1] || null; }
  get isConnected() { let n = this; while (n.parentNode) n = n.parentNode; return n === this.ownerDocument; }
  appendChild(c) { return this.insertBefore(c, null); }
  insertBefore(c, ref) {
    if (c.nodeType === 11) { [...c.childNodes].forEach((x) => this.insertBefore(x, ref)); return c; }
    if (c.parentNode) c.parentNode.removeChild(c);
    const i = ref ? this.childNodes.indexOf(ref) : -1;
    if (i < 0) this.childNodes.push(c); else this.childNodes.splice(i, 0, c);
    c.parentNode = this;
    return c;
  }
  removeChild(c) { const i = this.childNodes.indexOf(c); if (i >= 0) this.childNodes.splice(i, 1); c.parentNode = null; return c; }
  replaceWith(n) { const p = this.parentNode; if (p) p.replaceChild(n, this); }
  replaceChild(n, old) { this.insertBefore(n, old); this.removeChild(old); return old; }
  remove() { if (this.parentNode) this.parentNode.removeChild(this); }
  replaceChildren(...cs) { [...this.childNodes].forEach((c) => this.removeChild(c)); cs.forEach((c) => this.appendChild(c)); }
  append(...cs) { cs.forEach((c) => this.appendChild(typeof c === 'string' ? this.ownerDocument.createTextNode(c) : c)); }
  contains(n) { while (n) { if (n === this) return true; n = n.parentNode; } return false; }
  get textContent() { return this.childNodes.map((c) => c.textContent).join(''); }
  set textContent(t) { this.replaceChildren(); if (t != null && t !== '') this.appendChild(this.ownerDocument.createTextNode(String(t))); }
}
class Text extends Node {
  constructor(doc, t) { super(doc); this.nodeType = 3; this.data = String(t); }
  get textContent() { return this.data; }
  set textContent(t) { this.data = String(t); }
}
class Fragment extends Node { constructor(doc) { super(doc); this.nodeType = 11; } }

class ClassList {
  constructor(el) { this.el = el; }
  get list() { return (this.el.getAttribute('class') || '').split(/\s+/).filter(Boolean); }
  set(l) { this.el.setAttribute('class', l.join(' ')); }
  contains(c) { return this.list.includes(c); }
  add(...cs) { const l = this.list; cs.forEach((c) => { if (!l.includes(c)) l.push(c); }); this.set(l); }
  remove(...cs) { this.set(this.list.filter((c) => !cs.includes(c))); }
  toggle(c, on) { const has = this.contains(c); const want = on === undefined ? !has : !!on; if (want && !has) this.add(c); if (!want && has) this.remove(c); return want; }
}

const BOOL = ['hidden', 'disabled', 'open', 'checked', 'required'];
class Element extends Node {
  constructor(doc, tag) {
    super(doc); this.nodeType = 1; this.tagName = tag.toUpperCase(); this.localName = tag.toLowerCase();
    this.attrs = {}; this.listeners = {}; this.style = { setProperty() {}, removeProperty() {} }; this.dataset = {};
    this.classList = new ClassList(this); this.value = ''; this.options = []; this.selectedIndex = -1;
  }
  get children() { return this.childNodes.filter((c) => c.nodeType === 1); }
  get childElementCount() { return this.children.length; }
  get firstElementChild() { return this.children[0] || null; }
  get lastElementChild() { const c = this.children; return c[c.length - 1] || null; }
  get className() { return this.getAttribute('class') || ''; }
  set className(v) { this.setAttribute('class', v); }
  get id() { return this.getAttribute('id') || ''; }
  set id(v) { this.setAttribute('id', v); }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; }
  hasAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k); }
  removeAttribute(k) { delete this.attrs[k]; }
  get innerHTML() { return ''; }
  set innerHTML(v) { this.replaceChildren(); this._html = v; }
  addEventListener(t, f) { (this.listeners[t] = this.listeners[t] || []).push(f); }
  removeEventListener(t, f) { this.listeners[t] = (this.listeners[t] || []).filter((x) => x !== f); }
  dispatchEvent(e) {
    e.target = e.target || this;
    let n = this;
    while (n && n.nodeType === 1 && !e._stop) {
      e.currentTarget = n;
      (n.listeners && n.listeners[e.type] || []).slice().forEach((f) => f.call(n, e));
      if (!e.bubbles) break;
      n = n.parentNode;
    }
    const d = this.ownerDocument;
    if (e.bubbles && !e._stop && d.listeners) (d.listeners[e.type] || []).filter((l) => !l.capture).forEach((l) => l.f(e));
    return !e.defaultPrevented;
  }
  click() {
    if (this.disabled) return;
    const e = new this.ownerDocument.defaultView.Event('click', { bubbles: true });
    e.isTrusted = true;
    this.ownerDocument._capture(e, this);
    if (e._stop) return;
    this.dispatchEvent(e);
    if (this.localName === 'summary' && this.parentNode && this.parentNode.localName === 'details' && !e.defaultPrevented) { this.parentNode.open = !this.parentNode.open; this.parentNode.dispatchEvent(new this.ownerDocument.defaultView.Event('toggle')); }
    const form = this.closest && this.closest('form');
    if (form && this.localName === 'button' && (this.type || 'submit') === 'submit' && !e.defaultPrevented) form.dispatchEvent(new this.ownerDocument.defaultView.Event('submit', { bubbles: true }));
  }
  requestSubmit() { this.dispatchEvent(new this.ownerDocument.defaultView.Event('submit', { bubbles: true })); }
  focus() { this.ownerDocument.activeElement = this; }
  blur() { if (this.ownerDocument.activeElement === this) this.ownerDocument.activeElement = this.ownerDocument.body; }
  scrollIntoView() {}
  closest(sel) { let n = this; while (n && n.nodeType === 1) { if (n.matches(sel)) return n; n = n.parentNode; } return null; }
  matches(sel) { return sel.split(',').some((s) => matchChain(this, s.trim())); }
  querySelectorAll(sel) { const out = []; walk(this, (n) => { if (n !== this && n.matches(sel)) out.push(n); }); return out; }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  getClientRects() {
    let n = this, prev = null;
    while (n && n.nodeType === 1) {
      if (n.hidden || n.style.display === 'none' || n.style.visibility === 'hidden') return [];
      if (n.localName === 'details' && !n.open && prev && prev.localName !== 'summary') return [];
      prev = n; n = n.parentNode;
    }
    return n === this.ownerDocument ? [{ width: 1, height: 1 }] : [];
  }
  getBoundingClientRect() { return { top: 0, left: 0, width: 1, height: 1, bottom: 1, right: 1 }; }
}
BOOL.forEach((k) => Object.defineProperty(Element.prototype, k, {
  get() { return this.hasAttribute(k); }, set(v) { if (v) this.setAttribute(k, ''); else this.removeAttribute(k); }
}));
['type', 'href', 'title', 'target', 'rel', 'name', 'placeholder', 'inputMode', 'autocomplete', 'role', 'min', 'max', 'rows', 'maxLength', 'tabIndex', 'src', 'width', 'height'].forEach((k) => {
  if (!(k in Element.prototype)) Object.defineProperty(Element.prototype, k, { get() { return this.getAttribute(k) ?? ''; }, set(v) { this.setAttribute(k, v); } });
});

function walk(n, f) { n.childNodes.forEach((c) => { if (c.nodeType === 1) { f(c); walk(c, f); } }); }
// Simple selectors: tag, .class, [attr], [attr="v"], :focus, joined, and the
// descendant (space) and child (>) combinators.
function matchOne(el, s) {
  if (!s) return true;
  const re = /^([a-zA-Z0-9*-]+)?((?:\.[\w-]+|\[[^\]]+\]|:[\w-]+(?:\([^)]*\))?)*)$/;
  const m = re.exec(s);
  if (!m) return false;
  if (m[1] && m[1] !== '*' && el.localName !== m[1].toLowerCase()) return false;
  const parts = m[2].match(/\.[\w-]+|\[[^\]]+\]|:[\w-]+(?:\([^)]*\))?/g) || [];
  return parts.every((p) => {
    if (p[0] === '.') return el.classList.contains(p.slice(1));
    if (p[0] === '[') { const a = /^\[([\w-]+)(?:([~^$*]?=)"?([^"\]]*)"?)?\]$/.exec(p); if (!a) return false; const v = el.getAttribute(a[1]); if (!a[2]) return v !== null || (BOOL.includes(a[1]) && el[a[1]]); return v === a[3]; }
    if (p === ':focus') return el.ownerDocument.activeElement === el;
    if (p.startsWith(':not(')) return !matchOne(el, p.slice(5, -1));
    return true;
  });
}
function matchChain(el, sel) {
  const toks = sel.replace(/\s*>\s*/g, ' > ').split(/\s+/).filter(Boolean);
  function from(node, i) {
    if (!matchOne(node, toks[i])) return false;
    if (i === 0) return true;
    if (toks[i - 1] === '>') { const p = node.parentNode; return !!p && p.nodeType === 1 && from(p, i - 2); }
    let p = node.parentNode;
    while (p && p.nodeType === 1) { if (from(p, i - 1)) return true; p = p.parentNode; }
    return false;
  }
  return from(el, toks.length - 1);
}

export function makeWindow() {
  const doc = new Node(null); doc.nodeType = 9; doc.ownerDocument = doc;
  const win = { document: doc };
  doc.defaultView = win;
  doc.listeners = {};
  doc.createElement = (t) => new Element(doc, t);
  doc.createElementNS = (ns, t) => new Element(doc, t);
  doc.createTextNode = (t) => new Text(doc, t);
  doc.createDocumentFragment = () => new Fragment(doc);
  doc.addEventListener = (t, f, capture) => { (doc.listeners[t] = doc.listeners[t] || []).push({ f, capture: !!capture }); };
  doc.removeEventListener = () => {};
  doc.querySelectorAll = (sel) => { const out = []; walk(doc, (n) => { if (n.matches(sel)) out.push(n); }); return out; };
  doc.querySelector = (sel) => doc.querySelectorAll(sel)[0] || null;
  // Document listeners: capture ones run before the target's, the rest after.
  doc._capture = (e, target) => { e.target = target; (doc.listeners[e.type] || []).filter((l) => l.capture).forEach((l) => l.f(e)); };
  const html = doc.appendChild(new Element(doc, 'html'));
  doc.body = html.appendChild(new Element(doc, 'body'));
  doc.activeElement = doc.body;
  class Event {
    constructor(type, o) { this.type = type; this.bubbles = !!(o && o.bubbles); this.defaultPrevented = false; }
    preventDefault() { this.defaultPrevented = true; }
    stopPropagation() { this._stop = true; }
    stopImmediatePropagation() { this._stop = true; }
  }
  win.Event = Event;
  win.CustomEvent = Event;
  win.Option = function (text, value) { const o = new Element(doc, 'option'); o.textContent = text; o.value = value == null ? text : value; return o; };
  win.sessionStorage = win.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  win.matchMedia = () => ({ matches: false, addEventListener() {}, addListener() {} });
  // Timers never hold the test open.
  const unref = (t) => { if (t && t.unref) t.unref(); return t; };
  win.setTimeout = (...a) => unref(setTimeout(...a)); win.clearTimeout = clearTimeout; win.setInterval = (...a) => unref(setInterval(...a)); win.clearInterval = clearInterval;
  win.requestAnimationFrame = (f) => setTimeout(f, 0);
  win.getComputedStyle = () => ({});
  win.location = { origin: 'https://humanshaped.org', href: 'https://humanshaped.org/addon/', search: '' };
  win.navigator = { userAgent: 'node' };
  win.console = console; win.Promise = Promise; win.JSON = JSON; win.Date = Date; win.Math = Math; win.Object = Object; win.Array = Array; win.String = String; win.Number = Number;
  win.window = win; win.self = win; win.globalThis = win;
  win.MutationObserver = function () { return { observe() {}, disconnect() {} }; };
  const ctx = vm.createContext(win);
  win.load = (file) => vm.runInContext(readFileSync(file, 'utf8'), ctx, { filename: file });
  win.run = (code) => vm.runInContext(code, ctx);
  return win;
}
