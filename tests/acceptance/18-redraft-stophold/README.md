# #18, blind redraft: the stop-hold relation (#18.cfd217f8)

Drafted blind for one criterion of issue #18:

> A Claude Code Stop hook entry whose timeout is at or below the hold, 60 s against the 60 s hold, shows the stop-hold
> relation broken at hub start and in `deep doctor`, naming both values, and Claude Code's stop holds turn watch-only
> with that reading; at 65 s the relation holds and stops are held again. A hub that holds anyway is cut off at 60 s and
> lets the stop through with no verdict, and that version fails this test

## What I read

- The issue's body (not its comments), at base `c48d119468`.
- `AGENTS.md`; in `docs/technical-design.md`, "Hooks are evidence, not a state machine", "Before each command",
  "Socket roles and contract versions", "Numbers version 0 has to hold" (the timing relations table: the stop hold,
  60 s by default, ends at least 5 s before the Stop hook entry's timeout, 600 s unless set; a broken relation turns
  that agent's stop holds watch-only, with a reading that names the relation and both values), "How we know version 0
  works", "Ask" and "Dogfooding". The adapters table: "A Stop hold returns `decision: block` with the answer."
- Product code at the base, only to find the surfaces: `deep setup`, `deep hub run`, `deep doctor --json`, the hub's
  `health` and `ask.answer` socket methods, the `deepbuild` MCP server setup registers in `~/.claude.json` and its
  `deep_ask` tool, the Stop entries setup writes, `adapters/claude-code.facts.json`, and the test seam
  `DEEP_HUB_TEST_CONFIRM`.
- Repo tooling: `scripts/lanes-lists.mjs` (lane files), the headers of the comment, wait, alone, loads and twins lints,
  `tests/acceptance/1832/README.md` (the line form). For form only: `tests/acceptance/15-redraft-ids-store/`,
  `80-redraft-ids/`, and the harness shape of `567/`, `2645-redraft-4688/` and `214-redraft-5773/`. Nothing under
  `tests/acceptance/18/`, and no history, PR or comment about #18.

## The surface under test

`stophold.test.ts`, end to end, one hub for the file:

1. A temporary HOME with `launchctl`, `systemctl` and `claude` stubbed on PATH. A first hub starts so that `deep setup`
   finds one answering, setup runs, and that hub is stopped by its PID.
2. Our foreground Stop entry in `~/.claude/settings.json` gets `"timeout": 60`, and nothing else in the file
   changes. The file is replaced by a rename, as an editor saves it, with no session running.
3. A second hub starts. Test 1 reads its `health` and wants a reading naming the stop hold that says broken, names
   60 s twice (the hold and the entry's timeout) and says the stop holds are watch-only. Test 2 runs `deep doctor
   --json` and wants a failed item for the stop hold whose evidence says broken and names both values.
4. Test 3: a Claude Code stand-in (`fixtures/claude.mjs`, the boundary we don't own) starts a session through setup's
   entries (SessionStart, UserPromptSubmit), asks through its own child `deep-hook mcp` (`deep_ask`, with PreToolUse
   and PostToolUse around it), then fires Stop, every entry run by `/bin/sh -c` as Claude Code runs it and stopped at
   its `timeout`. `deep_ask` waits its own 40 s and says it is still waiting,
   as it does at Claude Code's default MCP tool timeout. The stop must be let through within 30 s, with no decision,
   not cut off and not sent back. The ask is answered after that bound either way, so the stop of a hub that holds
   anyway ends as the answer comes.
5. Test 4 raises the entry to 65 s in the same hub's file: no stop-hold reading is broken, the hub's reading and
   doctor's ok item name 60 s and 65 s. Test 5 repeats 4 with a new session: the stop is still held after 30 s, and it
   ends before the 65 s cut once the ask is answered. Which route carries the answer, the held stop or the waiter, is
   not judged: the criterion asks only that stops are held again.

Anything the test needs and can't reach reads `BLOCKED:`: an unbuilt CLI or deep-hook, a setup that doesn't exit 0 or
writes no single foreground Stop entry, a hub that doesn't start, a doctor that prints no item, no deepbuild MCP server
registered, a `deep_ask` that returns no ask handle, an answer the hub refuses.

## Time

No 60 s sleep. The hold ends when the answer arrives: the held stop in test 5 is answered 30 s in. The only waits are
bounds marked `// deadline:`: 30 s to tell a let-through stop from a held one, the stand-in's own copy of Claude Code's
hook timeout, and caps on hub start, socket calls, CLI runs and cleanup. The repo's clock seam for the hold,
`DEEP_HUB_TEST_STOP_HOLD_MS`, is not set: it shortens only the hold the hub takes, under 30 s it would end a held stop
before the test can tell it was held, and the relation is judged on the 60 s hold anyway.

## After a fresh read

- `MCP_TOOL_TIMEOUT` is no longer set. Setting it broke the deep_ask relation as well, which the criterion doesn't
  describe. Each `deep_ask` now waits its 40 s, which adds about 80 s to the file.
- Test 5 no longer wants the held stop's reply to carry the answer. The criterion says stops are held again, and the
  test shows that from a stop still running past the bound. A product whose waiter delivers the answer passes.
- The bound is 30 s, up from 10 s. Neither the issue nor the design names a number for "at once". But a finite bound is
  the only way to tell a let-through stop from a held one, so I keep one, and I don't agree it should go. At 30 s,
  deep-hook start-up under load has room. The bound still sits well under the shortest hold it has to catch: the holds
  are 55 s with `holds-stop-anyway` and 60 s at a 65 s entry.

- Second return: the stand-in's transcript now sits where Claude Code writes it, under
  `~/.claude/projects/<cwd with each character other than a letter or digit as ->/<session>.jsonl`. The hub tells a
  Claude Code session by its transcript path under `.claude/projects/`, and a transcript outside that folder left
  every hook of the session unstamped.

## How to run

With the workspaces built (`npm run build --workspaces`) and `cargo build --locked -p deep-hook`:

```sh
npx vitest run tests/acceptance/18-redraft-stophold/
```

`lane.json` keeps it alone: it starts hubs and runs this checkout's `target/` deep-hook.

## Wrong programs

Line-form twins (`twins/<name>/lines.json`), all under `#18.cfd217f8` in `twins.json`:

| Twin | What it breaks | Fails at |
| --- | --- | --- |
| `holds-stop-anyway` | `server.ts` holds a Claude Code stop with the relation broken (the criterion's wrong program) | test 3, "let through within 30 s" |
| `timeout-read-as-default` | `claude-settings.ts` reads every entry's timeout as the facts' default, 600 s for Stop | test 1, "reads broken" |
| `hold-without-margin` | the relation holds when the hold merely fits, 60 s within 60 s | test 1, "reads broken" |
| `reading-drops-timeout` | the broken reading names the hold but not the entry's timeout | test 1, "names both values" |
| `doctor-skips-relation` | `deep doctor` lists no Claude Code timing relation | test 2, "has an item" |
| `health-skips-stop-hold` | the hub's health leaves the stop-hold relation out | test 1, "names the relation" |
| `relation-read-once` | the hub reads the relation at its first stop and never again | test 5, "still held 30 s on" |

## What I ran

Static checks only, on this machine (no test, hub, cargo or build was run; nothing here has been run against the
product):

- `node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/18-redraft-stophold/tsconfig.json`: exit 0
- `node scripts/comment-ratchet.mjs`: PASS, exit 0
- `node scripts/wait-ratchet.mjs`: PASS, exit 0
- `node scripts/alone-lint.mjs`: PASS, exit 0
- `node scripts/loads-lint.mjs`: exit 1, on one finding in `tests/acceptance/284/helpers.ts`, already on the base;
  none in this folder
- `node scripts/twins-lint.mjs --listed`: PASS, exit 0

The twins were not laid or compiled here: each edit's `find` lines were checked to match exactly one place at the base,
and each `wrong` keeps every name it leaves in use, but `tsc` was not run over `packages/hub` with them laid.
