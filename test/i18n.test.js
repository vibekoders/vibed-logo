// The UI strings in src/i18n.js, and the language independence of the Logo keywords.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultLanguage, languages, strings } from '../src/i18n.js';
import { run } from '../src/interpreter.js';

test('i18n.js has the same keys in Hungarian and English', () => {
  assert.deepEqual(languages, ['hu', 'en']);
  assert.equal(defaultLanguage, 'hu');
  assert.deepEqual(Object.keys(strings).sort(), [...languages].sort());
  const keys = (lang) => Object.keys(strings[lang]).sort();
  assert.ok(keys('hu').length > 0);
  assert.deepEqual(keys('en'), keys('hu'));
  for (const lang of languages) {
    for (const key of keys(lang)) {
      const kind = typeof strings[lang][key];
      assert.equal(kind, typeof strings.hu[key], `${lang}.${key} has the same kind as hu.${key}`);
      assert.ok(kind === 'string' || kind === 'function', `${lang}.${key} is text or a template`);
      if (kind === 'string') assert.notEqual(strings[lang][key].trim(), '', `${lang}.${key} is not empty`);
    }
  }
});

// The same program written with English and with Hungarian keywords, mixing most commands.
const PROGRAMS = {
  en: `to square :side
  repeat 4 [fd :side rt 90]
end
make "n 3
setpc "red setpensize 3
repeat :n [square 20 * repcount lt 360 / :n]
pu bk 10 pd
ifelse :n > 2 [print "big] [print "small]
if :n = 3 [print random 1]
ht home st fd 5`,
  hu: `tanuld négyzet :oldal
  ismételd 4 [előre :oldal jobbra 90]
vége
legyen "n 3
tollszín "piros tollvastagság 3
ism :n [négyzet 20 * ismszám balra 360 / :n]
tollatfel hátra 10 tollatle
hakülönben :n > 2 [kiír "big] [kiír "small]
ha :n = 3 [ki véletlen 1]
elrejt haza megmutat e 5`,
};

test('run() gives the same result for an English and a Hungarian program, whatever the UI language', () => {
  const english = run(PROGRAMS.en);
  assert.equal(english.error, null);
  assert.deepEqual(english.output, ['big', '0']);
  assert.equal(english.segments.length, 4 * 3 + 2, 'three squares, the way home and the last line');
  assert.deepEqual(english.segments[0], { x1: 0, y1: 0, x2: 0, y2: 20, color: 'red', width: 3 });
  assert.deepEqual(english.turtle, { x: 0, y: 5, heading: 0, visible: true });
  assert.deepEqual(run(PROGRAMS.hu), english);
  // run() has no language setting of its own and does not read the page's stored choice.
  for (const lang of languages) {
    globalThis.localStorage = { getItem: () => lang, setItem() {} };
    try {
      assert.deepEqual(run(PROGRAMS.en), english, `English keywords with the UI in ${lang}`);
      assert.deepEqual(run(PROGRAMS.hu), english, `Hungarian keywords with the UI in ${lang}`);
    } finally {
      delete globalThis.localStorage;
    }
  }
});
