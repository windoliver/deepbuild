# #806 criterion 1, #384's half: a fresh blind redraft

This folder is a fresh run of the blind acceptance-test job for issue #806 (design: Dogfooding; AGENTS.md: Proof), for one
half of its criterion 1:

> #393's and #384's acceptance scenarios, played against the hub and the app instead of the `deep-show` stand-in, give the
> same replies field for field, with evidence hashes compared by content

Only #384's scenarios are this folder's; #393's half is not. The base is `4e16c97ca1` ("Merge pull request #5811 …"), on
origin/main's line and without `dffdab1aae`.

## What was read

- The issue's text, as the brief quotes it, and the design sections it links: `docs/technical-design.md` Extension API
  (TypeScript, in-process) and The canvas core (Patch, Render-back among its parts), `docs/canvas-primitives.md` Writer
  layer and Render-back, and `docs/technical-design.md` Dogfooding.
- AGENTS.md.
- `tests/acceptance/384/` whole (its README, scenarios, helpers and fixtures) and parts of `tests/acceptance/393/`'s README
  and helpers: the scenarios replayed here and the stand-in's surface, `deep-show run`. A scratch run of the stand-in alone,
  outside the repo, showed its replies' fields before any hub ran; the display clock's fields below are named from it.
- Of `tests/acceptance/806/`: `helpers.ts`, `figure.ts`, and the README's "Run them" and "The surface under test" with its
  subsections (the deep_show tool and its invented `rev`, `deep show`, the seams, the read-only hub methods, the app's
  replica, the planted hubs).
