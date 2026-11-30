// Turns tokens into a list of instructions, using the command table to know how many inputs
// each command takes. Nodes:
//   { type: 'call', name, command, args, line, col }   name as written, command from the table
//   { type: 'number', value, line, col }
//   { type: 'word', value, line, col }                  a quoted word ("red gives red),
//                                                       or a word inside a list
//   { type: 'quoted', value, line, col }                a quoted word inside a list
//   { type: 'list', items, line, col }                  items are number, word and list nodes
//   { type: 'list', items, body, line, col }            an instruction list: the input of a
//                                                       'list' input, body is its instructions

import { findCommand } from './commands.js';
import { LogoError, show } from './errors.js';

// Lists deeper than this are a syntax error, so deep nesting cannot overflow the stack.
export const MAX_NESTING = 100;

export function parse(tokens) {
  const { close, tooDeep, innermostUnclosed } = matchBrackets(tokens);
  // The node of each list parsed so far, by the index of its [.
  const nodes = new Map();
  let pos = 0;
  // How many instruction lists we are inside: outside all of them, a ] closes nothing.
  let openLists = 0;

  function parseInstruction() {
    const token = tokens[pos];
    if (token.type === 'word') {
      pos++;
      return parseCall(token);
    }
    if (token.type === ']') throw new LogoError('unmatchedBracket', { bracket: ']' }, token);
    const value = literalValue(parseExpression());
    throw new LogoError('noCommand', { value: show(value) }, token);
  }

  function parseCall(token) {
    const command = findCommand(token.value);
    if (!command) throw new LogoError('unknownCommand', { name: token.value }, token);
    const args = command.inputs.map((input) => {
      const next = tokens[pos];
      if (next?.type === ']' && openLists === 0) throw new LogoError('unmatchedBracket', { bracket: ']' }, next);
      if (!next || next.type === ']') {
        throw new LogoError('notEnoughInputs', { name: token.value }, token);
      }
      return parseExpression(token, input.type);
    });
    return { type: 'call', name: token.value, command, args, line: token.line, col: token.col };
  }

  // caller is the token of the command that wants this value as an input, type the input's type.
  function parseExpression(caller, type) {
    const token = tokens[pos++];
    if (token.type === '[') return type === 'list' ? parseInstructionList(pos - 1) : parseList(pos - 1);
    if (token.type === 'word') {
      const command = findCommand(token.value);
      if (command && !command.outputs) {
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
    const items = [];
    while (pos < close[open]) {
      const token = tokens[pos++];
      items.push(token.type === '[' ? parseList(pos - 1) : { ...token });
    }
    pos++;
    const node = { type: 'list', items, line: tokens[open].line, col: tokens[open].col };
    nodes.set(open, node);
    return node;
  }

  // The tokens are read once, as instructions; the list's items are then built from the same
  // tokens, reusing the nodes of the lists inside it, so parsing stays linear.
  function parseInstructionList(open) {
    checkBrackets(open);
    const end = close[open];
    pos = open + 1;
    const body = [];
    openLists++;
    while (pos < end) body.push(parseInstruction());
    openLists--;
    pos = end + 1;
    const items = [];
    for (let i = open + 1; i < end; i++) {
      if (tokens[i].type === '[') {
        items.push(nodes.get(i));
        i = close[i];
      } else {
        items.push({ ...tokens[i] });
      }
    }
    const node = { type: 'list', items, body, line: tokens[open].line, col: tokens[open].col };
    nodes.set(open, node);
    return node;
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
// word inside a list keeps its quote, as in UCBLogo: [setpc "red].
export function literalValue(node) {
  if (node.type === 'list') return node.items.map(literalValue);
  return node.type === 'quoted' ? `"${node.value}` : node.value;
}
