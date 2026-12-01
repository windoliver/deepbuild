# Acceptance tests for #1893: deep-hook reads its agent and tool tables from rules.json

Written first, by a job that saw only issue #1893 (its body and its one comment, which decides which side is right
where the tables differ and gives rules.json's `tools` and `agents` shapes), the design sections it links (Hook
protocol (deep-hook and the hub); What each agent gives us, and the limits we design around) and base commit
`0899f101d`. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft.

## How to run

```sh
npm ci                                    # once, if node_modules is missing
npm run build --workspaces                # the hub comes from packages/cli/dist/main.js
cargo build --locked -q -p deep-hook      # warm the binary; each file builds it too (budget.test.ts also --release)
npx vitest run tests/acceptance/1893/ --no-file-parallelism
```

- Files must not run side by side: every file builds deep-hook with cargo, budget.test.ts times it, and the two suite
  files run whole suites that build it and start hubs. `lane.json` runs the folder alone and budget.test.ts in the
  timed set.
- Every test makes its own folders under `/tmp/dh1893-*` (a Unix socket path must fit in 104 bytes on macOS), sets
  `HOME` to one of them for every process it starts, and never touches the real `~/.deepbuild`. It stops only
  processes it started, by PID. A child never inherits `DEEP_*`, `CLAUDE*`, `CODEX*`, `CURSOR*`, `GROK*` or billing
  variables.
- budget.test.ts needs `rustc` (the native no-op floor). Its numbers count only on a reference Mac
  (`crates/deep-show/reference-macs.json`) on mains power, not in Low Power Mode, thermally nominal and loaded below
  its core count; anywhere else they are printed and the test is skipped as INCONCLUSIVE.
- The suite files spawn vitest with `--root tests/acceptance/316` and `--root tests/acceptance/1503` as those suites'
  READMEs do; vitest leaves its cache in each folder's `node_modules/.vite/`.

## Criteria, tests and how each fails on the base

| Criterion | Test | On base `0899f101d` |
|---|---|---|
| `#1893.079e5e51` A test lists every agent, caller and path-carrying tool input deep-hook knows and every one the facts list, and fails on any difference, naming it. It fails on the merge base with today's differences | `differences.test.ts`: deep-hook, reading the rules.json the hub wrote, knows exactly what the facts list | Fails naming today's differences: `Grep tool_input.path path reads plain` and `grep`/`find`/`ls tool_input.path path reads pi` (deep-hook knows them, the facts don't list them); `shell tool_input.command command` (the facts list it, deep-hook doesn't know it); `claude-code late rewrite`, `codex late deny`, `grok runs claude-code when GROK_HOOK_EVENT` / `GROK_SESSION_ID`, `cursor runs claude-code when CURSOR_VERSION` / `CURSOR_PROJECT_DIR` (deep-hook knows them, the facts list none) |
| | `differences.test.ts`: the facts list what the issue decided | Fails: the facts miss the Grep, grep, find and ls paths (and, past that, there is no `adapters/hooks.facts.json` and the hub writes no `agents` member) |
| `#1893.ccda1246` A path guard holds for a tool input added only to a facts file, with no Rust edit | `facts-only.test.ts`: a write tool `Stamp` added only to claude-code.facts.json, through deep-hook's real hook | Fails: the hub writes no `tools` member naming Stamp (and deep-hook lets Stamp's write into the guarded folder through) |
| | `facts-only.test.ts`: a read tool `peek` added only to pi.facts.json, through deep-hook's match mode | Fails: peek's read of the guarded folder matches no guard |
| `#1893.99b71e47` The hook's time reading stays within its budget | `budget.test.ts`: a forwarded PreToolUse reading the tables stays within 10 ms at p95 over a native no-op | Fails before any timing: the rules.json the hub wrote has no `tools` or `agents` member, so there is no table reading to time |
| `#1893.f724b383` #316's and #1503's suites pass unchanged | `suite-316.test.ts`, `suite-1503.test.ts`: the folder is unchanged against the merge base with origin/main and its suite exits 0 | Passes on the base where those suites pass there: this is a regression criterion, so it has no failure on the merge base. Its wrong program would be a change that breaks those suites, or an edit to them |

## How the tests read each side

