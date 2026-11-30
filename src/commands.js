// The single source of truth for primitives. The parser, the reference docs and the language
// switch all read this table; no command name is hard-coded anywhere else.
//
// Each entry:
//   id       stable internal name
//   names    { en: [...], hu: [...] }, the long name first; matched case- and accent-insensitively
//   inputs   [{ type, name: { en, hu } }], type is 'number' (more types come with later commands)
//   outputs  false for commands, or the type of the value a reporter outputs
//   doc      { en, hu }, one line
//   example  { en, hu }, a program that runs without errors
//   run      (ctx, args) => value, ctx is { turtle }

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
];

// Folds a name to its base letters in lower case: ELŐRE, elöre and elore all become elore.
export function foldName(name) {
  return name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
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
