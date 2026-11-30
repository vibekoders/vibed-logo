// Every mistake in a user's program is a LogoError: a code, its params, and where it happened.
// Messages are looked up by code (formatMessage), so the UI shows them in its own language.

import { formatMessage } from './i18n.js';

// The messages themselves live in i18n.js, in every UI language; error.message is English.
export { formatMessage };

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
