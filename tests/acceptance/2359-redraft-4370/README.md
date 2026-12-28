# #2359's dependency tests, redrafted blind for #4370: each rule read from the workspace that holds its root

Redrafted blind at base `39ad482f9`. The active draft, `../2359-redraft-3502/dependencies.test.mjs`, reads the root
`Cargo.lock` and runs `cargo metadata` at the repo's root. Issue #4370 moves `crates/deep-typeset` out of the root
workspace into one of its own, with its own `Cargo.lock`. After that move the root lock holds no `deep-typeset`, so the
`quick-xml` and `rkyv` rules, whose root is `deep-typeset`, fail with "missing affected path", whatever release of
either crate the typeset lock holds. This file judges the same criterion with the same assertions and the same planted
copies, and reads each rule from the workspace that holds its root. The 3502 redraft is left as it is; this file takes
its place in the lanes once the swap under Registration is made.

Run, from the repo's root, under Node 24 with `cargo` on PATH:

```sh
node --test tests/acceptance/2359-redraft-4370/dependencies.test.mjs
```

Node built-ins only; eight tests, under 3 s at the base and on the moved tree. Nothing reads the network and no test
writes a file: Cargo runs locked and offline in each workspace it reads and must leave that workspace's `Cargo.lock`
byte for byte as it was. The `.mjs` file holds no comments (a new redraft folder's ceiling is 0).

| AC | ID | Tests |
|---|---|---|
| AC1 | `#2359.74e0b9bf` | Seven, the first draft's names: `locked <crate> on its affected path` and `planted <crate>@<old> fails with crate/advisory diagnostics` for `rsa`, `quick-xml` and `rkyv`, and `Cargo resolves offline and locked, with fixed versions on the resolved paths` |
| AC3 | `#2359.4f887837` | One, carried unchanged: `(suppression-config portion only): no stale ignores or RSA workaround` |

## What was read

- **The brief's inputs**: issue #4370 and issue #2359 as GitHub returns them today.
- **The rules and the design**: `AGENTS.md`, and in `docs/technical-design.md` Dogfooding.
- **The drafts**: `../2359/README.md`, and `../2359-redraft-3502/`: its README, `dependencies.test.mjs` and
  `BASE-RUN.txt`.
- **The base**: `Cargo.toml`, `Cargo.lock`, `.cargo/config.toml`, `crates/deep-typeset/Cargo.toml`, and the lines of
  `scripts/lanes-lists.mjs` that register the 3502 redraft and other redrafts of redrafts.

Not read: any other worktree, branch, ref, pull request or session; the web; any work that implements #4370.

## Old test, new test, criterion

| | |
|---|---|
| Old test | `../2359-redraft-3502/dependencies.test.mjs`: reads every rule from the root `Cargo.lock` and the root's `cargo metadata` |
| New test | `dependencies.test.mjs`: reads `rsa` from the root workspace, and `quick-xml` and `rkyv` from `crates/deep-typeset`'s when `crates/deep-typeset/Cargo.lock` exists, the root's otherwise |
| Criterion | `#2359.74e0b9bf` (AC1), unchanged: "Locked Cargo resolution succeeds offline with RSA at least 0.10.0, quick-xml's citation path at least 0.41.0, and rkyv's MiTeX path at least 0.8.17. A planted copy retaining each affected version fails, naming that crate and advisory." |
| Wrong program | The criterion's own: a planted copy retaining an affected version. In the file, the three planted tests. In `BASE-RUN.txt`, quick-xml 0.38.4 and rkyv 0.7.46 planted in the moved tree's typeset lock (runs 4 and 5) |
| Run | `node --test tests/acceptance/2359-redraft-4370/dependencies.test.mjs` |

## The dispute

#4370's scope: "Move `crates/deep-typeset` out of root `Cargo.toml` `members` into its own standalone workspace
(`crates/deep-typeset/Cargo.toml` `[workspace]`) with its own `Cargo.lock`". The criterion speaks of "Locked Cargo
resolution", not of a lockfile at a path. The 3502 redraft names one lockfile, `join(ROOT, 'Cargo.lock')`, and one
resolution, at `cwd: ROOT`. On the moved tree (`BASE-RUN.txt`, run 2) it fails six of eight:

```
quick-xml: RUSTSEC-2026-0194, RUSTSEC-2026-0195: missing affected path deep-typeset -> citationberg -> quick-xml
rkyv: RUSTSEC-2026-0235: missing affected path deep-typeset -> mitex-spec -> rkyv
cannot plant quick-xml: RUSTSEC-2026-0194, RUSTSEC-2026-0195 without its actual affected path
```

The typeset lock on that tree holds the base's `citationberg 0.7.0 -> quick-xml 0.41.0` and
`mitex-spec 0.2.7 -> rkyv 0.8.18`. The failure is where the lockfile lives, not a release.

## The decision

A rule is read from the workspace that holds its root. `rsa`'s roots, `deep-app` and `deep-panel-host`, stay in the
root workspace in #4370's scope, so `rsa` always reads the root. `quick-xml` and `rkyv`, rooted at `deep-typeset`, read
`crates/deep-typeset/Cargo.lock` and run `cargo metadata --manifest-path crates/deep-typeset/Cargo.toml` when that lock
exists, and the root's otherwise. So the file passes at the base, where there is one workspace, and after the move,
where there are two.

Why the switch is the lockfile's presence. The scope names that file as what the move makes. Its absence falls back to
the root, which keeps a missing path a failure: a tree with no typeset lock and no `deep-typeset` in the root fails as
the 3502 redraft does (run 3). A typeset lock that is present but reaches no `quick-xml` or `rkyv` fails "missing
affected path" (run 6). A typeset lock that Cargo would rewrite fails the locked resolution (run 7). Absence is never
proof.

Why each workspace runs its own resolution. The criterion asks for locked resolution offline. Each lock the tests read
is checked by Cargo, locked and offline, and must come back byte for byte. One workspace's resolution says nothing of
the other's lock.

Why the planted tests clean every workspace. The first draft's control sets every rule's affected copies to their
fixed releases before it plants, and fails "cannot plant" when any rule has no path. This file keeps that: each planted
test cleans every workspace's lock with that workspace's rules, then plants only its own rule in its own workspace's
graph, with the same disconnected decoy, and judges that graph by that workspace's rules.

## The exact differences from the 3502 redraft

`diff ../2359-redraft-3502/dependencies.test.mjs dependencies.test.mjs` shows them all:

1. **Where the locks are.** `LOCK` becomes `TYPESET`, the typeset crate's folder; `relative` is imported for the
   message. Three new lines after `RULES`: `workspaceOf(rule)`, `WORKSPACES` (each workspace with the rules read
   there, empty ones dropped) and `readLock(dir)`.
2. **The lock test** reads `readLock(workspaceOf(rule))` in place of the root lock.
3. **The planted tests** clean each workspace's lock with its rules (the same loop and the same "cannot plant"
   assertion, inside `WORKSPACES.map`), plant in the rule's workspace's copy, and pass that workspace's `rules` to
   `problems` and `assertFixed`.
