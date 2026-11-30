import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_DEPTH, run } from '../src/interpreter.js';
import { LogoError } from '../src/errors.js';

function assertError(error, code, params, line, col) {
  assert.ok(error instanceof LogoError, `expected a LogoError, got ${error}`);
  assert.equal(error.code, code);
  if (params) assert.deepEqual(error.params, params);
  if (line !== undefined) assert.equal(error.line, line);
  if (col !== undefined) assert.equal(error.col, col);
}

const lengths = (segments) => segments.map(({ x1, y1, x2, y2 }) => Math.hypot(x2 - x1, y2 - y1));

test('to square :s repeat 4 [fd :s rt 90] end square 50 draws four segments of 50', () => {
  const { segments, turtle, error } = run('to square :s repeat 4 [fd :s rt 90] end square 50');
  assert.equal(error, null);
  assert.deepEqual(lengths(segments), [50, 50, 50, 50]);
  assert.deepEqual(turtle, { x: 0, y: 0, heading: 0, visible: true });
});

test('a procedure can be called above its definition', () => {
  const { segments, error } = run('square 30\nto square :s\n  repeat 4 [fd :s rt 90]\nend');
  assert.equal(error, null);
  assert.deepEqual(lengths(segments), [30, 30, 30, 30]);
});

test('inputs are local: the caller\'s variable comes back after the call', () => {
  const { output, error } = run('to show :a print :a end make "a 1 show 2 print :a');
  assert.equal(error, null);
  assert.deepEqual(output, ['2', '1']);
  assertError(run('to show :b print :b end show 2 print :b').error, 'unsetVariable', { name: 'b' }, 1, 38);
});

test('scope is dynamic: a procedure sees the inputs of the procedures that called it', () => {
  const { output, error } = run('to outer :x inner end to inner print :x end outer 7');
  assert.equal(error, null);
  assert.deepEqual(output, ['7']);
});

test('make changes the innermost binding: an input stays local, a new name is global', () => {
  const { output, error } = run('to f :a make "a 5 make "g 6 print :a end make "a 1 f 2 print :a print :g');
  assert.equal(error, null);
  assert.deepEqual(output, ['5', '1', '6']);
});

test('make in a callee changes its caller\'s input, not the global of the same name', () => {
  const { output, error } = run('to outer :x inner print :x end to inner make "x 2 end make "x 1 outer 5 print :x');
  assert.equal(error, null);
  assert.deepEqual(output, ['2', '1']);
});

test('procedure names and inputs are case- and accent-insensitive', () => {
  const { segments, error } = run('to Négyzet :Oldal repeat 4 [fd :oldal rt 90] end NEGYZET 20 négyzet 10');
  assert.equal(error, null);
  assert.deepEqual(lengths(segments), [20, 20, 20, 20, 10, 10, 10, 10]);
});

test('to t fd 10 stop fd 10 end t moves 10', () => {
  const { segments, turtle, error } = run('to t fd 10 stop fd 10 end t');
  assert.equal(error, null);
  assert.deepEqual(lengths(segments), [10]);
  assert.equal(turtle.y, 10);
});

test('stop inside a repeat returns from the whole procedure; állj works too', () => {
  const { segments, output, error } = run('to t repeat 5 [fd 1 állj] print 1 end t print repcount + 0', {});
  assert.deepEqual(lengths(segments), [1]);
  assert.deepEqual(output, []);
  // The repeat that stop left is not running any more.
  assertError(error, 'notInsideRepeat');
});

test('stop leaving a list gives its depth back: many shallow calls do not add up to tooDeep', () => {
  const { output, error } = run('to p repeat 1 [stop] end repeat 600 [p] print 1');
  assert.equal(error, null);
  assert.deepEqual(output, ['1']);
});

test('stop returns only from the innermost procedure', () => {
  const { output, error } = run('to inner print 1 stop print 2 end to outer inner print 3 end outer');
  assert.equal(error, null);
  assert.deepEqual(output, ['1', '3']);
});

test('stop outside a procedure is notInsideProcedure, after what ran before it', () => {
  const { segments, error } = run('fd 10\nstop');
  assertError(error, 'notInsideProcedure', { name: 'stop' }, 2, 1);
  assert.deepEqual(lengths(segments), [10]);
  assertError(run('repeat 2 [állj]').error, 'notInsideProcedure', { name: 'állj' }, 1, 11);
});

test('stop after a procedure that stopped is notInsideProcedure again', () => {
  assertError(run('to p stop end p stop').error, 'notInsideProcedure', { name: 'stop' }, 1, 17);
});

