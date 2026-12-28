# Acceptance tests for #4075: media leaves docs/evidence in main's tree

Drafted blind from issue #4075, AGENTS.md, `docs/technical-design.md` (Built to be hard to get wrong, Repo guards) and base commit `218b175a7f`: `scripts/lanes.mjs` (`checks`, `runLanes`), `scripts/taste.mjs` (`lane`), `.gitignore`, `brand/surfaces.json`, `docs/evidence/`, and the suites of #3336 and #3937 for how a lane runs in a scratch git copy. The implementing agent doesn't edit these files; a dispute goes to a blind redraft.

## Running

```
node scripts/throttle.mjs test --wait 30 -- node --test --test-timeout=1500000 tests/acceptance/4075/*.test.mjs
```

Node 22 or later, `node_modules` present (`npm ci`) and the workspaces built (`scripts/lease npm run build --workspaces --if-present`): the unit lane's `vitest.config.ts` resolves `@deepbuild/*` packages from their `dist`, and a fresh worktree fails to load it without. No cargo build. `links-network.test.mjs` needs github.com and skips `INCONCLUSIVE (network)` without it. The lint file takes the longest: it copies the checkout (APFS clones) and runs the lint lane's node commands twice.

## Criteria → tests

| Criterion | Test | File |
|---|---|---|
| `#4075.38f20652` a change adding `docs/evidence/<n>/shot.png` fails the lint lane, naming file and bytes; also `.apng`, `.mp4` | `#4075.38f20652 a change adding docs/evidence/<n>/shot.png, shot.apng and clip.mp4 to main's tree fails the lint lane, naming each file and its bytes` | `lint-lane.test.mjs` |
| `#4075.fc8e6e6b` the picture on `refs/evidence/<n>` with its row passes; wrong commit or SHA-256 fails; unfetched commit BLOCKED | `#4075.fc8e6e6b the same picture on refs/evidence/<n> with its row in docs/evidence/<n>/media.json passes; a row whose commit lacks the file or holds other bytes fails naming the row and both hashes` | `lint-lane.test.mjs` |
| | `#4075.fc8e6e6b a row whose commit isn't in the checkout's object store reads BLOCKED naming the fetch, never PASS` | `lint-lane.test.mjs` |
| `#4075.45f544fa` media the keep list doesn't name fails; a keep entry whose file is gone fails | `#4075.45f544fa a media file main's tree held at the merge base that the keep list doesn't name fails the lint lane` | `lint-lane.test.mjs` |
| | `#4075.45f544fa a keep-list entry whose file is gone fails the lint lane` | `lint-lane.test.mjs` |
| `#4075.5983a305` `docs/evidence` under 110 MB; every merge-base media file the keep list doesn't name has a row whose commit holds its bytes | `#4075.5983a305 docs/evidence in the change's tree is under 110 MB` | `tree.test.mjs` |
| | `#4075.5983a305 every media file the merge base held under docs/evidence that the keep list doesn't name has a row in its folder's media.json whose commit holds the same bytes` | `tree.test.mjs` |
| `#4075.97a6721a` main descends from its merge base; links to the oldest, largest, newest picture open | `#4075.97a6721a main after the change descends from its merge base, and the commits linking the oldest, largest and newest picture still hold them` | `tree.test.mjs` |
| | `#4075.97a6721a planted twin: a main rewritten without its history no longer descends from its merge base` | `tree.test.mjs` |
| | `#4075.97a6721a (network: github.com) links by commit to the oldest, largest and newest picture at the merge base open with their bytes` | `links-network.test.mjs` |
| `#4075.60bea399` each of the 63 relative links opens its picture | `#4075.60bea399 each relative link to a picture in docs/evidence markdown at the merge base still opens its picture: by commit, or from a file the tree still holds` | `tree.test.mjs` |
| | `#4075.60bea399 planted twin: the media taken out of the tree with the relative links left as they are breaks the links` | `tree.test.mjs` |
| | `#4075.60bea399 (network: github.com) each of the relative links to a picture at the merge base opens its picture on github.com after the change` | `links-network.test.mjs` |
| `#4075.63ae0a07` a unit lane run with a taste test writing under `docs/evidence/<n>/` leaves the tree clean; `taste.mjs lane` prints the same | `#4075.63ae0a07 git ignores the pictures and recordings a test writes under a new docs/evidence/<n>/ folder` | `unit-lane.test.mjs` |
| | `#4075.63ae0a07 a unit lane run whose taste test writes its pictures under docs/evidence/<n>/ leaves the tree as it found it` | `unit-lane.test.mjs` |
| | `#4075.63ae0a07 node scripts/taste.mjs lane prints the same after the change as the merge base's does on the merge base` | `unit-lane.test.mjs` |
| `#4075.742dfa78` AGENTS.md and the design's Repo guards state the rule | `#4075.742dfa78 AGENTS.md says where a pull request's pictures go, and the design's Repo guards states the rule and the routes not taken` | `tree.test.mjs` |

## How the lint lane is run

