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

test('any other minus sign is a - token; with a space before and none after, it is unary', () => {
  const minus = (source) => tokenize(source).map(({ type, value, unary, col }) => [type, value, unary, col]);
  assert.deepEqual(minus('fd - 10'), [['word', 'fd', undefined, 1], ['-', '-', undefined, 4], ['number', 10, undefined, 6]]);
  assert.deepEqual(minus('fd 10-5'), [['word', 'fd', undefined, 1], ['number', 10, undefined, 4], ['-', '-', undefined, 6], ['number', 5, undefined, 7]]);
  assert.deepEqual(minus('fd -x'), [['word', 'fd', undefined, 1], ['-', '-', true, 4], ['word', 'x', undefined, 5]]);
  assert.deepEqual(minus('fd -1x'), [['word', 'fd', undefined, 1], ['-', '-', true, 4], ['word', '1x', undefined, 5]]);
  assert.deepEqual(minus('3 -:a (-2'), [['number', 3, undefined, 1], ['-', '-', true, 3], ['variable', 'a', undefined, 4],
    ['(', '(', undefined, 7], ['number', -2, undefined, 8]]);
  assert.deepEqual(minus('[]-1 ]-:a'), [['[', '[', undefined, 1], [']', ']', undefined, 2], ['-', '-', undefined, 3],
    ['number', 1, undefined, 4], [']', ']', undefined, 6], ['-', '-', undefined, 7], ['variable', 'a', undefined, 8]]);
});

test('reads parentheses, the operators + * / and :variables', () => {
  assert.deepEqual(brief(tokenize('(2+:a)*:szám/x')), [
    { type: '(', value: '(', line: 1, col: 1 },
    { type: 'number', value: 2, line: 1, col: 2 },
    { type: '+', value: '+', line: 1, col: 3 },
    { type: 'variable', value: 'a', line: 1, col: 4 },
    { type: ')', value: ')', line: 1, col: 6 },
    { type: '*', value: '*', line: 1, col: 7 },
    { type: 'variable', value: 'szám', line: 1, col: 8 },
    { type: '/', value: '/', line: 1, col: 13 },
    { type: 'word', value: 'x', line: 1, col: 14 },
  ]);
  assert.throws(() => tokenize('print : a'), (error) => error.code === 'unexpectedCharacter' && error.col === 7);
});

test('a :variable name runs to a space, a bracket, a parenthesis, an operator or a comment', () => {
  assert.deepEqual(brief(tokenize(':a:b :x!+1 [:c];d')), [
    { type: 'variable', value: 'a:b', line: 1, col: 1 },
    { type: 'variable', value: 'x!', line: 1, col: 6 },
    { type: '+', value: '+', line: 1, col: 9 },
    { type: 'number', value: 1, line: 1, col: 10 },
    { type: '[', value: '[', line: 1, col: 12 },
    { type: 'variable', value: 'c', line: 1, col: 13 },
    { type: ']', value: ']', line: 1, col: 15 },
  ]);
  assert.deepEqual(brief(tokenize(':a-1 :a*2 :a/2 (:a)')).map((t) => t.type),
    ['variable', '-', 'number', 'variable', '*', 'number', 'variable', '/', 'number', '(', 'variable', ')']);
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
  // When the digits after 1e- do not make a number, the - is a minus sign.
  assert.deepEqual(brief(tokenize('1e-')).map((t) => [t.type, t.col]), [['word', 1], ['-', 3]]);
  assert.deepEqual(brief(tokenize('1e-3x')).map((t) => [t.type, t.col]), [['word', 1], ['-', 3], ['word', 4]]);
});

test('a quoted word is a word token without the quote', () => {
  assert.deepEqual(brief(tokenize('setpc "red tsz "Piros\n["kék]')), [
    { type: 'word', value: 'setpc', line: 1, col: 1 },
    { type: 'quoted', value: 'red', line: 1, col: 7 },
    { type: 'word', value: 'tsz', line: 1, col: 12 },
    { type: 'quoted', value: 'Piros', line: 1, col: 16 },
    { type: '[', value: '[', line: 2, col: 1 },
    { type: 'quoted', value: 'kék', line: 2, col: 2 },
    { type: ']', value: ']', line: 2, col: 6 },
  ]);
});

test('a quoted word runs to a space, a bracket, a parenthesis or a comment, as in Logo', () => {
  assert.deepEqual(brief(tokenize('setpc "light-blue ["a+b]"x;c\n"10')), [
    { type: 'word', value: 'setpc', line: 1, col: 1 },
    { type: 'quoted', value: 'light-blue', line: 1, col: 7 },
    { type: '[', value: '[', line: 1, col: 19 },
    { type: 'quoted', value: 'a+b', line: 1, col: 20 },
    { type: ']', value: ']', line: 1, col: 24 },
    { type: 'quoted', value: 'x', line: 1, col: 25 },
    { type: 'quoted', value: '10', line: 2, col: 1 },
  ]);
  assert.deepEqual(brief(tokenize('"red(x')).map((t) => [t.type, t.col]), [['quoted', 1], ['(', 5], ['word', 6]]);
});

test('a quote followed by a delimiter or the end is the empty quoted word', () => {
  assert.deepEqual(brief(tokenize('setpc "')), [
    { type: 'word', value: 'setpc', line: 1, col: 1 },
    { type: 'quoted', value: '', line: 1, col: 7 },
  ]);
  assert.deepEqual(brief(tokenize('" red ["]"[x];c\n"')), [
    { type: 'quoted', value: '', line: 1, col: 1 },
    { type: 'word', value: 'red', line: 1, col: 3 },
    { type: '[', value: '[', line: 1, col: 7 },
    { type: 'quoted', value: '', line: 1, col: 8 },
    { type: ']', value: ']', line: 1, col: 9 },
    { type: 'quoted', value: '', line: 1, col: 10 },
    { type: '[', value: '[', line: 1, col: 11 },
    { type: 'word', value: 'x', line: 1, col: 12 },
    { type: ']', value: ']', line: 1, col: 13 },
    { type: 'quoted', value: '', line: 2, col: 1 },
  ]);
});

test('= < > are operator tokens; a minus sign after one is still unary', () => {
  assert.deepEqual(tokenize('if :n<5 [stop]').map(({ type, value }) => [type, value]), [
    ['word', 'if'], ['variable', 'n'], ['<', '<'], ['number', 5], ['[', '['], ['word', 'stop'], [']', ']'],
  ]);
  assert.deepEqual(tokenize('1 = -1 > 2').map(({ type, value }) => [type, value]), [
    ['number', 1], ['=', '='], ['number', -1], ['>', '>'], ['number', 2],
  ]);
  assert.deepEqual(tokenize('"a=b').map(({ type, value }) => [type, value]), [['quoted', 'a=b']]);
});
