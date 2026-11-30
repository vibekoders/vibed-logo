// Acceptance tests for the page: app.js wired to a fake DOM built from index.html, plus
// checks on index.html and style.css for the layout. The UI text comes from src/i18n.js.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveObjectURL } from 'node:buffer';
import { readFileSync } from 'node:fs';
import { colors } from '../src/colors.js';
import { commands, groups, syntax } from '../src/commands.js';
import { examples } from '../src/examples.js';
import { languages, strings, translate } from '../src/i18n.js';
import { run } from '../src/interpreter.js';
import { MAX_LINK_LENGTH, shareLink } from '../src/share.js';
import { toSVG } from '../src/svg.js';
import { fakeAddress, fakeAnimationFrames, fakeClipboard, fakeDocument, fakeStorage } from './fake-dom.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const html = read('index.html');
// The stylesheet the page links to: reading it fails when the link points at a missing file.
const stylesheet = html.match(/<link rel="stylesheet" href="([^"]+)">/)?.[1];
const css = stylesheet && read(stylesheet);

let instance = 0;

// Loads a fresh copy of app.js against a new fake page. page.layout() plays the browser's
// resize observer: it calls back for the observed canvas once it is laid out (at startup)
// and again after every size change. page.moveToDisplay() plays a move to a screen with
// another pixel ratio: every media query whose match changes fires its change listeners.
// storage is the page's localStorage (share one between two pages to play a reload), or
// 'blocked' for a browser where reading localStorage throws. url is the page's address
// (page.address: location, history and the URLs replaceState put there; page.followLink(url)
// plays following a link to url in the same tab) and clipboard the navigator.clipboard
// (null for a browser without one). page.frames plays the browser's animation frames
// (fakeAnimationFrames: page.frames.frame(time) runs the waiting requestAnimationFrame callbacks).
async function openPage({ storage = fakeStorage(), url, clipboard = fakeClipboard() } = {}) {
  const page = fakeDocument();
  page.storage = storage;
  page.address = fakeAddress(url);
  page.clipboard = clipboard;
  page.frames = fakeAnimationFrames();
  const windowListeners = [];
  page.followLink = (link) => {
    page.address.go(link);
    for (const [type, listener] of windowListeners) if (type === 'hashchange') listener({ type });
  };
  const navigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const observers = [];
  const mediaQueries = [];
  const matches = (query) => query === `(resolution: ${globalThis.devicePixelRatio || 1}dppx)`;
  const matchMedia = (query) => {
    const list = { query, matches: matches(query), listeners: [] };
    list.addEventListener = (type, listener, options) => {
      if (type === 'change') list.listeners.push({ listener, once: options?.once });
    };
    mediaQueries.push(list);
    return list;
  };
  globalThis.document = page.document;
  globalThis.ResizeObserver = class {
    constructor(callback) { this.callback = callback; this.targets = []; observers.push(this); }
    observe(target) { this.targets.push(target); }
  };
  globalThis.matchMedia = matchMedia;
  globalThis.location = page.address.location;
  globalThis.history = page.address.history;
  globalThis.addEventListener = (type, listener) => windowListeners.push([type, listener]);
  globalThis.requestAnimationFrame = page.frames.requestAnimationFrame;
  globalThis.cancelAnimationFrame = page.frames.cancelAnimationFrame;
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { clipboard } });
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    get() {
      if (storage === 'blocked') throw new Error('SecurityError: localStorage is blocked');
      return storage;
    },
  });
  try {
    await import(`../src/app.js?page=${instance++}`);
  } finally {
    delete globalThis.document;
    delete globalThis.ResizeObserver;
    delete globalThis.matchMedia;
    delete globalThis.localStorage;
    delete globalThis.location;
    delete globalThis.history;
    delete globalThis.addEventListener;
    delete globalThis.requestAnimationFrame;
    delete globalThis.cancelAnimationFrame;
    Object.defineProperty(globalThis, 'navigator', navigator);
  }
  page.moveToDisplay = (ratio) => {
    globalThis.devicePixelRatio = ratio;
    globalThis.matchMedia = matchMedia;
    try {
      for (const list of [...mediaQueries]) {
        if (list.matches === matches(list.query)) continue;
        list.matches = !list.matches;
        const listeners = list.listeners;
        list.listeners = listeners.filter(({ once }) => !once);
        for (const { listener } of listeners) listener({ matches: list.matches });
      }
    } finally {
      delete globalThis.devicePixelRatio;
      delete globalThis.matchMedia;
    }
  };
  page.layout = ({ ratio = 1 } = {}) => {
    globalThis.devicePixelRatio = ratio;
    try {
      for (const observer of observers) {
        const entries = observer.targets.filter((t) => t === page.canvas).map((target) => ({ target }));
        if (entries.length) observer.callback(entries, observer);
      }
    } finally {
      delete globalThis.devicePixelRatio;
    }
  };
  return page;
}

const strokes = (canvas) => canvas.ctx.calls.filter(([n]) => n === 'moveTo' || n === 'lineTo');
// The calls of the latest drawing, which starts by clearing the canvas.
const lastFrame = (canvas) => canvas.ctx.calls.slice(canvas.ctx.calls.findLastIndex(([n]) => n === 'clearRect'));
// The lines of the latest drawing, as [x1, y1, x2, y2]; the turtle is drawn after them.
function lines(canvas) {
  const frame = lastFrame(canvas);
  const paths = frame.slice(0, frame.findIndex(([n]) => n === 'save'))
    .filter(([n]) => n === 'moveTo' || n === 'lineTo');
  const result = [];
  for (let i = 0; i < paths.length; i += 2) result.push([...paths[i].slice(1), ...paths[i + 1].slice(1)]);
  return result;
}
// Where the latest drawing puts the turtle, as [x, y].
const turtleAt = (canvas) => lastFrame(canvas).find(([n]) => n === 'translate')?.slice(1);
const ctrlEnter = { key: 'Enter', ctrlKey: true };

test('the editor starts with the Hungarian example of forward from the command table', async () => {
  const { editor } = await openPage();
  const forward = commands.find((command) => command.id === 'forward');
  assert.equal(editor.value, forward.example.hu);
  assert.match(html, /<textarea id="editor"[^>]*><\/textarea>/, 'no program hard-coded in the page');
});

test('the Run button draws the program and says Kész!', async () => {
  const { editor, run, status, canvas } = await openPage();
  editor.value = 'előre 100';
  run.click();
  assert.deepEqual(strokes(canvas).slice(0, 2), [['moveTo', 0, 0], ['lineTo', 0, 100]]);
  assert.equal(status.textContent, 'Kész!');
  assert.equal(status.classList.contains('error'), false);
});

