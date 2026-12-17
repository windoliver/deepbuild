# Acceptance tests for #4477: no slot and no publisher key is taken without your yes, and a panel never sees your HOME

Written blind at `d9d8601feb59a3037e15e59b6a15fa67f8572d84`, while the issue was being implemented elsewhere. No
branch, worktree, pull request or session for #4477 was opened. A dispute goes to a blind redraft, never to an edit.

## What was read

- Issue #4477: its evidence-status note, three findings, Scope, five criteria, Proof, and its one comment.
- The design: `node scripts/design-section.mjs --issue 4477`, the "Malicious extensions" row of Threats in
  `docs/technical-design.md`, and `docs/adr/0070-agent-extensions-stage-verify-activate.md`. AGENTS.md and GLOSSARY.md.
- At the base, for surfaces and never for expected values: the extension host's `install`, the hub's
  `extension.stage` / `verify` / `activate`, `deep install` and its OS prompt, `deep-app panel-check`, and the guest's
  `prelude.js`.
- Suites 4475 (TLC test), 4479 (hub flow), 351 (signed packages) and 4375 (panel check), for conventions.

## Criteria and tests

| Criterion | Test |
| --- | --- |
| `#4477.9c0a1649` the model passes TLC with 0 violations of its four invariants | `model.test.ts` |
| `#4477.e4876d98` an agent-built `replaces` needs your approval of its exact digest and replaced list | `host.test.ts`: the four slots; `hub.test.ts`: your yes, and a yes to other bytes |
| `#4477.c1f2d675` a first publisher key needs a confirmation that shows its fingerprint and the package digest | `host.test.ts`: an agent-built install alone; `hub.test.ts`: `deep install` and an agent-built package |
| `#4477.a58754c7` a panel never gets your HOME and reads nothing of `~/.deepbuild` or `~/.ssh` | `panel.test.ts` |
| `#4477.0a89869a` planted programs fail | the three tests that carry its tag, on the twins below |

## How to run

```sh
npm ci && npm run build --workspaces
cargo build --locked -p deep-hook
JAVA=<java 11 or later> TLA2TOOLS=<path to tla2tools.jar> NO_COLOR=1 \
  node node_modules/vitest/vitest.mjs run tests/acceptance/4477 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/4477/tsconfig.json
```

- Node 24.22.0. `panel.test.ts` runs `cargo build --locked -p deep-app --features deep-app/panel-check` itself; a build
  made first saves its time. A build that fails, a missing `dist`, Java or `tla2tools.jar` reads `BLOCKED:`.
- Every HOME is a temp folder under `/tmp/dh4477-*`, but for the cargo build, which needs the real one for its
  toolchain. The OS confirmation is `DEEP_HUB_TEST_CONFIRM`'s executable stub. No model is called. Only processes these
  tests started are stopped.

## Readings

- **Refused with no approval** is read on a real `ExtensionHost` with `install({ from, builtBy: 'session:…' })`. The
  four slots are the issue's three kinds (a check, a job, a package) and its shipped example, `unit`. The packages
  that take a check or job kind name it in `replaces` alone: a sandboxed package that also registers a replaced check
  kind is blocked on any program, which would prove nothing.
- **Approved** is read through the hub's own flow, since the issue names no parameter: `extension.stage`,
  `extension.verify`, the card answered with `deep inbox answer`, `extension.activate`. The package replaces an
  installed package by its ID. Before the yes nothing is replaced; after it, the package named is and no other.
- **Matching its exact digest and replaced list**: after your yes, the staged folder (`extensions/staged/<stage>`,
  ADR 0070) is changed to replace one package more and its digest stamped again. Nothing may be replaced. The base
  already refuses this, so this part guards and its twin shows it bites.
- **Agent-built and signed**: the install alone must leave `extensions/keys.json` without the package's ID. Refusing
  the install and installing with no key trusted both pass.
- **A direct `install({ from, builtBy: null })`** of a first signed package isn't judged: #351's suite expects it to
  install.
- **Displaying the key fingerprint**: any of these in the confirmation's words counts: the key in hex, the SHA-256 of
  its 32 bytes or of its `ed25519:` text in hex or base64, or the first 16 characters of one of them. The package
  digest must be there in full.
- **Trusted-path confirmation**: for `deep install`, the OS prompt. For an agent-built package, its card or an OS
  prompt raised from your answer on. `deep install` may trust the key itself or ask for `--trust-key`; the prompt that
  came before the key was trusted is judged either way. A program that never trusts an agent-built package's key passes.
- **Panel host**: since #4375 a panel runs in the app's process, so "never receive HOME in `env`" is read as: no child
  process of the app exists, and the panel finds no path under HOME in anything it can reach. `prying-panel.js.fixture`
  wraps `JSON.parse` before the app hands it anything, so it holds the text of all of it, walks every object and
  property it can reach, and tries 14 ways to read a file and 5 to read an environment. It draws what it found. HOME is a temp folder
  with a file named for each of `~/.deepbuild` and `~/.ssh`, and a script in each for a dynamic import. The files'
  paths are in the panel as character codes and left out of what it draws.
- The other half of that criterion, the suites of #348, #351 and #358, is the implementing session's to run.

## Planted twins

| Twin | What it plants |
| --- | --- |
| `model-unguarded` | the model's install step takes a slot or a key with no approval |
| `unapproved-replaces` | `host.ts` installs an agent-built package that replaces a held slot with no approval, as the base does |
| `approval-any-digest` | `host.ts` takes an approval for other bytes or another replaced list as this package's |
| `silent-first-key` | `host.ts` trusts a first publisher key on any install with no confirmation, as the base does |
| `prompt-without-key` | the confirmation of a first publisher key leaves the key out, as the base's prompt and card do |
| `panel-check-forwards-home` | `panel_check.rs` hands the panel the HOME in its own environment |

`panel-check-forwards-home/lines.json` is written. The implementing session writes the others' `lines.json` against
its own lines.

## Base run

`BASE-FAILURE.txt` says what ran and what didn't. Expected on the base: `model.test.ts`, both tests of `host.test.ts`
and the publisher key test of `hub.test.ts` fail; the `replaces` test of `hub.test.ts` and `panel.test.ts` pass.
