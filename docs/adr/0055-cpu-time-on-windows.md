# 0055: CPU time on Windows is the cycle count, scaled once

Status: accepted (#4155).

## Decision

A thread's or the process's CPU time, which the logic module's budget meter, a physics view's frames and a settled patch's cost read, comes from `deep-cpu-time`. On macOS and Linux it is `clock_gettime`'s thread and process CPU clocks, as before.

Windows' own CPU times (`GetThreadTimes`, `GetProcessTimes`) advance only at the clock tick. Measured on the reference Windows machine (Windows 11 Pro on aarch64, 2026-12-01), a thread that spun 50 µs or 0.5 ms read 0 ns, one that spun 5 ms read 15.625 ms, and one that spun 50 ms read 46.875 ms. A logic step costs microseconds, so every step would read 0 or a whole tick, and the meter's ns per fuel unit would be noise.

So on Windows a reading is the thread's cycle count (`QueryThreadCycleTime`) or the process's (`QueryProcessCycleTime`), which counts only while the thread runs and so isn't stretched by other processes' load, divided by cycles per ns. The calling thread measures that ratio once per process: three 1 ms spins against the performance counter (`Instant`), keeping the highest, since a spin the scheduler interrupts counts fewer cycles for the same wall time and only reads low.

## Consequences

- A reading's scale is the core's clock when the ratio was measured. On the reference machine the ratio read 2.73 to 2.92 across runs, so a reading may be off by about 5%, where the Unix clocks are exact. A budget judged on Windows is judged within that.
- The first reading in a process spins for about 3 ms.

## Not taken

- `GetThreadTimes`: exact in its unit, but a tick of about 15.6 ms is far coarser than what it measures.
- The wall clock, as the web player uses: other processes' load would stretch it.
- Cycles reported as they are: no budget is written in cycles, and the scale differs by machine.

## Proof

`crates/deep-cpu-time/tests/spin.rs`: each of twenty 200 µs spins reads more than 0 and under 2 ms of the thread's CPU time. A tick clock reads 0 for most spins and 15.6 ms for any that crosses a tick, and fails it.
