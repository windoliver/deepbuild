# 0047: Waits on the render side have limits

Status: accepted (#1414). The suite's surface is in `tests/acceptance/1414/README.md`. The decisions below are the ones written nowhere else.

## The one bounded wait

- **Every device poll that waits goes through `deep_gpu::wait::poll`, or `poll_until` for one submission.** `crates/deep-gpu/src/wait.rs`. Both poll with wgpu's own timeout, `POLL_LIMIT`, and return `Expired` naming the wait and the thread it ran on. `poll_until` keeps a read-back that waits on its own submission from also waiting on work queued after it. `scripts/bounded-wait-lint.mjs`, in the lint lane, fails any `wait_indefinitely` and any `PollType::Wait` with `timeout: None` under `crates/*/src`, a `#[cfg(test)]` module there included, so the rule has no list of exceptions to keep.
- **The first expired wait ends the process's device waits.** Once one wait has expired, each later `poll` returns that first `Expired` at once. Recovering a wedged device is out of scope, and a check that paid the limit again at each of its dozens of polls would stay silent for an hour while it holds its leases. The cost is that a device that was only slow for one limit reads as wedged until the process ends; the limits are set so that this is rare.
- **An expired wait is written to stderr and kept.** `expire` prints it, `take_expired` hands the texts out once, and `first_expired` is what the callers below read. A caller that can't return an error (`memory::drain` stays `()`, because a landed suite calls it as a statement and the lint lane denies an unused `Result`; `Pool`'s drop) records the wait this way.

## The limits

`POLL_LIMIT` 60 s, `CALL_LIMIT` 300 s, `POOL_LIMIT` 30 s, `WAIT_FREE_LIMIT` 10 s with `WAIT_FREE_RETRIES` 5, `deep_codecs::HELPER_LIMIT` 300 s. A frame's settled waits are milliseconds, and the longest render-thread calls and helper jobs (a timed run of a fixture, a transcode) are tens of seconds on the reference Mac, so each limit is several times its longest settled wait. `WAIT_FREE_LIMIT` is the 10 s `View::wait_free` already gave up after. They are constants, not options: nothing needs to change them at run time.

## The render thread

- **`deep_gpu::wait::Render` is the thread; deep-gpu-layer's `Worker` and the kit's plant both run on it.** Work that panics is caught on the thread, ends its own call with an error naming the call and the thread, and marks the thread dead; every later call returns that same text without queuing. A call that passes `CALL_LIMIT` marks the thread dead too, since the work it waits behind may never return.
- **The limit starts again at each submission of a path-traced final that finishes on the thread** (#6286, `wait::submission_finished`). A final's frame is one call whose length grows with its samples and pixels, so its finished tiles tell a long frame from a hung one. Each thread keeps its own time, so one thread's tiles never keep another's hung call waiting. No other wait counts: a loop that polls forever is still given up on.
- **`Worker::call` returns the error; `Worker::run` answers it in the caller's own type.** deep-gpu-layer has about ninety callers whose answers are a reply, a `Result`, or a list read for a reply. `run` gives each its stopped value (`OrStopped`: a `render_thread` refusal, an `Err`, or nothing), and the scenario's dispatcher (`calls.rs`, `App::call`) replaces the reply of any call that ended on an expired wait or a dead render thread with that error, so no reply built from a stopped value leaves the process.
- **The call is named by the scenario call it serves.** `Worker::serve` is set by the dispatcher, so an error says `surface` or `view3d`, which is what a person reading a failed run looks for, and no caller passes a name.

## Frame loops

`View::wait_free` counts its caller's waits and returns the expired wait after `WAIT_FREE_RETRIES` more, so each loop that retries it (`session3.rs`, `film.rs`, `frames.rs`, `marks2d.rs`, deep-app's `hdr_fixture.rs`) is bounded by one line.

## The helper

`Helper` moved to `crates/deep-codecs/src/helper.rs`. `ask` writes and reads on a scoped thread and waits `HELPER_LIMIT`; a silent helper is stopped by its own PID, as `feed` already did. A reply that is cut, empty or not JSON is an error naming the request's `op`. Its callers keep reading an `error` field, which now holds that text. The drop waits `HELPER_LIMIT` for the helper to end on its closed input, then stops it by PID. deep-codecs doesn't depend on deep-gpu, so the helper's wait is the same shape in its own crate, not the same function.

## The check

The kit gains INCONCLUSIVE, ranked between PASS and BLOCKED. A GPU case that ends on an expired wait, a dead render thread or a dead or silent helper reads INCONCLUSIVE with the reason in `wait`; the rest of the kit's GPU cases read the same without drawing; the lease is let go as on any other reply. A 3D render-back that ends on an expired wait answers `not_presented` with `wait`, `thread` and `why`.
