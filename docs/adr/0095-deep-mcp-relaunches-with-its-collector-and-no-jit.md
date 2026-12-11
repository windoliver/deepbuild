# 0094: deep mcp relaunches with its collector and no JIT

Status: accepted (#2677). Criterion 4 holds an idle `deep mcp`, the command `node packages/cli/dist/main.js mcp` started with no flags, at 16.5 MB, within 4 MB of a Node process that loads nothing, and at a 19 MB peak (`tests/acceptance/2677/sessions.test.ts`). The decisions below are the ones written nowhere else.

## The relaunch

- **A `deep mcp` started without the collector replaces itself with one that has it, before it reads a line.** `packages/hub/src/settle.ts`, `relaunchCollectingWithoutJit`, the first thing `runMcp` in `packages/hub/src/mcp.ts` does. Node takes a V8 flag only at launch and no code names `setFlagsFromString` ([0027](0027-a-hubs-collector-is-given-at-launch.md)), so it relaunches with `process.execve` as the hub does ([0069](0069-the-hub-commits-in-batches-and-idles-without-timers.md)): same PID, arguments, environment and Node flags, and the stdin its client writes to. Where `process.execve` is missing (Windows) it runs as launched and collects nothing. One started with `--expose-gc` doesn't relaunch.
- **It adds `--jitless` beside the collector.** Any V8 flag voids the code cache of Node's built-ins, so the relaunched process compiles them from source, and the collector alone left an idle `deep mcp` at 17.2 MB. Without the JIT it held 16.5 MB in the same interleaved runs on a loaded Mac. Its work is JSON and socket reads and writes, done in V8's and libuv's built-ins, where compiled code gains nothing over a session's life. It also turns off WebAssembly, which nothing `deep mcp` loads uses.
- **It collects again each time it has answered a `tools/list`.** Reaching the hub for its list and reading it are a session's start too, as loading Codex's settings is (`named`). In interleaved runs that took an idle `deep mcp` from 16.5 to 15.9 MB.
- **A start costs a second Node start**, about 100 ms on an idle Mac and up to 400 ms under load.

## What an idle deep mcp loads

- **No record store and no crypto.** `packages/hub/src/remote.ts` loads `identity.js` and `people.js`, and with them SQLite and `node:crypto`, in `dial` and `joinCommand`, not when `deep mcp` asks whether its folder joined a hub on another machine. `paths.ts`, `wire.ts`, `plant.ts` and `packages/record/src/ids.js` reach `node:crypto` through `process.getBuiltinModule` where they hash or draw random bytes.
- **`node:fs` through `process.getBuiltinModule` in every module `deep mcp` loads.** An `import` of `node:fs` makes Node's module facade read every export, `fs.promises` among them, which loads the promise API, readline and the REPL's history: 15 built-ins and about 0.4 to 1 MB once a flag voids the code cache. `packages/hub/test/startup-memory.test.ts` holds that starting and listing the tools loads neither SQLite nor `node:crypto`.
- **The codes' pages and the starter examples load at `resources/list` and `resources/read`; this build's tool list is made only when the hub's isn't used.**
