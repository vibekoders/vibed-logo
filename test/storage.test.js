// The program's storage and file helpers (src/storage.js), tested in Node with a fake
// localStorage and the platform's Blob and File.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { commands } from '../src/commands.js';
import { PROGRAM_KEY, isProgramFileName, loadProgram, programFile, programName, readProgramFile, saveProgram, welcomeProgram } from '../src/storage.js';
import { fakeStorage } from './fake-dom.js';

const HUNGARIAN = 'tanuld négyzet :oldal\n  ismételd 4 [előre :oldal jobbra 90]\nvége\n; árvíztűrő tükörfúrógép ÁRVÍZTŰRŐ TÜKÖRFÚRÓGÉP\nnégyzet 100\r\n';

test('save then load through a fake storage returns the same text, Hungarian letters too', () => {
  const storage = fakeStorage();
  assert.equal(saveProgram(storage, HUNGARIAN), true);
  assert.equal(storage.getItem(PROGRAM_KEY), HUNGARIAN);
  assert.equal(loadProgram(storage, 'hu'), HUNGARIAN);
  assert.ok(PROGRAM_KEY.startsWith('vibed-logo.'));
});

test('an empty or missing store yields the welcome example, in the UI language', () => {
  const forward = commands.find((command) => command.id === 'forward');
  assert.equal(welcomeProgram('hu'), forward.example.hu);
  assert.equal(welcomeProgram('en'), forward.example.en);
  const throwing = { getItem() { throw new Error('SecurityError'); }, setItem() { throw new Error('QuotaExceededError'); } };
  for (const storage of [fakeStorage(), fakeStorage({ [PROGRAM_KEY]: '' }), fakeStorage({ [PROGRAM_KEY]: ' \n\t' }), null, throwing]) {
    assert.equal(loadProgram(storage, 'hu'), forward.example.hu);
    assert.equal(loadProgram(storage, 'en'), forward.example.en);
  }
  assert.equal(saveProgram(throwing, 'fd 10'), false, 'a full or blocked storage keeps nothing, and does not throw');
  assert.equal(saveProgram(null, 'fd 10'), false);
});

test('Save makes a UTF-8 text file <name>.logo; Open reads it back unchanged', async () => {
  const file = programFile(HUNGARIAN, 'csillag');
  assert.equal(file.name, 'csillag.logo');
  assert.match(file.type, /^text\/plain;charset=utf-8$/i);
  assert.deepEqual(new Uint8Array(await file.slice(0, 2).arrayBuffer()), new Uint8Array([0x74, 0x61]), 'no byte order mark');
  assert.ok(file.size > HUNGARIAN.length, 'accented letters take two bytes in UTF-8');
  assert.equal(await readProgramFile(file), HUNGARIAN);
});

test('Open takes .logo and .txt files, in any case; Save reuses the opened name', () => {
  for (const name of ['csillag.logo', 'CSILLAG.LOGO', 'négyzet.txt', 'a.b.Txt']) assert.equal(isProgramFileName(name), true, name);
  for (const name of ['kép.png', 'logo', 'csillag.logo.png', '.logo.zip', 'program.lgo']) assert.equal(isProgramFileName(name), false, name);
  assert.equal(programName('csillag.logo'), 'csillag');
  assert.equal(programName('Négyzet.TXT'), 'Négyzet');
  assert.equal(programName('a.b.logo'), 'a.b');
});

test('a byte order mark at the start of an opened file is not part of the program', async () => {
  const file = new File([new Uint8Array([0xef, 0xbb, 0xbf]), 'előre 100'], 'jegyzettömb.txt');
  assert.equal(await readProgramFile(file), 'előre 100');
});

test('a UTF-16 file with a byte order mark is read as UTF-16, little or big endian', async () => {
  const utf16 = (text, bigEndian) => {
    const bytes = [bigEndian ? 0xfe : 0xff, bigEndian ? 0xff : 0xfe];
    for (const unit of text.split('').map((c) => c.charCodeAt(0))) {
      bytes.push(...(bigEndian ? [unit >> 8, unit & 0xff] : [unit & 0xff, unit >> 8]));
    }
    return new Uint8Array(bytes);
  };
  assert.equal(await readProgramFile(new File([utf16(HUNGARIAN, false)], 'le.txt')), HUNGARIAN);
  assert.equal(await readProgramFile(new File([utf16(HUNGARIAN, true)], 'be.txt')), HUNGARIAN);
});

test('a file that is not valid UTF-8 (and has no UTF-16 byte order mark) cannot be read', async () => {
  // Latin-2 bytes for 'előre': ő is 0xF5, which never stands alone in UTF-8.
  const latin2 = new File([new Uint8Array([0x65, 0x6c, 0xf5, 0x72, 0x65])], 'régi.txt');
  await assert.rejects(readProgramFile(latin2));
  await assert.rejects(readProgramFile(new File([new Uint8Array([0x66, 0x64, 0xc3])], 'csonka.logo')), 'a cut-off letter');
});