**The facts' list** of tool inputs is read from every `adapters/*.facts.json` at run time, by the comment's rule:
a tool whose `toolKinds` kind has a `toolDetail.command` field carries a command; a tool in `toolDetail.paths`
carries a path it reads when its kind is read or search and writes otherwise, in pi's path form when the file's
`agent` is `pi`; a tool in `patch.tools` carries a patch in `patch.command`. `mcp__` tools are left out: their
paths come from mcp-servers.facts.json, which this issue doesn't move. Each is a line such as
`Grep tool_input.path path reads plain`. The facts' list of agents and callers is rules.json's `agents` member as
the hub wrote it from `adapters/hooks.facts.json`, in the comment's shape: `{"late": "rewrite" | "deny"}` gives
`<agent> late <how>`, and `{"runs": <agent>, "env": [...]}` gives `<caller> runs <agent> when <variable>` per
variable.

**What deep-hook knows** is read only from its behavior, with the rules.json the hub wrote when it started
(`deep hub run` on a temp home holding the shipped entries and `setup-finished.json`, read once it prints its ready
line), never from its source:

- Tool inputs: three `watch` entries (`read:<probe>/*`, `write:<probe>/*`, `run:zzprobe1893`) are added to that
  rules.json, and `deep-hook match` reads every tool the facts name (and a few more names, such as `Grep`, `ls`,
  `shell`, `Glob`) with each field the facts name (and `command`, `file_path`, `notebook_path`, `path`, `filePath`,
  `pattern`, `target`), holding in turn a path in the probe folder, that path after `@` (pi's form drops it), a
  command running `zzprobe1893`, and a patch updating the probe file. The run entry matching makes a command; else a
  path entry matching the plain path makes a path (writes when the write entry matched, else reads; pi's form when
  the `@` path matched too); else the write entry matching the patch makes a patch.
- Agents treated apart: with the hub paused (SIGSTOP), so it is up but late, `deep-hook <agent> PreToolUse` runs
  `cargo build` (a shipped heavy command) for each hook agent (`claude-code`, `codex`, `paseo`, `pi`, `opencode`,
  `cursor-agent`, and every agent the hub listed with `late`). A reply whose `updatedInput.command` starts
  `deep lease` is `late rewrite`; exit 2 naming `deep lease -- cargo build` is `late deny`.
- Callers: for each variable (`GROK_HOOK_EVENT`, `GROK_SESSION_ID`, `CURSOR_VERSION`, `CURSOR_PROJECT_DIR`,
  `CLAUDECODE`, and every one the hub listed), `deep-hook claude-code PreToolUse` (or the agent the hub listed it as
  running) runs a Read with that variable set; the agent its spooled request names, when another, is the caller.

## Readings the issue leaves open, and what these tests take

- The hub writes `tools` and `agents` into rules.json by the time `deep hub run` says ready, as it writes the
  shipped entries back then. A hub that wrote them only on `deep guard add` or `deep setup` would fail here.
- rules.json's `tools` is keyed by tool name, as the comment gives it; facts-only.test.ts and budget.test.ts read
  only that a key exists (`Stamp`, any), not the shape of its value, and budget.test.ts reads that `tools` and
  `agents` each have a key.
- The facts-only tests read the facts from `DEEP_HUB_TEST_FACTS` (the test-only folder the hub's adapters already
  read instead of `adapters/`): a copy of every `adapters/*.facts.json` with one tool added. Its control is the same
  copy without the addition, read by the same deep-hook build.
- "Its budget" is deep-hook's hook overhead budget, 10 ms at p95 on top of process start (#17, as #304's suite
  judges it), measured the way #304's budgets test does: five runs of interleaved spawn-to-exit timings against a
  native no-op, judged PASS when every run is within it, FAIL when every run is over it by more than the runs'
  spread (at least 5%), else INCONCLUSIVE. The cost of the tables (the same rules.json without them) is printed, not
  judged.
- "Unchanged" is read as no difference in the suite's folder against `git merge-base HEAD origin/main`, committed or
  in the working tree; "pass" is vitest exiting 0, as each suite's README runs it.

## Files

- `helpers.ts`: temp homes, the hub started by `deep hub run` and stopped or paused by its PID, deep-hook built and
  run as a hook entry runs it or in `match` mode, the facts read and copied, the probes, and the timing judgement.
- `differences.test.ts`, `facts-only.test.ts`, `budget.test.ts`, `suite-316.test.ts`, `suite-1503.test.ts`: one
  criterion each, the last two sharing one.
- `lane.json`: the folder runs alone; budget.test.ts in the timed set.
- `tsconfig.json`: `node node_modules/typescript/bin/tsc -p tests/acceptance/1893/tsconfig.json` type-checks them.
