# Acceptance tests for #5869: the shipped relay under load

Written blind from issue #5869 ("The shipped relay under load: 8,192 connections held, a wait that costs only what is
ready, and the count where one relay is full"), the three design sections it links (Relay protocol; Net: relay protocol
`relay@1`; Net: relay and Join) and base commit `b15d8b1968`, by a job that never saw an implementation. The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design:
Dogfooding).

## What it proves

| Criterion | ID | Test | File |
| --- | --- | --- | --- |
| 1: 8,192 held, 8,064 waiting, 128 playing in 16 matches: every frame in order to its match's other seven for 60 s, none crosses, none closed | `AC1 #5869.ef087a5a` | the held run below; and its planted twin, a relay that forwards by seat alone, caught naming the first frame that crossed | `load.test.ts` |
| 2: CPU time a forwarded frame with 8,064 waiting within 1.25 times the reading with none | `AC2 #5869.cd970f0a` | the held run against the quiet run; and its planted twin, a relay that scans every held socket on each wake, caught naming both readings | `load.test.ts` |
| 3: the playing matches' p99 forward time with 8,064 waiting within 1 ms of the reading with none | `AC3 #5869.5af41bee` | the held run against the quiet run | `load.test.ts` |
| 4: under 64 KiB a waiting connection, and within 10% of the process's start once every connection closes | `AC4 #5869.336085c8` | the held run's memory; and its planted twin, a relay that keeps a closed connection's buffers, caught naming the growth | `load.test.ts` |
| 5: `--connections 70000` refused naming the bound; a value past the open-file limit refused naming both numbers; connection 8,193 of 8,192 closed as it arrives | `AC5 #5869.1f644057` | two refusals at start, and 65,536 taken; the held run's one connection more | `bounds.test.ts`, `load.test.ts` |
| 6: the ceiling reading recorded with its machine, load and build profile, and the README's sentence states the same count | `AC6 #5869.d8da8744` | the recorded reading against the sentence; and a twin sentence with another count, caught | `record.test.ts` |
| 7: the relay suite passes on the changed relay; relay@1's and relay@2's digests unchanged | `AC7 #5869.72b1250c` | `scripts/relay-kit.mjs` says PASS; both committed digests are the base's, and each contract file still has its digest | `kit.test.ts` |
| 8: every reading from a release build with its load beside it; a debug build refused naming the profile; a too small open-file limit INCONCLUSIVE naming the limit | `AC8 #5869.49b2f010` | each load task's last line; the task handed a debug relay; the task under `ulimit -n 1024` | `tasks.test.ts` |

Each ID is `scripts/proof-change.mjs`'s `criterionId`: the first 8 hex digits of the SHA-256 of the criterion's text,
trimmed, white space collapsed.

## Surfaces it reads

### The relay

`deep-relay --listen 127.0.0.1:0 --cert <pem> --key <pem> [--connections <n>] [--planted <name>]`, built with `cargo
build --locked --release -p deep-relay --bin deep-relay`, behind a throwaway certificate.

- Its first stdout line is one JSON object whose `listening` is the address it took. Other keys on that line are ignored.
- A `--connections` it refuses prints no `listening` line, exits non-zero and says why on stderr.
  `--connections 70000`: stderr names the bound, `65536` or `65,536`. `--connections 8192` in a process started by
  `/bin/sh -c 'ulimit -n 1024; exec deep-relay …'` (soft and hard limit both 1,024): stderr names `8192` or `8,192`, and
  `1024` or `1,024`. `--connections 65536` listens where the process may open that many files.
- CPU time and memory are read from outside, by `benchmarks/process-reader.mjs`: CPU ms over the span the copies play,
  and the physical footprint.

### The perf tasks

Found in `benchmarks/tasks/*.json` by a `criteria` entry that starts `#5869.`. Four of them, told apart by one argument
of their `command`:

| Argument | The task |
| --- | --- |
| `0` | 16 matches of eight playing, no other connection |
| `896` | the same, with 896 connections waiting |
| `8064` | the same, with 8,064 connections waiting |
| `ceiling` | matches added until one relay is full |

A load task's command (`0`, `896`, `8064`) runs as it stands in the checkout's root and prints its reading as its last
stdout line, one JSON object:

```json
{"waiting": 8064, "cpu_us_per_frame": 41.2, "forward_ms": 0.9, "memory_kib_per_waiting_connection": 21.5, "closed": 0, "profile": "release", "load": 3.1}
```

- `cpu_us_per_frame` (p50), `forward_ms` (p99) and `closed` (a count) are the issue's fields, each a finite number.
  `memory_kib_per_waiting_connection` is a finite number, or `null` where none waits.
- `profile` is the build profile of the relay it read. `load` is the 1-minute load average, a number.
- A line that is no reading has `status` `INVALID` or `INCONCLUSIVE` and a `reason`, as the base's tasks say it
  (`benchmarks/process-reader.mjs`, `unread`; `benchmarks/popup.mjs`, `judge`), and none of the four fields holds a
  number. A reading has no `status`, or one that is neither.

`--relay <path>` after a load task's command reads that `deep-relay` instead of one the task builds. The debug build is
handed over as a copy at a temporary path, so its path doesn't say its profile: the relay's own word or its bytes must.

- Handed a debug build: last line `{"status": "INVALID", "profile": "debug", "reason": "…debug…"}`.
- Run as `/bin/sh -c 'ulimit -n 1024; exec <command> --relay <release build>'`, the `8064` task: last line
  `{"status": "INCONCLUSIVE", "reason": "…1024…"}` (`1,024` is read too).

