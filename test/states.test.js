// The turtle states run() records for replaying a drawing step by step (the animation, #16):
// one after each move or turn, each with what the screen shows then.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { run } from '../src/interpreter.js';

// Every recorded state, in order, as { turtle, segments }.
const statesOf = (result) => Array.from({ length: result.states.length }, (_, i) => result.states.at(i));

test('fd 10 rt 90 fd 10 gives three states with their positions and headings', () => {
  const states = statesOf(run('fd 10 rt 90 fd 10'));
  assert.deepEqual(states.map((state) => state.turtle), [
    { x: 0, y: 10, heading: 0, visible: true },
    { x: 0, y: 10, heading: 90, visible: true },
    { x: 10, y: 10, heading: 90, visible: true },
  ]);
});

test('each state has the segments on the screen then, so replaying them all ends at the instant drawing', () => {
  const states = statesOf(run('fd 10 rt 90 fd 10'));
  const [first, second] = run('fd 10 rt 90 fd 10').segments;
  assert.deepEqual(states.map((state) => state.segments), [[first], [first], [first, second]]);

  for (const program of [
    'repeat 4 [fd 50 rt 90]',
    'setpc "red fd 30 pu rt 45 fd 10 pd setpensize 5 bk 20 home',
    'fd 50 cs rt 30 fd 20',
    'ht fd 10 st lt 90 fd 10',
    'to tree :n if :n < 5 [stop] fd :n lt 30 tree :n * 0.7 rt 60 tree :n * 0.7 lt 30 bk :n end tree 40',
    'fd 10 rt 90 fd [10]',
  ]) {
    const result = run(program);
    const last = result.states.at(-1);
    assert.deepEqual(last.segments, result.segments, program);
    assert.deepEqual(last.turtle, result.turtle, program);
  }
});

test('clearscreen, home, hideturtle and showturtle are states too; the pen and print are not', () => {
  const result = run('fd 50 cs pu setpc "red print 1 fd 10 ht home st');
  const states = statesOf(result);
  const drawn = { x1: 0, y1: 0, x2: 0, y2: 50, color: 'black', width: 2 };
  assert.deepEqual(states, [
    { turtle: { x: 0, y: 50, heading: 0, visible: true }, segments: [drawn] },
    { turtle: { x: 0, y: 0, heading: 0, visible: true }, segments: [] },
    { turtle: { x: 0, y: 10, heading: 0, visible: true }, segments: [] },
    { turtle: { x: 0, y: 10, heading: 0, visible: false }, segments: [] },
    { turtle: { x: 0, y: 0, heading: 0, visible: false }, segments: [] },
    { turtle: { x: 0, y: 0, heading: 0, visible: true }, segments: [] },
  ]);
  assert.deepEqual(result.segments, []);
});

test('a syntax error records no states; a runtime error keeps the states before it', () => {
  assert.equal(run('fd 10 fd [10').states.length, 0);
  assert.equal(run('print 1').states.length, 0);
  assert.equal(run('fd 10 rt 90 fd 1e308 fd 1e308').states.length, 3);
});

test('states: false skips recording them; the drawing is the same', () => {
  for (const program of ['fd 50 cs rt 30 fd 20', 'repeat 4 [fd 50 rt 90] ht']) {
    const recorded = run(program);
    const { states, ...instant } = run(program, { states: false });
    assert.equal(states, null);
    assert.deepEqual(instant, { turtle: recorded.turtle, segments: recorded.segments, output: recorded.output, error: recorded.error });
  }
  assert.throws(() => run('fd 1', { states: 'yes' }), TypeError);
});

test('states are packed: a million of them run without copying the drawing', () => {
  const result = run('repeat 499999 [fd 1 rt 1]');
  assert.equal(result.error, null);
  assert.equal(result.states.length, 999_998);
  assert.equal(result.states.at(-1).segments.length, 499_999);
  assert.deepEqual(result.states.at(-1).turtle, result.turtle);
  assert.equal(result.states.at(999_998), undefined);
});
