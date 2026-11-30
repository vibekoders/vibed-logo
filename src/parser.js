// Turns tokens into a list of instructions, using the command table to know how many inputs
// each command takes. Nodes:
//   { type: 'call', name, command, args, line, col }   name as written, command from the table
//   { type: 'number', value, line, col }
//   { type: 'word', value, line, col }                  a quoted word ("red gives red),
//                                                       or a word inside a list
//   { type: 'quoted', value, line, col }                a quoted word inside a list
//   { type: 'variable', value, line, col }              :side reads side (also inside a list)
//   { type: 'list', items, line, col }                  items are leaf and list nodes; tokens
//                                                       that touch (2+3, a(b)) are one word item
//   { type: 'list', items, body, line, col }            an instruction list: the input of a
//                                                       'list' input, body is its instructions
//   { type: 'minus', operand, negate, line, col }       one or more unary minus signs in a row
//                                                       (negate: an odd number of them)
//   { type: 'infix', first, rest: [{ op, operand, line, col }], line, col }
//                                                       first op operand op operand ..., all of
//                                                       one precedence level, left to right; each
//                                                       op's line and col are the operator's
//
// An instruction is any expression: the interpreter complains about one that is not a command.
// Expressions follow UCBLogo: * and / bind tighter than + and -, a unary minus tighter than
// both, and a command's inputs are whole expressions (fd :side * 2). A minus sign is unary
// when no complete expression comes before it, or when the lexer marked it unary (fd 3 -:a).

import { findCommand } from './commands.js';
import { LogoError } from './errors.js';

// Lists and parentheses deeper than this (together) are a syntax error, so deep nesting cannot
// overflow the stack.
export const MAX_NESTING = 100;

const LEVELS = [['+', '-'], ['*', '/']];
// The tokens that make one word in a list used as data when they touch: [2+3], [fd -:a],
// [a(b)], [Hello,]. As in UCBLogo, only spaces and brackets end a word inside a list.
const JOINS = new Set(['number', 'word', 'quoted', 'variable', 'punctuation', '(', ')', ...LEVELS.flat()]);