4. **The Cargo test** runs its body once per workspace, adding `--manifest-path <workspace>/Cargo.toml`, `cwd` the
   workspace, and the not-rewritten message naming the lock's path from the repo's root.

Everything else is the 3502 redraft's, token for token: the three rules, their roots, paths, old versions, fixed
releases and advisories; `lockGraph`, `metadataGraph`, `paths`, `atLeast`, `problems`; the eight tests' names and
order; every assertion and message; the planted copies with their disconnected decoy; the Cargo command, environment
and 60 s limit; and the AC3 test.

What it changes in what the tests judge and print:

- At the base, nothing: `crates/deep-typeset/Cargo.lock` does not exist, so one workspace, the root, holds all three
  rules. Every line printed is the 3502 redraft's (run 1).
- On the moved tree, the same lines as at the base, read from two locks and two resolutions (run 2).
- The not-rewritten message names the lock: `locked resolution must not rewrite Cargo.lock` at the root, and
  `... crates/deep-typeset/Cargo.lock` for the typeset workspace.

## The AC3 test: carried, not redrafted

The file's last test, `AC3 #2359.4f887837 (suppression-config portion only): no stale ignores or RSA workaround`, is
carried as it stands, name and assertions, because the swap is by file: once the 3502 redraft's file runs by hand only,
a test left only there would drop out of the lanes. It reads the root's suppression files only. #4370 adds no such
file to `crates/deep-typeset`; one placed there would not be read. That is noted under "What a reviewer may revisit".

## How it was proved

