import { test } from 'node:test';
import assert from 'node:assert/strict';
import { run, seededRandom } from '../src/interpreter.js';
import { LogoError } from '../src/errors.js';

function assertError(error, code, params, line, col) {
  assert.ok(error instanceof LogoError, `expected a LogoError, got ${error}`);
  assert.equal(error.code, code);
  if (params) assert.deepEqual(error.params, params);
  if (line !== undefined) assert.equal(error.line, line);
  if (col !== undefined) assert.equal(error.col, col);
}

function printed(source) {
  const { output, error } = run(source);
  assert.equal(error, null, error?.message);
  return output;
}

test('< > = report true or false, after arithmetic', () => {
  assert.deepEqual(printed('print 1 < 2 print 2 < 1 print 3 > 2 print 2 > 2 print 2 = 2 print 2 = 3'),
    ['true', 'false', 'true', 'false', 'true', 'false']);
  assert.deepEqual(printed('print 1 + 1 = 2 print 2 * 3 > 5 print 1<2 print 10 - 4 < 3 + 3'),
    ['true', 'true', 'true', 'false']);
});

test('= compares numbers by value, words ignoring case, and lists member by member', () => {
  assert.deepEqual(printed('print 0.5 = .5 print "abc = "ABC print "abc = "abd print "3 = 3'),
    ['true', 'true', 'false', 'true']);
  assert.deepEqual(printed('print [a [1 2]] = [A [1 2]] print [1 2] = [1 2 3] print [1] = 1 print [] = []'),
    ['true', 'false', 'false', 'true']);
  assert.deepEqual(printed('make "x 1 + 1 print :x = 2 print 1 < 2 = "true'), ['true', 'true']);
  assert.deepEqual(printed('print [a [1 2]] = [a [1 3]]'), ['false'], 'a nested member differs');
  assert.deepEqual(printed('print 0.1 + 0.2 = 0.3'), ['false'], 'numbers compare exactly');
  assert.deepEqual(printed('print "tör = "tor print "TÖR = "tör'), ['false', 'true'], 'accents count, case does not');
});

test('< and > want numbers: anything else is wrongInputType with the operator', () => {
  const { output, error } = run('print 1\nprint "a < 1');
  assert.deepEqual(output, ['1'], 'what ran before stays');
  assertError(error, 'wrongInputType', { name: '<', value: 'a' }, 2, 7);
  assertError(run('print 1 > [2]').error, 'wrongInputType', { name: '>', value: '[2]' }, 1, 11);
  // The left operand of the second < is the true the first one gave: reported at that <.
  assertError(run('print 1 < 2 < 3').error, 'wrongInputType', { name: '<', value: 'true' }, 1, 9);
});

test('a comparison with a missing operand is notEnoughInputs for the operator', () => {
  assertError(run('print 1 <').error, 'notEnoughInputs', { name: '<' }, 1, 9);
  assertError(run('print = 1').error, 'notEnoughInputs', { name: '=' }, 1, 7);
});

test('in a list used as data, = < > are part of the words they touch', () => {
  assert.deepEqual(printed('print [a<b c = d]'), ['a<b c = d']);
});

const lengths = (segments) => segments.map(({ x1, y1, x2, y2 }) => Math.hypot(x2 - x1, y2 - y1));

test('if runs its list only when the condition is true', () => {
  assert.deepEqual(lengths(run('if 1 < 2 [fd 10]').segments), [10]);
  assert.deepEqual(lengths(run('if 2 < 1 [fd 10]').segments), []);
  assert.deepEqual(lengths(run('ha 1 = 1 [e 10 e 5]').segments), [10, 5]);
  assert.equal(run('if 2 < 1 [fd 10]').error, null);
});

test('ifelse runs the first list when the condition is true, the second otherwise', () => {
  const yes = run('ifelse 1 = 1 [fd 10] [fd 20]');
  assert.equal(yes.error, null);
  assert.deepEqual(lengths(yes.segments), [10]);
  assert.equal(yes.turtle.y, 10);
  assert.deepEqual(lengths(run('hakülönben 1 = 2 [e 10] [e 20]').segments), [20]);
  assert.deepEqual(lengths(run('hakulonben 1 > 2 [e 10] [e 20]').segments), [20]);
});

test('the words true and false work as conditions, in any case', () => {
  assert.deepEqual(printed('if "true [print 1] if "TRUE [print 2] if "false [print 3] make "ok 1 < 2 if :ok [print 4]'),
    ['1', '2', '4']);
});

test('a condition that is not true or false is notABoolean at the condition, after what ran before', () => {
  const { segments, error } = run('fd 5\nif 5 [fd 10]');
  assertError(error, 'notABoolean', { name: 'if', value: '5' }, 2, 4);
  assert.deepEqual(lengths(segments), [5], 'what was drawn before stays');
  assert.equal(error.message, 'if needs true or false here, like the answer to 1 < 2, not 5.');
  assertError(run('ha "igen [e 10]').error, 'notABoolean', { name: 'ha', value: 'igen' }, 1, 4);
  assertError(run('ifelse [1] [fd 1] [fd 2]').error, 'notABoolean', { name: 'ifelse', value: '[1]' }, 1, 8);
});

test('if needs a list of instructions; stop inside it returns from the procedure', () => {
  assertError(run('if 1 < 2 fd 10').error, 'notAList', { name: 'if', value: 'fd' }, 1, 10);
  assertError(run('ifelse 1 < 2 [fd 10]').error, 'notEnoughInputs', { name: 'ifelse' }, 1, 1);
  const { segments, error } = run('to t :n if :n > 1 [fd 1 stop] fd 5 end t 2 t 0');
  assert.equal(error, null);
  assert.deepEqual(lengths(segments), [1, 5]);
});

