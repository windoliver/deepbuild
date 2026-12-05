# Acceptance tests for #4395: indexed projections, a rules.bin deep-hook reads without parsing, no sqlite3 shells in deep-show

Written first, blind, from issue #4395 (its three findings, Scope, three acceptance criteria and Proof line), the design
sections it links (One event log; Hook protocol; Numbers version 0 has to hold), `AGENTS.md` and the base commit
`5aee25592`, by a job that never saw an implementation. The implementing agent doesn't edit these files (AGENTS.md,
Proof); a dispute goes to a blind redraft of this job (design: Dogfooding). Node's test runner and built-ins only; the
files hold no comments, so what they would say is here.

| AC | Test file | Tests |
|---|---|---|
| AC1 | `plans.test.mjs` | the query plans of `inbox.read`, `sessions.read`, `status.read`, `ask.card` and `changes.read` (a claim with its runs and verdicts) on the 30-day record; the planted schema with no `asks(status, deadline)` index |
| AC1 | `budget.test.mjs` | `inbox.read` and `sessions.read` under 2 ms p95, and at least 10x faster than with every hot-table index dropped |
| AC2 | `hook.test.mjs` | `rules.bin` read in under 100 us and `config.json` opened at most once per warm `PreToolUse` with 100 guard entries; fail closed on `rules.json` unreadable, `rules.bin` stale, corrupted or cut; the planted hook `plant-stale-rules-bin` |
| AC3 | `serve.test.mjs` | `crates/deep-show/src/serve.rs` has no `Command::new("sqlite3")` and no SQL built by `format!`, `push_str`, `String::from` or `'` → `''` quoting; the same check on the base's file must find all of them |

AC3's "passing all deep-show serve/recording/status tests unchanged" is proved by the suites that already hold them,
`tests/acceptance/402/streams.test.ts`, `tests/acceptance/990/status.test.ts` and `tests/acceptance/990/taste.test.ts`,
run unchanged; this suite doesn't copy them.

## Run

Node 24 or later, the checkout built (`npm ci && npm run build --workspaces`), cargo on `PATH`, and `cc` (Xcode's
command line tools). macOS only for `hook.test.mjs`: it watches deep-hook's file opens through a small library it
builds from `opens.c` and loads with `DYLD_INSERT_LIBRARIES`.

```
node scripts/throttle.mjs test -- node --test --test-concurrency=1 'tests/acceptance/4395/*.test.mjs'
```

`hook.test.mjs` builds deep-hook three times (debug, release, and debug with `--features plant-stale-rules-bin` into
`target/plant-stale-rules-bin`). `plans.test.mjs` and `budget.test.mjs` each write a record of about 100,000 events under
`/tmp/r4395-*` (about 30 s) and start `deep hub run` on it. `lane.json` runs the folder alone; `budget.test.mjs` and
`hook.test.mjs` are timed and best effort under load (AGENTS.md, Delivery): a timing miss under load reads
`INCONCLUSIVE`, not a regression.

## The 30-day record (`helpers.mjs`, `buildRecord`)

Written through the record package's own `openRecord` and `append` with the contract fixtures' shapes, ending an hour
before now: 200 sessions over 30 days (the last 20 live), each with 25 `claim.made@3` and a `verdict.made@1` for each
(5,000 claims), 10 `ask.created@6` of which 5 are answered (2,000 asks, 1,000 open), and shell `tool.before`/`tool.after`
pairs to bring the total to 100,000 events (100,180 at the base).

## How the statements are found

The hub runs with `sql.cjs` preloaded (`node --require`, which also reaches its core worker). It wraps better-sqlite3's
`all`, `get` and `iterate` and logs each read statement's SQL, its bound parameters and the database file. Each surface is
called once to warm, then once more, and the statements that second call ran on `ledger.db` are the ones judged. Each is
planned with `EXPLAIN QUERY PLAN` and its own parameters on a read-only copy of the record. A plan row `SCAN <t>` or
`SCAN <alias>` whose table is one of the issue's hot tables (`events`, `asks`, `sessions`, `claims`, `runs`, `verdicts`,
`commits`, `turn_events`, `attempts`, `leases`, `wiki_claims`, `wiki_sources`, `session_files`, `returns`) is a SCAN,
`USING INDEX` or not. The issue names no intended SCAN, so every SCAN of a hot table counts. Each surface must also show
at least one SEARCH of a hot table. The timing in `budget.test.mjs` re-runs the same statements with the same parameters,
200 times after 3 warm runs, on the record and on a copy with every index on the hot tables but `events` dropped.

## Names this suite chooses

| Name | What it is |
|---|---|
| **an `asks` index whose first two columns are `status, deadline`** | how the planted schema finds the issue's `asks(status, deadline)` index: `pragma_index_list` / `pragma_index_info` on `asks`; the planted schema drops each such index from a copy of the record and plans the same statements |
| **`~/.deepbuild/rules.bin`** | the issue's path; the hub writes it next to `rules.json` when `deep guard add` installs entries. The suite reads its bytes only to corrupt, cut or restore them, so its format is the implementation's |
| **reads `rules.bin` in < 100 us** | from the `open` of `rules.bin` to its `mmap` or its `close`, whichever comes first, in each of 30 warm release-build `PreToolUse` runs, as `opens.c` sees them |
| **reads `config.json` at most once** | `config.json` opened at most once per `deep-hook claude-code PreToolUse` process |
| **stale** | `rules.json` edited to change one entry's match (`run:echo guard-0-call` → `run:echo ghard-0-call`), its mtime moved 5 s on, and `rules.bin` left as it was; a call only the edited entry matches must be denied |
| **corrupted** | every 7th byte of `rules.bin` from byte 8 XORed with `0x5a`; **cut**: its first half only. A call the 100th entry matches must be denied |
| **`plant-stale-rules-bin`** | a deep-hook cargo feature, the planted hook that ignores a stale `rules.bin` digest and matches against `rules.bin` as written. It must deny a guarded call while `rules.bin` is current and let the stale case's call through |
| **the guard entries** | 100 `fail_closed` block entries `test-guard-<i>`, matching `run:echo guard-<i>-call`, installed with `deep guard add` against a running hub on a home whose `rules.json` starts empty |

A call deep-hook denies is exit 2 or a `deny`/`block` decision on stdout, within 2 s.