test('the turtle is drawn at startup, sharp at the canvas size, and redrawn after a resize', async () => {
  const page = await openPage();
  page.layout({ ratio: 2 });
  assert.equal(page.canvas.width, 800);
  assert.equal(page.canvas.height, 600);
  assert.deepEqual(turtleAt(page.canvas), [0, 0], 'the turtle waits at home');
  assert.deepEqual(lines(page.canvas), []);

  page.editor.value = 'fd 50';
  page.run.click();
  page.canvas.resize(200, 120);
  page.layout({ ratio: 2 });
  assert.equal(page.canvas.width, 400);
  assert.equal(page.canvas.height, 240);
  assert.deepEqual(lastFrame(page.canvas)[0], ['clearRect', 0, 0, 400, 240]);
  const transforms = lastFrame(page.canvas).filter(([n]) => n === 'setTransform');
  assert.deepEqual(transforms.at(-1), ['setTransform', 2, 0, 0, -2, 200, 120], 'origin in the new centre');
  assert.deepEqual(lines(page.canvas), [[0, 0, 0, 50]], 'the last program, drawn again');
  assert.deepEqual(turtleAt(page.canvas), [0, 50]);

  // The CSS sets the canvas's display size, so its larger backing buffer never feeds back
  // into the layout (which would make the canvas grow on every resize).
  assert.match(css, /#canvas \{[^}]*display: block;[^}]*width: 100%;[^}]*height: 100%;/);
});

test('moving to a screen with another pixel ratio redraws sharp at the same CSS size', async () => {
  const page = await openPage();
  page.layout({ ratio: 1 });
  page.editor.value = 'fd 50';
  page.run.click();
  assert.equal(page.canvas.width, 400);

  page.moveToDisplay(2);
  assert.equal(page.canvas.width, 800);
  assert.equal(page.canvas.height, 600);
  assert.deepEqual(lastFrame(page.canvas).filter(([n]) => n === 'setTransform').at(-1),
    ['setTransform', 2, 0, 0, -2, 400, 300]);
  assert.deepEqual(lines(page.canvas), [[0, 0, 0, 50]]);

  page.moveToDisplay(3);
  assert.equal(page.canvas.width, 1200, 'still watching after the first change');
  page.moveToDisplay(1);
  assert.equal(page.canvas.width, 400, 'and back');
});

test('a syntax error clears the old drawing; a runtime error shows what was drawn before it', async () => {
  const { editor, run, status, canvas } = await openPage();
  editor.value = 'fd 100';
  run.click();
  assert.deepEqual(lines(canvas), [[0, 0, 0, 100]]);

  editor.value = 'fd 10\nfd [10';
  run.click();
  assert.match(status.textContent, /^2\. sor: /);
  assert.equal(status.classList.contains('error'), true);
  assert.deepEqual(lines(canvas), [], 'nothing runs, nothing stays');
  assert.deepEqual(turtleAt(canvas), [0, 0]);

  editor.value = 'fd 100\nfd 20\nfd [10]';
  run.click();
  assert.match(status.textContent, /^3\. sor: /);
  assert.deepEqual(lines(canvas), [[0, 0, 0, 100], [0, 100, 0, 120]], 'the lines before the error');
  assert.deepEqual(turtleAt(canvas), [0, 120]);
});

test('an error shows the line and the message in the UI language in the status line', async () => {
  const { editor, run, status } = await openPage();
  editor.value = 'előre 10\nfoo 5';
  run.click();
  assert.equal(status.textContent, '2. sor: Nem tudom, mit jelent: foo.');
  assert.equal(status.classList.contains('error'), true);
  editor.value = 'fd 10';
  run.click();
  assert.equal(status.textContent, 'Kész!');
  assert.equal(status.classList.contains('error'), false);
});

test('the fractal tree from #8 draws on the page, its trunk first', async () => {
  const page = await openPage();
  page.layout();
  page.editor.value = 'tanuld fa :n\n  ha :n < 5 [állj]\n  e :n b 30 fa :n * 0.7\n  j 60 fa :n * 0.7\n  b 30 h :n\nvége\nfa 80';
  page.run.click();
  assert.equal(page.status.textContent, 'Kész!');
  const drawn = lines(page.canvas);
  assert.equal(drawn.length, 510);
  assert.deepEqual(drawn[0], [0, 0, 0, 80], 'the trunk goes straight up from home');
});

test('an unknown colour lists the valid colour names in the UI language, Hungarian', async () => {
  const { editor, run, status } = await openPage();
  editor.value = 'fd 10\ntsz "nincsilyen';
  run.click();
  assert.equal(status.textContent, `2. sor: Nem ismerem ezt a színt: nincsilyen. Válassz ezek közül: ${
    colors.map((color) => color.names.hu).join(', ')}.`);
  assert.equal(status.classList.contains('error'), true);
});

test('the output panel shows the printed lines of the last run', async () => {
  const { editor, run, output, status } = await openPage();
  assert.equal(output.textContent, '');
  editor.value = 'kiír 2 + 3 * 4\nlegyen "a 10 ki :a';
  run.click();
  assert.equal(output.textContent, '14\n10');
  assert.equal(status.textContent, 'Kész!');

  editor.value = 'print 1';
  run.click();
  assert.equal(output.textContent, '1', 'only the last run');

  editor.value = 'print 2\nprint 1 / 0';
  run.click();
  assert.equal(output.textContent, '2', 'a runtime error: what this run printed before it, nothing older');
  assert.match(status.textContent, /^2\. sor: /);

  editor.value = 'fd 10';
  run.click();
  assert.equal(output.textContent, '', 'a run that prints nothing clears the panel');
  assert.equal(status.textContent, 'Kész!');

  editor.value = 'print 3';
  run.click();

  editor.value = 'print 1\nprint (';
  run.click();
  assert.equal(output.textContent, '', 'a syntax error: nothing runs, nothing is printed');
});

test('the output panel is under the editor, keeps line breaks and scrolls', async () => {
  const editorPane = html.slice(html.indexOf('class="pane editor-pane"'), html.indexOf('class="pane canvas-pane"'));
  assert.ok(editorPane.indexOf('id="editor"') < editorPane.indexOf('id="output"'), 'under the editor');
  assert.match(editorPane, /<pre id="output"[^>]*><\/pre>/, 'empty until a program prints');
  assert.match(editorPane, /<div [^>]*id="output-label" data-i18n="outputLabel"><\/div>/, 'its label comes from i18n.js');
  const page = await openPage();
  assert.equal(page.document.querySelector('#output-label').textContent, 'Kiírás', 'a Hungarian label');
  assert.match(css, /#output \{[^}]*white-space: pre-wrap;[^}]*overflow-y: auto;/);
});

test('Ctrl+Enter runs the program once, with the focus in the editor or anywhere else', async () => {
  for (const where of ['editor', 'body', 'run']) {
    const page = await openPage();
    page.editor.value = 'fd 10';
    const event = page[where].dispatch('keydown', ctrlEnter);
    assert.equal(page.status.textContent, 'Kész!', where);
    assert.equal(event.defaultPrevented, true, where);
    const segments = strokes(page.canvas).filter(([n, , y]) => n === 'lineTo' && y === 10);
    assert.equal(segments.length, 1, `${where}: ran exactly once`);
  }
});

test('Enter alone and Meta+Enter behave as usual: only Ctrl+Enter or Cmd+Enter runs', async () => {
  const page = await openPage();
  const event = page.editor.dispatch('keydown', { key: 'Enter' });
  assert.equal(event.defaultPrevented, false);
  assert.notEqual(page.status.textContent, 'Kész!');
  page.body.dispatch('keydown', { key: 'Enter', metaKey: true });
  assert.equal(page.status.textContent, 'Kész!');
});

test('the page is Hungarian: language, Run button, shortcut hint and first status', async () => {
  assert.match(html, /<html lang="hu">/);
  // The texts come from i18n.js (see the language switch tests below); app.js puts them in.
  assert.match(html, /<button id="run"[^>]*><span data-i18n="run"><\/span> <kbd data-i18n="runShortcut"><\/kbd><\/button>/);
  const page = await openPage();
  assert.equal(page.document.documentElement.getAttribute('lang'), 'hu');
  assert.equal(page.run.textContent, 'Futtasd! Ctrl+Enter');
  assert.equal(page.run.querySelector('kbd').textContent, 'Ctrl+Enter');
  assert.equal(page.status.textContent, 'Írj egy programot, és nyomd meg a Futtasd! gombot.');
  assert.match(html, /<canvas id="canvas"><\/canvas>/);
  assert.match(html, /<script type="module" src="src\/app\.js"><\/script>/, 'relative path');
});

test('the page links the repository stylesheet that the layout tests read', () => {
  assert.equal(stylesheet, 'style.css', 'relative path to the file in the repository root');
  assert.match(css, /\.workspace \{/);
});

test('a long word in the status line wraps instead of widening the page', () => {
  assert.match(css, /\.status \{[^}]*overflow-wrap: anywhere;/);
  // A long message scrolls inside a bounded status line instead of squeezing the panes.
  assert.match(css, /\.status \{[^}]*max-height: \d+(\.\d+)?em;[^}]*overflow-y: auto;/);
  // The page grid's one column may shrink below its content's widest word.
  assert.match(css, /\nbody \{[^}]*grid-template-columns: minmax\(0, 1fr\);/);
});

test('the editor is on the left and the canvas on the right; on a narrow screen they stack', () => {
  const workspace = html.slice(html.indexOf('class="workspace"'));
  assert.ok(workspace.indexOf('id="editor"') < workspace.indexOf('id="canvas"'), 'editor first');
  assert.match(css, /\.workspace \{[^}]*display: grid;/, 'side by side needs a grid');
  assert.match(css, /\.workspace \{[^}]*grid-template-columns: minmax\(260px, 2fr\) 3fr;/);
  const narrow = css.slice(css.indexOf('@media (max-width: 720px)'));
  assert.ok(narrow.length > 0, 'a narrow-screen media query');
  assert.match(narrow, /\.workspace \{[^}]*grid-template-columns: 1fr;/, 'panes stack');
  // Stacked panes need a minimum height: the page grows and scrolls instead of overlapping.
  assert.match(narrow, /body \{[^}]*height: auto;[^}]*min-height: 100%;/);
  assert.match(narrow, /\.workspace \{[^}]*min-height: auto;/);
});

test('on a short landscape screen the drawing keeps room for the examples and the page scrolls', () => {
  // The examples reach 120 steps from the centre: the canvas needs at least 240 + a margin
  // in CSS px, plus the pane's two 2px borders, however much the toolbar wraps.
  const minimum = Number(css.match(/\.workspace \{[^}]*min-height: (\d+)px;/)?.[1]);
  assert.ok(minimum >= 264, `side by side, the panes are at least 264px tall, got ${minimum}`);
  // The body keeps its viewport height and its 1fr row may not shrink the workspace below
  // that minimum, so the page overflows and scrolls instead.
  assert.doesNotMatch(css.slice(0, css.indexOf('@media')), /\.workspace \{[^}]*min-height: 0;/);
  // Stacked, the drawing row's own minimum is larger still.
  const narrow = css.slice(css.indexOf('@media (max-width: 720px)'));
  const stacked = Number(narrow.match(/grid-template-rows: minmax\(\d+px, 1fr\) minmax\((\d+)px, 2fr\);/)?.[1]);
  assert.ok(stacked >= 264, `stacked, the drawing is at least 264px tall, got ${stacked}`);
});

test('on a narrow screen the file buttons wrap instead of pushing SVG off-screen', () => {
  // Five buttons in Hungarian are wider than a 375px phone: the row must break into lines.
  assert.match(css, /\.bar \{[^}]*flex-wrap: wrap;/, 'the header wraps');
  assert.match(css, /\.tools \{[^}]*flex-wrap: wrap;/, 'the header tools wrap');
  assert.match(css, /\.file-tools \{[^}]*display: flex;[^}]*flex-wrap: wrap;/, 'the file buttons wrap');
  assert.match(css, /\.file-tools \{[^}]*max-width: 100%;/, 'the file buttons stay within the screen');
});

// --- The language switch (#9) ---

const STORAGE_KEY = 'vibed-logo.language';
const BRAND = ['vibed-logo', '▲'];
const VISIBLE_ATTRIBUTES = ['title', 'aria-label', 'placeholder', 'alt'];
// Catalog keys whose string is the same word in both languages, on purpose. Every other key
// must differ between the languages, so an entry left untranslated is caught.
const SHARED_KEYS = ['editorLabel', 'runShortcut', 'png', 'svg'];
// The labels and hints a child sees or a screen reader announces, written out per language
// (not read from the catalog), so a wrong catalog entry or a lost marking both fail.
const LABELS = {
  hu: { editor: 'Program', output: 'Kiírás', canvas: 'Rajzlap', languageSwitch: 'Nyelv', runHint: 'Futtatás: Ctrl+Enter' },
  en: { editor: 'Program', output: 'Output', canvas: 'Drawing', languageSwitch: 'Language', runHint: 'Run: Ctrl+Enter' },
};
const languageButton = (page, lang) => page.document.querySelector(`[data-lang="${lang}"]`);
const isLanguageButton = (element) => element.hasAttribute('data-lang') || element.parentNode?.hasAttribute?.('data-lang');

// Every string a person sees or hears on the page: the window title, the text and the
// labelling attributes of every element. Language buttons are listed apart: each one names
// its own language in that language, whatever the UI language is.
function visibleStrings(page) {
  const texts = [page.document.title];
  const buttons = [];
  for (const element of page.body.descendants()) {
    const into = isLanguageButton(element) ? buttons : texts;
    for (const child of element.childNodes) if (typeof child === 'string' && child.trim()) into.push(child.trim());
    for (const name of VISIBLE_ATTRIBUTES) if (element.hasAttribute(name)) into.push(element.getAttribute(name));
  }
  return { texts, buttons };
}

// Asserts that the page shows everything in lang: every marked element has its string, and
// no visible string is one that only the other language has.
function assertPageIn(page, lang) {
  const other = languages.find((l) => l !== lang);
  assert.equal(page.document.documentElement.getAttribute('lang'), lang);
  assert.equal(page.document.title, strings[lang].title);
  const marked = page.document.querySelectorAll('[data-i18n]');
  assert.ok(marked.length >= 4, 'the page marks its texts');
  for (const element of marked) {
    assert.equal(element.textContent, translate(lang, element.getAttribute('data-i18n')), element.getAttribute('data-i18n'));
  }
  for (const element of page.body.descendants()) {
    for (const [name, key] of element.attributes) {
      if (name.startsWith('data-i18n-')) assert.equal(element.getAttribute(name.slice('data-i18n-'.length)), translate(lang, key), key);
    }
  }
  const { texts, buttons } = visibleStrings(page);
  const own = new Set([...BRAND, ...Object.values(strings[lang]).filter((v) => typeof v === 'string')]);
  for (const text of texts) {
    if (text === page.status.textContent || text === page.output.textContent) continue;
    assert.ok(own.has(text), `"${text}" comes from the ${lang} strings`);
  }
  for (const [key, value] of Object.entries(strings[other])) {
    if (typeof value === 'string' && !SHARED_KEYS.includes(key)) {
      assert.ok(!texts.includes(value), `no ${other} "${value}" left on the ${lang} page`);
    }
  }
  assertLabelsIn(page, lang);
  assert.deepEqual(buttons.sort(), languages.flatMap((l) => [strings[l].languageCode, strings[l].languageName]).sort());
  for (const l of languages) {
    assert.equal(languageButton(page, l).getAttribute('aria-pressed'), String(l === lang), `${l} button pressed`);
  }
}

