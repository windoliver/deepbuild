# #2359's dependency tests, redrafted blind for #3502: `rsa` on any path through `gpui-shell`

Redrafted blind at base `84146ee88` (origin/main). The first draft, `../2359/dependencies.test.mjs`, finds `rsa` on a
path it spells crate by crate, through `llrt_crypto`. Later releases of the toolkit, gpui-kit, have no such crate, so
it fails on them whatever release of `rsa` the lock holds. This file judges the same criterion with the same assertions
and the same planted copies, and finds `rsa` on any path from `deep-app` or `deep-panel-host` through `gpui-shell`.
The first draft is left as it is; this file takes its place in the lanes once the swap under Registration is made.

Run, from the repo's root, under Node 24 with `cargo` on PATH:

```sh
node --test tests/acceptance/2359-redraft-3502/dependencies.test.mjs
```

Node built-ins only; eight tests, under 2 s at the base. Nothing reads the network and no test writes a file: Cargo
runs locked and offline and must leave `Cargo.lock` byte for byte as it was. The `.mjs` file holds no comments (a new
redraft folder's ceiling is 0), so what the first draft's said is here.

| AC | ID | Tests |
|---|---|---|
| AC1 | `#2359.74e0b9bf` | Seven, the first draft's names: `locked <crate> on its affected path` and `planted <crate>@<old> fails with crate/advisory diagnostics` for `rsa`, `quick-xml` and `rkyv`, and `Cargo resolves offline and locked, with fixed versions on the resolved paths` |
| AC3 | `#2359.4f887837` | One, carried unchanged: `(suppression-config portion only): no stale ignores or RSA workaround` |

Both IDs were checked as `scripts/proof-change.mjs`'s `criterionId` computes them, from the issue's text as the brief
gives it.

## What was read

- **The brief's inputs**: issue #2359 as GitHub returns it today; the upstream facts; the two manifests they name,
  `gpui-shell` 0.11.0's and the registry's `quickjs-jit-stdlib` 0.14.1's.
- **The rules and the design**: `AGENTS.md`, `GLOSSARY.md`, `docs/adr/0001-code-carries-no-comments.md`, and in
  `docs/technical-design.md` Dogfooding and the two sections #2359 links (How it installs; Threats, and what stops each
  one), which say nothing of this path.
- **The first draft**, `../2359/`: its README, `dependencies.test.mjs` and `BASE-FAILURE.txt`.
- **The base**: `Cargo.lock`, `Cargo.toml`, `.cargo/config.toml`, `reports/2359.md`, and the rows of
  `vendor/gpui-pre-apple/upstream/README.md` that name the first draft's tests.
