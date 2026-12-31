# Blind redraft of #880's criterion 2 (`#880.64e218e8`)

Criterion: "A helper that returns a valid signature captured for an earlier ask, or for the same ask at an older revision, is refused, naming the ask; a hub that accepts any signature by the stored key, whatever it covers, fails this test".

Written blind from issue #880's text, the design sections it links and the base `9be67cf7e9`, beside the original `../880/replay.test.ts` and `../880/plants.test.ts`, which stay as they are.

## How to run

On macOS, after `npm ci`, `npm run build --workspaces` and `cargo build --locked -p deep-hook`:

```sh
npx vitest run tests/acceptance/880-redraft-6548/
```

Off macOS each test stops `BLOCKED` (no code signature or Secure Enclave there). `lane.json` runs the folder alone, both files slow.

## Tests

| Test | Surface | Expected | Wrong program |
|---|---|---|---|
| `replay.test.ts` | `deep inbox answer <ask> approve` from the copy's CLI (exit code and output), the record through the hub's `events.read`, the challenges the test's `deep-confirm` logged | a fresh signature for ask 1 counts once (exit 0); for ask 2, the signature captured for ask 1, the one over an earlier nonce, and the one captured before its worktree moved on each exit 3 naming ask 2, which stays open with no decision; the challenge's revision moved; a fresh signature then counts once | a hub that accepts any signature by the stored key |
| `plants.test.ts` | the same scenario on `deep hub run` with `DEEP_HUB_PLANT=signature-covers-anything` | the scenario fails with `ask <ask 2> (answered with the valid signature captured for the earlier ask <ask 1>) counted` | a check that passes whatever the hub accepts, or one that fails before reaching the replay (a plant the hub doesn't know fails BLOCKED at the hub's start, never naming an ask, so this test fails too) |

## What changes from the original

The scenario, the test helper (`../880/fixtures/`), its protocol, the record seeding and the assertions are the original's, imported from `../880/helpers.ts`. What differs is the world `deep setup` and the hub run in (`helpers.ts`), so that setup's outcome no longer depends on what the machine has installed and nothing reaches an agent's real installer or the network:

- **PATH** is `<tmp>/bin` then `/usr/bin:/bin:/usr/sbin:/sbin` only, for setup, the hub, `deep inbox` and the login shell stand-in (`sh-login`). The original put Node's own folder on it, where a global `npm i -g` of Claude Code, Codex or pi lands, so which of setup's rows ran depended on the machine. Here `<tmp>/bin/node` links to the test's Node instead. macOS keeps `/usr/bin` and `/bin` read-only (SIP), so no agent is installed there.
- **Stand-ins** for `claude`, `codex`, `pi`, `curl` and `wget` are first on that PATH. Each logs its call to `<tmp>/bin/reached.log`, prints `the #880 redraft's world reached <name>, which it stands in for and never runs or fetches` and exits 97. With `claude` on PATH, setup's install row (`contracts/setup-steps.json`: none of `claude`, `codex`, `pi` on PATH) is never planned.
- **`DEEP_HUB_TEST_INSTALLER`**, the product's existing seam for an agent's installer (`packages/hub/src/setup.ts`, `installAgent`), names a script that does the same, so if the install row were planned setup would read that script instead of fetching `https://claude.ai/install.sh`. The script exits at once, setup stops, and the test stops `BLOCKED` naming what was reached.
- **Setup's outcome is checked**: after the hub starts, the record's `setup.step` events must be Claude Code's hooks alone (the history row aside): no install, no Codex (no `CODEX_HOME`, no `~/.codex` in the test's home), no paseo (not on PATH), no pi package (no `~/.pi/agent`). Anything else stops the test `BLOCKED`, naming the steps taken.
- Setup's exit 3 or 4 is accepted only when its output says the wiki wasn't built and nothing says the hub didn't start; anything else stops `BLOCKED`.
- The environment also drops `MCP_`, `AI_AGENT`, `PI_`, `PASEO` and billing variables.

No new seam and no product change: `DEEP_HUB_LAUNCHER`, `DEEP_TEST_LAUNCHER_LOG`, `DEEP_HUB_TEST_INSTALLER`, `DEEP_HUB_PLANT` and `SHELL` are what the product already reads.

## Not run

Nothing here was run: written on a Linux machine where neither builds nor tests may run, and the suite needs macOS. Unverified until a Mac runs it: that it type-checks, that setup in this world exits 0 (or the wiki-only 3/4) and takes Claude Code's hooks alone, that no step runs the `claude` stand-in in a way that stops setup, the replay test passing on the base, and the plant test's failure naming the ask.
