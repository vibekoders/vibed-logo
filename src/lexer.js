import { LogoError } from './errors.js';

// Turns source text into tokens: numbers, words, quoted words ("red), variables (:side, value
// side), [ ], ( ) and the infix operators + - * / = < >. Every token has a 1-based line and col; col
// counts characters (code points), and CR, LF and CRLF all end a line.
//
// The minus sign follows UCBLogo: -10 at the start of a token is a negative number (fd -10,
// 3 -1 is 3 and -1); any other - is a '-' token. A '-' token with a space (or a [ or a () before
// it and no space after it (fd -:a) has unary: true: it is a unary minus even after a complete
// expression, so print :a -:b prints :a and leaves -:b. The parser decides the rest.
//
// Every token also has its text as written, and glued: true when it touches the token before
// it (no space or comment between): in a list used as data, touching tokens make one word, so
// [2+3] holds the word 2+3.
//
// Inside [ ], a character that is otherwise unexpected (, ! @) is a 'punctuation' token instead
// of an error, so [Hello, world!] holds the words Hello, and world!; the parser still rejects
// it when the list runs as instructions.

const WORD_CHAR = /^[\p{L}\p{M}\p{N}_.?]$/u;
// What ends a quoted word: whitespace, a bracket, a parenthesis or the start of a comment.
const QUOTED_WORD_END = /^[\s[\]();]$/u;
// What ends a :variable name: the same, and an infix operator (:a+1 is :a + 1). Anything else
// belongs to the name, as in UCBLogo: :a:b reads the variable a:b.
const VARIABLE_NAME_END = /^[\s[\]();+\-*/=<>]$/u;
// Whether :name can read back a variable called name (what make accepts).
export function isVariableName(name) {
  return [...name].length > 0 && ![...name].some((ch) => VARIABLE_NAME_END.test(ch));
}

const NUMBER = /^-?(\d+\.?\d*|\.\d+)([eE]-?\d+)?$/;
// A number so far that ends in an exponent's e: a - after it is part of the number if the
// digits that follow make it one (1e-3); otherwise it is a minus sign (1e-3x is 1e - 3x).
const BEFORE_EXPONENT_MINUS = /^-?(\d+\.?\d*|\.\d+)[eE]$/;

export function tokenize(source) {
  const chars = [...source];
  const tokens = [];
  let line = 1;
  let col = 1;
  let i = 0;
  const isWordChar = (k) => k < chars.length && WORD_CHAR.test(chars[k]);
  const isDigit = (k) => k < chars.length && /\d/.test(chars[k]);
  const isQuotedChar = (k) => k < chars.length && !QUOTED_WORD_END.test(chars[k]);
  const isNameChar = (k) => k < chars.length && !VARIABLE_NAME_END.test(chars[k]);

  let lastEnd = -1;
  let openLists = 0;
  while (i < chars.length) {
    const ch = chars[i];
    const from = i;
    const count = tokens.length;
    if (ch === '\r' || ch === '\n') {
      i += ch === '\r' && chars[i + 1] === '\n' ? 2 : 1;
      line++;
      col = 1;
    } else if (/\s/.test(ch)) {
      col++;
      i++;
    } else if (ch === ';') {
      while (i < chars.length && chars[i] !== '\n' && chars[i] !== '\r') i++;
    } else if (ch === '[' || ch === ']') {
      openLists = Math.max(0, openLists + (ch === '[' ? 1 : -1));
      tokens.push({ type: ch, value: ch, line, col });
      col++;
      i++;
    } else if (ch === '"') {
      // "red is the word red: a quoted word is never a command name or a number. As in Logo,
      // it runs to a space, a bracket or a parenthesis (and ; starts a comment): "light-blue.
      // A quote with nothing after it ("  or "] or the end) is the empty word.
      const start = i++;
      while (isQuotedChar(i)) i++;
      tokens.push({ type: 'quoted', value: chars.slice(start + 1, i).join(''), line, col });
      col += i - start;
    } else if (ch === ':' && isNameChar(i + 1)) {
      // :side reads the variable side.
      const start = i++;
      while (isNameChar(i)) i++;
      tokens.push({ type: 'variable', value: chars.slice(start + 1, i).join(''), line, col });
      col += i - start;
    } else if (WORD_CHAR.test(ch) || (ch === '-' && startsSignedNumber(i))) {
      const start = i;
      i = wordEnd(i + 1);
      const text = chars.slice(start, i).join('');
      if (ch === '-' && !NUMBER.test(text)) {
        // -x or -1x: a minus sign before a word.
        i = start + 1;
        tokens.push({ type: '-', value: '-', unary: true, line, col });
        col++;
      } else {
        tokens.push(NUMBER.test(text)
          ? { type: 'number', value: Number(text), line, col }
          : { type: 'word', value: text, line, col });
        col += i - start;
      }
    } else if ('()+-*/=<>'.includes(ch)) {
      const token = { type: ch, value: ch, line, col };
      if (ch === '-' && atTokenStart(i) && i + 1 < chars.length && !/\s/.test(chars[i + 1])) token.unary = true;
      tokens.push(token);
      col++;
      i++;
    } else if (openLists > 0) {
      tokens.push({ type: 'punctuation', value: ch, line, col });
      col++;
      i++;
    } else {
      throw new LogoError('unexpectedCharacter', { char: ch }, { line, col });
    }
    if (tokens.length > count) {
      const token = tokens[count];
      token.text = chars.slice(from, i).join('');
      if (from === lastEnd) token.glued = true;
      lastEnd = i;
    }
  }
  return tokens;

  // The end of a word or number that goes on at k: word characters, and a - right after an
  // exponent's e when the digits after it make a number (2.5e-3).
  function wordEnd(k) {
    const start = k - 1;
    while (isWordChar(k)) k++;
    if (chars[k] === '-' && BEFORE_EXPONENT_MINUS.test(chars.slice(start, k).join(''))) {
      let end = k + 1;
      while (isWordChar(end)) end++;
      if (NUMBER.test(chars.slice(start, end).join(''))) k = end;
    }
    return k;
  }

  // At the start of the input, or after a space, a [ or a (. Right after a ] or a ), as in
  // UCBLogo, a minus sign is infix: [fd 5]-1 and (3)-1 subtract.
  function atTokenStart(k) {
    const before = chars[k - 1];
    return k === 0 || /\s/.test(before) || before === '[' || before === '(';
  }

  // A minus sign starts a negative number when it starts a token and a digit, or a dot and a
  // digit, follows it: fd -10, [-.5], 3 -1.
  function startsSignedNumber(k) {
    return atTokenStart(k) && (isDigit(k + 1) || (chars[k + 1] === '.' && isDigit(k + 2)));
  }
}
