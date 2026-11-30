// Every string the page shows, keyed, in each UI language. index.html marks where each one
// goes (data-i18n="key" for the text, data-i18n-<attribute>="key" for an attribute) and
// app.js fills them in. A string is text, or a function of params for text with values in it.
// Error messages are not here: they live in errors.js.

export const languages = ['hu', 'en'];
export const defaultLanguage = 'hu';

export const strings = {
  hu: {
    title: 'vibed-logo – Logo gyerekeknek',
    languageSwitch: 'Nyelv',
    languageCode: 'HU',
    languageName: 'Magyar',
    run: 'Futtasd!',
    runShortcut: 'Ctrl+Enter',
    runHint: 'Futtatás: Ctrl+Enter',
    editorLabel: 'Program',
    outputLabel: 'Kiírás',
    canvasLabel: 'Rajzlap',
    statusStart: 'Írj egy programot, és nyomd meg a Futtasd! gombot.',
    statusDone: 'Kész!',
    statusError: ({ line, message }) => `${line}. sor: ${message}`,
  },
  en: {
    title: 'vibed-logo – Logo for children',
    languageSwitch: 'Language',
    languageCode: 'EN',
    languageName: 'English',
    run: 'Run!',
    runShortcut: 'Ctrl+Enter',
    runHint: 'Run: Ctrl+Enter',
    editorLabel: 'Program',
    outputLabel: 'Output',
    canvasLabel: 'Drawing',
    statusStart: 'Write a program and press Run!',
    statusDone: 'Done!',
    statusError: ({ line, message }) => `Line ${line}: ${message}`,
  },
};

// The string for key in lang, with params filled in.
export function translate(lang, key, params = {}) {
  const value = strings[lang][key];
  return typeof value === 'function' ? value(params) : value;
}
