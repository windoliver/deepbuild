# Blind redraft of #3481 AC1's test, with #2958 among its inputs

Second blind redraft of #3481 AC1's test, by the owner's decision of 2026-11-29 given through the top coordinator (morning list item 1: "#3481's AC1 is redrafted blind once with #2958 in its inputs"). Written from issue #3481, issue #2958, the design sections they link, AGENTS.md and base 6b28edcac, by a job that saw no implementation of either issue and no other draft of this test. The implementing agent does not edit these files; a dispute goes to the owner.

## The criterion

`#3481.e99bba39`, #3481's first checkbox:

> Against a real hub (`deep hub run`) with an app home whose `control.token` differs from the hub's, `deep-app --hub-check` exits non-zero, prints no `hub ok`, and names the `credential` refusal in its output. On the merge base it exits 0 with `hub ok`.

The ID is `scripts/proof-change.mjs`'s `criterionId`: the first 8 hex of the SHA-256 of the checkbox text, trimmed, with
runs of whitespace folded to one space.

## Files

| File | What it is |
|---|---|
| `hub-check.test.ts` | the one test, titled with the criterion's ID |
| `lane.json` | the suite runs alone: it builds deep-app with cargo when no `DEEP_BIN_DIR` is given and starts a real hub |
| `tsconfig.json` | the type check, as tests/acceptance/993's |

## What was read

- `.blind/issue-3481.md`, `.blind/issue-2958.md`, and the design sections they link (`.blind/design-3481.md`: Socket
  roles and contract versions; `.blind/design-2958.md`: that and One hub per user, a tiny hook client, and extensions
  in-process). The design says the control token is "random, new each launch".
- AGENTS.md (Proof).
- At the base: `crates/deep-app/src/hub.rs` (`root`, `address`, `HubClient::app`, `hello_app`),
  `crates/deep-app/src/main.rs` (the `--hub-check` mode), `packages/hub/test/hub.ts` (`withHub`),
  `packages/hub/src/server.ts` (the hello: an app hello whose token isn't the one held in memory is refused with code
  `credential` at `/token`; `writeToken` writes `control.token` once at launch), `packages/hub/src/paths.ts`
  (`controlToken`, the CLI's rule from #1885 that #2958 brings to the app), tests/acceptance/41/app (format, how it
  builds deep-app), tests/acceptance/993 (format, tsconfig), tests/acceptance/3612 (`DEEP_BIN_DIR`), `scripts/lease`,
  `scripts/lanes-lists.mjs` and `scripts/alone-lint.mjs` (the lane file's shape), `scripts/proof-change.mjs` (the ID).

## Setup and choices

1. **A real hub.** `withHub` from packages/hub/test/hub.ts, the helper #3481's context names: `deep hub run` from the
   built CLI on a fresh temp HOME, so the hub's root is that home's `~/.deepbuild`, the installed root, and its socket
   is `~/.deepbuild/hub.sock`. No `config.json` is written, so the app's address is that socket.
2. **The mismatch is a token file the hub no longer holds.** The hub keeps the token it wrote at launch in memory and
   never reads the file again. After it starts, the test first checks that the hub accepts an `app` hello with the
   token it wrote (else `BLOCKED`: the setup would not isolate the mismatch), then overwrites the home's
   `~/.deepbuild/control.token` with a different random token of the same shape. The app home's `control.token` now
   differs from the hub's: the case of a token left by an earlier launch, which the hub's own refusal names.
3. **Why this way and not a hub in a second root.** #2958 holds on the same program: the app presents the token that
   belongs to the hub's address, the one beside the socket, else the installed root's. A hub run with `--root` in
   another folder, reached through `hub.address`, writes its own token beside its socket, so under #2958 the app would
   present the right token and there would be no mismatch to test. Here the socket's folder and the installed root are
   the same folder, so the app reads the changed file under either rule (the base's "always the installed root" or
   #2958's "beside the socket, else the installed root"). The mismatch does not depend on which rule the program uses.
4. **What is asserted**, on `deep-app --hub-check` run with `HOME` set to the hub's home:
   - it exits within 120 s, with an exit code that is not 0 (a kill or a timeout is a failure, not an exit);
   - neither stdout nor stderr contains `hub ok` (case-insensitive);
   - stdout and stderr together name the refusal: the word `credential`. The criterion names the refusal by that code
     only, so the test does not pin where it is printed or its wording.
5. **Binaries.** deep-app comes from `DEEP_BIN_DIR` when the proof run supplies it, else it is built with
   `scripts/lease cargo build --locked -q -p deep-app --bin deep-app` into this checkout's `target/` (as #41's app suite
   builds it). The hub is the built CLI at `packages/cli/dist/main.js`; without it the test is `BLOCKED`. No platform
   gate: nothing in the criterion is macOS-only.
6. Only AC1 is drafted; AC2 (the hub's own token still reads `hub ok`) is not part of this job.

## How to run

With Node 24 on `PATH`, cargo on `PATH` and the workspaces built:

```sh
npm run build --workspaces
npx vitest run --root tests/acceptance/3481-redraft-2958
node node_modules/typescript/bin/tsc -p tests/acceptance/3481-redraft-2958/tsconfig.json
```

## Expected at the base (6b28edcac)

The criterion's own expectation is about #3481's merge base: there `--hub-check` printed `hub ok` and exited 0 on a
refused hello. Base 6b28edcac is not that merge base: its `crates/deep-app/src/main.rs` already has a `--hub-check` arm
for a hello the hub refused, which prints `deep-app: the hub at ... refused the app's hello: credential at /token: ...`
to stderr and exits 1 before any `hub ok`. So at 6b28edcac this test is expected to **pass**, and its purpose there is
to show that a program meeting #2958 too still fails the check when the token the app presents is not the hub's. On a
tree from before #3481's fix it is expected to fail on the exit-code assertion, with `hub ok: contract 1.0` on stdout.
This draft was not run (no build was allowed for this job), and its type check could not be run either: no TypeScript
compiler was reachable from the sealed workspace; `node --check` parsed the file.
