import { test } from 'node:test';
import assert from 'node:assert/strict';
import { run } from '../src/interpreter.js';

test('the square program draws four segments that close back at (0, 0)', () => {
  const { segments, turtle, error } = run('fd 100 rt 90 fd 100 rt 90 fd 100 rt 90 fd 100');
  assert.equal(error, null);
  assert.deepEqual(segments, [
    { x1: 0, y1: 0, x2: 0, y2: 100, color: 'black', width: 2 },
    { x1: 0, y1: 100, x2: 100, y2: 100, color: 'black', width: 2 },
    { x1: 100, y1: 100, x2: 100, y2: 0, color: 'black', width: 2 },
    { x1: 100, y1: 0, x2: 0, y2: 0, color: 'black', width: 2 },
  ]);
  assert.equal(turtle.x, 0);
  assert.equal(turtle.y, 0);
  assert.equal(turtle.heading, 270);
});

const endsAt = (source) => {
  const { turtle, error } = run(source);
  assert.equal(error, null, `${source}: ${error?.message}`);
  return [turtle.x, turtle.y];
};

test('rt turns right, lt turns left and bk moves backward', () => {
  assert.deepEqual(endsAt('rt 90 fd 50'), [50, 0]);
  assert.deepEqual(endsAt('lt 90 fd 50'), [-50, 0]);
  assert.deepEqual(endsAt('bk 30'), [0, -30]);
  assert.deepEqual(run('bk 30').segments, [{ x1: 0, y1: 0, x2: 0, y2: -30, color: 'black', width: 2 }]);
});

test('bk moves against the current heading without turning', () => {
  const { segments, turtle, error } = run('rt 90 bk 30');
  assert.equal(error, null);
  assert.deepEqual(segments, [{ x1: 0, y1: 0, x2: -30, y2: 0, color: 'black', width: 2 }]);
  assert.equal(turtle.heading, 90);
});

test('fractional angles are kept, not truncated', () => {
  const { turtle, error } = run('rt 22.5 fd 10');
  assert.equal(error, null);
  assert.equal(turtle.heading, 22.5);
  const radians = (22.5 * Math.PI) / 180;
  assert.ok(Math.abs(turtle.x - 10 * Math.sin(radians)) < 1e-9, `x is ${turtle.x}`);
  assert.ok(Math.abs(turtle.y - 10 * Math.cos(radians)) < 1e-9, `y is ${turtle.y}`);
});

test('negative inputs work the other way round', () => {
  assert.deepEqual(endsAt('rt -90 fd 50'), [-50, 0]);
  assert.deepEqual(endsAt('lt -90 fd 50'), [50, 0]);
  assert.deepEqual(endsAt('bk -30'), [0, 30]);
});

const headingAfter = (source) => run(source).turtle.heading;

test('headings stay in [0, 360)', () => {
  assert.equal(headingAfter('rt 450'), 90);
  assert.equal(headingAfter('lt 90'), 270);
  assert.equal(headingAfter('rt 360'), 0);
  assert.equal(headingAfter('lt 720'), 0);
  assert.equal(headingAfter('rt -450'), 270);
  assert.equal(headingAfter('rt 45 rt 45'), 90);
  assert.ok(Object.is(headingAfter('lt 0'), 0), 'no negative zero');
  for (const source of ['rt .5', 'lt .5', 'lt .0000000000000001', 'rt 359.9999999']) {
    const heading = headingAfter(source);
    assert.ok(heading >= 0 && heading < 360, `${source} gives ${heading}`);
  }
});

test('a huge turn does not wipe out the current heading', () => {
  assert.equal(headingAfter('rt 1 rt 36000000000000000'), 1);
  assert.equal(headingAfter('rt 1 lt 36000000000000000'), 1);
});

test('a heading just below 360 is kept, not rounded to 0', () => {
  assert.equal(headingAfter('rt 359.99999999999994'), 359.99999999999994);
});

