# Blind redraft for #4688: #220's budgets, second draft

Criterion `#220.e4f3b85e`: "Budgets, on the reference Mac in the local preflight: a 40-glyph formula typesets in under
50 ms warm and 1 s cold, and its SVG is under 64 KB", judged on each run's idle cores as #4609 leaves the rule.

Written blind at base `a636fdc71` from: issue #220's and #4688's bodies; the design sections they link
(`docs/canvas-primitives.md` "Asset job: typeset", `docs/technical-design.md` "How we know version 0 works");
`AGENTS.md`, `GLOSSARY.md`; at the base, `packages/jobs/typeset/` (`tool/typeset.mjs`, `index.ts`, `deepbuild.json`,
the fixtures), `packages/jobs/README.md` and `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`, `idleSince`,
`fingerprint`); and, for conventions only, `tests/acceptance/1832/README.md` (the line form), `../4609/timed.test.mjs`
and `../1434-redraft-4688/`. No other folder under `tests/acceptance/220*` was read.

## Run

```sh
npx vitest run tests/acceptance/220-redraft-4688-b
npx tsc -p tests/acceptance/220-redraft-4688-b --noEmit
```

Nothing is built: the tool is the plug-in's own `node packages/jobs/typeset/tool/typeset.mjs`, the build in the tree.
`lane.json` runs the folder alone, since `timing.test.ts` reads the cores each run leaves idle, and lists it timed.
Wall time is a few seconds.

## Tests

| File | Test | Expected values |
|---|---|---|
| `size.test.ts` | a 40-glyph formula typeset by typst-mitex writes an SVG under 64 KB | exit 0; the probe's `issues` is `[]` and `glyphs` is 40; the SVG is under 64,000 bytes. Judged on any machine: the bytes are the same on every target triple |
| `timing.test.ts` | ... typesets in under 50 ms warm ... | five runs after a warm-up, judged by `judgeLimit` with limit 50 |
| `timing.test.ts` | ... typesets in under 1 s cold ... | five runs after a warm-up, judged by `judgeLimit` with limit 1000 |

The formula is `\exp x = \sum_{n=0}^{\infty} \frac{x^n}{n!} = 1 + x + \frac{x^2}{2!} + \frac{x^3}{3!} + \frac{x^4}{4!} +
\frac{x^5}{5!} + \cdots`, `syntax: latex_math`; its probe counts 40 glyphs, and each test asserts that count.

One run is one fresh tool process fed three request lines on stdin, each sent when the one before is answered: the
formula, `a^2 + b^2 = c^2`, the formula again. Cold is from spawning the process to its first answer line (a fresh
process's first typeset, its load included, as the design defines cold). Warm is from sending the third line to its
answer (a later typeset in a process that has already typeset one, here two). `idleMark()` is taken before the spawn and
`idleSince()` after the process ends; a run shorter than the judge's 100 ms floor is held open to it first.

## The timing rule (#4609)

- **The load is pinned.** Before `scripts/benchmark.mjs` is imported, `os.loadavg` is replaced by one answering the
  core count plus 8 and `syncBuiltinESMExports()` is called; `os.cpus()` stays real. Every `loads` reading given the
  judge is that load, so a judge that decides by the load reads every run loaded.
- **Verdicts.** FAIL fails. PASS passes. Otherwise the test asks the judge whether this is a fit reference Mac (this
  machine's fingerprint, five runs of 0 against 1, 1000 thousandths idle each: PASS means fit). On a fit Mac with
  every run's `idle` at 1000 or more, a verdict that isn't PASS fails the test; anything else is skipped with a message
  starting `INCONCLUSIVE`.

## Planted twins (line form)

| Twin | Edit | Fails |
|---|---|---|
| `decides-by-load` | `judgeLimit` in `scripts/benchmark.mjs` calls a run loaded by its one-minute load against the cores, and ignores `idle` | both timing tests, on a fit reference Mac with a core idle: INCONCLUSIVE where PASS is required |
| `typeset-spins` | `typeset()` in the tool spins 80 ms before each formula | the warm test: FAIL, all five runs over 50 ms |
| `load-spins` | the tool's first load spins 1.2 s | the cold test: FAIL, all five runs over 1 s |
| `svg-padded` | the tool pads each SVG with 40,000 spaces before `</svg>` | the size test, on any machine |

## Local results (Mac18,1, M6, mains, nominal; 12 cores, one-minute load about 5)

All three tests pass. The readings, from the twin runs, which print them: warm 0.36 to 0.45 ms, cold 22 to 23 ms,
7 to 10 cores idle over each run; the SVG is 28,014 bytes. Each twin failed the test(s) named above.

## Readings where the issue leaves a choice

- **64 KB** is read as 64,000 bytes, the stricter of 64,000 and 65,536.
- **The surface.** The tool process the job API runs (`node typeset.mjs`, `{params}` in, `{outputs: {svg, probe}}`
  out, one line each), not the hub's `deep_job`: it is the smallest real surface that typesets, and the hub's own
  spawn and keying would add time the budget doesn't name.
- **"In the local preflight"**: the test judges on whichever machine runs it and passes only on a fit reference Mac;
  that the lane runs inside the local preflight is the lane's, not this test's.
