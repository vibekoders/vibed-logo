// UI wiring: the editor (kept in localStorage as the child types), Open and Save, the Run
// button (and Ctrl+Enter anywhere on the page), the status line (clicking an error selects its
// line), the output panel, the canvas and the HU / EN switch. Every UI string comes from
// i18n.js: index.html marks where each goes (data-i18n, data-i18n-<attribute>).

import { defaultLanguage, formatMessage, languages, strings, translate } from './i18n.js';
import { run } from './interpreter.js';
import { render } from './render.js';
import { isProgramFileName, loadProgram, programFile, programName, readProgramFile, saveProgram } from './storage.js';

const editor = document.querySelector('#editor');
const canvas = document.querySelector('#canvas');
const runButton = document.querySelector('#run');
const status = document.querySelector('#status');
const output = document.querySelector('#output');
const openButton = document.querySelector('#open');
const fileInput = document.querySelector('#open-file');
const saveButton = document.querySelector('#save');
const downloadLink = document.querySelector('#download');
const root = document.documentElement;
const languageButtons = document.querySelectorAll('[data-lang]');
// The elements whose text, or one of whose attributes, is a UI string; the markup is static.
const textElements = document.querySelectorAll('[data-i18n]');
const attributeElements = ['title', 'aria-label']
  .map((attribute) => [attribute, document.querySelectorAll(`[data-i18n-${attribute}]`)]);

// The UI language is remembered in localStorage. Reading or writing it can throw (storage
// blocked by the browser, or full): the page then works in Hungarian and forgets the choice.
const LANGUAGE_KEY = 'vibed-logo.language';
const storage = (() => {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
})();

function storedLanguage() {
  try {
    const stored = storage?.getItem(LANGUAGE_KEY);
    return languages.includes(stored) ? stored : defaultLanguage;
  } catch {
    return defaultLanguage;
  }
}

let lang = storedLanguage();

// The editor starts with the program kept from the last visit or, on a first visit, with the
// welcome program (the example of forward in the UI language, from the command table).
editor.value = loadProgram(storage, lang);

// The program is kept as the child types: once typing pauses for SAVE_DELAY ms.
const SAVE_DELAY = 500;
let saveTimer = null;

function saveSoon() {
  openSequence++;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, SAVE_DELAY);
}

function saveNow() {
  clearTimeout(saveTimer);
  saveTimer = null;
  saveProgram(storage, editor.value);
}

// Open loads a .logo or .txt file into the editor in place of the program, and keeps it at
// once; Save then offers the file's name. Any other file, or one that cannot be read, leaves
// the program alone and says so in the status line. Reading takes a while: a file chosen
// later, or typing in the meantime, wins, and the slow read is dropped (openSequence counts
// both).
let fileName = null;
let openSequence = 0;

async function openChosenFile() {
  const file = fileInput.files?.[0];
  fileInput.value = '';
  if (!file) return;
  const sequence = ++openSequence;
  let text = null;
  if (isProgramFileName(file.name)) {
    try {
      text = await readProgramFile(file);
    } catch {
      text = null;
    }
  }
  if (sequence !== openSequence) return;
  if (text === null) {
    notice = { key: 'openFailed', params: { name: file.name } };
  } else {
    notice = null;
    editor.value = text;
    fileName = programName(file.name);
    saveNow();
  }
  showStatus();
}

// Save hands the program to the browser as a download, <name>.logo. The link keeps one
// object URL alive at a time, so the download never loses its file; the next Save frees it.
let downloadUrl = null;

function download() {
  const file = programFile(editor.value, fileName ?? translate(lang, 'defaultFileName'));
  if (downloadUrl) URL.revokeObjectURL(downloadUrl);
  downloadUrl = URL.createObjectURL(file);
  downloadLink.setAttribute('href', downloadUrl);
  downloadLink.setAttribute('download', file.name);
  downloadLink.click();
}

// Saves at once what was typed since the last save, if anything.
function saveTyped() {
  if (saveTimer !== null) saveNow();
}

