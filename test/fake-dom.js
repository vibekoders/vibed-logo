// A minimal fake DOM for testing the browser-only modules (render.js, app.js) in Node.
// The canvas context records every call and property assignment, so tests can assert on the
// drawing commands (paths, transforms) instead of pixels. fakeDocument() builds its elements
// from the real index.html, so app.js runs against the page's own markup.

import { readFileSync } from 'node:fs';

export function recordingContext() {
  const calls = [];
  const record = (name) => (...args) => calls.push([name, ...args]);
  return new Proxy({ calls }, {
    get(target, prop) {
      if (prop in target) return target[prop];
      return record(prop);
    },
    set(target, prop, value) {
      calls.push([`${String(prop)}=`, value]);
      return true;
    },
  });
}

// A canvas of the given CSS size; resize() changes the size the layout gives it.
export function fakeCanvas(width = 400, height = 300) {
  const ctx = recordingContext();
  let size = { width, height };
  return {
    width: 0,
    height: 0,
    ctx,
    getBoundingClientRect: () => ({ ...size }),
    getContext: (type) => (type === '2d' ? ctx : null),
    resize(newWidth, newHeight) { size = { width: newWidth, height: newHeight }; },
  };
}

class FakeNode {
  constructor(parent = null) {
    this.parentNode = parent;
    this.childNodes = [];
    this.listeners = {};
  }

  addEventListener(type, listener) {
    (this.listeners[type] ??= []).push(listener);
  }

  // Dispatches an event that bubbles from this node up to the document.
  dispatch(type, init = {}) {
    const event = {
      type,
      target: this,
      defaultPrevented: false,
      preventDefault() { this.defaultPrevented = true; },
      ...init,
    };
    for (let node = this; node; node = node.parentNode) {
      for (const listener of node.listeners[type] ?? []) listener(event);
    }
    return event;
  }

  // Every element below this node, in document order.
  * descendants() {
    for (const child of this.childNodes) {
      if (child instanceof FakeElement) {
        yield child;
        yield* child.descendants();
      }
    }
  }

  // Selectors: `#id`, `[attribute]`, `[attribute="value"]` or a tag name.
  querySelectorAll(selector) {
    const attribute = selector.match(/^\[([^\]=]+)(?:="([^"]*)")?\]$/);
    const matches = selector.startsWith('#') ? (el) => el.id === selector.slice(1)
      : attribute ? (el) => el.hasAttribute(attribute[1]) && (attribute[2] === undefined || el.getAttribute(attribute[1]) === attribute[2])
        : (el) => el.tagName === selector.toUpperCase();
    return [...this.descendants()].filter(matches);
  }

  querySelector(selector) {
    return this.querySelectorAll(selector)[0] ?? null;
  }
}

class FakeElement extends FakeNode {
  constructor(parent, tagName, attributes = {}) {
    super(parent);
    this.tagName = tagName.toUpperCase();
    this.attributes = new Map(Object.entries(attributes));
    this.value = '';
    this.selectionStart = 0;
    this.selectionEnd = 0;
    const classes = new Set((attributes.class ?? '').split(/\s+/).filter(Boolean));
    this.classList = {
      add: (name) => classes.add(name),
      remove: (name) => classes.delete(name),
      contains: (name) => classes.has(name),
    };
  }

  get id() { return this.getAttribute('id') ?? ''; }
  getAttribute(name) { return this.attributes.get(name) ?? null; }
  setAttribute(name, value) { this.attributes.set(name, String(value)); }
  hasAttribute(name) { return this.attributes.has(name); }
  removeAttribute(name) { this.attributes.delete(name); }

  // The focused element is the document's activeElement.
  focus() {
    let root = this;
    while (root.parentNode) root = root.parentNode;
    root.activeElement = this;
  }

  // A text field's selection, as indexes into its value.
  setSelectionRange(start, end) {
    this.selectionStart = start;
    this.selectionEnd = end;
  }

  get textContent() {
    return this.childNodes.map((child) => (typeof child === 'string' ? child : child.textContent)).join('');
  }

  set textContent(text) {
    this.childNodes = text === '' ? [] : [String(text)];
  }

  click() {
    return this.dispatch('click');
  }
}

const VOID_ELEMENTS = new Set(['meta', 'link', 'br', 'hr', 'img', 'input']);

// Parses the page's HTML into fake elements under document: tags, attributes (quoted with ")
// and text. Enough for index.html: no comments, entities or inline scripts.
function parseInto(document, html) {
  const pattern = /<!doctype[^>]*>|<\/([\w-]+)\s*>|<([\w-]+)((?:\s+[\w-]+(?:="[^"]*")?)*)\s*>|([^<]+)/gi;
  let parent = document;
  for (const [token, closing, tag, attributeText, text] of html.matchAll(pattern)) {
    if (text !== undefined) {
      if (parent !== document) parent.childNodes.push(text);
    } else if (closing) {
      if (parent.tagName !== closing.toUpperCase()) throw new Error(`fake DOM: unexpected ${token}`);
      parent = parent.parentNode;
    } else if (tag) {
      const attributes = Object.fromEntries(
        [...attributeText.matchAll(/([\w-]+)(?:="([^"]*)")?/g)].map(([, name, value]) => [name, value ?? '']),
      );
      const element = new FakeElement(parent, tag, attributes);
      parent.childNodes.push(element);
      if (!VOID_ELEMENTS.has(tag.toLowerCase())) parent = element;
    }
  }
  if (parent !== document) throw new Error('fake DOM: unclosed elements');
}

const INDEX_HTML = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

// The page index.html, with a fake canvas of the given CSS size. Returns the document and
// the elements app.js uses: body, #editor, #canvas, #run, #status and #output.
export function fakeDocument({ width = 400, height = 300, html = INDEX_HTML } = {}) {
  const document = new FakeNode();
  parseInto(document, html);
  document.documentElement = document.querySelector('html');
  document.body = document.querySelector('body');
  const titleElement = document.querySelector('title');
  Object.defineProperty(document, 'title', {
    get: () => titleElement.textContent,
    set: (text) => { titleElement.textContent = text; },
  });
  const canvas = Object.assign(document.querySelector('#canvas'), fakeCanvas(width, height));
  const [editor, run, status, output] = ['editor', 'run', 'status', 'output'].map((id) => document.querySelector(`#${id}`));
  return { document, body: document.body, editor, canvas, run, status, output };
}

// A localStorage that keeps its items in memory; pass the same one to two pages to play a
// reload. getItem gives null for a missing key, setItem stores strings, as in the browser.
export function fakeStorage(items = {}) {
  const map = new Map(Object.entries(items));
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => { map.set(key, String(value)); },
    removeItem: (key) => { map.delete(key); },
    items: map,
  };
}
