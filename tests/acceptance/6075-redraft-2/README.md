# #6075 acceptance tests, blind redraft 2

A blind redraft of `tests/acceptance/6075/` (AGENTS.md, Proof; the technical design's Dogfooding), for every one of
#6075's criteria. The first draft's helpers used fixed waits that `scripts/wait-ratchet.mjs` refuses; this draft waits
only for events (a child's `exit`, a readline line, a DevTools reply, the page's `customElements.whenDefined` and its
own animation frames, a `MessageChannel` turn), and each timer that only bounds such a wait carries `// deadline:`.

## What was read

- The issue: `gh issue view 6075`, its two criteria.
- The design: #6075 links no section (`node scripts/design-section.mjs --issue 6075` says so). Read by grep:
  docs/canvas-primitives.md, "Control: actions, key repeat and gamepads", the Values line: an action's index in
  `actions` by name, in code-point order as canonical JSON sorts keys, never as written (the owner's 2026-12-19
  approval), and its 16-byte read-region entry.
- The base `bcc4f6f38e`, for surfaces only: `deep-drive`'s `play` with `shell` (crates/deep-replica/src/drive/
  game_shell.rs, crates/deep-logic/src/shell/journey.rs: the `moves` journey, the `play` move and the `level` policy
  of action names and level steps), its `DEEP_DRIVE_PLANT` names (crates/deep-replica/src/drive/plant.rs:
  `actions-as-written`), `deep-show run` with `deep show`, `export` (`video.codec: web`) and `corpus_run`, the
  scenario's `planted` names (crates/deep-show/src/logic.rs: `logic_reads_wall_clock`), and
  crates/deep-show/gallery/gallery.json's `golden`.
- Other suites' helpers at the base for surfaces, copied and cut down: 6031 (replica, export, Chrome over DevTools,
  the held page clock), 5959 (a raw wasm logic program reading an actions control), 945 (corpus_run's reply).
- Not read: tests/acceptance/6075/ or any 6075-* folder, any branch, PR or other draft.

## Criteria and tests

| AC | ID | Tests | What must hold | Planted twin |
|---|---|---|---|---|
| 1 | `#6075.e05b13e6` | `replica.test.ts`, `web-player.test.ts` | the shell whose level writes its actions `right, left, Finish` and its copy writing `left, Finish, right` give the same full-state hash at every shell step of the same journey; each level reads Finish by its index by name and is done | `planted.test.ts`: `DEEP_DRIVE_PLANT=actions-as-written` fails the replica comparison, naming the first differing step (level step 30, where `right` is pressed, or the next, where its entry is read) and the action `right` |
| 2 | `#6075.f101d52b` | `gallery.test.ts` (first test) | every gallery example with a stored golden deep hash reads that hash, with the golden PASS, in `corpus_run` | `gallery.test.ts` (second test): the scenario planted `logic_reads_wall_clock` fails, naming the first such game and its golden |

AC2's "or the PR lists each change with its reason, through an approved proposal": an approved change rewrites the
stored hash in gallery.json, so the test still holds each game to the hash stored at the head. The planted twin for AC2
is the base's only logic plant reachable through `corpus_run` that changes a game's hashes; it is not an
action-numbering plant, since `deep-show` has none.

## Fixtures

`level.ts`: a game shell (title with `start_button` pressing `{start: 0}`, and the other required screens) with one
level, a board holding a `logic@1` item `rules` reading the actions control `moves`. Its actions are `right` (KeyD),
`left` (KeyA) and `Finish` (KeyF); by name, in code-point order, `Finish` is 0, `left` 1 and `right` 2. The program,
raw wasm built at test time, reads the first entry of `moves` (count at byte 0, tag at 16, index at 20); on an action it
sets `tally = tally * 4 + index + 1`, and when the index is `Finish`'s by name (0) it sets `done`, which the shell's
level names as its done. `clock` takes the step. The journey: activate `start_button`, then play the level with
`right` at level step 30, `left` at 60, `right` at 90 and `Finish` at 120. As written, `right` is 0 in one copy and 2
in the other, so a module that numbers as written gives the copies different tallies from step 30 on.

## Surfaces

- `deep-drive --out <dir>` (built with `--features env-plants`): `{"call": "play", document, assets, seed, shell:
  {journey: "moves", moves, device: "keys", size, level: {actions, span}}}`, reading `shell.steps[]`'s `step`,
  `level`, `level_step` and `hash`.
- `deep-show run`: `deep show` then `export` with `video.codec: web`; the bundle's `<deep-player>` in headless Chrome
  with WebGPU, `ready`, `play()`, `probe()` and `probe({shell: {from, to}})`, keys as trusted DevTools key events.
- `deep-show run` with `{"call": "corpus_run"}` over the installed gallery, reading each run's `golden`.

## Run them

```sh
npm ci
export PATH="$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH"
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/6075-redraft-2 \
  --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/6075-redraft-2/tsconfig.json
```

Each file builds what it needs once under `scripts/lease`. The web player's file needs Google Chrome with WebGPU
(`CHROME_BIN`, default the macOS path); without it the file reads `BLOCKED`, never a pass.

## The base run

Not run: `INCONCLUSIVE` (BASE-FAILURE.txt).
