# #3673 acceptance tests

Written first, blind: this suite was drafted from issue #3673 ("Main's checks pass: workspace clippy, typecheck,
contracts, closures, the carried-patch check, deep-show's build and schedule, and the hub's asks core"),
`docs/technical-design.md` and the base commit `58c845f6b` alone. The drafter saw no fix and no other pull request.
Every test name carries one criterion ID, `#3673.<sha8>`. Each ID is the first 8 hex digits of the sha256 of the
criterion's trimmed text with its whitespace collapsed.

## What was read at the base

All of this was read on a clone of `58c845f6b` (darwin-arm64, Node v24.22.0) after `npm run build --workspaces`. No
cargo build, Rust test, hub or binary-spawning suite was run on that machine, per the brief.

- **AC1:** `crates/deep-canvas-physics/src/solid.rs` line 622 already reads `k.is_multiple_of(2)`, so the issue's
  `manual_is_multiple_of` finding is gone at the base. AC1 is read as the whole workspace's clippy exit.
- **AC5, AC7, AC8, AC9 and AC11** pass at the base:
  - `node scripts/contract-diff.mjs check` prints `PASS contracts: 552 entries of next against no earlier release`
    and exits 0.
  - `node scripts/canvas-closures.mjs drift` prints `PASS drift` and exits 0.
  - `node scripts/record-reader-guard.mjs` prints `PASS record reader` and exits 0.
  - The guard's plant and the vendor plant fail as the criteria ask.
- **AC12:** `node node_modules/typescript/bin/tsc --noEmit` exits 2 at the base, with three errors:
  - `packages/hub/test/duration-fold.test.ts`;
  - `packages/hub/test/gate-queue.test.ts`;
  - TS7016 in `packages/jobs/import/index.ts` for `./table/probe.mjs`.

  So AC12's test fails at the base at its assertion.
- **AC6:** `packages/contracts/test/contracts.test.ts` passes 48 of 48 at the base.
- **AC17:** `packages/contracts/test/events.test.ts` passes 42 of 42 at the base.
- **AC15:** `docs/evidence/3173/README.md` names the landing at the base: PR #3060, merged as `ad168fecb`.
- **AC10:** `node scripts/vendor-rebase.mjs check` exits 1 on the drafting Mac at the base. Rows read "its suite gave no
  list", and it needs the pinned releases (the network, or `~/.cache/deepbuild/vendor-releases`).
- **AC19:** `scripts/known-failures.json` names neither this issue nor events.test.ts nor #1334's rollback files.

## How to run

Every file is a `node:test` file that runs one heavy command, or a short sequence, and asserts on its output. The
lane runs each file alone (`lane.json`), with a 20-minute cap per file. Run them from the checkout root after
`npm run build --workspaces`, with Node 24:

```
node --test tests/acceptance/3673/clippy-workspace.test.mjs
node --test tests/acceptance/3673/physics.test.mjs
node --test tests/acceptance/3673/scene3d.test.mjs
node --test tests/acceptance/3673/suite-3016.test.mjs
node --test tests/acceptance/3673/contracts.test.mjs
node --test tests/acceptance/3673/contract-suites.test.mjs
node --test tests/acceptance/3673/closures.test.mjs
node --test tests/acceptance/3673/reader-guard.test.mjs
node --test tests/acceptance/3673/vendor-check.test.mjs
node --test tests/acceptance/3673/vendor-plant.test.mjs
node --test tests/acceptance/3673/typecheck.test.mjs
node --test tests/acceptance/3673/show-build.test.mjs
node --test tests/acceptance/3673/show-schedule.test.mjs
node --test tests/acceptance/3673/events-rollback.test.mjs
node --test tests/acceptance/3673/hub-asks.test.mjs
```

Rules the suite keeps:

- Every cargo command passes `--locked`, and a file runs one cargo command at a time.
- Children get a temp HOME under `/tmp/dh3673-*`, the caller's `CLAUDE*`/`DEEP_*` variables removed, and
  `NODE_TEST_CONTEXT` removed.
- Children are stopped by their own PID or process group, never by name or port.
- `helpers.mjs` holds the shared tools:
  - spawning a command under the cap;
  - reading vitest's JSON report;
  - reading a `node --test` run through a reporter written to a temp folder;
  - reading `scripts/known-failures.json`.
