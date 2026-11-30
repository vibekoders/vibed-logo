// The single source of truth for primitives. The parser, the reference docs and the language
// switch all read this table; no command name is hard-coded anywhere else.
//
// Each entry:
//   id       stable internal name
//   names    { en: [...], hu: [...] }, the long name first; matched case- and accent-insensitively
//   inputs   [{ type, name: { en, hu } }], type is 'number', 'word' (a quoted word such as
//            "red, or a number), 'list' (an instruction list), 'boolean' (the word true or
//            false, in any case, as = < > report them) or 'any' (any value)
//   outputs  false for commands, or the type of the value a reporter outputs
//   doc      { en, hu }, one line
//   example  { en, hu }, a program that runs without errors
//   run      (ctx, args) => value, ctx is { turtle, runList(list), repcounts, variables, output,
//            stop(), random() } (repcounts: the round of each running repeat, innermost last;
//            variables: values by foldName() of the name; output: the lines printed so far;
//            stop() returns from the running procedure; random() gives a number from 0 up to,
//            not including, 1, as Math.random does). The keywords to and end have no run: the
//            parser reads them.

import { findColor } from './colors.js';
import { LogoError, show } from './errors.js';
import { isVariableName } from './lexer.js';
import { foldName } from './names.js';

// The largest input of random: seededRandom gives multiples of 2^-32, Math.random finer ones.
const MAX_RANDOM = 2 ** 32;

