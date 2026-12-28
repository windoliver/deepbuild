# Acceptance tests for #3083: a web bundle's fallback still is byte-identical on macOS arm64 and Linux aarch64

Written first, blind, from issue #3083 (live, December 9, 2026: its body, Scope and two acceptance criteria; it has no
comments), the design and the base commit `2a80f9215` ("Merge pull request #5224"), by a job that never saw an
implementation; none existed. No other worktree, branch, PR, stash or plan was read, and every repo file was read at
the base commit. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft
of this job (design: Dogfooding).

Both files were run at the base on this Mac with the Linux aarch64 VM (`BASE-FAILURE.txt`): AC1 fails there on the Mac's
fallback still `s0`, the file the issue names; AC2 passes there, as it must, and its check fails the planted twin,
naming the still. The type check passes (`tsc -p tests/acceptance/3083/tsconfig.json`, exit 0) and `vitest list`
collects the 3 tests below.

## What was read

- The issue, live (`gh issue view 3083 --repo windoliver/deepbuild --comments`).
- AGENTS.md; `docs/canvas-primitives.md`: Export: web player (`node scripts/design-section.mjs --issue 3083`), whose
  "exports of one piece on any machine are byte-identical" the issue holds the bundle to.
- The suites the issue names, for their surfaces and helpers: `../2892/` (README, `same.test.ts`, `helpers.ts`:
  `cleanExport`, `linuxExport`, `exportIn`, `baseShow`, `git`, `gitEnv`, `mergeBase`, `isGzip`, `inflated`),
  `../172/` (README, `helpers.ts`: the lab, `bundleDifference`, `copyBundle`, `webReceiptOf`) and
  `../169/helpers.ts` (`useShow`, the builds, `useTemp`, `useFileTemp`); `../1297-redraft-2047/ac3-moved-hashes.test.ts`
  (the model of a list of moved hashes in `docs/evidence/<n>/`).
