# Blind redraft of #3596 AC5: the first command sets up a folder nothing set up in, never one with claude-hooks.json

Written blind by the job that sees only issue #3596, the design sections it links, AGENTS.md, GLOSSARY.md and the base
commit `91f756592`. No branch, worktree or pull request working on #3596 was read.

## The criterion

`#3596.52b5aa54`: "In a `~/.deepbuild` with neither setup record and no `claude-hooks.json`, the first `deep status`
sets up. With `claude-hooks.json` there it runs no setup: it writes no setup record, calls no login service and changes
no file of setup's. After `deep setup --undo`, the first `deep status` sets up again. A planted first command that sets
up over `claude-hooks.json` fails this test."

## How it is read

Every home is #1100's fixture machine (`tests/acceptance/1100/helpers.ts`, imported unchanged): HOME a temp folder,
Claude Code and Codex stand-ins, `launchctl` and `systemctl` that only log, and a login-service stand-in
(`DEEP_HUB_LAUNCHER`) that logs its call and starts the hub. Every command runs through the built CLI.

1. **Setup's files.** `deep setup` in a fresh home, exit 0. The files under the home it writes, changes or removes are
   "the files of setup's". Its `~/.deepbuild/claude-hooks.json` is the one laid in the homes of step 3.
2. **Neither record, no `claude-hooks.json`.** A home whose `~/.deepbuild` is an empty folder, as a hub start, a lease or
   the preflight leaves one. The first `deep status` sets up when it newly writes `~/.deepbuild/setup-finished.json` and
   `~/.deepbuild/claude-hooks.json` and calls the login service (`launcher`, `launchctl` or `systemctl`).
3. **`claude-hooks.json` there.** A home whose `~/.deepbuild` holds only step 1's `claude-hooks.json` (its temp folder
   rewritten to this home's). The first `deep status` must leave neither `setup-finished.json` nor `setup-stopped.json`,
   make no login-service call, and change none of step 1's files. Every failure of this part names `claude-hooks.json`.
4. **After undo.** In step 1's home, its hub answering, `deep setup --undo` (the OS confirmation stubbed `confirmed`)
   exits 0; then the first `deep status` sets up, read as in step 2.

## The planted wrong program

`DEEP_HUB_PLANT=first-command-sets-up-over-hooks`, set only on the `deep status` of a second home built as in step 3.
With it, the first `deep` command decides whether to set up as the right program does except that it ignores
`~/.deepbuild/claude-hooks.json`: in a `~/.deepbuild` with neither `setup-finished.json` nor `setup-stopped.json` it runs
setup's steps (writing a setup record, calling the login service, writing setup's files) whether or not
`claude-hooks.json` is there. Everywhere else it behaves as the right program. The second test requires step 3's check
to fail on it with a problem that names the criterion and `claude-hooks.json`.

The plant is not in `packages/hub/src/plant.ts` at the base; the implementer adds it there, read where the first command
decides to set up (`packages/cli/src/main.ts` or `setUpFirst` in `packages/hub/src/setup.ts`).

## At the base

Expected, not run here: the first test fails on steps 2 and 4, since the base leaves a `~/.deepbuild` with neither
record as set up, so `deep status` sets nothing up; step 3 holds. The second test fails, since the base has no such
plant and so runs no setup over `claude-hooks.json`.

## How to run

```sh
npm ci && npm run build --workspaces
npx vitest run --root tests/acceptance/3596-redraft-ac5 --no-file-parallelism
```

`deep` builds deep-hook with cargo on first use (#1100's helpers). Folders go under `/tmp/da1100-*`; the real
`~/.deepbuild`, `~/.claude` and service manager are never touched; hubs the stand-in started are stopped by PID.

## Files

- `first-command.test.ts`: both tests, tagged `#3596.52b5aa54`.
- `lane.json`: alone, since it builds deep-hook and starts hubs.
- `tsconfig.json`: the root options with `noEmit`.