test('a heading just above 0 is kept when two turns add up past 360', () => {
  assert.equal(headingAfter('rt 270 rt 90.00000000000001'), 90.00000000000001 - 90);
});

test('home draws a line back to the origin and faces north again', () => {
  const { segments, turtle, error } = run('rt 90 fd 50 home');
  assert.equal(error, null);
  assert.deepEqual(segments, [
    { x1: 0, y1: 0, x2: 50, y2: 0, color: 'black', width: 2 },
    { x1: 50, y1: 0, x2: 0, y2: 0, color: 'black', width: 2 },
  ]);
  assert.equal(turtle.x, 0);
  assert.equal(turtle.y, 0);
  assert.equal(turtle.heading, 0);
  assert.deepEqual(run('fd 50 home').segments.at(-1), { x1: 0, y1: 50, x2: 0, y2: 0, color: 'black', width: 2 });
});

test('cs erases the drawing and sends the turtle home without drawing', () => {
  const { segments, turtle, error } = run('rt 30 fd 50 cs');
  assert.equal(error, null);
  assert.deepEqual(segments, []);
  assert.equal(turtle.x, 0);
  assert.equal(turtle.y, 0);
  assert.equal(turtle.heading, 0);
  assert.deepEqual(run('fd 50 cs fd 10').segments, [{ x1: 0, y1: 0, x2: 0, y2: 10, color: 'black', width: 2 }]);
});

test('ht hides the turtle and st shows it again', () => {
  assert.equal(run('').turtle.visible, true);
  assert.equal(run('ht').turtle.visible, false);
  assert.equal(run('ht st').turtle.visible, true);
  assert.equal(run('ht fd 10').turtle.visible, false);
  assert.equal(run('ht cs').turtle.visible, false, 'cs does not change visibility');
});

test('Hungarian names do the same, with and without accents, in any case', () => {
  const same = (hungarian, english) => {
    const hu = run(hungarian);
    const en = run(english);
    assert.equal(hu.error, null, `${hungarian}: ${hu.error?.message}`);
    assert.deepEqual(hu, en, `${hungarian} = ${english}`);
  };
  same('jobbra 90 előre 50', 'rt 90 fd 50');
  same('JOBBRA 90 e 50', 'rt 90 fd 50');
  same('j 90 e 50', 'rt 90 fd 50');
  same('balra 90 e 50', 'lt 90 fd 50');
  same('BALRA 30 b 30', 'lt 30 lt 30');
  same('hátra 30', 'bk 30');
  same('hatra 30', 'bk 30');
  same('H 30', 'bk 30');
  same('e 50 jobbra 90 e 50 haza', 'fd 50 rt 90 fd 50 home');
  same('e 50 HAZA', 'fd 50 home');
  same('e 50 törölképernyő', 'fd 50 cs');
  same('e 50 törölkepernyő', 'fd 50 cs');
  same('e 50 torolkepernyo e 10', 'fd 50 cs fd 10');
  same('e 50 tk', 'fd 50 cs');
  same('elrejt', 'ht');
  same('ELREJT megmutat', 'ht st');
  same('elrejt MEGMUTAT', 'ht st');
});

test('the long English names work too', () => {
  const { segments, turtle, error } = run('forward 10 right 90 back 10 left 90 home clearscreen hideturtle');
  assert.equal(error, null);
  assert.deepEqual(segments, []);
  assert.deepEqual(turtle, { x: 0, y: 0, heading: 0, visible: false });
  assert.equal(run('hideturtle showturtle').turtle.visible, true);
});

test('movement commands check their inputs', () => {
  for (const name of ['bk', 'rt', 'lt']) {
    assert.equal(run(name).error?.code, 'notEnoughInputs', name);
    assert.equal(run(`${name} [1]`).error?.code, 'wrongInputType', name);
  }
  assert.equal(run('home 5').error?.code, 'noCommand');
});
