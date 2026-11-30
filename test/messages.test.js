// Error messages: every LogoError code has a message in Hungarian and in English (in
// src/i18n.js), with its params filled in, and unknown commands suggest a close name.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { errorMessages, formatMessage, languages } from '../src/i18n.js';
import { run } from '../src/interpreter.js';

const SRC = new URL('../src/', import.meta.url);

// Every error code thrown anywhere in src/: the literal first argument of each LogoError, and
// the quoted codes a variable code is picked from (`const code = x ? 'notAList' : 'wrongInputType'`).
function thrownCodes() {
  const codes = new Set();
  for (const file of readdirSync(SRC).filter((name) => name.endsWith('.js'))) {
    const source = readFileSync(new URL(file, SRC), 'utf8');
    for (const [, code] of source.matchAll(/LogoError\(\s*'(\w+)'/g)) codes.add(code);
    for (const [, choice] of source.matchAll(/\bcode = ([^;]+);/g)) {
      for (const [, code] of choice.matchAll(/[?:]\s*'(\w+)'/g)) codes.add(code);
    }
  }
  return [...codes].sort();
}

test('every error code thrown in src/ has a message in both languages, and no message is left over', () => {
  const codes = thrownCodes();
  for (const known of ['unknownCommand', 'unknownColor', 'turtleTooFar', 'notABoolean', 'notAList', 'tooDeep']) {
    assert.ok(codes.includes(known), `the collector finds ${known}`);
  }
  assert.deepEqual(Object.keys(errorMessages).sort(), [...languages].sort());
  for (const lang of languages) {
    assert.deepEqual(Object.keys(errorMessages[lang]).sort(), codes, `${lang} messages`);
    for (const code of codes) assert.equal(typeof errorMessages[lang][code], 'function', `${lang}.${code}`);
  }
});

// Params for each code, as the parser and interpreter give them. Each listed value must show
// in the message in both languages, except the params in PICKS, which only pick the wording.
const SAMPLES = {
  unexpectedCharacter: [{ char: '@' }],
  noCommand: [{ value: '[1 2]' }],
  notAReporter: [{ name: 'fd', caller: 'print' }],
  notEnoughInputs: [{ name: 'előre' }],
  unknownCommand: [{ name: 'xyzzy' }, { name: 'fdd', suggestion: 'fd' }],
  wrongInputType: [{ name: 'fd', value: 'red' }],
  notABoolean: [{ name: 'if', value: '5' }],
  notAList: [{ name: 'repeat', value: '5' }],
  unmatchedBracket: [{ bracket: '[' }, { bracket: ']' }, { bracket: '(' }, { bracket: ')' }],
  tooDeeplyNested: [{ limit: 100 }, { limit: 100, bracket: '(' }, { limit: 100, name: 'random' }],
  emptyParentheses: [{}],
  tooMuchInParentheses: [{}],
  unsetVariable: [{ name: 'oldal' }],
  badVariableName: [{ value: '' }, { value: 'side-length' }],
  divideByZero: [{}],
  numberTooBig: [{}],
  notInsideRepeat: [{ name: 'ismszám' }],
  primitiveRedefined: [{ name: 'fd' }],
  procedureDefinedTwice: [{ name: 'square' }],
  missingEnd: [{ name: 'négyzet', end: 'vége' }],
  endWithoutTo: [{ name: 'end' }],
  misplacedTo: [{ name: 'tanuld' }],
  notInsideProcedure: [{ name: 'stop' }],
  tooLong: [{}],
  tooDeep: [{}],
  unknownColor: [{ value: 'nocolor' }],
  turtleTooFar: [{ name: 'fd' }],
};
const PICKS = { tooDeeplyNested: ['bracket'] };

test('every message fills in its params, in Hungarian and in English', () => {
  assert.deepEqual(Object.keys(SAMPLES).sort(), Object.keys(errorMessages.en).sort(), 'a sample for every code');
  for (const [code, samples] of Object.entries(SAMPLES)) {
    for (const params of samples) {
      const messages = languages.map((lang) => formatMessage(code, params, lang));
      for (const [i, message] of messages.entries()) {
        const where = `${languages[i]}.${code} ${JSON.stringify(params)}: ${message}`;
        assert.equal(typeof message, 'string', where);
        assert.doesNotMatch(message, /undefined|\[object |\$\{/, where);
        assert.match(message, /^\S.*\S$/, where);
        const shown = Object.entries(params).filter(([key]) => !PICKS[code]?.includes(key));
        for (const [, value] of shown) assert.ok(message.includes(String(value)), `${where} shows ${value}`);
      }
      assert.notEqual(messages[0], messages[1], `${code} is translated`);
    }
  }
});

test('the messages read as they should, with the params in place', () => {
  assert.equal(formatMessage('notEnoughInputs', { name: 'előre' }, 'hu'), 'Ehhez több bemenet kell: előre.');
  assert.equal(formatMessage('notEnoughInputs', { name: 'fd' }, 'en'), 'fd needs more inputs.');
  assert.equal(formatMessage('wrongInputType', { name: 'fd', value: 'red' }, 'hu'),
    'Ezzel a bemenettel nem tud mit kezdeni: fd. Ezt kapta: red.');
  assert.equal(formatMessage('wrongInputType', { name: 'fd', value: 'red' }, 'en'), "fd doesn't like red as an input.");
  assert.equal(formatMessage('unknownCommand', { name: 'foo' }), "I don't know how to foo.", 'English by default');
});

const unknown = (source) => {
  const { error } = run(source);
  assert.equal(error?.code, 'unknownCommand', source);
  return error;
};

test('an unknown command suggests the closest name in the language the child used', () => {
  const fdd = unknown('fdd 10');
  assert.equal(fdd.params.suggestion, 'fd');
  assert.equal(formatMessage(fdd.code, fdd.params, 'en'), "I don't know how to fdd. Did you mean fd?");
  assert.equal(formatMessage(fdd.code, fdd.params, 'hu'), 'Nem tudom, mit jelent: fdd. Erre gondoltál: fd?');
  assert.equal(fdd.message, "I don't know how to fdd. Did you mean fd?");
  assert.equal(unknown('elöe 10').params.suggestion, 'előre', 'the Hungarian name, written with its accents');
  assert.equal(unknown('FORWRD 10').params.suggestion, 'forward');
  assert.equal(unknown('rigth 90').params.suggestion, 'right', 'two swapped letters are one mistake');
  assert.equal(unknown('ismétld 2 [e 10]').params.suggestion, 'ismételd');
});

test('accent variants are no mistake, so they never need a suggestion', () => {
  for (const source of ['elöre 10', 'ELORE 10', 'jobbra 90 tollszin "piros']) assert.equal(run(source).error, null, source);
});

test('an unknown command far from every name suggests nothing', () => {
  for (const source of ['xyzzy 10', 'x 10', 'fo 10', 'forwardd2x 10']) {
    const error = unknown(source);
    assert.equal(error.params.suggestion, undefined, source);
    assert.doesNotMatch(formatMessage(error.code, error.params, 'en'), /Did you mean/, source);
    assert.doesNotMatch(formatMessage(error.code, error.params, 'hu'), /gondoltál/, source);
  }
  assert.equal(unknown('xyzzy 10').message, "I don't know how to xyzzy.");
});

test('the procedures of the program are suggested too, as their to line writes them', () => {
  assert.equal(unknown('to Square :side\n  repeat 4 [fd :side rt 90]\nend\nsquar 50').params.suggestion, 'Square');
  assert.equal(unknown('négyzt 50\ntanuld négyzet\nvége').params.suggestion, 'négyzet', 'defined after the call');
});

test('the closest name wins, not the first one close enough', () => {
  assert.equal(unknown('tollatl').params.suggestion, 'tollatle', 'one edit, though tollatfel is two and comes first');
  assert.equal(unknown('tollat').params.suggestion, 'tollatle', 'two edits are allowed for six letters');
});

test('on a tie, the name in the language of the program\'s other commands wins', () => {
  assert.equal(unknown('előre 10\nstz "piros').params.suggestion, 'tsz', 'st and tsz are both one edit away');
  assert.equal(unknown('fd 10\nstz "red').params.suggestion, 'st');
  assert.equal(unknown('stz "piros\nelőre 10').params.suggestion, 'tsz', 'a command after the mistake counts too');
  assert.equal(unknown('stz "piros').params.suggestion, 'st', 'with no other command, the table order decides');
});

test('only words in command position tell the language, not data lists or quoted words', () => {
  assert.equal(unknown('kiír [home sweet home]\nstz "piros').params.suggestion, 'tsz', 'a printed list is data');
  assert.equal(unknown('ismételd 2 [kiír [home home home]]\nstz "piros').params.suggestion, 'tsz', 'data inside an instruction list too');
  assert.equal(unknown('kiír "home\nkiír "fd\nstz "piros').params.suggestion, 'tsz', 'a quoted word is data');
  assert.equal(unknown('ismételd 2 [e 10 j 90]\nfd 10\nstz "piros').params.suggestion, 'tsz', 'an instruction list counts');
  assert.equal(unknown('hakülönben 1 = 1 [e 10] [j 90]\nfd 10\nrt 90\nstz "piros').params.suggestion, 'tsz', 'both lists of hakülönben');
});

test('an empty word is described, not left blank', () => {
  const cases = [
    ['e "', 'Ezzel a bemenettel nem tud mit kezdeni: e. Ezt kapta: üres szó.', "e doesn't like an empty word as an input."],
    ['"', 'Ezt adtad meg: üres szó, de nem mondtad meg, mit csináljak vele.',
      "You gave me an empty word, but you didn't say what to do with it."],
    ['ha " [e 1]', 'Ehhez true vagy false kell, mint az 1 < 2 válasza: ha. Ezt kapta: üres szó.',
      'ha needs true or false here, like the answer to 1 < 2, not an empty word.'],
    ['ismételd 2 "', 'Ehhez [ ] közé írt utasítások kellenek: ismételd. Ezt kapta: üres szó.',
      'ismételd needs a list of instructions in [ ] here, not an empty word.'],
  ];
  for (const [source, hu, en] of cases) {
    const { error } = run(source);
    assert.equal(error.params.value, '', source);
    assert.equal(formatMessage(error.code, error.params, 'hu'), hu, source);
    assert.equal(formatMessage(error.code, error.params, 'en'), en, source);
  }
  const { error } = run('tollszín "');
  assert.match(formatMessage(error.code, error.params, 'hu'), /^Az üres szó nem szín\. Válassz ezek közül: .*piros/);
  assert.match(formatMessage(error.code, error.params, 'en'), /^An empty word is not a colour\. Try one of these: .*red/);
});