- **House shape and lanes**: `../2660-redraft-3447/`, `../1551/LABEL-REDRAFT.md`, `../1688-redraft-ac1/`,
  `../1352-redraft-3413/`, `../1113-redraft-3549/REDRAFT.md`, and the `lane.json` of `../1113-redraft-3296/` and
  `../3625-redraft-ac1/`; `scripts/lanes-lists.mjs` (`redrafted`, `byHand`, lane files), `scripts/lanes.mjs`,
  `scripts/proof-runs.mjs` and `scripts/affected.mjs` (what `byHand` does), `scripts/proof-change.mjs`,
  `scripts/design-section.mjs`, `scripts/comment-ratchet.mjs`, `scripts/comment-source.mjs`,
  `scripts/wait-ratchet.mjs`, `scripts/alone-lint.mjs`, `scripts/repo-rules.mjs` and `scripts/vendor-rebase.mjs` (how a
  row's test is read).

Not read: any other worktree, branch, ref, pull request or session; GitHub; the web; any work that implements #3502;
and #3502's own text, which was not among the inputs.

## Old test, new test, criterion

| | |
|---|---|
| Old test | `../2359/dependencies.test.mjs`: finds `rsa` on `deep-app` or `deep-panel-host` → `gpui-shell` → `quickjs-jit-stdlib` → `llrt_crypto` → `rsa`, each crate named |
| New test | `dependencies.test.mjs`: finds every `rsa` that `deep-app` or `deep-panel-host` reaches through `gpui-shell`, whatever crates lie between |
| Criterion | `#2359.74e0b9bf` (AC1), unchanged: "Locked Cargo resolution succeeds offline with RSA at least 0.10.0, quick-xml's citation path at least 0.41.0, and rkyv's MiTeX path at least 0.8.17. A planted copy retaining each affected version fails, naming that crate and advisory." |
| Wrong program | The criterion's own: a planted copy retaining an affected version. In the file, the three planted tests. In `BASE-RUN.txt`, a lock whose `rsa` is a release candidate, on the base's shape (run 5) and on the later toolkit's (run 4) |
| Run | `node --test tests/acceptance/2359-redraft-3502/dependencies.test.mjs` |

## The dispute

The first draft's `rsa` rule names four crates after each root: `via: ['gpui-shell', 'quickjs-jit-stdlib',
'llrt_crypto', 'rsa']`. That is the chain #2359's table gives for the toolkit of its day, gpui-kit 0.8.0, and the
base's lock still has it. By the brief's upstream facts, from gpui-kit 0.8.1 on `gpui-shell` takes
`quickjs-jit-stdlib` from the registry, and that crate holds its own copy of the crypto module and depends on `rsa`
itself; the two manifests agree, and neither names an `llrt_*` crate. A graph resolved on such a release has no
`llrt_crypto`, and its path is `gpui-shell -> quickjs-jit-stdlib -> rsa`. The first draft finds no path there and
fails, whatever release of `rsa` the lock holds. The criterion's text names no path for RSA.

Reproduced here with no implementation (`BASE-RUN.txt`, runs 3 and 4): the base's own graph with the `llrt_crypto`
entry dropped and `quickjs-jit-stdlib` linked to `rsa`, planted in memory. The first draft fails five of its eight
tests on it, with final `rsa` and with a release candidate alike, on these two messages:

```
rsa: RUSTSEC-2023-0071: missing affected path deep-app -> gpui-shell -> quickjs-jit-stdlib -> llrt_crypto -> rsa
cannot plant rsa: RUSTSEC-2023-0071 without its actual affected path
```

The five are the `rsa` test, all three planted tests, since each walks every rule's path before it plants, and the
Cargo test, which judges every rule on Cargo's graph. The brief names the two `rsa` tests; the other three fail for the
same missing crate.

The first draft's README foresaw it: "If an upstream update removes one of these named paths entirely, a blind redraft
is needed to judge that different remediation; absence is not automatically proof."

## The decision

Only the `rsa` rule's path changes, to `via: ['gpui-shell', 'rsa']`. The rule keeps its two roots and names
`gpui-shell` and `rsa`, with no crate between them. `paths` is the first draft's: it matches the named crates in order,
lets any crates lie between two of them, and visits every copy of a crate. So the rule now finds every `rsa` that
`deep-app` or `deep-panel-host` reaches through `gpui-shell`: through `quickjs-jit-stdlib` and `llrt_crypto` on the
base, through `quickjs-jit-stdlib` alone on the later toolkit. Each copy found is judged as before: at least 0.10.0,
with a release candidate of 0.10.0 below it, and a copy below it fails naming `rsa`, `RUSTSEC-2023-0071`, its release
and its route.

Why `gpui-shell` and the roots stay. Both graphs have them, #2359's chain starts at `gpui-shell`, and they keep a
missing path a failure: a tree where a root reaches no `rsa` through `gpui-shell` fails with "missing affected path"
(runs 6 and 7), never passes. So a change that takes `rsa` out of the panel runtime altogether still fails
here, as it does in the first draft, whose README says absence is not automatically proof.

Why `quickjs-jit-stdlib` goes, though both graphs have it:

- The criterion names no path for RSA. It says "RSA at least 0.10.0", where it says "quick-xml's citation path" and
  "rkyv's MiTeX path" for the other two. The chain is in #2359's table, as what held `rsa` back then.
- A crate named between would let a release candidate pass on any other branch under `gpui-shell`. With none named, a
  release candidate anywhere on a path from the roots through `gpui-shell` fails (run 8).
- The crypto module has changed crates once. A name between fails the test at the next such move, for a crate's name
  and not for a release of `rsa`.

## The exact differences from the first draft

`diff ../2359/dependencies.test.mjs dependencies.test.mjs` shows them all: one changed line of code, and the first
draft's comments, which are gone.

1. **The `rsa` rule's path** (line 15 there, 14 here): `via: ['gpui-shell', 'quickjs-jit-stdlib', 'llrt_crypto',
   'rsa']` becomes `via: ['gpui-shell', 'rsa']`.
2. **No comments.** The first draft's 13 comment lines are gone: 12 whole lines, and the comment that ended the line
   `return !actual[4];`. The next section says what they said.

Everything else is the first draft's, token for token: the other two rules, each rule's roots, old version, fixed
release and advisories, the helpers, the eight tests' names and order, every assertion and message, the planted copies
with their disconnected decoy, the Cargo command with its environment and its 60 s limit, and the AC3 test. With the
comments stripped from the first draft and the empty lines from both, the two files differ in that one line:

```
$ diff <(sed -E 's,[[:space:]]*//.*$,,' tests/acceptance/2359/dependencies.test.mjs | sed '/^$/d') \
       <(sed '/^$/d' tests/acceptance/2359-redraft-3502/dependencies.test.mjs)
