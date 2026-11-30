// run(source) executes a whole program from a clean state and returns
// { turtle, segments, output, error, states }; output holds the lines print wrote, in order,
// and states the turtle's states for replaying the drawing (TurtleStates in turtle.js), or
// null when run with { states: false }, which skips recording them (the instant drawing).
// A syntax error means nothing runs; a runtime error keeps what was drawn before it.
// A run may call at most maxSteps primitives and procedures, so an endless loop stops with
// tooLong; procedures and instruction lists may run at most MAX_DEPTH inside each other, so
// runaway recursion stops with tooDeep.

import { LogoError, show } from './errors.js';
import { tokenize } from './lexer.js';
import { literalValue, parse } from './parser.js';
import { foldName } from './names.js';
import { Turtle } from './turtle.js';

export const MAX_STEPS = 1_000_000;

// How many procedures and instruction lists may run inside each other. Each level costs
// JavaScript stack, so recursion stops with tooDeep long before the stack overflows: Node's
// default stack holds about 1300 levels.
export const MAX_DEPTH = 500;

// What stop throws to return from the running procedure; never a LogoError, so it passes
// through every primitive (repeat) on its way to the procedure call.
const STOP = Symbol('stop');

// A random source that gives the same numbers for the same seed (mulberry32): pass it to run()
// as { random: seededRandom(42) } to make random deterministic, e.g. in tests.
export function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// random is a function giving numbers from 0 (included) to 1 (excluded), as Math.random does.
export function run(source, { maxSteps = MAX_STEPS, random = Math.random, states = true } = {}) {
  // A mistake in how run() is called is the developer's, not the child's: no LogoError.
  if (typeof random !== 'function') throw new TypeError(`random must be a function, not ${random}`);
  if (typeof states !== 'boolean') throw new TypeError(`states must be true or false, not ${states}`);
  if (typeof maxSteps !== 'number') throw new TypeError(`maxSteps must be a number, not ${maxSteps}`);
  if (!Number.isSafeInteger(maxSteps) || maxSteps < 0) {
    throw new RangeError(`maxSteps must be a nonnegative safe integer, not ${maxSteps}`);
  }
  const turtle = new Turtle({ record: states });
  // bodies maps each instruction list value to its parsed instructions, for runList;
  // listValues maps each instruction list node to its value, built once per run.
  const bodies = new WeakMap();
  const ctx = {
    turtle,
    random,
    bodies,
    listValues: new Map(),
    repcounts: [],
    variables: new Map(),
    output: [],
    steps: 0,
    maxSteps,
    // How many procedures are running, and how many procedures and instruction lists are
    // running inside each other.
    calls: 0,
    depth: 0,
    runList: (list) => {
      if (ctx.depth >= MAX_DEPTH) throw new LogoError('tooDeep', { limit: MAX_DEPTH });
      ctx.depth++;
      try {
        runInstructions(bodies.get(list), ctx);
      } finally {
        ctx.depth--;
      }
    },
    stop: () => {
      if (ctx.calls === 0) throw new LogoError('notInsideProcedure');
      throw STOP;
    },
  };
  let error = null;
  try {
    runInstructions(parse(tokenize(source)), ctx);
  } catch (e) {
    if (!(e instanceof LogoError)) throw e;
    error = e;
  }
  return { turtle: turtle.state(), segments: turtle.segments, output: ctx.output, error, states: turtle.states };
}

function runInstructions(instructions, ctx) {
  for (const instruction of instructions) {
    const value = evaluate(instruction, ctx);
    // A value that nobody uses (100, 2 + 3, repcount): the child forgot to say what to do with it.
    if (instruction.type !== 'call' || instruction.command.outputs) {
      throw new LogoError('noCommand', { value: show(value) }, instruction);
    }
  }
}

