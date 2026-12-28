# #806 criterion 1, #384's half: a fresh blind run

A fresh run of the blind acceptance-test job for issue #806 ("deep_show from a live session: the MCP tool through
the hub, drawn in the app, and rendered back headless when the app is closed"), for one half of one criterion:

> #393's and #384's acceptance scenarios, played against the hub and the app instead of the `deep-show` stand-in,
> give the same replies field for field, with evidence hashes compared by content

This folder covers only **#384's** scenarios. #393's half and criteria 2 to 4 are not this job's. Written from the
issue's text, the design sections it links and the base commit `e0c1bba5b6` (origin/main's line, without
`dffdab1aae`), by a job that read none of #806's own replay files or earlier redrafts.

## What was read

- AGENTS.md (Proof).
- The issue's text, and the four sections it links, printed with `node scripts/design-section.mjs --issue 806 --all`
  (the issue is closed, so its body was put in a one-issue `DEEP_OPEN_ISSUES` file for the script):
  `docs/technical-design.md` Extension API (TypeScript, in-process) and The canvas core; `docs/canvas-primitives.md`
  Writer layer and Render-back.
- `tests/acceptance/806/helpers.ts` and `figure.ts`, and in `tests/acceptance/806/README.md` only "Run them" and "The
  surface under test" with its subsections.