13c13
<     roots: ['deep-app', 'deep-panel-host'], via: ['gpui-shell', 'quickjs-jit-stdlib', 'llrt_crypto', 'rsa'] },
---
>     roots: ['deep-app', 'deep-panel-host'], via: ['gpui-shell', 'rsa'] },
```

What that line changes in what the tests judge and print:

- On the base's lock, nothing: the routes found and every line printed are the first draft's (run 1). The same holds
  with its `rsa` set back to a release candidate (run 5).
- On a graph with no `llrt_crypto`, the first draft fails with "missing affected path"; this file judges the `rsa` it
  finds by its release (runs 3 and 4).
- Where no path exists, the message names the shorter path, `rsa: RUSTSEC-2023-0071: missing affected path deep-app ->
  gpui-shell -> rsa` (run 6). The message's wording is unchanged.
- One case is stricter. A second copy of `rsa` under `gpui-shell` but not under `llrt_crypto` is not read by the first
  draft; this file reads it and fails it when it is below 0.10.0 (run 9).

Not carried from the first draft's folder: its `README.md`, which stays the place for what AC2, AC3's advisory lane and
AC4 take, and its `BASE-FAILURE.txt`, its run at `1c4d1f0e`. `BASE-RUN.txt` here is the run at this base.

## What the first draft's comments said

- The file reads the public `Cargo.lock` and Cargo's own resolver, not an implementation's API and not #2298's
  advisory scanner.
- `lockGraph` reads only the `[[package]]` entries Cargo writes, not TOML at large; the Cargo test checks the whole
  lock, the manifests and the features on its own. A crate's id in a graph is its index, so copies from different
  sources stay apart.
- `metadataGraph` leaves out edges that are dev-only: they make no shipped path. Build edges count, as for MiTeX's
  `mitex-spec`.
- `paths` matches a rule's named crates in order and lets others lie between (Typst, then hayagriva, then
  citationberg). It visits every copy of a crate, not the first or the newest. Starting at `deep-typeset` it covers the
  direct `mitex-spec-gen` branch as well as the parser's.
- `atLeast`: `0.10.0-rc.18` is not `0.10.0`, and build metadata does not change which release is the later.
- The planted tests work on copies of the real lock graph in memory, never on a claim that Cargo resolves them. Each
  first sets every rule's affected copies to their fixed releases, the control that must pass, then sets only its own
  rule's back to the old version. A copy at the fixed release that nothing links to is added, and must not hide the old
  one.
- The AC3 test reads the conventional Cargo audit and deny files only, and finding none is not an advisory-lane PASS.
  A comment in such a file may tell of an old ignore; an advisory ID outside a comment may not stand.

## The AC3 test: carried, not redrafted

The file's last test, `AC3 #2359.4f887837 (suppression-config portion only): no stale ignores or RSA workaround`, reads
no path and needs no change. It is carried as it stands, name and assertions, because the swap is by file: once the
first draft's file is named in `redrafted` it runs by hand only, so a test left only there would drop out of the lanes.
`../1113-redraft-3549/` and `../1688-redraft-ac1/` carry theirs for the same reason.

