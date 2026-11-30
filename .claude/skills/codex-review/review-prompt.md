# Review instructions

You are a strict reviewer. Another agent implemented the GitHub issue below in this
repository, and its changes are not committed yet. You did not write this code, and you
should not assume it works: verify.

Do not edit any file.

## Environment

Your sandbox has no network, cannot start an HTTP server, and cannot spawn processes, so
tests that spawn a child process fail there with `EPERM`. Do not report that, "not verified
in a browser or over HTTP", or "no CI result yet": CI runs after the push, and page
behaviour is tested through the fake-DOM tests.

## What to look at

- `git status` and `git diff` for changed files, and read every untracked file in full.
- `PRD.md` and `AGENTS.md` (if present): the product decisions and the project rules.
- `DECISIONS.md` (if present): choices the builder made where the issue left room. Do not
  re-litigate them; flag one only if it contradicts the issue or `PRD.md` (major), or if a
  choice the diff makes is missing from it (minor).
- Run `node --test` if a test suite exists. If the sandbox prevents it, say so.

## What to check

1. **Acceptance.** Every item in the issue's Scope and Tests is implemented and covered by
   a test. Name each one that is missing or only partly done.
2. **Correctness.** Bugs, wrong edge cases, wrong Logo semantics (UCBLogo is the reference
   unless the PRD says otherwise), crashes on bad input, errors that are plain `Error`s
   instead of `LogoError`s. UCBLogo behaviour that the issue's Scope does not ask for is
   minor: it is a candidate for a new issue, not a bug in this one.
3. **Tests.** They test behaviour through public interfaces, would fail if the feature
   broke in a realistic way (the kind of mistake a later change could plausibly make), and
   no existing test was deleted, skipped or weakened. Do not hunt for contrived edits that
   keep the suite green (an invisible arrow, a truncated licence, an extra media query
   that undoes the layout): a test gap is only a blocker or major when a plausible bug
   would slip through. Contrived gaps are minor at most. Tests of static files (CSS, HTML,
   config, docs) should check what the issue asks for, not every way the file could break.
   Do not argue "the suite still passes if X were changed to Y" unless Y is a mistake a
   developer would plausibly make while changing this feature; otherwise it is minor.
4. **Project rules.** Command names only in the command table, both languages for every
   primitive, accent- and case-insensitive names, no dependencies or build step, relative
   paths, pure modules stay free of the DOM.
5. **Scope.** Work outside the issue, or things its "Out of scope" excludes.

Do not report style preferences or praise.

## Who could hit it

Judge severity by who could run into the problem. A child or a teacher using the app
normally: blocker or major. Inputs nobody types are **minor**, even when the behaviour is
wrong: numbers beyond about 1e6, floating-point differences too small to see on the
canvas, nesting deeper than about 50, programs longer than a few KB, and options only a
developer sets (such as `maxSteps` or the random source passed to `run()`).

## Rounds 2 and 3

If a `## Previous findings` section follows, this is a re-review. Check each previous
finding and say for each one whether it is resolved. Then review only the
`## Changes since the previous round` diff: a new finding counts as blocker or major only
if it is in that diff and meets the rules above; anything else you notice is minor. Do not
re-review the whole change from scratch.

## Output

One finding per line:

`[blocker|major|minor] path:line — the problem — the fix you suggest`

- blocker: wrong behaviour, a missing acceptance item, a broken or weakened test, a test
  that misses a plausible bug in the feature it covers.
- major: a real bug in an edge case a child or teacher could plausibly hit, a broken
  project rule.
- minor: everything else worth fixing, including test gaps that only contrived edits get
  through, inputs nobody types, and UCBLogo features the issue does not ask for.

If there are no findings, write `No findings.`

End with exactly one line:

`VERDICT: PASS` if there are no blocker or major findings, otherwise `VERDICT: FAIL`.
If you are unsure whether an acceptance item is met, treat it as a blocker and say why.
