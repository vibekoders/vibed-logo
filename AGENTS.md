# vibed-logo: notes for coding agents

Logo in the browser for children, Hungarian and English. Read `PRD.md` first; earlier
choices are in `DECISIONS.md` and are binding unless an issue says otherwise.

## Commands

- Tests: `node --test` (Node 22+). One file: `node --test test/<file>.test.js`.
- Serve locally: `python3 -m http.server`, then open http://localhost:8000.
- No install, no build step, no dependencies (runtime or dev).

## Architecture

```
source ─► lexer.js ─► parser.js ─► interpreter.js ─► { turtle, segments, output, error, states }
                         ▲               │                      │
                    commands.js      turtle.js              render.js ─► <canvas>
```

- `src/lexer.js`: `tokenize(source)` → tokens `{ type, value, line, col }`; types are
  `number`, `word`, `quoted` (`"red`, value `red`), `variable` (`:side`, value `side`), `[`, `]`,
  `(`, `)`, `+`, `-`, `*`, `/`, `=`, `<`, `>`. A `-` at the start of a token before a digit is part of a
  negative number; a `-` token with a space before it and none after has `unary: true`
  (UCBLogo's rule, see the lexer's header). `;` starts a comment. Line and col are 1-based; col counts code
  points and CR, LF and CRLF all end a line.
- `src/parser.js`: `parse(tokens)` → instruction nodes (`call`, `number`, `word`, `variable`,
  `list`, `minus`, `infix`), using the command table for input counts. Every input and every
  instruction is an infix expression (`*` `/` before `+` `-` before `=` `<` `>`, unary minus
  tightest); an instruction that is not a command call is a runtime `noCommand`. Syntax errors are thrown here, so nothing runs.
  The `[ ... ]` given to a `list` input is an instruction list: a `list` node with a `body`
  of parsed instructions, so errors inside it are syntax errors too.
  `to name :input ... end` definitions are collected before parsing (calls may come first);
  a call of a procedure is a `call` node whose `command` is the procedure
  `{ name, params, inputs, outputs: false, body }`. `to` and `end` are keyword entries in the
  command table (no `run`); the parser recognises them by `id`. An unknown command is
  `unknownCommand` with `params.suggestion`, the closest primitive or procedure name
  (`closestName()` in `src/names.js`), when one is close enough.
- `src/interpreter.js`: `run(source, { maxSteps, random, states })` → `{ turtle: { x, y, heading, visible },
  segments, output, error, states }`; `output` is the array of lines `print` wrote; `states` is the
  turtle's `TurtleStates` for replaying the drawing, or `null` with `states: false` (instant drawing,
  nothing recorded). Input types (`number`, `word`, `list`, `boolean`) are checked at run time; a
  `word` input takes a quoted word or a number, a `boolean` input the word `true` or `false` in
  any case (else `notABoolean`). Comparisons report the words `true`/`false`. `random` is a
  function like `Math.random` (default); tests pass `seededRandom(seed)` from the same module
  so random numbers are deterministic. Every primitive
  call, reporters included, is a step; more than `maxSteps` (default 1,000,000; a bad value
  throws `TypeError`/`RangeError`) stops the run with `tooLong`.
  Primitives get `ctx = { turtle, runList(list), repcounts, variables, output, stop(), random() }`: run an
  instruction list with `ctx.runList(list)`, never by walking the parse tree themselves;
  `variables` is a `Map` keyed by `foldName(name)`, so variable names fold like command names.
  It always holds the innermost binding: a procedure call binds its inputs there and puts the
  outer values back when it returns (dynamic scope). Procedure calls are steps too, and
  procedures and instruction lists may run at most `MAX_DEPTH` (500) inside each other
  (`tooDeep`), so recursion never overflows the JavaScript stack.
  Infix operators are syntax, not primitives: they are not in the command table and are not
  steps; their errors use the operator as `params.name`.
