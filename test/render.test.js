import { test } from 'node:test';
import assert from 'node:assert/strict';
import { render } from '../src/render.js';
import { run } from '../src/interpreter.js';
import { fakeCanvas } from './fake-dom.js';
import { colors } from '../src/colors.js';

function draw(result, { ratio = 1, width = 400, height = 300 } = {}) {
  globalThis.devicePixelRatio = ratio;
  try {
    const canvas = fakeCanvas(width, height);
    render(canvas, result);
    return canvas;
  } finally {
    delete globalThis.devicePixelRatio;
  }
}

// The calls to one context method, in order.
const named = (calls, name) => calls.filter(([n]) => n === name);

test('the backing buffer matches the device pixel ratio and the origin is in the centre', () => {
  const canvas = draw(run(''), { ratio: 2, width: 400, height: 300 });
  assert.equal(canvas.width, 800);
  assert.equal(canvas.height, 600);
  // One Logo step is one CSS pixel (ratio device pixels), y grows upwards.
  assert.deepEqual(named(canvas.ctx.calls, 'setTransform').at(-1), ['setTransform', 2, 0, 0, -2, 400, 300]);
  assert.deepEqual(named(canvas.ctx.calls, 'clearRect')[0], ['clearRect', 0, 0, 800, 600]);
});

test('without a device pixel ratio the buffer is the CSS size', () => {
  const canvas = draw(run(''), { ratio: undefined, width: 120, height: 80 });
  assert.equal(canvas.width, 120);
  assert.equal(canvas.height, 80);
});

test('each segment is stroked as its own path from start to end', () => {
  const { calls } = draw(run('fd 100 fd 50')).ctx;
  const segmentCalls = calls.slice(0, calls.findIndex(([n]) => n === 'save'))
    .filter(([n]) => ['beginPath', 'moveTo', 'lineTo', 'stroke'].includes(n));
  assert.deepEqual(segmentCalls, [
    ['beginPath'], ['moveTo', 0, 0], ['lineTo', 0, 100], ['stroke'],
    ['beginPath'], ['moveTo', 0, 100], ['lineTo', 0, 150], ['stroke'],
  ]);
});

test('the turtle is a filled arrow at its position, pointing along its heading', () => {
  const result = { turtle: { x: 10, y: 100, heading: 90 }, segments: [] };
  const { calls } = draw(result).ctx;
  const turtle = calls.slice(calls.findIndex(([n]) => n === 'save'));
  assert.deepEqual(named(turtle, 'translate'), [['translate', 10, 100]]);
  // Heading grows clockwise but a positive canvas rotation (with y up) is anticlockwise.
  assert.deepEqual(named(turtle, 'rotate'), [['rotate', -Math.PI / 2]]);
  // Before the rotation, the arrow's tip points north (straight up, along +y).
  const [, tipX, tipY] = named(turtle, 'moveTo')[0];
  assert.equal(tipX, 0);
  assert.ok(tipY > 0);
  for (const [, x, y] of named(turtle, 'lineTo')) assert.ok(y < tipY, 'the tip is the northmost point');
  assert.equal(named(turtle, 'closePath').length, 1);
  assert.equal(named(turtle, 'fill').length, 1);
  assert.equal(turtle.at(-1)[0], 'restore');
});

test('a hidden turtle is not drawn, but its lines are', () => {
  const hidden = draw(run('ht fd 100')).ctx.calls;
  assert.equal(named(hidden, 'save').length, 0, 'no turtle arrow');
  assert.equal(named(hidden, 'fill').length, 0);
  assert.deepEqual(named(hidden, 'lineTo'), [['lineTo', 0, 100]]);
  assert.equal(named(hidden, 'stroke').length, 1, 'the segment is stroked');
  const shown = draw(run('fd 100 ht st')).ctx.calls;
  assert.equal(named(shown, 'fill').length, 1, 'st shows the turtle again');
});

test('each segment is stroked in its own colour and width', () => {
  const { calls } = draw(run('fd 10 setpc "red setpensize 5 fd 10')).ctx;
  const lines = calls.slice(0, calls.findIndex(([n]) => n === 'save'));
  const styleAtStroke = [];
  let style = {};
  for (const [name, value] of lines) {
    if (name === 'strokeStyle=') style = { ...style, color: value };
    if (name === 'lineWidth=') style = { ...style, width: value };
    if (name === 'stroke') styleAtStroke.push(style);
  }
  const css = (id) => colors.find((color) => color.id === id).css;
  assert.deepEqual(styleAtStroke, [{ color: css('black'), width: 2 }, { color: css('red'), width: 5 }]);
});

test('every palette colour reaches the canvas as its own strokeStyle', () => {
  const source = colors.map((color) => `setpc "${color.names.en} fd 1`).join(' ');
  const { calls } = draw(run(source)).ctx;
  const lines = calls.slice(0, calls.findIndex(([n]) => n === 'save'));
  const styles = [];
  let style;
  for (const [name, value] of lines) {
    if (name === 'strokeStyle=') style = value;
    if (name === 'stroke') styles.push(style);
  }
  assert.equal(styles.length, colors.length);
  assert.ok(colors.length >= 12);
  assert.equal(new Set(styles.map((s) => s.toLowerCase())).size, colors.length, 'distinct strokeStyles');
  assert.deepEqual(styles, colors.map((color) => color.css));
});

test('for a picture file: a given CSS size, a white background first, and no turtle', () => {
  globalThis.devicePixelRatio = 2;
  try {
    // A canvas that is not on the page has no layout size: the size is given.
    const canvas = fakeCanvas(0, 0);
    render(canvas, run('fd 100'), { size: { width: 200, height: 100 }, background: '#ffffff', showTurtle: false });
    assert.equal(canvas.width, 400);
    assert.equal(canvas.height, 200);
    const { calls } = canvas.ctx;
    const fill = calls.findIndex(([n]) => n === 'fillRect');
    assert.deepEqual(calls[fill], ['fillRect', 0, 0, 400, 200], 'the whole canvas is filled');
    assert.deepEqual(calls.slice(0, fill).filter(([n]) => n === 'fillStyle=').at(-1), ['fillStyle=', '#ffffff']);
    assert.ok(fill > calls.findIndex(([n]) => n === 'clearRect'));
    assert.ok(fill < calls.findIndex(([n]) => n === 'stroke'), 'under the lines');
    assert.deepEqual(named(calls, 'setTransform').at(-1), ['setTransform', 2, 0, 0, -2, 200, 100]);
    assert.deepEqual(named(calls, 'lineTo'), [['lineTo', 0, 100]]);
    assert.equal(named(calls, 'save').length, 0, 'no turtle arrow');
    assert.equal(named(calls, 'fill').length, 0);
  } finally {
    delete globalThis.devicePixelRatio;
  }
});
