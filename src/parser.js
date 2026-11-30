// Turns tokens into a list of instructions, using the command table to know how many inputs
// each command takes. Nodes:
//   { type: 'call', name, command, args, line, col }   name as written, command from the table
//   { type: 'number', value, line, col }
//   { type: 'word', value, line, col }                  only inside lists
//   { type: 'list', items, line, col }                  items are number, word and list nodes

import { findCommand } from './commands.js';
import { LogoError, show } from './errors.js';

// Lists deeper than this are a syntax error, so deep nesting cannot overflow the stack.
export const MAX_NESTING = 100;

export function parse(tokens) {
  let pos = 0;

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
    const args = command.inputs.map(() => {
      const next = tokens[pos];
      if (!next || next.type === ']') {
        throw new LogoError('notEnoughInputs', { name: token.value }, token);
      }
      return parseExpression(token);
    });
    return { type: 'call', name: token.value, command, args, line: token.line, col: token.col };
  }

  // caller is the token of the command that wants this value as an input.
  function parseExpression(caller) {
    const token = tokens[pos++];
    if (token.type === '[') return parseList(token, 1);
    if (token.type === 'word') {
      const command = findCommand(token.value);
      if (command && !command.outputs) {
        throw new LogoError('notAReporter', { name: token.value, caller: caller.value }, token);
      }
      return parseCall(token);
    }
    return { type: token.type, value: token.value, line: token.line, col: token.col };
  }

  function parseList(open, depth) {
    if (depth > MAX_NESTING) throw new LogoError('tooDeeplyNested', { limit: MAX_NESTING }, open);
    const items = [];
    while (tokens[pos]?.type !== ']') {
      if (pos >= tokens.length) throw new LogoError('unmatchedBracket', { bracket: '[' }, open);
      const token = tokens[pos++];
      items.push(token.type === '[' ? parseList(token, depth + 1) : { ...token });
    }
    pos++;
    return { type: 'list', items, line: open.line, col: open.col };
  }

  const program = [];
  while (pos < tokens.length) program.push(parseInstruction());
  return program;
}

// The runtime value of a literal node: a number, a word (string) or a list (array).
export function literalValue(node) {
  return node.type === 'list' ? node.items.map(literalValue) : node.value;
}
