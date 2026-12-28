# Acceptance tests for #5662: the ladder covers nav.lib@1 and tiles.lib@1

Written blind from the issue, `docs/canvas-primitives.md` (Logic: library interfaces, nav.lib@1 and tiles.lib@1) and
`docs/adr/0053-the-example-ladder.md`, at base `dad329a393`. One file, `ladder.test.ts`, two tests, one a criterion.
Its helpers and judges are #945's, imported read only from `../945/helpers.ts` and `../945/judges.ts`, so the binaries
it drives are found and built the way #945's suite finds and builds them.

| Criterion | Test |
| --- | --- |
| `#5662.96bf2a56` `tests/acceptance/945/coverage.test.ts` passes on main, coverage PASS with nothing uncovered | `#5662.96bf2a56 tests/acceptance/945/coverage.test.ts passes on main: ...` |
| `#5662.c6387fdb` `logic_19_dash` and the new tiles.lib@1 example play to their goal under their bot and hold their golden in `corpus_run` | `#5662.c6387fdb logic_19_dash and the one installed example whose stored program imports lib:tiles.lib@1 ...` |

## What each test reads

**`#5662.96bf2a56`** holds the installed ladder to #945's AC4 rule with #945's own judge, `usedFailures`: every
available kind of a counted module and every export of a first-party library interface (from `deep-logic`'s
`first_party` call) is used by an example, read from the example's stored document and the WebAssembly imports of the
stored program its logic item names, and the `deep_kinds coverage` report lists exactly those users. It also requires
the first-party interfaces to still declare the six exports the issue lists, so the coverage can't be met by dropping
them from an interface, and the report's verdict and `uncovered` to read `PASS` and `[]`. Its planted twin is a ladder
whose `logic_19_dash` counts no nav.lib@1 export: the judge fails it, naming `nav.lib@1.path` and "no example uses it".
The test restates the AC4 assertions rather than starting #945's file in a child Vitest.

**`#5662.c6387fdb`** finds the tiles.lib@1 example without knowing its name: the installed ladder example whose stored
program, the one its logic item names by hash, imports from `lib:tiles.lib@1`. Exactly one must. With `logic_19_dash`
it must declare its span, golden, goal and bot (#945's `declarationFailures`). One `corpus_run` over the installed
gallery must then, for each of the two, have played at least its declared steps, read `PASS` for its bot part with its
own goal's name and `PASS` for its golden part. The suite also plays each itself through the app's `logic` call, once
on the track its bot recorded and once with no bot, and holds them to #945's `botFailures` (the bot's track, every entry
the bot's, reaches the goal at the step the run says, and no run without the bot does) and `goldenFailures` (the stored
golden's deep hash is the full-state hash this play reaches at the golden step, and the run's deep hash and object-ID
frame are the golden's). Its planted twin is #945's planted runner `corpus_plays_nothing`, which plays 0 steps and
reports success: the check fails it, naming `logic_19_dash` and "played 0 of".

Other parts of a run (seeks, logic.determinism, cross_machine, web) belong to #945's suite and aren't asserted here.

## How each fails at the base

Read from the base's code; not run here.

- `#5662.96bf2a56` fails at `none(usedFailures(...))`, naming `nav.lib@1.clamp`, `follow`, `funnel`, `path` and
  `tiles.lib@1.fill`, `retile` with "no example uses it", the six lines the issue quotes from #945's run.
- `#5662.c6387fdb` fails at its first assertion on the installed ladder: no stored program of the base's gallery
  imports from `lib:tiles.lib@1` (`logic_19_dash` imports `lib:nav.lib@1`, and `logic_20_guard` bt@1 and perceive.lib@1),
  so the list of importers is `[]`, not one name.

## Run it

```sh
node node_modules/typescript/bin/tsc -p tests/acceptance/5662
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/5662 --no-file-parallelism
```

The first test that needs them builds `deep-show` and `deep-logic` with `cargo build --locked` into `target/` (or reads
them from `DEEP_BIN_DIR`), as #945's helpers do, which also set the test timeout. The file starts `deep-show` about ten
times: the listing, a read of each ladder example, the coverage report, one corpus run that plays nothing, one corpus
run of the installed ladder, and four plays of the two examples. It uses none of #945's slow paths: no web bundle, no
headless Chrome, no container lane. `lane.json` runs the folder alone, since it shares this checkout's `target/`.
