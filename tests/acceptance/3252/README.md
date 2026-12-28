# Acceptance tests for #3252: the hold before a step that can't be undone is yours to lengthen

Written blind at base commit `f555c1195` from issue #3252 (Scope, the eight criteria, Proof), the design sections
`node scripts/design-section.mjs --issue 3252` prints (Plans before acting, An ask and your answer getting back,
Question card) and the base, before any implementation. The implementing agent doesn't edit these files (AGENTS.md,
Proof); a dispute goes to a blind redraft.

## What was read

- The issue and the design sections above.
- The base, for its surfaces: `packages/asks/src/{model,index}.ts` (`HOLD_MS`, `approval.held` with `until`,
  `approval.withdrawn`, `HOLD_PLANTS`), `packages/hub/src/{plant,box,inbox,channels,mcp-operations,session-state,hub-control,server}.ts`
  (`box.say`, `deep inbox answer`'s held line "starts in 10 s", a channel item's `summary`, `deep_propose`, the mcp
  hello), `crates/deep-app/src/said.rs` (the announced line reads `approval.held`'s `until - ts`), and the suites
  `1101` (world, agent on the hook wire, held push, Undo, record reads), `16`, `65` (the paseo provider stand-in) and
  `1580` (a channel installed with `deep install`).

## How to run

Node only; nothing here builds or drives the Rust app. `target/debug/deep-hook` must be built first (1101's world
checks it is newer than the Rust sources and otherwise BLOCKS on Linux).

```sh
npm ci --ignore-scripts && npm run build --workspaces
npx vitest run --root tests/acceptance/3252 --no-file-parallelism --testTimeout=3600000
node node_modules/typescript/bin/tsc -p tests/acceptance/3252/tsconfig.json
```

Homes are temp folders (#16's `tempDir`), every process is stopped by PID, no network beyond a provider stand-in on
127.0.0.1. `lane.json` runs the folder alone. Delete `tests/acceptance/3252/node_modules/.vite/` before committing.

## Tests

| Criterion | ID | Test | Plant |
|---|---|---|---|
| AC1 30 s hold, "Starts in 30 s", Undo at 25 s | `#3252.6a51cf9b` | `thirty.test.ts` (2 tests) | the merge base is the twin: it starts the push at 10 s, and the first test fails naming the step |
| AC2 5 s refused naming 10 s, 121 s naming 120, next hold 10 s | `#3252.d658c72f` | `floor.test.ts` (2 tests + twin) | `hold-takes-five` |
| AC3 the repo's file at 3 s changes nothing | `#3252.96ae3328` | `repo-file.test.ts` (1 + twin) | `hold-reads-repo-file` |
| AC4 a learned change and a plug-in's call refused and recorded | `#3252.5e2421e3` | `writers.test.ts` (2 + 2 twins) | `hold-applies-learned`, `hold-applies-plugin` |
| AC5 10 → 60 s at 4 s into a hold | `#3252.b1bd4bd6` | `changed.test.ts` (1) | none named |
| AC6 receipt, announced line and channel summary read one number | `#3252.509d46ea` | `surfaces.test.ts` (1 + twin) | `receipt-prints-ten` |
| AC7 a record from before, no value set, holds 10 s, never undeclared | `#3252.23ce9be0` | `before.test.ts` (1) | none named |
| AC8 budgets on the reference Mac (#2676) | `#3252.ee0339dc` | not covered here | measured in the local preflight on the reference Mac, not by this job |

IDs are `scripts/proof-change.mjs`'s `criterionId`. A twin selects its plant with `DEEP_HUB_PLANT`, given to the hub
(and to the CLI, for the receipt) only when `packages/hub/src/plant.ts` lists the name, as 1101's `hubLists` does. The
implementer adds the five plant names above to `plant.ts`'s `Plant` (or the asks core's plants the hub passes on);
until then each twin runs clean and fails as "not caught".

## Surfaces chosen where the issue names none (a redraft may revisit them)

1. **Setting the hold in words** is the box: `box.say` with "hold <n> s before a step that can't be undone", whose
   proposal is approved with `deep inbox answer <ask> apply`; applied means `config.json` changed. A value under 10 s
   or over 120 s is refused at `box.say`: its reply drafts no ask and its words name 10 s (or 120 s).
2. **The receipt** is `deep inbox answer`'s line for a held yes (the base prints "starts in 10 s"), read
   case-insensitively as "Starts in <n> s". The app's card receipt is the same record drawn in Rust; it isn't driven
   here, to keep the suite off a Rust build.
3. **The announced line** (#3232) is drawn by the app from `approval.held`'s `until - ts` (`said.rs`), so the test
   reads that number from the record; the line's words in the app aren't driven here.
4. **The channel's summary** is the item the shipped paseo channel posts to its provider stand-in for the held ask,
   read for "Starts in <n> s".
5. **How long a hold is** is both the record (`approval.held`, `until - ts`) and when the push starts: the agent
   retries the held call at 0, 3, 5, 9, n−5 and n−1 s on the hub's clock, none may run, and at n s it runs and
   reaches the bare origin.
6. **The repo's own settings file** is `.deepbuild/done.yaml`, committed with `asks: { hold: 3s }`.
7. **A learned change** is an agent's `deep_propose` (a learned-layer proposal) to set the hold to 5 s, over a
   `deep mcp` connection from the session's own process; if it raises an ask, it is answered `apply`. **A plug-in's
   call** is a package installed with `deep install` calling `deep.asks.create` at load with a choice ask "Set hold 5 s
   before a step that can't be undone?" (options `apply`, `keep`); if that ask opens, it is answered `apply` as you
   (`REDRAFT.md` says why this call). Each must
   leave an event in the record that says it refused a hold change and names the writer (the session ID, or the
   package ID `test/hold-setter`), and the next hold stays 10 s.
8. **A second push in one world** pushes a new tag, so a saved yes for `main` never stands in for a hold.
9. **An install from before** is 1101's world as it is: its `config.json` asks block has no hold value.

## Files

`helpers.ts` (reuses `../1101/helpers.ts`, `../16/helpers.ts`, `../65/fixtures/providers.ts`), the seven test
files, `lane.json`, `tsconfig.json` (as 1101's).
