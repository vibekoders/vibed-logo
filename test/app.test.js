// Acceptance tests for the page: app.js wired to a minimal fake DOM, plus checks on
// index.html and style.css for the layout and the Hungarian UI text.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { colors } from '../src/colors.js';
import { commands } from '../src/commands.js';
import { fakeDocument } from './fake-dom.js';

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
async function openPage() {
  const page = fakeDocument();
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
  try {
    await import(`../src/app.js?page=${instance++}`);
  } finally {
    delete globalThis.document;
    delete globalThis.ResizeObserver;
    delete globalThis.matchMedia;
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

test('an error shows the line and an English message in the status line', async () => {
  const { editor, run, status } = await openPage();
  editor.value = 'előre 10\nfoo 5';
  run.click();
  assert.equal(status.textContent, "2. sor: I don't know how to foo.");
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
  assert.equal(status.textContent, `2. sor: I don't know the colour nincsilyen. Try one of these: ${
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

test('the output panel is under the editor, keeps line breaks and scrolls', () => {
  const editorPane = html.slice(html.indexOf('class="pane editor-pane"'), html.indexOf('class="pane canvas-pane"'));
  assert.ok(editorPane.indexOf('id="editor"') < editorPane.indexOf('id="output"'), 'under the editor');
  assert.match(editorPane, /<pre id="output"[^>]*><\/pre>/, 'empty until a program prints');
  assert.match(editorPane, />Kiírás</, 'a Hungarian label');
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

test('the page is Hungarian: language, Run button, shortcut hint and first status', () => {
  assert.match(html, /<html lang="hu">/);
  assert.match(html, /<button id="run"[^>]*>Futtasd! <kbd>Ctrl\+Enter<\/kbd><\/button>/);
  assert.match(html, /<p id="status"[^>]*>Írj egy programot, és nyomd meg a Futtasd! gombot\.<\/p>/);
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