// Asserts that each label and hint sits on its intended element, with its text in lang.
function assertLabelsIn(page, lang) {
  const expected = LABELS[lang];
  const editorLabel = page.document.querySelectorAll('label').filter((label) => label.getAttribute('for') === 'editor');
  assert.equal(editorLabel.length, 1, 'the editor has a label');
  assert.equal(editorLabel[0].textContent, expected.editor, 'editor label');
  assert.equal(page.output.getAttribute('aria-labelledby'), 'output-label', 'the output is labelled');
  assert.equal(page.document.querySelector('#output-label').textContent, expected.output, 'output label');
  assert.equal(page.canvas.parentNode.getAttribute('aria-label'), expected.canvas, 'drawing label');
  const group = languageButton(page, 'hu').parentNode;
  assert.equal(languageButton(page, 'en').parentNode, group, 'the language buttons share a group');
  assert.equal(group.getAttribute('role'), 'group');
  assert.equal(group.getAttribute('aria-label'), expected.languageSwitch, 'language switch label');
  assert.equal(page.run.getAttribute('title'), expected.runHint, 'Run tooltip');
}

test('only the shared keys have the same string in both languages', () => {
  for (const key of Object.keys(strings.hu)) {
    if (typeof strings.hu[key] !== 'string') continue;
    if (SHARED_KEYS.includes(key)) assert.equal(strings.en[key], strings.hu[key], key);
    else assert.notEqual(strings.en[key], strings.hu[key], `${key} is translated`);
  }
});

test('index.html has no UI text: only the name, and keys into i18n.js where strings go', () => {
  const page = fakeDocument();
  const { texts, buttons } = visibleStrings(page);
  assert.deepEqual(texts.filter((text) => text !== page.document.title).sort(), [...BRAND].sort());
  assert.deepEqual(buttons, []);
  assert.deepEqual(languages.map((l) => Boolean(languageButton(page, l))), [true, true], 'a button for each language');
  assert.ok(page.document.querySelector('header').querySelectorAll('[data-lang]').length === 2, 'in the header');
  for (const element of page.document.querySelectorAll('[data-i18n]')) {
    assert.ok(element.getAttribute('data-i18n') in strings.hu, element.getAttribute('data-i18n'));
  }
});

test('the page starts in Hungarian: every string from i18n.js, HU pressed', async () => {
  const page = await openPage();
  assertPageIn(page, 'hu');
  assert.equal(page.status.textContent, strings.hu.statusStart);
  assert.equal(page.run.textContent, 'Futtasd! Ctrl+Enter');
  assert.equal(page.storage.getItem(STORAGE_KEY), null, 'nothing stored until the child switches');
});

test('EN switches every visible string to English, the status line too, and HU switches back', async () => {
  const page = await openPage();
  languageButton(page, 'en').click();
  assertPageIn(page, 'en');
  assert.equal(page.status.textContent, strings.en.statusStart);
  assert.equal(page.run.textContent, 'Run! Ctrl+Enter');
  assert.equal(page.storage.getItem(STORAGE_KEY), 'en');

  page.editor.value = 'fd 10';
  page.run.click();
  assert.equal(page.status.textContent, 'Done!');
  languageButton(page, 'hu').click();
  assertPageIn(page, 'hu');
  assert.equal(page.status.textContent, 'Kész!', 'the last result, said again in Hungarian');
  assert.equal(page.storage.getItem(STORAGE_KEY), 'hu');

  page.editor.value = 'fd 10\ntsz "nincsilyen';
  page.run.click();
  const names = (lang) => colors.map((color) => color.names[lang]).join(', ');
  assert.equal(page.status.textContent, `2. sor: Nem ismerem ezt a színt: nincsilyen. Válassz ezek közül: ${names('hu')}.`);
  const drawCalls = page.canvas.ctx.calls.length;
  languageButton(page, 'en').click();
  assert.equal(page.status.textContent, `Line 2: I don't know the colour nincsilyen. Try one of these: ${names('en')}.`,
    'the error, in English with colour names in English');
  assert.equal(page.status.classList.contains('error'), true);
  assert.equal(page.canvas.ctx.calls.length, drawCalls, 'switching does not run or draw the program again');
  assert.equal(page.editor.value, 'fd 10\ntsz "nincsilyen', 'nor touch the program');
});

test('the language survives a reload; the editor then starts with the example in that language', async () => {
  const storage = fakeStorage();
  const first = await openPage({ storage });
  languageButton(first, 'en').click();

  const page = await openPage({ storage });
  assertPageIn(page, 'en');
  assert.equal(page.status.textContent, strings.en.statusStart);
  assert.equal(page.editor.value, commands.find((command) => command.id === 'forward').example.en);
  page.editor.value = 'fd 10\nfoo 5';
  page.run.click();
  assert.equal(page.status.textContent, "Line 2: I don't know how to foo.");
});

test('an unknown stored language or a blocked localStorage falls back to Hungarian', async () => {
  for (const storage of [fakeStorage({ [STORAGE_KEY]: 'de' }), fakeStorage({ [STORAGE_KEY]: 'EN ' }), 'blocked']) {
    const page = await openPage({ storage });
    assertPageIn(page, 'hu');
    languageButton(page, 'en').click();
    assertPageIn(page, 'en');
  }
  const full = fakeStorage();
  full.setItem = () => { throw new Error('QuotaExceededError'); };
  const page = await openPage({ storage: full });
  languageButton(page, 'en').click();
  assertPageIn(page, 'en');
});

test('both keyword sets run the same whatever the UI language', async () => {
  const page = await openPage();
  page.layout();
  const drawn = {};
  for (const lang of languages) {
    languageButton(page, lang).click();
    for (const program of ['ism 4 [e 50 j 90] kiír 7', 'repeat 4 [fd 50 rt 90] print 7']) {
      page.editor.value = program;
      page.run.click();
      assert.equal(page.status.textContent, strings[lang].statusDone);
      assert.equal(page.output.textContent, '7');
      drawn[`${lang} ${program}`] = lines(page.canvas);
    }
  }
  const [first, ...rest] = Object.values(drawn);
  assert.equal(first.length, 4);
  for (const other of rest) assert.deepEqual(other, first);
});

test('the language switch is styled: the current language stands out', () => {
  assert.match(css, /\.lang-switch \{[^}]*display: inline-flex;/);
  assert.match(css, /\.lang-switch button\[aria-pressed="true"\] \{[^}]*background: var\(--accent\);/);
});

// The text the editor has selected.
const selected = (editor) => editor.value.slice(editor.selectionStart, editor.selectionEnd);

test('clicking the error selects its line in the editor', async () => {
  const page = await openPage();
  const { editor, run, status, document } = page;
  editor.value = 'fd 10\nrt 90\nfdd 20\nfd 5';
  run.click();
  assert.equal(status.textContent, '3. sor: Nem tudom, mit jelent: fdd. Erre gondoltál: fd?');
  status.click();
  assert.equal(selected(editor), 'fdd 20');
  assert.equal(editor.selectionStart, 'fd 10\nrt 90\n'.length);
  assert.equal(document.activeElement, editor, 'the editor has the focus, so the selection shows');

  for (const [program, line] of [
    ['foo', 'foo'],
    ['fd 10\n\nfd [10', 'fd [10'],
    ['fd 10\r\nfd 20\r\nsetpc "nocolor\r\nfd 5', 'setpc "nocolor'],
    ['to sq\n  fd 10\n  fdd 10\nend\nsq', '  fdd 10'],
    ['fd 10\nrepeat 2 [\n  fd 10\n  rt 1e400\n]', '  rt 1e400'],
  ]) {
    editor.value = program;
    run.click();
    editor.setSelectionRange(0, 0);
    status.click();
    assert.equal(selected(editor), line, program);
  }
});

test('the error can be chosen with the keyboard, and tells how it can be clicked', async () => {
  const page = await openPage();
  const { editor, run, status } = page;
  assert.equal(status.hasAttribute('tabindex'), false, 'no error, nothing to choose');
  editor.value = 'fd 10\nfoo';
  run.click();
  assert.equal(status.getAttribute('tabindex'), '0');
  assert.equal(status.getAttribute('title'), strings.hu.statusErrorHint);
  assert.match(css, /\.status\.error \{[^}]*cursor: pointer;/, 'the error looks clickable');
  status.dispatch('keydown', { key: 'Enter' });
  assert.equal(selected(editor), 'foo');
  languageButton(page, 'en').click();
  assert.equal(status.getAttribute('title'), strings.en.statusErrorHint);
  editor.value = 'fd 10';
  run.click();
  assert.equal(status.hasAttribute('tabindex'), false);
  assert.equal(status.hasAttribute('title'), false);
});

test('without an error, clicking the status line leaves the editor alone', async () => {
  const page = await openPage();
  const { editor, run, status, document } = page;
  editor.value = 'fd 10\nfd 20';
  page.status.click();
  run.click();
  editor.setSelectionRange(3, 5);
  status.click();
  assert.deepEqual([editor.selectionStart, editor.selectionEnd], [3, 5]);
  assert.equal(document.activeElement, undefined);
});

test('after the program changed, clicking the error selects the same line number, if it still exists', async () => {
  const { editor, run, status } = await openPage();
  editor.value = 'fd 10\nfd 20\nfoo';
  run.click();
  editor.value = 'fd 10\nbar\nbaz\nfd 1';
  status.click();
  assert.equal(selected(editor), 'baz');
  editor.value = 'fd 10';
  status.click();
  assert.deepEqual([editor.selectionStart, editor.selectionEnd], [5, 5], 'no third line: the cursor goes to the end');
});

// --- Autosave, Open and Save (#11) ---

const PROGRAM_KEY = 'vibed-logo.program';
const SQUARE = 'tanuld négyzet\n  ismételd 4 [előre 50 jobbra 90]\nvége\nnégyzet ; ő ű Ő Ű\n';
// The child types: the editor gets text and fires an input event.
const type = (page, text) => {
  page.editor.value = text;
  page.editor.dispatch('input');
};

