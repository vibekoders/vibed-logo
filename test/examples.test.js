// The example gallery (src/examples.js): ready-made drawings in both languages, each of which
// must run without errors and draw the same in Hungarian and in English.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { colors, findColor } from '../src/colors.js';
import { commands, findCommand, foldName } from '../src/commands.js';
import { examples } from '../src/examples.js';
import { languages } from '../src/i18n.js';
import { run } from '../src/interpreter.js';
import { tokenize } from '../src/lexer.js';

test('the gallery has the square, star, spiral, flower, fractal tree and snowflake, titled in both languages', () => {
  assert.deepEqual(examples.map((example) => example.id), ['square', 'star', 'spiral', 'flower', 'tree', 'snowflake']);
  for (const example of examples) {
    for (const lang of languages) {
      assert.ok(example.title[lang], `${example.id} has a ${lang} title`);
      assert.ok(example.code[lang], `${example.id} has a ${lang} program`);
    }
  }
});

test('every example runs without errors and draws something, in both languages', () => {
  for (const example of examples) {
    for (const lang of languages) {
      const { error, segments } = run(example.code[lang]);
      assert.equal(error, null, `${example.id} ${lang}: ${error?.message}`);
      assert.ok(segments.length > 0, `${example.id} ${lang} draws`);
    }
  }
});

test('the Hungarian and the English version of each example draw the same segments', () => {
  for (const example of examples) {
    const [hu, en] = ['hu', 'en'].map((lang) => run(example.code[lang]));
    assert.deepEqual(hu.segments, en.segments, example.id);
    assert.deepEqual(hu.turtle, en.turtle, `${example.id} ends in the same place`);
  }
});

// Every command and colour name in a version is one of that language's names (a name that
// is the same in both languages, like the operators, counts for both).
test('each version uses only the command and colour names of its own language', () => {
  for (const example of examples) {
    for (const lang of languages) {
      const own = new Set([
        ...commands.flatMap((command) => command.names[lang]),
        ...colors.map((color) => color.names[lang]),
      ].map(foldName));
      for (const token of tokenize(example.code[lang])) {
        const known = token.type === 'word' ? findCommand(token.value) : token.type === 'quoted' ? findColor(token.value) : undefined;
        if (known) assert.ok(own.has(foldName(token.value)), `${example.id} ${lang}: ${token.value} is not ${lang}`);
      }
    }
  }
});

// The lexer drops comments, so the test above cannot see them: read them from the source.
// An English comment left in the Hungarian version, or a Hungarian one in the English
// version, fails here.
const commentsOf = (code) => code.match(/;.*$/gm) ?? [];
const englishWords = ['the', 'and', 'every', 'try', 'it', 'of', 'with', 'from', 'instead', 'turn', 'change'];

test('each version has its comments in its own language', () => {
  for (const example of examples) {
    const [hu, en] = ['hu', 'en'].map((lang) => commentsOf(example.code[lang]));
    assert.ok(en.length > 0, `${example.id} has comments`);
    assert.equal(hu.length, en.length, `${example.id}: as many comments in both versions`);
    hu.forEach((comment, i) => {
      assert.notEqual(comment, en[i], `${example.id}: ${comment} is not translated`);
      const words = comment.toLowerCase().match(/\p{L}+/gu) ?? [];
      const english = words.filter((word) => englishWords.includes(word));
      assert.deepEqual(english, [], `${example.id} hu: ${comment} has English words`);
    });
    for (const comment of en) {
      assert.doesNotMatch(comment, /[áéíóöőúüű]/i, `${example.id} en: ${comment} has Hungarian letters`);
    }
  }
});

// The drawing pane is at least 260 px tall (style.css), so keeping every drawing within
// 120 steps of the centre leaves it fully visible with a small margin.
test('every example fits within 120 steps of the centre', () => {
  for (const example of examples) {
    for (const lang of languages) {
      for (const { x1, y1, x2, y2 } of run(example.code[lang]).segments) {
        for (const value of [x1, y1, x2, y2]) {
          assert.ok(Math.abs(value) <= 120, `${example.id} ${lang}: ${value} is outside ±120`);
        }
      }
    }
  }
});
