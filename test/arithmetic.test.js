import { test } from 'node:test';
import assert from 'node:assert/strict';
import { run } from '../src/interpreter.js';
import { LogoError } from '../src/errors.js';

function assertError(error, code, params, line, col) {
  assert.ok(error instanceof LogoError, `expected a LogoError, got ${error}`);
  assert.equal(error.code, code);
  if (params) assert.deepEqual(error.params, params);
  if (line !== undefined) assert.equal(error.line, line);
  if (col !== undefined) assert.equal(error.col, col);
}

const printed = (source) => {
  const { output, error } = run(source);
  assert.equal(error, null, `${source}: ${error?.message}`);
  return output;
};

test('print 2 + 3 * 4 prints 14: * and / before + and -', () => {
  assert.deepEqual(printed('print 2 + 3 * 4'), ['14']);
});

test('parentheses group first; - and / work left to right', () => {
  assert.deepEqual(printed('print (2 + 3) * 4'), ['20']);
  assert.deepEqual(printed('print 2 + 12 / 3 print 12 / 3 - 2'), ['6', '2']);
  assert.deepEqual(printed('print 10 - 2 - 3 print 24 / 4 / 2 print ((1 + 1)) * (3)'), ['5', '3', '6']);
  // Within one precedence level, operators work left to right: + does not bind tighter than -.
  assert.deepEqual(printed('print 12 - 3 + 2 print 24 / 4 * 2'), ['11', '12']);
  assert.deepEqual(printed('print 1 / 4 print 0.1 + 0.2 print 1 / 3'), ['0.25', '0.3', '0.333333333333333']);
});

test('a unary minus binds tightest: print -3 + 5 prints 2, - 3 + 4 is (-3) + 4', () => {
  assert.deepEqual(printed('print -3 + 5'), ['2']);
  assert.deepEqual(printed('print - 3 + 4 print 2 * -3 print 2*-3 print 2 - -3 print - - 3 print -(2 + 3)'),
    ['1', '-6', '-6', '5', '3', '-5']);
});

// UCBLogo: a minus sign is a subtraction after a complete expression, unless it has a space
// before it and none after it; then (and wherever no complete expression comes before it) it
// is a unary minus.
test('the minus sign follows UCBLogo: fd -10, fd - 10, 3 - 1, 3-1 and 3 -1', () => {
  assert.equal(run('fd -10').turtle.y, -10);
  assert.equal(run('fd - 10').turtle.y, -10, 'nothing to subtract from: unary');
  assert.deepEqual(printed('print 3 - 1 print 3-1 print 3- (1)'), ['2', '2', '2']);
  // 3 -1 is two values, 3 and -1: print takes the 3, and nobody takes the -1.
  const { output, error } = run('print 3 -1');
  assert.deepEqual(output, ['3']);
  assertError(error, 'noCommand', { value: '-1' }, 1, 9);
  assertError(run('make "a 5 print 3 -:a').error, 'noCommand', { value: '-5' }, 1, 19);
  // Right after ] or ) with no space, a minus sign is a subtraction: [fd 5]-1 subtracts from a
  // list, so repeat fails before it draws anything.
  const afterList = run('repeat 2 [fd 5]-1');
  assertError(afterList.error, 'wrongInputType', { name: '-', value: '[fd 5]' }, 1, 10);
  assert.deepEqual(afterList.segments, []);
  assert.deepEqual(printed('print (3)-1 make "a 5 print (:a)-:a'), ['2', '0']);
});

test('make "side 50 repeat 4 [fd :side * 2 rt 90] draws a square of 100', () => {
  const { segments, turtle, error } = run('make "side 50 repeat 4 [fd :side * 2 rt 90]');
  assert.equal(error, null);
  assert.deepEqual(segments, [
    { x1: 0, y1: 0, x2: 0, y2: 100, color: 'black', width: 2 },
    { x1: 0, y1: 100, x2: 100, y2: 100, color: 'black', width: 2 },
    { x1: 100, y1: 100, x2: 100, y2: 0, color: 'black', width: 2 },
    { x1: 100, y1: 0, x2: 0, y2: 0, color: 'black', width: 2 },
  ]);
  assert.deepEqual(turtle, { x: 0, y: 0, heading: 0, visible: true });
});

test('legyen and ki in Hungarian; make again changes the value', () => {
  assert.deepEqual(printed('legyen "a 10 ki :a'), ['10']);
  assert.deepEqual(printed('make "a 1 make "a :a + 1 pr :a'), ['2']);
  assert.deepEqual(printed('make "w "hello make "l [1 [2 3]] print :w print :l print []'), ['hello', '1 [2 3]', '']);
});

