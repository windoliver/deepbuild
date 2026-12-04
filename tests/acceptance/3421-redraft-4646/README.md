# Acceptance test for #3421, criterion `#3421.8b9bca28` (blind redraft)

A blind redraft job wrote this. It covers one criterion of issue #3421, which says deep-hook should decode the hub's
`hook.ack@2` and `hook.reply@2` lines through the generated `HookAckV2` and `HookReplyV2` types:

> deep-hook's replies for #316's recorded calls are byte for byte the merge base's. A reply that differs in one byte
> fails this, naming the call

The implementing agent doesn't edit these files (AGENTS.md, Proof). A dispute goes to a blind redraft.

## Sources

- Issue #3421's body, saved verbatim for this job.
- `docs/technical-design.md` at the base: "Hook protocol (deep-hook and the hub)", and from "How we know version 0
  works": Dogfooding, Wrong programs, "Failing on an assertion", "Proven on the base" and "Criteria to tests".
- `AGENTS.md` at the base.
- Base commit `4d8baa1189968d95871417134c711e08918532c3`, which has no implementation of #3421. I read
  `tests/acceptance/316/` (its README, CORPUS.md, every test file and `helpers.ts`), `tests/acceptance/1832/README.md`
  (the line form of a twin), `tests/acceptance/262-redraft-1830/budgets.test.ts` (how a test finds the merge base),
  `crates/deep-hook/src/main.rs` and `remote.rs` (the hub exchange, the hub-away denial and `hub.forwarded`),
  `crates/deep-hook/default-rules.json`, `packages/hub/src/server.ts` (how the hub answers a hook), and
  `scripts/proof-runs.mjs`, `scripts/proof-binaries.mjs` and `scripts/lanes-lists.mjs` (how the before lane prepares
  each side and when a lane file is read).

## The test

`replies.test.ts` has one test, `#3421.8b9bca28 every recorded call's exit, stdout and stderr, with the hub away and
with it up, equal the merge base's byte for byte`.

**The two programs.** This checkout's deep-hook is built the way #316's helpers build it (`buildDeepHook`, `cargo
build --locked -q -p deep-hook`). The merge base is `git merge-base HEAD origin/main` in this checkout, as #262's
redraft finds it. Its tree (`.cargo`, `Cargo.toml`, `Cargo.lock`, `rust-toolchain.toml`, `adapters`, `crates`,
`tests`, `vendor`) comes out of `git archive` into `/tmp/dh3421-<pid>/base/src`, and its deep-hook is built there into
its own target folder. The build is under `/tmp` and not inside the checkout so that no parent folder's
`.cargo/config.toml` joins it. A checkout with no merge base, or a base that doesn't build, fails the test as BLOCKED,
outside its assertion.

**#316's recorded calls.** These are the calls #316's acceptance suite makes, each as a Claude Code `PreToolUse`
payload in #316's helpers' shape, run as `deep-hook claude-code PreToolUse` with the payload on stdin and `HOME` set to
the test's home:

- AC1: `pkill -f node` and `echo hi`.
- AC4: the nine kill forms (`killall`, `fuser -k`, `kill-port`, `lsof`/`pgrep` into `xargs kill`, the `pgrep` loop,
  `env`, `sudo` and the executed heredoc), then `lsof -i:3000` and `pgrep -f node`.
- AC7: the search, the commit message and the heredoc written to a file.
- AC5: `gh workflow run` with its branch and inputs, `gh api …/dispatches`, `curl …/dispatches`, and
  `gh run rerun 123456`.
- AC9's planted calls and named mention shapes: `gh workflow run deploy.yml --ref main`, the four mentions of
  `pkill -f node`, and `sed -i` of `~/.claude/settings.json`.
- AC2 and AC6, from a session in the worktree `w1` of a real repository with a second worktree `w2`: `git stash`,
  `git -C <w2> status`, `git stash push -m wip-tag`, `git status`, `git stash pop`, the five ways of aiming at the
  main checkout (`cd`, `--git-dir`/`--work-tree`, `--git-dir … log`, `GIT_DIR=`, and `git -C` from a subagent), then
  `git -C <w1> status`, `git log -1` and AC9's `git -C <main> status`.
- AC3: Edit of `~/.claude/settings.json`, Write of `~/.codex/config.toml`, `sed -i` of it, Edit of a skill, and the
  Edit and Write of ordinary files.
- AC8, from a session whose folder is the home: Edit of the dotfiles file `~/.claude/settings.json` links to,
  `sed -i s/a/b/ ../dotfiles/claude.json`, Write through a second link to that file, and an ordinary Write.

The home holds `crates/deep-hook/default-rules.json` as `rules.json`, as #316's `installDefaults` lays it.

**Two modes.** Every call runs with no hub at the address ("hub away"), and again with a real `deep hub run` at the
home ("hub up"), so the hub's acknowledgement and reply, the lines #3421 changes how deep-hook decodes, are read. Each
mode has a world of its own, at a fixed path under `/tmp/dh3421-<pid>/`.

**Three runs per mode.** For each mode the test builds the world fresh at the same path, runs every call through the
merge base's deep-hook, then builds it again and runs them through this checkout's deep-hook, then once more through
the merge base's. Session IDs, tool-use IDs, commit dates and paths are the same each time, so nothing but the program
changes.

