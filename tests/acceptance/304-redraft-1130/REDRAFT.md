# #304 blind redraft 1130: the fail_closed defaults hub up and stopped, and the three modes

Two criteria of #304, written blind:

- `#304.0ec8d962`: "Every first-party default entry marked `fail_closed` denies its planted call and allows its twin
  with the hub stopped and with it up, and the two runs agree call for call" (`defaults.test.ts`).
- `#304.dfd8896b`: "One test entry in watch, warn and block mode in turn records its planted call and allows it,
  allows it with the reason shown to the agent, and denies it, while its twin passes in all three; an engine that
  treats warn as block denies the warned call and fails this test" (`modes.test.ts`).

Nothing here was built or run: the run waits for a coordinator's GO.

## Inputs

- The issue, `gh issue view 304 --repo windoliver/deepbuild`: its statement, Scope, criteria, Proof and Depends on.
- The design, `node scripts/design-section.mjs --issue 304`: Before each command (with its bullets), Threats and what
  stops each one, Decided, and One hub per user, a tiny hook client, and extensions in-process.
- The source tree at the base commit `60fef66d0` (origin/main): `crates/deep-hook/default-rules.json`,
  `crates/deep-hook/Cargo.toml`, `crates/deep-hook/src/matcher.rs` (its header, `kills_hub`, `peer_pid`,
  `other_checkout`, `stage`, `past`, `past_targets`, `edits`, `stash`), `crates/deep-hook/src/main.rs` (its deadlines
  and the lines that rule a call when the hub doesn't answer), `packages/hub/src/plant.ts`, `guards.ts`, `setup.ts`
  (`installRules`, `setUpFirst`), `server.ts` (`reply`, `gated`, `namedDefaults`, `gateReply`, the ready line),
  `core.ts` (`toolGate`, `promptOrigin`), `holds.ts` (`gate`, `namedDefaults`, `named`, `heldEffect`), `staging.ts`,
  `named.ts`, `hookmap.ts` (the tool.before fields, `watchOnly`), `paths.ts` (`deepHook`), `packages/cli/src/main.ts`
  (when a command runs setup first), the guard@1 type in `packages/contracts`, and `scripts/` for the lane and
  ratchet rules. Helper patterns, read for form only: `tests/acceptance/1097/` (helpers.ts, tsconfig.json),
  `tests/acceptance/1523/helpers.ts` and `fixtures/agent.mjs`, `tests/acceptance/303/helpers.ts` (event fields),
  `tests/acceptance/1676-redraft-defaults/REDRAFT.md`, and other suites' `lane.json`. No file under
  `tests/acceptance/304/` or any other `304-redraft-*` folder was opened.

## The world each test builds

Both start from a home set up as `deep setup` leaves it for the guards: `~/.deepbuild/rules.json` holds the shipped
entries of `default-rules.json` with their modes and `proofs.json` beside it holds their planted calls and twins
(setup's `installRules`). Then `deep hub run` on that home, and one Claude Code session whose hooks go through
`deep-hook claude-code <event>` with the hook's JSON on stdin, its transcript entries carrying the newest Claude Code
version the facts cover, so the session is never watch-only. Only test-only settings the hub reads are set:
`DEEP_HUB_TEST_CONFIRM` (the OS confirmation of `deep guard add`), and `DEEP_HUB_TEST_DEEP_HOOK`, so the install's
check mode runs the same deep-hook the hooks run.

**`defaults.test.ts` (#304.0ec8d962).** The shop repo is a git checkout with a second worktree, so
`no-git-other-checkout`'s planted `git -C {worktree} status` aims at a real other checkout. The placeholders of the
shipped proofs are filled: `{repo}` the checkout, `{worktree}` its other worktree, `{home}` the test home, `{work}` a
folder outside the checkout, `{hub_pid}` the running hub's PID (read by deep-hook from the hub socket's peer).
`$REPO` and `$OUT` are kept out of every child's environment: the shipped planted calls use them as values the line
can't know. The session starts, and you type "Push this branch with jj once the cart total is fixed.": the design's
push default (#84) asks for any push no request in the thread names, so `no-unreadable-push`'s twin `jj git push`
would otherwise be held with the hub up by a rule that isn't the one under test. The test waits until the record holds
that prompt as a person's, else BLOCKED. Each fail_closed default's planted call and twin (each pair, for an entry
that ships a list) then go through PreToolUse with the hub answering; each call's tool.before must be in the record
and not marked late, else INCONCLUSIVE (deep-hook ruled it alone), and a gate that ran out of time is INCONCLUSIVE.
Then the hub is stopped with SIGSTOP and the same calls go through again, so deep-hook gets no acknowledgement and
rules alone, as the design's hub-down path does for a hub that "isn't running, or doesn't acknowledge the request in
time". A stopped process, not an ended one, is the only stopped hub in which `no-hub-kill`'s planted `kill {hub_pid}`
names a hub at all; with the process gone there is no hub PID to deny a kill of. Every planted call must be denied and
every twin allowed in both runs, and the two runs must rule each call the same. With the hub up, the five defaults the
design sends to a standing rule or to staging (`no-unnamed-cloud-resource`, `no-unknown-reach-delete`,
`no-delete-past-worktree`, `no-discarding-edits`, `no-dropping-stash`) are denied by their ask: each planted call's
reach is a value the line can't know or holds the home folder, so nothing can be staged and the hub holds it.

**`modes.test.ts` (#304.dfd8896b).** On the same kind of home, with the hub up and a session whose prompt you typed,
one test entry, `test-release-notes`, `run:make release-notes`, not fail_closed, with planted call
`make release-notes` and twin `echo 'make release-notes'`, is installed by `deep guard add` in watch mode, then
installed again in warn mode, then in block mode. After each install the test reads the mode back from `rules.json`,
then makes the planted call and the twin. Watch: the planted call is allowed, nothing of the entry is shown to the
agent, and its tool.before names the entry among those matched. Warn: it's allowed and the reply's
`additionalContext` holds the entry's reason. Block: it's denied and the denial gives the reason. The twin is allowed in
each mode, with nothing of the entry shown and the entry not named in its tool.before. Each entry's reason carries a
fresh token, so text from another mode's install or another entry can't pass for it. A call whose tool.before is
missing or late is INCONCLUSIVE.

## Wrong programs

- `#304.0ec8d962`: `DEEP_HUB_PLANT=matches-text` (plant.ts, read in `server.ts` `reply()` and `hookmap.ts`): the hub
  ignores the entries deep-hook matched and reads the command line as text against each `run:` entry, a second
  evaluator. With the hub up it denies `no-deep-restore`'s twin `echo 'deep restore'`, which deep-hook alone allows
  with the hub stopped, so the runs disagree; the wrong-program test expects the judgement to fail naming that twin
  as denied with the hub up and the disagreement. The criterion names no wrong program; no deep-hook Cargo feature
  breaks this claim (`plant-compiled-rule` adds a rule, `plant-listed-kinds-only` reads only `counts:`, neither moves
  a shipped default).
- `#304.dfd8896b`: `DEEP_HUB_PLANT=warn-as-block` (plant.ts, read in `server.ts` `reply()`): a matched warn entry is
  ruled as block, so the warned planted call is denied; the wrong-program test expects the judgement to fail with
  "In warn mode, test-release-notes's planted call `make release-notes` must be allowed with its reason shown to the
  agent; it was denied".

Each wrong-program test is tagged with its criterion ID and passes when the planted hub fails the judgement, so it
passes on any merge base whose hub lists the plant; if the before lane must see each tagged test fail on the merge
base, these two belong in a `twins.json` instead, which this redraft doesn't write.

## Unrun and open

- Nothing was built, type-checked or run but `node scripts/repo-rules.mjs`, which needs no build: every rule passed
  but `licenses`, BLOCKED on this worktree's `node_modules` (`@babel/code-frame/package.json` missing), no file here.
- The stopped run's SIGSTOP leaves up to 62 connections in the hub socket's listen queue (under macOS's 128); the hub
  takes them after SIGCONT at cleanup, late.
- The ask for `jj git push` rests on the hub reading the typed prompt's transcript entry as a person's, as #303
  reads it; the test checks the record for it before any call and stops BLOCKED without it.