test('the program is saved as the child types, after a short pause, and survives a reload', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const storage = fakeStorage();
  const writes = [];
  const setItem = storage.setItem;
  storage.setItem = (key, value) => {
    if (key === PROGRAM_KEY) writes.push(value);
    setItem(key, value);
  };
  const first = await openPage({ storage });
  type(first, 'tanuld');
  t.mock.timers.tick(100);
  type(first, SQUARE);
  t.mock.timers.tick(400);
  assert.deepEqual(writes, [], 'nothing at the first key press\'s deadline: the later key press restarted the pause');
  t.mock.timers.tick(100);
  assert.deepEqual(writes, [SQUARE], 'one write, once typing paused');
  t.mock.timers.tick(1000);
  assert.deepEqual(writes, [SQUARE], 'and no more');
  assert.equal(storage.getItem(PROGRAM_KEY), SQUARE);

  const page = await openPage({ storage });
  assert.equal(page.editor.value, SQUARE);
  page.run.click();
  assert.equal(page.status.textContent, 'Kész!');
  assert.equal(page.storage.getItem('vibed-logo.language'), null, 'the language is still only stored on a switch');
});

test('running, or leaving the page, saves what was typed at once', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const page = await openPage();
  type(page, 'fd 10');
  page.run.click();
  assert.equal(page.storage.getItem(PROGRAM_KEY), 'fd 10', 'Run saves');
  type(page, 'fd 20');
  page.document.dispatch('visibilitychange');
  assert.equal(page.storage.getItem(PROGRAM_KEY), 'fd 20', 'hiding the page (a reload, closing the tab) saves');
  t.mock.timers.tick(1000);
  assert.equal(page.storage.getItem(PROGRAM_KEY), 'fd 20');
});

test('without a working localStorage, typing, running and reloading still work', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const full = fakeStorage();
  full.setItem = () => { throw new Error('QuotaExceededError'); };
  for (const storage of ['blocked', full]) {
    const page = await openPage({ storage });
    type(page, 'fd 10\nfoo');
    t.mock.timers.tick(1000);
    page.run.click();
    page.document.dispatch('visibilitychange');
    assert.equal(page.status.textContent, '2. sor: Nem tudom, mit jelent: foo.');
    const again = await openPage({ storage });
    assert.equal(again.editor.value, commands.find((command) => command.id === 'forward').example.hu, 'the welcome program');
  }
});

// Plays a click on Save: returns the file the page hands to the browser to download.
function clickSave(page) {
  const link = page.document.querySelector('#download');
  let download = null;
  link.addEventListener('click', () => {
    download = { name: link.getAttribute('download'), blob: resolveObjectURL(link.getAttribute('href')) };
  });
  page.document.querySelector('#save').click();
  return download;
}

test('Save downloads the program as a UTF-8 .logo file', async () => {
  const page = await openPage();
  type(page, SQUARE);
  const download = clickSave(page);
  assert.equal(download.name, 'programom.logo');
  assert.match(download.blob.type, /^text\/plain;charset=utf-8$/i);
  assert.equal(await download.blob.text(), SQUARE);
  languageButton(page, 'en').click();
  assert.equal(clickSave(page).name, 'my-program.logo', 'the default name is in the UI language');
});

// Plays choosing file in the dialog that Open shows, and waits until the page has read it.
async function openFile(page, file) {
  const input = page.document.querySelector('#open-file');
  let dialogs = 0;
  input.addEventListener('click', () => { dialogs++; });
  page.document.querySelector('#open').click();
  assert.equal(dialogs, 1, 'Open shows the file dialog');
  input.files = [file];
  input.dispatch('change');
  for (let i = 0; i < 10; i++) await new Promise((resolve) => setImmediate(resolve));
}

test('Open loads a .logo or .txt file into the editor, keeps it, and Save reuses its name', async () => {
  const storage = fakeStorage();
  const page = await openPage({ storage });
  await openFile(page, new File([SQUARE], 'négyzet.logo'));
  assert.equal(page.editor.value, SQUARE);
  assert.equal(storage.getItem(PROGRAM_KEY), SQUARE, 'kept at once');
  const download = clickSave(page);
  assert.equal(download.name, 'négyzet.logo');
  assert.equal(await download.blob.text(), SQUARE);

  await openFile(page, new File(['előre 10\r\njobbra 90\r\n'], 'Jegyzet.TXT'));
  assert.equal(page.editor.value, 'előre 10\r\njobbra 90\r\n');
  assert.equal(clickSave(page).name, 'Jegyzet.logo');
  page.run.click();
  assert.equal(page.status.textContent, 'Kész!');

  const again = await openPage({ storage });
  assert.equal(again.editor.value, 'előre 10\r\njobbra 90\r\n', 'the opened program survives a reload');
});

test('Open refuses other files: the program stays, and the status line says why', async () => {
  const page = await openPage();
  type(page, 'fd 10\nfoo');
  page.run.click();
  await openFile(page, new File(['not a program'], 'kép.png'));
  assert.equal(page.editor.value, 'fd 10\nfoo');
  assert.equal(page.status.textContent, 'Ezt a fájlt nem tudom megnyitni: kép.png. Válassz egy .logo vagy .txt fájlt.');
  assert.equal(page.status.hasAttribute('tabindex'), false, 'not an error of the program to click');
  page.editor.setSelectionRange(0, 0);
  page.status.click();
  assert.equal(page.editor.selectionEnd, 0);
  languageButton(page, 'en').click();
  assert.equal(page.status.textContent, "I can't open kép.png. Choose a .logo or .txt file.");
  page.run.click();
  assert.equal(page.status.textContent, "Line 2: I don't know how to foo.");

  const unreadable = new File(['x'], 'elveszett.logo');
  unreadable.text = unreadable.arrayBuffer = () => Promise.reject(new Error('NotReadableError'));
  await openFile(page, unreadable);
  assert.equal(page.editor.value, 'fd 10\nfoo');
  assert.equal(page.status.textContent, "I can't open elveszett.logo. Choose a .logo or .txt file.");

  const stored = page.storage.getItem(PROGRAM_KEY);
  await openFile(page, new File([new Uint8Array([0x65, 0x6c, 0xf5, 0x72, 0x65])], 'latin2.txt'));
  assert.equal(page.editor.value, 'fd 10\nfoo', 'a file in an encoding we cannot read');
  assert.equal(page.storage.getItem(PROGRAM_KEY), stored, 'is not kept either');
  assert.equal(page.status.textContent, "I can't open latin2.txt. Choose a .logo or .txt file.");
});

// A file whose reading takes as long as the test likes: file.finish() ends it.
function slowFile(text, name) {
  const file = new File([text], name);
  let finish;
  const read = new Promise((resolve) => { finish = resolve; });
  file.text = () => read;
  file.arrayBuffer = async () => new TextEncoder().encode(await read).buffer;
  file.finish = async () => {
    finish(text);
    for (let i = 0; i < 10; i++) await new Promise((resolve) => setImmediate(resolve));
  };
  return file;
}

test('a slow file read does not overwrite what was typed after choosing the file', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const page = await openPage();
  const slow = slowFile(SQUARE, 'lassú.logo');
  await openFile(page, slow);
  type(page, 'fd 10');
  await slow.finish();
  assert.equal(page.editor.value, 'fd 10');
  t.mock.timers.tick(1000);
  assert.equal(page.storage.getItem(PROGRAM_KEY), 'fd 10');
  assert.equal(clickSave(page).name, 'programom.logo', 'the slow file\'s name is not taken either');
});

test('a slow file read does not replace a file chosen later that loaded first', async () => {
  const page = await openPage();
  const slow = slowFile(SQUARE, 'lassú.logo');
  await openFile(page, slow);
  await openFile(page, new File(['fd 20'], 'gyors.logo'));
  assert.equal(page.editor.value, 'fd 20');
  await slow.finish();
  assert.equal(page.editor.value, 'fd 20');
  assert.equal(page.storage.getItem(PROGRAM_KEY), 'fd 20');
  assert.equal(clickSave(page).name, 'gyors.logo');
});

test('Open and Save are buttons in the header, styled, with a hidden file input and download link', () => {
  const page = fakeDocument();
  const header = page.document.querySelector('header');
  for (const id of ['open', 'save']) {
    const button = header.querySelector(`#${id}`);
    assert.equal(button?.tagName, 'BUTTON', id);
    assert.equal(button.getAttribute('type'), 'button');
    assert.equal(button.getAttribute('data-i18n'), id);
    assert.equal(button.getAttribute('data-i18n-title'), `${id}Hint`);
  }
  assert.match(html, /<input id="open-file" type="file" accept="\.logo,\.txt" hidden>/);
  assert.match(html, /<a id="download" hidden><\/a>/);
  assert.match(css, /\.file-button \{[^}]*cursor: pointer;/);
  assert.match(css, /\.tools \{[^}]*flex-wrap: wrap;/, 'the header tools wrap on a narrow screen');
});

// --- Share a program as a link (#12) ---

// Plays a click on Share and waits until the clipboard has answered.
async function clickShare(page) {
  page.document.querySelector('#share').click();
  for (let i = 0; i < 10; i++) await new Promise((resolve) => setImmediate(resolve));
}

test('Share copies a link that opens the program in a fresh tab, instead of the kept one', async () => {
  const page = await openPage({ url: 'https://example.org/vibed-logo/' });
  type(page, SQUARE);
  await clickShare(page);
  assert.equal(page.clipboard.texts.length, 1, 'one link copied');
  const [link] = page.clipboard.texts;
  assert.match(link, /^https:\/\/example\.org\/vibed-logo\/#code=[A-Za-z0-9_-]+$/);
  assert.equal(page.status.textContent, 'A link a vágólapra került. Bárhová beillesztheted.');
  assert.equal(page.status.hasAttribute('tabindex'), false, 'not an error of the program to click');
  languageButton(page, 'en').click();
  assert.equal(page.status.textContent, 'Link copied. Paste it anywhere you like.');
  assert.deepEqual(page.address.replaced, [], 'the address of the sharing tab stays as it was');

  const storage = fakeStorage({ [PROGRAM_KEY]: 'fd 10' });
  const fresh = await openPage({ storage, url: link });
  assert.equal(fresh.editor.value, SQUARE);
  fresh.run.click();
  assert.equal(fresh.status.textContent, 'Kész!');
  assert.ok(strokes(fresh.canvas).length > 0, 'the square is drawn');
});

test('Share copies no link for an empty or blank program: the status line says why', async () => {
  for (const blank of ['', '  \n\t\n ']) {
    const page = await openPage({ url: 'https://example.org/vibed-logo/' });
    type(page, blank);
    await clickShare(page);
    assert.deepEqual(page.clipboard.texts, [], JSON.stringify(blank));
    assert.deepEqual(page.address.replaced, []);
    assert.equal(page.status.textContent, 'Nincs mit megosztani: a program üres. Írj be valamit, és próbáld újra.');
    languageButton(page, 'en').click();
    assert.equal(page.status.textContent, 'There is nothing to share: the program is empty. Type something and try again.');
  }
});

test('a program opened from a link is not kept until the child edits it; then the link leaves the address bar', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const storage = fakeStorage({ [PROGRAM_KEY]: 'fd 10' });
  const link = shareLink('https://example.org/vibed-logo/', SQUARE);
  const page = await openPage({ storage, url: link });
  page.run.click();
  page.document.dispatch('visibilitychange');
  languageButton(page, 'en').click();
  t.mock.timers.tick(1000);
  assert.equal(storage.getItem(PROGRAM_KEY), 'fd 10', 'running, switching language or leaving keeps the old program');
  assert.deepEqual(page.address.replaced, []);
  assert.equal((await openPage({ storage, url: link })).editor.value, SQUARE, 'a reload opens the link again');

  type(page, `${SQUARE}négyzet\n`);
  assert.deepEqual(page.address.replaced, ['https://example.org/vibed-logo/'], 'the first edit drops the link');
  t.mock.timers.tick(1000);
  assert.equal(storage.getItem(PROGRAM_KEY), `${SQUARE}négyzet\n`, 'and the edited program is kept');
  type(page, 'fd 20');
  assert.equal(page.address.replaced.length, 1, 'only once');
  page.document.dispatch('visibilitychange');
  const reloaded = await openPage({ storage, url: page.address.location.href });
  assert.equal(reloaded.editor.value, 'fd 20', 'so a reload shows the edited program, not the link\'s');
});