`lint-lane.test.mjs` copies this checkout's work tree (files git lists, tracked or untracked and not ignored; never `.git`, `node_modules` linked) into a fresh git repository under the OS temp folder, with git's `GIT_*` variables stripped and a temp `HOME` (`RUSTUP_HOME` and `CARGO_HOME` kept at the machine's, so cargo-reading lints find the toolchain). Its first commit is the merge base (`refs/remotes/origin/main`) and also holds a planted `docs/evidence/<f>/old.png` that no keep list names. A second commit, the change, adds (forced past any ignore rule):

- `docs/evidence/<a>/shot.png` (517 bytes), `shot.apng` (733), `clip.mp4` (911);
- three folders whose picture sits on `refs/evidence/<n>`, a commit on the merge base holding `docs/evidence/<n>/shot.png`, each with a `media.json` row: one right, one naming the merge base (which doesn't hold the file), one whose SHA-256 is of other bytes than the commit holds;
- a keep-list entry for `docs/evidence/<g>/gone.png`, which no tree holds.

The lint lane's commands come from the copy's own `checks` (`scripts/lanes.mjs`), less the `cargo` ones (fmt and clippy read no media), six at a time, each stopped by its process group after 6 minutes (at the base, under load, `vendor-rebase.mjs check` and `kit-ledger.mjs` were stopped so; neither reads `docs/evidence`). A third commit adds a folder whose row names commit `c0ffee7…`, which the store lacks, and the commands run again. A finding is an output line naming the path with `FAIL`, `INVALID` or `BLOCKED` on it or within three lines above.

Readings where the issue leaves a choice:

- **Row shape.** `media.json`'s keys are free. The tests read the first complete row of any `docs/evidence/*/media.json` in the tree and copy its keys (the 40-hex commit, the 64-hex hash, the media name, the integer bytes) and its layout (a top-level array, or an array under one key; a bare name or a full path). With no such file (the base), they write `[{ "name", "bytes", "sha256", "commit" }]`.
- **Keep list.** Found as the one JSON file outside `brand/surfaces.json`, `tests/acceptance/` and the `media.json` lists that names a picture `brand/surfaces.json` reads together with the reader `brand/surfaces.json`. The planted entry copies an existing entry with its path swapped.
- **Bytes.** The planted sizes are under 1,000 so the count reads the same with or without a thousands separator.
- **Links.** A link "by commit" is `github.com/windoliver/deepbuild/blob|raw/<sha>/<path>` or `raw.githubusercontent.com/windoliver/deepbuild/<sha>/<path>`. The 63 links are read from the merge base's markdown under `docs/evidence` (`](…)` and `src="…"` to a media file); the test asks for at least 60 so a different count of the same set doesn't fail it. A link still relative passes when the change's tree still holds the same bytes there. The oldest and newest picture are by the commit that first added the path; the link names that commit (or the last that holds those bytes).
- **110 MB.** The issue's MB are MiB (its 26.1 MB `grid-scroll.apng` is 27,387,332 bytes), so the line is 110 × 1,048,576 bytes of tracked files under `docs/evidence`, read from the work tree. Criterion 4 was amended by the owner on Dec 7 from 20 MB with every media file owing a row; files the keep list names (any `docs/evidence/...` path in its text) owe none.
- **Merge base.** `git merge-base HEAD origin/main` in this checkout.

## How each test fails on the wrong program

All runs at base `218b175a7f` are in `BASE-FAILURE.txt`.

- `#4075.38f20652`: the base has no media check, so no line names the planted files. The issue's twin, a lane that reads only the files its merge base holds, never sees them either: they're added after the merge base.
- `#4075.fc8e6e6b`: the base passes the wrong-commit and wrong-hash rows and reads no BLOCKED. A check that fails every row fails the right row's assertion.
- `#4075.45f544fa`: the base names neither the unlisted `old.png` held at the merge base (a check of only the rows a change adds misses it too) nor the gone keep entry; the base has no keep list, so the second test fails at finding it.
- `#4075.5983a305`: the base holds 583,013,537 bytes in 4,623 files under `docs/evidence`, 1,842 of them media, and no `media.json`.
- `#4075.97a6721a`: the base passes (it rewrites nothing). Its twin is a parentless rewrite of main in a scratch repository, which the descent check refuses.
- `#4075.60bea399`: the base passes (its links are relative and its pictures in the tree). Its twin is the merge base with every picture out of the tree and no link changed: every link reads broken.
- `#4075.63ae0a07`: at the base `.gitignore` ignores only folder 149's pictures, so the new folder's are not ignored and the unit lane's tree check sees them. The taste lane comparison passes at the base (nothing changed); a change that moves, drops or rewrites a taste record, or changes how `docs/evidence/<n>` paths in commits map to an issue, prints differently.
- `#4075.742dfa78`: the base's AGENTS.md and Repo guards don't name `refs/evidence`.

## What isn't tested

- The `cargo fmt` and `cargo clippy` steps of the lint lane: they read no media.
- That new media really is pushed to `refs/evidence/<n>` on github.com and a pull request links it there: no test pushes. The local test proves a ref commit's row is read; the network test opens only links of merged history.
- The 26 links sampled from merged pull requests: the network test opens the commits that added the oldest, largest and newest picture, as a pull request linking by commit does.
- Which of the eleven named files a test opens, and how #3336's tree check reads an ignored file a test writes beyond `git status` (the issue's own "Not checked").
- The exact wording of the Repo guards rule beyond naming `refs/evidence`, `media.json` and the route not taken (LFS).