function evaluate(node, ctx) {
  if (node.type === 'variable') {
    const name = foldName(node.value);
    if (!ctx.variables.has(name)) throw new LogoError('unsetVariable', { name: node.value }, node);
    return ctx.variables.get(name);
  }
  if (node.type === 'minus') {
    const value = number('-', evaluate(node.operand, ctx), node.operand);
    return node.negate ? -value : value;
  }
  if (node.type === 'infix') {
    let result = evaluate(node.first, ctx);
    // Where the left operand came from: the first operand, then the operator that gave it.
    let left = node.first;
    for (const { op, operand, line, col } of node.rest) {
      result = infix(op, result, left, operand, ctx, { line, col });
      left = { line, col };
    }
    return result;
  }
  if (node.type !== 'call') {
    return node.body ? instructionListValue(node, ctx) : literalValue(node);
  }
  const args = node.args.map((arg, i) => {
    const value = evaluate(arg, ctx);
    const { type } = node.command.inputs[i];
    // A list input must be an instruction list from the program: a list from a variable has
    // no parsed instructions (running those is later work).
    if (!hasType(value, type) || (type === 'list' && !ctx.bodies.has(value))) {
      const code = type === 'list' ? 'notAList' : type === 'boolean' ? 'notABoolean' : 'wrongInputType';
      throw new LogoError(code, { name: node.name, value: show(value) }, arg);
    }
    return value;
  });
  if (++ctx.steps > ctx.maxSteps) throw new LogoError('tooLong', { limit: ctx.maxSteps }, node);
  if (node.command.body) {
    if (ctx.depth >= MAX_DEPTH) throw new LogoError('tooDeep', { name: node.name, limit: MAX_DEPTH }, node);
    return callProcedure(node.command, args, ctx);
  }
  try {
    return node.command.run(ctx, args);
  } catch (e) {
    // A primitive throws its LogoErrors without a position: they belong to this call.
    if (!(e instanceof LogoError) || e.line !== undefined) throw e;
    throw new LogoError(e.code, { name: node.name, ...e.params }, node);
  }
}

// Runs a procedure with its inputs bound to args. Inputs are local with dynamic scope, as in
// UCBLogo: the variables map holds the innermost binding of each name, and the outer one is
// put back when the procedure returns.
function callProcedure(procedure, args, ctx) {
  const saved = procedure.params.map((name) => [name, ctx.variables.has(name), ctx.variables.get(name)]);
  procedure.params.forEach((name, i) => ctx.variables.set(name, args[i]));
  ctx.calls++;
  ctx.depth++;
  try {
    runInstructions(procedure.body, ctx);
  } catch (e) {
    if (e !== STOP) throw e;
  } finally {
    ctx.calls--;
    ctx.depth--;
    for (const [name, had, value] of saved.reverse()) {
      if (had) ctx.variables.set(name, value);
      else ctx.variables.delete(name);
    }
  }
}

// The value of an instruction list, built once per run; the instruction lists inside it reuse
// their own values, so building every list of a program is linear in its size. A number too
// big in it is not an error yet: the body fails when it reaches it (repeat 0 [print 1e309]).
function instructionListValue(node, ctx) {
  let value = ctx.listValues.get(node);
  if (!value) {
    value = node.items.map((item) => (item.body ? instructionListValue(item, ctx) : literalValue(item, false)));
    ctx.listValues.set(node, value);
    ctx.bodies.set(value, node.body);
  }
  return value;
}

// An operand of an infix operator (or a unary minus) must be a number.
function number(op, value, node) {
  if (!hasType(value, 'number')) throw new LogoError('wrongInputType', { name: op, value: show(value) }, node);
  return value;
}

// The value of left op right; the right operand is evaluated after the left one is checked.
function infix(op, left, leftAt, rightNode, ctx, at) {
  if (op === '=') return truth(equal(left, evaluate(rightNode, ctx)));
  const a = number(op, left, leftAt);
  const b = number(op, evaluate(rightNode, ctx), rightNode);
  if (op === '<') return truth(a < b);
  if (op === '>') return truth(a > b);
  return arithmetic(op, a, b, at);
}

const truth = (value) => (value ? 'true' : 'false');

// As UCBLogo's equalp: numbers by value, words by their characters ignoring case (a number
// as print writes it, so "3 = 3), lists member by member.
function equal(a, b) {
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((item, i) => equal(item, b[i]));
  }
  if (typeof a === 'number' && typeof b === 'number') return a === b;
  return show(a).toLowerCase() === show(b).toLowerCase();
}

function arithmetic(op, left, right, at) {
  if (op === '/' && right === 0) throw new LogoError('divideByZero', { name: op }, at);
  const result = op === '+' ? left + right : op === '-' ? left - right : op === '*' ? left * right : left / right;
  if (!Number.isFinite(result)) throw new LogoError('numberTooBig', { name: op }, at);
  return result;
}

function hasType(value, type) {
  if (type === 'number') return typeof value === 'number' && Number.isFinite(value);
  if (type === 'list') return Array.isArray(value);
  if (type === 'word') return typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value));
  if (type === 'boolean') return typeof value === 'string' && ['true', 'false'].includes(value.toLowerCase());
  return true;
}
