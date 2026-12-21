# Acceptance tests for #6001: the jumper times moving or switching hazards on the side form

Written first, blind, from issue #6001 (its body, six acceptance criteria and its side-form line), the design sections
it links and the base commit `03dd57e006`, by a job that never saw an implementation; no other checkout, branch, pull
request or GitHub page was read, and `gh` was not run. The implementing agent doesn't edit these files (AGENTS.md,
Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- The issue body, as the job was handed it.
- `docs/technical-design.md`, AGENTS.md, and the design sections `node scripts/design-section.mjs --issue 6001 --all` prints.
- At the base, for call shapes only: `tests/acceptance/1069` (fixtures, helpers, judges, programs, stage), `939`
  (fixtures, helpers, programs, rules, wat), `184`, `190`, `556` and `416/interfaces` (helpers);
  `packages/checks/playtest` (run, judge, bots, iface); `crates/deep-logic/src/jumper.rs` and `play.rs`;
  `scripts/wait-ratchet.mjs`, `comment-ratchet.mjs`, `twins-lint.mjs`, `proof-change.mjs` and `proof-runs.mjs`.

What the base does, which these tests don't credit: the jumper routes over static hazards only and reads no
`side.hazards`; the playtest takes the side form's unknown `hazards` key and passes it on unread; the replica's play
reply holds no `copies`; `deep-drive` takes none of the `DEEP_DRIVE_PLANT` names below.

## Run them

On the Linux build machine (the issue runs on the Spark, headless). No test calls a macOS-only gate.

```sh
npm ci && npm run build --workspaces
NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  npx vitest run --root tests/acceptance/6001 --testTimeout=600000 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/6001/tsconfig.json
```

`lane.json` runs the folder alone: `merge-base.test.ts` builds the merge base's `deep-drive` into this checkout's
`target/` and copies the head binary back.

## The files

- `fixtures.ts`: the levels (beam, crusher, guard, never-off beam, a beam with a spare list), the side interface with
  `hazards`, the playtest input and the plant names.
- `programs.ts`: the levels' logic program, from #1069's course program, with each moving hazard written to
  `hero.boxes` and `hero.live` every step and the unit's `hp` set to 0 when it overlaps a live one; `moverAt` is the
  same motion in TypeScript, which the tests read the hazard's place from.
- `stage.ts`: replicas through #184's `Pool`, the hub through #556's `openHub`, the pieces kept under #556's granted
  documents, the merge base's `deep-drive` (`baseDrive`).
- `hazards.test.ts`: criteria 1 to 5. `merge-base.test.ts`: criterion 6.

## Tests and tags

| Test | Tag |
|---|---|
| the jumper crosses a 2 m beam ... at 60 Hz and at 120 Hz | `#6001.570910cd` |
| planted jumper-ignores-hazards ... fails the band | `#6001.570910cd` |
| a crusher ... and a guard ... each passed unhurt in 20 of 20 runs | `#6001.0073c9d2` |
| planted jumper-starts-now ... naming the run and the step its hp fell | `#6001.0073c9d2` |
| a planted level whose beam is never off ends every run stuck | `#6001.8045562c` |
| planted jumper-ignores-hazards: on the never-off level ... walks its unit into the beam | `#6001.8045562c` |
| each run ... replays without its bot ... no link takes more than 400 copies | `#6001.02ec13d2` |
| planted jumper-keeps-copy ... fails playtest.replay | `#6001.02ec13d2` |
| planted jumper-ignores-budget ... naming the link and the count | `#6001.02ec13d2` |
| hazards.boxes names an array its logic doesn't publish ... play.missing | `#6001.95251880` |
| boxes and live counts differ ... play.missing | `#6001.95251880` |
| on #1069's fixture levels ... tracks equal the merge base's | `#6001.b7067404` |
| planted jumper-copies-unhazarded ... plays copies on #1069's gap course | `#6001.b7067404` |

## Names this suite invented

The issue leaves these open; each is this suite's, the smallest that serves.

- `hazards.boxes` is published as `quat` (four f64: x0, y0, x1, y1 in metres): the logic module has no `vec4` type.
  The arrays are `hero.boxes` (`quat` x N), `hero.live` (`bool` x N), and `hero.spare` (`bool` x 2) for the
  counts-differ case; `hero.lasers` is the unpublished name.
- The replica's play reply for a jumper run holds `copies: [{from, to, step, copies}]`, one entry per link the jumper
  played copies for: `from` and `to` are span indexes in jump-graph order, `step` the step it decided at, `copies`
  the count. It is `[]` when the jumper plays no copy.
- A budget overrun fails the playtest with a message holding `span <from> to span <to>` and `<n> copies`.
- `DEEP_DRIVE_PLANT` names (the env-plants build): `jumper-ignores-hazards` (routes as if no hazard were published),
  `jumper-starts-now` (tries only a start of now and takes the link whatever its copy found), `jumper-keeps-copy`
  (the run goes on from a copy's state), `jumper-ignores-budget` (plays copies past 400 a link),
  `jumper-copies-unhazarded` (plays copies before every link, hazard near or not).
- The goal `unhurt` (`past >= 1 && health >= 1`) and the always rule `unharmed` (`health >= 1`), so a run that is hurt
  fails naming the step its hp fell.

## Twins

`twins.json` names each plant under the criterion it breaks; the tests above show each failing for that criterion's
reason. The never-off beam is a planted level, not a plant: its test runs on the clean jumper, and its twin is
`jumper-ignores-hazards`, whose units walk into the beam. Criterion 5 names no planted jumper.

## The merge base (criterion 6)

`merge-base.test.ts` takes the merge base as `git merge-base HEAD origin/main`, exports it with `git archive` into a
temporary folder, builds `deep-drive` there with `cargo build --locked -p deep-replica --bin deep-drive --features
env-plants` into this checkout's `target/` (so registry crates are reused), copies that binary out and the head's
binary back. Both replicas play #1069's gap course at jitter 0 and 15 and its take-off course at jitter 0, 20 runs each
at seed 1069; each run's track hash and entries must match. No merge base, a failed export or no cargo is a
`BLOCKED:` failure, never a pass.

## BASE-FAILURE expectations

Not run here; the implementing session runs the suite at the base on the build machine and records BASE-FAILURE.txt.

- C1 beam: the playtest fails (`playtest.band`, `playtest.always`, `playtest.goal_missed`): the base jumper runs into
  the live beam at 1.2 s. The plant test fails on the replica refusing `jumper-ignores-hazards`.
- C2 crusher and guard: the playtest fails as above, the unit's hp falling at the crusher or the guard. The plant
  test fails on `jumper-starts-now`.
- C3 never-off: units enter the beam (the base jumper reads no hazards), so `its unit never enters the beam` fails.
  The plant test fails on `jumper-ignores-hazards`.
- C4: replays match, but the replies hold no `copies`, so `answers the jumper's copies` fails. The plant tests fail on
  `jumper-keeps-copy` and `jumper-ignores-budget`.
- C5: the playtest plays its runs, no `play.missing`, so `counts no run` fails.
- C6: tracks equal the merge base's, but the replies hold no `copies` (`copies: []` fails). The plant test fails on
  `jumper-copies-unhazarded`.