So seven of the eight names carry `AC1 #2359.74e0b9bf`, and this one carries the ID of the criterion it proves,
`#2359.4f887837`. The brief for this redraft says every test's name carries AC1's ID. Giving this test AC1's would file
a check of AC3 under AC1, and leaving the test out would take AC3's only test out of the lanes, so it keeps its name.

Its last line points here for what it leaves out. It covers AC3's suppression files only: `.cargo/audit.toml`,
`.cargo/deny.toml`, `audit.toml`, `deny.toml`, `.deny.toml` and `.config/deny.toml`, none of which the base has, so at
the base it reads nothing and says so. #2298's advisory result is not covered; `../2359/README.md` says what that takes.

## How it was proved

`BASE-RUN.txt` holds every run, made at the base on macOS with Node 24.22.2 and cargo 1.99.1. The base's lock holds
`rsa` 0.10.0, so the file passes there: 8 of 8, printing the first draft's lines (run 1). The other shapes are planted
in memory from the base's own graph, in what the tests read: the lock's text, and the JSON `cargo metadata` prints.
No run read a made-up `Cargo.lock` from disk, and neither test file was changed. The preload that plants them is kept
in the brief's scratch folder, outside the repository; `BASE-RUN.txt` says what it does and gives its SHA-256. The
first draft ran on every plant too.

| Run | What the tests read | This file | First draft |
|---|---|---|---|
| 1 | The base's lock and Cargo's resolution of the checkout | 8 pass | 8 pass, the same lines |
| 2 | The same through the plant's preload, nothing planted | 8 pass, the same lines | 8 pass |
| 3 | Later shape: no `llrt_crypto`, `quickjs-jit-stdlib` links to `rsa` 0.10.0 | 8 pass | 5 fail, missing affected path |
| 4 | Later shape with `rsa` 0.10.0-rc.19 | 2 fail, naming `rsa`, `RUSTSEC-2023-0071`, the release and the route | 5 fail, the lines of run 3 |
| 5 | The base's shape with `rsa` 0.10.0-rc.18 | 2 fail, naming them | 2 fail, the same lines |
| 6 | No `llrt_crypto`, and nothing links to `rsa` | 5 fail, missing affected path | 5 fail |
| 7 | Run 6, and both roots link to `rsa` 0.10.0 themselves | 5 fail, missing affected path | 5 fail |
| 8 | Run 3, and `tungstenite` links to a second `rsa`, 0.10.0-rc.19 | 2 fail, naming the second copy | 5 fail |
| 9 | The base's shape, and `tungstenite` links to a second `rsa`, 0.10.0-rc.19 | 2 fail, naming the second copy | 8 pass |
| 10 | The base's shape, and `deep-app` itself links to a second `rsa`, 0.10.0-rc.19 | 8 pass | 8 pass |

The two tests that fail on a release candidate are the `rsa` test and the Cargo test. The planted tests still pass
there, since each sets every affected copy to its fixed release before it plants. Where five fail, they are those two
and the three planted tests, which have no path to plant on.