test('a file opened on a page from a link drops the link, so a reload shows the file', async () => {
  const storage = fakeStorage({ [PROGRAM_KEY]: 'fd 10' });
  const page = await openPage({ storage, url: shareLink('https://example.org/vibed-logo/', SQUARE) });
  await openFile(page, new File(['fd 20\n'], 'vonal.logo'));
  assert.equal(page.editor.value, 'fd 20\n');
  assert.equal(page.address.location.href, 'https://example.org/vibed-logo/', 'no #code= left');
  const reloaded = await openPage({ storage, url: page.address.location.href });
  assert.equal(reloaded.editor.value, 'fd 20\n', 'the opened file, not the link\'s program');
});

test('a malformed link is ignored: the kept program opens', async () => {
  const storage = fakeStorage({ [PROGRAM_KEY]: 'fd 10' });
  for (const hash of ['#code=@@@', '#code=Z', `#code=${Buffer.from([0xf5]).toString('base64url')}`, '#code=', '#top']) {
    const page = await openPage({ storage, url: `https://example.org/vibed-logo/${hash}` });
    assert.equal(page.editor.value, 'fd 10', hash);
    page.run.click();
    assert.equal(page.status.textContent, 'Kész!');
  }
});

test('a link longer than 8,000 characters is not copied: the status line suggests a file', async () => {
  const url = 'https://example.org/vibed-logo/';
  // The longest program whose link fits, and one more space.
  let fits = '';
  while (shareLink(url, `${fits}fd 10\n`).length <= MAX_LINK_LENGTH) fits += 'fd 10\n';
  while (shareLink(url, `${fits} `).length <= MAX_LINK_LENGTH) fits += ' ';
  assert.equal(MAX_LINK_LENGTH, 8000);

  const page = await openPage({ url });
  type(page, fits);
  await clickShare(page);
  assert.equal(page.clipboard.texts.length, 1);
  assert.ok(page.clipboard.texts[0].length <= 8000, 'a link of up to 8,000 characters is copied');

  type(page, `${fits} `);
  await clickShare(page);
  assert.equal(page.clipboard.texts.length, 1, 'a longer one is not');
  assert.equal(page.status.textContent, 'Ez a program túl hosszú egy linkhez. Mentsd el fájlba a Mentés gombbal, és azt oszd meg.');
  languageButton(page, 'en').click();
  assert.equal(page.status.textContent, 'This program is too long for a link. Save it to a file with Save and share that.');
  assert.deepEqual(page.address.replaced, []);
  page.run.click();
  assert.equal(page.status.textContent, 'Done!', 'the next run replaces the message');
});

test('when the clipboard refuses, the link is put in the address bar to copy from there', async () => {
  const page = await openPage({ url: 'https://example.org/vibed-logo/?x=1', clipboard: fakeClipboard({ failing: true }) });
  type(page, SQUARE);
  await clickShare(page);
  const link = shareLink('https://example.org/vibed-logo/?x=1', SQUARE);
  assert.deepEqual(page.address.replaced, [link]);
  assert.equal(page.status.textContent, 'Nem tudtam a vágólapra tenni a linket. Másold ki a címsorból.');
  assert.equal((await openPage({ url: link })).editor.value, SQUARE, 'that link opens the program');

  type(page, 'fd 10');
  assert.equal(page.address.location.href, 'https://example.org/vibed-logo/?x=1', 'an edit drops the link again');

  const without = await openPage({ clipboard: null });
  type(without, SQUARE);
  await clickShare(without);
  assert.equal(without.status.textContent, 'Nem tudtam a vágólapra tenni a linket. Másold ki a címsorból.', 'no clipboard at all');
});

test('a link followed in a tab that already shows the page opens its program too, after keeping what was typed', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const page = await openPage();
  type(page, 'fd 10');
  page.run.click();
  type(page, 'fd 20');
  page.followLink(shareLink('https://example.org/vibed-logo/', SQUARE));
  assert.equal(page.editor.value, SQUARE);
  assert.equal(page.storage.getItem(PROGRAM_KEY), 'fd 20', 'what was typed is kept, the link\'s program not yet');
  t.mock.timers.tick(1000);
  assert.equal(page.storage.getItem(PROGRAM_KEY), 'fd 20');

  page.followLink('https://example.org/vibed-logo/#code=@@@');
  assert.equal(page.editor.value, SQUARE, 'a malformed link changes nothing');
  type(page, 'fd 30');
  assert.equal(page.address.replaced.at(-1), 'https://example.org/vibed-logo/');
});

test('Share is a button next to Open and Save, styled like them', () => {
  const page = fakeDocument();
  const button = page.document.querySelector('header').querySelector('#share');
  assert.equal(button?.tagName, 'BUTTON');
  assert.equal(button.parentNode, page.document.querySelector('#save').parentNode);
  assert.equal(button.getAttribute('type'), 'button');
  assert.equal(button.getAttribute('class'), 'file-button');
  assert.equal(button.getAttribute('data-i18n'), 'share');
  assert.equal(button.getAttribute('data-i18n-title'), 'shareHint');
});

// --- Export the drawing as PNG and SVG (#13) ---

// Plays a click on the button with this id and waits until the page has handed a file to the
// browser to download: returns { name, blob }, or null when nothing was downloaded.
async function clickExport(page, id, { ratio } = {}) {
  const link = page.document.querySelector('#download');
  let download = null;
  link.addEventListener('click', () => {
    download = { name: link.getAttribute('download'), blob: resolveObjectURL(link.getAttribute('href')) };
  });
  globalThis.devicePixelRatio = ratio;
  try {
    page.document.querySelector(`#${id}`).click();
  } finally {
    delete globalThis.devicePixelRatio;
  }
  for (let i = 0; i < 10; i++) await new Promise((resolve) => setImmediate(resolve));
  return download;
}

