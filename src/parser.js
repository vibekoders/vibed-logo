// Turns tokens into a list of instructions, using the command table to know how many inputs
// each command takes. Nodes:
//   { type: 'call', name, command, args, line, col }   name as written, command from the table
//                                                       or a procedure defined with to ... end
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
// A definition (to name :input ... end) is not an instruction: its body goes into the
// procedure, which every call of it shares.
// Expressions follow UCBLogo: * and / bind tighter than + and -, a unary minus tighter than
// both, the comparisons = < > looser than all of them (1 + 1 = 2), and a command's inputs are
// whole expressions (fd :side * 2). A minus sign is unary when no complete expression comes
// before it, or when the lexer marked it unary (fd 3 -:a).

import { commands, findCommand } from './commands.js';
import { LogoError } from './errors.js';
import { closestName, foldName } from './names.js';

// Every primitive's names in each language, for suggestions when a command is unknown, and the
// language of each folded primitive name.
const PRIMITIVE_NAMES = {
  en: commands.flatMap((command) => command.names.en),
  hu: commands.flatMap((command) => command.names.hu),
};
const LANGUAGE_OF = new Map(Object.entries(PRIMITIVE_NAMES)
  .flatMap(([lang, names]) => names.map((name) => [foldName(name), lang])));

// Lists, parentheses and reporters used as inputs (random random 5) deeper than this (together)
// are a syntax error, so deep nesting cannot overflow the stack.
export const MAX_NESTING = 100;

// From the loosest to the tightest: comparisons, then + -, then * /.
const LEVELS = [['=', '<', '>'], ['+', '-'], ['*', '/']];
// The tokens that make one word in a list used as data when they touch: [2+3], [fd -:a],
// [a(b)], [Hello,]. As in UCBLogo, only spaces and brackets end a word inside a list.
const JOINS = new Set(['number', 'word', 'quoted', 'variable', 'punctuation', '(', ')', ...LEVELS.flat()]);

