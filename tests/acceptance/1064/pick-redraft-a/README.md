# #1064's pick criterion, blind redraft `pick-redraft-a`

Written blind at base `850a2d2bf126` for AC3 `#1064.81b00290`: "A `sound` job with `candidates: 4` opens one taste ask
for its kind and prompt; the pick is recorded by its hash, the same prompt and model asked again plays the pick with no
second ask, and a changed prompt opens a new one; a planted flow that opens one ask per candidate fails, naming the
second ask." Nothing of #1064's implementation was read; none exists at the base.

## What was read

`AGENTS.md` (Proof); issue #1064's body; the owner's surface brief for this redraft; the design section Generation job
(`docs/canvas-primitives.md#generation-job`) and the candidate and ask lines of Blocks for plug-ins that do real work
(`docs/technical-design.md#blocks-for-plug-ins-that-do-real-work`), printed by anchor because
`design-section.mjs --issue 1064` reads BLOCKED here (the issue isn't among the open issues it reads); the base's
existing `job.pick` taste ask in `packages/hub/src/jobs.ts` for an ask's fields; `../1922/helpers.ts` (the world,
`deep_job` through `deep mcp`, `events.read`, `counted`). The suite's shared harness `../helpers.ts` and
`../tsconfig.json`, written blind beside this folder, are imported and not edited.

## The world

`soundWorld` from `../helpers.ts`: a real hub (`deep hub run`) in a temp home with `deep mcp` beside it,
`packages/jobs/soundgen` (`deepbuild/soundgen`) installed with `deep install`, and the harness's stub plug-in
`acceptance/soundstub` installed with one tool, `coin-stub@1.0.0`, that joins `sound` through `deep.registerJobTool`.
Its fixture answers list four results for "a coin pickup" and four for "a softer coin pickup", each `soundResult` of its
prompt with seeds 1064 to 1067, so the four candidates of a prompt differ in their `record` and so in their hash.

## Tests (`pick.test.ts`)

Both share one judge, `judgePick`, which returns its failures in words; each test opens its own world.

| Test | What it checks |
| --- | --- |
| `AC3 #1064.81b00290 a sound job with candidates: 4 opens one taste ask …` | 1. `deep_job {kind: sound, tool: coin-stub@1.0.0, params: {prompt: "a coin pickup", duration: 0.3, candidates: 4}}` answers `held` with its `ask`, and the record gains exactly one `ask.created` event, that ask: `kind: taste`, options `c1` … `c4`, `pinned_to: {kind: evidence, ref}` whose manifest in the evidence store lists each candidate's hash; the reply's `candidates.c<i>.sha256` is the SHA-256 of the canonical JSON of that candidate's outputs as `{name: sha256}`, names without the prefix, and its outputs are those. 2. `deep inbox answer <ask> c3` exits 0. 3. The same request again answers `done` with c3's outputs, `receipt.cache: hit` and `receipt.pick: {candidate: c3, sha256: <c3's hash>}`, raising no ask and starting no process. 4. The prompt changed to "a softer coin pickup" starts a process and answers `held` on one new ask, not the first. |
| `AC3 #1064.81b00290 a planted flow that opens one ask per candidate fails, naming the second ask` | The same judge on a hub started with `DEEP_HUB_PLANT=gen-asks-per-candidate` must return a failure naming the second ask by its handle (`the second ask, ask:<id>`), from step 1. |

The pick is `c3`, not the first candidate, so a hub that plays `c1` whatever was picked fails. Each run's processes are
the record's `process.starting` events from just before the call to 500 ms after its reply (`counted`); each run's asks
are the record's `ask.created` events after the position read just before the call (`asksAfter`). The judge's runs and
failures are written to `$TMPDIR/deep-1064-proof/ac3-pick*.json`.

## Surface beyond the brief

None invented. The tool's name `coin-stub@1.0.0` and the seeds are this folder's own fixture choices.

## How to run

```sh
node scripts/throttle.mjs test --wait 120 -- npx vitest run --root tests/acceptance/1064/pick-redraft-a --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
```

It needs `node_modules`, `scripts/lease npm run build --workspaces` and `deep-hook` built, as the hub does. Typecheck:
`node node_modules/typescript/bin/tsc -p tests/acceptance/1064/pick-redraft-a/tsconfig.json`. `lane.json` runs the
folder alone: it starts real hubs that install the plug-ins and run the stub's tool as supervised processes.
