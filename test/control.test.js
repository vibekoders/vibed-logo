import { test } from 'node:test';
import assert from 'node:assert/strict';
import { run } from '../src/interpreter.js';
import { LogoError } from '../src/errors.js';
import { spawnSync } from 'node:child_process';

// Runs source through run() in a child Node process with a small heap and a time limit, and
// returns the child's result: { status, signal, error: <code or null>, segments: <count> }.
function runInChild(source, { heapMiB = 32, timeout = 10_000 } = {}) {
  const interpreter = new URL('../src/interpreter.js', import.meta.url).href;
  const code = `
    const { run } = await import(${JSON.stringify(interpreter)});
    const { error, segments } = run(process.argv[1]);
    console.log(JSON.stringify({ error: error?.code ?? null, segments: segments.length }));`;
  const child = spawnSync(
    process.execPath,
    [`--max-old-space-size=${heapMiB}`, '--input-type=module', '-e', code, source],
    { timeout, encoding: 'utf8' },
  );
  const result = { status: child.status, signal: child.signal, stderr: child.stderr.slice(0, 500) };
  return child.status === 0 ? { ...result, ...JSON.parse(child.stdout) } : result;
}

function assertError(error, code, params, line, col) {
  assert.ok(error instanceof LogoError, `expected a LogoError, got ${error}`);
  assert.equal(error.code, code);
  if (params) assert.deepEqual(error.params, params);
  if (line !== undefined) assert.equal(error.line, line);
  if (col !== undefined) assert.equal(error.col, col);
}

test('repeat 4 [fd 100 rt 90] draws a square', () => {
  const { segments, turtle, error } = run('repeat 4 [fd 100 rt 90]');
  assert.equal(error, null);
  assert.deepEqual(segments, [
    { x1: 0, y1: 0, x2: 0, y2: 100, color: 'black', width: 2 },
    { x1: 0, y1: 100, x2: 100, y2: 100, color: 'black', width: 2 },
    { x1: 100, y1: 100, x2: 100, y2: 0, color: 'black', width: 2 },
    { x1: 100, y1: 0, x2: 0, y2: 0, color: 'black', width: 2 },
  ]);
  assert.deepEqual(turtle, { x: 0, y: 0, heading: 0, visible: true });
});

test('nested repeats in Hungarian draw the flower: 144 segments', () => {
  const { segments, error } = run('ismételd 36 [ismételd 4 [e 100 j 90] j 10]');
  assert.equal(error, null);
  assert.equal(segments.length, 144);
  assert.equal(run('ism 2 [ism 3 [fd 1]]').segments.length, 6);
});

test('repeat 3 [fd repcount] moves 1, 2, 3 steps', () => {
  const { segments, error } = run('repeat 3 [fd repcount]');
  assert.equal(error, null);
  assert.deepEqual(segments, [
    { x1: 0, y1: 0, x2: 0, y2: 1, color: 'black', width: 2 },
    { x1: 0, y1: 1, x2: 0, y2: 3, color: 'black', width: 2 },
    { x1: 0, y1: 3, x2: 0, y2: 6, color: 'black', width: 2 },
  ]);
});

test('repcount reports the innermost repeat, and the outer one again after it ends', () => {
  const { turtle, error } = run('repeat 2 [repeat 3 [fd repcount] rt 90 fd repcount lt 90]');
  assert.equal(error, null);
  // Each outer round: 1 + 2 + 3 up, then the outer round number to the right.
  assert.deepEqual([turtle.x, turtle.y], [1 + 2, 12]);
});

test('repcount outside a repeat is a runtime error at repcount: what was drawn stays', () => {
  const { segments, error } = run('fd 10\nfd ismszám');
  assertError(error, 'notInsideRepeat', { name: 'ismszám' }, 2, 4);
  assert.equal(segments.length, 1);
  assert.equal(error.message, 'ismszám only works inside a loop.');
  assertError(run('repeat 1 [fd 1] fd repcount').error, 'notInsideRepeat', undefined, 1, 20);
});

test('a value left over in an instruction list is noCommand', () => {
  const { segments, error } = run('repeat 2 [fd 5 repcount]');
  assertError(error, 'noCommand', { value: '1' }, 1, 16);
  assert.equal(segments.length, 1);
});

test('a missing or stray ] is a syntax error at the bracket: nothing runs', () => {
  const open = run('fd 10\nrepeat 4 [fd 10');
  assertError(open.error, 'unmatchedBracket', { bracket: '[' }, 2, 10);
  assert.deepEqual(open.segments, []);
  assertError(run('fd 10 ]').error, 'unmatchedBracket', { bracket: ']' }, 1, 7);
  assertError(run('repeat 2 [fd 10]]').error, 'unmatchedBracket', { bracket: ']' }, 1, 17);
  assertError(run('repeat 2 [repeat 2 [fd 10]').error, 'unmatchedBracket', { bracket: '[' }, 1, 10);
  // Of several unclosed [, the innermost is reported: it is the one nearest the end.
  assertError(run('fd [\n[10').error, 'unmatchedBracket', { bracket: '[' }, 2, 1);
  assertError(run('repeat 2 [fd 1\nrepeat 2 [fd 1').error, 'unmatchedBracket', { bracket: '[' }, 2, 10);
  assertError(run('repeat 2 [repeat 2 [fd 1] [fd 1').error, 'unmatchedBracket', { bracket: '[' }, 1, 27);
  assertError(run('repeat 2 [fd]').error, 'notEnoughInputs', { name: 'fd' }, 1, 11);
  assertError(run('repeat 2 [fd 10 foo]').error, 'unknownCommand', { name: 'foo' }, 1, 17);
});

