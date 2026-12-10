# Acceptance tests for #3525 (redraft 2): two criteria

Written blind from issue #3525 (body, Scope, criteria), `docs/technical-design.md` and the base commit `b134dd38f`,
by a job that saw no implementation. The implementer doesn't edit these files (AGENTS.md, Proof); a dispute goes to a
blind redraft.

Only two criteria are covered here:

| ID | Criterion (short) | File |
|---|---|---|
| `#3525.db140e2e` | a stand-in plan-mode client sends `list`, `field`, `read`, `word`: all four answer | `plan-mode.test.ts` |
| `#3525.92738dfb` | with a `deep_wait` held, four lookups sent together answer before it ends, as alone; planted swapper fails naming both IDs | `together.test.ts` |

## Run

```sh
npm ci && npm run build --workspaces      # the CLI: deep hub run, deep mcp
cargo build -p deep-show                  # the hub's canvas core, which answers deep_kinds
node node_modules/vitest/vitest.mjs run --root tests/acceptance/3525-redraft2 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/3525-redraft2/tsconfig.json
```

Each test starts a real hub (`deep hub run`, #806's `startHub`) in a temp home under `/tmp/dh806-*`, with a seeded open
ask per session (#26's seed), and Claude Code agent stand-ins (#806's `Stand`) whose own `deep mcp` is their child, so
calls bind to their session. Every call is a raw JSON-RPC line on that `deep mcp`'s stdio (#2898's `Bound`). Processes
are stopped by PID (#806's `cleanup`). Each test passes its own timeout (900 s); the suite takes a few minutes, most of
it two `deep_wait`s the hub ends itself after 40 s. Nothing leaves 127.0.0.1. No `lane.json`: no shared resource, no
build, no timed assertion.

## Surfaces and readings

- **The four lookups** and their arguments, chosen from what the base's canvas core answers
  (`crates/deep-show/src/kinds/replies.rs`, `kinds_reply`): `list` (no other field); `field` with path `slab@1.size`
  (a kind and field the build lists); `read` with guide `canvas-working-order` (a guide of the installed gallery,
  `crates/deep-show/gallery/gallery.json`); `word` with `BoxGeometry` (an alias of the shipped `familiar` pack, which the
  hub checks and installs on the first `deep_kinds`, `packages/hub/src/packs.ts`). Every other property of the listed
  `inputSchema` is sent as null, since the schema requires every field; the arguments are built from the listed schema,
  so a change that drops the `fetch` fields still gets a valid call.
- **"Answers"**: a tool result without `isError`, with a value, and for `field`, `read` and `word` its text holds
  `slab@1.size`, `canvas-working-order` and `mapped` (the word's state) respectively, so a refusal or a `no_match` is
  not an answer.
- **The plan-mode stand-in** (`helpers.ts` `PlanModeClient`): reads `tools/list` once and holds (never sends) any call
  to a tool whose listed `annotations.readOnlyHint` isn't `true`, the rule `adapters/claude-code.facts.json`
  `mods.holdsWhen` states for the `plan` case (checked first, `BLOCKED` if the facts no longer say it). The test fails
  naming the first held form; on the base that is `deep_kinds list`, since the base lists `readOnlyHint` false.
- **Sent together** (`together.test.ts`): each lookup is first sent alone, twice (`BLOCKED` if alone it doesn't answer or
  doesn't give the same bytes twice). Then `deep_wait` on the session's open ask is sent, and right after it the four
  lookups in one go, each with its own request ID; each must answer before the wait's reply arrives, with the bytes
  (`result` JSON) it gave alone. The wait must come back as a held wait, not a refusal, and must have been held at
  least 5 s (`BLOCKED` otherwise). Since a client only sends calls side by side that are listed read-only (issue), the
  test first asserts `deep_kinds` is listed read-only; on the base it fails there.
- **The planted server** (`fixtures/swap.mjs`, loaded into a real `deep mcp` with `node --import` in a second session of
  the same hub): it wraps only the server's stdout. A `tools/call` reply (a `result` with `content`) is held up to
  1.5 s; if a second one goes out in that time, the two go out with their `result`s swapped, each keeping its own ID,
  and a lone reply goes out unchanged when the time is up, so its alone calls (sent one after another) pass. The first
  draft of this plant tracked pending `deep_kinds` requests from stdin `data` events, but `deep mcp` reads fd 0 with
  `fs.read`, so it saw no request and swapped nothing; this one depends on no way of reading stdin. The same check run
  on it must give a failure naming both request IDs. No twin is used.

## Open points not settled

- Whether the change's `deep mcp` lists `readOnlyHint` is all the stand-in reads; it doesn't model Claude Code's other
  holding cases (managed settings, logins).
- "Each answer before the wait ends" is read as each reply arriving at the test before the `deep_wait` reply does; no
  time bound beyond that.
- `word`'s answer is required to be `mapped`; if the change stops shipping the familiar pack the test fails there.
