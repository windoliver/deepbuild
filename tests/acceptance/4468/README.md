# Acceptance tests for #4468: stranded remote tokens, private root-plan outputs, one follower per run

Written first, blind, by a job that saw only issue #4468, the design and base commit `b9f09a6bf`. No implementation
existed. The implementing agent doesn't edit these files (AGENTS.md, Proof). A dispute goes to a blind redraft of this
job (design: Dogfooding).

## What was read

- Issue #4468 as of December 2, 2026 (open, no comments): its three findings, Scope, four acceptance criteria and
  Proof. Epic #4366 was not read.
- The design: `node scripts/design-section.mjs --issue 4468 --all` (Blocks for work on your other machines). AGENTS.md.
- At the base, for surfaces and never for expected values: `packages/hub/src/hosts.ts` (`start`, `READ_BACK`,
  `FOLLOW`, `ROOT_RUN`, `PLANS`, `Hosts.start`, `Hosts.follow`, `hostCommand`), `scripts/proof-change.mjs`
  (`criterionId`). The suites `4430` (format, and the TLC test copied here) and the READMEs of `1942` and `1945` (how
  they reach the Lima VMs).

## Run them

```sh
npm ci
npm run build --workspaces
NO_COLOR=1 JAVA=<a java 11+> TLA2TOOLS=<path to tla2tools.jar> \
  node node_modules/vitest/vitest.mjs run tests/acceptance/4468 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/4468/tsconfig.json
```

Run from the checkout's root with the repo's Node (24.22), with this Mac's Lima VM `deep-ubuntu` running. On this Mac
`JAVA` is `/private/tmp/tla/jdk-21.0.13.1+2-jre/Contents/Home/bin/java` and `TLA2TOOLS` is `/private/tmp/tla/tla2tools.jar`.
The folder takes about 30 s on the base, plus TLC's run. It runs alone by its `lane.json` (shared: the Lima VMs).

- **Needs:** `ssh`, and `deep-ubuntu` reached through `~/.lima/deep-ubuntu/ssh.config` (host `lima-deep-ubuntu`) with
  `flock`, a systemd user manager and passwordless sudo. A VM that can't be reached fails the VM tests with a message
  starting `BLOCKED:`. If no Java runs, or `TLA2TOOLS` names no file, the model test fails with `BLOCKED:`. Neither
  case ever passes.
- **Safety:** nothing runs on this Mac but `ssh` and TLC under `JAVA`. On the VM each test works under a token or run
  name `ac4468<10 hex>` of its own: `~/.deepbuild/runs/<token>/`, the user unit `deep-<token>`, `~/ac4468-<id>/` and
  `/var/lib/deepbuild/plans/<run>/`. After each test it stops and resets only that unit, kills by PID only the
  processes it started (their PIDs are written in `~/ac4468-<id>/`), and removes only those folders. No VM is started
  or stopped. No hub runs.

## The surface, and why

The scripts are module-private constants in `hosts.ts`. Reaching them through a hub would need a real hub, a relay that
cuts the link at the right byte, and a person at `deep host run`'s sudo prompt, as `1942` and `1945` do. Each criterion
here names a script by name (`READ_BACK`, `ROOT_RUN`, `FOLLOW`), so the smallest real surface is the script itself, on
a real Linux host.

`host-scripts.ts` reads `packages/hub/src/hosts.ts` as it is on disk, points its relative imports at their `.ts`
sources, appends one line exporting `start`, `READ_BACK`, `FOLLOW` and `ROOT_RUN`, and imports that copy from a temp
folder. Nothing else of the file changes. `vm.ts` runs a script on the VM as `Hosts.exec` does: `/bin/sh -s -- <args>`
with the script braced on stdin.

## Criteria to tests

Each tag is `#4468.` plus the first 8 hex of the SHA-256 of the criterion's text, trimmed and with white space
collapsed, as `criterionId` computes it from the issue's body.

| Tag | Criterion | File | Test |
|---|---|---|---|
| `#4468.84375163` | Hardened `RemoteHostAndRootPlan.tla` passes with 0 violations | `model.test.ts` | TLC checks formal/tla/RemoteHostAndRootPlan.tla with its .cfg and finds 0 violations of NoStrandedRemoteToken, RootPlanOutputsPrivate, SafeFollowerReconnect |
| `#4468.dac727c4` | An abort right after `mkdir "$d"` recovers via `READ_BACK` | `stranded-token.test.ts` | … reads back through READ_BACK unit inspection as not_started, not unknown |
| `#4468.dac727c4` | | `stranded-token.test.ts` | … leaves its token unstranded: after READ_BACK, a later start of the same token runs its command |
| `#4468.c8d6a044` | `ROOT_RUN` makes the plan folder `0700`, no world-readable bits | `root-plan-private.test.ts` | ROOT_RUN creates /var/lib/deepbuild/plans/<run> with mode 0700 |
| `#4468.c8d6a044` | | `root-plan-private.test.ts` | ROOT_RUN leaves no world-readable bit on the plan folder, its script, stdout, stderr or prints |
| `#4468.127d1994` | Concurrent `FOLLOW` reconnects serialize via `flock`, 1 follower, no negative-PGID kill | `follower-reconnect.test.ts` | two concurrent FOLLOW reconnects serialize and leave exactly 1 active follower, the one the run's folder records |
| `#4468.127d1994` | | `follower-reconnect.test.ts` | a FOLLOW reconnect signals only the follower it replaces, never its process group: a process sharing that follower's PGID lives on |