test('PNG downloads the last drawing at the canvas size, on white, without the turtle', async () => {
  const page = await openPage();
  page.layout({ ratio: 2 });
  type(page, 'fd 50 rt 90');
  page.run.click();
  page.layout({ ratio: 2 });
  const shown = page.canvas.ctx.calls.length;
  type(page, 'fd 10 bk 30');

  const download = await clickExport(page, 'png', { ratio: 2 });
  assert.equal(download.name, 'programom.png');
  assert.equal(download.blob.type, 'image/png');
  const picture = page.document.created.at(-1);
  assert.equal(picture.tagName, 'CANVAS', 'drawn on a canvas of its own');
  assert.deepEqual([picture.width, picture.height], [800, 600], 'the pixels of the canvas on the screen');
  const { calls } = picture.ctx;
  assert.deepEqual(calls.find(([n]) => n === 'fillRect'), ['fillRect', 0, 0, 800, 600]);
  assert.ok(calls.some(([n, value]) => n === 'fillStyle=' && /^#fff(fff)?$/i.test(value)), 'white');
  assert.deepEqual(calls.filter(([n]) => n === 'lineTo'), [['lineTo', 0, 50]], 'the last run, not the edited program');
  assert.equal(calls.filter(([n]) => n === 'save').length, 0, 'no turtle');
  assert.equal(page.canvas.ctx.calls.length, shown, 'the drawing on the page stays as it is, turtle and all');

  languageButton(page, 'en').click();
  assert.equal((await clickExport(page, 'png')).name, 'my-program.png', 'named like Save names the program');
});

test('PNG downloads nothing while the canvas has no size', async () => {
  const page = await openPage();
  page.canvas.resize(0, 0);
  page.layout();
  assert.equal(await clickExport(page, 'png'), null);
});

test('SVG downloads the last drawing as toSVG writes it, named after the program', async () => {
  const page = await openPage();
  const empty = await clickExport(page, 'svg');
  assert.equal(empty.name, 'programom.svg');
  assert.equal(empty.blob.type, 'image/svg+xml');
  assert.equal(await empty.blob.text(), toSVG(run('')), 'before any run, an empty drawing');

  await openFile(page, new File(['setpc "piros repeat 4 [fd 100 rt 90]'], 'négyzet.logo'));
  page.run.click();
  type(page, 'fd 10');
  const square = await clickExport(page, 'svg');
  assert.equal(square.name, 'négyzet.svg');
  assert.equal(await square.blob.text(), toSVG(run('setpc "piros repeat 4 [fd 100 rt 90]')), 'the last run');
});

test('PNG and SVG are buttons next to Save and Share, styled like them', () => {
  const page = fakeDocument();
  for (const id of ['png', 'svg']) {
    const button = page.document.querySelector('header').querySelector(`#${id}`);
    assert.equal(button?.tagName, 'BUTTON', id);
    assert.equal(button.parentNode, page.document.querySelector('#share').parentNode);
    assert.equal(button.getAttribute('type'), 'button');
    assert.equal(button.getAttribute('class'), 'file-button');
    assert.equal(button.getAttribute('data-i18n'), id);
    assert.equal(button.getAttribute('data-i18n-title'), `${id}Hint`);
  }
});

// --- The command reference (#14) ---

const referenceButton = (page) => page.document.querySelector('#reference-button');
const referencePanel = (page) => page.document.querySelector('#reference');
const referenceEntry = (page, id) => referencePanel(page).querySelector(`[data-entry="${id}"]`);
const tryIt = (page, id) => referenceEntry(page, id).querySelector('button').click();
const GROUP_TITLES = {
  hu: ['Mozgás', 'Toll', 'Vezérlés', 'Változók', 'Eljárások', 'Egyéb'],
  en: ['Movement', 'Pen', 'Control', 'Variables', 'Procedures', 'Other'],
};

test('the Commands button opens the reference: every command and syntax form, by group, in Hungarian', async () => {
  const page = await openPage();
  const button = referenceButton(page);
  assert.ok(page.document.querySelector('header').querySelectorAll('#reference-button').length, 'in the header');
  assert.equal(button.textContent, 'Parancsok');
  assert.equal(button.getAttribute('aria-controls'), 'reference');
  assert.equal(button.getAttribute('aria-expanded'), 'false');
  assert.equal(referencePanel(page).hasAttribute('hidden'), true, 'closed at start');

  button.click();
  const panel = referencePanel(page);
  assert.equal(panel.hasAttribute('hidden'), false);
  assert.equal(button.getAttribute('aria-expanded'), 'true');
  assert.equal(page.document.querySelector('#reference-title').textContent, 'Parancsok');
  const sections = panel.querySelectorAll('[data-group]');
  assert.deepEqual(sections.map((s) => s.getAttribute('data-group')), groups);
  assert.deepEqual(sections.map((s) => s.querySelector('h3').textContent), GROUP_TITLES.hu);
  const listed = panel.querySelectorAll('[data-entry]').map((e) => e.getAttribute('data-entry'));
  assert.deepEqual(listed.sort(), [...commands, ...syntax].map((e) => e.id).sort(), 'every entry, once');

  const forward = referenceEntry(page, 'forward');
  assert.equal(forward.parentNode.getAttribute('data-group'), 'movement');
  assert.equal(forward.querySelector('h4').textContent, 'előre, e');
  const text = forward.textContent;
  for (const part of ['Angolul: forward, fd', 'Bemenete: távolság', commands[0].doc.hu, 'előre 100', 'Próbáld ki!']) {
    assert.ok(text.includes(part), `the forward entry shows ${part}`);
  }
  assert.ok(referenceEntry(page, 'repeat').textContent.includes('Bemenetei: szám, utasítások'));
  assert.ok(!referenceEntry(page, 'arithmetic').textContent.includes('Angolul'), 'no other names when they are the same');
  assert.equal(page.document.activeElement, page.document.querySelector('#reference-close'), 'the focus goes to the panel');

  page.document.querySelector('#reference-close').click();
  assert.equal(panel.hasAttribute('hidden'), true, 'Close closes it');
  assert.equal(button.getAttribute('aria-expanded'), 'false');
  assert.equal(page.document.activeElement, button, 'the focus goes back to the button');
  button.click();
  assert.equal(panel.hasAttribute('hidden'), false);
  button.click();
  assert.equal(panel.hasAttribute('hidden'), true, 'the button toggles it');
});

test('Try it puts the example into the editor and runs it, without keeping it over the child\'s program', async () => {
  const page = await openPage({ storage: fakeStorage({ [PROGRAM_KEY]: 'fd 10' }) });
  page.layout();
  type(page, 'fd 20');
  referenceButton(page).click();
  tryIt(page, 'forward');
  assert.equal(page.editor.value, 'előre 100');
  assert.equal(page.status.textContent, 'Kész!');
  assert.deepEqual(lines(page.canvas), [[0, 0, 0, 100]]);
  assert.equal(page.storage.getItem(PROGRAM_KEY), 'fd 20', 'what the child typed is kept, not the example');
  assert.equal(referencePanel(page).hasAttribute('hidden'), false, 'the reference stays open for the next example');

  tryIt(page, 'print');
  assert.equal(page.output.textContent, '14');
  tryIt(page, 'parentheses');
  assert.equal(page.output.textContent, '20');
  assert.equal(page.storage.getItem(PROGRAM_KEY), 'fd 20');
  await new Promise((resolve) => setTimeout(resolve, 600));
  assert.equal(page.storage.getItem(PROGRAM_KEY), 'fd 20', 'no pending save writes the example later');

  type(page, 'előre 100 jobbra 90');
  page.run.click();
  assert.equal(page.storage.getItem(PROGRAM_KEY), 'előre 100 jobbra 90', 'an edit keeps it as usual');
});

test('every example in the reference runs from the page without errors, in both languages', async () => {
  const page = await openPage();
  referenceButton(page).click();
  for (const lang of languages) {
    languageButton(page, lang).click();
    for (const entry of [...commands, ...syntax]) {
      tryIt(page, entry.id);
      assert.equal(page.editor.value, entry.example[lang]);
      assert.equal(page.status.classList.contains('error'), false, `${entry.id} ${lang}: ${page.status.textContent}`);
    }
  }
});

test('the reference follows the language switch, open or closed', async () => {
  const page = await openPage();
  referenceButton(page).click();
  languageButton(page, 'en').click();
  assert.equal(referenceButton(page).textContent, 'Commands');
  const sections = referencePanel(page).querySelectorAll('[data-group]');
  assert.deepEqual(sections.map((s) => s.querySelector('h3').textContent), GROUP_TITLES.en);
  const forward = referenceEntry(page, 'forward');
  assert.equal(forward.querySelector('h4').textContent, 'forward, fd');
  for (const part of ['In Hungarian: előre, e', 'Input: distance', commands[0].doc.en, 'forward 100', 'Try it!']) {
    assert.ok(forward.textContent.includes(part), `the forward entry shows ${part}`);
  }
  assert.equal(referencePanel(page).querySelectorAll('[data-entry="forward"]').length, 1, 'drawn again, not added');
  tryIt(page, 'forward');
  assert.equal(page.editor.value, 'forward 100');

  page.document.querySelector('#reference-close').click();
  languageButton(page, 'hu').click();
  referenceButton(page).click();
  assert.equal(referenceEntry(page, 'forward').querySelector('h4').textContent, 'előre, e');
});

test('clicking an error closes the reference so the selected line shows', async () => {
  const page = await openPage();
  type(page, 'fd 10\nfoo');
  page.run.click();
  referenceButton(page).click();
  page.status.click();
  assert.equal(referencePanel(page).hasAttribute('hidden'), true);
  assert.equal(page.document.activeElement, page.editor);
});

const isInside = (node, ancestor) => {
  for (let n = node; n; n = n.parentNode) if (n === ancestor) return true;
  return false;
};

test('the reference covers the editor but not the output, next to the drawing, and is hidden when closed', () => {
  const page = fakeDocument();
  const button = page.document.querySelector('#reference-button');
  assert.equal(button.getAttribute('type'), 'button');
  assert.equal(button.getAttribute('class'), 'file-button');
  assert.equal(button.getAttribute('data-i18n'), 'reference');
  assert.equal(button.getAttribute('data-i18n-title'), 'referenceHint');
  const panel = page.document.querySelector('#reference');
  const area = page.document.querySelector('[class="editor-area"]');
  assert.equal(panel.parentNode, area, 'over the editor');
  assert.equal(area.parentNode, page.document.querySelector('[class="pane editor-pane"]'));
  assert.ok(isInside(page.document.querySelector('#editor'), area));
  assert.ok(!isInside(page.document.querySelector('#output'), area), 'the printed output stays visible');
  assert.equal(panel.getAttribute('aria-labelledby'), 'reference-title');
  assert.match(css, /\.reference\[hidden\] \{[^}]*display: none;/);
  // Out of grid track sizing: the panel's content never makes the editor's row taller.
  assert.match(css, /\.editor-area \{[^}]*position: relative;[^}]*flex: 1;[^}]*min-height: 0;/);
  assert.match(css, /\.reference \{[^}]*position: absolute;[^}]*inset: 0;/);
  assert.match(css, /\.reference-list \{[^}]*flex: 1;[^}]*min-height: 0;[^}]*overflow-y: auto;/, 'the list scrolls on its own');
  assert.doesNotMatch(css, /grid-row/, 'no pane is placed by hand over another');
});

test('the covered editor is inert while the reference is open, and interactive again after closing', async () => {
  const page = await openPage();
  referenceButton(page).click();
  assert.equal(page.editor.hasAttribute('inert'), true, 'out of the tab order');
  page.document.querySelector('#reference-close').click();
  assert.equal(page.editor.hasAttribute('inert'), false);
  type(page, 'fd 10\nfoo');
  page.run.click();
  referenceButton(page).click();
  assert.equal(page.editor.hasAttribute('inert'), true);
  page.status.click();
  assert.equal(page.editor.hasAttribute('inert'), false, 'clicking an error closes it too');
  assert.equal(page.document.activeElement, page.editor);
});

test('Try it on print shows the printed line while the reference is open', async () => {
  const page = await openPage();
  referenceButton(page).click();
  tryIt(page, 'print');
  assert.equal(page.output.textContent, '14');
  assert.ok(!isInside(page.output, referencePanel(page).parentNode), 'not under the panel');
});

const backButton = (page) => page.document.querySelector('#back-to-program');

test('after Try it, Back to my program puts the child\'s program back, even with storage blocked', async () => {
  const page = await openPage({ storage: 'blocked' });
  const back = backButton(page);
  assert.ok(isInside(back, page.document.querySelector('header')), 'in the header, open or closed');
  assert.equal(back.getAttribute('class'), 'file-button');
  assert.equal(back.getAttribute('data-i18n'), 'backToProgram');
  assert.equal(back.textContent, 'Vissza a programomhoz');
  assert.equal(back.hasAttribute('hidden'), true, 'nothing to go back to');
  type(page, 'fd 20');
  referenceButton(page).click();
  tryIt(page, 'forward');
  assert.equal(back.hasAttribute('hidden'), false);
  tryIt(page, 'print');
  page.document.querySelector('#reference-close').click();
  assert.equal(page.editor.value, commands.find((c) => c.id === 'print').example.hu);
  assert.equal(back.hasAttribute('hidden'), false, 'still there after closing');
  languageButton(page, 'en').click();
  assert.equal(back.textContent, 'Back to my program');

  referenceButton(page).click();
  back.click();
  assert.equal(page.editor.value, 'fd 20', 'the program from before the first Try it');
  assert.equal(back.hasAttribute('hidden'), true);
  assert.equal(referencePanel(page).hasAttribute('hidden'), true, 'the reference closes so the program shows');
  assert.equal(page.document.activeElement, page.editor);
});

test('editing an example makes it the program: there is nothing to go back to', async () => {
  const page = await openPage({ storage: fakeStorage({ [PROGRAM_KEY]: 'fd 10' }) });
  referenceButton(page).click();
  tryIt(page, 'forward');
  page.document.querySelector('#reference-close').click();
  type(page, 'előre 50');
  assert.equal(backButton(page).hasAttribute('hidden'), true);
  referenceButton(page).click();
  tryIt(page, 'back');
  backButton(page).click();
  assert.equal(page.editor.value, 'előre 50');
});

