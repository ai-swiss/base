// A document small enough to draw a Studio component in Node: elements with their tag, class, attributes, style,
// children and parent, and nothing that lays out. A unit test of a component installs it before importing the
// modules of ui/studio/src/, which call `document.createElement` when they draw.
//
// What it answers: the tree (`parentNode`, `childNodes`, `children`, `appendChild`, `removeChild`, `replaceChildren`,
// `contains`, `isConnected` once under the document), `textContent`, `className` and `classList` (both read and write
// the `class` attribute, as in a browser), the attributes, `focus` (which sets `document.activeElement`), the listeners
// added with `addEventListener` (on an element, run by `click()`; on the document, kept in `document.listeners`), and
// `querySelector`, `querySelectorAll`, `matches` and `closest` for simple selectors: a tag, `#id`, `.class`, `[attr]`,
// `[attr="v"]` and `[attr='v']` (a quoted value may hold any character but its quote), compounded, and lists of them
// separated by commas. Any other selector (a combinator, a pseudo-class) throws, so that a test never reads an answer
// the fake document could not give.
//
// It also installs what ui/studio/build.mjs writes in front of the modules of the page and the modules read from
// source lack: the table of the operations (COMPILED_OPERATIONS), from which the page writes the command of a call.

import { OPERATION_TABLE, SERVER_TOOLS } from '../../src/ops/table.mjs';

export class FakeNode {
  constructor(tag, doc = null) {
    this.tagName = tag;
    this.nodeName = tag;
    this.ownerDocument = doc;
    this.childNodes = [];
    this.parentNode = null;
    this.attrs = {};
    this.style = {};
    this.listeners = {};
    this._text = '';
  }

  get firstChild() { return this.childNodes[0] || null; }
  get lastChild() { return this.childNodes[this.childNodes.length - 1] || null; }
  get children() { return this.childNodes.filter((c) => c.tagName !== '#text'); }
  get parentElement() { return this.parentNode; }

  get id() { return this.attrs.id || ''; }
  set id(value) { this.attrs.id = String(value); }

  // The class attribute is the one store: `setAttribute('class', ...)` and `className = ...` write the same value.
  get className() { return this.attrs.class ?? ''; }
  set className(value) { this.attrs.class = String(value); }

  get textContent() {
    if (this.tagName === '#text') return this._text;
    return this.childNodes.map((c) => c.textContent).join('');
  }

  set textContent(value) {
    if (this.tagName === '#text') {
      this._text = String(value);
      return;
    }
    this.replaceChildren(String(value));
  }

  get isConnected() {
    let node = this;
    while (node.parentNode) node = node.parentNode;
    return Boolean(this.ownerDocument) && node === this.ownerDocument.documentElement;
  }

  appendChild(child) {
    if (child.parentNode) child.parentNode.removeChild(child);
    this.childNodes.push(child);
    child.parentNode = this;
    return child;
  }

  removeChild(child) {
    this.childNodes = this.childNodes.filter((c) => c !== child);
    child.parentNode = null;
    return child;
  }

  // Strings become text nodes, as in a browser.
  replaceChildren(...nodes) {
    for (const c of this.childNodes) c.parentNode = null;
    this.childNodes = [];
    for (const n of nodes) {
      this.appendChild(typeof n === 'string' ? Object.assign(new FakeNode('#text', this.ownerDocument), { _text: n }) : n);
    }
  }

  contains(node) {
    for (let n = node; n; n = n.parentNode) if (n === this) return true;
    return false;
  }

  setAttribute(key, value) { this.attrs[key] = String(value); }
  getAttribute(key) { return key in this.attrs ? this.attrs[key] : null; }
  hasAttribute(key) { return key in this.attrs; }
  removeAttribute(key) { delete this.attrs[key]; }

  get classList() {
    const node = this;
    const list = () => node.className.split(/\s+/).filter(Boolean);
    return {
      contains: (c) => list().includes(c),
      add: (...cs) => { node.className = [...new Set([...list(), ...cs])].join(' '); },
      remove: (...cs) => { node.className = list().filter((x) => !cs.includes(x)).join(' '); },
      toggle: (c, force) => {
        const on = force === undefined ? !list().includes(c) : Boolean(force);
        if (on) node.classList.add(c);
        else node.classList.remove(c);
        return on;
      },
    };
  }

  addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }

  // Runs the click listeners of this node only: the fake document does not bubble.
  click() {
    const ev = { type: 'click', target: this, currentTarget: this, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, stopPropagation() {} };
    for (const fn of this.listeners.click || []) fn(ev);
    return ev;
  }

  focus() { if (this.ownerDocument) this.ownerDocument.activeElement = this; }

  matches(selector) { return parseSelector(selector).some((compound) => matchesCompound(this, compound)); }

  closest(selector) {
    const list = parseSelector(selector);
    for (let n = this; n && n.tagName !== '#document'; n = n.parentNode) if (list.some((c) => matchesCompound(n, c))) return n;
    return null;
  }

  querySelectorAll(selector) {
    const list = parseSelector(selector);
    return findAll(this, (n) => n !== this && n.tagName !== '#text' && list.some((c) => matchesCompound(n, c)));
  }

  querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
}

