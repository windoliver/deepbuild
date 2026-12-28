# #3389.c0c50375, blind redraft: one more session beside 60 at rest

This folder is the blind redraft of #3389's criterion `#3389.c0c50375`. It was written from the issue's text, the
design's sections it links (One event log, with tables built from it; Numbers version 0 has to hold) and the base
commit `587836859`, with no sight of `tests/acceptance/3389/` or of how the change was made. The implementing agent
doesn't edit these files (AGENTS.md, Proof). A dispute goes to another blind redraft.

The criterion: "With 60 sessions in the record and none at work, one more session prompts, edits, stops with a claim
judged to a verdict, raises an ask that is answered from the CLI, and ends. Every state pass from its first hook to its
end reads that session alone, and it ends in the state and row the merge base gives it. On the merge base a pass reads
the 60 others, and the test fails, naming the append before it."

## What it proves

`one-session.test.mjs` has one test, `#3389.c0c50375 ...`:

1. A hub of this checkout (`deep hub run`) starts on a home of its own under `/tmp/dh3389-*`, with its read log on
   (`DEEP_HUB_TEST_READS`, #823: one line a read, its SQL with its bound values), a stub OS confirmation
   (`DEEP_HUB_TEST_CONFIRM`) and a definition handed for the prompt (`DEEP_HUB_TEST_DRAFTS`, as
   `benchmarks/hub-churn.mjs` hands one). The work folder is a git repo with `src/value.mjs` and the check
   `.deepbuild/checks/value.sh`.
2. 60 sessions start and end through their `SessionStart` and `SessionEnd` hooks, under one stand-in agent process (a
   `sleep`), and `inbox.read` returns once no state pass is under way or due. None is at work.
3. The read log's size is noted, and one more session, under a stand-in agent process of its own (a relay to the hub's
   socket, as hub-churn's killed sessions use), goes through: `SessionStart`; a typed prompt (`UserPromptSubmit`) whose
   definition locks; an `Edit` (`PreToolUse`, the file written, `PostToolUse`); a `Stop` whose claim (`claim.made`) is
   judged to a verdict (`verdict.made`, any outcome but PENDING; stopped again each 15 s until then, as an agent
   sent on stops again); `deep_ask` over its MCP connection, answered by the real CLI, `deep inbox answer ask:<id> a`,
   and `deep_ask` returning; `SessionEnd`. Then `inbox.read` again.
4. A state pass is a read of the `sessions` table as `sessionStates` makes it (`FROM sessions s ... WHERE s.last_seen IS
   NOT NULL`). Nothing else in this test reads the table that way: no `deep status` or list is asked for. The sessions a
   pass read are the 61 whose IDs (or their letters) its bound list names; a read with no `json_each` list read every
   session. Every pass logged from the first hook to after the end must read only the new session, and at least one
   must read it. Otherwise the test fails, naming how many passes read others, the first such pass's time and how many
   of the 60 it read, and the newest append in the record (not `session.state` or `row.set`, which passes make) at or
   before that time: its kind, `log_pos`, session and subject.
5. The state and row it ends in: the newest `session.state` of the session (`state`, `cause`) and its rows in the
   `rows` table (its `session:` row and any row whose `session` it is), read from the record's `ledger.db` once the hub
   has stopped.

## Where the merge base's state and row come from

On the merge base, the pass after every append of no session reads every session (the issue: `touched = 'all'`), so
the state and row it gives each session are those of a whole pass. A hub's first pass at its start is a whole pass on
any commit. So the test copies the stopped hub's `~/.deepbuild` (its record) to a second home, starts a hub of the same
checkout on it, waits behind its first pass (`inbox.read`), stops it, and reads the same `session.state` and rows from
the copy: a whole pass appends a `session.state` or `row.set` only where its reading differs from what the record holds.
The two must be equal. It needs no second checkout: the values are produced by the checkout under test, from the record
the test itself made, every run.

## The planted programs

`twins.json` names two, each a whole-line replacement in `packages/hub/src/session-state.ts` at `587836859`:

- `append-of-no-session-reads-every-session`: every append of no session makes the next pass a whole one, as on the
  merge base (`if (!session && !own) this.touched = 'all';`). The check's run, the answer's delivery and the other
  appends of no session in the session's life make passes that read all 61, and the test fails, naming the append
  before the first.
- `names-lead-to-every-session`: the sessions an append's names lead to are every session in the record, so a pass
  after the prompt's task or the claim reads all 61.

## How to run

```sh
npm ci && npm run build --workspaces
cargo build -p deep-hook
node --test tests/acceptance/3389-redraft-c0c50375/one-session.test.mjs
```

The hub refuses to start without `deep-hook` built. It needs `/usr/bin/perl`, `/bin/sleep`, `/usr/bin/git` and `ps`.
It takes a few minutes: 120 hooks for the 60 sessions, then the one session, whose verdict waits on its check's run.
Each hub, stand-in agent and CLI it starts is stopped by its PID, and both homes are removed afterwards. A checkout
that isn't built, a hub that doesn't start, a step the hub doesn't answer within its time or a refusal fails the test
with `BLOCKED` at the head of its message; a log with no pass that read the session fails it with `INCONCLUSIVE`.
None of these passes.
