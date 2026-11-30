// UI wiring: the editor (kept in localStorage as the child types, or opened from a link), Open,
// Save and Share, PNG and SVG (the drawing as a picture), the Run button (and Ctrl+Enter anywhere on the page), the status line
// (clicking an error selects its line), the output panel, the canvas (drawn at once or replayed
// step by step, by the speed switch), the HU / EN switch and
// the command reference (Commands), whose Try it runs an example, and the example gallery
// (Examples), whose menu loads and runs a ready-made drawing the same way.
// Every UI string comes from i18n.js: index.html marks where each goes (data-i18n,
// data-i18n-<attribute>).

import { examples } from './examples.js';
import { defaultLanguage, formatMessage, languages, strings, translate } from './i18n.js';
import { run } from './interpreter.js';
import { referenceSections } from './reference.js';
import { render } from './render.js';
import { MAX_LINK_LENGTH, programFromHash, shareLink } from './share.js';
import { isProgramFileName, loadProgram, programFile, programName, readProgramFile, saveProgram } from './storage.js';
import { toSVG } from './svg.js';

const editor = document.querySelector('#editor');
const canvas = document.querySelector('#canvas');
const runButton = document.querySelector('#run');
const status = document.querySelector('#status');
const output = document.querySelector('#output');
const openButton = document.querySelector('#open');
const fileInput = document.querySelector('#open-file');
const saveButton = document.querySelector('#save');
const downloadLink = document.querySelector('#download');
const shareButton = document.querySelector('#share');
const pngButton = document.querySelector('#png');
const svgButton = document.querySelector('#svg');
const referenceButton = document.querySelector('#reference-button');
const referencePanel = document.querySelector('#reference');
const referenceList = document.querySelector('#reference-list');
const referenceClose = document.querySelector('#reference-close');
const backButton = document.querySelector('#back-to-program');
const galleryButton = document.querySelector('#gallery-button');
const galleryMenu = document.querySelector('#gallery');
const galleryArea = galleryButton.parentNode;
// The PNG is drawn here, off the page.
const picture = document.createElement('canvas');
// Makes the elements of the command reference, built later.
const createElement = document.createElement.bind(document);
const root = document.documentElement;
const languageButtons = document.querySelectorAll('[data-lang]');
const speedButtons = document.querySelectorAll('[data-speed]');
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

// The page's address, the clipboard and the animation frames, read once like the elements above.
const { location, history } = globalThis;
const clipboard = globalThis.navigator?.clipboard;
const requestFrame = globalThis.requestAnimationFrame?.bind(globalThis);
const cancelFrame = globalThis.cancelAnimationFrame?.bind(globalThis);

// The editor starts with the program in the link that opened the page (#code=...) or else
// with the program kept from the last visit or, on a first visit, with the welcome program
// (the example of forward in the UI language, from the command table). A program from a link
// is not kept until the child changes it (types, or opens a file); then the link leaves the
// address bar, so a reload shows the changed program instead of the link's.
const linked = programFromHash(location.hash);
editor.value = linked ?? loadProgram(storage, lang);
let linkInAddress = linked !== null;

function setAddress(url) {
  try {
    history.replaceState(null, '', url);
  } catch {
    // The address stays as it was; the page goes on.
  }
}

// A link to this page followed in the same tab only changes the fragment: open its program as
// at load, after keeping what was typed. Like Open, it drops a slow file read in progress.
function followLink() {
  const text = programFromHash(location.hash);
  if (text === null) return;
  stopAnimation();
  saveTyped();
  openSequence++;
  editor.value = text;
  fileName = null;
  linkInAddress = true;
  forgetDraft();
}

function leaveLink() {
  if (!linkInAddress) return;
  linkInAddress = false;
  setAddress(location.href.split('#')[0]);
}

// The program is kept as the child types: once typing pauses for SAVE_DELAY ms.
const SAVE_DELAY = 500;
let saveTimer = null;

function saveSoon() {
  stopAnimation();
  forgetDraft();
  leaveLink();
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
    stopAnimation();
    leaveLink();
    forgetDraft();
    editor.value = text;
    fileName = programName(file.name);
    saveNow();
  }
  showStatus();
}

// Save hands the program to the browser as a download, <name>.logo. The link keeps one
// object URL alive at a time, so the download never loses its file; the next download frees it.
let downloadUrl = null;

