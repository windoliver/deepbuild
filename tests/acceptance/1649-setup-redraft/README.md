# Blind redraft of #1649's first criterion: a Codex installed after setup

Written blind at base `efa050ea8d` (main) for criterion 1 of issue #1649 ("the doctor checks every agent DeepBuild sets
up, whether or not setup found it"). The implementing agent doesn't edit these files (AGENTS.md, Proof).

The criterion, `#1649.fde316a2`:

> Setup runs with no `codex` on the PATH, then a fixture `codex` binary is added: `deep doctor` fails `codex.hooks`
> with `not_set_up`, naming the binary. On the merge base the doctor prints nothing for Codex, and the test fails,
> naming the missing item

## What was read

AGENTS.md, GLOSSARY.md; the body of #1649 (not its comments); the design sections `node scripts/design-section.mjs
--issue 1649` prints, and the "Wrong programs" paragraph of docs/technical-design.md; for surfaces only, the base's
`packages/cli/src/main.ts` (how `doctor` and `setup` are routed, and that `doctor` never runs setup first),
`packages/hub/src/setup.ts`, `setup-steps.ts` and `contracts/setup-steps.json` (which rows setup runs), `service.ts`
(the login service and lingering), `paths.ts` (`onPath`, `deepHook`), `codex-settings.ts` and `doctor.ts`
(`hookItems`, `codexItems`, `doctorCommand`); `scripts/proof-runs.mjs` (`twinsOf`, `twinOverlay`, the plantable
check), `scripts/proof-change.mjs` (`testImports`), `scripts/alone-lint.mjs`, `scripts/wait-ratchet.mjs`' header and
`scripts/lanes.mjs` (how a lane file's `why` is read); `tests/acceptance/39/helpers.ts` and
`tests/acceptance/1531/helpers.ts` for how a temp home with stand-ins is laid out. Nothing under `tests/acceptance/1649*`
or `packages/hub/test/agent-after-setup.test.ts`, no pull request and no issue comment.

## What it runs

`codex-after-setup.test.ts`, one test. In a temp folder under `/tmp`, `h/` is HOME and `bin/` is first on a PATH of
`bin/`, `/usr/bin`, `/bin`, `/usr/sbin` and `/sbin`. `bin/` holds a link to the Node running the test, a `claude` that
exits 0 (so setup plans no agent install), and `launchctl` and `systemctl` stand-ins that exit 1, so no real service
manager is reached and no hub starts. `DEEP_HUB_TEST_CONFIRM` is set so that on macOS setup enrolls no confirmation key.
There is no `codex` in `bin/` and no `~/.codex`.

1. `node packages/cli/dist/main.js setup` runs. It writes Claude Code's hooks and `~/.deepbuild/claude-hooks.json`,
   then stops with exit 3, since the stand-in `systemctl` starts no hub. The test asserts only that
   `claude-hooks.json` exists, so a setup that wrote nothing fails there with its output.
2. `bin/codex` is written: a shell script that prints `codex-cli 0.160.0`.
3. `deep doctor --json` runs. Its `codex.hooks` item must have code `not_set_up`, level `fail`, and evidence that
   contains the path of `bin/codex`. When there is no such item, the failure message starts with `codex.hooks` and
   lists the doctor's Codex items, the temp HOME written as `~`.

Setup takes deep-hook from the checkout, never from PATH: an installed `@deepbuild/deep-hook-<platform>` package,
else the newest `deep-hook` under `target/release` or `target/debug`. When none serves the deep tools it runs `cargo
build`, which the test's PATH doesn't hold, so setup fails and the test stops at its first assertion. Build deep-hook
(`cargo build --locked -p deep-hook`) and the packages (`npm run build --workspaces`) before running it:

```
node scripts/throttle.mjs test --wait 20 -- node node_modules/vitest/vitest.mjs run --reporter=verbose tests/acceptance/1649-setup-redraft/
```

`lane.json` runs the folder alone: `deep doctor` listens on the 127.0.0.1 ports from 3000 up to find a free one, and
where the checkout's `target/` holds deep-gpu or deep-canvas-render it runs them, reading the GPU adapter and rendering
a fixture headless.

## Wrong programs

The behaviour exists at the base, so the test is proven by planted twins (`twins.json`), each one line of
`packages/hub/src/doctor.ts`'s `hookItems`, kept in `twins/<name>/lines.json`:

- `checks-codex-only-where-set-up`: the doctor looks for a `codex` on the PATH only where setup recorded Codex's
  entries, as before #1649, so a Codex installed after setup gets no `codex.hooks` item. The test fails with
  `expected undefined`, its message naming `codex.hooks`.
- `evidence-omits-binary`: the `not_set_up` item says "Codex is on your PATH" and stops naming the binary. The test
  fails on the evidence.
- `warns-instead-of-failing`: the `not_set_up` item reads `warn`, not `fail`. The test fails on the level.

`TWINS-RUN.txt` holds what the test printed at the base and on each twin.