export function parse(tokens) {
  const { close, tooDeep, innermostUnclosed } = matchBrackets(tokens);
  // The node of each list parsed so far, by the index of its [.
  const nodes = new Map();
  let pos = 0;
  // How many instruction lists we are inside: outside all of them, a ] closes nothing.
  let openLists = 0;
  // How many parentheses are open in the current list (or program): without one, a ) closes nothing.
  let openParens = 0;
  // How deep lists and parentheses are nested here.
  let depth = 0;

  function enter(token) {
    if (++depth > MAX_NESTING) {
      const params = token.type === '(' ? { limit: MAX_NESTING, bracket: '(' } : { limit: MAX_NESTING };
      throw new LogoError('tooDeeplyNested', params, token);
    }
  }

  function parseInstruction() {
    const token = tokens[pos];
    if (token.type === ']') throw new LogoError('unmatchedBracket', { bracket: ']' }, token);
    if (token.type === ')') throw new LogoError('unmatchedBracket', { bracket: ')' }, token);
    return parseExpression(null);
  }

  function parseCall(token) {
    const command = findCommand(token.value);
    if (!command) throw new LogoError('unknownCommand', { name: token.value }, token);
    const args = command.inputs.map((input) => parseExpression(token, input.type));
    return { type: 'call', name: token.value, command, args, line: token.line, col: token.col };
  }

  // caller is the token of the command or operator that wants this value as an input (null for
  // an instruction), type the input's type.
  function parseExpression(caller, type, level = 0) {
    if (level === LEVELS.length) return parseUnary(caller, type);
    const first = parseExpression(caller, type, level + 1);
    const rest = [];
    let left = first;
    while (isOperator(tokens[pos], LEVELS[level])) {
      const op = tokens[pos++];
      // pu + 3: a command gives nothing to add.
      if (left.type === 'call' && !left.command.outputs) {
        throw new LogoError('notAReporter', { name: left.name, caller: op.value }, left);
      }
      left = parseExpression(op, 'number', level + 1);
      rest.push({ op: op.value, operand: left, line: op.line, col: op.col });
    }
    return rest.length ? { type: 'infix', first, rest, line: first.line, col: first.col } : first;
  }

  // A - after a complete expression is a subtraction, unless the lexer marked it unary.
  function isOperator(token, ops) {
    return token !== undefined && ops.includes(token.type) && !(token.type === '-' && token.unary);
  }

  function parseUnary(caller, type) {
    const token = tokens[pos];
    if (token?.type !== '-') return parsePrimary(caller, type);
    let count = 0;
    while (tokens[pos]?.type === '-') {
      pos++;
      count++;
    }
    const operand = parsePrimary(token, 'number');
    return { type: 'minus', operand, negate: count % 2 === 1, line: token.line, col: token.col };
  }

  function parsePrimary(caller, type) {
    const token = tokens[pos];
    if (token === undefined || token.type === ']' || token.type === ')') {
      if (token?.type === ']' && openLists === 0) throw new LogoError('unmatchedBracket', { bracket: ']' }, token);
      if (token?.type === ')' && openParens === 0) throw new LogoError('unmatchedBracket', { bracket: ')' }, token);
      throw new LogoError('notEnoughInputs', { name: caller.value }, caller);
    }
    // [fd 10,] run as instructions: punctuation is only allowed in a list used as data.
    if (token.type === 'punctuation') throw new LogoError('unexpectedCharacter', { char: token.value }, token);
    pos++;
    if (token.type === '[') return type === 'list' ? parseInstructionList(pos - 1) : parseList(pos - 1);
    if (token.type === '(') return parseParenthesized(token, caller, type);
    // * 3: an operator with nothing before it.
    if (LEVELS.flat().includes(token.type)) throw new LogoError('notEnoughInputs', { name: token.value }, token);
    if (token.type === 'word') {
      const command = findCommand(token.value);
      if (command && !command.outputs && caller) {
        // repeat 4 fd 10: the child forgot the brackets, which says more than notAReporter.
        if (type === 'list') throw new LogoError('notAList', { name: caller.value, value: token.value }, token);
        throw new LogoError('notAReporter', { name: token.value, caller: caller.value }, token);
      }
      return parseCall(token);
    }
    // "red as an input is the word red.
    const nodeType = token.type === 'quoted' ? 'word' : token.type;
    return { type: nodeType, value: token.value, line: token.line, col: token.col };
  }

  // (2 + 3) * 4. As an instruction, (fd 10) is fd 10.
  function parseParenthesized(open, caller, type) {
    const first = tokens[pos];
    if (first === undefined || first.type === ']') throw new LogoError('unmatchedBracket', { bracket: '(' }, open);
    if (first.type === ')') throw new LogoError('emptyParentheses', {}, open);
    enter(open);
    openParens++;
    const node = parseExpression(caller, type);
    openParens--;
    depth--;
    const next = tokens[pos];
    if (next?.type === ')') {
      pos++;
      return node;
    }
    // (10 rt 90 with no ) at all: the missing ) is the real mistake.
    if (!hasCloseParen(pos)) throw new LogoError('unmatchedBracket', { bracket: '(' }, open);
    throw new LogoError('tooMuchInParentheses', {}, open);
  }

  // Whether a ) closes the parenthesis that is open at k, before the end of the current list.
  function hasCloseParen(k) {
    let parens = 0;
    for (; k < tokens.length; k++) {
      const type = tokens[k].type;
      if (type === '[') k = close[k] === -1 ? tokens.length : close[k];
      else if (type === ']') return false;
      else if (type === '(') parens++;
      else if (type === ')' && parens-- === 0) return true;
    }
    return false;
  }

  // Bracket errors anywhere inside a list come before any other error in it: a [ nested too
  // deeply, else a missing ] (reported at the innermost [ left open, which is inside this one).
  function checkBrackets(open) {
    const end = close[open] === -1 ? tokens.length : close[open];
    if (open <= tooDeep && tooDeep < end) {
      throw new LogoError('tooDeeplyNested', { limit: MAX_NESTING }, tokens[tooDeep]);
    }
    if (close[open] === -1) {
      throw new LogoError('unmatchedBracket', { bracket: '[' }, tokens[innermostUnclosed]);
    }
  }

  // open is the index of the list's [; pos ends up after its ].
  function parseList(open) {
    checkBrackets(open);
    enter(tokens[open]);
    const items = [];
    while (pos < close[open]) {
      const token = tokens[pos++];
      if (token.type === '[') items.push(parseList(pos - 1));
      else addItem(items, pos - 1);
    }
    pos++;
    depth--;
    const node = { type: 'list', items, line: tokens[open].line, col: tokens[open].col };
    nodes.set(open, node);
    return node;
  }

  // The tokens are read once, as instructions; the list's items are then built from the same
  // tokens, reusing the nodes of the lists inside it, so parsing stays linear.
  function parseInstructionList(open) {
    checkBrackets(open);
    enter(tokens[open]);
    const end = close[open];
    pos = open + 1;
    const body = [];
    const parensOutside = openParens;
    openParens = 0;
    openLists++;
    while (pos < end) body.push(parseInstruction());
    openLists--;
    openParens = parensOutside;
    depth--;
    pos = end + 1;
    const items = [];
    for (let i = open + 1; i < end; i++) {
      if (tokens[i].type === '[') {
        items.push(nodes.get(i));
        i = close[i];
      } else {
        addItem(items, i);
      }
    }
    const node = { type: 'list', items, body, line: tokens[open].line, col: tokens[open].col };
    nodes.set(open, node);
    return node;
  }

  // Adds the token at i to a list's items; a token that touches the one before it (both of
  // them JOINS) extends that item into one word, as UCBLogo reads a list: [2+3] is [2+3].
  function addItem(items, i) {
    const token = tokens[i];
    if (token.glued && JOINS.has(token.type) && JOINS.has(tokens[i - 1].type)) {
      const last = items.at(-1);
      const text = last.text + token.text;
      items[items.length - 1] = { type: 'word', value: text, text, line: last.line, col: last.col };
    } else {
      items.push({ ...token });
    }
  }

  const program = [];
  while (pos < tokens.length) program.push(parseInstruction());
  return program;
}