- To learn how to drive the surface, not what it answers: `packages/hub/src/writer-quota.ts` (the quota the brief names),
  the parts of `packages/hub/src/hub-canvas.ts` and `canvas.ts` that route deep_show, render-back and the app's calls, the
  lines of `hub-control.ts` and `server.ts` that list `canvas.messages`, and `crates/deep-replica/src/canvas.rs` (the
  app's replica). No expected value comes from them.

Not read: the rest of `tests/acceptance/806/` (`replay384.test.ts`, `replay393.test.ts`, `replay.ts`, `ac1.ts`,
`scenarios.ts`, `REDRAFT.md`, `PROOF.md`, `PROOF-RUN.txt`, `BASE-FAILURE.txt`, and the README's other sections), any
other `tests/acceptance/806-redraft-*` folder, `known-failures` entries about 806, `tests/acceptance/26/`, and issues
#5810 and #2658.

## What each test asserts

Every test builds #384's scenario with #384's own builders (`tests/acceptance/384/helpers.ts`: the board at revision 0,
the agent's 14 patches, the playhead paused at 4.2 s, then the group's calls), plays it once on the stand-in (`deep-show
run`, #384's `runShow`) and once against a real hub and the app, and compares the two lists of replies call by call
(`hub-replay.ts`). Each test passes only when the comparison finds no difference.

| File | Test | #384 scenarios played |
|---|---|---|
| `selection.test.ts` | AC1 two parts selected by click and shift-click and a typed request give the stand-in's replies field for field | click API, shift-click Postgres, ask with no pointer, the session's messages |
| `attachment.test.ts` | AC2 pointing at the caption, the injected caption, the screenshot and the HTML deliverable gives the stand-in's replies field for field | four scenarios, each in a world of its own: ask at the caption's centre, at the reviewer note's centre, at the pay button [692, 228], inside the HTML page at [200, 50]; each then the messages |
| `detached.test.ts` | AC3 the caption deleted at revision 15 before the session reads it, and render-back at 4.2 s and revisions 14 and 15, give the stand-in's replies field for field, snapshots compared by content | ask at the caption, render-back at 4.2 s and revision 14, the agent's delete (revision 15), the messages, render-back at 4.2 s of revisions 14 and 15 and at 0 s of revision 14 |
| `detached.test.ts` | a hub reply with the detached revision or a snapshot of other content in place of its own is reported, naming the call and the field | the wrong-program check below, on the AC3 replay's own replies |

#384's planted programs (`box_*`, `resolver_*`) are the stand-in's wrong programs, reached only through its scenario's
`planted` field; they are #384's checks of its own suite, not scenarios of the hub, so they are not replayed.

## How a scenario is played on the hub

One world per scenario: a hub (`deep hub run`) in a temporary HOME with 806's world file (`DEEP_HUB_TEST_SHOW`), one agent
stand-in in a session of its own (806's `Stand`, of the kind whose calls bind by its process: its hooks, then its own `deep
mcp`), and the app's canvas panel (806's `App`, `deep-replica-canvas`). The world file names the session's outline name,
and carries the scenario's `panels` and `docs` (the board stored at revision 0 under the scenario's doc ID).

Each of the scenario's calls goes where its caller is in the real system:

- the agent's calls, `deep_show` with a `patch` and `render_back`, go through the agent's own `deep mcp` as the `deep_show`
  tool: `{doc, patch}`, and `{doc, t, rev}` for render-back, with `t` in the time grammar (`"4.2s"` for 2,963,520,000
  flicks, `"0s"` for 0) and `rev` 806's invented field;
- your calls, `input` (the clicks and the playhead) and `ask`, go to the app's replica as they are, less `at`;
- the agent's read, `messages`, goes to the hub's `canvas.messages {session}` on a `cli` connection (806's README:
  Read-only hub methods).

## Readings where the issue leaves a choice

- **The same scenario on both sides.** #384's scenario names its session `sess-alpha` and its thread `thread-alpha`; the
  hub's session has its own ID and the thread the hub recorded for it. Both names are replaced, wherever the scenario holds
  them (the session map, each call, the board's layer writer `agent:thread-alpha`), by the hub session's, in the one
  scenario both sides then play. The doc ID is the scenario's on both sides, and the journey screenshot's PNG is put into
  both evidence stores, so the board names the same asset hash on both.
- **Real time against the stand-in's clock.** The stand-in plays each call at its `at` on a virtual display clock; the hub
  takes no clock and no `at`. So the hub plays the calls in the scenario's order, one at a time: each is sent after the
  previous reply has come back and the scenario's own gap to it (its `at` less the previous call's, in flicks, as real
  milliseconds) has passed.
- **The quota.** The hub caps each writer at 10 patches a second (#1418); the stand-in has no default quota, and #384's
  scenario sends the agent's 14 patches 4 frames (33 ms) apart. On the hub each agent patch is sent at least 150 ms
  (1.5 × 1/10 s) after the agent's previous patch was answered, so no patch reaches the quota and none is refused
  `over_quota`. A refused patch would differ from the stand-in's `applied` reply and fail the comparison.
- **Field for field.** Every field of every reply is compared, recursively, as JSON: a field on one side only, an array of
  another length or another value is a difference. Each difference is one sentence naming the call (its place in the
  scenario and what it is) and the field's path in backticks.
- **Evidence hashes compared by content.** A 64-hex string that differs between the two replies is read from each side's
  evidence store (the stand-in's folder, the hub's `<home>/.deepbuild/evidence`, through `packages/evidence`'s public
  entry): two PNGs compare by their decoded pixels and size (#384's pixel hash), anything else byte for byte. A hash one
  store doesn't hold is a difference. Equal hashes are equal content.
- **The display clock's times.** A `deep_show` patch reply carries `arrived`, `checked` and `current`: times in flicks on
  the display clock, which on the stand-in is the scenario's virtual clock and on the hub its own. They can't be equal by
  value, so each is read as a time: it must be a number on the hub, and no two of them may be in the reverse of the
  stand-in's order. Nothing else is exempt: `serial`, the ask-task's handle, `commits`, `cost_delta`, `core`, `set_digest`,
  render-back's `backends`, `degradations` and `pipelines` are all compared by value.
- **Refusals and `isError`.** No call of #384's scenarios is refused on the stand-in, so a hub reply that is a refusal
  differs in `outcome` and fails; the protocol's error flag (#1415) is not read.

## The wrong-program check

The second test of `detached.test.ts` takes the AC3 replay's real hub replies and changes one field the criterion is
about, then runs the same comparison:

- the `messages` reply's `messages[0].resolved[0].removed.rev` set to 14 (the detached caption said removed by the revision
  you saw): the comparison must report the `messages` call naming `` `messages[0].resolved[0].removed.rev` ``;
- the render-back at 4.2 s of revision 14 after the delete given the hash of the hub's own revision-15 snapshot (a real PNG
  in the hub's store with other pixels): the comparison must report that render-back call naming
  `` `snapshots[0].sha256` ``.

Each must be reported exactly once, by the call's label and the field.

## Invented here

`hub-replay.ts` is the only helper written for this folder: the criterion can't be checked without playing a scenario on the
hub and comparing replies. It uses 806's harness (`../806/helpers.ts`: the hub, the agent stand-in, `deep_show` through
`deep mcp`, the app, `canvas.messages`, the evidence store) and #384's builders and `runShow`; it adds the renaming, the
pacing and the comparison above.

## Run them

```sh
npm ci && npm run build --workspaces          # once: the tests run the built CLI (deep hub run, deep mcp)
export PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0
scripts/lease cargo build --locked --bin deep-show
scripts/lease cargo build --locked --bin deep-replica-canvas
scripts/lease cargo build --locked -p deep-hook   # the hub won't start without it
node scripts/throttle.mjs test --wait 120 -- npx vitest run --root tests/acceptance/806-redraft-ac1-384 --no-file-parallelism
npx tsc -p tests/acceptance/806-redraft-ac1-384/tsconfig.json
```

macOS only, with an unlocked screen and Screen Recording for the test process: every test opens the app's canvas panel,
and 806's `App.start` fails `INCONCLUSIVE:` elsewhere. Check with `ioreg -n Root -d1 -a | grep -A1 CGSSessionScreenIsLocked`
(no output or `<false/>` is unlocked). Each world's folders are `/tmp/dh806-*`, every process runs with `HOME` there, and
806's `cleanup` stops what the tests started by PID and removes the folders. `lane.json` keeps the folder alone in the
lanes. A run with `--root` leaves Vitest's cache in `node_modules/.vite` here; delete it.

`BASE-RESULT.txt` is the run at the base.
