// Checks on the repository's own files: package setup, CI, agent instructions and the files
// GitHub Pages and the licence need. Plain text checks, no YAML or Markdown parser.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const path = (file) => new URL(`../${file}`, import.meta.url);
const read = (file) => readFileSync(path(file), 'utf8');

test('package.json: ES modules, node --test, no dependencies of any kind', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.type, 'module');
  assert.equal(pkg.scripts.test, 'node --test');
  assert.equal(pkg.license, 'MIT');
  for (const key of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']) {
    assert.equal(pkg[key], undefined, `no ${key}`);
  }
  assert.equal(existsSync(path('package-lock.json')), false, 'nothing to lock');
});

test('CI runs node --test on Node 22 for every push', () => {
  const workflow = read('.github/workflows/test.yml');
  assert.match(workflow, /^on:\n(?: {2}\S.*\n)*? {2}push:/m, 'triggered on push');
  assert.doesNotMatch(workflow, /^ {4}branches/m, 'on every branch');
  assert.match(workflow, /uses: actions\/setup-node@v\d+\n\s+with:\n\s+node-version: 22\n/);
  assert.match(workflow, /^\s+- run: node --test$/m);
  assert.doesNotMatch(workflow, /npm (ci|install)/, 'nothing to install');
});

test('AGENTS.md has the commands, the architecture and the rules; CLAUDE.md only points to it', () => {
  const agents = read('AGENTS.md');
  for (const needle of [
    'node --test', 'python3 -m http.server', 'No install, no build step, no dependencies',
    'lexer.js', 'parser.js', 'interpreter.js', 'turtle.js', 'commands.js', 'errors.js',
    'render.js', 'app.js', 'single source of truth', 'Never hard-code a command name',
    'pure', 'LogoError', 'heading 0 is north', 'Relative paths only', 'Test through `run()`',
  ]) {
    assert.ok(agents.includes(needle), `AGENTS.md mentions ${needle}`);
  }
  assert.equal(read('CLAUDE.md'), '@AGENTS.md\n');
});

test('GitHub Pages serves the files as they are, under the MIT licence', () => {
  assert.equal(read('.nojekyll'), '');
  const license = read('LICENSE');
  assert.match(license, /^MIT License\n\nCopyright \(c\) \d{4} .+\n/);
  assert.match(license, /Permission is hereby granted, free of charge/);
  assert.match(license, /THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND/);
});

test('README.md is a short Hungarian introduction', () => {
  const readme = read('README.md');
  for (const needle of ['böngészőben', 'gyerekeknek', 'Futtasd!', 'Helyi futtatás', 'node --test', 'Licenc']) {
    assert.ok(readme.includes(needle), `README mentions ${needle}`);
  }
  assert.ok(readme.split('\n').length < 60, 'short');
});
