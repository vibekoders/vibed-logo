import { test } from 'node:test';
import assert from 'node:assert/strict';
import { run } from '../src/interpreter.js';
import { LogoError } from '../src/errors.js';

test('an empty program draws nothing and leaves the turtle at home', () => {
  const { turtle, segments, error } = run('');
  assert.equal(error, null);
  assert.deepEqual(segments, []);
  assert.deepEqual(turtle, { x: 0, y: 0, heading: 0, visible: true });
});

test('fd 100 draws one segment from (0, 0) to (0, 100)', () => {
  const { turtle, segments, error } = run('fd 100');
  assert.equal(error, null);
  assert.deepEqual(segments, [{ x1: 0, y1: 0, x2: 0, y2: 100, color: 'black', width: 2 }]);
  assert.deepEqual(turtle, { x: 0, y: 100, heading: 0, visible: true });
});

test('names are matched case- and accent-insensitively in both languages', () => {
  const { segments, turtle, error } = run('FD 50 előre 30 e 20 elöre 1 elore 1');
  assert.equal(error, null);
  assert.equal(segments.length, 5);
  assert.deepEqual(turtle, { x: 0, y: 102, heading: 0, visible: true });
});

function assertError(error, code, params, line, col) {
  assert.ok(error instanceof LogoError, `expected a LogoError, got ${error}`);
  assert.equal(error.code, code);
  if (params) assert.deepEqual(error.params, params);
  if (line !== undefined) assert.equal(error.line, line);
  if (col !== undefined) assert.equal(error.col, col);
}

test('an unknown command is a syntax error: nothing is drawn', () => {
  const { segments, turtle, error } = run('fd 10\nfoo 5');
  assertError(error, 'unknownCommand', { name: 'foo' }, 2, 1);
  assert.deepEqual(segments, []);
  assert.deepEqual(turtle, { x: 0, y: 0, heading: 0, visible: true });
});

test('a command without its input: notEnoughInputs', () => {
  const { segments, error } = run('fd 10\nfd');
  assertError(error, 'notEnoughInputs', { name: 'fd' }, 2, 1);
  assert.deepEqual(segments, []);
});

test('a bare value with no command: noCommand', () => {
  assertError(run('100').error, 'noCommand', { value: '100' }, 1, 1);
  assertError(run('fd 10 [fd 10]').error, 'noCommand', { value: '[fd 10]' }, 1, 7);
});

test('a command that outputs nothing used as an input: notAReporter', () => {
  const { segments, error } = run('fd fd 10');
  assertError(error, 'notAReporter', { name: 'fd', caller: 'fd' }, 1, 4);
  assert.deepEqual(segments, []);
  assertError(run('fd foo').error, 'unknownCommand', { name: 'foo' }, 1, 4);
});

test('unbalanced brackets: unmatchedBracket at the lonely bracket', () => {
  assertError(run('fd 10\nfd [10').error, 'unmatchedBracket', { bracket: '[' }, 2, 4);
  assertError(run('fd 10 ]').error, 'unmatchedBracket', { bracket: ']' }, 1, 7);
  assertError(run('fd ]').error, 'unmatchedBracket', { bracket: ']' }, 1, 4);
});

test('an input of the wrong type is a runtime error: what was drawn before stays', () => {
  const { segments, turtle, error } = run('fd 10\nfd [10]');
  assertError(error, 'wrongInputType', { name: 'fd', value: '[10]' }, 2, 4);
  assert.deepEqual(segments, [{ x1: 0, y1: 0, x2: 0, y2: 10, color: 'black', width: 2 }]);
  assert.deepEqual(turtle, { x: 0, y: 10, heading: 0, visible: true });
});

test('fd with a negative number moves the turtle backward without turning it', () => {
  const { segments, turtle, error } = run('fd -10');
  assert.equal(error, null);
  assert.deepEqual(segments, [{ x1: 0, y1: 0, x2: 0, y2: -10, color: 'black', width: 2 }]);
  assert.deepEqual(turtle, { x: 0, y: -10, heading: 0, visible: true });
});

test('lists nested too deeply are a syntax error, not a crash', () => {
  const { segments, error } = run('fd 10\nfd ' + '['.repeat(10000));
  assertError(error, 'tooDeeplyNested', { limit: 100 }, 2, 4 + 100);
  assert.deepEqual(segments, []);
  const deepest = '['.repeat(100) + ']'.repeat(100);
  assertError(run('fd ' + deepest).error, 'wrongInputType', undefined, 1, 4);
});

const BIG = '1e308';

test('a move that would take the turtle out of range is a runtime error at the command', () => {
  const { segments, turtle, error } = run(`fd ${BIG}\nfd ${BIG}`);
  assertError(error, 'turtleTooFar', { name: 'fd' }, 2, 1);
  assert.equal(segments.length, 1);
  assert.equal(turtle.y, 1e308);
});

test('every error has a readable English message that echoes the child\'s words', () => {
  const cases = [
    ['fd @', "I don't understand the character @ here."],
    ['foo 5', "I don't know how to foo."],
    ['fd', 'fd needs more inputs.'],
    ['100', "You gave me 100, but you didn't say what to do with it."],
    ['fd fd 10', "fd doesn't give back a value, so fd can't use it as an input."],
    ['fd [10]', "fd doesn't like [10] as an input."],
    ['fd [10', 'This [ is never closed with a ].'],
    ['fd 10 ]', 'This ] has no [ before it.'],
    ['fd ' + '['.repeat(101), 'Lists can only be nested 100 deep.'],
    [`fd ${BIG} fd ${BIG}`, 'fd would take the turtle too far away.'],
  ];
  for (const [source, message] of cases) assert.equal(run(source).error?.message, message, source);
});