// One pass over the tokens: close[i] is the index of the ] matching the [ at i (-1 if there is
// none), tooDeep the index of the first [ nested more than MAX_NESTING deep (Infinity if none),
// innermostUnclosed the index of the last [ left open: every unclosed [ contains it.
// A ] that closes nothing is left for the parser to report where it meets it.
function matchBrackets(tokens) {
  const close = new Array(tokens.length);
  const open = [];
  let tooDeep = Infinity;
  tokens.forEach((token, i) => {
    if (token.type === '[') {
      open.push(i);
      close[i] = -1;
      if (open.length > MAX_NESTING && tooDeep === Infinity) tooDeep = i;
    } else if (token.type === ']' && open.length > 0) {
      close[open.pop()] = i;
    }
  });
  return { close, tooDeep, innermostUnclosed: open.at(-1) };
}

// The runtime value of a literal node: a number, a word (string) or a list (array). A quoted
// word or a variable inside a list is written as in the program, as in UCBLogo: [setpc "red],
// [fd :side]. A number written too big (1e309) is numberTooBig at the number; with
// strict false (the value of an instruction list, whose body checks it when it runs) it is
// the word as written.
export function literalValue(node, strict = true) {
  if (node.type === 'list') return node.items.map((item) => literalValue(item, strict));
  if (node.type === 'number' && !Number.isFinite(node.value)) {
    if (!strict) return node.text;
    throw new LogoError('numberTooBig', {}, node);
  }
  if (node.type === 'quoted') return `"${node.value}`;
  return node.type === 'variable' ? `:${node.value}` : node.value;
}
