import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tokenize } from '../src/lexer.js';
import { LogoError } from '../src/errors.js';

const brief = (tokens) => tokens.map(({ type, value, line, col }) => ({ type, value, line, col }));

test('keeps a Hungarian word as one word and reads numbers, with line and column', () => {
  assert.deepEqual(brief(tokenize('előre 100\n  e 2.5')), [
    { type: 'word', value: 'előre', line: 1, col: 1 },
    { type: 'number', value: 100, line: 1, col: 7 },
    { type: 'word', value: 'e', line: 2, col: 3 },
    { type: 'number', value: 2.5, line: 2, col: 5 },
  ]);
});

test('reads [ and ] as tokens and skips ; comments to the end of the line', () => {
  assert.deepEqual(brief(tokenize('; a square\nfd [10]; done\n')), [
    { type: 'word', value: 'fd', line: 2, col: 1 },
    { type: '[', value: '[', line: 2, col: 4 },
    { type: 'number', value: 10, line: 2, col: 5 },
    { type: ']', value: ']', line: 2, col: 7 },
  ]);
});

test('rejects an unexpected character with its position', () => {
  assert.throws(() => tokenize('fd 10\nfd @'), (error) => {
    assert.ok(error instanceof LogoError);
    assert.equal(error.code, 'unexpectedCharacter');
    assert.deepEqual(error.params, { char: '@' });
    assert.equal(error.line, 2);
    assert.equal(error.col, 4);
    return true;
  });
});

test('reports a character outside the basic plane whole', () => {
  assert.throws(() => tokenize('fd 😀'), (error) => {
    assert.deepEqual(error.params, { char: '😀' });
    assert.equal(error.col, 4);
    return true;
  });
});

test('CR, LF and CRLF all end a line, also after a comment', () => {
  const lines = (source) => tokenize(source).map(({ value, line, col }) => [value, line, col]);
  assert.deepEqual(lines('fd 1\rfd 2\r\nfd 3\nfd 4'), [
    ['fd', 1, 1], [1, 1, 4], ['fd', 2, 1], [2, 2, 4], ['fd', 3, 1], [3, 3, 4], ['fd', 4, 1], [4, 4, 4],
  ]);
  assert.deepEqual(lines('; note\rfd 1;x\r\nfd 2'), [['fd', 2, 1], [1, 2, 4], ['fd', 3, 1], [2, 3, 4]]);
});

test('a letter outside the basic plane is part of a word; columns count characters', () => {
  assert.deepEqual(brief(tokenize('𝒜b 𐐀 fd')), [
    { type: 'word', value: '𝒜b', line: 1, col: 1 },
    { type: 'word', value: '𐐀', line: 1, col: 4 },
    { type: 'word', value: 'fd', line: 1, col: 6 },
  ]);
});

test('a minus sign right before a number at the start of a token makes it negative', () => {
  assert.deepEqual(brief(tokenize('fd -10 [-.5]')), [
    { type: 'word', value: 'fd', line: 1, col: 1 },
    { type: 'number', value: -10, line: 1, col: 4 },
    { type: '[', value: '[', line: 1, col: 8 },
    { type: 'number', value: -0.5, line: 1, col: 9 },
    { type: ']', value: ']', line: 1, col: 12 },
  ]);
});

test('any other minus sign is still an unexpected character', () => {
  for (const [source, col] of [['fd - 10', 4], ['fd 10-5', 6], ['fd -x', 4], ['fd -1x', 4]]) {
    assert.throws(() => tokenize(source), (error) => {
      assert.equal(error.code, 'unexpectedCharacter', source);
      assert.deepEqual(error.params, { char: '-' }, source);
      assert.equal(error.col, col, source);
      return true;
    });
  }
});

test('a number may have an exponent: 1e7, 2.5e-3, -1E2', () => {
  assert.deepEqual(brief(tokenize('1e7 2.5e-3 -1E2 .5e1')), [
    { type: 'number', value: 1e7, line: 1, col: 1 },
    { type: 'number', value: 2.5e-3, line: 1, col: 5 },
    { type: 'number', value: -100, line: 1, col: 12 },
    { type: 'number', value: 5, line: 1, col: 17 },
  ]);
  // Anything else that starts with digits is still a word.
  assert.deepEqual(brief(tokenize('1e 1e7x 10abc')).map((t) => t.type), ['word', 'word', 'word']);
  for (const source of ['1e-', '1e-3x']) {
    assert.throws(() => tokenize(source), (error) => error.code === 'unexpectedCharacter' && error.col === 3);
  }
});
