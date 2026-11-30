// The command reference (#14): the command table and the hand-written syntax entries, in the
// same data format, grouped for the reference view (src/reference.js).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { commands, findCommand, groups, syntax } from '../src/commands.js';
import { run } from '../src/interpreter.js';
import { referenceSections } from '../src/reference.js';

const entries = [...commands, ...syntax];

test('the groups are movement, pen, control, variables, procedures and other', () => {
  assert.deepEqual(groups, ['movement', 'pen', 'control', 'variables', 'procedures', 'other']);
});

test('every command and syntax entry has a group, both names, both docs and an example', () => {
  for (const entry of entries) {
    assert.ok(groups.includes(entry.group), `${entry.id} has a known group, not ${entry.group}`);
    for (const lang of ['en', 'hu']) {
      assert.ok(entry.names[lang].length > 0, `${entry.id} has a ${lang} name`);
      for (const name of entry.names[lang]) assert.ok(name.trim(), `${entry.id} has no blank ${lang} name`);
      assert.ok(entry.doc[lang]?.trim(), `${entry.id} has a ${lang} doc`);
      assert.ok(entry.example[lang]?.trim(), `${entry.id} has a ${lang} example`);
      for (const input of entry.inputs) assert.ok(input.name[lang], `${entry.id} names its inputs in ${lang}`);
    }
  }
});

test('the syntax forms that are not primitives have entries of their own', () => {
  assert.deepEqual(syntax.map((entry) => entry.id), ['variable', 'word', 'list', 'arithmetic', 'comparison', 'parentheses']);
  assert.deepEqual(syntax.find((entry) => entry.id === 'arithmetic').names.en, ['+', '-', '*', '/']);
  assert.deepEqual(syntax.find((entry) => entry.id === 'comparison').names.en, ['=', '<', '>']);
  for (const id of ['to', 'end']) assert.equal(commands.find((c) => c.id === id).group, 'procedures', id);
  for (const entry of syntax) {
    assert.equal(entry.run, undefined, `${entry.id} is syntax, not a primitive`);
    for (const name of [...entry.names.en, ...entry.names.hu]) {
      assert.equal(findCommand(name), undefined, `${name} is not a command name`);
    }
  }
});

test('every example of a syntax entry runs without errors, and uses its syntax', () => {
  for (const entry of syntax) {
    for (const lang of ['en', 'hu']) {
      const { error } = run(entry.example[lang]);
      assert.equal(error, null, `${entry.id} ${lang} example: ${error?.message}`);
    }
  }
  assert.deepEqual(run(syntax.find((e) => e.id === 'parentheses').example.hu).output, ['20']);
  assert.deepEqual(run(syntax.find((e) => e.id === 'parentheses').example.en).output, ['20']);
});

test('the reference lists every entry once, grouped in the order of groups, in table order', () => {
  const sections = referenceSections('hu');
  assert.deepEqual(sections.map((section) => section.group), groups);
  const listed = sections.flatMap((section) => section.entries.map((entry) => entry.id));
  assert.deepEqual([...listed].sort(), entries.map((entry) => entry.id).sort(), 'every entry, once');
  for (const section of sections) {
    const ids = section.entries.map((entry) => entry.id);
    assert.deepEqual(ids, entries.filter((entry) => entry.group === section.group).map((entry) => entry.id), section.group);
  }
  assert.deepEqual(sections[0].entries.slice(0, 2).map((entry) => entry.id), ['forward', 'back']);
});