A redraft never loosens. Runs 4, 5, 8 and 9: a release candidate anywhere on a path from the roots through
`gpui-shell` fails, naming the crate and the advisory. Runs 6 and 7: a tree with no path from the roots through
`gpui-shell` to `rsa` fails as a missing affected path, even where both roots reach a final `rsa` another way. No run
has this file pass a test the first draft fails for a release. What it passes and the first draft fails, in runs 3, 4
and 8, the first draft fails for the missing `llrt_crypto` alone.

## Registration

No file outside this folder was edited. The swap is the lane lists' usual pair for a redraft, in
`scripts/lanes-lists.mjs`:

```js
redrafted['tests/acceptance/2359/dependencies.test.mjs'] = 'tests/acceptance/2359-redraft-3502/';
byHand.push('tests/acceptance/2359/dependencies.test.mjs');
```

The first draft then runs by hand only: `scripts/affected.mjs` skips a `byHand` file and `scripts/proof-runs.mjs` says
of one that it "proves nothing". This file's tests carry `#2359.74e0b9bf` and `#2359.4f887837` in its place. The
folder has no `lane.json`: the file runs as the first draft does, not alone, timed or slow.

One more file names the first draft's tests by path. Two rows of `vendor/gpui-pre-apple/upstream/README.md`, for
`vendor/llrt_crypto` and `vendor/mitex-spec`, give `tests/acceptance/2359/dependencies.test.mjs › AC1 #2359.74e0b9bf:
locked rsa on its affected path` and `… locked rkyv on its affected path` as their tests. The names are unchanged here,
so such a row moves by its path alone. Whether it moves is the implementer's to settle, not this job's.

## What a reviewer may revisit

- **Stricter in one case (run 9).** The first draft reads only the `rsa` under `llrt_crypto`; this file reads every
  `rsa` under `gpui-shell`. The base's lock holds one `rsa`, so nothing at the base turns on it.
- **An `rsa` off `gpui-shell` is still not judged (run 10).** The criterion says "RSA at least 0.10.0" with no path.
  The first draft judges the affected path only, "not the maximum version of a crate anywhere in the lock" in its
  README's words, and this file keeps that limit: a release candidate that no path through `gpui-shell` reaches passes
  both.
- **Each planted test needs every rule's path.** That is the first draft's control, kept: with no `rsa` path all three
  planted tests fail, not `rsa`'s alone.
- **The plants keep the base's releases** of `gpui-shell` (0.8.0) and `quickjs-jit-stdlib` (0.12.7); no test reads
  them. Their release candidate is 0.10.0-rc.19, the one `quickjs-jit-stdlib` 0.14.1's manifest names; the file's own
  planted copy stays the issue's 0.10.0-rc.18.
- **`<home>` in the Cargo test's failure message.** `AGENTS.md` writes a home folder as `~`. The first draft's message
  writes `<home>`, which leaves no home path either, and a first draft's message is kept.

## Not shown

- That Cargo resolves a tree on the later toolkit, offline and locked, with final `rsa`. No such tree is among the
  inputs. The plants show what the tests say of a graph of that shape; under them the Cargo test still runs Cargo on
  the base's tree and reads its output with the plant applied.
- This file on the work for #3502, which this job never saw. That is the owner's run. One thing the inputs say of it:
  the registry's `quickjs-jit-stdlib` 0.14.1 names `rsa = "0.10.0-rc.19"` with the `sha2` feature that final `rsa`
  removed. A lock that holds a release candidate for that reason fails here as run 4 does, for the release and not for
  the path.
- `scripts/comment-ratchet.mjs` on the file. The checkout has no `node_modules`, and both it and
  `node scripts/affected.mjs` stop at `Cannot find package 'typescript'`; nothing was installed. The file holds neither
  `//` nor `/*` anywhere, which is the first thing `scripts/comment-source.mjs` looks for before it calls a file free
  of comments. `node scripts/repo-rules.mjs` ran with this folder in place and names nothing in it.