- All of `tests/acceptance/384/` and `tests/acceptance/393/`.
- In the base's `packages/hub/src`, only the lines that name a binary under `target/` (`canvas.ts`, `panels.ts`,
  `live-play.ts`), to build what the hub starts before the run (the hub's own start error named `deep-hook`), and
  the first lines of `tests/acceptance/806/fixtures/agent.mjs` (the agent stand-in `helpers.ts` starts; read by
  mistake while looking for binaries, it holds no scenario or expected value).
- Not read: the rest of `tests/acceptance/806/` (`replay384.test.ts`, `replay393.test.ts`, `replay.ts`, `ac1.ts`,
  `scenarios.ts`, `REDRAFT.md`, `PROOF.md`, `PROOF-RUN.txt`, `BASE-FAILURE.txt`, the README's other sections), any
  `tests/acceptance/806-redraft-*` folder, `known-failures` entries about 806, issues #5810 and #2658, and the hub's
  code for any expected value.

## Run them

```sh
npm ci                                    # once, if node_modules is missing
npm run build --workspaces                # the hub, deep mcp and deep show run from packages/cli/dist
cargo build --locked --bin deep-show      # the stand-in, and the hub's canvas core
cargo build --locked --bin deep-replica-canvas
cargo build --locked -p deep-hook         # the hub doesn't start without it
node scripts/throttle.mjs test --wait 120 -- npx vitest run --root tests/acceptance/806-redraft-ac1-384b --no-file-parallelism
npx tsc -p tests/acceptance/806-redraft-ac1-384b/tsconfig.json
```

Builds run under `scripts/lease`, with `CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0`; each file builds the first
two binaries again in a `beforeAll` (#384's `useShow`, #806's `useApp`), which is a no-op once they are built. The
suite opens the app's canvas panel (`deep-replica-canvas`), so it needs macOS with an unlocked screen; it runs alone
(`lane.json`). Everything it starts is under `/tmp/dh806-*` and is stopped by PID (#806's `cleanup`).

## The surface under test

Nothing here is new product surface: the replay reaches the hub only through what #806's harness already names.

| #384's call on `deep-show run` | Played on the hub and the app |
|---|---|
| `deep_show` with a `patch` (alpha's 14 dot patches, the delete) | `deep_show` through the Claude Code stand-in's own `deep mcp` (#806 `Stand`, `deepShow`), `{doc, patch}` |
| `input` (clicks, shift-clicks, the `playhead` control) | the app's replica (`App.call`), the call minus `at`, after `App.sync` |
| `ask` | the app's replica, the call minus `at`, after `App.sync` |
| `messages` | the hub's read-only `canvas.messages {session}` on a `cli` connection (#806 `hubCall`) |
| `render_back {doc, t, rev}` | `deep_show {doc, rev, t, include: [pixels]}` through the stand-in's `deep mcp`, `t` in the time grammar (`"4.2s"`, `"0s"`) |

The hub runs with #806's world file (`DEEP_HUB_TEST_SHOW`): the session's name, the scenario's `panels` (the HTML
deliverable's `html` path included) and its `docs`, the board stored at revision 0. The journey screenshot is put
into the hub's evidence store before the hub starts, and must get the hash the stand-in's store gave it.

The only code this job adds is `play.ts`: the replayer and the comparison, which the criterion can't be checked
without.

## How a scenario is played and compared

Each test builds #384's scenario with #384's own builders (`boardScenario`, `pageScenario`, `click`, `ask`,
`messagesCall`, `renderBack`, `deletePatch`, `slot`), with the pointers and words #384's tests use. It is played
twice:

1. On the stand-in: `deep-show run`, unchanged (`t384.runShow`, which also requires each patch to apply at its
   revision).
2. On the hub and the app: a fresh hub, one Claude Code stand-in session established through its hooks, and the
   app's replica, the calls in the scenario's order as the table above says.

The session: #384's scenario names `sess-alpha` with thread `thread-alpha`; the hub binds a call to the session its
hooks named, whose thread is its own ID. Before either play, both names in the scenario (the session, its thread and
the board layer's writer `agent:thread-alpha`) are replaced by one fixed session ID, so the stand-in and the hub see
the same names and their replies compare with no mapping. The replay checks in the record that the hub gave the
session that thread.

**Real time and the quota.** The stand-in plays on its virtual display clock (`clock`, each call's `at`); the hub takes
no clock or `at`. The replay keeps the scenario's order and drops `at`: each user call goes to the app after
`App.sync` (the app has drawn every revision presented so far, so "the revision the panel showed" is the latest one,
as on the stand-in, where every patch is current long before the user's calls). The hub caps each session writer at
10 patches a second (#1418's default); the stand-in has none and #384's scenarios set none. So the replay sends
patches one at a time, each at least 150 ms after the previous patch's reply came back, which keeps every patch under
the quota; a patch the hub refuses anyway (`over_quota`) is not retried and shows as a difference in `outcome`.

**What is compared**, call by call, every field of both replies, by `play.ts`'s `replyDifferences`:

- Every field either reply holds, recursively, by value, arrays in order. A field one side holds and the other
  doesn't is a difference. This holds for every call, `render_back` included: its deep_show reply is compared with
  the stand-in's `render_back` reply field for field, `t` and all.
- **Evidence by content**: a 64-hex value that differs between the two sides is read from each side's evidence store
  and compared by content: a PNG by the SHA-256 of its decoded pixels (#384's `pixelHash`, "equal by pixel hash"), a
  JSON file by its parsed value with keys sorted, anything else by its bytes. A hash missing from its store is a
  difference. Equal hashes are equal content.
- **The one exception, the patch reply's clock fields** `arrived`, `checked` and `current`: times on the display clock,
  the scenario's virtual one on the stand-in and the hub's own on the hub, which takes no `at` and is paced by real
  time (below). They can't be equal; each must be on the hub's reply as a number.
- So `serial`, the ask-task's `task.handle` (the stand-in names it from the session and the ask's serial, both of
  which the hub sees the same), `selection`, `handles` and `context` (in order), `core`, `set_digest`, `cost_delta`
  and everything else compare by value.

Each difference is one sentence starting with the call (`call 16 (ask at [220,36])`) and naming the field in
backticks (`` `message.attachment.doc_rev` ``).

## Other readings the issue leaves open

- **Which agent.** Every agent call goes through one Claude Code stand-in's `deep mcp`, which binds by its process
  (#26); #384's scenarios have one session.
- **Reads with no tool.** The issue names no tool for an agent to read its session's messages, and #384's `messages`
  has no surface on the hub but #806's read-only `canvas.messages`, so the replay reads them there; likewise an
  earlier revision's render-back is #806's `rev` on deep_show. Both are #806's names (its README, The surface under
  test), not this job's.
- **"The same replies"** is read literally: the same fields with the same values, so a field the hub adds is a
  difference as much as one it drops. Only the clock fields above are exempt: the hub takes no clock or `at` from a
  caller, so its display times can't be the scenario's.

## Tests

| File | Test | What it asserts |
|---|---|---|
| `selection.test.ts` | AC1 clicking API, shift-clicking Postgres, asking about the selection and reading the messages gets the stand-in's replies field for field, evidence compared by content | #384 AC1's scenario: the 14 patches, the playhead at 4.2 s, two clicks (the second with shift), the ask with no pointer, `messages`: no difference in any of the 21 replies |
| `attachment.test.ts` | AC1 pointing at the caption, the injected note, the screenshot and the HTML deliverable and reading the messages gets the stand-in's replies field for field, evidence compared by content | #384 AC2's four unplanted scenarios, each in a world of its own: no difference in any reply |
| `detached.test.ts` | AC1 asking about the caption, rendering back, deleting it at revision 15, reading the messages and rendering back again gets the stand-in's replies field for field, snapshots compared by their pixels | #384 AC3's scenario: the ask, render-back at 4.2 s and revision 14, the delete (revision 15), `messages` (the handle detached), render-back at 4.2 s and 14, at 4.2 s and 15, and at 0 s and 14: no difference in any of the 22 replies |
| `detached.test.ts` | AC1 the comparison reports a hub reply with one field changed, naming the call and the field | the wrong program, below |

#384's planted programs (`box_folds_quote` and the rest) are the stand-in's wrong programs for #384's own criteria,
not scenarios, so they are not replayed.

## The wrong-program check

On the detached scenario's real hub replies, one field at a time is changed in a copy and compared again: the ask's
`message.attachment.doc_rev` (13), the `messages` reply's `messages[0].resolved[0].state` (`live`), the delete's `rev`
(16), and the second render-back's `snapshots[0].sha256` (the hash of the revision-15 frame the hub stored, so the
hash is real and only its pixels differ). Each must add a difference that starts with that call's label and names
that field.

## Base run

`BASE-RESULT.txt`: on the base all 4 tests pass, at a 1-minute load of 84. The hub's canvas core at the base is the
same `deep-show` binary, so every reply matches the stand-in's but the patch replies' clock fields; the wrong-program
check shows the comparison would see a one-field change. A first draft of the comparison renamed the ask-task handle,
skipped `t` on render-back and read three lists as sets; those allowances were removed before the recorded run, and
nothing was loosened after seeing the hub's replies.