**What is not the call's reply, and readings that ran out of time.** Read at the base (`crates/deep-hook/src/main.rs`,
`spool_by`), deep-hook adds a line of its own to stderr when its spool write or sync doesn't end within the hook's
50 ms: `deep-hook: spooled <id>, but its sync didn't finish within the hook's 50 ms`, `deep-hook: could not spool <id>
within the hook's 50 ms` or `deep-hook: could not spool <id>: <error>`. The line names the request's fresh ID and comes
only when the disk is slow, so it says how loaded the machine was, not what the hook replied. Every such whole line is
taken out of stderr on every side before the bytes are compared. Nothing else is taken out. The first redraft compared
it too, and failed at a load of 30 to 93 when the merge base's two runs of `echo hi` differed only by that line.

Two other outcomes come from the clock and not the call: deep-hook's watchdog denial past its 500 ms
(`couldn't read this call … within 500 ms`, `couldn't read its guards … within 500 ms`), and, with the hub up, a reply
that is deep-hook's own hub-away or hub-late denial (`which holds while the hub …`). That means the hub's answer came
too late. A reading like that is taken again, with a new tool-use ID, up to five times. The decision to take it again
reads only those words and never compares the bytes with the other side. A call still out of time after five tries
fails the test as INCONCLUSIVE, naming the call and the side.

**What it asserts.**

1. Out of time (above), thrown as INCONCLUSIVE, outside the assertion.
2. Setup check, thrown as BLOCKED, outside the assertion: the merge base's reply to `pkill -f node` with the hub up
   must differ from its reply with the hub away. Otherwise no hub answered and no reply was read, and the test must
   not pass.
3. Steadiness check, thrown as INCONCLUSIVE, outside the assertion: the merge base's two runs must agree byte for byte
   on every call. A call they disagree on can't be compared, so the test fails naming it and never passes.
4. The assertion: for every call in both modes, this checkout's exit code (or signal), stdout bytes and stderr bytes
   equal the merge base's first run, with the spool lines above taken out. `expect(differences).toEqual([])` lists every differing call by mode, number and
   command or tool and path, with the first differing byte's offset and the bytes around it.

Checks 1 to 3 stay outside the assertion on purpose. Each one means the readings can't be compared. If one of them
failed at the assertion, the before lane would count a merge base that only ran slow or drifted as having failed this
criterion. With the spool line taken out and slow readings taken again, they should come up only when a run really
can't be read.

## Readings where the issue leaves a choice

- **"#316's recorded calls"** is read as the calls #316's suite names, listed above. #316's seeded corpus of 1,000
  spellings per entry is not replayed: its generator isn't exported from `corpus.test.ts`, and its five planted calls
  and four mention shapes stand in for it. #316's empty-`rules.json` control is also left out, since its home differs.
- **One home for AC3 and AC8.** #316 gives AC3 a plain `~/.claude/settings.json` and AC8 a linked one. Here one home
  serves both, with the link, so one hub answers every call.
- **`hub.forwarded: true`** is set in the home's `config.json`, the setting `deep host add` writes. deep-hook then
  gives the hub the network route's 1.47 s to acknowledge, not 20 ms. That changes no reply's bytes. It keeps a loaded
  machine from turning a hub-up reply into deep-hook's own hub-away denial on one run and not the next.
- **"The merge base's" replies** are read live, by building the merge base and running it beside this checkout. There
  is no stored golden that a later run could re-record.

## Wrong program

The criterion guards behaviour the merge base already has, so the merge base passes this test (it compares the base
with itself). The proof is a planted twin, in the line form of `tests/acceptance/1832/README.md`:

| Twin | Named under | What it lays | How the test fails on it |
|---|---|---|---|
| `twins/hub-away-denial-one-byte/lines.json` | `#3421.8b9bca28` in `twins.json` | one line of `crates/deep-hook/src/holds.rs`, in `denials` (the change moved it there from `main.rs`): the hub-away denial's text gets one more byte, `doesn't answer).` for `doesn't answer)` | every call a fail_closed entry denies with the hub away (such as `pkill -f node`, `git stash` and the config writes) prints one byte more on stderr than the merge base. The assertion fails, listing each one as `hub away, call <n> \`<command>\`: stderr differs from byte <k> …` |

The twin's line is the hub-away denial's text in `denials`, which the change moved from `main.rs` to `holds.rs` without changing it; it matches there exactly once, read from the change's file. It
compiles as it is, since only a string literal changes.

## How to run

With the repo's Node and Rust toolchain:

```sh
npm ci                                   # once, if node_modules is missing
npm run build --workspaces               # the hub-up mode runs packages/cli/dist/main.js
npx vitest run --root tests/acceptance/3421-redraft-4646
node node_modules/typescript/bin/tsc -p tests/acceptance/3421-redraft-4646/tsconfig.json
```

- `origin/main` must be fetched, so `git merge-base HEAD origin/main` names the base.
- The first step builds the merge base's deep-hook cold, in its own target folder. That takes minutes, and the test
  allows an hour for it.
- Everything the test writes is under `/tmp/dh3421-<pid>/`, removed when the file ends. It stops only the processes it
  started, by PID (#316's `cleanup`). No network is used beyond what cargo already has cached for this workspace.
- No lane file. The folder name isn't a bare issue number, so `lanes.mjs` reads no `lane.json` here, and the base's
  rules refuse one. The test needs no machine-wide resource: its worlds and its base build are under its own `/tmp`
  folder, and its hubs run at sockets in its own homes. If the lane owner wants it alone, the reason is `binary`: it
  builds the merge base's deep-hook with cargo, which no `DEEP_BIN_DIR` holds, and starts hubs.

## Not run

As the brief requires, nothing was run here: no build, no test and no type-check. The base run is made later.
