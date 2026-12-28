# Acceptance tests for #6061: a landing BLOCKED on a program the host lacks (blind redraft b)

Written blind from issue #6061, the design and the base commit (main 2f549b7ecb), by a job that never saw an
implementation. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a fresh blind
redraft (design: Dogfooding).

| ID | Criterion | Test |
| --- | --- | --- |
| `#6061.b21e3c49` | A work run whose landing reads BLOCKED because `deep-js-list` isn't built shows, in `deep work show` and the issue's newest `work.state`, the words `cargo build -p deep-js-list` | `held-for-the-host.test.ts`, first test |
| `#6061.3f0b45d6` | That run starts one attempt on the issue, not three, and raises at most one ask, which names the same command | `held-for-the-host.test.ts`, second test |

Both tests read one run, opened once by whichever runs first.

## What was read

- Issue #6061 (Scope, the two criteria, Proof) and #6027's record in `docs/evidence/6027/`.
- `docs/technical-design.md`: the **Work runs** bullet, the paragraph of Attempt and plan that starts "Each attempt
  records its agent", the paragraph that starts "An unblock ask is not a question", Where they reach you, How runs
  become one of five verdicts (by heading), Dogfooding, Tests written blind and Wrong programs.
- `AGENTS.md`, `GLOSSARY.md`, and `tests/acceptance/1832/README.md` for the form of a twin kept as lines.
- `tests/acceptance/1332/` (README, `helpers.ts`, `forge.ts`, `fixtures/agent.mjs`, `show.test.ts`, `replaced.test.ts`)
  and `tests/acceptance/29/h-d.ts`, which it imports.
- At the base, for surfaces and the twins' places only: `packages/checks-command/src/listing.ts` (`program()`) and
  `index.ts`, `packages/evidence/src/helper.ts`, `packages/hub/src/paths.ts`, `packages/gate/src/checkouts.ts` and
  `claim.ts` (a missing run's `missing.owner`), `packages/verdicts/src/engine.ts` (the BLOCKED row `missing <cause>,
  owner <owner>`), and every `import.meta.url` path under `packages/*/src`, to see what the hub reads from its own tree.

## The world

#1332's world (`World` from `../1332/helpers.ts`, unchanged): the fixture forge, the shop repo, the real hub, `deep`, the
gate's check runs and #1331's landing, with played Claude Code sessions. Two issues, no links, one at a time:
`deep work "work through #100 and #101 with Claude Code, one at a time"`, answered yes with `deep inbox answer`.
#100's session works (writes, commits, pushes and opens a pull request); #101's is `gated` and is never let go, so it only
marks that the run went on.

`deep-js-list` is left unbuilt without touching this checkout's `target/`: `code-without-lister.ts` lays out a copy of the
hub's code under `/tmp/dh6061-code-*` (every `packages/*` cloned, `node_modules` linked entry by entry with
`@deepbuild/*` pointing into the copy, the other top-level entries linked, and `target/debug` holding copies of
`deep-hook` and `deep-evidence` only). `vi.mock` of `../29/h-d.ts` points its `CLI` and `REPO` at that copy, so the
hub, every `deep` command and the played sessions run code whose `listing.js` sits three folders under a root with no
`deep-js-list`, and the world's processes are found by that root at the end. Missing `deep-hook` or `deep-evidence`
in this checkout reads `BLOCKED: …`, never a pass. The copy is removed when the file ends.

Before anything of the run is asserted, the world shows the hub can't list: #100's `landing.made` with step `judged`
must read `BLOCKED`, and its claim's `verdict.made` reasons must hold `no deep-js-list is built under`, or the world
throws `BLOCKED: …`. Then it waits, up to 30 minutes, for #101's played session to start: the run has moved on from #100
(design: "A task waiting on a person gives up its slot"). Both tests assert that it did.

## What each test drives and reads

- **`#6061.b21e3c49`**: `deep work show --repo <checkout> --json`, #100's row (the shallowest object naming issue 100 with
  a `word`, as #1332 reads one) must contain `cargo build -p deep-js-list`; then the record's newest `work.state` event
  for #100 (`events.read`), its data as JSON, must contain the same words.
- **`#6061.3f0b45d6`**: the played agents' own logs must hold exactly one session started on #100; the record's
  `ask.created` events besides the run's approval must number at most one, and each must contain
  `cargo build -p deep-js-list`.

## Planted twins (`twins.json`, kept as lines)

| Twin | Criterion | Wrong program | Where the test fails |
| --- | --- | --- | --- |
| `lister-message-names-no-command` | `#6061.b21e3c49` | `listing.ts`'s missing-helper message ends `build the listing helper first` instead of naming the command | at "deep work show's row for #100 names what to build": the row carries the reason but no `cargo build -p deep-js-list` |
| `missing-lister-given-to-agent` | `#6061.3f0b45d6` | a missing run's `missing.owner` is `agent`, not `you` (`gate/src/checkouts.ts` and `gate/src/claim.ts`), so the verdict gives the block to the agent | at "one attempt on #100": the change is sent back and three attempts start before the breaker asks |

Each twin's lines are ones a change for this issue has no reason to touch: the listing helper's message and the owner a
missing run is given. The first keeps `no deep-js-list is built under`, so the world's check still reads BLOCKED on it.

## Readings of what the criteria leave open

- "That run" is the one run of the world; its asks are every `ask.created` besides its approval, read once the run has
  gone on to #101. An attempt is a played session started on the issue, as #1332's AC4 counts them.
- "The issue's newest `work.state`" is the `work.state` event with the highest log position whose data names #100.
- Both readings are taken once #101 has started, the point the run has left #100 by.

## What the base does

At 2f549b7ecb both tests fail at their own assertion (`BASE-RUN.txt`, 41 s at a one-minute load of 37.7). The world's
check reads BLOCKED for the missing lister and the run goes on to #101. But #100 had three attempts, 11 s apart from
first to last, and its `deep work show` row reads `{"issue":100,"word":"needs you","waits_on":"you","why":"3 attempts
were replaced"}`, with no `cargo build -p deep-js-list`.

## Run them

```sh
export PATH="$HOME/.local/share/fnm/node-versions/v24.22.0/installation/bin:$PATH"
npm ci && npm run build --workspaces
cargo build --locked -p deep-hook -p deep-evidence
node scripts/throttle.mjs test --wait 240 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/6061-redraft-b --no-file-parallelism --testTimeout=600000 --hookTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/6061-redraft-b/tsconfig.json
```

The folder runs alone (`lane.json`). Vitest with `--root` leaves `node_modules/.vite/` here; delete it after a run.
