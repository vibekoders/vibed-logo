# References

Reference material for agents and humans. It is not part of the vibed-logo code, which is
MIT-licensed (see [LICENSE](../../LICENSE)); each file here keeps its own licence.

## ucblogo.texi

The Berkeley Logo (UCBLogo) 6.2 user manual by Brian Harvey, in Texinfo source, about 8000
lines. vibed-logo follows UCBLogo semantics unless `PRD.md` says otherwise, so this is where
to look up how a primitive should behave.

- Source: <https://github.com/jrincayc/ucblogo-code/blob/9759803a0c0af198a1937c04014b0ee2339ffab5/docs/ucblogo.texi>
- Commit: `9759803a0c0af198a1937c04014b0ee2339ffab5` (head of `master`, 2026-11-22). The
  file last changed in `ebb9c42cf48c145bc9a77345b2ca3ac81e810716` (2026-08-30).
- Copyright: © 1993 the Regents of the University of California.
- Licence: GNU General Public License, version 3 or later (GPL-3.0-or-later), as stated in
  the manual's Overview section and in the source repository. The licence text is
  [`ucblogo-LICENSE`](ucblogo-LICENSE), the repository's `LICENSE` file from the same commit.
- Both files are copied unmodified, with the same git blob hashes as upstream at that commit
  (`test/repo.test.js` checks them):
  - `ucblogo.texi`: git blob SHA-1 `8def628fbb6638ed48dfc7713a831b0a14ec72b1`
  - `ucblogo-LICENSE`: git blob SHA-1 `f288702d2fa16d3cdf0035b15a9fcbc552cd88e7`

Search it instead of reading it whole. Most primitives and many abbreviations have a
`@cindex` line, followed by their usage and description:

```sh
grep -n -i -A15 '^@cindex repeat[[:space:]]*$' docs/references/ucblogo.texi
```

When that finds nothing (e.g. `TS`, `WORD?`), search by the full primitive name, or grep the
usage lines for the whole word; the `@cindex` line of the full name sits just above:

```sh
grep -n -i -w 'ts' docs/references/ucblogo.texi
```
