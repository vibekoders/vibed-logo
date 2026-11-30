import { test } from 'node:test';
import assert from 'node:assert/strict';
import { run } from '../src/interpreter.js';
import { colors } from '../src/colors.js';
import { foldName } from '../src/commands.js';
import { LogoError, formatMessage } from '../src/errors.js';

const ends = (segments) => segments.map(({ x1, y1, x2, y2 }) => [x1, y1, x2, y2]);

test('pu fd 50 pd fd 50 draws one segment from (0, 50)', () => {
  const { segments, turtle, error } = run('pu fd 50 pd fd 50');
  assert.equal(error, null);
  assert.deepEqual(ends(segments), [[0, 50, 0, 100]]);
  assert.equal(turtle.y, 100);
});

test('repeat 10 [fd 10 pu fd 10 pd] draws 10 segments: a dashed line', () => {
  const { segments, turtle, error } = run('repeat 10 [fd 10 pu fd 10 pd]');
  assert.equal(error, null);
  assert.equal(segments.length, 10);
  assert.deepEqual(ends(segments).slice(0, 2), [[0, 0, 0, 10], [0, 20, 0, 30]]);
  assert.equal(turtle.y, 200);
});

test('pu and pd keep the pen colour and width', () => {
  const { segments, error } = run('setpc "red setpensize 5 pu fd 10 pd fd 10');
  assert.equal(error, null);
  assert.deepEqual(segments, [{ x1: 0, y1: 10, x2: 0, y2: 20, color: 'red', width: 5 }]);
  assert.deepEqual(run('tsz "kék tv 7 tf tl e 10').segments.map(({ color, width }) => ({ color, width })),
    [{ color: 'blue', width: 7 }]);
});

test('with the pen up, home and back draw nothing; cs does not put the pen down', () => {
  assert.deepEqual(run('pu fd 50 home bk 10').segments, []);
  assert.deepEqual(run('pu cs fd 10').segments, []);
});

test('Hungarian pen names, with and without accents', () => {
  assert.deepEqual(run('tollatfel e 50 tollatle e 50').segments, run('pu fd 50 pd fd 50').segments);
  assert.deepEqual(run('TF e 50 TL e 50').segments, run('pu fd 50 pd fd 50').segments);
  assert.deepEqual(run('tollátfel e 50 tollátle e 50').segments, run('pu fd 50 pd fd 50').segments);
  assert.deepEqual(run('penup fd 50 pendown fd 50').segments, run('pu fd 50 pd fd 50').segments);
});

const colorOf = (source) => {
  const { segments, error } = run(source);
  assert.equal(error, null, `${source}: ${error?.message}`);
  assert.equal(segments.length, 1, source);
  return segments[0].color;
};

test('segments are drawn in black, 2 wide, until the pen changes', () => {
  assert.deepEqual(run('fd 10').segments, [{ x1: 0, y1: 0, x2: 0, y2: 10, color: 'black', width: 2 }]);
});

test('setpc "red and tsz "piros give the same colour; names ignore case and accents', () => {
  assert.equal(colorOf('setpc "red fd 10'), 'red');
  assert.equal(colorOf('tsz "piros e 10'), 'red');
  assert.equal(colorOf('setpencolor "RED fd 10'), 'red');
  assert.equal(colorOf('tollszín "Piros e 10'), 'red');
  assert.equal(colorOf('tollszin "kék e 10'), 'blue');
  assert.equal(colorOf('tsz "KEK e 10'), 'blue');
  assert.equal(colorOf('setpc "kék fd 10'), 'blue', 'both languages always work');
});

test('changing the colour keeps a thick pen thick', () => {
  assert.deepEqual(run('setpensize 6 setpc "red fd 10').segments,
    [{ x1: 0, y1: 0, x2: 0, y2: 10, color: 'red', width: 6 }]);
  assert.deepEqual(run('tv 6 tsz "piros e 10').segments,
    [{ x1: 0, y1: 0, x2: 0, y2: 10, color: 'red', width: 6 }]);
});

test('each segment keeps the colour it was drawn with; cs keeps the pen colour', () => {
  const { segments } = run('setpc "red fd 10 setpc "green fd 10');
  assert.deepEqual(segments.map((s) => s.color), ['red', 'green']);
  assert.equal(colorOf('setpc "red fd 10 cs fd 10'), 'red');
});

test('setpc "nocolor is an unknownColor error at the command; what was drawn stays', () => {
  const { segments, error } = run('fd 10\nsetpc "nocolor fd 10');
  assert.ok(error instanceof LogoError);
  assert.equal(error.code, 'unknownColor');
  assert.deepEqual(error.params, { name: 'setpc', value: 'nocolor' });
  assert.equal(error.line, 2);
  assert.equal(error.col, 1);
  assert.equal(segments.length, 1);
  assert.equal(run('tsz 5').error?.code, 'unknownColor', 'a number is a word, but no colour');
});

