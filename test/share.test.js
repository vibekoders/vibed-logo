// The program in a link: encoding to and decoding from the URL fragment (#code=...).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decodeProgram, encodeProgram, programFromHash, shareLink } from '../src/share.js';

const SQUARE = 'tanuld négyzet\n  ismételd 4 [előre 50 jobbra 90]\nvége\nnégyzet ; ő ű Ő Ű\n';

test('encode then decode returns the same program, Hungarian letters and newlines included', () => {
  for (const program of [SQUARE, 'előre 10\r\njobbra 90\r\n', 'fd 100', '\uFEFFfd 10', 'print "árvíztűrő\ttükörfúrógép 🐢\n\n']) {
    const encoded = encodeProgram(program);
    assert.match(encoded, /^[A-Za-z0-9_-]+$/, 'base64url: no +, /, = or other characters to escape in a URL');
    assert.equal(decodeProgram(encoded), program);
  }
  assert.equal(encodeProgram('ő'), Buffer.from('ő', 'utf8').toString('base64url'), 'UTF-8, then base64url');
});

test('a link is the page address with the program in the fragment, replacing any fragment there', () => {
  const code = encodeProgram(SQUARE);
  assert.equal(shareLink('https://example.org/vibed-logo/', SQUARE), `https://example.org/vibed-logo/#code=${code}`);
  assert.equal(shareLink('https://example.org/vibed-logo/index.html?x=1#code=abc', SQUARE),
    `https://example.org/vibed-logo/index.html?x=1#code=${code}`);
  assert.equal(programFromHash(`#code=${code}`), SQUARE);
});

test('a malformed or missing fragment gives no program instead of throwing', () => {
  const bad = [
    '', '#', '#code', '#code=', '#other=ZmQgMTA', 'code=ZmQgMTA', // no program
    '#code=Zm+gMTA', '#code=Zm/gMTA', '#code=ZmQgMTA=', '#code=%5A%6D', '#code=Z', '#code=ZmQgM TA', // not base64url
    `#code=${Buffer.from([0x65, 0x6c, 0xf5, 0x72, 0x65]).toString('base64url')}`, // not UTF-8
    `#code=${Buffer.from('  \n ').toString('base64url')}`, // only blanks
  ];
  for (const hash of bad) assert.equal(programFromHash(hash), null, hash);
  for (const value of [undefined, null, 42]) assert.equal(programFromHash(value), null, String(value));
  assert.equal(decodeProgram('***'), null);
});
