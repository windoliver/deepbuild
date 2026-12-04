# Blind redraft for #4688 of #761's redaction budget

A blind draft of one criterion of #761 (evidence scrub by field name), `#761.51e647b5`:

> Budgets, on the reference Mac in the local preflight, compared with the merge base: with the field rules, redaction
> still adds under 10 ms per MB of text

Written from main `98d8c9d0e` with no `.git`, judged under the timing rule of #4609 (a run counts by the cores the
machine left idle over it, never by the one-minute load).

It read only: issue #761's body, issue #4609's body, `AGENTS.md`, `GLOSSARY.md`, `docs/technical-design.md` (How we
know version 0 works), `scripts/benchmark.mjs` (`judgeLimit`, `fingerprint`, `idleMark`, `idleSince`, `measureOnce`,
`references`), `packages/evidence` (`package.json`, `src/index.ts`, `src/scrub.ts`, `src/scrubbing.ts`,
`src/helper.ts`), the names in `crates/deep-evidence/src`, `benchmarks/evidence.mjs` with
`benchmarks/tasks/0004-evidence-redact-text.json`, and for form `tests/acceptance/15/budgets.test.ts` and `README.md`,
`tests/acceptance/1555-redraft-4609/README.md` and `tests/acceptance/1832/README.md` (the line form).

## Run

Node 24. The store's scrub runs in the native `deep-evidence` helper, and the test imports `@deepbuild/evidence`
through its public entry, which resolves to `packages/evidence/dist/index.js`:

```sh
npm ci
npm run build --workspaces
cargo build -p deep-evidence --release
node --test --test-reporter=spec tests/acceptance/761-redraft-4688/redaction-budget.test.mjs
```

It runs alone (`lane.json`): it is timed.

## The test

`#761.51e647b5 with the field rules, redaction adds under 10 ms per MB of text on the reference Mac`

- The text: `field-text.mjs` prints 16 MB of build output per run. Every 40th line is one of the issue's field lines,
  `Authorization: Bearer <v>`, `Proxy-Authorization: Basic <v>`, `Cookie: sid=<v>; theme=dark`,
  `Set-Cookie: sid=<v>; Path=/`, `access_token=Bearer <v>`, `token=Bot <v>.sig_part-2`, `password: "<v> two words"`,
  `{"password":"<v>"}`, `{\"client_secret\":\"<v>\"}` and `x-api-key: <v>`, in turn, each with a fresh 16-character
  value the hub never held, so only the field rules can scrub it. Every 40th line at another offset is a near miss
  the rules must leave (`"input_tokens": n`, `"max_tokens": n`, `tokenizer=cl100k`,
  `Authorization required for this route`), so the scan does the work it does on real output. The run also holds 16
  values and an env, as #15's budget does.
- What is timed, as #15's budget measures redaction: one run stores the text through `writer.text(...)` in 64 KB
  chunks (scrubbed by held values, gitleaks patterns and the field rules), then the same bytes, one byte changed so
  nothing deduplicates, through `writer.put(...)` with no scrub. The run's reading is (scrubbed − plain) ms divided by
  the MB of text, floored at 0. Six runs; the first is the warm-up and is not judged; five are judged at 10 by
  `judgeLimit`.
- "With the field rules" is checked on any machine on the warm-up run: the stored text keeps its line count, and on
  every field line the value is gone and the field name is still at the start of the line. A scrub without the field
  rules fails here, naming the line.
- Each run lasts well over 100 ms (16 MB scrubbed and 16 MB stored), so `idleSince` reads it. `idle` comes from
  `idleMark()` before the run and `idleSince(mark)` after it; `loads` is `os.loadavg()[0]` at the run's start and end.

### The load pin and the verdict

The test replaces `os.loadavg` with a reading of cores + 8 and calls `module.syncBuiltinESMExports()` before it
imports `scripts/benchmark.mjs`, so every `loads` reading the judge gets is above the machine's cores (the test
asserts so). `os.cpus()` is untouched, so `idle` is real.

- PASS passes. FAIL fails. BLOCKED fails.
- INCONCLUSIVE on a fit reference Mac (the judge's reason names no model, power, Low Power Mode, thermal or macOS
  build problem) with every run's `idle` at 1000 or more fails: the judge read the load. Taken as the brief states
  it, this includes five runs that straddle the limit inside the margin.
- Any other INCONCLUSIVE (not a reference Mac, battery, thermal, a run under one core idle or unread) skips with a
  message starting `INCONCLUSIVE`.

## Twin

`twins/judge-reads-the-load/lines.json` edits `judgeLimit` in `scripts/benchmark.mjs`: the three lines that read
`idle` become a check on `loads`, INCONCLUSIVE when any run's start or end load is at or above `cpus().length`, `idle`
ignored. `twins.json` maps `#761.51e647b5` to it. On a fit reference Mac with the cores idle, the planted load makes
the twin read INCONCLUSIVE and the test fails at its `assert.ok` on the verdict.

## Readings where the issue leaves a choice

- "Redaction adds": the time a scrubbed text put takes over a plain put of the same bytes, per MB, as #15's budget
  measures it (`tests/acceptance/15/budgets.test.ts`). The limit, 10 ms per MB, is absolute.
- "Compared with the merge base": a test cannot run the merge base's code from inside the change, so this test judges
  the change's build against the absolute limit; the preflight's perf lane compares the `evidence-redact-text` task
  (`benchmarks/tasks/0004-evidence-redact-text.json`) with the merge base on its own margin. Run against the merge
  base, this test fails at the field-line check (the field values are kept), not at the budget.
- A negative difference (the plain put slower than the scrubbed one) reads 0: redaction added nothing to that run.