function download(blob, name) {
  if (downloadUrl) URL.revokeObjectURL(downloadUrl);
  downloadUrl = URL.createObjectURL(blob);
  downloadLink.setAttribute('href', downloadUrl);
  downloadLink.setAttribute('download', name);
  downloadLink.click();
}

// The name of the program's files, without the extension: the last opened file's, or a default.
const baseName = () => fileName ?? translate(lang, 'defaultFileName');

function saveFile() {
  const file = programFile(editor.value, baseName());
  download(file, file.name);
}

// PNG and SVG download the last run's drawing, named like the program. The PNG has the pixels
// of the canvas on the screen, drawn again on a white background without the turtle on a
// canvas of its own, so the page does not change; a canvas without pixels gives no file.
function downloadPNG() {
  render(picture, result, { size: canvas.getBoundingClientRect(), background: '#ffffff', showTurtle: false });
  const name = `${baseName()}.png`;
  picture.toBlob((blob) => {
    if (blob) download(blob, name);
  }, 'image/png');
}

function downloadSVG() {
  download(new Blob([toSVG(result)], { type: 'image/svg+xml' }), `${baseName()}.svg`);
}

// Saves at once what was typed since the last save, if anything.
function saveTyped() {
  if (saveTimer !== null) saveNow();
}

// Share copies a link that opens the program (see share.js) and says so in the status line.
// A blank program gets no link (it would open the recipient's own program; see programFromHash)
// and a link too long for some browsers and chat apps is not offered: the status line says why.
// When the clipboard refuses (or there is none), the link goes into the address bar for the
// child to copy, like a program opened from a link, until the next edit.
async function share() {
  const text = editor.value;
  const link = shareLink(location.href, text);
  // Should the replay running now end in an error while the clipboard answers, the error stays
  // (see finishAnimation); a run started meanwhile has the status line to itself.
  const replaying = animation !== null;
  const shareRun = runs;
  if (text.trim() === '') {
    notice = { key: 'shareEmpty' };
  } else if (link.length > MAX_LINK_LENGTH) {
    notice = { key: 'shareTooLong' };
  } else {
    let copied = true;
    try {
      await clipboard.writeText(link);
    } catch {
      // Typed while the clipboard answered: that link is out of date.
      if (editor.value !== text) return;
      setAddress(link);
      linkInAddress = true;
      copied = false;
    }
    if (runs !== shareRun) return;
    notice = { key: copied ? 'shareCopied' : 'shareNotCopied' };
    if (replaying && !animation && result.error) notice = null;
  }
  showStatus();
}

let result = run('');
let ran = false;
// How many times Run was pressed: tells a Share answered after a newer run.
let runs = 0;
// The drawing with the turtle at home, where a replay starts.
const blank = result;
// A message about a file that could not be opened or about Share, { key, params }, shown in
// the status line until the next run, file or share.
let notice = null;

