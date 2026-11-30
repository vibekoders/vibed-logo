// run(source) executes a whole program from a clean state and returns { turtle, segments, error }.
// A syntax error means nothing runs; a runtime error keeps what was drawn before it.
// A run may call at most maxSteps primitives, so an endless loop stops with tooLong.

import { LogoError, show } from './errors.js';
import { tokenize } from './lexer.js';
import { literalValue, parse } from './parser.js';
import { Turtle } from './turtle.js';

export const MAX_STEPS = 1_000_000;

export function run(source, { maxSteps = MAX_STEPS } = {}) {
  // A mistake in how run() is called is the developer's, not the child's: no LogoError.
  if (typeof maxSteps !== 'number') throw new TypeError(`maxSteps must be a number, not ${maxSteps}`);
  if (!Number.isSafeInteger(maxSteps) || maxSteps < 0) {
    throw new RangeError(`maxSteps must be a nonnegative safe integer, not ${maxSteps}`);
  }
  const turtle = new Turtle();
  // bodies maps each instruction list value to its parsed instructions, for runList;
  // listValues maps each instruction list node to its value, built once per run.
  const bodies = new WeakMap();
  const ctx = {
    turtle,
    bodies,
    listValues: new Map(),
    repcounts: [],
    steps: 0,
    maxSteps,
    runList: (list) => runInstructions(bodies.get(list), ctx),
  };
  let error = null;
  try {
    runInstructions(parse(tokenize(source)), ctx);
  } catch (e) {
    if (!(e instanceof LogoError)) throw e;
    error = e;
  }
  return { turtle: turtle.state(), segments: turtle.segments, error };
}

function runInstructions(instructions, ctx) {
  for (const instruction of instructions) {
    const value = evaluate(instruction, ctx);
    // A reporter's value that nobody uses: the child forgot to say what to do with it.
    if (instruction.command.outputs) throw new LogoError('noCommand', { value: show(value) }, instruction);
  }
}

function evaluate(node, ctx) {
  if (node.type !== 'call') {
    return node.body ? instructionListValue(node, ctx) : literalValue(node);
  }
  const args = node.args.map((arg, i) => {
    const value = evaluate(arg, ctx);
    const { type } = node.command.inputs[i];
    if (!hasType(value, type)) {
      const code = type === 'list' ? 'notAList' : 'wrongInputType';
      throw new LogoError(code, { name: node.name, value: show(value) }, arg);
    }
    return value;
  });
  if (++ctx.steps > ctx.maxSteps) throw new LogoError('tooLong', { limit: ctx.maxSteps }, node);
  try {
    return node.command.run(ctx, args);
  } catch (e) {
    // A primitive throws its LogoErrors without a position: they belong to this call.
    if (!(e instanceof LogoError) || e.line !== undefined) throw e;
    throw new LogoError(e.code, { name: node.name, ...e.params }, node);
  }
}

// The value of an instruction list, built once per run; the instruction lists inside it reuse
// their own values, so building every list of a program is linear in its size.
function instructionListValue(node, ctx) {
  let value = ctx.listValues.get(node);
  if (!value) {
    value = node.items.map((item) => (item.body ? instructionListValue(item, ctx) : literalValue(item)));
    ctx.listValues.set(node, value);
    ctx.bodies.set(value, node.body);
  }
  return value;
}

function hasType(value, type) {
  if (type === 'number') return typeof value === 'number' && Number.isFinite(value);
  if (type === 'list') return Array.isArray(value);
  if (type === 'word') return typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value));
  return true;
}