test('the unknownColor message lists the valid names in the language asked for', () => {
  const { error } = run('setpc "nocolor');
  assert.equal(error.message, "I don't know the colour nocolor. Try one of these: "
    + `${colors.map((c) => c.names.en).join(', ')}.`);
  const hu = formatMessage(error.code, error.params, 'hu');
  for (const color of colors) assert.ok(hu.includes(color.names.hu), `${color.names.hu} in ${hu}`);
  assert.ok(!hu.includes('purple'), hu);
});

test('setpc " is the empty word: an unknownColor error at runtime, after earlier drawing', () => {
  const { segments, error } = run('fd 10\nsetpc " fd 10');
  assert.equal(error?.code, 'unknownColor');
  assert.deepEqual(error.params, { name: 'setpc', value: '' });
  assert.equal(error.line, 2);
  assert.equal(error.col, 1);
  assert.deepEqual(ends(segments), [[0, 0, 0, 10]]);
});

test('a hyphenated unknown name is one quoted word and an unknownColor', () => {
  const { error } = run('setpc "light-blue');
  assert.equal(error?.code, 'unknownColor');
  assert.deepEqual(error.params, { name: 'setpc', value: 'light-blue' });
});

test('a quoted number stays a word: fd "10 is the wrong input type and draws nothing', () => {
  const { error, segments } = run('fd "10');
  assert.equal(error?.code, 'wrongInputType');
  assert.deepEqual(error.params, { name: 'fd', value: '10' });
  assert.equal(segments.length, 0);
});

test('setpc needs a word: a list is the wrong type, a missing input is not enough', () => {
  assert.equal(run('setpc [red]').error?.code, 'wrongInputType');
  assert.equal(run('setpc').error?.code, 'notEnoughInputs');
  assert.equal(run('setpc red').error?.code, 'unknownCommand', 'without the quote, red is a command');
});

test('a quoted word on its own is the word; in a list it keeps its quote', () => {
  assert.deepEqual(run('"red').error?.params, { value: 'red' });
  assert.deepEqual(run('fd [setpc "red]').error?.params, { name: 'fd', value: '[setpc "red]' });
});

test('the colour table has at least 12 colours with unique ids and distinct css values, and no two names fold to the same name', () => {
  assert.ok(colors.length >= 12);
  assert.equal(new Set(colors.map((c) => c.id)).size, colors.length, 'colour ids are unique');
  const css = new Set(colors.map((c) => c.css.toLowerCase()));
  assert.equal(css.size, colors.length, 'no two colours share a css value');
  const seen = new Map();
  for (const color of colors) {
    for (const name of [color.names.en, color.names.hu]) {
      const folded = foldName(name);
      assert.ok(!seen.has(folded), `${name} (${color.id}) clashes with ${seen.get(folded)}`);
      seen.set(folded, `${name} (${color.id})`);
      assert.equal(colorOf(`setpc "${name} fd 1`), color.id, name);
    }
  }
});

test('setpensize 5 fd 10 gives a segment of width 5, kept after cs', () => {
  assert.deepEqual(run('setpensize 5 fd 10').segments,
    [{ x1: 0, y1: 0, x2: 0, y2: 10, color: 'black', width: 5 }]);
  assert.equal(run('tv 2.5 e 10').segments[0].width, 2.5);
  assert.equal(run('tollvastagság 8 cs e 10').segments[0].width, 8);
  assert.deepEqual(run('fd 10 tv 9 fd 10').segments.map((s) => s.width), [2, 9]);
});

test('setpensize 0 and setpensize -1 are errors at the command; a list is the wrong type', () => {
  for (const source of ['setpensize 0', 'setpensize -1', 'fd 10\ntv -.5']) {
    const { error, segments } = run(source);
    assert.equal(error?.code, 'wrongInputType', source);
    assert.ok(segments.length <= 1, source);
  }
  assert.deepEqual(run('setpensize -1').error.params, { name: 'setpensize', value: '-1' });
  assert.equal(run('fd 10\ntv -.5').error.line, 2);
  assert.equal(run('setpensize [5]').error?.code, 'wrongInputType');
});

test('a red square with a thick pen', () => {
  const { segments, error } = run('setpc "red setpensize 6 repeat 4 [fd 100 rt 90]');
  assert.equal(error, null);
  assert.equal(segments.length, 4);
  for (const segment of segments) {
    assert.equal(segment.color, 'red');
    assert.equal(segment.width, 6);
  }
});
