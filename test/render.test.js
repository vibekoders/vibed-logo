import { test } from 'node:test';
import assert from 'node:assert/strict';
import { render } from '../src/render.js';
import { run } from '../src/interpreter.js';
import { fakeCanvas } from './fake-dom.js';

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
