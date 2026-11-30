# Decisions

Choices left open by the issues and the PRD. Binding for later issues unless an issue says
otherwise; the owner reviews them.

## #1 Walking skeleton: one command from editor to canvas

- Decided: a word is a run of letters, combining marks, digits, `_`, `.` and `?`; it is a number when it matches `123`, `1.5` or `.5`, so `10abc` is a word (an unknown command). Why: follows UCBLogo, one simple rule.
- Decided: a `-` that starts a token (at the start, after whitespace or a bracket) and is directly followed by a digit or `.digit` is part of a number, so `fd -10` moves backward and `[-.5]` holds -0.5; any other `-` (`fd - 10`, `10-5`, `-x`) is still `unexpectedCharacter` until arithmetic arrives. Why: UCBLogo reads `-10` after a space as a negative number, and the PRD says semantics follow UCBLogo; nothing in the PRD rules out negatives. Supersedes the earlier "reject every `-`" choice (Codex review, round 1).
- Decided: every other character (`:`, `"`, `+`, `@`, …) is `unexpectedCharacter` for now; the issues that add variables, quoted words and arithmetic extend the lexer. Why: the issue only asks for numbers, words, brackets and comments.
- Decided: CR, LF and CRLF all end a line (also a `;` comment), and `col` counts code points, so a letter outside the Basic Multilingual Plane is one column and can be part of a word. Why: files from any OS, and positions that match what the child sees.
- Decided: lists may be nested at most 100 deep; the `[` that goes deeper is a syntax error `tooDeeplyNested` (`params.limit`). Why: the parser and `show()` recurse, and a limit is simpler than making every walk iterative; no child's program nests 100 deep.
- Decided: a move whose destination is not a finite number is a runtime error `turtleTooFar` (`params.name`) at the command; segments drawn before it stay. Primitives throw `LogoError`s without a position and the interpreter adds the call's `name` and position. Why: keeps the turtle free of parser details, and every later primitive gets positioned errors for free.
- Decided: `[` … `]` is parsed into a `list` node at parse time; an unclosed `[` or a stray `]` is a new error code `unmatchedBracket` (`params.bracket`), and `fd ]` is `notEnoughInputs`. Why: brackets needed some error, and one code with a param is the simplest.
- Decided: `notAReporter` for primitives is a syntax error found by the parser (`params: { name, caller }`); `wrongInputType` is a runtime error at the input's position (`params: { name, value }`, value as written by `show()`). Why: the table knows statically which primitives output; types are only known once values exist.
- Decided: error params use the name as the user wrote it (`fd`, not `forward`). Why: messages should echo the child's own words.
- Decided: `run()` returns `turtle` as a plain `{ x, y, heading }` snapshot, segments as `{ x1, y1, x2, y2 }`, and `error: null` when there is none. Why: easy to assert on; later issues add fields (pen colour, size) to segments.
- Decided: command table entries carry `id`, `names.{en,hu}` (long name first), `inputs[{ type, name.{en,hu} }]`, `outputs` (false or a type), `doc.{en,hu}`, `example.{en,hu}` and `run(ctx, args)`. Why: one place per primitive, as the PRD asks.
- Decided: Ctrl+Enter (or Cmd+Enter) runs the program wherever the focus is on the page, not only in the editor. Why: the page advertises it as the Run shortcut.
- Decided: the editor starts with the Hungarian example of `forward` from the command table, set by `app.js`. Why: no command name outside the table; the persistence issue may replace it with the saved program.
- Decided: on a narrow screen the page grows and scrolls when the stacked panes need more height than the viewport has. Why: otherwise the status line overlaps the drawing on short phones.
- Decided: the status line shows errors as `<line>. sor: <English message>` and success as `Kész!`. Why: Hungarian UI text, English messages for now, per the issue.
- Decided: lines are drawn 2 CSS px wide in dark ink; the turtle is a teal arrow. Why: easier for children to see than 1 px; the pen size command (#5) may revisit it.
- Decided: LICENSE copyright holder is "vibed-logo contributors". Why: the repo will move to another account.
- Decided: the `.github/workflows/test.yml` the issue asks for was treated as in scope, not a CI change needing a human. Why: PRD.md says "CI runs the tests on every push", and the workflow only runs `node --test`.
- Open review findings (shipped anyway after round 3): none left open. The four round-3 findings (workspace grid test, canvas CSS size test, redraw on pixel-ratio change, bounded status line) were fixed after round 3 without a fourth Codex round.
- Not verified: the page was never loaded over `python3 -m http.server` (auto mode blocked starting a server). It is checked with fake-DOM tests and a Playwright run on the files.

## #2 Add the UCBLogo manual as the language reference

- Decided: the manual was taken from the head of `master` (`9759803`, 2026-11-22) and the README also names the commit that last changed the file (`ebb9c42`). Why: the newest text, and either SHA reproduces the same bytes.
- Decided: the upstream `LICENSE` (GPL-3.0 text) is vendored unmodified as `docs/references/ucblogo-LICENSE`. Why: GPL-3.0 section 4 asks that verbatim copies come with a copy of the licence.
- Decided: byte-identity is checked offline in `test/repo.test.js` by recomputing each file's git blob SHA-1 and comparing it with the hash recorded in the README (verified once against the GitHub API). Why: no network in tests, and the blob hash is what upstream's git stores.
- Decided: AGENTS.md and the README suggest `grep -n -i -A15 '^@cindex repeat[[:space:]]*$'` instead of the issue's `'^@item repeat'`. Why: the manual has no `@item <primitive>` lines, so that pattern finds nothing; most primitives and many abbreviations (e.g. `fd`) have their own `@cindex` line; for those that do not (e.g. `TS`, `WORD?`, which only appear in the usage lines), the docs fall back to the full primitive name or `grep -n -i -w 'ts'`.
- Decided: provenance was verified by the orchestrator through the GitHub API (Codex's sandbox has no network): both vendored files are byte-identical to upstream commit 9759803, and the repo licence is GPL-3.0. Why: the review could not check it offline.
- Open review findings (shipped anyway after round 3): none left open. The round-3 finding (not every abbreviation has an `@cindex` entry) was fixed after round 3 without a fourth Codex round.

## #3 Movement: back, right, left, home, clearscreen, hide and show the turtle

- Decided: `run()`'s turtle snapshot gains `visible` (`{ x, y, heading, visible }`), and the existing exact-snapshot tests in `test/interpreter.test.js` were extended with `visible: true` (no assertion loosened). Why: the issue asks for `turtle.visible`; #1 foresaw later issues adding fields.
- Decided: `render.js` skips the turtle arrow when `turtle.visible === false` (a missing field still draws it). Why: the issue says the renderer already respects `visible`, but it did not; the lines are still drawn.
- Decided: headings that are exact multiples of 90 use exact sine/cosine (0, ±1), so the hand-drawn square closes at exactly (0, 0) and segments have whole-number ends; other headings use `Math.sin`/`Math.cos`. Why: children (and later `print`/`pos`) should not see `1.2e-14` after a square.
- Decided: `home` always draws a segment to the origin, even a zero-length one when already there. Why: UCBLogo's `HOME` is `SETPOS [0 0] SETHEADING 0`, and `fd 0` already draws a zero-length segment; the pen commands (#5) will make it conditional.
- Decided: `clearscreen` does not change whether the turtle is hidden. Why: UCBLogo's `CLEARSCREEN` is `HOME` plus `CLEAN`, neither of which touches visibility.
- Decided: the new Hungarian input names are `távolság` (back) and `szög` (right, left). Why: they match `forward`'s `távolság` and are the everyday word for angle.
- Decided: a turn is reduced modulo 360 before it is added to the heading, and the result is kept in [0, 360) without losing representable small headings (or ones just below 360) to float rounding. Why: Codex found float-rounding edge cases in two review rounds.
- Decided: not chasing further sub-1e-13° floating-point rounding cases in heading arithmetic after round 3. Why: each Codex round found a new one; they are invisible on the canvas and cost complexity in `turtle.js`.
- Open review findings (shipped anyway after round 3): [major] `rt .00000000000001 lt 359.99999999999994` gives a heading of about 5.684e-14° instead of 6.684e-14°, because the negative sum rounds before wrapping (src/turtle.js:33).