test('Back to my program puts the address back too, so a reload after sharing an example shows the child\'s program', async () => {
  const base = 'https://example.org/vibed-logo/';
  const failing = fakeClipboard({ failing: true });
  const fromLink = shareLink(base, SQUARE);
  for (const [url, typed, expected] of [[base, 'fd 20', 'fd 20'], [fromLink, null, SQUARE]]) {
    const storage = fakeStorage({ [PROGRAM_KEY]: 'fd 10' });
    const page = await openPage({ storage, url, clipboard: failing });
    if (typed !== null) type(page, typed);
    referenceButton(page).click();
    tryIt(page, 'forward');
    await clickShare(page);
    assert.equal(page.address.location.href, shareLink(base, page.editor.value), 'the example\'s link to copy');
    assert.equal(page.status.textContent, strings.hu.shareNotCopied);
    backButton(page).click();
    assert.equal(page.status.textContent, strings.hu.statusStart, 'no notice about the example\'s link');
    assert.equal(page.editor.value, expected);
    assert.equal(page.address.location.href, url, 'the address from before the first Try it');
    page.document.dispatch('visibilitychange');
    const reloaded = await openPage({ storage, url: page.address.location.href });
    assert.equal(reloaded.editor.value, expected, `a reload shows the child's program (${url})`);
  }
  const page = await openPage({ storage: fakeStorage({ [PROGRAM_KEY]: 'fd 10' }), url: fromLink });
  referenceButton(page).click();
  tryIt(page, 'forward');
  backButton(page).click();
  type(page, 'fd 30');
  assert.equal(page.address.location.href, base, 'the program is from the link again: an edit drops it');
});

// --- The example gallery (#15) ---

const galleryButton = (page) => page.document.querySelector('#gallery-button');
const galleryMenu = (page) => page.document.querySelector('#gallery');
const galleryItems = (page) => galleryMenu(page).querySelectorAll('[data-example]');
const chooseExample = (page, id) => galleryMenu(page).querySelector(`[data-example="${id}"]`).click();

test('Examples opens a menu of the gallery, titled in Hungarian; choosing one puts it into the editor and runs it', async () => {
  const page = await openPage({ storage: fakeStorage({ [PROGRAM_KEY]: 'fd 10' }) });
  page.layout();
  type(page, 'fd 20');
  const button = galleryButton(page);
  assert.equal(button.textContent, 'Példák');
  assert.equal(button.getAttribute('aria-controls'), 'gallery');
  assert.equal(button.getAttribute('aria-expanded'), 'false');
  assert.equal(galleryMenu(page).hasAttribute('hidden'), true, 'closed at start');

  button.click();
  assert.equal(galleryMenu(page).hasAttribute('hidden'), false);
  assert.equal(button.getAttribute('aria-expanded'), 'true');
  assert.deepEqual(galleryItems(page).map((item) => item.textContent), examples.map((example) => example.title.hu));
  assert.deepEqual(galleryItems(page).map((item) => item.tagName), examples.map(() => 'BUTTON'));

  chooseExample(page, 'star');
  const star = examples.find((example) => example.id === 'star');
  assert.equal(page.editor.value, star.code.hu);
  assert.equal(page.status.textContent, 'Kész!');
  assert.equal(lines(page.canvas).length, run(star.code.hu).segments.length, 'the star is drawn');
  assert.equal(galleryMenu(page).hasAttribute('hidden'), true, 'the menu closes');
  assert.equal(button.getAttribute('aria-expanded'), 'false');
  assert.equal(galleryItems(page).length, 0, 'emptied while closed');
  assert.equal(page.document.activeElement, page.editor, 'ready to change it');
  assert.deepEqual([page.editor.selectionStart, page.editor.selectionEnd], [0, 0], 'at its first line, which says what it draws');
  assert.equal(page.storage.getItem(PROGRAM_KEY), 'fd 20', 'what the child typed is kept, not the example');
});

test('every gallery example runs from the page without errors, in the UI language', async () => {
  const page = await openPage();
  for (const lang of languages) {
    languageButton(page, lang).click();
    for (const example of examples) {
      galleryButton(page).click();
      chooseExample(page, example.id);
      assert.equal(page.editor.value, example.code[lang]);
      assert.equal(page.status.textContent, strings[lang].statusDone, `${example.id} ${lang}`);
    }
  }
});

test('the gallery follows the language switch; the switch closes an open menu', async () => {
  const page = await openPage();
  galleryButton(page).click();
  languageButton(page, 'en').click();
  assert.equal(galleryMenu(page).hasAttribute('hidden'), true, 'a click outside the menu');
  assert.equal(galleryButton(page).textContent, 'Examples');
  assert.equal(galleryButton(page).getAttribute('title'), 'Ready-made drawings to run and change');
  galleryButton(page).click();
  assert.deepEqual(galleryItems(page).map((item) => item.textContent), examples.map((example) => example.title.en));
  galleryButton(page).click();
  assert.equal(galleryMenu(page).hasAttribute('hidden'), true, 'the button toggles it');
  assert.equal(galleryItems(page).length, 0);
  languageButton(page, 'hu').click();
  assertPageIn(page, 'hu');
});

test('after a gallery example, Back to my program puts the child\'s program back; the reference closes so the example shows', async () => {
  const page = await openPage({ storage: 'blocked' });
  type(page, 'fd 20');
  referenceButton(page).click();
  galleryButton(page).click();
  chooseExample(page, 'square');
  assert.equal(referencePanel(page).hasAttribute('hidden'), true, 'the example is not hidden under the reference');
  assert.equal(page.editor.hasAttribute('inert'), false);
  assert.equal(backButton(page).hasAttribute('hidden'), false);
  galleryButton(page).click();
  chooseExample(page, 'tree');
  backButton(page).click();
  assert.equal(page.editor.value, 'fd 20', 'the program from before the first example');

  galleryButton(page).click();
  chooseExample(page, 'flower');
  type(page, 'előre 50');
  assert.equal(backButton(page).hasAttribute('hidden'), true, 'an edited example is the program');
});

test('the gallery menu closes on Escape or a click elsewhere, leaving the program alone', async () => {
  const page = await openPage();
  const program = page.editor.value;
  galleryButton(page).click();
  page.document.dispatch('keydown', { key: 'Escape' });
  assert.equal(galleryMenu(page).hasAttribute('hidden'), true, 'Escape closes it');
  assert.equal(page.document.activeElement, galleryButton(page), 'the focus goes back to the button');

  galleryButton(page).click();
  galleryMenu(page).click();
  assert.equal(galleryMenu(page).hasAttribute('hidden'), false, 'a click inside keeps it open');
  page.run.click();
  assert.equal(galleryMenu(page).hasAttribute('hidden'), true, 'a click elsewhere closes it');
  assert.equal(galleryButton(page).getAttribute('aria-expanded'), 'false');
  assert.equal(page.editor.value, program);
  assert.equal(backButton(page).hasAttribute('hidden'), true, 'nothing to go back to');
});

test('Examples is a button in the header, styled like the others, whose menu drops down over the page', () => {
  const page = fakeDocument();
  const button = page.document.querySelector('header').querySelector('#gallery-button');
  assert.equal(button?.tagName, 'BUTTON');
  assert.equal(button.getAttribute('type'), 'button');
  assert.equal(button.getAttribute('class'), 'file-button');
  assert.equal(button.getAttribute('data-i18n'), 'gallery');
  assert.equal(button.getAttribute('data-i18n-title'), 'galleryHint');
  const menu = page.document.querySelector('#gallery');
  assert.equal(menu.tagName, 'UL');
  assert.equal(menu.parentNode, button.parentNode, 'right under the button');
  assert.equal(menu.hasAttribute('hidden'), true);
  assert.match(css, /\.gallery-menu \{[^}]*position: relative;/);
  assert.match(css, /\.gallery \{[^}]*position: absolute;[^}]*z-index: \d+;/, 'over the editor and the drawing');
  assert.match(css, /\.gallery\[hidden\] \{[^}]*display: none;/);
});

// --- The animation (#16) ---

const speedButton = (page, speed) => page.document.querySelector(`[data-speed="${speed}"]`);
// The heading of the latest turtle, in degrees, from the canvas rotation (minus the heading).
const turtleHeading = (canvas) => (-lastFrame(canvas).find(([n]) => n === 'rotate')[1] * 180) / Math.PI + 0;
// Plays animation frames at fps from start (ms) until the replay ends, at most limit of them, and
// fails if the replay is still waiting for a frame then. Returns the lines drawn in each frame.
function playToEnd(page, { start = 0, fps = 60, limit = 100 } = {}) {
  const seen = [];
  for (let frame = 0; frame < limit && page.frames.waiting() > 0; frame++) {
    page.frames.frame(start + (frame * 1000) / fps);
    seen.push(lines(page.canvas));
  }
  assert.equal(page.frames.waiting(), 0, `the replay ends within ${limit} frames and leaves none queued`);
  return seen;
}

test('at slow speed, Run replays the drawing state by state, five a second, then shows the result', async () => {
  const page = await openPage();
  page.layout();
  speedButton(page, 'slow').click();
  page.editor.value = 'fd 10 rt 90 fd 10';
  page.run.click();
  assert.deepEqual(lines(page.canvas), [], 'the turtle starts at home on an empty drawing');
  assert.deepEqual(turtleAt(page.canvas), [0, 0]);
  assert.equal(page.status.textContent, 'Rajzol a teknős…');

  page.frames.frame(1000);
  page.frames.frame(1199);
  assert.deepEqual(lines(page.canvas), [], 'the first state comes 200 ms after the first frame');
  page.frames.frame(1200);
  assert.deepEqual(lines(page.canvas), [[0, 0, 0, 10]]);
  assert.deepEqual(turtleAt(page.canvas), [0, 10]);
  assert.equal(turtleHeading(page.canvas), 0);
  page.frames.frame(1400);
  assert.deepEqual(lines(page.canvas), [[0, 0, 0, 10]]);
  assert.equal(turtleHeading(page.canvas), 90, 'the turn is a step of its own');
  assert.equal(page.status.textContent, 'Rajzol a teknős…');
  page.frames.frame(1600);
  assert.deepEqual(lines(page.canvas), [[0, 0, 0, 10], [0, 10, 10, 10]]);
  assert.deepEqual(turtleAt(page.canvas), [10, 10]);
  assert.equal(page.status.textContent, 'Kész!');
  assert.equal(page.frames.waiting(), 0, 'the animation is over');
});

