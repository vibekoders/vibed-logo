// UI wiring: the editor, the Run button (and Ctrl+Enter anywhere on the page), the status
// line, the output panel, the canvas and the HU / EN switch. Every UI string comes from
// i18n.js: index.html marks where each goes (data-i18n, data-i18n-<attribute>).

import { commands } from './commands.js';
import { formatMessage } from './errors.js';
import { defaultLanguage, languages, strings, translate } from './i18n.js';
import { run } from './interpreter.js';
import { render } from './render.js';

const editor = document.querySelector('#editor');
const canvas = document.querySelector('#canvas');
const runButton = document.querySelector('#run');
const status = document.querySelector('#status');
const output = document.querySelector('#output');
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

// The editor starts with the example of forward in the UI language, from the command table.
editor.value = commands.find((command) => command.id === 'forward').example[lang];

let result = run('');
let ran = false;

// The status line: a hint before the first run, then the last run's result. Error messages
// are still English, but names they list (e.g. colours) follow the UI language.
function showStatus() {
  if (ran && result.error) {
    const { code, params, line } = result.error;
    status.textContent = translate(lang, 'statusError', { line, message: formatMessage(code, params, lang) });
    status.classList.add('error');
  } else {
    status.textContent = translate(lang, ran ? 'statusDone' : 'statusStart');
    status.classList.remove('error');
  }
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