test('with a fixed seed, repeat 5 [print random 10] prints the same five numbers every run, 0 to 9', () => {
  const first = run('repeat 5 [print random 10]', { random: seededRandom(42) });
  const second = run('repeat 5 [print random 10]', { random: seededRandom(42) });
  assert.equal(first.error, null);
  assert.equal(first.output.length, 5);
  assert.deepEqual(second.output, first.output);
  for (const line of first.output) assert.match(line, /^[0-9]$/);
  const other = run('repeat 5 [print random 10]', { random: seededRandom(7) });
  assert.notDeepEqual(other.output, first.output, 'another seed gives other numbers');
});

test('random n gives every whole number from 0 to n - 1; véletlen works too', () => {
  const { output, error } = run('repeat 200 [print véletlen 3]', { random: seededRandom(1) });
  assert.equal(error, null);
  assert.deepEqual([...new Set(output)].sort(), ['0', '1', '2']);
  assert.deepEqual(run('print random 1').output, ['0']);
});

test('without a random source, run() uses Math.random', () => {
  const original = Math.random;
  try {
    Math.random = () => 0.123;
    assert.deepEqual(run('print random 1000 print random 1000').output, ['123', '123']);
  } finally {
    Math.random = original;
  }
});

test('random takes bounds up to 2^32, which both sources cover; above is wrongInputType', () => {
  const big = 2 ** 32;
  assert.deepEqual(run(`print random ${big}`, { random: () => (big - 1) / big }).output, [String(big - 1)]);
  assert.deepEqual(run(`print random ${big}`, { random: seededRandom(3) }).error, null);
  assertError(run(`print random ${big + 1}`).error, 'wrongInputType', { name: 'random', value: String(big + 1) }, 1, 7);
  assertError(run('print random 10000000000').error, 'wrongInputType', { name: 'random', value: '10000000000' }, 1, 7);
});

test('random n splits the random source into n equal intervals: floor(r * n)', () => {
  const values = [0, 0.24, 0.25, 0.49, 0.5, 0.74, 0.75, 0.99];
  let i = 0;
  const { output, error } = run('repeat 8 [print random 4]', { random: () => values[i++] });
  assert.equal(error, null);
  assert.deepEqual(output, ['0', '0', '1', '1', '2', '2', '3', '3']);
});

test('random needs a whole number above 0', () => {
  assertError(run('print random 0').error, 'wrongInputType', { name: 'random', value: '0' }, 1, 7);
  assertError(run('print random 2.5').error, 'wrongInputType', { name: 'random', value: '2.5' }, 1, 7);
  assertError(run('print random -3').error, 'wrongInputType', { name: 'random', value: '-3' }, 1, 7);
  assertError(run('print random "a').error, 'wrongInputType', { name: 'random', value: 'a' }, 1, 14);
});

test('run() throws a TypeError for a random source that is not a function', () => {
  assert.throws(() => run('fd 1', { random: 0.5 }), TypeError);
});

test('reporters nested too deeply are tooDeeplyNested at the one past the limit, not a crash', () => {
  const { error } = run(`print ${'random '.repeat(2000)}5`);
  assertError(error, 'tooDeeplyNested', { limit: 100, name: 'random' }, 1, 7 + 7 * 100);
  assert.equal(error.message, 'Inputs like random inside other inputs can only be nested 100 deep.');
  assertError(run(`print 1 + ${'- random '.repeat(2000)}5`).error, 'tooDeeplyNested', { limit: 100, name: 'random' });
  // 100 deep parses: it runs, until random 1 gives 0 to the random around it.
  assertError(run(`print ${'random '.repeat(100)}1`).error, 'wrongInputType', { name: 'random', value: '0' }, 1, 7 + 7 * 98);
});

test('ifelse is a command only: as an input it is notAReporter', () => {
  assertError(run('print ifelse 1 = 1 [10] [20]').error, 'notAReporter', { name: 'ifelse', caller: 'print' }, 1, 7);
});

const TREE = 'to tree :n if :n < 5 [stop] fd :n lt 30 tree :n * 0.7 rt 60 tree :n * 0.7 lt 30 bk :n end tree 80';

test('the recursive fractal tree runs and draws 510 segments, ending back at home', () => {
  const { segments, turtle, error } = run(TREE);
  assert.equal(error, null);
  // 80 * 0.7^k is at least 5 for k = 0..7: 255 calls draw, each with fd and bk.
  assert.equal(segments.length, 510);
  assert.deepEqual(lengths(segments.slice(0, 2)).map(Math.round), [80, 56]);
  assert.ok(Math.abs(turtle.x) < 1e-9 && Math.abs(turtle.y) < 1e-9, `at home, not ${turtle.x}, ${turtle.y}`);
  assert.ok(Math.abs(turtle.heading) < 1e-9 || Math.abs(turtle.heading - 360) < 1e-9, `heading ${turtle.heading}`);
});

test('the fractal tree works in Hungarian too', () => {
  const { segments, error } = run(
    'tanuld fa :n ha :n < 5 [állj] e :n b 30 fa :n * 0.7 j 60 fa :n * 0.7 b 30 h :n vége fa 80');
  assert.equal(error, null);
  assert.equal(segments.length, 510);
});
