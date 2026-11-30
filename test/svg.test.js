// toSVG(result): the drawing of a run as an SVG file, one <line> per segment, cropped to the
// drawing with a small margin.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { run } from '../src/interpreter.js';
import { colorById } from '../src/colors.js';
import { toSVG } from '../src/svg.js';

// The attributes of every <line> element, as objects of strings.
const attributes = (text) => Object.fromEntries([...text.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, name, value]) => [name, value]));
const lines = (svg) => [...svg.matchAll(/<line\b[^>]*\/>/g)].map(([element]) => attributes(element));
// The root element's attributes, and its viewBox as numbers.
const root = (svg) => attributes(svg.match(/<svg\b[^>]*>/)[0]);
const viewBox = (svg) => {
  const [x, y, width, height] = root(svg).viewBox.split(' ').map(Number);
  return { x, y, width, height };
};

test('a square is four <line> elements, y flipped, in the pen colour and width', () => {
  const svg = toSVG(run('repeat 4 [fd 100 rt 90]'));
  const black = colorById('black').css;
  assert.deepEqual(lines(svg).map(({ x1, y1, x2, y2 }) => [x1, y1, x2, y2].map(Number)), [
    [0, 0, 0, -100],
    [0, -100, 100, -100],
    [100, -100, 100, 0],
    [100, 0, 0, 0],
  ]);
  for (const line of lines(svg)) {
    assert.equal(line.stroke, black);
    assert.equal(line['stroke-width'], '2');
    assert.equal(line['stroke-linecap'], 'round');
  }
});

test('each line keeps its own colour and width', () => {
  const svg = toSVG(run('setpc "red setpensize 5 fd 10 setpc "kék tv 1.5 rt 90 fd 10'));
  assert.deepEqual(lines(svg).map((line) => [line.stroke, line['stroke-width']]), [
    [colorById('red').css, '5'],
    [colorById('blue').css, '1.5'],
  ]);
});

test('the viewBox is cropped to the drawing, with a small margin around the thickest pen', () => {
  const svg = toSVG(run('pu rt 90 fd 50 lt 90 fd 20 pd setpensize 10 fd 100 rt 90 setpensize 2 fd 30'));
  const box = viewBox(svg);
  // The drawing spans x 50..80 and Logo y 20..120, so SVG y -120..-20, plus half a pen width.
  for (const line of lines(svg)) {
    const half = Number(line['stroke-width']) / 2;
    for (const [x, y] of [[line.x1, line.y1], [line.x2, line.y2]].map((point) => point.map(Number))) {
      assert.ok(x - half >= box.x && x + half <= box.x + box.width, `x ${x} inside`);
      assert.ok(y - half >= box.y && y + half <= box.y + box.height, `y ${y} inside`);
    }
  }
  assert.ok(box.x > 30 && box.x < 45, `cropped on the left: ${box.x}`);
  assert.ok(box.y > -140 && box.y < -125, `cropped at the top: ${box.y}`);
  assert.ok(box.width < 70 && box.height < 145, 'and on the other sides');
  assert.equal(root(svg).width, String(box.width), 'one turtle step is one pixel');
  assert.equal(root(svg).height, String(box.height));
});

test('an empty drawing is a valid, empty SVG', () => {
  for (const result of [run(''), run('pu fd 100'), run('fd [')]) {
    const svg = toSVG(result);
    assert.match(svg, /^<\?xml version="1\.0" encoding="UTF-8"\?>\n<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"[^>]*>/);
    assert.match(svg, /<\/svg>\n$/);
    assert.deepEqual(lines(svg), []);
    const box = viewBox(svg);
    assert.ok(box.width > 0 && box.height > 0, 'a viewBox with an area');
    assert.match(svg, /<rect [^>]*fill="#ffffff"\/>/, 'a white background, like the PNG');
  }
});
