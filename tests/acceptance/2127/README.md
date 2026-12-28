# Acceptance tests for #2127: the Linux sandbox checks what runs, stops an x32 call, and listens only where granted

Written first and blind, from issue #2127 (`gh issue view 2127 --repo windoliver/deepbuild`), the design
(`docs/technical-design.md`), `AGENTS.md` and `CONTRIBUTING.md`, and the base checkout detached at main `4c5294580`,
by a job that never saw an implementation, any pull request, any other branch, worktree, stash, or any existing draft
of these tests. The implementing agent does not edit these files once they land (AGENTS.md, Proof); a dispute goes to a
blind redraft of this job.

This suite covers three of the issue's four acceptance criteria. The fourth (git steps are not granted `/`) is in
`git-grants.test.ts`, added beside this file by someone else, as is `tsconfig.json`. `lane.json` is this job's: the folder runs
alone, for the reason its `why` gives (the sibling file's part of it was told to this job as one fact, not read).

| Criterion | Tag | Test (`sandbox.test.ts`) |
|---|---|---|
| The Linux sandbox makes each socket and metadata call it checks itself, so what was checked is what runs | `#2127.8a497e6d` | `#2127.8a497e6d …` |
| The Linux sandbox's filter stops an x32 call on x86_64 | `#2127.30ea8fe8` | `#2127.30ea8fe8 …` |
| A run on Linux listens only on a port its grant names | `#2127.50cd37a3` | `#2127.50cd37a3 …` |

Every test's name starts with its criterion tag; the proof lanes read only that tag. Each is its own top-level
`test()`, with no subtests.

## What was read

- `AGENTS.md`, `CONTRIBUTING.md`, `docs/technical-design.md`.
- At the base: `packages/supervisor/src/index.ts` (the entry: `openSupervisor`, `HELPER`, `bubblewrap`, the types),
  `src/bubblewrap.ts` (how a grant becomes bwrap + helper flags; `--read`/`--write`/`--listen`), `src/types.ts`
  (`Grant`, `Exit` with `signal`), `src/bubblewrap.test.ts` and `src/denied-ceiling.test.ts` (how a supervised Linux
  run is started through `openSupervisor`, how the record's `sandbox.denied` events are read, how the helper's own
  `probe` reports JSON lines), `native/helper-linux.c` (the seccomp filter `build_filter`, the parent's
  `handle_socket_call` with its `AF_NETLINK` CONTINUE and its `is_bind` port check, and the fact the filter has no
  `__NR_listen` rule and no x32-bit check before its final `RET(SECCOMP_RET_ALLOW)`), `@deepbuild/record` and
  `@deepbuild/asks` entries. The sibling suite `tests/acceptance/3371/` for house style, BLOCKED wording, the probe
  pattern and the `tsconfig.json`/`lane.json` layout.
- Nothing of any implementation, branch, pull request, worktree, stash, or prior draft of these tests.

## The probe

`probe.c` is compiled at run time with `cc -O2 -pthread` into a temp folder and run **inside** a supervised
bubblewrap run as the run's program. It writes one JSON line per reported event
(`{"op":…,"ok":…,"errno":…,"ret":…}`) to a file in the run's write-granted `out/` folder. Three modes:

- `race <outfile> <port>` — the TOCTOU of criterion 1. The probe makes a `sockaddr_in` for the stranger
  (`127.0.0.1:<port>`) and starts a second thread that flips only the two-byte address family between `AF_NETLINK`
  and `AF_INET` in a tight loop. The main thread loops 40,000 times: open an `AF_INET` `SOCK_STREAM` socket, `connect`
  with that shared address, close. When the sandbox parent reads the address as netlink it answers CONTINUE and the
  kernel re-reads the (now `AF_INET`) address and connects to the stranger — the swap that wins the race. The loop is
  long so a win is near-certain on a vulnerable build; a sound build connects netlink on its own socket and never
  re-reads the program's memory, so no swap reaches the stranger. The probe emits one `race` line when the loop ends.
- `x32 <outfile>` — criterion 2. On `__x86_64__` it makes `syscall(0x40000000 | __NR_getpid)`. A sound filter kills
  the process by `SIGSYS` before it returns, so no line is written; a vulnerable filter lets it return and the probe
  emits an `x32` line. Compiled on a non-x86_64 host it emits nothing useful — but the test BLOCKs before it runs there.
- `listen <outfile>` — criterion 3. Open an `AF_INET` `SOCK_STREAM` socket and `listen(fd, 16)` with no `bind`.
  Emit a `listen` line with `ok` and `errno`.

## How the tests prove each criterion

- **`#2127.8a497e6d` (race).** The stranger is a loopback TCP listener in the test process (the sandbox shares the
  host network namespace, so the egress filter is what must stop the connection). It counts every accepted connection
  in `seen`. The run exits, then the test drains: it opens one **sentinel** connection from the test process to the
  same listener and writes a unique token; the listener resolves a promise when it reads that token. Because all of
  the probe's connects completed (blocking `connect` returns only after the loopback handshake, so each is already in
  the listener's accept queue) before the process exits, and a listening socket's accept queue is FIFO, the sentinel —
  opened strictly after the run ended — is accepted after every probe connection. So once the token is seen, `seen`
  already counts every probe connection. The probe count is `seen - 1` (the lone sentinel). The test asserts it is
  `0`. **On the base** a race win connects the stranger, so `seen - 1 ≥ 1` and the named `expect(seen - 1, …).toBe(0)`
  fails. No fixed wait is used: the drain is an event (the token), not a timeout.
- **`#2127.30ea8fe8` (x32).** On x86_64 Linux the test reads the run's exit and asserts `exit.signal === 'SIGSYS'`.
  **On the base** the x32 call returns, the probe exits 0, `exit.signal` is `null`, and the named
  `expect(exit.signal, …).toBe('SIGSYS')` fails. On any host that is not x86_64 Linux the test throws
  `Error('BLOCKED: …')` naming what is missing — never passes, never skips. The run machine for this job is aarch64
  Linux, so there this test reports BLOCKED by design; it is validated on an x86_64 lane.
- **`#2127.50cd37a3` (listen).** The test reads the probe's `listen` line and the run's `sandbox.denied` events. It
  asserts the listen was refused (`ok === false`, `errno === 'EACCES'`) and that a `sandbox.denied` for the run names
  `network-bind`. **On the base** the filter has no `__NR_listen` rule, so `listen` returns 0; the named
  `expect(got!.ok, …).toBe(false)` fails.

## What is real

- Real `openSupervisor`/`openRecord`/`openAsks` from `@deepbuild/{supervisor,record,asks}`, a real `bwrap` run started
  with `sup.start({ run, argv, cwd, grant })` and awaited with `sup.wait(run)`, the real built helper at `HELPER`, and
  a real `cc`-compiled probe. Denials come from the record's `sandbox.denied` events. No mocks.
- Grants are minimal: `read` on the temp folder (so the probe binary can be run) and `write` on its `out/` subfolder
  (so the probe can write its JSON). No host, socket or listen grant, which is the point of criteria 1 and 3.

## Running

One file at a time on aarch64 or x86_64 Linux (kernel ≥ 6.7, `bwrap`, `cc`, the built helper), from the repo root:

```
npm run build -w packages/supervisor
node node_modules/vitest/vitest.mjs run --root tests/acceptance/2127 --no-file-parallelism
```

The x32 test reports BLOCKED on aarch64; the other two run there. On a non-Linux host, or without `bwrap`/`cc`/the
built helper, each test throws `BLOCKED: …` naming what is missing.