test('runaway recursion stops with tooDeep or tooLong after drawing segments of growing length', () => {
  const { segments, error } = run('to spiral :n fd :n rt 90 spiral :n + 5 end spiral 5');
  assert.ok(['tooDeep', 'tooLong'].includes(error?.code), `got ${error}`);
  const drawn = lengths(segments);
  assert.ok(drawn.length > 10);
  drawn.slice(1).forEach((length, i) => assert.equal(length, drawn[i] + 5));
});

test('the depth limit stops recursion with tooDeep at the call that goes too deep', () => {
  const { segments, error } = run('to f :n\nfd 1 f :n + 1\nend\nf 1');
  assertError(error, 'tooDeep', { name: 'f', limit: MAX_DEPTH }, 2, 6);
  assert.equal(segments.length, MAX_DEPTH);
});

test('the depth limit comes before the JavaScript stack overflows, even inside many lists', () => {
  const lists = (n, body) => 'repeat 1 ['.repeat(n) + body + ']'.repeat(n);
  for (const source of [
    'to f f end f',
    `to f :n make "x :n ${lists(3, 'f (((:n + 1)))')} end f 0`,
    `to f ${lists(99, 'f')} end f`,
    `to f ${lists(99, 'g')} end to g ${lists(99, 'f')} end f`,
  ]) {
    assertError(run(source, { maxSteps: 1e9 }).error, 'tooDeep');
  }
});

test('lists running inside each other count towards the depth limit: repeat reports tooDeep', () => {
  // Each f runs at levels 3k + 1 (f), 3k + 2 (the outer list) and 3k + 3 (the inner list), so
  // with MAX_DEPTH = 3k + 2 it is the inner repeat whose list would go one level too deep.
  assert.equal(MAX_DEPTH % 3, 2);
  const { error } = run('to f\nrepeat 1 [repeat 1 [f]]\nend\nf');
  assertError(error, 'tooDeep', { name: 'repeat', limit: MAX_DEPTH }, 2, 11);
});

test('the step budget stops runaway recursion and procedures that do nothing', () => {
  const { segments, error } = run('to f fd 1 f end f', { maxSteps: 50 });
  assertError(error, 'tooLong', { limit: 50 });
  assert.ok(segments.length > 10);
  assertError(run('to p end repeat 1001 [p]', { maxSteps: 1000 }).error, 'tooLong', { limit: 1000 }, 1, 23);
});

test('to fd :x end is a primitiveRedefined syntax error at the name: nothing runs', () => {
  const { segments, error } = run('fd 10\nto fd :x end');
  assertError(error, 'primitiveRedefined', { name: 'fd' }, 2, 4);
  assert.deepEqual(segments, []);
  assertError(run('tanuld ELŐRE end').error, 'primitiveRedefined', { name: 'ELŐRE' }, 1, 8);
  assertError(run('to stop end').error, 'primitiveRedefined', { name: 'stop' });
});

test('a missing end is a syntax error at the to', () => {
  const { segments, error } = run('fd 10\nto square :s\nrepeat 4 [fd :s rt 90]\nsquare 50');
  assertError(error, 'missingEnd', { name: 'square', end: 'end' }, 2, 1);
  assert.deepEqual(segments, []);
  assertError(run('tanuld négyzet e 10').error, 'missingEnd', { name: 'négyzet', end: 'vége' }, 1, 1);
});

test('a to before the end of the one above means that one has no end', () => {
  assertError(run('to a fd 10\nto b fd 20 end').error, 'missingEnd', { name: 'a', end: 'end' }, 1, 1);
});

test('an unclosed [ inside a procedure is reported at the [, not as a missing end', () => {
  assertError(run('to a repeat 2 [fd 10 end a').error, 'unmatchedBracket', { bracket: '[' }, 1, 15);
});

test('an end without a to before it is endWithoutTo', () => {
  assertError(run('fd 10 end').error, 'endWithoutTo', { name: 'end' }, 1, 7);
  assertError(run('to a fd 10 end vége').error, 'endWithoutTo', { name: 'vége' }, 1, 16);
  assertError(run('repeat 2 [fd 10 end]').error, 'endWithoutTo', { name: 'end' }, 1, 17);
});

test('to inside a list, an expression or another procedure is misplacedTo', () => {
  assertError(run('repeat 2 [to a end]').error, 'misplacedTo', { name: 'to' }, 1, 11);
  assertError(run('print tanuld a end').error, 'misplacedTo', { name: 'tanuld' }, 1, 7);
  assertError(run('(to a end)').error, 'misplacedTo', { name: 'to' }, 1, 2);
  assertError(run('to a repeat 1 [to b end] end').error, 'misplacedTo', { name: 'to' }, 1, 16);
});