let result = run('');
let ran = false;
// A message about a file that could not be opened, { key, params }, shown in the status line
// until the next run or file.
let notice = null;

// The status line: a hint before the first run, then the last run's result, in the UI
// language. An error can be clicked (or chosen with Tab and Enter) to select its line.
function showStatus() {
  if (notice) {
    status.textContent = translate(lang, notice.key, notice.params);
    status.classList.remove('error');
    status.removeAttribute('tabindex');
    status.removeAttribute('title');
  } else if (ran && result.error) {
    const { code, params, line } = result.error;
    status.textContent = translate(lang, 'statusError', { line, message: formatMessage(code, params, lang) });
    status.classList.add('error');
    status.setAttribute('tabindex', '0');
    status.setAttribute('title', translate(lang, 'statusErrorHint'));
  } else {
    status.textContent = translate(lang, ran ? 'statusDone' : 'statusStart');
    status.classList.remove('error');
    status.removeAttribute('tabindex');
    status.removeAttribute('title');
  }
}

// Selects line (1-based) of the editor, without its line break, and focuses the editor so the
// selection shows. Lines end at CR, LF or CRLF, as in the lexer. A line the program no longer
// has puts the cursor at the end.
function selectLine(line) {
  const text = editor.value;
  const breaks = /\r\n|\r|\n/g;
  let start = 0;
  for (let n = 1; n < line; n++) {
    if (!breaks.exec(text)) {
      start = text.length;
      break;
    }
    start = breaks.lastIndex;
  }
  breaks.lastIndex = start;
  const end = start === text.length ? start : (breaks.exec(text)?.index ?? text.length);
  editor.focus();
  editor.setSelectionRange(start, end);
}

function selectErrorLine() {
  if (!notice && ran && result.error) selectLine(result.error.line);
}

// Puts every string of the UI language on the page. Each language button names its own
// language in that language, whatever the UI language is.
function showLanguage() {
  root.setAttribute('lang', lang);
  for (const element of textElements) {
    element.textContent = translate(lang, element.getAttribute('data-i18n'));
  }
  for (const [attribute, elements] of attributeElements) {
    for (const element of elements) {
      element.setAttribute(attribute, translate(lang, element.getAttribute(`data-i18n-${attribute}`)));
    }
  }
  for (const button of languageButtons) {
    const own = button.getAttribute('data-lang');
    button.textContent = strings[own].languageCode;
    button.setAttribute('title', strings[own].languageName);
    button.setAttribute('lang', own);
    button.setAttribute('aria-pressed', String(own === lang));
  }
  showStatus();
}

function switchLanguage(newLang) {
  lang = newLang;
  try {
    storage?.setItem(LANGUAGE_KEY, lang);
  } catch {
    // Not remembered, but the page still switches.
  }
  showLanguage();
}

function execute() {
  saveTyped();
  notice = null;
  result = run(editor.value);
  ran = true;
  render(canvas, result);
  output.textContent = result.output.join('\n');
  showStatus();
}

showLanguage();
for (const button of languageButtons) {
  button.addEventListener('click', () => switchLanguage(button.getAttribute('data-lang')));
}
runButton.addEventListener('click', execute);
openButton.addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', openChosenFile);
saveButton.addEventListener('click', download);
editor.addEventListener('input', saveSoon);
// A reload or a closed tab hides the page first: keep what was typed since the last save.
document.addEventListener('visibilitychange', saveTyped);
status.addEventListener('click', selectErrorLine);
status.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && !event.ctrlKey && !event.metaKey) selectErrorLine();
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
    event.preventDefault();
    execute();
  }
});
new ResizeObserver(() => render(canvas, result)).observe(canvas);

// Moving the window to a screen with another pixel ratio keeps the CSS size, so the resize
// observer stays quiet: watch the current ratio and redraw sharp when it stops matching.
function watchPixelRatio() {
  const ratio = globalThis.devicePixelRatio || 1;
  matchMedia(`(resolution: ${ratio}dppx)`).addEventListener('change', () => {
    render(canvas, result);
    watchPixelRatio();
  }, { once: true });
}
watchPixelRatio();