test('the speed switch offers slow, fast and instant in the header, instant chosen, in the UI language', async () => {
  const page = await openPage();
  const group = speedButton(page, 'slow').parentNode;
  assert.equal(group.getAttribute('role'), 'group');
  assert.ok(page.document.querySelector('header').querySelectorAll('[data-speed]').length === 3, 'in the header');
  assert.deepEqual(group.querySelectorAll('[data-speed]').map((b) => [b.textContent, b.getAttribute('aria-pressed')]),
    [['Lassan', 'false'], ['Gyorsan', 'false'], ['Azonnal', 'true']]);
  assert.equal(group.getAttribute('aria-label'), 'Sebesség');
  assert.equal(speedButton(page, 'slow').getAttribute('title'), 'A teknős lépésről lépésre rajzol');

  speedButton(page, 'fast').click();
  assert.deepEqual(group.querySelectorAll('[data-speed]').map((b) => b.getAttribute('aria-pressed')), ['false', 'true', 'false']);
  languageButton(page, 'en').click();
  assert.deepEqual(group.querySelectorAll('[data-speed]').map((b) => b.textContent), ['Slow', 'Fast', 'Instant']);
  assert.equal(group.getAttribute('aria-label'), 'Speed');
  assertPageIn(page, 'en');
  assert.match(css, /\.speed-switch,\n\.lang-switch \{[^}]*display: inline-flex;/, 'styled like the language switch');
  assert.match(css, /\.speed-switch button\[aria-pressed="true"\],\n\.lang-switch button\[aria-pressed="true"\] \{/);
});

test('at instant speed Run draws the result at once and asks for no animation frames', async () => {
  const page = await openPage();
  page.editor.value = 'fd 10 rt 90 fd 10';
  page.run.click();
  assert.deepEqual(lines(page.canvas), [[0, 0, 0, 10], [0, 10, 10, 10]]);
  assert.equal(page.status.textContent, 'Kész!');
  assert.equal(page.frames.waiting(), 0);
});

test('at fast speed the replay shows a hundred states a second, at most one a frame, and ends with the same drawing as instant', async () => {
  const page = await openPage();
  page.layout();
  page.editor.value = 'repeat 4 [fd 50 rt 90]';
  page.run.click();
  const instant = lines(page.canvas);
  speedButton(page, 'fast').click();
  page.run.click();
  assert.deepEqual(lines(page.canvas), []);
  page.frames.frame(0);
  page.frames.frame(5);
  assert.deepEqual(lines(page.canvas), [], 'no state before 10 ms');
  page.frames.frame(16);
  assert.deepEqual(lines(page.canvas), [[0, 0, 0, 50]], 'one state in 10 ms');
  assert.equal(turtleHeading(page.canvas), 0);
  page.frames.frame(33);
  assert.deepEqual(lines(page.canvas), [[0, 0, 0, 50]], 'the turn, not three states at once');
  assert.equal(turtleHeading(page.canvas), 90);
  page.frames.frame(1000);
  assert.equal(lines(page.canvas).length, 2, 'one state even after a long frame');
  playToEnd(page, { start: 1016, limit: 10 });
  assert.deepEqual(lines(page.canvas), instant);
  assert.equal(page.status.textContent, 'Kész!');
});

test('at fast speed and 60 frames a second, every state shows: the line appears before cs erases it', async () => {
  const page = await openPage();
  page.layout();
  speedButton(page, 'fast').click();
  page.editor.value = 'rt 90 fd 40 cs';
  page.run.click();
  const seen = playToEnd(page, { limit: 10 });
  assert.ok(seen.some((drawing) => drawing.length === 1 && drawing[0].join() === '0,0,40,0'), 'the line shows in a frame');
  assert.deepEqual(seen.at(-1), [], 'then cs erases it');
  assert.equal(page.status.textContent, 'Kész!');
});

// The heading after rt 1 repeated: how many states the replay has shown.
const turns = (page) => Math.round(turtleHeading(page.canvas));

test('at fast speed a 120 Hz screen shows about a hundred states a second, a 60 Hz one sixty', async () => {
  for (const [fps, perSecond] of [[120, 100], [60, 60]]) {
    const page = await openPage();
    page.layout();
    speedButton(page, 'fast').click();
    page.editor.value = 'repeat 150 [rt 1]';
    page.run.click();
    for (let frame = 0; frame <= fps; frame++) page.frames.frame((frame * 1000) / fps);
    assert.ok(Math.abs(turns(page) - perSecond) <= 1, `${fps} Hz: ${turns(page)} states in a second, not ${perSecond}`);
    playToEnd(page, { start: 1000 + 1000 / fps, fps, limit: 200 });
    assert.equal(turns(page), 150);
    assert.equal(page.status.textContent, 'Kész!');
  }
});

test('an error shows in the status line when the replay reaches its end, with the lines before it', async () => {
  const page = await openPage();
  speedButton(page, 'slow').click();
  page.editor.value = 'fd 10\nfd [10]';
  page.run.click();
  page.status.click();
  assert.equal(page.status.textContent, 'Rajzol a teknős…');
  assert.equal(page.status.classList.contains('error'), false);
  assert.equal(page.editor.selectionStart, page.editor.value.length, 'nothing to click yet');
  page.frames.frame(0);
  page.frames.frame(200);
  assert.deepEqual(lines(page.canvas), [[0, 0, 0, 10]]);
  assert.match(page.status.textContent, /^2\. sor: /);
  assert.equal(page.status.classList.contains('error'), true);
});

test('Share during a replay that ends in an error: the clickable error shows when the replay ends', async () => {
  const page = await openPage();
  speedButton(page, 'slow').click();
  page.editor.value = 'fd 10\nfd [10]';
  page.run.click();
  page.frames.frame(0);
  await clickShare(page);
  assert.equal(page.status.textContent, strings.hu.shareCopied);
  page.frames.frame(200);
  assert.deepEqual(lines(page.canvas), [[0, 0, 0, 10]]);
  assert.match(page.status.textContent, /^2\. sor: /);
  assert.equal(page.status.classList.contains('error'), true);
  page.status.click();
  assert.equal(page.editor.value.slice(page.editor.selectionStart, page.editor.selectionEnd), 'fd [10]', 'clicking it selects the line');
});

test('Share during a replay, the clipboard answering after it ends in an error: the clickable error stays', async () => {
  let answer;
  const clipboard = { texts: [], writeText: (text) => new Promise((resolve) => { clipboard.texts.push(text); answer = resolve; }) };
  const page = await openPage({ clipboard });
  speedButton(page, 'slow').click();
  page.editor.value = 'fd 10\nfd [10]';
  page.run.click();
  page.frames.frame(0);
  await clickShare(page);
  page.frames.frame(200);
  assert.match(page.status.textContent, /^2\. sor: /);
  answer();
  for (let i = 0; i < 10; i++) await new Promise((resolve) => setImmediate(resolve));
  assert.equal(clipboard.texts.length, 1, 'the link is copied');
  assert.match(page.status.textContent, /^2\. sor: /, 'the error is not replaced');
  assert.equal(page.status.classList.contains('error'), true);
  page.status.click();
  assert.equal(page.editor.value.slice(page.editor.selectionStart, page.editor.selectionEnd), 'fd [10]');
});

test('Share during a replay, Run again, the clipboard answering after the new replay ends in an error: the error stays', async () => {
  let answer;
  const clipboard = { texts: [], writeText: (text) => new Promise((resolve) => { clipboard.texts.push(text); answer = resolve; }) };
  const page = await openPage({ clipboard });
  speedButton(page, 'slow').click();
  page.editor.value = 'fd 10 fd 10';
  page.run.click();
  page.frames.frame(0);
  await clickShare(page);
  page.editor.value = 'fd 10\nfd [10]';
  page.run.click();
  page.frames.frame(1000);
  page.frames.frame(1200);
  assert.match(page.status.textContent, /^2\. sor: /);
  answer();
  for (let i = 0; i < 10; i++) await new Promise((resolve) => setImmediate(resolve));
  assert.equal(clipboard.texts.length, 1, 'the link is copied');
  assert.match(page.status.textContent, /^2\. sor: /, 'the error is not replaced');
  assert.equal(page.status.classList.contains('error'), true);
});

test('running again stops the replay and starts the new one', async () => {
  const page = await openPage();
  speedButton(page, 'slow').click();
  page.editor.value = 'fd 10 fd 10 fd 10';
  page.run.click();
  page.frames.frame(0);
  page.frames.frame(200);
  page.editor.value = 'rt 90 fd 20';
  page.run.click();
  assert.equal(page.frames.waiting(), 1, 'one replay, not two');
  assert.deepEqual(lines(page.canvas), [], 'the new replay starts from home');
  page.frames.frame(1000);
  page.frames.frame(1200);
  page.frames.frame(1400);
  assert.deepEqual(lines(page.canvas), [[0, 0, 20, 0]]);
  assert.equal(page.frames.waiting(), 0);
});

test('editing stops the replay where it is: the drawing stays, also after a resize, and the status shows the result', async () => {
  const page = await openPage();
  page.layout();
  speedButton(page, 'slow').click();
  page.editor.value = 'fd 10 fd 10 fd 10';
  page.run.click();
  page.frames.frame(0);
  page.frames.frame(200);
  page.frames.frame(400);
  assert.deepEqual(lines(page.canvas), [[0, 0, 0, 10], [0, 10, 0, 20]]);
  page.editor.value += ' rt 90';
  page.editor.dispatch('input');
  assert.equal(page.frames.waiting(), 0, 'no more frames');
  assert.equal(page.status.textContent, 'Kész!');
  page.canvas.resize(200, 120);
  page.layout();
  assert.deepEqual(lines(page.canvas), [[0, 0, 0, 10], [0, 10, 0, 20]], 'the step it stopped at, drawn again');
  assert.deepEqual(turtleAt(page.canvas), [0, 20]);
});

test('switching to instant during a replay shows the whole drawing at once; fast speeds it up', async () => {
  const page = await openPage();
  speedButton(page, 'slow').click();
  page.editor.value = 'fd 10 fd 10 fd 10 fd 10';
  page.run.click();
  page.frames.frame(0);
  page.frames.frame(200);
  speedButton(page, 'fast').click();
  page.frames.frame(210);
  page.frames.frame(220);
  assert.equal(lines(page.canvas).length, 3, 'two more states in 20 ms');
  speedButton(page, 'instant').click();
  assert.equal(lines(page.canvas).length, 4);
  assert.equal(page.status.textContent, 'Kész!');
  assert.equal(page.frames.waiting(), 0);
});

test('switching from fast to slow during a replay: the turtle waits for the slow step, it does not move on the next frame', async () => {
  const page = await openPage();
  speedButton(page, 'fast').click();
  page.editor.value = 'repeat 20 [rt 1]';
  page.run.click();
  for (let frame = 0; frame <= 2; frame++) page.frames.frame((frame * 1000) / 60);
  const before = turns(page);
  assert.equal(before, 2, 'two states at 60 Hz');
  speedButton(page, 'slow').click();
  page.frames.frame((3 * 1000) / 60);
  assert.equal(turns(page), before, 'no state on the next frame');
  for (let frame = 4; frame <= 14; frame++) page.frames.frame((frame * 1000) / 60);
  assert.equal(turns(page), before + 1, 'the next state 200 ms after the switch');
});
