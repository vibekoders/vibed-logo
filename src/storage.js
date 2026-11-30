// The child's program, kept in localStorage and in .logo files. Pure: the storage (a
// localStorage, or a fake one in tests) is passed in, and only Blob and File, which Node has
// too, are used. Reading or writing storage may throw (blocked or full): the program is then
// simply not kept, and the page goes on.

import { commands } from './commands.js';

export const PROGRAM_KEY = 'vibed-logo.program';

// The program a first visit starts with: the example of forward, in the UI language.
export function welcomeProgram(lang) {
  return commands.find((command) => command.id === 'forward').example[lang];
}

// The kept program, or the welcome program in lang when nothing (or only blanks) is kept or
// the storage cannot be read.
export function loadProgram(storage, lang) {
  try {
    const text = storage?.getItem(PROGRAM_KEY);
    if (typeof text === 'string' && text.trim() !== '') return text;
  } catch {
    // Fall through to the welcome program.
  }
  return welcomeProgram(lang);
}

// Keeps text; false when the storage refused it.
export function saveProgram(storage, text) {
  try {
    if (!storage) return false;
    storage.setItem(PROGRAM_KEY, text);
    return true;
  } catch {
    return false;
  }
}

// The program as a file to download: UTF-8 text called <name>.logo.
export function programFile(text, name) {
  return new File([text], `${name}.logo`, { type: 'text/plain;charset=utf-8' });
}

// The text of an opened file: UTF-16 when it starts with a UTF-16 byte order mark, else
// strict UTF-8 (a UTF-8 byte order mark is dropped). Rejects a file that is neither, so a
// program saved in some other encoding never replaces the kept one as garbled text.
export async function readProgramFile(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const encoding = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le'
    : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be'
      : 'utf-8';
  return new TextDecoder(encoding, { fatal: true }).decode(bytes);
}

// The files Open takes: .logo, and .txt for programs written in any text editor.
const PROGRAM_FILE = /\.(logo|txt)$/i;

export function isProgramFileName(fileName) {
  return PROGRAM_FILE.test(fileName);
}

// The name Save gives the program after it was opened from fileName: without its extension.
export function programName(fileName) {
  return fileName.replace(PROGRAM_FILE, '');
}