- `hub.mjs` holds the hub scene (see AC20–AC22).

## Criteria to tests

Each twin (`twins/<name>/lines.json`) is a planted wrong program. None touches a file under the test paths.

| ID | Criterion | Test (file › name) | Twin(s) | Why it fails there |
|---|---|---|---|---|
| `#3673.9b0071d5` | AC1 workspace clippy | `clippy-workspace.test.mjs` › `#3673.9b0071d5 cargo clippy --workspace …` | `clippy-physics-finding` | adds `pub fn plant_3673() -> u8 { return 1; }` to deep-canvas-physics: clippy's `needless_return` is an error under `-D warnings` |
| `#3673.4bd8c804` | AC2 deep-canvas-physics tests | `physics.test.mjs` › `#3673.4bd8c804 …` | `ring-triples` | `ring.rs` grows its spacing ×3, not ×2, which the crate's ring test pins |
| `#3673.d9770d74` | AC3 scene3d clippy, no 3016 lint row | `scene3d.test.mjs` › `#3673.d9770d74 …` | `clippy-scene3d-finding`, `lint-lists-3016` | a `needless_return` in deep-scene3d-render; a `lint` row for `tests/acceptance/3016/fixture.rs` in known-failures.json |
| `#3673.267fb19c` | AC4 #3016's suite | `suite-3016.test.mjs` › `#3673.267fb19c …` | `mirror-not-drawn` | the renderer draws its mirror only when mirroring is off, so noop's `ac1` (and views' mirror tests) fail |
| `#3673.ef5cacb5` | AC5 contract-diff | `contracts.test.mjs` › `#3673.ef5cacb5 …` | `rpc-preview-untracked` | `views.installed` loses its tracking issue: `FAIL contracts: … a preview entry with no tracking issue` |
| `#3673.daef0d15` | AC6 contracts.test + 313 | `contract-suites.test.mjs` › `#3673.daef0d15 …` | `integer-unbounded` | an integer is checked with `Number.isInteger`, so 2^53 passes; contracts.test fails 1 of 48 |
| `#3673.1821145d` | AC7 closures drift | `closures.test.mjs` › `#3673.1821145d …` | `closure-table-drift` | the primitives table says `closed: record` where the closure data says `closed: ring` |
| `#3673.da3999d3` | AC8 reader guard on main | `reader-guard.test.mjs` › `#3673.da3999d3 …` | `second-reader` | `brand.rs` names `"events.read"` |
| `#3673.198485dc` | AC9 a second reader still fails | `reader-guard.test.mjs` › `#3673.198485dc …` | `guard-forgets-events-read` | the guard no longer lists `events.read`, so the planted `second_reader.rs` passes |
| `#3673.3d03bd4b` | AC10 vendor-rebase check | `vendor-check.test.mjs` › `#3673.3d03bd4b …` | `vendor-unmarked-hunk` | a line with no mark in `vendor/symphonia-codec-vorbis/src/lib.rs` |
| `#3673.4f9efc43` | AC11 unmarked hunk still fails | `vendor-plant.test.mjs` › `#3673.4f9efc43 …` | `unmarked-hunk-passes` | the check names an unmarked hunk only when it names some issue, so a bare planted line passes |
| `#3673.988f119d` | AC12 tsc --noEmit | `typecheck.test.mjs` › `#3673.988f119d …` | the merge base; `jobs-type-error` | exits 2 at the base (above); the twin types a string constant in `packages/jobs/import/index.ts` as a number |
| `#3673.306caf2b` | AC13 job-session-close | `typecheck.test.mjs` › `#3673.306caf2b …` | `close-stops-job` | a closed caller's job is treated as a cancel and stops |
| `#3673.e88bb8a1` | AC14 deep-show builds | `show-build.test.mjs` › `#3673.e88bb8a1 …` | `show-does-not-build` | a `u8` constant holds a string in `crates/deep-show/src/main.rs` |
| `#3673.ad4c88fb` | AC15 the landing is named | `show-schedule.test.mjs` › `#3673.ad4c88fb …` | `landing-unnamed` | the evidence README's `## The landing` section is gone |
| `#3673.3cf00073` | AC16 the snapshot test passes | `show-schedule.test.mjs` › `#3673.3cf00073 …` | `snapshot-drift` | `schedule/full.json` says `full-3673`, so the published schedule and its snapshot differ |
| `#3673.894a57b5` | AC17 events.test 42 of 42 | `events-rollback.test.mjs` › `#3673.894a57b5 …` | `numbers-whole-only` | a `number` is checked as an integer, so a reading of 6.02e23 is refused; 5 of 42 fail |
| `#3673.3edc9b2a` | AC18 #1334's rollback tests pass | `events-rollback.test.mjs` › `#3673.3edc9b2a …` | `no-rollback-notice` | promote records `hub.health` in place of `build.rolled_back`, which the rollback tests count |
| `#3673.72ed0828` | AC19 failing cases listed with #3673 | `events-rollback.test.mjs` › `#3673.72ed0828 …` | `no-rollback-notice` | the rollback tests fail, and no `failures` entry names them with #3673 |
| `#3673.1c248e60` | AC20 send asks once, goes out once | `hub-asks.test.mjs` › `#3673.1c248e60 …` | `host-without-asks` | the hub opens its extension host with no asks core, so `deep.send` refuses ("needs your yes, and this host has no asks core"); the failure lists the schedule run's cause, naming `deep.send` |
| `#3673.4537282a` | AC21 a release resolver answers | `hub-asks.test.mjs` › `#3673.4537282a …` | `host-without-asks` | `deep.registerResolver` refuses with no asks core, so the resolver package does not load and its ask is never raised or answered |
| `#3673.77a8c737` | AC22 an update asks first | `hub-asks.test.mjs` › `#3673.77a8c737 …` | `host-without-asks` | the update is refused outright ("no asks core to ask you"), so no `extension.update` ask is raised |