The exit codes of these runs are the implementer's; the last line is what is read.

### The ceiling reading

`docs/evidence/5869/readings.json`, one JSON object whose `ceiling` is

```json
{"matches": 60, "connections": 480, "forward_ms": 5.3, "closed": 0, "machine": "Mac17,10, Apple M5 Max", "load": 3.1, "profile": "release"}
```

`matches` is the count at which the p99 forward time passed 5 ms or a connection was closed, so `forward_ms` is over 5 or
`closed` over 0, and `connections` is eight times `matches`.

`crates/deep-relay/README.md` holds one sentence with `<matches> matches of eight` and `(#5869)` in it, which also names
the same `machine`, `<connections> connections`, and the word `release`. Counts may carry thousands commas. The sentence
stands on one line of the file.

### The relay suite and the digests

`node scripts/relay-kit.mjs` exits 0 with a last stdout line whose `relay_kit.status` and `relay_kit.suite` are `PASS`.
`packages/contracts/digests.json` gives relay@1 and relay@2 the digests they have at `b15d8b1968`, and
`packages/contracts/slots/relay@1.json` and `relay@2.json` still have them by `d1Digest`.

## Planted programs

None of these exists at the base. The implementer adds each as a `deep-relay --planted <name>`, reachable through
`Planted::named` as the base's are, in the release build too:

- `forwards_by_seat_alone`: it forwards a frame to every connection whose seat is another than the sender's, whatever
  its match. AC1's check must fail on it with "the first frame that crossed", naming the frame's match, player and step
  and the match it reached. It plays two matches of eight, where one crossing is enough.
- `scans_every_socket`: each wake costs in proportion to the connections held, as the base's one `poll` over every
  socket does. AC2's check must fail on it, naming both readings. It plays the criterion's own two loads, 10 s each.
- `keeps_closed_buffers`: a connection's buffers stay in the process after it closes. AC4's check must fail on it, naming
  the growth. 896 waiting connections open and close on it.

A planted relay may print a line a message, as the base's do; the tests drain its stdout. A test against a plant passes
when the plant is caught.

## The load the tests make

`copies.mjs` is the copies' own client, plain Node, each copy a TLS socket speaking relay@1 over a WebSocket, in
processes the tests start and stop by PID: one that plays the 16 matches, and four that hold the waiting connections, so
the playing copies' own work is the same with 8,064 waiting as with none. Waiting connections sit seven to a match of
eight. Every wait is on an event: a socket's data or close, a child's exit or stdout line, an answer over IPC.

The 128 playing copies take turns in one ring, match by match and seat by seat. A copy sends its 77 B frame for a step
once the frame before it in the ring has reached all seven of its match's other copies, and the ring's first copy starts
the next step once the last copy's frame has. So one frame is in flight at a time, and no clock paces the sending. The
rate is what the ring's 128 sends and arrivals allow: about 100 frames a second a copy where a frame takes 80 us, and
under the relay's 240 while one takes over 33 us. The issue's 60 a second is not kept. Each copy checks every frame it
gets: its match, its sender and that sender's next step. A frame's forward time is read in that one process: from its
send to the last of its seven arrivals.

- The quiet run: 128 playing, none waiting, 20 s. The held run: a fresh relay started with `--connections 8192`, its
  footprint read before the first connection, 8,064 waiting opened and the footprint read again, 128 playing for 60 s,
  connection 8,193 tried. Then each copy sends a WebSocket close and waits for its socket to close, and once every
  socket has, the footprint is read once more. A run's length is checked when a step ends, so it ends on the first
  step done after 60 s, every copy having sent the same number of steps.
- A missed CPU ratio or forward time while the 1-minute load is over the machine's cores reads INCONCLUSIVE, never a pass
  (`tests/acceptance/281/helpers.ts`). So does AC3 when the quiet run's own p99 is past 5 ms, where the issue calls a
  relay full: beside such a reading the held run would pass whatever the wait costs. Memory, a lost, reordered or crossed
  frame and a closed connection are judged whatever the load.

## Run them

```sh
npm ci
npm run build -w @deepbuild/contracts
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build --locked --release -p deep-relay --bin deep-relay
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build --locked --bin deep-relay --bin deep-relay-suite --bin deep-show
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/5869 --no-file-parallelism --testTimeout=600000 --silent=false
node node_modules/typescript/bin/tsc -p tests/acceptance/5869/tsconfig.json
```

Every relay runs on 127.0.0.1 at a port it picks and is stopped by its PID; nothing reaches another host. The suite needs
an open-file limit over 8,300 a process.

## At the base

The run below is of the draft before this one, whose copies were paced by timers at 60 frames a second and whose
last footprint was polled for up to 60 s. The suite as it stands has not been run at the base.


`BASE-FAILURE.txt` holds the runs at `b15d8b1968`: 13 fail or read INCONCLUSIVE, 4 pass. The four are what the base
already does and the criteria keep: every frame in order with 8,192 connections held (AC1), connection 8,193 closed as it
arrives (AC5), and the relay suite and the two digests (AC7). With 8,064 waiting a frame costs 2.13 times the CPU (AC2)
and its p99 forward time is 92 ms longer (AC3), both INCONCLUSIVE at a load of 35 on 18 cores; the footprint stays at
62,145 KiB after a start of 1,888 KiB (AC4); both `--connections` values are taken (AC5); and the planted relays, the perf
tasks and the recorded ceiling don't exist.