### Model (`#4468.84375163`)

Copied from `4430`'s `model.test.ts`, with the folder `formal/tla/`. Asserted:

1. `formal/tla/RemoteHostAndRootPlan.tla` and `formal/tla/RemoteHostAndRootPlan.cfg` exist.
2. The `.cfg` has an `INVARIANT(S)` section.
3. Each of the three invariants is defined in the `.tla` (`Name ==`) and named in the `.cfg`.
4. TLC prints no `is violated`, `Error:` or `TLC threw`.
5. TLC prints `Model checking completed. No error has been found.` and exits 0.

The invariants' bodies are the model's to state; the test does not parse them.

### Abort after mkdir (`#4468.dac727c4`)

The test takes `start(cmd, end)`'s text and cuts it after the first line that makes the run's folder with `mkdir … "$d"`
(not `mkdir -p`). It runs that prefix on the VM with `$1` the token and `$2` `deep-<token>`, then `kill -KILL $$`, so
the folder exists and no `systemd-run` ran. A prefix that left no folder, or a unit already active, is `BLOCKED`.
Asserted:

1. `READ_BACK` run with `$1` the token and `$2` `deep-<token>` prints exactly `not_started`.
2. After that `READ_BACK`, a full `start` of the same token prints exactly `started`, and the command it carries runs
   (it writes a file the test reads within 10 s).

On the base, `READ_BACK` waits 10 s on `$d/state` and prints `unknown`, and the later start prints `exists`.

### Private root-plan outputs (`#4468.c8d6a044`)

`ROOT_RUN` runs as `hostCommand` runs it: the script's bytes on stdin of `sudo -n sh -c ROOT_RUN sh <sha256> <run> -
digest /etc/hostname`. The script prints one line to stdout and one to stderr. The test then reads, as root, the mode
of `/var/lib/deepbuild/plans/<run>` and of `script`, `out`, `err` and `prints` in it. Asserted:

1. The folder's mode is `700`.
2. Each of the five exists and has no world-read bit (`o+r`).

On the base, the folder is `755` and `out`, `err` and `prints` are `644`.

### One follower (`#4468.127d1994`)

The test makes the run's folder `~/.deepbuild/runs/<token>/` with empty `out` and `err` and no `exit`, so `FOLLOW`
runs until it is stopped. Each follower is `FOLLOW` run with `$1` the token and `$2` `0`, from a `setsid` shell that
first starts a `sleep 600` in its own process group (the sibling) and then execs `/bin/sh -s`. So each follower leads
its own process group, and the sibling shares it. Follower A starts, and the test waits until `$d/follower` names A.

- Two reconnects at once: B and C start together. 3 s later, exactly one of A, B and C is alive, it is the one
  `$d/follower` names, and `FOLLOW`'s text uses `flock`.
- No group kill: B alone replaces A. 3 s later only B is alive, and A's sibling is still alive.

On the base, B and C both live (each read `$d/follower` before the other wrote it), and B's `kill -- "-$p"` kills A's
sibling.

## Readings where the issue and the design leave a choice

- **The `.tla` folder** is `formal/tla/`, the one the issue's Scope implies for `RemoteHostAndRootPlan.tla`
  (`formal/tla-perf/` holds #4430's model).
- **"Recovers cleanly via `READ_BACK`"** is read as `READ_BACK` printing `not_started`, the word the Scope gives, and
  as a later `start` of the same token running. `READ_BACK` gets the unit name as `$2`, as `start` does. Whether
  `READ_BACK` removes the folder, or `start` takes it over, is the implementer's; only the outcome is read.
- **"A later start of the same token"** is the hub's `start` script sent again by the test. The hub itself never
  resends a start (#1942); the test stands for whatever the hub does with `not_started`.
- **`<ask>` in `/var/lib/deepbuild/plans/<ask>`** is `ROOT_RUN`'s `$2`, the run name `hostCommand` passes.
- **"Prints"** is the file `$d/prints`.
- **"World-readable bits"** is the `o+r` bit. Group bits and the folder's owner are not read.
- **"Active follower"** is a follower process still alive (not a zombie) 3 s after the reconnects began.
- **"Serialize via `flock`"** is read as one live follower after two reconnects at once, plus `flock` appearing in
  `FOLLOW`'s text. The lock file's name is not read.
- **"Never issue negative-PGID kills"** is read by its effect: a process sharing the replaced follower's process group
  survives.
- **`RAN`** telling "running" from "crashed", the Scope's `$d/pid`, is in no criterion and isn't read.

## Not asserted

- The planted twins: a `umask 022` / `0755` `ROOT_RUN`, the base `READ_BACK` and the base `FOLLOW`. They are the
  implementer's, as in #4430. Each test here fails on the base for its criterion's reason (BASE-FAILURE.txt), which is
  that planted program.
- "All `#1942` and `#1945` tests pass": the implementer reruns those suites (`tests/acceptance/1942/` and
  `tests/acceptance/1945/`, each with its README's command) and reports them. This suite doesn't run them.
- Anything through a running hub, `deep host run`, or a dropped SSH link at a chosen byte.
