# Acceptance tests for #4262: The relay suite's rate case can't flood past the limit on Windows

Written first, blind, on December 10, 2026, from issue #4262 (its body as handed to this job; it links no design section:
`node scripts/design-section.mjs --issue 4262` says so) and base commit `1c55869618` ("Merge pull request #5264 …"), by
a job that saw no implementation of #4262. The implementing agent does not edit these files (AGENTS.md, Proof); a
dispute goes to a blind redraft of this job.

Read at the base for surfaces only: `crates/deep-relay` (`src/suite.rs`: the rate case and the failure line its
`closed_for` writes; `src/relay.rs`: `--planted no_limits`, which never closes a connection for its rate and, like
every planted relay, prints one line `{"conn", "received", "bytes"}` for each message it reads; `src/bin/`; its README:
the relay counts every message as a frame); `scripts/relay-kit.mjs` (its build, its throwaway certificate and its suite
step); `tests/acceptance/309` (the relay suite's own suite) and `tests/acceptance/4155/README.md` (how the reference
Windows machine runs a suite).

The issue has one criterion, AC1, with its ID as `scripts/proof-change.mjs` computes it (SHA-256 of the text after
`- [ ] `, trimmed, white space collapsed). Each test's title starts with it.

| Criterion | ID | File | Tests | Lane |
|---|---|---|---|---|
| AC1: on Windows, the relay suite's rate case floods past `frames_per_s`, and the shipped relay is closed for it with its peer told, as on a Mac; the planted relay with no limits still fails the case | `#4262.0775747b` | `rate.test.ts` | 2 + 1 planted twin | the reference Windows machine, alone (timing) |

## The surface under test

- **The relay suite on the shipped relay**: `deep-relay-suite --relay https://127.0.0.1:<port> --ca <ca.pem>` against
  `deep-relay --listen 127.0.0.1:0 --cert … --key …`, the step `scripts/relay-kit.mjs` runs. The first test passes when
  the report's `closing` check is `{"status": "PASS", "failures": []}`: the relay closed the flood for its rate, with its
  peer told, and the frame past `frame_bytes` for its size, as on a Mac. At the base on Windows it reads the issue's
  line, "past its rate limit, a copy of match … wasn't closed with its peer told {…reason: rate}".
- **Floods past `frames_per_s`**: the same suite against `deep-relay --planted no_limits`. The test stamps each line
  that relay prints as it reads a message with the time Node reads it, takes the connection that sent it the most
  frames (the flood; each copy of the forwarding matches sends 40), and counts that connection's messages by whole
  seconds from its first, its join, as the relay counts a connection's messages from its first. It passes when the
  count passes 240 in 3 whole seconds running. 240 is the issue's "the relay's 240", the shipped relay's
  `frames_per_s`; 3 is the run of seconds past it the shipped relay closes a connection after (suite.rs: "frames_per_s
  passed for 3 seconds running"), so a flood past 240 for less is never closed. At the base on Windows the issue
  measured about 64 a second.
- **The planted twin**: from the same run, the relay with no limits must fail the rate case: the `closing` check names
  exactly one failure "past its rate limit, a copy of match <32 hex digits> wasn't closed with its peer told
  {…"reason":"rate"}". It passes at the base and must still pass after the change.

## How to run

On the reference Windows machine, in a checkout of the repo, with Node 24.22 or newer first on `PATH`, cargo in
`~/.cargo/bin` on `PATH`, clang on `PATH` (the crate `ring` needs it; there it is `C:\Program Files (x86)\Microsoft
Visual Studio\2022\BuildTools\VC\Tools\Llvm\ARM64\bin`) and openssl on `PATH`, as `scripts/relay-kit.mjs` needs (Git
for Windows ships one in `C:\Program Files\Git\usr\bin`), on an otherwise idle machine:

```sh
npm ci
node node_modules/vitest/vitest.mjs run --no-file-parallelism --testTimeout=600000 tests/acceptance/4262/rate.test.ts
node node_modules/typescript/bin/tsc -p tests/acceptance/4262/tsconfig.json
```

- The file builds `cargo build --locked --bin deep-relay --bin deep-relay-suite`, as `scripts/relay-kit.mjs` does, with
  `CARGO_INCREMENTAL=0` and `CARGO_PROFILE_DEV_DEBUG=0`, into `CARGO_TARGET_DIR` when it is set and `target\` when not,
  and copies both binaries out under their own names into a temp folder `dh4262-*` that also holds the throwaway
  certificate and is removed after the file. A build or an openssl step that fails reads BLOCKED with its own words.
- Each relay listens on 127.0.0.1 at a port it picks and is stopped through its own handle after its run. Nothing is
  stopped by name or port.
- The second and third tests read one run of the suite against the relay with no limits, made by whichever runs first.
- Off Windows every test reads BLOCKED, the planted twin too: the criterion is Windows's, and a Mac passing the case
  says nothing of it. `BASE-FAILURE.txt` records the base on a Mac: the two binaries build, and the suite, its
  typecheck and a probe of the helpers there found no grant, so none of them ran.
- `lane.json` says the folder runs alone, for timing: the flood's rate and the relay's count of 3 seconds running are
  both read off the clock. Until a lane reaches a Windows machine, `scripts/lanes-lists.mjs` should list
  `tests/acceptance/4262/` in `byHand`, as #4155's README asks for its folder; that needs a signed approval, and this
  job edits nothing outside its folder.

## Open questions: what the issue leaves open

1. **"Its run with the no-limits relay"**: `scripts/relay-kit.mjs` at the base has one planted run,
   `interop_shipped_only`, and none with the relay with no limits. Whether the change adds one is left open; the tests
   start `deep-relay --planted no_limits` themselves and run the same suite step on it.
2. **Where the flood's rate is read**: from the times Node reads the relay's lines, not the relay's own clock, so a
   message's second can be a few milliseconds late. The relay's own count isn't in anything it prints.
3. **The twin's line** is the issue's wording, which `closed_for` writes at the base. A change that rewords the check's
   failure line changes a check, which needs an approved proposal, and this test with it.

## Not covered by these tests

The interop runs of `scripts/relay-kit.mjs`, which the issue says already pass on Windows, and the relay suite's other
checks, which the first test reads only through its `closing` check.

## Files

- `rate.test.ts`: AC1's two tests and its planted twin.
- `helpers.ts`: the criterion's ID, BLOCKED off Windows, the build, the throwaway certificate, the relays and the suite
  runs, and the flood's count a second.
- `lane.json`, `tsconfig.json`, `BASE-FAILURE.txt`.
