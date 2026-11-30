// A minimal fake DOM for testing the browser-only modules (render.js, app.js) in Node.
// The canvas context records every call and property assignment, so tests can assert on the
// drawing commands (paths, transforms) instead of pixels.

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
}

class FakeElement extends FakeNode {
  constructor(parent, props = {}) {
    super(parent);
    this.value = '';
    this.textContent = '';
    const classes = new Set();
    this.classList = {
      add: (name) => classes.add(name),
      remove: (name) => classes.delete(name),
      contains: (name) => classes.has(name),
    };
    Object.assign(this, props);
  }

  click() {
    return this.dispatch('click');
  }
}

// A document with the elements app.js looks up: #editor, #canvas, #run, #status and #output.
export function fakeDocument({ width = 400, height = 300 } = {}) {
  const document = new FakeNode();
  const body = new FakeElement(document);
  const canvas = Object.assign(new FakeElement(body), fakeCanvas(width, height));
  const elements = {
    '#editor': new FakeElement(body),
    '#canvas': canvas,
    '#run': new FakeElement(body),
    '#status': new FakeElement(body),
    '#output': new FakeElement(body),
  };
  document.body = body;
  document.querySelector = (selector) => elements[selector] ?? null;
  return { document, body, ...Object.fromEntries(
    Object.entries(elements).map(([selector, element]) => [selector.slice(1), element]),
  ) };
}
