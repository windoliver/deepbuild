# Acceptance tests for #3915, criterion 2

Written blind from issue #3915 (body and comments), `docs/technical-design.md` (Socket roles and contract versions;
Dogfooding) and base commit `3fdeb94de5a5ecce4e2c983143831645b7d37789`. Criterion 1 is proven elsewhere and has no test
here.

| ID | Criterion | File |
| --- | --- | --- |
| `#3915.d5894817` | A process inside a live session's process tree calling `land.round`, `land.judge`, `work.once`, `workspace.revert`, `record.backup`, or `acceptance.start` is refused with `role`, and no merge lands. | `role.test.ts` |

## The world

- **A change that can land.** `tests/acceptance/1331/helpers.ts`'s `World`: a real hub (`deep hub run`) whose GitHub is
  the fixture forge, a repo of small Vitest checks, and one pull request that `deep land judge`, run from your
  terminal, gives a success verdict. So a `land.round` the hub serves lands a merge on main.
- **A live session.** The Claude Code stand-in from `tests/acceptance/19/authority/` (`fixtures/claude.mjs`), with
  HOME the world's home. Its `SessionStart` and `UserPromptSubmit` hooks run deep-hook as setup writes the entries
  (`exec <deep-hook> claude-code <event>`). The test waits for the session's `session.start` in the hub's record.
- **The caller.** `probe.mjs`, run by the stand-in's Bash tool, so it is a child of the session's shell. It reads
  `control.token` (as F-39 or #1851 lets a session do), says `hello: "cli"` on the hub's socket, makes one call and
  prints the reply. Its hello names its peer in one of three ways: its own process and start time, as `deep` does
  (`own`); no peer (`none`); or another process, the test runner, with its real start time (`forged`).
- **The OS confirmation stub** answers `cancelled` while the session calls, as no person confirms anything then, and
  `confirmed` for your own landing at the end.

## What each test shows

Both tests make all six calls in each of the three hello forms (18 calls). After each form they assert that every call
was refused with `error.code === "role"`. After all of them they assert that no merge landed: main's first-parent
line past the base is empty, the forge recorded no merge, the record holds no `landing.made`, and the backup folders
named to `record.backup` were not made. Then the same change is landed from your own terminal (`deep land`), which
must exit 0 and land one merge. That shows the world could land, so "no merge lands" is not empty.

1. **Reads that work.** The process table reads normally. The test fails on a program that serves any of the six
   calls to the session's child, or that lands and then refuses.
2. **Reads that fail.** This is the last clause of the fix direction ("refuse when no peer can be proved"), and the open
   paths the issue's third comment names. A `ps` first on the hub's PATH fails while a flag file exists and logs
   each refused read. All 18 calls are made while it fails. A test that records no refused read is BLOCKED, since its
   calls never met a failed read. The test fails on a program that takes a failed read as "no agent above" and serves
   the call.

## Read as out of scope

- **A double-forked process** that launchd adopts is no longer in the session's process tree. The issue's first comment
  says its calls need "a mark that survives the fork", and the third comment's list of what is still open leaves it
  out. These tests don't cover it.
- **`record.backup` into `<root>/versions/`** is the hub's own promotion backup, which the base exempts. The tests name
  a folder outside DeepBuild's root.

## Expected on the base

- Test 1: PASS. At the base all six calls run `notAnAgent`, and `cliPeer` reads the socket's peer.
- Test 2: FAIL. With `ps` failing, `cliPeer` keeps the peer the hello named, or none. `agentAbove` turns the failed read
  into "no agent", so the hub serves the calls, and `land.round` lands the judged change.

## Needs

The built CLI (`packages/cli/dist`), deep-hook under `target/` (built as `cargo build -p deep-hook` if missing), the
repo's `node_modules` (Vitest for the checks) and git. The folder runs alone (`lane.json`).