test('in a list as data, 2+3 stays one word; run as instructions, it is still 2 + 3', () => {
  assert.deepEqual(printed('print [2+3] print [a*b :x-1 fd -:a 3 -1 3-1 [1/2]] print [2 + 3]'),
    ['2+3', 'a*b :x-1 fd -:a 3 -1 3-1 [1/2]', '2 + 3']);
  assert.deepEqual(printed('repeat 2 [print 2+3]'), ['5', '5']);
  // Only spaces and brackets end a word in a list: touching parentheses are part of it.
  assert.deepEqual(printed('print [a(b) (c) ( d ) fd (2+3)-1 [(e)]f] repeat 1 [print (2+3)*2]'),
    ['a(b) (c) ( d ) fd (2+3)-1 [(e)] f', '10']);
  assertError(run('repeat 2 [fd 2+3]-1').error, 'wrongInputType', { name: '-', value: '[fd 2+3]' }, 1, 10);
});

test('variable names are case- and accent-insensitive, like command names', () => {
  assert.deepEqual(printed('legyen "szám 5 kiír :szam'), ['5']);
  assert.deepEqual(printed('make "Side 7 print :SIDE print :sidE'), ['7', '7']);
  assert.deepEqual(printed('make "a:b 7 print :a:b'), ['7']);
});

test('make refuses a name that :name could not read back, after what ran before', () => {
  const { segments, error } = run('fd 5\nmake "side-length 5');
  assertError(error, 'badVariableName', { name: 'make', value: 'side-length' }, 2, 1);
  assert.equal(segments.length, 1, 'what was drawn before stays');
  assert.equal(error.message,
    'side-length can\'t be the name of a variable: :side-length would not read it. Leave out spaces, [ ] ( ) ; and + - * / = < >.');
  assertError(run('legyen "a+b 1').error, 'badVariableName', { name: 'legyen', value: 'a+b' }, 1, 1);
  assertError(run('make "a=b 1').error, 'badVariableName', { name: 'make', value: 'a=b' });
  assertError(run('make " 1').error, 'badVariableName', { name: 'make', value: '' });
  assert.equal(run('make " 1').error.message, 'A variable needs a name.');
  assert.deepEqual(printed('make "side_length 5 make 7 8 make "a.b? 9 print :side_length print :7 print :a.b?'), ['5', '8', '9']);
});

test('reading a variable that has no value is a runtime error at the variable', () => {
  const { segments, error } = run('fd 10\nfd :nothing');
  assertError(error, 'unsetVariable', { name: 'nothing' }, 2, 4);
  assert.equal(segments.length, 1, 'what was drawn before stays');
  assert.equal(error.message, ':nothing has no value yet.');
  // Every run starts with no variables.
  assert.deepEqual(printed('make "kept 5 print :kept'), ['5']);
  assertError(run('print :kept').error, 'unsetVariable', { name: 'kept' }, 1, 7);
});

test('dividing by zero is a runtime error at the /', () => {
  const { output, error } = run('print 1\nprint 1 / 0');
  assertError(error, 'divideByZero', { name: '/' }, 2, 9);
  assert.deepEqual(output, ['1'], 'what was printed before stays');
  assert.equal(error.message, "I can't divide by zero.");
  assertError(run('make "z 0 fd 10 / (:z * 2)').error, 'divideByZero', undefined, 1, 17);
});

test('arithmetic needs numbers: wrongInputType names the operator, at the bad value', () => {
  assertError(run('print "a + 1').error, 'wrongInputType', { name: '+', value: 'a' }, 1, 7);
  assertError(run('print 1 * [2]').error, 'wrongInputType', { name: '*', value: '[2]' }, 1, 11);
  assertError(run('print - "x').error, 'wrongInputType', { name: '-', value: 'x' }, 1, 9);
  assertError(run('make "w "abc print 2 - :w').error, 'wrongInputType', { name: '-', value: 'abc' }, 1, 24);
});

test('a result too big for a number is a runtime error at the operator', () => {
  assertError(run('print 1e308 * 10').error, 'numberTooBig', { name: '*' }, 1, 13);
  assertError(run('print -1e308 - 1e308').error, 'numberTooBig', { name: '-' }, 1, 14);
});

test('a number written too big is a runtime error at the number, also inside a list', () => {
  const { output, error } = run('print 1\nprint 1e309');
  assertError(error, 'numberTooBig', {}, 2, 7);
  assert.deepEqual(output, ['1']);
  assertError(run('fd -1e309').error, 'numberTooBig', {}, 1, 4);
  assertError(run('print [1 [-1e400]]').error, 'numberTooBig', {}, 1, 11);
  assertError(run('repeat 2 [fd 1e309]').error, 'numberTooBig', {}, 1, 14);
});

test('a number written too big in an instruction list fails only when the list reaches it', () => {
  const { segments, error } = run('repeat 1 [fd 5 print 1e309]');
  assertError(error, 'numberTooBig', {}, 1, 22);
  assert.equal(segments.length, 1, 'what was drawn before stays');
  assert.deepEqual(printed('repeat 0 [print 1e309] print 1'), ['1']);
  assertError(run('repeat 1 [fd 5 print [1e309]]').error, 'numberTooBig', {}, 1, 23);
});

