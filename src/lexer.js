import { LogoError } from './errors.js';

// Turns source text into tokens: numbers, words, [ and ]. Every token has a 1-based line and
// col; col counts characters (code points), and CR, LF and CRLF all end a line.

const WORD_CHAR = /^[\p{L}\p{M}\p{N}_.?]$/u;
const NUMBER = /^-?(\d+\.?\d*|\.\d+)([eE]-?\d+)?$/;
// A number so far that ends in an exponent's e: a - after it is part of the number if the
// digits that follow make it one (1e-3); otherwise the - is unexpected as before (1e-3x).
const BEFORE_EXPONENT_MINUS = /^-?(\d+\.?\d*|\.\d+)[eE]$/;

export function tokenize(source) {
  const chars = [...source];
  const tokens = [];
  let line = 1;
  let col = 1;
  let i = 0;
  const isWordChar = (k) => k < chars.length && WORD_CHAR.test(chars[k]);
  const isDigit = (k) => k < chars.length && /\d/.test(chars[k]);

  while (i < chars.length) {
    const ch = chars[i];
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
      tokens.push({ type: ch, value: ch, line, col });
      col++;
      i++;
    } else if (WORD_CHAR.test(ch) || (ch === '-' && startsSignedNumber(i))) {
      const start = i++;
      while (isWordChar(i)) i++;
      if (chars[i] === '-' && BEFORE_EXPONENT_MINUS.test(chars.slice(start, i).join(''))) {
        let end = i + 1;
        while (isWordChar(end)) end++;
        if (NUMBER.test(chars.slice(start, end).join(''))) i = end;
      }
      const text = chars.slice(start, i).join('');
      if (ch === '-' && !NUMBER.test(text)) {
        throw new LogoError('unexpectedCharacter', { char: '-' }, { line, col });
      }
      tokens.push(NUMBER.test(text)
        ? { type: 'number', value: Number(text), line, col }
        : { type: 'word', value: text, line, col });
      col += i - start;
    } else {
      throw new LogoError('unexpectedCharacter', { char: ch }, { line, col });
    }
  }
  return tokens;

  // A minus sign is part of a number when it starts a token (after a space, a bracket or at the
  // start) and a digit, or a dot and a digit, follows it: fd -10, [-.5]. Arithmetic comes later.
  function startsSignedNumber(k) {
    const before = chars[k - 1];
    const atTokenStart = k === 0 || /\s/.test(before) || before === '[' || before === ']';
    return atTokenStart && (isDigit(k + 1) || (chars[k + 1] === '.' && isDigit(k + 2)));
  }
}