test('an entry has the names of both languages, the UI language first, its inputs, doc and example', () => {
  const find = (lang, id) => referenceSections(lang).flatMap((s) => s.entries).find((e) => e.id === id);
  assert.deepEqual(find('hu', 'forward'), {
    id: 'forward',
    names: ['előre', 'e'],
    otherNames: ['forward', 'fd'],
    inputs: ['távolság'],
    doc: 'A teknőc a megadott számú lépést megy előre, és vonalat húz.',
    example: 'előre 100',
  });
  assert.deepEqual(find('en', 'repeat'), {
    id: 'repeat',
    names: ['repeat'],
    otherNames: ['ismételd', 'ism'],
    inputs: ['count', 'instructions'],
    doc: 'Runs the instructions in the brackets the given number of times.',
    example: 'repeat 4 [forward 100 right 90]',
  });
  assert.deepEqual(find('en', 'variable').otherNames, [':név']);
  assert.deepEqual(find('en', 'arithmetic').otherNames, [], 'the same names in both languages are not repeated');
});

// The snippet the doc quotes runs as the doc says.
const entry = (id) => syntax.find((e) => e.id === id);

test('the arithmetic entry explains unary minus too, with a snippet that runs', () => {
  const snippets = { en: 'make "side 50 forward -:side', hu: 'legyen "oldal 50 előre -:oldal' };
  for (const lang of ['en', 'hu']) {
    assert.ok(entry('arithmetic').doc[lang].includes(snippets[lang]), `${lang}: ${entry('arithmetic').doc[lang]}`);
    const { error, turtle } = run(snippets[lang]);
    assert.equal(error, null);
    assert.equal(turtle.y, -50, 'the turtle goes back 50');
  }
});

test('the arithmetic entry says unary minus reverses the sign, so an already negative input becomes positive', () => {
  const snippets = { en: 'make "side -50 forward -:side', hu: 'legyen "oldal -50 előre -:oldal' };
  for (const lang of ['en', 'hu']) {
    const { doc } = entry('arithmetic');
    assert.ok(doc[lang].includes(snippets[lang]), `${lang}: ${doc[lang]}`);
    const { error, turtle } = run(snippets[lang]);
    assert.equal(error, null);
    assert.equal(turtle.y, 50, 'the turtle goes forward 50');
  }
  assert.match(entry('arithmetic').doc.en, /opposite/);
  assert.match(entry('arithmetic').doc.hu, /ellentett/);
  assert.doesNotMatch(entry('arithmetic').doc.en, /makes (it|the input|a number) negative/, 'not "always makes it negative"');
  assert.doesNotMatch(entry('arithmetic').doc.hu, /negatívvá (teszi|alakítja)/);
});

test('the comparison entry says that < and > need numbers, while = compares any values', () => {
  const doc = entry('comparison').doc;
  assert.match(doc.en, /< and > compare two numbers/);
  assert.match(doc.hu, /A < és a > két számot hasonlít össze/);
  for (const [lang, snippet] of [['en', '"red = "red'], ['hu', '"piros = "piros']]) {
    assert.ok(doc[lang].includes(snippet), `${lang} shows = on words`);
    assert.deepEqual(run(`print ${snippet}`).output, ['true']);
  }
  assert.equal(run('print "a < "b').error.code, 'wrongInputType', '< really needs numbers');
  assert.match(doc.en, /numbers, words or lists/);
  assert.match(doc.hu, /számot, szót vagy listát/);
  for (const [lang, snippet] of [['en', '[red] = [red]'], ['hu', '[piros] = [piros]']]) {
    assert.ok(doc[lang].includes(snippet), `${lang} shows = on lists`);
    assert.deepEqual(run(`print ${snippet}`).output, ['true']);
  }
  assert.deepEqual(run('print [red] = [blue]').output, ['false']);
});

test('the quoted-word entry says the quote makes literal text, with names and colours as examples', () => {
  const doc = entry('word').doc;
  for (const [lang, snippet] of [['en', 'print "hello'], ['hu', 'kiír "szia']]) {
    assert.ok(doc[lang].includes(snippet), `${lang}: ${doc[lang]}`);
    assert.deepEqual(run(snippet).output, [snippet.split('"')[1]]);
    assert.ok(doc[lang].includes(lang === 'en' ? 'setpencolor "red' : 'tollszín "piros'), 'colours stay as an example');
  }
  assert.match(doc.en, /text/);
  assert.match(doc.hu, /szöveg/);
});