const ATTR = /^\[([\w-]+)(?:=(?:"([^"]*)"|'([^']*)'))?\]/;
const unsupported = (selector) => new Error(`fake-dom: the selector "${selector}" is not one this fake document answers`);

function parseCompound(text) {
  const c = { tag: null, id: null, classes: [], attrs: [] };
  let rest = text;
  const tag = /^[a-zA-Z][\w-]*/.exec(rest);
  if (tag) { c.tag = tag[0].toLowerCase(); rest = rest.slice(tag[0].length); }
  while (rest) {
    let m;
    if ((m = /^#([\w-]+)/.exec(rest))) c.id = m[1];
    else if ((m = /^\.([\w-]+)/.exec(rest))) c.classes.push(m[1]);
    else if ((m = ATTR.exec(rest))) c.attrs.push([m[1], m[2] ?? m[3] ?? null]);
    else throw unsupported(text);
    rest = rest.slice(m[0].length);
  }
  return c;
}

// The list is split on the commas that stand outside a quoted attribute value, and the combinator check reads the
// selector with those values blanked, so that `[aria-label="Close dialog"]` or `[href="http://x"]` is one compound.
function parseSelector(selector) {
  const text = String(selector);
  const parts = [];
  let part = '';
  let masked = '';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"' || ch === "'") {
      const end = text.indexOf(ch, i + 1);
      if (end === -1) throw unsupported(selector);
      part += text.slice(i, end + 1);
      masked += ch + 'v'.repeat(end - i - 1) + ch;
      i = end;
    } else if (ch === ',') {
      parts.push([part, masked]);
      part = '';
      masked = '';
    } else {
      part += ch;
      masked += ch;
    }
  }
  parts.push([part, masked]);
  return parts.map(([raw, blank]) => {
    const lead = raw.length - raw.trimStart().length;
    const s = raw.trim();
    if (!s || /\s|[>+~:]/.test(blank.slice(lead, lead + s.length))) throw unsupported(selector);
    return parseCompound(s);
  });
}

function matchesCompound(node, c) {
  if (!node || node.tagName === '#text' || node.tagName === '#document') return false;
  if (c.tag && String(node.tagName).toLowerCase() !== c.tag) return false;
  if (c.id && node.getAttribute('id') !== c.id) return false;
  const classes = String(node.className || '').split(/\s+/);
  if (c.classes.some((k) => !classes.includes(k))) return false;
  return c.attrs.every(([k, v]) => (v === null ? node.hasAttribute(k) : node.getAttribute(k) === v));
}

// Sets `Node` and `document` on the global object and returns the document. Its `documentElement` holds `body`;
// a node is connected once it is placed under them. `getElementById` and the queries of the document look under
// `documentElement`.
export function installFakeDom(target = globalThis) {
  const doc = { tagName: '#document' };
  const make = (tag) => new FakeNode(tag, doc);
  doc.documentElement = make('html');
  doc.body = make('body');
  doc.documentElement.appendChild(doc.body);
  doc.activeElement = doc.body;
  doc.readyState = 'complete';
  doc.createElement = make;
  doc.createElementNS = (_ns, tag) => make(tag);
  doc.createTextNode = (text) => Object.assign(make('#text'), { _text: String(text) });
  doc.getElementById = (id) => findAll(doc.documentElement, (n) => n.tagName !== '#text' && n.getAttribute('id') === id)[0] || null;
  doc.querySelectorAll = (selector) => doc.documentElement.querySelectorAll(selector);
  doc.querySelector = (selector) => doc.documentElement.querySelector(selector);
  // Kept by type, so that a test can run what a module listens to on the document: `document.listeners.keydown`.
  doc.listeners = {};
  doc.addEventListener = (type, fn) => { (doc.listeners[type] ||= []).push(fn); };
  target.Node = FakeNode;
  target.document = doc;
  Object.assign(target, { COMPILED_OPERATIONS: { operations: OPERATION_TABLE, tools: SERVER_TOOLS } });
  return doc;
}

// Every node under `node`, itself included, that `pred` keeps, in document order.
export function findAll(node, pred, out = []) {
  if (pred(node)) out.push(node);
  for (const child of node.childNodes || []) findAll(child, pred, out);
  return out;
}

// The nodes under `node` that carry `data-el` = `id`.
export function byDataEl(node, id) {
  return findAll(node, (n) => n.getAttribute && n.tagName !== '#text' && n.getAttribute('data-el') === id);
}