export const commands = [
  {
    id: 'forward',
    names: { en: ['forward', 'fd'], hu: ['előre', 'e'] },
    inputs: [{ type: 'number', name: { en: 'distance', hu: 'távolság' } }],
    outputs: false,
    doc: {
      en: 'Moves the turtle forward by the given number of steps, drawing a line.',
      hu: 'A teknőc a megadott számú lépést megy előre, és vonalat húz.',
    },
    example: { en: 'forward 100', hu: 'előre 100' },
    run: ({ turtle }, [distance]) => turtle.forward(distance),
  },
  {
    id: 'back',
    names: { en: ['back', 'bk'], hu: ['hátra', 'h'] },
    inputs: [{ type: 'number', name: { en: 'distance', hu: 'távolság' } }],
    outputs: false,
    doc: {
      en: 'Moves the turtle back by the given number of steps, drawing a line.',
      hu: 'A teknőc a megadott számú lépést megy hátra, és vonalat húz.',
    },
    example: { en: 'back 100', hu: 'hátra 100' },
    run: ({ turtle }, [distance]) => turtle.back(distance),
  },
  {
    id: 'right',
    names: { en: ['right', 'rt'], hu: ['jobbra', 'j'] },
    inputs: [{ type: 'number', name: { en: 'angle', hu: 'szög' } }],
    outputs: false,
    doc: {
      en: 'Turns the turtle right (clockwise) by the given number of degrees.',
      hu: 'A teknőc a megadott számú fokkal jobbra fordul.',
    },
    example: { en: 'right 90 forward 100', hu: 'jobbra 90 előre 100' },
    run: ({ turtle }, [angle]) => turtle.right(angle),
  },
  {
    id: 'left',
    names: { en: ['left', 'lt'], hu: ['balra', 'b'] },
    inputs: [{ type: 'number', name: { en: 'angle', hu: 'szög' } }],
    outputs: false,
    doc: {
      en: 'Turns the turtle left (anticlockwise) by the given number of degrees.',
      hu: 'A teknőc a megadott számú fokkal balra fordul.',
    },
    example: { en: 'left 90 forward 100', hu: 'balra 90 előre 100' },
    run: ({ turtle }, [angle]) => turtle.left(angle),
  },
  {
    id: 'home',
    names: { en: ['home'], hu: ['haza'] },
    inputs: [],
    outputs: false,
    doc: {
      en: 'Sends the turtle back to the centre, facing up, drawing a line on the way.',
      hu: 'A teknőc visszamegy a közepére, felfelé néz, és útközben vonalat húz.',
    },
    example: { en: 'forward 100 right 90 forward 50 home', hu: 'előre 100 jobbra 90 előre 50 haza' },
    run: ({ turtle }) => turtle.home(),
  },
  {
    id: 'clearscreen',
    names: { en: ['clearscreen', 'cs'], hu: ['törölképernyő', 'tk'] },
    inputs: [],
    outputs: false,
    doc: {
      en: 'Erases the drawing and sends the turtle back to the centre, facing up.',
      hu: 'Letörli a rajzot, a teknőc visszamegy a közepére, és felfelé néz.',
    },
    example: { en: 'forward 100 clearscreen forward 50', hu: 'előre 100 törölképernyő előre 50' },
    run: ({ turtle }) => turtle.clearScreen(),
  },
  {
    id: 'hideturtle',
    names: { en: ['hideturtle', 'ht'], hu: ['elrejt'] },
    inputs: [],
    outputs: false,
    doc: {
      en: 'Hides the turtle. It still moves and draws.',
      hu: 'Elrejti a teknőcöt. Ugyanúgy mozog és rajzol tovább.',
    },
    example: { en: 'hideturtle forward 100', hu: 'elrejt előre 100' },
    run: ({ turtle }) => { turtle.visible = false; },
  },
  {
    id: 'showturtle',
    names: { en: ['showturtle', 'st'], hu: ['megmutat'] },
    inputs: [],
    outputs: false,
    doc: {
      en: 'Shows the turtle again after hideturtle.',
      hu: 'Újra megmutatja a teknőcöt, ha el volt rejtve.',
    },
    example: { en: 'hideturtle forward 100 showturtle', hu: 'elrejt előre 100 megmutat' },
    run: ({ turtle }) => { turtle.visible = true; },
  },
  {
    id: 'penup',
    names: { en: ['penup', 'pu'], hu: ['tollatfel', 'tf'] },
    inputs: [],
    outputs: false,
    doc: {
      en: 'Lifts the pen: the turtle moves without drawing until pendown.',
      hu: 'Felemeli a tollat: a teknőc nem rajzol, amíg le nem teszi.',
    },
    example: { en: 'forward 50 penup forward 50 pendown forward 50', hu: 'előre 50 tollatfel előre 50 tollatle előre 50' },
    run: ({ turtle }) => { turtle.penDown = false; },
  },
  {
    id: 'pendown',
    names: { en: ['pendown', 'pd'], hu: ['tollatle', 'tl'] },
    inputs: [],
    outputs: false,
    doc: {
      en: 'Puts the pen down again: the turtle draws when it moves.',
      hu: 'Újra leteszi a tollat: a teknőc rajzol, amikor mozog.',
    },
    example: { en: 'penup forward 50 pendown forward 50', hu: 'tollatfel előre 50 tollatle előre 50' },
    run: ({ turtle }) => { turtle.penDown = true; },
  },
  {
    id: 'setpencolor',
    names: { en: ['setpencolor', 'setpc'], hu: ['tollszín', 'tsz'] },
    inputs: [{ type: 'word', name: { en: 'color', hu: 'szín' } }],
    outputs: false,
    doc: {
      en: 'Changes the colour of the pen, e.g. "red. The lines drawn so far keep their colour.',
      hu: 'Megváltoztatja a toll színét, például "piros. A már megrajzolt vonalak színe marad.',
    },
    example: { en: 'setpencolor "red forward 100', hu: 'tollszín "piros előre 100' },
    run: ({ turtle }, [name]) => {
      const color = findColor(String(name));
      if (!color) throw new LogoError('unknownColor', { value: show(name) });
      turtle.penColor = color.id;
    },
  },
  {
    id: 'setpensize',
    names: { en: ['setpensize'], hu: ['tollvastagság', 'tv'] },
    inputs: [{ type: 'number', name: { en: 'size', hu: 'vastagság' } }],
    outputs: false,
    doc: {
      en: 'Changes how thick the pen draws, in steps. The size must be more than 0.',
      hu: 'Megváltoztatja, milyen vastagon rajzol a toll, lépésben. 0-nál nagyobbnak kell lennie.',
    },
    example: { en: 'setpensize 5 forward 100', hu: 'tollvastagság 5 előre 100' },
    run: ({ turtle }, [size]) => {
      if (size <= 0) throw new LogoError('wrongInputType', { value: show(size) });
      turtle.penSize = size;
    },
  },
  {
    id: 'repeat',
    names: { en: ['repeat'], hu: ['ismételd', 'ism'] },
    inputs: [
      { type: 'number', name: { en: 'count', hu: 'szám' } },
      { type: 'list', name: { en: 'instructions', hu: 'utasítások' } },
    ],
    outputs: false,
    doc: {
      en: 'Runs the instructions in the brackets the given number of times.',
      hu: 'A szögletes zárójelben lévő utasításokat a megadott számszor hajtja végre.',
    },
    example: { en: 'repeat 4 [forward 100 right 90]', hu: 'ismételd 4 [előre 100 jobbra 90]' },
    run: (ctx, [count, list]) => {
      // An empty list makes no primitive calls, so the step budget could not stop it.
      if (list.length === 0) return;
      ctx.repcounts.push(0);
      try {
        for (let i = 1; i <= count; i++) {
          ctx.repcounts[ctx.repcounts.length - 1] = i;
          ctx.runList(list);
        }
      } finally {
        ctx.repcounts.pop();
      }
    },
  },
  {
    id: 'repcount',
    names: { en: ['repcount'], hu: ['ismszám'] },
    inputs: [],
    outputs: 'number',
    doc: {
      en: 'Outputs which round of the innermost repeat is running, starting at 1.',
      hu: 'Megadja, hányadik körnél tart a legbelső ismétlés, 1-től kezdve.',
    },
    example: { en: 'repeat 10 [forward repcount right 90]', hu: 'ismételd 10 [előre ismszám jobbra 90]' },
    run: ({ repcounts }) => {
      if (repcounts.length === 0) throw new LogoError('notInsideRepeat');
      return repcounts[repcounts.length - 1];
    },
  },
  {
    id: 'if',
    names: { en: ['if'], hu: ['ha'] },
    inputs: [
      { type: 'boolean', name: { en: 'condition', hu: 'feltétel' } },
      { type: 'list', name: { en: 'instructions', hu: 'utasítások' } },
    ],
    outputs: false,
    doc: {
      en: 'Runs the instructions in the brackets only if the condition is true, e.g. 1 < 2.',
      hu: 'Csak akkor hajtja végre a szögletes zárójelben lévő utasításokat, ha a feltétel igaz (true), például 1 < 2.',
    },
    example: { en: 'if 1 < 2 [forward 100]', hu: 'ha 1 < 2 [előre 100]' },
    run: (ctx, [condition, list]) => {
      if (isTrue(condition)) ctx.runList(list);
    },
  },
  {
    id: 'ifelse',
    names: { en: ['ifelse'], hu: ['hakülönben'] },
    inputs: [
      { type: 'boolean', name: { en: 'condition', hu: 'feltétel' } },
      { type: 'list', name: { en: 'if true', hu: 'ha igaz' } },
      { type: 'list', name: { en: 'if false', hu: 'ha hamis' } },
    ],
    outputs: false,
    doc: {
      en: 'Runs the first instructions if the condition is true, the second ones if it is false.',
      hu: 'Ha a feltétel igaz (true), az első utasításokat hajtja végre, ha hamis (false), a másodikakat.',
    },
    example: {
      en: 'ifelse 1 = 2 [forward 100] [right 90 forward 50]',
      hu: 'hakülönben 1 = 2 [előre 100] [jobbra 90 előre 50]',
    },
    run: (ctx, [condition, ifTrue, ifFalse]) => ctx.runList(isTrue(condition) ? ifTrue : ifFalse),
  },
  {
    id: 'random',
    names: { en: ['random'], hu: ['véletlen'] },
    inputs: [{ type: 'number', name: { en: 'count', hu: 'szám' } }],
    outputs: 'number',
    doc: {
      en: 'Outputs a whole number chosen at random from 0 up to one less than the given number.',
      hu: 'Egy véletlenszerű egész számot ad 0-tól a megadott számnál eggyel kisebbig.',
    },
    example: {
      en: 'repeat 10 [forward random 50 right 90]',
      hu: 'ismételd 10 [előre véletlen 50 jobbra 90]',
    },
    run: ({ random }, [count]) => {
      // Above 2^32 seededRandom (32 bits) could not reach every whole number below count.
      if (!Number.isInteger(count) || count < 1 || count > MAX_RANDOM) {
        throw new LogoError('wrongInputType', { value: show(count) });
      }
      // min: a random source that gives exactly 1 must not give count.
      return Math.min(Math.floor(random() * count), count - 1);
    },
  },
  {
    id: 'make',
    names: { en: ['make'], hu: ['legyen'] },
    inputs: [
      { type: 'word', name: { en: 'name', hu: 'név' } },
      { type: 'any', name: { en: 'value', hu: 'érték' } },
    ],
    outputs: false,
    doc: {
      en: 'Gives a variable a value: make "side 100. Then :side is 100.',
      hu: 'Értéket ad egy változónak: legyen "oldal 100. Ezután :oldal értéke 100.',
    },
    example: {
      en: 'make "side 100 repeat 4 [forward :side right 90]',
      hu: 'legyen "oldal 100 ismételd 4 [előre :oldal jobbra 90]',
    },
    run: ({ variables }, [name, value]) => {
      // make "side-length could never be read back: :side-length is :side - length.
      if (!isVariableName(String(name))) throw new LogoError('badVariableName', { value: String(name) });
      variables.set(foldName(String(name)), value);
    },
  },
  {
    id: 'print',
    names: { en: ['print', 'pr'], hu: ['kiír', 'ki'] },
    inputs: [{ type: 'any', name: { en: 'value', hu: 'érték' } }],
    outputs: false,
    doc: {
      en: 'Writes a number or a word on a new line under the program.',
      hu: 'Kiír egy számot vagy egy szót egy új sorba a program alá.',
    },
    example: { en: 'print 2 + 3 * 4', hu: 'kiír 2 + 3 * 4' },
    // A list is printed without its outer brackets, as in UCBLogo.
    run: ({ output }, [value]) => { output.push(Array.isArray(value) ? show(value).slice(1, -1) : show(value)); },
  },
  {
    id: 'stop',
    names: { en: ['stop'], hu: ['állj'] },
    inputs: [],
    outputs: false,
    doc: {
      en: 'Stops the procedure that is running; the program goes on after where it was called.',
      hu: 'Befejezi a futó eljárást; a program ott folytatódik, ahonnan meghívták.',
    },
    example: {
      en: 'to line forward 50 stop forward 50 end line',
      hu: 'tanuld vonal előre 50 állj előre 50 vége vonal',
    },
    run: (ctx) => ctx.stop(),
  },
  {
    // A keyword, not a primitive: the parser reads to name :input ... end itself, so it has no run.
    id: 'to',
    names: { en: ['to'], hu: ['tanuld'] },
    inputs: [],
    outputs: false,
    doc: {
      en: 'Teaches the turtle a new procedure: to name :input ... end. Then use its name like a command.',
      hu: 'Új eljárást tanít a teknőcnek: tanuld név :bemenet ... vége. Utána a nevével hívhatod, mint egy parancsot.',
    },
    example: {
      en: 'to square :size repeat 4 [forward :size right 90] end square 100',
      hu: 'tanuld négyzet :oldal ismételd 4 [előre :oldal jobbra 90] vége négyzet 100',
    },
  },
  {
    // A keyword, not a primitive: it ends the procedure that to started.
    id: 'end',
    names: { en: ['end'], hu: ['vége'] },
    inputs: [],
    outputs: false,
    doc: {
      en: 'Ends a procedure started with to.',
      hu: 'Lezárja a tanuld-dal kezdett eljárást.',
    },
    example: {
      en: 'to line forward 100 end line',
      hu: 'tanuld vonal előre 100 vége vonal',
    },
  },
];

export { foldName };

// A 'boolean' input is the word true or false, in any case (the interpreter checks which).
function isTrue(condition) {
  return condition.toLowerCase() === 'true';
}

const byFoldedName = new Map();
for (const command of commands) {
  for (const name of [...command.names.en, ...command.names.hu]) {
    byFoldedName.set(foldName(name), command);
  }
}

export function findCommand(name) {
  return byFoldedName.get(foldName(name));
}