test('inputs are only on the to line: a :name on the next line is the body', () => {
  assertError(run('to show :n\n  :n\nend\nshow 20').error, 'noCommand', { value: '20' }, 2, 3);
  const { output, error } = run('to show :a :b\nprint :a + :b\nend\nshow 1 2');
  assert.equal(error, null);
  assert.deepEqual(output, ['3']);
});

test('to inside parentheses in a procedure is misplacedTo at that to, not a missing end', () => {
  assertError(run('to outer\n  (to inner end)\nend').error, 'misplacedTo', { name: 'to' }, 2, 4);
});

test('to used as an input inside a procedure is misplacedTo at that to, not a missing end', () => {
  assertError(run('to p\n  print to q\nend\np').error, 'misplacedTo', { name: 'to' }, 2, 9);
});

test('a procedure needs a name that is a word', () => {
  assertError(run('to').error, 'notEnoughInputs', { name: 'to' }, 1, 1);
  assertError(run('to 5 fd 5 end').error, 'wrongInputType', { name: 'to', value: '5' }, 1, 4);
  assertError(run('to :a fd 5 end').error, 'wrongInputType', { name: 'to', value: ':a' }, 1, 4);
  assertError(run('to "a fd 5 end').error, 'wrongInputType', { name: 'to', value: '"a' }, 1, 4);
});

test('the name must be on the line of the to', () => {
  const { segments, error } = run('to\nline fd 10\nend\nline');
  assertError(error, 'notEnoughInputs', { name: 'to' }, 1, 1);
  assert.deepEqual(segments, []);
  assertError(run('fd 1 tanuld\nvonal fd 10\nvége').error, 'notEnoughInputs', { name: 'tanuld' }, 1, 6);
});

test('a procedure cannot be defined twice', () => {
  assertError(run('to a fd 1 end\nto A fd 2 end').error, 'procedureDefinedTwice', { name: 'A' }, 2, 4);
});

test('a call that runs into the end lacks inputs', () => {
  assertError(run('to a fd end').error, 'notEnoughInputs', { name: 'fd' }, 1, 6);
  assertError(run('to a :x end a').error, 'notEnoughInputs', { name: 'a' }, 1, 13);
  assertError(run('to a (fd 10 end print (1)').error, 'unmatchedBracket', { bracket: '(' }, 1, 6);
});

test('a procedure is a command: it gives nothing back', () => {
  assertError(run('to a end fd a').error, 'notAReporter', { name: 'a', caller: 'fd' }, 1, 13);
  assertError(run('to a end repeat 2 a').error, 'notAList', { name: 'repeat', value: 'a' }, 1, 19);
});

test('a procedure takes a quoted word and a list as inputs', () => {
  const { output, error } = run('to show :w :l print :w print :l end show "hello [a b c]');
  assert.equal(error, null);
  assert.deepEqual(output, ['hello', 'a b c']);
});

test('to and end inside a list used as data are just words', () => {
  const { output, error } = run('print [to a end]');
  assert.equal(error, null);
  assert.deepEqual(output, ['to a end']);
});

test('Hungarian keywords, with and without accents: tanuld ... vége', () => {
  for (const source of [
    'tanuld négyzet :a ismételd 4 [e :a j 90] vége négyzet 30',
    'tanuld negyzet :a ismeteld 4 [e :a j 90] vege negyzet 30',
  ]) {
    const { segments, error } = run(source);
    assert.equal(error, null, source);
    assert.deepEqual(lengths(segments), [30, 30, 30, 30], source);
  }
});

test('a recursive procedure with stop draws a whole fractal tree', () => {
  // Without conditions (#8), repeat :levels is the base case: it runs nothing at level 0.
  const source = `
    to tree :size :levels
      fd :size lt 30 branch :size * 0.7 :levels - 1 rt 60 branch :size * 0.7 :levels - 1 lt 30 bk :size
    end
    to branch :size :levels
      repeat :levels [tree :size :levels stop]
    end
    tree 50 4`;
  const { segments, turtle, error } = run(source);
  assert.equal(error, null);
  // 1 + 2 + 4 + 8 trunks, each drawn there and back.
  assert.equal(segments.length, 2 * 15);
  // Back where it started.
  assert.ok(Math.abs(turtle.x) < 1e-9 && Math.abs(turtle.y) < 1e-9, `${turtle.x}, ${turtle.y}`);
});
