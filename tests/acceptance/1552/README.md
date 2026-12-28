# Acceptance tests for #1552: a failed Metal command buffer never reads as a finished frame

Written first, from issue #1552 (its Scope, seven acceptance criteria and Proof), the design section it links and the
base commit `f982cff48a` ("Merge pull request #5180 …", main at the time), by a job that never saw an implementation;
none existed. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of
this job (design: Dogfooding).

What was read:

- `docs/canvas-primitives.md`, GPU surface: slots `free | rendering | ready | on_screen` with `gpu_done` and
  `released` fences; "A command buffer that failed never counts as a finished frame: the view that submitted it hears
  of it, abandons the slot and keeps the last good frame on screen, and repeated failures take the reopen path"; "It
  can never: … show an unchecked frame".
- Code at the base: `crates/deep-gpu/src/view.rs` (`render` registers `queue.on_submitted_work_done` and `collect`
  marks the slot `gpu_done`, never reading a status), `ring.rs` (`abandon` frees a rendering slot at once),
  `device.rs` (`Gpu::recover`, `fail_reopens`), `memory.rs` (`as_hal` on Metal); `crates/deep-gpu-layer/src/main.rs`
  (`--planted`, `--fail-reopen`, feature `test-faults`), `calls.rs`, `frames.rs` (the `frames` call, its fence record
  `render | gpu_done | show | gpui_done | release`, and the `render` call, which answers `{frame, pixel_hash,
  settling}` and writes no file), `live.rs` (the `live` call's `reopens`); wgpu-hal 30.0.1's Metal backend
  (`Fence::get_latest` counts `MTLCommandBufferStatus::Error` as completed; `Queue::submit` attaches the completion
  handler and fence entry to the last command buffer only); `vendor/README.md` and `scripts/vendor-rebase.mjs`.
- Suites: `tests/acceptance/1413/` (its helpers, which this suite imports: the build, the run, the scene fixture
  `surface-handoff.scene`, `liveCall`, `liveReply`, `reopenProblems`), `3930/` (lane file).

## Run them

```sh
npm ci                          # once, if node_modules is missing
node scripts/throttle.mjs test --wait 30 -- npx vitest run --root tests/acceptance/1552 --no-file-parallelism --testTimeout=3600000
node node_modules/typescript/bin/tsc -p tests/acceptance/1552/tsconfig.json   # type-check
```

Each file builds `cargo build --locked --bin deep-gpu --features test-faults` once through #1413's `useBuild` (the
binary is copied out of `target/debug`), and every test runs the real Metal device with a window on screen. Off macOS
the tests fail `INCONCLUSIVE:` (#1413's `requireMetal`), never pass. `lane.json` runs the suite alone:
`over-limit.test.ts` runs a compute pass past the GPU's time limit, which must not share the GPU with another run.

`over-limit.test.ts` records its reading on stdout as one line `#1552.76c78988 reading: {model, over_limit_ms,
failed, errors}`, the machine model from `sysctl -n hw.model`. If the OS never fails the pass (the frame reads drawn
and no buffer error is reported), the test fails with a message that starts `BLOCKED:` and carries the reading; it
never passes. The issue says "on the M1"; the Mac this was written on is a Mac17,10 (M5 Max), so the test runs on the
Mac it is on and names its model.

No new Cargo.toml `[[test]]` entries: everything goes through the `deep-gpu` binary.

## Assumed surfaces

The issue names no call shapes. **Every name below that the issue or design doesn't give is this job's choice**, the
smallest one consistent with them and the base protocols; the implementer builds exactly these, or a dispute goes to
a blind redraft. All of it is `deep-gpu run`'s JSON-lines protocol (#377): one scenario `{"out": dir, "calls": [Call]}`
on stdin, one line `{"ok": true, "replies": [Reply]}` out, exit 0. Every input below is *test-faults* only.

### Planted buffers: `plant_buffers`

`plant_buffers: [{frame: n, buffers: [{label: string, status: Status | Status[]}]}]`, `Status` one of `completed`,
`error`, `running`. In a `frames` call, frame `n`'s submission is made of exactly these native Metal command buffers,
in order, each with its `label` (the frame's own passes go in them as the implementer chooses), and the carried
wgpu-hal reads each buffer's status as planted: a list gives the status read at the submission's first, second, …
poll of the fence, its last entry repeating; a string is that status at every poll. Other frames are unplanted. In a
`render` call, the plant whose `frame` is the call's `frame` applies to every submission the render makes.

### The `frames` call, additions

- Reply `buffer_errors: [{view, frame, buffer, poll}]` (in any build): each failed native buffer a view heard of, in
  order. `view` names the view: in a `frames` call, the call's `scene` string as given. `frame` is the frame whose
  submission held it; `buffer` the failed buffer's label; `poll` the 1-based count of fence polls of that submission
  at which the failure was reported.
- The fence record (`fences: true`) gains `{"event": "abandon", "slot", "frame", "seq"}` when a slot is given up
  because its frame failed. A failed frame has no `gpu_done`. Its row reads `drawn: false`, `pixel_hash: null`, and
  `shown_frame` the last good frame; `window_hash` is the last good frame's window.
- `over_limit_at: n`: frame `n`'s submission adds one compute pass sized to run past the GPU's time limit, as the
  implementer sizes it for the OS's limit. Frame `n`'s row has `over_limit_ms`: the wall time from that submission to
  its fence's end (failed or completed). A row of any other frame has none.

### The `render` call, changes

- A canonical render that succeeds writes its picture under the scenario's `out` folder and names it in `file`
  (the one file it writes), and reads `settled: true` with its `pixel_hash`, the content key it feeds.
- A render whose frame had a failed buffer answers refused, `{"code": "gpu_failed", "message": …}` naming the frame,
  with no `settled: true`, no `pixel_hash`, no `receipt` and no file written.
- `over_limit: true`: each submission of the rendered frame adds the over-limit compute pass.

### The `live` call, addition

Event `{"frame": n, "fail_buffers": {}}`: from frame `n` on, every native command buffer the app submits reads as
`error`, through reopens too. Repeated failures take #1413's reopen path, reported in `reopens` as #1413 defines it
(`ms` counted from the failure that sent the view there).

## Planted programs (`deep-gpu run --planted <name>`, *test-faults*)

| Name | The wrong program | Criterion |
|---|---|---|
| `trusts_work_done` | The view marks a slot done on `on_submitted_work_done`, as the base does, reading no buffer status | AC1, AC3 |
| `reads_ignoring_status` | The view checks status, but the `render` call's reader writes and hashes its frame whatever the status | AC2 |
| `reads_last_buffer_only` | The check reads only the submission's last native buffer's status | AC5 |
| `reads_fence_only` | The check reads only the fence value (an `Error` buffer counts as completed, as wgpu-hal 30 does) | AC5 |
| `poll_stops_at_first_unfinished` | A poll walks the submission's buffers and stops at the first unfinished one | AC6 |
| `frees_abandoned_at_once` | An abandoned slot is free for the next `begin` at once, as the base ring's `abandon` does | AC7 |
| `reopens_tight_loop` | #1413's: the reopen path with no backoff | AC4 |

## Criteria to tests

IDs are the first 8 hex digits of SHA-256 of each criterion's text (trimmed, whitespace collapsed, the leading `- [ ] `
dropped). Each test's name starts with its ID. Frames 0 to 39 of #1413's scene; the planted frame is 20.

| ID | Test, what it asserts, and the wrong program it fails |
|---|---|
| `#1552.5d2b2465` (AC1) | `frame.test.ts`: one failed buffer `only` on frame 20: frame 20 not drawn, no pixel hash, shows frame 19 with frame 19's window, no `gpu_done`, an `abandon`; one error `{view: scene, frame: 20}`; frame 21 shown. Twin `trusts_work_done`: frame 20 shown, the check fails naming it |
| `#1552.76c78988` (AC2) | `over-limit.test.ts`: `over_limit_at: 20` in a windowed `frames` call, then `render` of frame 20 with `over_limit`: the frame fails as AC1's does, the error names the view and frame, the render answers `gpu_failed`, unsettled, no key, no receipt, no file. BLOCKED with the reading if the OS never fails the pass. Twin `reads_ignoring_status`: the render writes a file, the check fails naming frame 20 |
| `#1552.4c1c4161` (AC3) | `render.test.ts`: the healthy canonical render of frame 20 is `settled`, has a 64-hex `pixel_hash` and writes the one file it names; with `only` failed it answers `gpu_failed`, never settled, no key, receipt or file. Twin `trusts_work_done`: settled, the check fails naming frame 20 |
| `#1552.9e63e438` (AC4) | `reopen.test.ts`: every buffer fails from live frame 30 for 11 s: at least one reopen, at most 3 within 10 s, none on the UI thread. Twin `reopens_tight_loop`: more than 3, the failure names the count |
| `#1552.f8ecbb6c` (AC5) | `frame.test.ts`: buffers `first` (error), `second`, `third` (completed): AC1's failed-frame checks, one error naming `first`. Twins `reads_last_buffer_only`, `reads_fence_only`: frame 20 shown |
| `#1552.949370f9` (AC6) | `frame.test.ts`: `first` running then completed, `second` error, `third` completed: one error `{frame: 20, buffer: second, poll: 1}` and the frame failed. Twin `poll_stops_at_first_unfinished`: nothing on poll 1 |
| `#1552.e360f1d5` (AC7) | `frame.test.ts`: failed buffers on frames 10, 14, 18, 22, 26, 30: each abandons its slot, each slot is rendered again in the run, and every next `render` in an abandoned slot follows a `gpu_done` of a later frame. Twin `frees_abandoned_at_once`: the check fails naming the slot |

The issue's Scope says the fix is a carried wgpu-hal patch with a row under #1426; `scripts/vendor-rebase.mjs check`
asks that row to name a test by its full path and suite name. AC5's first test, `tests/acceptance/1552/frame.test.ts`,
is the natural one to name.
