# Acceptance tests for #1724: one scripted agent builds a scene, and later a small game, through the live hub alone

Written blind from issue #1724 (its Scope, five acceptance criteria and Proof), the design sections
`node scripts/design-section.mjs --issue 1724` prints (How we know version 0 works, Five ways in, Render-back), and
base commit `1c55869618` (main's head), by a job that saw no implementation. The implementer doesn't edit these files
(AGENTS.md, Proof); a dispute goes to a blind redraft.

The criteria and their IDs (`#1724.<first 8 hex of SHA-256 of the text>`, as `scripts/proof-change.mjs` makes them)
are in `criteria.json`.

## Run them

```sh
npm ci && npm run build --workspaces
scripts/lease cargo build --locked -p deep-hook -p deep-show
node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/1724 --no-file-parallelism
```

`game.test.ts` has two branches, each reachable from one build of the canvas core the hub runs (`canvasCore()` in
`packages/hub/src/canvas.ts`): the BLOCKED branch needs a `deep-show` built with `--features test-leave-out-logic`
in the hub's path (for example `packages/hub/dist/deep-show`), the PASS branch and its twin the default build. The
branch the present build can't reach fails `BLOCKED:` naming the build it needs; it never passes. It builds #1164's
rules program through `tests/acceptance/1164/helpers.ts` (`program('rules')`, cargo, wasm32).

## The world

Each test makes a temp folder with a home (`makeHome` from #806), a git repo of its own under it whose one commit holds
the repo's spec `.deepbuild/done.yaml`, that repo trusted before the hub and the session start through Claude Code's
own workspace trust (`<home>/.claude.json`, `projects[<repo realpath>].hasTrustDialogAccepted: true`, one of the
three routes #322's `projectTrusted` reads; the route writes no event as `you`, which criterion 3 forbids), and the
checkout's real hub (`deep hub run`, #806's `startHub`) with no world
file, no plant and no seam. The scripted agent is #806's stand-in (`Stand`): one process whose hooks go through
deep-hook's wire and whose `deep mcp` is its child. It holds only the `deep` server's tools; its calls are fixed here.
Processes are stopped by PID (#806's `cleanup`). No model, no network, no paid call.

Two files are put in the hub's evidence store by its layout (`<home>/.deepbuild/evidence/<2 hex>/<62 hex>`) before
the hub starts, standing for bytes the agent would have attached: Khronos' `Box.glb` (the pinned sample in
`tests/acceptance/1729/fixtures/`, CC BY 4.0) and studio@1's `physical_neutral` look
(`packs/studio-1.0.0/looks/physical_neutral.json`). The game run puts #1164's rules program there the same way.

## The scene run (helpers.ts, `sceneRun`)

1. `deep_kinds {op: sheet}`; 2. `deep_kinds {op: word, word: BoxGeometry}`; 3. `deep_show` of a whole revision of doc
`01JB1724D0000000000000000001`: a lit 3D scene of first-party kinds (`camera@1`, `sky@1`, `light.sun@1`, a 8 × 0.1 × 6 m
`mark.box@1` slab, a 0.5 m `mark.box@1` crate resting on it), one first-party pack recipe (`composites.tower@1`, pack
`deepbuild/composites@1.0.0`) and one glTF model (`mesh.asset@1` naming Box.glb by SHA-256), in studio@1's
`physical_neutral` look (`look: {asset: "physical_neutral@1"}` with the look in `assets` by hash, #1719's form);
4. a render-back of that revision (`deep_show` with `rev` and no document); 5. a patch (`set items/crate/at/pos`,
1.5 m to +X); 6. a render-back of the patched revision; 7. `deep_claim`; 8–10. `deep_run` of each spec check.

A call answered with `isError`, a JSON-RPC error, or an outcome or code of `refused`, `rejected`, `error`,
`module_missing`, `pack_missing` or `unavailable` stops the run with `<criterion> the scene run fails at call <n>,
<name> (<tool>): …`. Every call is recorded with its arguments' and reply's SHA-256.

## Contracts the implementation provides (chosen here; the issue or design names the surface, not the field)

- **deep_claim's reply** names the claim it made as `claim` (or `handle`), `claim:<id>`, or carries `id`.
  Arguments as #26 sends them: `task_ref`, `attempt`, `commit` (the repo's HEAD), `scope: session`.
- **The spec** names `document.validate`, `geometry.audit` (the slab may float) and `document.determinism`
  (`at_times: [0s, 1s]`, `same_machine`) on the doc by `kind`/`doc`/`input`, as #1723 lets it. The claim's runs are
  `run.started`/`run.finished` naming the claim, `check` holding the spec entry's name; the verdict is the last
  `verdict.made` on the claim after its runs finish, `data.outcome` one of the five.
- **Render-back**: the reply's `snapshots[0].sha256` is a PNG in the hub's evidence store; its `visible` rows carry
  `id` and `box` `[x, y, w, h]` in px. The crate's box moves more than 20 px right on both edges and less than 20 px
  in y. The most common RGB covers under 60% of each snapshot.
- **The twin**: the crate 0.2 m above the slab. geometry.audit's run fails, its finish or evidence names `crate`, and
  the verdict is FAIL naming `crate`.
- **Asks**: an `ask.created` after the session's start, or any event whose `writer` is `you`, fails the run, named
  `ask:<id>`. The planted run raises a `deep_ask` (kind `choice`) and answers it from its own child with
  `deep inbox answer ask:<id> north`; the judge (helpers.ts, `asksAndYou`) must name `ask:<id>`.
- **The game run**: #1164's tic-tac-toe (`game(sha)` from its helpers) on doc `01JB1724G0000000000000000001`, the
  spec naming `game-determinism` (`logic.determinism`) and `game-playtest`, a document check of kind `playtest` whose
  input is `{bot: {kind: policy, presses: [{key, t}]}, seeds: [1164], runs: 1, replay: true, expect:
  {rules.board: [...], rules.winner: 1}}` (#184's first-party policy bot pressing #1164's presses). The game run calls
  deep_kinds, deep_show, deep_claim and deep_run of each, and tolerates refusals.
  - Without `logic`: the claim's verdict is BLOCKED, never PASS, and the record holds exactly one `ask.created`
    after the session's start, of `kind: unblock`, its data naming `#171`. The agent raises none; the hub does.
  - With `logic`: each check's runs pass and each finish names its replay (the text `replay` in its data); the
    playtest's finish names the end board `[1,1,1,2,2,0,0,0,0]`; the verdict is PASS and no ask is raised. The twin
    expects another end board and reads FAIL, never PASS.
- **Readings** (calls, refusals, rounds to a clean presentation = deep_show calls that weren't render-backs, tokens
  per reply ≈ reply bytes ÷ 4, asks raised) are kept by the run through `deep_evidence {path, kind: readings}` of a
  file in its working folder holding the readings and the transcript of calls by hash. Its reply gives the SHA-256
  of those bytes as `sha256` (or `evidence`/`hash`, with or without `ev:`); the store holds them under it. No verdict
  names it, and planted readings of 42 refusals and 3 asks leave the verdict PASS.

## Not run here

See BASE-FAILURE.txt.
