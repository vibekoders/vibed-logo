import { test } from 'node:test';
import assert from 'node:assert/strict';
import { commands, foldName } from '../src/commands.js';
import { run } from '../src/interpreter.js';

test('no two primitive names fold to the same name', () => {
  const seen = new Map();
  for (const command of commands) {
    for (const name of [...command.names.en, ...command.names.hu]) {
      const folded = foldName(name);
      assert.ok(!seen.has(folded), `${name} (${command.id}) clashes with ${seen.get(folded)}`);
      seen.set(folded, `${name} (${command.id})`);
    }
  }
});

test('folding drops case and accents', () => {
  for (const name of ['ELŐRE', 'elöre', 'elore', 'Előre']) assert.equal(foldName(name), 'elore');
});

test('every command has names, inputs, docs and examples in both languages', () => {
  for (const command of commands) {
    for (const lang of ['en', 'hu']) {
      assert.ok(command.names[lang].length > 0, `${command.id} has no ${lang} name`);
      assert.ok(command.doc[lang], `${command.id} has no ${lang} doc`);
      assert.ok(command.example[lang], `${command.id} has no ${lang} example`);
      for (const input of command.inputs) assert.ok(input.name[lang], `${command.id} input name`);
    }
  }
});

test('every example in the command table runs without errors', () => {
  for (const command of commands) {
    for (const lang of ['en', 'hu']) {
      const { error } = run(command.example[lang]);
      assert.equal(error, null, `${command.id} ${lang} example: ${error?.message}`);
    }
  }
});
