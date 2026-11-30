// Every mistake in a user's program is a LogoError: a code, its params, and where it happened.
// Messages are looked up by code, so the UI can show them in its own language.

import { colors } from './colors.js';

// The colour names in a language, for messages that list them.
const colorNames = (lang) => colors.map((color) => color.names[lang] ?? color.names.en);

const messages = {
  en: {
    unexpectedCharacter: ({ char }) => `I don't understand the character ${char} here.`,
    noCommand: ({ value }) => `You gave me ${value}, but you didn't say what to do with it.`,
    notAReporter: ({ name, caller }) => `${name} doesn't give back a value, so ${caller} can't use it as an input.`,
    notEnoughInputs: ({ name }) => `${name} needs more inputs.`,
    unknownCommand: ({ name }) => `I don't know how to ${name}.`,
    wrongInputType: ({ name, value }) => `${name} doesn't like ${value} as an input.`,
    notAList: ({ name, value }) => `${name} needs a list of instructions in [ ] here, not ${value}.`,
    unmatchedBracket: ({ bracket }) =>
      bracket === '[' ? 'This [ is never closed with a ].' : 'This ] has no [ before it.',
    tooDeeplyNested: ({ limit }) => `Lists can only be nested ${limit} deep.`,
    notInsideRepeat: ({ name }) => `${name} only works inside a loop.`,
    tooLong: () => 'The program took too long, so I stopped it.',
    unknownColor: ({ value }, lang) =>
      `I don't know the colour ${value}. Try one of these: ${colorNames(lang).join(', ')}.`,
    turtleTooFar: ({ name }) => `${name} would take the turtle too far away.`,
  },
};

export function formatMessage(code, params = {}, lang = 'en') {
  const format = messages[lang]?.[code] ?? messages.en[code];
  return format ? format(params, lang) : code;
}

export class LogoError extends Error {
  constructor(code, params = {}, { line, col } = {}) {
    super(formatMessage(code, params));
    this.name = 'LogoError';
    this.code = code;
    this.params = params;
    this.line = line;
    this.col = col;
  }
}

// How a value is written in a message: numbers and words as they are, lists in brackets.
export function show(value) {
  return Array.isArray(value) ? `[${value.map(show).join(' ')}]` : String(value);
}
