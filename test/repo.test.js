// Checks on the repository's own files: package setup, CI, agent instructions, the files
// GitHub Pages and the licence need, and the vendored references. Plain text checks, no YAML
// or Markdown parser.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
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

// Verified independently against the GitHub API: the upstream revision the manual was copied
// from, and the git blob hashes of both files at that revision.
const UPSTREAM = {
  commit: '9759803a0c0af198a1937c04014b0ee2339ffab5',
  date: '2026-11-22',
  lastChange: 'ebb9c42cf48c145bc9a77345b2ca3ac81e810716',
  lastChangeDate: '2026-08-30',
  blobs: {
    'ucblogo.texi': '8def628fbb6638ed48dfc7713a831b0a14ec72b1',
    'ucblogo-LICENSE': 'f288702d2fa16d3cdf0035b15a9fcbc552cd88e7',
  },
};

const gitBlobHash = (bytes) => createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');

test('the UCBLogo manual is vendored unmodified, with its source and licence recorded', () => {
  const readme = read('docs/references/README.md');
  const source = `https://github.com/jrincayc/ucblogo-code/blob/${UPSTREAM.commit}/docs/ucblogo.texi`;
  assert.ok(readme.includes(`- Source: <${source}>\n`), 'README links the file at the pinned commit');
  assert.ok(readme.includes(`- Commit: \`${UPSTREAM.commit}\` (head of \`master\`, ${UPSTREAM.date})`),
    'README records the pinned commit and its date');
  assert.ok(readme.includes(`\`${UPSTREAM.lastChange}\` (${UPSTREAM.lastChangeDate})`),
    'README records the last change to the file and its date');
  for (const [file, expected] of Object.entries(UPSTREAM.blobs)) {
    assert.ok(readme.includes(`- \`${file}\`: git blob SHA-1 \`${expected}\`\n`), `README records the blob hash of ${file}`);
    assert.equal(gitBlobHash(readFileSync(path(`docs/references/${file}`))), expected,
      `${file} is byte-identical to upstream`);
  }
  assert.match(read('docs/references/ucblogo-LICENSE'), /GNU GENERAL PUBLIC LICENSE\n\s+Version 3/);
  assert.match(readme, /^## ucblogo\.texi\n\nThe Berkeley Logo \(UCBLogo\) [^\n]*user manual/m,
    'README identifies the file as the Berkeley Logo (UCBLogo) user manual');
  for (const needle of ['Regents of the University of California', 'GPL-3.0-or-later', 'MIT', 'not part of the vibed-logo code']) {
    assert.ok(readme.includes(needle), `README mentions ${needle}`);
  }
});

const LOOKUP_PATTERN = '^@cindex repeat[[:space:]]*$';

// The lookup command documented in a Markdown file, as a JS regex with grep's -i and
// line-at-a-time semantics, for any primitive name.
const documentedLookup = (markdown) => {
  assert.ok(markdown.includes(`grep -n -i -A15 '${LOOKUP_PATTERN}' docs/references/ucblogo.texi`),
    'documents the exact grep lookup for REPEAT (basic regex, so the JS check below cannot stand in for grep)');
  const command = markdown.match(/grep -n -i -A15 '(\^@cindex repeat[^']*)' docs\/references\/ucblogo\.texi/);
  return (name) => new RegExp(command[1].replace('repeat', name).replaceAll('[[:space:]]', '[^\\S\\n]'), 'im');
};

const finds = (lookup, name, usage) => {
  const texi = read('docs/references/ucblogo.texi');
  const match = texi.match(lookup(name));
  assert.ok(match, `the lookup finds ${name}`);
  const after = texi.slice(match.index).split('\n').slice(0, 16).join('\n');
  assert.ok(after.includes(usage), `the lookup for ${name} shows ${usage}`);
};

test('AGENTS.md points to the UCBLogo manual and says to search it', () => {
  const agents = read('AGENTS.md');
  const section = agents.match(/^## Language reference\n([\s\S]*?)(?=^## |(?![\s\S]))/m);
  assert.ok(section, 'AGENTS.md has a Language reference section');
  const text = section[1].replace(/\s+/g, ' ');
  for (const needle of ['follow UCBLogo unless `PRD.md` says otherwise', 'docs/references/ucblogo.texi', 'docs/references/README.md',
    'about 8000 lines', 'search it instead of reading it whole']) {
    assert.ok(text.includes(needle), `the Language reference section says ${needle}`);
  }
  const lookup = documentedLookup(section[1]);
  finds(lookup, 'repeat', 'REPEAT num instructionlist');
  finds(lookup, 'make', 'MAKE varname value');
});

test('docs/references/README.md documents a lookup that finds primitives', () => {
  const lookup = documentedLookup(read('docs/references/README.md'));
  finds(lookup, 'repeat', 'REPEAT num instructionlist');
  finds(lookup, 'make', 'MAKE varname value');
});

// The fallback for names without their own @cindex line (abbreviations such as TS and
// WORD?): a whole-word grep, emulated with grep -w's word-constituent boundaries.
const FALLBACK = "grep -n -i -w 'ts' docs/references/ucblogo.texi";
const wordGrep = (name) => new RegExp(`(?<![A-Za-z0-9_])${name.replace(/[?]/g, '\\?')}(?![A-Za-z0-9_])`, 'im');

for (const file of ['AGENTS.md', 'docs/references/README.md']) {
  test(`${file} documents a fallback lookup that finds abbreviations without a @cindex line`, () => {
    const text = read(file).replace(/\s+/g, ' ');
    assert.ok(text.includes(FALLBACK), `${file} documents ${FALLBACK}`);
    assert.ok(text.includes('full primitive name'), `${file} says to search by the full primitive name`);
    finds(wordGrep, 'ts', 'TS\n@end example');
    finds(wordGrep, 'word?', 'WORD? thing');
  });
}