test('a ] where repeat wants its inputs is a stray bracket, at the bracket', () => {
  assertError(run('fd 10\nrepeat 4 ]').error, 'unmatchedBracket', { bracket: ']' }, 2, 10);
  assertError(run('repeat ]').error, 'unmatchedBracket', { bracket: ']' }, 1, 8);
});

test('a loop body that never runs is still checked before anything runs', () => {
  const { segments, error } = run('fd 5\nrepeat 0 [repeat 1 [fd]]');
  assertError(error, 'notEnoughInputs', { name: 'fd' }, 2, 21);
  assert.deepEqual(segments, []);
});

test('repeat without an instruction list: notAList', () => {
  const { segments, error } = run('fd 10\nrepeat 4 fd 10');
  assertError(error, 'notAList', { name: 'repeat', value: 'fd' }, 2, 10);
  assert.deepEqual(segments, []);
  const late = run('fd 10\nrepeat 4 5');
  assertError(late.error, 'notAList', { name: 'repeat', value: '5' }, 2, 10);
  assert.equal(late.segments.length, 1);
  assert.equal(late.error.message, 'repeat needs a list of instructions in [ ] here, not 5.');
  assertError(run('repeat [fd 10] [fd 10]').error, 'wrongInputType', { name: 'repeat', value: '[fd 10]' }, 1, 8);
});

test('a program that runs too long stops with tooLong and keeps what it drew', () => {
  const { segments, error } = run('repeat 1e7 [fd 1]');
  assertError(error, 'tooLong', { limit: 1000000 }, 1, 13);
  assert.equal(segments.length, 1000000 - 1); // the budget counts repeat too
  assert.equal(error.message, 'The program took too long, so I stopped it.');
});

test('the step budget is configurable and counts primitive calls', () => {
  assert.equal(run('repeat 3 [fd 1 rt 90]', { maxSteps: 7 }).error, null);
  const { segments, error } = run('repeat 3 [fd 1 rt 90]', { maxSteps: 6 });
  assertError(error, 'tooLong', { limit: 6 }, 1, 16);
  assert.equal(segments.length, 3);
});

test('the step budget counts reporter calls too', () => {
  const { segments, error } = run('repeat 2 [fd repcount]', { maxSteps: 3 });
  assertError(error, 'tooLong', { limit: 3 }, 1, 14);
  assert.equal(segments.length, 1);
});

test('a big instruction list is not rebuilt each time it is used', () => {
  // About 20 ms when the list is built once per run; rebuilding it each round takes seconds.
  const body = 'fd 1 '.repeat(5000);
  const started = Date.now();
  const { error } = run(`repeat 1e9 [repeat 0 [${body}]]`, { maxSteps: 100_000 });
  assertError(error, 'tooLong');
  assert.ok(Date.now() - started < 3000, `took ${Date.now() - started} ms`);
});

test('deeply nested instruction lists run in a small heap: the parse tree grows linearly', () => {
  // 20 000 tokens 100 lists deep: copying each list's tokens into every list around it makes
  // about a million token objects, far more than a 32 MiB heap holds.
  const source = 'repeat 0 ['.repeat(100) + 'fd 1 '.repeat(5000) + ']'.repeat(100);
  const result = runInChild(source);
  assert.deepEqual(result, { status: 0, signal: null, stderr: '', error: null, segments: 0 });
});

test('maxSteps must be a nonnegative whole number', () => {
  assertError(run('fd 1', { maxSteps: 0 }).error, 'tooLong', { limit: 0 }, 1, 1);
  for (const maxSteps of [NaN, -1, 1.5, Infinity, 2 ** 53]) {
    assert.throws(() => run('fd 1', { maxSteps }), RangeError, String(maxSteps));
  }
  for (const maxSteps of ['10', null]) {
    assert.throws(() => run('fd 1', { maxSteps }), TypeError, String(maxSteps));
  }
});

test('repeats nested too deeply are a syntax error, not a crash', () => {
  const { error } = run('repeat 1 ['.repeat(10000) + 'fd 1' + ']'.repeat(10000));
  assertError(error, 'tooDeeplyNested', { limit: 100 }, 1, 10 * 100 + 10);
  const deepest = 'repeat 1 ['.repeat(100) + 'fd 1' + ']'.repeat(100);
  assert.equal(run(deepest).segments.length, 1);
});

test('repeat rounds a fractional count down and runs a count below 1 zero times', () => {
  assert.equal(run('repeat 2.9 [fd 1]').segments.length, 2);
  assert.equal(run('repeat 0 [fd 1]').segments.length, 0);
  assert.equal(run('repeat -3 [fd 1]').segments.length, 0);
});

test('repeat with an empty list finishes at once, however big the count', () => {
  // In a child process with a time limit, so a regression fails instead of hanging the suite.
  const result = runInChild(`repeat 1${'0'.repeat(300)} []`, { timeout: 5000 });
  assert.deepEqual(result, { status: 0, signal: null, stderr: '', error: null, segments: 0 });
});
