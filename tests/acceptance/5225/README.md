# Acceptance tests for #5225: a presented revision's reply names only what changed

Written first, blind, from issue #5225 (its body, Scope, two acceptance criteria and Proof), the design section it links
(`docs/canvas-primitives.md`: Invalidation and damage), `docs/technical-design.md` (Dogfooding), `AGENTS.md` (Proof) and
the base commit `b93f8a96fe` (`origin/main`). No implementation of #5225 was seen. The implementing agent doesn't edit
these files; a dispute goes to a blind redraft of this job.

Criterion IDs (`scripts/proof-change.mjs`, `criterionId`): AC1 `#5225.2a90b513`, AC2 `#5225.8f6cf3b9`. Every test's name
starts with its criterion's tag.

## The reply's size (AC1)

The canvas core is `deep-show canvas`, driven as the hub drives it: one JSON line in, one answer line out,
`{ok, reply, presented, held, played}`. Its world, documents and panel set-up are #4215's suite's (`../4215/core.mjs`:
`scratch`, `panelOfMany`, `figure`, `show`, `docId`); the binary is `DEEP_BIN_DIR`'s or this checkout's
`target/debug/deep-show` (`../3262/side.mjs`, `showBinary`). Each document is #4215's six-item board. `reply.mjs` opens the
core with a reader that keeps each answer line's size in bytes, as the core wrote it (`openMeasuredSide`).

`ac1-reply.test.ts` sets up 1 and then 256 documents on the main panel (each shown while its panel is hidden, then the
world moves them all onto `main`, as #4213's and #4215's suites do), sends one whole revision of document 1, then a second
whole revision of it, and measures that second answer line: the whole line, `reply` and `presented` and all, since the
issue's 1.2 KB and 70 KB are the answer's size and `presented.layers` is what grows. It asserts the 256-document line is
at most twice the one-document line. Each reading is printed with the number of layers `presented.layers` listed and the
load. On the merge base `presented.layers` lists every writer layer on the panel, about 270 bytes each, so the issue's
table puts it near 58 times.

## The app's drawn panel (AC2)

`ac2-drawn.test.ts` goes through the whole path the issue names: the hub records the core's presented revisions and hands
them to the app, and the app's panel draws them.

- A hub (`deep hub run`, HOME at a temporary home, `DEEP_HUB_TEST_SHOW` naming 64 documents on one panel `main` of
  800 × 600), whose canvas core is this checkout's `target/debug/deep-show`, as `../2494/helpers.ts` starts it.
- `deep show --doc <id> --document <file> --json`, run by you, for each of the 64 documents (#4215's `figure(n)`), then a
  whole revision of document 1 (its tests bar moved, `reply.mjs`'s `revision(1, 1)`).
- `canvas.drawn` called as the app calls it (the app's hello with its token), once: the newest presented revision of each
  document, in the order presented.
- On macOS, the app's canvas panel in the app's real window (`deep-app --canvas <scenario>`, #1485's fixture mode in a
  release build with the `canvas-fixture` feature), handed every revision `canvas.drawn` gave in order, as `follow` hands
  them, and run for 5 s. The report's last frame's `pictures` are the pictures the panel painted.

The picture the core gave a writer layer is read from that writer layer's own document's newest presented revision as the
hub handed it: the layer whose `doc` is that document, its `picture`. Each such revision presents its own document's writer
layer, whose picture #4213's core rasterized for it. The test asserts document 1's newest is the whole revision's `rev`,
then counts the 64 writer layers whose picture is among the last frame's painted pictures, and asserts every one is: none
undrawn, 64 drawn. On the merge base this passes: the whole revision's presented layers list all 64 writer layers.

Off macOS the test skips `INCONCLUSIVE` (the app's window draws only there); a hub that doesn't start, a CLI that isn't
built, or a document's own revision handed with no picture is `BLOCKED`. Nothing passes by skipping.

## Planted programs

`twins.json`: AC2 to `core-presents-only-its-own-layer`, a core whose answer's `presented.layers` keeps only the layers of
the document it presents (`canvas_side.rs`, `answer`): a reply that names only what changed, with no hub or app keeping the
rest. Its app draws only document 1's writer layer, so AC2 fails with 63 undrawn. AC1 fails on the merge base itself. The
twin was not built or run by this job.

## Run them

```sh
npm run build --workspaces     # AC2: the built CLI, packages/cli/dist/main.js
DEEP_BIN_DIR=<a deep-show build> node scripts/throttle.mjs test --wait 30 -- npx vitest run tests/acceptance/5225 --testTimeout=3600000
```

AC2 builds `deep-show` and the app (`cargo build --locked --release -p deep-app --bin deep-app --features canvas-fixture`)
itself, on macOS only, and needs `target/` in the checkout (no `CARGO_TARGET_DIR`), since the hub finds its core there.
AC1's folders go under `/tmp/dh4215-*` (#4215's `scratch`), AC2's under `/tmp/dh5225-*`; each test stops only the
processes it started, by PID. `BASE-FAILURE.txt` is the run on the merge base.