test('an operator without its inputs, or a command as its input, is a syntax error', () => {
  const missing = run('fd 10\nprint 2 +');
  assertError(missing.error, 'notEnoughInputs', { name: '+' }, 2, 9);
  assert.deepEqual(missing.segments, [], 'nothing runs');
  assertError(run('print * 3').error, 'notEnoughInputs', { name: '*' }, 1, 7);
  assertError(run('repeat 2 [print 1 -]').error, 'notEnoughInputs', { name: '-' }, 1, 19);
  assertError(run('print 2 + fd 10').error, 'notAReporter', { name: 'fd', caller: '+' }, 1, 11);
  assertError(run('pu + 3').error, 'notAReporter', { name: 'pu', caller: '+' }, 1, 1);
});

test('unbalanced or empty parentheses are syntax errors at the parenthesis', () => {
  assertError(run('fd 10\nprint (2 + 3').error, 'unmatchedBracket', { bracket: '(' }, 2, 7);
  assertError(run('repeat 2 [print (2]').error, 'unmatchedBracket', { bracket: '(' }, 1, 17);
  assertError(run('print 2 + 3)').error, 'unmatchedBracket', { bracket: ')' }, 1, 12);
  assertError(run('fd )').error, 'unmatchedBracket', { bracket: ')' }, 1, 4);
  assertError(run('print ()').error, 'emptyParentheses', {}, 1, 7);
  assertError(run('print (2 3)').error, 'tooMuchInParentheses', {}, 1, 7);
  assertError(run('print (2 +)').error, 'notEnoughInputs', { name: '+' }, 1, 10);
  assertError(run('print (fd 10)').error, 'notAReporter', { name: 'fd', caller: 'print' }, 1, 8);
  assert.equal(run('(fd 10)').turtle.y, 10, 'a command in parentheses is still a command');
  assert.equal(run('print (2 + 3').error.message, 'This ( is never closed with a ).');
  assert.equal(run('print 3)').error.message, 'This ) has no ( before it.');
});

test('a value that nobody uses is noCommand, after what came before it ran', () => {
  const { output, error } = run('print 1\n2 + 3');
  assertError(error, 'noCommand', { value: '5' }, 2, 1);
  assert.deepEqual(output, ['1']);
  assertError(run('make "a 4 :a').error, 'noCommand', { value: '4' }, 1, 11);
});

test('parentheses nested too deeply are a syntax error, not a crash', () => {
  const deep = (n) => `print ${'('.repeat(n)}1${')'.repeat(n)}`;
  assert.deepEqual(printed(deep(100)), ['1']);
  const { error } = run(deep(100000));
  assertError(error, 'tooDeeplyNested', { limit: 100, bracket: '(' }, 1, 7 + 100);
  assert.equal(error.message, 'Parentheses and lists can only be nested 100 deep.');
  // Lists and parentheses count together.
  const mixed = (parens) => `${'repeat 1 ['.repeat(50)}print ${'('.repeat(parens)}1${')'.repeat(parens)}${']'.repeat(50)}`;
  assert.deepEqual(printed(mixed(50)), ['1']);
  assertError(run(mixed(60)).error, 'tooDeeplyNested', { limit: 100, bracket: '(' }, 1, 10 * 50 + 6 + 51);
});

test('long chains of operators and of minus signs run without deep recursion', () => {
  assert.deepEqual(printed(`print 0${' + 1'.repeat(100000)}`), ['100000']);
  assert.deepEqual(printed(`print ${'- '.repeat(100001)}1`), ['-1']);
});

test('a list from a variable is not run as instructions yet: notAList, not a crash', () => {
  const { segments, error } = run('make "body [fd 10]\nfd 5\nrepeat 2 :body');
  assertError(error, 'notAList', { name: 'repeat', value: '[fd 10]' }, 3, 10);
  assert.equal(segments.length, 1);
});

test('make wants a word as the name: a list is wrongInputType at the list', () => {
  const { output, error } = run('make [side] 50 print :side');
  assertError(error, 'wrongInputType', { name: 'make', value: '[side]' }, 1, 6);
  assert.deepEqual(output, []);
});

test('an unclosed ( with more after it is unmatchedBracket at the (, not tooMuchInParentheses', () => {
  assertError(run('fd (10\nrt 90').error, 'unmatchedBracket', { bracket: '(' }, 1, 4);
  assertError(run('repeat 2 [fd (10 rt 90] fd 5)').error, 'unmatchedBracket', { bracket: '(' }, 1, 14);
  assertError(run('print (2 3)').error, 'tooMuchInParentheses', {}, 1, 7);
  assertError(run('print (2 (3) 4)').error, 'tooMuchInParentheses', {}, 1, 7);
});

test('punctuation is part of a word in a data list, but still an error when the list runs', () => {
  assert.deepEqual(printed('print [Hello, world!] print [a,b @ !! [x,]]'), ['Hello, world!', 'a,b @ !! [x,]']);
  assertError(run('fd 5 repeat 2 [fd 10,]').error, 'unexpectedCharacter', { char: ',' }, 1, 21);
  assertError(run('repeat 2 [fd ,]').error, 'unexpectedCharacter', { char: ',' }, 1, 14);
  assertError(run('print [a] , 1').error, 'unexpectedCharacter', { char: ',' }, 1, 11);
});