export function parse(tokens) {
  const { close, closeParen, tooDeep, innermostUnclosed } = matchBrackets(tokens);
  // Procedures are collected first, so a call above its definition parses by its arity.
  const { definitions, procedures } = collectDefinitions(tokens, close, closeParen);
  const lookup = (name) => findCommand(name) ?? procedures.get(foldName(name));
  // The node of each list parsed so far, by the index of its [.
  const nodes = new Map();
  let pos = 0;
  // How many instruction lists we are inside: outside all of them, a ] closes nothing.
  let openLists = 0;
  // How many parentheses are open in the current list (or program): without one, a ) closes nothing.
  let openParens = 0;
  // How deep lists and parentheses are nested here.
  let depth = 0;
  // The index of the end of the procedure being parsed (-1 outside procedures).
  let bodyEnd = -1;

  function enter(token) {
    if (++depth > MAX_NESTING) {
      const params = token.type === '(' ? { limit: MAX_NESTING, bracket: '(' }
        : token.type === 'word' ? { limit: MAX_NESTING, name: token.value } : { limit: MAX_NESTING };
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
    const command = lookup(token.value);
    if (!command) {
      // The closest primitive or procedure of the program, as the child might have meant it.
      // On a tie the language the program's other primitives are mostly in wins (stz -> tsz
      // after előre, st after fd), then the table order, then the procedures.
      const [first, second] = programLanguage(tokens, close) === 'hu' ? ['hu', 'en'] : ['en', 'hu'];
      const names = [...PRIMITIVE_NAMES[first], ...PRIMITIVE_NAMES[second],
        ...[...procedures.values()].map((procedure) => procedure.name)];
      const suggestion = closestName(token.value, names);
      throw new LogoError('unknownCommand', suggestion ? { name: token.value, suggestion } : { name: token.value }, token);
    }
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
    if (token === undefined || token.type === ']' || token.type === ')' || pos === bodyEnd) {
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
      const command = lookup(token.value);
      // A definition can only start outside lists, expressions and other procedures, and the
      // end of one is never read as an instruction.
      if (command?.id === 'to') throw new LogoError('misplacedTo', { name: token.value }, token);
      if (command?.id === 'end') throw new LogoError('endWithoutTo', { name: token.value }, token);
      if (command && !command.outputs && caller) {
        // repeat 4 fd 10: the child forgot the brackets, which says more than notAReporter.
        if (type === 'list') throw new LogoError('notAList', { name: caller.value, value: token.value }, token);
        throw new LogoError('notAReporter', { name: token.value, caller: caller.value }, token);
      }
      if (!caller) return parseCall(token);
      // random random ... 5: each reporter used as an input nests one deeper.
      enter(token);
      const node = parseCall(token);
      depth--;
      return node;
    }
    // "red as an input is the word red.
    const nodeType = token.type === 'quoted' ? 'word' : token.type;
    return { type: nodeType, value: token.value, line: token.line, col: token.col };
  }

  // (2 + 3) * 4. As an instruction, (fd 10) is fd 10.
  function parseParenthesized(open, caller, type) {
    const first = tokens[pos];
    if (first === undefined || first.type === ']' || pos === bodyEnd) {
      throw new LogoError('unmatchedBracket', { bracket: '(' }, open);
    }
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

  // Whether a ) closes the parenthesis that is open at k, before the end of the current list
  // or procedure.
  function hasCloseParen(k) {
    let parens = 0;
    const limit = bodyEnd === -1 ? tokens.length : bodyEnd;
    for (; k < limit; k++) {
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

  // to name :input ... end: the body is parsed into the procedure; the definition itself is
  // not an instruction. Inside the body, its end stops a command short like a ] does.
  function parseDefinition(definition) {
    if (definition.error) throw definition.error;
    const { procedure, bodyStart, end, stop } = definition;
    pos = bodyStart;
    bodyEnd = end === -1 ? tokens.length : end;
    // A to the body reads as an input is misplacedTo; one it reaches between instructions
    // means this procedure has no end.
    while (pos < stop) procedure.body.push(parseInstruction());
    // Only an unclosed [ leaves a body without its end, and parsing it has thrown already.
    if (end === -1) throw definition.missingEnd;
    bodyEnd = -1;
    pos = end + 1;
  }

  const program = [];
  while (pos < tokens.length) {
    const definition = definitions.get(pos);
    if (definition) parseDefinition(definition);
    else program.push(parseInstruction());
  }
  return program;
}

const keyword = (token) => (token?.type === 'word' ? findCommand(token.value)?.id : undefined);

// Finds every to ... end outside lists, before anything is parsed, so a procedure can be
// called above its definition. definitions maps the index of each such to to
// { procedure, bodyStart, end, stop, error, missingEnd }: end is the index of its end (-1 if
// there is none), stop that of the token its body stops at, error the syntax error to report
// when the parser reaches the to, if any.
// procedures maps the folded name of each well-named procedure to a command-like
// { name, params, inputs, outputs: false, body }, whose body the parser fills in.
// A to before the end of the one above means that one has no end: children forget the end
// far more often than they try to define a procedure inside another.
function collectDefinitions(tokens, close, closeParen) {
  const definitions = new Map();
  const procedures = new Map();
  let i = 0;
  while (i < tokens.length) {
    if (tokens[i].type === '[') {
      i = close[i] === -1 ? tokens.length : close[i] + 1;
      continue;
    }
    if (keyword(tokens[i]) !== 'to') {
      i++;
      continue;
    }
    const to = tokens[i];
    // The name, like the inputs, is on the to line only: a word on the next line is the body.
    const nameToken = tokens[i + 1]?.line === to.line ? tokens[i + 1] : undefined;
    const error = nameError(to, nameToken, procedures);
    let k = nameToken?.type === 'word' && keyword(nameToken) !== 'end' ? i + 2 : i + 1;
    const params = [];
    // As in UCBLogo, the inputs are on the to line too: a :name on the next line is the body.
    while (tokens[k]?.type === 'variable' && tokens[k].line === to.line) params.push(foldName(tokens[k++].value));
    const bodyStart = k;
    let end = -1;
    let unclosed = false;
    // The index of the ) that closes the parentheses we are inside (-1 outside them): a to in
    // there is left to the parser, which reports it as misplacedTo.
    let parenClose = -1;
    while (k < tokens.length) {
      if (tokens[k].type === '[') {
        unclosed = close[k] === -1;
        k = unclosed ? tokens.length : close[k] + 1;
      } else if (keyword(tokens[k]) === 'end') {
        end = k;
        break;
      } else if (keyword(tokens[k]) === 'to' && k > parenClose) {
        break;
      } else {
        if (tokens[k].type === '(' && k > parenClose) parenClose = closeParen[k];
        k++;
      }
    }
    const procedure = { name: nameToken?.value, params, inputs: params.map(() => ({ type: 'any' })), outputs: false, body: [] };
    if (!error) procedures.set(foldName(procedure.name), procedure);
    const missingEnd = end === -1 ? new LogoError('missingEnd', { name: procedure.name, end: endName(to) }, to) : null;
    // An unclosed [ in the body is the real mistake: parsing the body reports it. So is a to
    // the body reads as an input (print to q): only parsing tells it from one between
    // instructions.
    const parseFirst = unclosed || k < tokens.length;
    definitions.set(i, { procedure, bodyStart, end, stop: k, error: error ?? (parseFirst ? null : missingEnd), missingEnd });
    i = end === -1 ? k : end + 1;
  }
  return { definitions, procedures };
}

// The language most of the program's primitive names are written in ('en' on a tie or none).
// Only words in command position count: those outside lists and inside instruction lists, not
// those in a list used as data (print [home sweet home]). The program may not parse, so the
// lists a primitive takes as instructions are the next ones at its own level: no reporter
// takes a list, so nothing else can come in between in a program that parses.
function programLanguage(tokens, close) {
  const count = { en: 0, hu: 0 };
  // For each instruction list we are inside (the program first): how many of the next lists in
  // it are instruction lists.
  const pending = [0];
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (token.type === '[') {
      if (pending.at(-1) > 0) {
        pending[pending.length - 1]--;
        pending.push(0);
      } else {
        i = close[i] === -1 ? tokens.length : close[i];
      }
    } else if (token.type === ']') {
      if (pending.length > 1) pending.pop();
    } else if (token.type === 'word') {
      const lang = LANGUAGE_OF.get(foldName(token.value));
      if (lang) count[lang]++;
      const lists = findCommand(token.value)?.inputs.filter((input) => input.type === 'list').length;
      if (lists) pending[pending.length - 1] = lists;
    }
  }
  return count.hu > count.en ? 'hu' : 'en';
}

// What is wrong with the name after to, if anything.
function nameError(to, token, procedures) {
  if (token === undefined) return new LogoError('notEnoughInputs', { name: to.value }, to);
  if (token.type !== 'word') return new LogoError('wrongInputType', { name: to.value, value: token.text }, token);
  if (findCommand(token.value)) return new LogoError('primitiveRedefined', { name: token.value }, token);
  if (procedures.has(foldName(token.value))) return new LogoError('procedureDefinedTwice', { name: token.value }, token);
  return null;
}

// The name of end in the language the to was written in: tanuld ... vége, to ... end.
function endName(to) {
  const lang = findCommand(to.value).names.hu.some((name) => foldName(name) === foldName(to.value)) ? 'hu' : 'en';
  return commands.find((command) => command.id === 'end').names[lang][0];
}

// One pass over the tokens: close[i] is the index of the ] matching the [ at i (-1 if there is
// none), closeParen[i] that of the ) matching the ( at i in the same list (-1 if there is none),
// tooDeep the index of the first [ nested more than MAX_NESTING deep (Infinity if none),
// innermostUnclosed the index of the last [ left open: every unclosed [ contains it.
// A ] that closes nothing is left for the parser to report where it meets it.
function matchBrackets(tokens) {
  const close = new Array(tokens.length);
  const closeParen = new Array(tokens.length);
  const open = [];
  // The open parentheses of each list we are inside, the program's first.
  const parens = [[]];
  let tooDeep = Infinity;
  tokens.forEach((token, i) => {
    if (token.type === '[') {
      open.push(i);
      parens.push([]);
      close[i] = -1;
      if (open.length > MAX_NESTING && tooDeep === Infinity) tooDeep = i;
    } else if (token.type === ']') {
      if (open.length > 0) {
        close[open.pop()] = i;
        parens.pop();
      } else {
        parens[0] = [];
      }
    } else if (token.type === '(') {
      parens.at(-1).push(i);
      closeParen[i] = -1;
    } else if (token.type === ')' && parens.at(-1).length > 0) {
      closeParen[parens.at(-1).pop()] = i;
    }
  });
  return { close, closeParen, tooDeep, innermostUnclosed: open.at(-1) };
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
