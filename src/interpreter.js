// run(source) executes a whole program from a clean state and returns { turtle, segments, error }.
// A syntax error means nothing runs; a runtime error keeps what was drawn before it.

import { LogoError, show } from './errors.js';
import { tokenize } from './lexer.js';
import { literalValue, parse } from './parser.js';
import { Turtle } from './turtle.js';

export function run(source) {
  const turtle = new Turtle();
  const ctx = { turtle };
  let error = null;
  try {
    const program = parse(tokenize(source));
    for (const instruction of program) evaluate(instruction, ctx);
  } catch (e) {
    if (!(e instanceof LogoError)) throw e;
    error = e;
  }
  return { turtle: turtle.state(), segments: turtle.segments, error };
}

function evaluate(node, ctx) {
  if (node.type !== 'call') return literalValue(node);
  const args = node.args.map((arg, i) => {
    const value = evaluate(arg, ctx);
    if (!hasType(value, node.command.inputs[i].type)) {
      throw new LogoError('wrongInputType', { name: node.name, value: show(value) }, arg);
    }
    return value;
  });
  try {
    return node.command.run(ctx, args);
  } catch (e) {
    // A primitive throws its LogoErrors without a position: they belong to this call.
    if (!(e instanceof LogoError) || e.line !== undefined) throw e;
    throw new LogoError(e.code, { name: node.name, ...e.params }, node);
  }
}

function hasType(value, type) {
  if (type === 'number') return typeof value === 'number' && Number.isFinite(value);
  return true;
}
