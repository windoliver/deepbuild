# Blind redraft of #1338's AC1 and AC5 control reads, after #2018's session names

AC1 `#1338.0fcd9247` (`revoke.test.ts`) and AC5 `#1338.4e201b52` (`proof.test.ts`). A fresh run of the blind
acceptance-test job (AGENTS.md, Proof; design, Dogfooding) at base `307789637` ("Merge pull request #4555 …"). It
never saw an implementation diff. It edits no file outside this folder; `../1338/helpers.ts` is imported as it is.

## The dispute

Both frozen cases fail at base on their control step, before what they test. Each checks that bob's `deep status`
(`SURFACE.read`, which `../1338/helpers.ts` and `../1338/README.md` describe as listing "each session by the first 8
characters of its ID") contains the first 8 characters of maya's session ID. At base it prints:

```
Working:
shop
  Claude Code  claude-code  working · at work, 0s
1 session
0 asks need you
```

So bob does read maya's session in acme/shop over the network, exit 0. The listing just doesn't print its ID any more.

## The evidence

- Issue #2018 (closed), Scope: "Each session has one name on every surface (the sidebar, its page, its notifications,
  the canvas outline and `deep status`): the name you gave it, else its task's title, else the agent's own session
  title, else the first line of its first prompt cut to 60 characters; its ID shows only to tell apart two rows that
  would otherwise read the same". Its fourth criterion checks `deep status` for that name.
- `git log -S"its ID shows only in a name" -- packages/hub/src/list.ts` gives `a33cc6b28` (2026-11-10), "One reading of a
  session: its state, its why and its name on every surface (#2018)". `distinctTitles` in `packages/hub/src/rows.ts`
  comes from the same commit. The frozen suite was written at `dd83ac2f` (2026-11-08), before it.
- `packages/hub/src/list.ts` `listText`: each session line is `  ${r.title}  ${agent}  …`. The title is the session's one
  name, with ` · <short ID>` only when two rows would otherwise read the same. maya's session has no name, task or
  agent title, so its title is its first prompt, "run the tests" (#16's payload), once its row has caught up with that
  prompt, and its agent's name, "Claude Code", before then. Both appear in the runs in `BASE-FAILURE.txt`.
- The design, States people see: `deep status` reads the hub's one row shape (`id`, `address`, `title`, `entry`, `word`,
  `why`, …), and "`--json` on `deep status` and `deep inbox` prints the rows". The row carries the session's full ID
  in `id`, `address` and `session`.

The hypothesis holds: #2018 changed `deep status` to print each session by its name, not its ID.

**The stderr** ("deep hub start: a temp home gets no login service: … run a dev hub there with deep hub start --root
<folder>", then "deep setup: the hub didn't start through its login service"). This comes from the first `deep` command
setting a home up (`packages/cli/src/main.ts` `setUp`, `packages/hub/src/setup.ts` `setUpFirst`). bob's and carol's
homes have no `setup-finished.json`, so their first `deep status` runs setup's steps. Setup won't install a login
service in a home under a temp folder (`packages/hub/src/service.ts`). It writes its line and returns 0, and the command
goes on to read the joined project's hub over the network (`list.ts`, `joinedFor` / `remoteCall`). It doesn't change
either result: the base reads exit 0 with maya's session, and the refusals exit nonzero. So it doesn't matter here.
It's noise from the stand-in machines, which are fresh homes.

## What changed

Only the control read, in both cases. bob's read is now `deep status --json` (`SURFACE.read` plus `--json`, the design's
"prints the rows"). It must exit 0, and exactly one of its rows must name maya's full session ID (`helpers.ts`,
`rowsNaming`). Everything else is the frozen case's, step for step: the world and machines (`world`, `joined`,
`mayaWorks`), the link-carried check, the no-credential clients, `revoke` and the 5 s wait, `copyWithoutKeys`, the
nonzero exits, the 8-character prefix that must be absent from the refused reads' stdout, and `SURFACE.proof` on the
refusal. The titles and AC tags are unchanged. After revocation and on carol's machine the read also uses `--json`, so
one surface is read throughout. A refused read prints no rows, so the prefix check reads the same way it did.

Not taken: reading the session by its printed title. That title is "Claude Code" or "run the tests", depending on
timing, and neither names maya's session: a read that listed any other Claude Code session would pass. Also not taken: a raw
`sessions.read`/`status.read` over bob's credential, which would mean reimplementing the client's key-bound TLS dial in
the test.

## Wrong programs

`packages/hub/src/plant.ts` lists only `listen-without-members` for #1338, which AC4 uses. No plant touches revocation or
the proof. So this folder brings two planted twins as `lines.json` (`twins.json`), recorded in `BASE-FAILURE.txt`:

| ID | Test | Twin | Where it fails |
|---|---|---|---|
| `#1338.0fcd9247` AC1 | `revoke.test.ts` | `revoke-keeps-credential`: `People.revoke` drops the person's invites, keeps their credentials | "5 s after bob's credential was revoked his read still lists maya's session …" |
| `#1338.4e201b52` AC5 | `proof.test.ts` | `proof-unchecked`: a network hello's credential counts if bound to any key, whatever key the TLS handshake proved | "bob's credential, copied without his key, read the project …" |

## How to run

macOS (lsof), Node 24, after `npm ci`, `npm run build --workspaces` and a built `target/debug/deep-hook`:

```sh
NO_COLOR=1 scripts/lease node node_modules/vitest/vitest.mjs run --no-file-parallelism --testTimeout=600000 tests/acceptance/1338-redraft-2018
node node_modules/typescript/bin/tsc -p tests/acceptance/1338-redraft-2018/tsconfig.json
```

The world is `../1338`'s (its README, The world): homes under `/tmp/dh1338-*`, a TCP link on 127.0.0.1, processes
stopped by PID. `lane.json` runs the folder alone, as `3396-redraft-shared` (also on `../1338/helpers.ts`) does: each
file starts a hub with a network listener and its own link.

## Verified, and not

- `tsc -p tests/acceptance/1338-redraft-2018/tsconfig.json`: no errors.
- At base: the frozen cases fail on the control (section 1 of `BASE-FAILURE.txt`), and this redraft's 2 tests pass
  (section 2).
- Each twin, laid by hand on a copy of the base with `packages/hub` rebuilt, fails its test at the named assertion
  (sections 3 and 4). Not run through `scripts/proof-runs.mjs`.
- `revoke-keeps-credential` was re-pointed for #4469's `packages/hub/src/people.ts`, which keeps people in SQLite. Its
  `lines.json` now finds the change's one `return this.change(…)` line in `People.revoke`, the one that deletes from
  `people` and from `invites`, and keeps only the `invites` delete. That is the same wrong program: credentials kept,
  invites dropped. The planted run in section 3 was made at base, with the earlier lines against base's JSON-file
  `People.revoke`. The new lines don't match base and haven't been run on the change.
- Not run: `../1338`'s other files, and the other job's `tests/acceptance/65/`.