// The status line: a hint before the first run, then the last run's result, in the UI
// language. An error can be clicked (or chosen with Tab and Enter) to select its line.
function showStatus() {
  if (notice || animation) {
    status.textContent = notice ? translate(lang, notice.key, notice.params) : translate(lang, 'statusDrawing');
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
  if (notice || animation || !ran || !result.error) return;
  // The reference covers the editor: close it so the selected line shows.
  if (referenceOpen) setReferenceOpen(false);
  selectLine(result.error.line);
}

// The command reference (reference.js) lies over the editor (which is inert meanwhile, out of
// the tab order), above the output and next to the drawing. Its list is built when it opens
// and again on a language switch while it is open, and emptied when it closes. Try it puts an
// example into the editor and runs it; like a program opened from a link, the example is not
// kept until the child edits it, so what the child typed is kept. The program from before the
// first Try it (the draft) is kept in memory too, with its address, for Back to my program,
// until the editor gets something else: an edit, a file or a link. A gallery example is loaded
// the same way.
let referenceOpen = false;
let draft = null;

function setReferenceOpen(open) {
  referenceOpen = open;
  referencePanel.toggleAttribute('hidden', !open);
  editor.toggleAttribute('inert', open);
  referenceButton.setAttribute('aria-expanded', String(open));
  showReference();
}

function toggleReference() {
  setReferenceOpen(!referenceOpen);
  (referenceOpen ? referenceClose : referenceButton).focus();
}

function closeReference() {
  setReferenceOpen(false);
  referenceButton.focus();
}

// An element with attributes and children (elements, text; null is skipped).
function element(tag, attributes, ...children) {
  const node = createElement(tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  node.append(...children.filter((child) => child !== null));
  return node;
}

function showReference() {
  if (!referenceOpen) {
    referenceList.replaceChildren();
    return;
  }
  const other = languages.find((l) => l !== lang);
  const groupTitle = (group) => translate(lang, `group${group[0].toUpperCase()}${group.slice(1)}`);
  const entry = ({ id, names, otherNames, inputs, doc, example }) => {
    const tryButton = element('button', { type: 'button', class: 'file-button', title: translate(lang, 'tryItHint') },
      translate(lang, 'tryIt'));
    tryButton.addEventListener('click', () => tryExample(example));
    return element('article', { class: 'reference-entry', 'data-entry': id },
      element('h4', { class: 'reference-names' }, names.join(', ')),
      otherNames.length === 0 ? null : element('p', { class: 'reference-other' },
        `${translate(lang, 'referenceOtherNames')} `, element('span', { class: 'code', lang: other }, otherNames.join(', '))),
      inputs.length === 0 ? null : element('p', { class: 'reference-inputs' },
        `${translate(lang, 'referenceInputs', { count: inputs.length })} `, element('em', {}, inputs.join(', '))),
      element('p', { class: 'reference-doc' }, doc),
      element('div', { class: 'reference-example' }, element('code', {}, example), tryButton));
  };
  referenceList.replaceChildren(...referenceSections(lang).map(({ group, entries }) => element(
    'section', { class: 'reference-group', 'data-group': group },
    element('h3', {}, groupTitle(group)),
    ...entries.map(entry),
  )));
}

function tryExample(example) {
  saveTyped();
  openSequence++;
  if (draft === null) draft = { text: editor.value, fileName, address: location.href, linkInAddress };
  backButton.removeAttribute('hidden');
  editor.value = example;
  fileName = null;
  execute();
}

// The gallery (examples.js) is a menu under the Examples button, built in the UI language when
// it opens (a language switch is a click outside it, so it is closed by then) and emptied when
// it closes. Choosing an example closes it, and the reference that would cover the editor, and
// loads the example in the UI language like Try it.
let galleryOpen = false;

function setGalleryOpen(open) {
  galleryOpen = open;
  galleryMenu.toggleAttribute('hidden', !open);
  galleryButton.setAttribute('aria-expanded', String(open));
  galleryMenu.replaceChildren(...(open ? examples : []).map((example) => {
    const button = element('button', { type: 'button', class: 'gallery-item', 'data-example': example.id }, example.title[lang]);
    button.addEventListener('click', () => chooseExample(example));
    return element('li', {}, button);
  }));
}

// Escape, or a click anywhere outside the button and the menu, closes the menu.
function closeGalleryOnEscape(event) {
  if (!galleryOpen || event.key !== 'Escape') return;
  setGalleryOpen(false);
  galleryButton.focus();
}

function closeGalleryOutside(event) {
  for (let node = event.target; node; node = node.parentNode) if (node === galleryArea) return;
  if (galleryOpen) setGalleryOpen(false);
}

function chooseExample(example) {
  setGalleryOpen(false);
  if (referenceOpen) setReferenceOpen(false);
  tryExample(example.code[lang]);
  // From its first line, which says what it draws (setting the text left the cursor at the end).
  editor.setSelectionRange(0, 0);
  editor.focus();
}

function forgetDraft() {
  draft = null;
  backButton.setAttribute('hidden', '');
}

// Puts the draft back in the editor (it is still the kept program, if storage works), with
// the address it had (Share may have put an example's link there, which a reload would open),
// a neutral status line (a Share notice would be about the example's link, the result about
// the example's run) and closes the reference so it shows.
function backToProgram() {
  if (draft === null) return;
  stopAnimation();
  editor.value = draft.text;
  fileName = draft.fileName;
  if (location.href !== draft.address) setAddress(draft.address);
  linkInAddress = draft.linkInAddress;
  notice = null;
  ran = false;
  showStatus();
  forgetDraft();
  if (referenceOpen) setReferenceOpen(false);
  editor.focus();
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
  showReference();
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

// The speed switch: instant draws the run's result at once (its turtle states are not even
// recorded); slow and fast replay the states, so many a second but at most one a frame, with
// requestAnimationFrame.
// The status line says the turtle is drawing until the replay ends. Running again, or a change
// of the program (typing, a file, a link, Back to my program), stops a replay where it is, and
// the status line shows the run's result. Switching the speed during a replay goes on at the
// new speed; instant shows the result at once.
const SPEEDS = { slow: 5, fast: 100, instant: Infinity };
let speed = 'instant';
// What the canvas shows: the last run's drawing or a step of its replay, drawn again on a resize.
let shown = result;
// The replay running: how many states it has shown, how many it is due to show by the clock (a
// fraction between frames), the time of its last frame (null before the first) and the frame it
// waits for.
let animation = null;

function show(drawing) {
  shown = drawing;
  render(canvas, drawing);
}

function showSpeed() {
  for (const button of speedButtons) button.setAttribute('aria-pressed', String(button.getAttribute('data-speed') === speed));
}

function setSpeed(newSpeed) {
  speed = newSpeed;
  showSpeed();
  // The next state comes a whole step of the new speed after the switch.
  if (animation) animation.due = animation.count;
  if (animation && speed === 'instant') finishAnimation();
}

function animate() {
  if (speed === 'instant' || result.states.length === 0) {
    show(result);
    return;
  }
  animation = { count: 0, due: 0, last: null, frame: requestFrame(step) };
  show(blank);
}

function step(time) {
  const { states } = result;
  if (animation.last !== null) animation.due += ((time - animation.last) * SPEEDS[speed]) / 1000;
  animation.last = time;
  // At most one state a frame, so none is skipped (a cs or a turn would hide a line otherwise):
  // faster than the screen refreshes, fast goes at the frame rate. Whole states due beyond it
  // are dropped, but the fraction of one carries over (100 a second at 120 Hz, not 60).
  if (animation.due < animation.count + 1) {
    animation.frame = requestFrame(step);
    return;
  }
  animation.count++;
  animation.due = animation.count + (animation.due % 1);
  if (animation.count >= states.length) {
    finishAnimation();
    return;
  }
  show(states.at(animation.count - 1));
  animation.frame = requestFrame(step);
}

// The replay reaches its end: the whole drawing, and the run's result in the status line. An
// error wins over a notice shown during the replay (a Share), or the child would never see it.
function finishAnimation() {
  cancelFrame(animation.frame);
  animation = null;
  if (result.error) notice = null;
  show(result);
  showStatus();
}

function stopAnimation() {
  if (!animation) return;
  cancelFrame(animation.frame);
  animation = null;
  showStatus();
}

function execute() {
  saveTyped();
  notice = null;
  stopAnimation();
  result = run(editor.value, { states: speed !== 'instant' });
  ran = true;
  runs++;
  animate();
  output.textContent = result.output.join('\n');
  showStatus();
}

showLanguage();
showSpeed();
for (const button of speedButtons) {
  button.addEventListener('click', () => setSpeed(button.getAttribute('data-speed')));
}
for (const button of languageButtons) {
  button.addEventListener('click', () => switchLanguage(button.getAttribute('data-lang')));
}
runButton.addEventListener('click', execute);
openButton.addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', openChosenFile);
saveButton.addEventListener('click', saveFile);
shareButton.addEventListener('click', share);
pngButton.addEventListener('click', downloadPNG);
svgButton.addEventListener('click', downloadSVG);
referenceButton.addEventListener('click', toggleReference);
referenceClose.addEventListener('click', closeReference);
backButton.addEventListener('click', backToProgram);
galleryButton.addEventListener('click', () => setGalleryOpen(!galleryOpen));
document.addEventListener('click', closeGalleryOutside);
document.addEventListener('keydown', closeGalleryOnEscape);
globalThis.addEventListener('hashchange', followLink);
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
new ResizeObserver(() => render(canvas, shown)).observe(canvas);

// Moving the window to a screen with another pixel ratio keeps the CSS size, so the resize
// observer stays quiet: watch the current ratio and redraw sharp when it stops matching.
function watchPixelRatio() {
  const ratio = globalThis.devicePixelRatio || 1;
  matchMedia(`(resolution: ${ratio}dppx)`).addEventListener('change', () => {
    render(canvas, shown);
    watchPixelRatio();
  }, { once: true });
}
watchPixelRatio();