### Readings

- **AC2, "reads the same on the fix as on its merge base":** read as every deep-canvas-physics test passing, with at
  least one run. The merge base passes them, and the base copy is not reachable from inside the test.
- **AC3:** `lint` and `lintIssues` in `scripts/known-failures.json` hold no key or value that names
  `tests/acceptance/3016/`.
- **AC4, "#3016's suite":** read as these tests:
  - noop's `ac1` and `ac6`;
  - heap's `ac4`;
  - views' `ac2` ×2, `ac5` ×2 and `ac6` ×2, run with `--test-threads=1`.

  Left out, and so not proven here:
  - noop's `ac9`, which runs `scripts/design-links.mjs` and reads open issues through GitHub;
  - views' two tests that need Metal on the reference Mac (`ac5_planted_inset_…`, `ac7_planted_estimate_…`);
  - `metal.rs`;
  - `frames.test.ts` (hours of Metal play);
  - `query.test.ts`.
- **AC6, "no digest changes":** read as both suites passing, since they pin the digests. Tests that
  `scripts/known-failures.json` lists under `skips` (#2551's and #2560's retirements of three 313 tests) are not
  counted as failing.
- **AC12:** a type error anywhere fails, as does a non-zero exit.
- **AC15:** read in `docs/evidence/3173/README.md`. Its `## The landing` section names a pull request (`PR #n`), a merge
  commit (`merged as \`<hash>\``) and `full.json`. This checks only that the landing is named, not that the named
  landing is the true one: the base copy the lane runs has no git history to check it against.
- **AC16:** the test is `the_published_schedule_matches_its_committed_snapshot`, run by its name filter. Other deep-show
  tests are out of this criterion.
- **AC18:** the two tests whose names say "rolled back" in
  `tests/acceptance/1334-redraft-2570/{crash,misjudge}.test.mjs` both pass. They are #1334's active blind redraft.
- **AC19:** each failing case among events.test.ts and those two rollback tests has a `failures` key of the form
  `<file> › <full name>` in known-failures.json, and that key's reason names #3673. When nothing fails, nothing needs
  listing.

### AC20–AC22: the hub scene (`hub.mjs`)

**The local mail host.** A local HTTPS server stands in for it on `localhost:<port>`. Its certificate is self-signed
(made by `openssl` from a config with `subjectAltName = DNS:localhost`) and reaches the hub through
`NODE_EXTRA_CA_CERTS`. It counts each POST.

**The five packages.** All five are written at run time and sealed with `packageDigest`:

- `t3673/sender`: its schedule `ext.sender.go` runs every second and makes one `deep.send` of kind `email`, key
  `k3673`, to `localhost:<port>/send`.
- `t3673/resolver`: its resolver answers asks keyed on the probe's key `go`, citing a saved decision. Its schedule
  raises one such ask through `deep.asks.create`.
- `t3673/provider` 1.0.0: provides `ext.provider.feed@1`.
- `t3673/user`: uses `ext.provider.feed@1`.
- `t3673/provider` 2.0.0: drops `ext.provider.feed@1`.

All five are listed as DeepBuild's release (`DEEP_HUB_TEST_RELEASE`), so the hub loads them in its own process.

**Before the hub starts.** Four packages are installed through the extension host's public entry, on the hub's own
`ledger.db` and folder:

- The sender is installed with its mail host granted. A socket install grants only library hosts.
- The resolver's decision is made first, through the asks core's public entry:
  - an `extension.choice` ask with the probe's key is raised as the resolver's own writer;
  - it is answered `go` on the trusted path (`cli`);
  - it is saved for `all`.

  The resolver then names that decision in its `probe.json`, which is part of its sealed files.

**The hub run.** The hub is `node packages/cli/dist/main.js hub run --root <dir>`, with the OS confirmation stood in
for (`DEEP_HUB_TEST_CONFIRM`). The tests reach it only through its socket, as the CLI role: `events.read`,
`inbox.read`, `ask.answer` and `extension.install`.

**AC20 asserts:**

- one `send.made` `asked`, and one `ask.created` keyed `sha256(canonicalize({send, key, plan}))` that the send names;
- the ask is an authority ask whose question is the one `action.send` writes;
- no request reaches the mail host before the yes;
- after `approve`, one `send.made` `answered` with a 2xx status;
- after a later run of the schedule ends, still exactly one request and one ask.

The ask's source is not recorded on the ask. So "from the `action.send` source" is read from its key and its question,
which only that source writes.

**AC21 asserts:**

- a `decision.applied` naming the saved decision and the resolver's ask;
- the resolver's own note that it answered with that decision;
- the ask does not show in the inbox as open.

**AC22 asserts that, while `extension.install` of provider 2.0.0 waits:**

- one `ask.created` exists, keyed `sha256(canonicalize({update, version, users}))`, with the question
  `Install t3673/provider 2.0.0? …`;
- there is no `extensions/t3673/provider/2.0.0-*` folder;
- `installed.json` still holds 1.0.0.

After `approve`, the install answers `installed` 2.0.0.

## Platforms

Nothing here is macOS-only. The views tests that need Metal on the reference Mac are left out (AC4's reading), not
skipped.

#1334's rollback files have needed a Linux machine with a systemd user unit or the Mac sandbox's launchd stand-in, as
their own README and lane say. The hub scene needs a platform sandbox that runs a package's conformance: Seatbelt on
macOS, or the Linux sandbox.

## What this suite does not prove

- **AC1:** "or prints only findings that have their own open issue" is not read. It would need GitHub. The test asks for
  no finding at all.
- **AC4:** the parts of #3016's suite left out above.
- **AC10:** depends on the pinned releases being reachable (network or cache). On the drafting Mac the check exits 1 at
  the base.
- **AC15:** only that a landing is named in the evidence, not that it is the right one.
- **The hub scene was never run while drafting** (no hubs on the drafting Mac). Its untried assumptions:
  - Node's fetch trusts `NODE_EXTRA_CA_CERTS`;
  - the hub starts on a ledger the test opened first;
  - the hub ticks schedules each second;
  - conformance runs the five packages in the platform sandbox.

  A setup step that fails throws an error rather than failing an assertion, and is shown as such.
- **Not run while drafting:** the cargo files (AC1–AC4, AC14, AC16), job-session-close (AC13), the 313 suite and
  events-rollback.
- **Twins checked while drafting:** each twin's `find` was checked to match its file exactly once at the base.
  - These were applied and their tests seen to fail at their assertions: `closure-table-drift`,
    `rpc-preview-untracked`, `second-reader`, `guard-forgets-events-read`, `unmarked-hunk-passes`, `landing-unnamed`,
    `lint-lists-3016`.
  - `numbers-whole-only` fails events.test.ts 5 of 42, and `integer-unbounded` fails contracts.test.ts 1 of 48.
  - The TypeScript twins type-check under their packages' `tsc --noEmit`.
