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
    notABoolean: ({ name, value }) => `${name} needs true or false here, like the answer to 1 < 2, not ${value}.`,
    notAList: ({ name, value }) => `${name} needs a list of instructions in [ ] here, not ${value}.`,
    unmatchedBracket: ({ bracket }) => ({
      '[': 'This [ is never closed with a ].',
      ']': 'This ] has no [ before it.',
      '(': 'This ( is never closed with a ).',
      ')': 'This ) has no ( before it.',
    })[bracket],
    tooDeeplyNested: ({ limit, bracket, name }) => {
      if (name !== undefined) return `Inputs like ${name} inside other inputs can only be nested ${limit} deep.`;
      return bracket === '(' ? `Parentheses and lists can only be nested ${limit} deep.` : `Lists can only be nested ${limit} deep.`;
    },
    emptyParentheses: () => 'There is nothing inside these ( ).',
    tooMuchInParentheses: () => 'There is more than one value inside these ( ).',
    unsetVariable: ({ name }) => `:${name} has no value yet.`,
    badVariableName: ({ value }) => (value === ''
      ? 'A variable needs a name.'
      : `${value} can't be the name of a variable: :${value} would not read it. Leave out spaces, [ ] ( ) ; and + - * / = < >.`),
    divideByZero: () => "I can't divide by zero.",
    numberTooBig: () => 'That number is too big for me.',
    notInsideRepeat: ({ name }) => `${name} only works inside a loop.`,
    primitiveRedefined: ({ name }) => `${name} is already a command, so a procedure can't have that name. Choose another one.`,
    procedureDefinedTwice: ({ name }) => `There is already a procedure called ${name}. Choose another name.`,
    missingEnd: ({ name, end }) => `The procedure ${name} has no ${end}: write ${end} after its last instruction.`,
    endWithoutTo: ({ name }) => `This ${name} doesn't end any procedure.`,
    misplacedTo: ({ name }) => `${name} can only start a procedure on its own, not inside [ ], ( ) or another procedure.`,
    notInsideProcedure: ({ name }) => `${name} only works inside a procedure.`,
    tooLong: () => 'The program took too long, so I stopped it.',
    tooDeep: () => 'Too many procedures and loops are running inside each other, so I stopped. Does a procedure call itself forever?',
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

// How a value is written in a message or by print: words as they are, lists in brackets, and
// numbers with at most 15 significant digits, so 0.1 + 0.2 shows as 0.3 (whole numbers whole).
export function show(value) {
  if (Array.isArray(value)) return `[${value.map(show).join(' ')}]`;
  if (typeof value === 'number' && !Number.isInteger(value)) return String(Number(value.toPrecision(15)));
  return String(value);
}