- At the base, for surfaces only: `crates/deep-show/src/export/web.rs` (`web_fallback`: the fallback page's files put
  in the bundle under their SHA-256, its manifest and index page marked `fallback: "manifest"` and `"index"` in the
  receipt; `renamed`: the manifest's states name their `still`, `samples[].still` and `orbit[].still` by those names),
  `crates/deep-show/src/export/page.rs` (`page_state`, `page_still`: each still a one-frame PNG sequence through the
  export, or its JPEG), `crates/deep-show/build.rs` (`stored_players`, `lay`: the player sets laid from the commits
  `sets.json` names), `scripts/proof-change.mjs` (`criterionId`), `scripts/lanes.mjs` and `scripts/lanes-lists.mjs`
  (`lane.json`).

Code was read only to learn the surfaces. Every expected value comes from the issue and the design.

## Run them

Put the pinned Rust toolchain first on PATH (cargo also needs `/opt/homebrew/opt/rustup/bin`); in a fresh worktree
run `npm ci` and `npm run build --workspaces` (under `scripts/lease`) once; then one file at a time:

```sh
export PATH="$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:/opt/homebrew/opt/rustup/bin:$PATH"
export DEEP_LINUX_AARCH64=lima-deep-ubuntu DEEP_LINUX_AARCH64_DIR=<a checkout of the tested commit in the VM's home>
for f in machines stills; do
  NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease \
    node node_modules/vitest/vitest.mjs run --root tests/acceptance/3083 $f.test.ts --testTimeout=3600000 --hookTimeout=180000
done
node node_modules/typescript/bin/tsc -p tests/acceptance/3083/tsconfig.json   # type check
rm -rf tests/acceptance/3083/node_modules                                      # vitest's cache after a --root run
```

`lima-deep-ubuntu` is reached through an `ssh` first on PATH that runs `/usr/bin/ssh -F ~/.lima/deep-ubuntu/ssh.config
"$@"`. The checkout there must be at the commit under test (`linuxExport` checks it and reads BLOCKED otherwise): a `git
clone --depth 1` of a local branch at that commit with `refs/player/figure`, `refs/player/game2d` and `refs/player/full`
fetched into it (deep-show's build reads the player's WebAssembly from the commits `sets.json` names there), copied with
its `.git` into a folder of its own in the VM's home, its `target` seeded with `cp -a` from a warm one, and the system's
lavapipe `/usr/lib/aarch64-linux-gnu/libvulkan_lvp.so` copied into its `target/debug/` (docs/adr/0042: with no hardware
adapter deep-show draws 3D only through that file beside it). Each file builds `deep-show` (`full`) once in `beforeAll`,
as #169's helpers build it; `stills.test.ts` also builds the merge base's from `git archive` of `git merge-base HEAD
origin/main` in a temp folder with its own target folder (no `.git`, every `GIT_*` variable left out of git's and
cargo's environment), as #2892's `baseShow` does. Since #4076 an archived tree holds no player WebAssembly (deep-show's
build script reads it through git from the commits `sets.json` names, which a tree with no `.git` can't), so `baseShow`
itself can't build one; this suite's `mergeBaseShow` is `baseShow` with each set's files that `sets.json` names laid
into the tree from the repository's objects (`git cat-file blob <commit>:<path>`, checked against the SHA-256 it names)
before the build. Temp folders are removed after each test or file. The suite runs alone (its `lane.json`).

## Criteria to tests

IDs are `#3083.` and the first 8 hex digits of the SHA-256 of each criterion's text, trimmed, white space collapsed
(`criterionId` in `scripts/proof-change.mjs`, computed from the live issue). Each test's name starts `AC<n> #3083.<h8>`.

| AC | ID | File (tests) | What it asserts, and the wrong programs it fails on |
|---|---|---|---|
| 1 | `#3083.3cf8783d` | `machines.test.ts` (1) | #2892's criterion 7 two-machine leg, through #2892's helpers: the lab exported on the Linux aarch64 host from its checkout of this commit in a clean home, and on this Mac in a clean home, is byte-identical (`bundleDifference`: every path and every byte), else the first difference is named beside this Mac's fallback stills. Fails on: the merge base, whose fallback still differs between the two machines (`BASE-FAILURE.txt`) |
| 2 | `#3083.b1a4fdf3` | `stills.test.ts` (2) | On this Mac, every still the lab's bundle carries, exported by this commit's `deep-show` and by the merge base's, has the merge base's bytes, or else `docs/evidence/3083/changed-stills.json` lists it with both SHA-256 and a reason; each one that doesn't is named with both hashes. The planted twin, made in test code: a copy of this commit's bundle with one byte of one still changed fails unlisted and listed with no reason, naming the still, and passes listed with its reason |

Test count: 1 + 2 = 3.

## The surface under test

`deep-show run` (#393's scenario, one JSON line in, one answer line out), built and driven by #169's, #172's and
#2892's helpers; `export` with `video.codec: "web"` (#172's call, unchanged) of #172's lab on its track; the bundle
folder it writes; `ssh` to the Linux aarch64 host. No new call. **Every name marked *(chosen)* is this job's**, taken
from the issue's words; the implementer builds exactly these, or a dispute goes to a blind redraft.

### The stills a bundle carries

The fallback page's manifest is the receipt's file marked `fallback: "manifest"` (inflated first if it is stored as
gzip). Its `states` name each still the page shows by the file's path in the bundle: each state's `still`, its sampled
control's `samples[].still` and its turntable's `orbit[].still`. A still is keyed by what it is: the state's `id`
(`s0`), `s0 sample <k>` or `s0 orbit <k>`, so a still whose bytes change, and so its name, is still paired with the
merge base's. Its bytes are the file's bytes in the bundle, and the tests compare their SHA-256.

### The list *(chosen)*

`docs/evidence/3083/changed-stills.json`, read from the checkout under test:

```json
{ "changed": [ { "was": "<the still's SHA-256 at the merge base>", "now": "<its SHA-256 at this commit>", "reason": "<why its bytes changed>" } ] }
```

No file lists nothing. A still that changes is listed when an entry has its `was` and its `now` (null for a still only
one side carries) and a reason that isn't blank. Each failure names the still and both hashes, so a failing run on this
Mac gives what an entry needs.

## Readings where the issue leaves a choice

- **"#2892's criterion 7 test, two-machine leg"** (AC1): that leg's export and comparison, with #2892's own
  `linuxExport`, `cleanExport` and #172's `bundleDifference`, not a copy of them. #2892's precondition that the
  bundle stores the player compressed is #2892's criterion, not this one's, so it is left out. **"On the merge base it
  differs in the fallback still, and this fails"**: the merge base is AC1's wrong program; this job ran the test there
  (`BASE-FAILURE.txt`), and the test names the first difference beside this Mac's fallback stills, so a run shows
  whether it is the fallback still.
- **"Clean homes"** (AC1): #2892's, fresh HOME and TMPDIR, another user name, only PATH kept, on both machines.
- **"A still drawn on this Mac"** (AC2) *(chosen)*: every still #172's lab's web bundle carries, the fallback page's
  stills, exported on this Mac. They are the stills the issue measured and its Scope names ("the fallback page's
  stills"); the lab has no image and no share card. Stills drawn elsewhere (other suites' goldens, page exports of
  other pieces) are not read here.
- **"Changes its bytes"** (AC2): against the merge base's `deep-show`, built from its own tree, exporting the same lab
  on the same track on the same Mac; the stills' bytes as the bundle holds them.
- **"Listed with the reason"** (AC2) *(chosen)*: an entry in the list above. The smallest surface a test can read; the
  PR may say the same in prose.
- **AC2's planted twin**: the merge base can't move a still against itself, so the wrong program, a change that moves a
  still this Mac draws and lists nothing, is made in test code from a real bundle: one byte of its first still changed
  in a copy.

## Legs that read BLOCKED or INCONCLUSIVE

None of these is ever a pass.

- AC1 is BLOCKED off macOS arm64; without `DEEP_LINUX_AARCH64` and `DEEP_LINUX_AARCH64_DIR` (one ask: set them to the
  host's ssh destination and a checkout of the tested commit with cargo); when ssh can't reach it without a prompt; or
  when the checkout there is at another commit (#2892's `linuxExport`).
- AC2's first test is BLOCKED off macOS arm64. Its twin runs on any machine.

## Not tested, and why

- GPU-drawn frames: out of the issue's Scope ("compared by evaluated data, not by pixels").
- Rasters other bundles carry (a share card's still, image levels of a piece with pictures) and the fallback page's
  clips: the Scope's "any other raster a bundle carries", not a criterion's; criterion 1 holds the lab's whole bundle,
  its clips included, byte for byte across the two machines.
