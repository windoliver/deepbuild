# deep-cpu-time

## What it is for

The CPU time a thread or this process has run, in ns, as each platform has it (#4155): what a logic step, a physics view's frame and a settled patch cost, which other processes' load doesn't stretch. On macOS and Linux it is `clock_gettime`'s thread and process CPU clocks. On Windows those clocks advance in ticks of about 15.6 ms, so a step's cost would read 0 or a whole tick; it reads the thread's or the process's cycle count instead, scaled by the cycles per ns the calling thread measures once against the performance counter (`docs/adr/0055-cpu-time-on-windows.md`).

It also reads the calling thread's instructions retired, `thread_instructions()`, from macOS's `thread_selfcounts` (#1554), which a budget's region counts around named code: `None` where the call is missing, fails or reads 0, and off macOS.

## Where new code goes

- A platform's clock goes in `src/lib.rs`, beside the others.
- Tests go in `tests/` (`tests/spin.rs`).
- What a caller does with a reading, its budgets and its meters, stays in the caller.

## What it may import

Core layer. std only, so a crate that takes no `libc`, such as `deep-physics-rapier`, can read it. It never imports another workspace crate, the hub, the CLI or the app.

## Deviations

- On Windows a reading's scale follows the core's clock at the moment it was measured: on the reference Windows machine 2.73 to 2.92 cycles a ns across runs, so a reading may be off by about 5%.
