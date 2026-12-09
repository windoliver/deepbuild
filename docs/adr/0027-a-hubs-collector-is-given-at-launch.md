# 0027: A hub's collector is given at launch

Status: accepted. These are the decisions that the comments #3554 added to main on 2026-11-29 held and that were written nowhere else; the comments are gone, as [0001](0001-code-carries-no-comments.md) asks.

## The collector's flag (#3439)

- **Whoever starts a hub passes the collector's flag.** `packages/hub/src/settle.ts`, `COLLECTOR`. The flag gives every thread of a process its collector, and Node takes it only when the process starts.
- **A checkout's hub gets the flag from its service; an installed one from its own `deep`.** `packages/hub/src/service.ts`, `startHub`, the hub's program.
- **A checkout's MCP server is given the flag as a checkout's hub is.** `packages/hub/src/setup.ts`, `mcpServer`.
- **The benchmark launches the hub as its login service does.** `benchmarks/hub.mjs`, `LAUNCH`. Both give `--memory-reducer-gc-count=0` beside the collector's flag, so the hub never relaunches to add it ([0069](0069-the-hub-commits-in-batches-and-idles-without-timers.md)).
- **Every thread has the collector, or none does.** `packages/hub/src/settle.ts`, `collects`, which says whether this process was launched with it.
- **Shedding without the collector collects nothing and never throws.** `packages/hub/src/settle.ts`, `shedStartup`, which sheds this thread's start-up garbage.
- **A hub launched without its collector says so in one reading a process.** `packages/hub/src/runs.ts`, `Runs.open`. Such a hub keeps each thread's start-up garbage.
- **No code under `packages/` names `setFlagsFromString`.** `scripts/repo-rules.mjs`, `checkFlags`. Node's own words on `v8.setFlagsFromString` after the VM has started are that it may crash, lose data or do nothing. Any line of code that names it fails, so a call through another name or a member fails too. A tracked file deleted from the working tree is skipped.

## What setup records for Codex

- **A table already there is left as it is.** `packages/hub/src/setup.ts`, `installCodex`. The record keeps naming the server the table holds, so undo matches what was written.