- `src/turtle.js`: turtle state, its pen, and the segments `{ x1, y1, x2, y2, color, width }`
  it draws; `TurtleStates`, one state per move, turn, `cs`, `ht` and `st`, packed in typed arrays
  (a segment range into the turtle's `trail`, never a copy), `states.at(i)` → `{ turtle, segments }`,
  the shape `render()` draws; a new command that moves, turns or shows the turtle must record one
  through a `Turtle` method. `color` is a colour `id` from `src/colors.js`, which only `render.js` (canvas) and
  `svg.js` (SVG export) turn into CSS, both through that shared palette.
- `src/commands.js`: the command table, `foldName()` (from `src/names.js`) and `findCommand()`;
  also `groups` (the reference's groups, each titled by the i18n key `group<Name>`, e.g.
  `groupMovement`) and `syntax`, hand-written entries for the forms that are not commands
  (`:name`, `"word`, `[ ]`, operators, `( )`) in the same format without `run`, which
  `findCommand()` never finds.
- `src/reference.js`: `referenceSections(lang)`, the command reference built from the table and
  `syntax`, by group; `app.js` turns it into the Commands panel over the editor (not the output; the editor is `inert` meanwhile) (built when it
  opens and on a language switch), whose Try it runs an example without keeping it (Back to my program restores the program from before).
- `src/examples.js`: the example gallery, `examples` (`id`, `title.{hu,en}`, `code.{hu,en}`); each
  version uses its own language's names and comments, and both must run without errors and
  draw the same segments (`test/examples.test.js`). `app.js` shows it as the Examples menu,
  which loads an example like the reference's Try it (Back to my program works the same).
- `src/colors.js`: the one table of pen colours (`id`, `names.{en,hu}`, `css`) and `findColor()`.
- `src/errors.js`: `LogoError` (`error.message` is English; the UI formats the code with
  its own language), `formatMessage` re-exported from `i18n.js`, and `show(value)`, which
  writes numbers with at most 15 significant digits (print and messages use it).
- `src/i18n.js`: every UI string, keyed, in `hu` and `en` (the same keys; a test checks), and
  `translate(lang, key, params)`; also `errorMessages`, one message per `LogoError` code in
  both languages, and `formatMessage(code, params, lang)` (English by default). `index.html` holds no UI text: it marks elements with
  `data-i18n="key"` (text) or `data-i18n-title` / `data-i18n-aria-label` (attributes), and
  `app.js` fills them in for the UI language at load and on every HU / EN switch.
- `src/storage.js`: the program in `localStorage` (`loadProgram(storage, lang)`, which gives the
  welcome program when nothing is kept, and `saveProgram(storage, text)`; both take the storage
  and never throw) and in files (`programFile(text, name)` → `<name>.logo`, `readProgramFile`,
  `isProgramFileName`, `programName`); it uses only `Blob`/`File`, which Node has too.
- `src/share.js`: the program in a link, `<page>#code=<UTF-8 as base64url, no padding>`
  (`shareLink(pageUrl, text)`, `programFromHash(hash)`, which gives null for a missing,
  malformed or blank program and never throws; `MAX_LINK_LENGTH` is 8,000).
- `src/svg.js`: `toSVG(result)`, the drawing of a run as an SVG file (one `<line>` per segment,
  y flipped, white background, cropped with `SVG_MARGIN`). `render(canvas, result, options)`
  takes `{ size, background, showTurtle }` for pictures drawn off the page (the PNG export).
- `src/render.js` (canvas) and `src/app.js` (UI wiring) are the only browser-only modules.
  `app.js` reads `document`, `localStorage`, `location`, `history`, `navigator.clipboard` and
  `requestAnimationFrame` / `cancelAnimationFrame` once, at load, so the tests can hand it fakes.
  Its speed switch (slow, fast, instant) replays `states` with `requestAnimationFrame`.

## Rules

- `src/commands.js` is the single source of truth for primitives: names in both languages,
  typed inputs, `group`, `doc` and `example` in both languages, `run`. A new command or syntax
  form needs all of them; the reference lists it with no other change. Never hard-code a command name
  anywhere else.
- Names are matched case- and accent-insensitively through `foldName()`; no two primitive
  names may fold to the same name (a test checks this).
- Everything except `render.js` and `app.js` is pure and runs in Node: no DOM, no globals.
- User mistakes are `LogoError(code, params, { line, col })`, never plain `Error`s. Add a
  message for every new code to `errorMessages` in `src/i18n.js`, in both languages
  (`test/messages.test.js` collects the thrown codes and needs a sample of its params).
  Hungarian messages put a name or value after a colon (`Ehhez több bemenet kell: fd.`), so
  no article (a / az) has to agree with it. `run()` returns them instead of throwing.
  A syntax error means nothing runs; a runtime error keeps what was drawn before it.
- A primitive's `run` (and `turtle.js`) throws `LogoError(code, params)` without a position;
  the interpreter adds the call's `name` to the params and its line and col.
- Coordinates: origin in the centre, y grows upwards, heading 0 is north and grows
  clockwise, in degrees. One turtle step is one CSS pixel.
- Relative paths only (the site is served from the root of `main` on GitHub Pages and the
  repo will move to another account).
- Red-green TDD. Test through `run()` and `tokenize()`, asserting on segments, turtle
  state, output and error codes; never on pixels or private helpers.
- Every command table and `syntax` example must run without errors (`test/commands.test.js`,
  `test/reference.test.js`), and so must every gallery example (`test/examples.test.js`).
- No UI text in `index.html` or `app.js`: a new string goes into `src/i18n.js` in both
  languages and is marked in the markup (or set by `app.js` from `translate()`).
- `localStorage` keys start with `vibed-logo.` (`vibed-logo.language` is the UI language,
  `vibed-logo.program` the editor's program).
  Reading or writing storage may throw; the page must keep working without it.
- `render.js` and `app.js` are tested in Node with the fake DOM and recording canvas context
  in `test/fake-dom.js` (`test/render.test.js`, `test/app.test.js`); the fake DOM is built
  from the real `index.html`, `fakeStorage()` stands in for `localStorage`, `fakeAddress(url)`
  for `location` and `history`, `fakeClipboard()` for `navigator.clipboard` and
  `fakeAnimationFrames()` for `requestAnimationFrame` (`frame(time)` runs the waiting callbacks); repository files are
  checked as plain text in `test/repo.test.js`. No browser or test dependencies.

## Language reference

- When the behaviour of a primitive or of the language is unclear, follow UCBLogo unless
  `PRD.md` says otherwise. The UCBLogo manual is `docs/references/ucblogo.texi` (source,
  commit and GPL licence in `docs/references/README.md`); never edit it.
- It is about 8000 lines: search it instead of reading it whole. Most primitives and many
  abbreviations have a `@cindex` line followed by their usage and description:
  `grep -n -i -A15 '^@cindex repeat[[:space:]]*$' docs/references/ucblogo.texi`.
  When that finds nothing (e.g. `TS`, `WORD?`), search by the full primitive name, or grep
  the usage lines for the whole word: `grep -n -i -w 'ts' docs/references/ucblogo.texi`.