`BASE-RUN.txt` holds every run, made at the base on macOS with Node 24.22.2 and cargo 1.99.1. The moved tree was made
in the brief's scratch folder, outside the repository, from `git archive HEAD`: `"crates/deep-typeset"` removed from
the root's members, an empty `[workspace]` table appended to `crates/deep-typeset/Cargo.toml`, nothing else.
`.cargo/config.toml` and its citationberg and mitex `[patch]` entries are unchanged and apply to both workspaces. The
typeset lock is the root lock copied into `crates/deep-typeset` and pruned by `cargo metadata --offline` there; the root
lock was re-resolved by `cargo metadata --offline` at the root. Both test files were copied into the tree at their
paths. The planted copies (runs 4 to 6) are made in memory by a preload kept in the scratch folder, on the typeset
workspace's reads only, as the 3502 redraft's were.

| Run | Tree | What the tests read | This file | 3502 redraft |
|---|---|---|---|---|
| 1 | base | One workspace, the base's | 8 pass | 8 pass, the same lines |
| 2 | moved | Root for `rsa`; typeset for `quick-xml` and `rkyv` | 8 pass, run 1's lines | 6 fail, missing affected path deep-typeset |
| 3 | moved, no typeset lock | Root for all three | 6 fail, missing affected path | (run 2) |
| 4 | moved | quick-xml 0.38.4 planted on citationberg's edge | 2 fail, naming `quick-xml`, both advisories, the release and the route | |
| 5 | moved | rkyv 0.7.46 planted under mitex-spec | 2 fail, naming `rkyv`, `RUSTSEC-2026-0235`, the release and the route | |
| 6 | moved | Typeset lock present, no path to `quick-xml` or `rkyv` | 6 fail, missing affected path | |
| 7 | moved | Typeset lock a copy of the root's, unpruned | 6 fail, locked resolution refused to rewrite it | |

The two that fail in runs 4 and 5 are the rule's lock test and the Cargo test; the planted tests still pass there,
since each cleans every copy to its fixed release before it plants. Where six fail, they are the quick-xml and rkyv lock
tests, the three planted tests and the Cargo test.

A redraft never loosens. No run has this file pass a test the 3502 redraft fails for a release. What it passes and
the 3502 redraft fails, in run 2, the 3502 redraft fails for the lockfile's place alone.

## Registration

No file outside this folder was edited. The swap moves the 3502 redraft's mapping, in `scripts/lanes-lists.mjs`, where
its pair stands today:

```js
redrafted['tests/acceptance/2359/dependencies.test.mjs'] = 'tests/acceptance/2359-redraft-4370/';
byHand.push('tests/acceptance/2359/dependencies.test.mjs');
redrafted['tests/acceptance/2359-redraft-3502/dependencies.test.mjs'] = 'tests/acceptance/2359-redraft-4370/';
byHand.push('tests/acceptance/2359-redraft-3502/dependencies.test.mjs');
```

The first line replaces the one that points the first draft at `tests/acceptance/2359-redraft-3502/`; the second is the
existing line, unchanged. The last two are new. Both earlier drafts then run by hand only, and this file's tests carry
`#2359.74e0b9bf` and `#2359.4f887837` in their place. The folder has no `lane.json`: the file runs as the drafts before
it do, not alone, timed or slow.

## What a reviewer may revisit

- **The switch is the typeset lock's presence.** A tree that keeps `deep-typeset` in the root's members and also has a
  `crates/deep-typeset/Cargo.lock` is read from that lock and its own resolution. The scope does not make that tree,
  and no run here tried one.
- **`rsa` is read from the root only.** #4370 keeps `deep-app` and `deep-panel-host` in the root workspace.
- **The AC3 test reads the root's suppression files only**, as before. A `deny.toml` or `audit.toml` in
  `crates/deep-typeset` would not be read.
- **`<home>` in the Cargo test's failure message** is the first draft's, kept.

## Not shown

- This file on the work for #4370, which this job never saw. That is the owner's run. The moved tree here is the
  scope's sentence applied with nothing else changed; the work may change more.
- A build in either workspace: no build ran; the tests and this proof use `cargo metadata` only.
- `scripts/comment-ratchet.mjs` and `node scripts/affected.mjs` on the file: not run. The file holds neither `//` nor
  `/*`. `node scripts/repo-rules.mjs` ran with this folder in place, with cargo on PATH, and named nothing in it. It
  printed two `BLOCKED` lines that are this checkout's, not this folder's: `licenses` (no `node_modules`) and
  `physics-build` (no built `deep-physics`, and no build was allowed). Its size note counts this folder's 564 lines;
  most are the run record and the README.
