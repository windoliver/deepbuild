# Dispute: #4373 AC3's gate doesn't know this reference Mac, and blocks under load before it measures

**`tests/acceptance/4373/budgets.test.ts` (`#4373.1fe1dc3f`) reads BLOCKED on a reference Mac before it measures.** It
gates on `environmentProblem()` from the frozen `tests/acceptance/69/timing.ts`, whose list holds two Macs (Mac15,7 and
Mac15,12). The design's "The reference Macs" names four, and `scripts/benchmark.mjs`'s `references` lists the same
four, among them Mac17,10 (M5 Max, 64 GB), the machine this was run on:

```
BLOCKED: this budget counts only on the reference Mac in the local preflight, and this machine can't give it: not a reference Mac: Mac17,10 / Apple M5 Max / 64 GiB
```

The same gate also blocks before measuring whenever the load is above the cores. AGENTS.md asks for one reading,
recorded with its load. The same two-Mac list sits in `tests/acceptance/37/redraft-ac16-4373/budgets.test.ts`.

**The redraft.** A blind job wrote this folder and `tests/acceptance/37/redraft-ac16-4373-2/` on December 3, 2026, at
the merge base `b5dae8039`, and never saw the engine (README.md, REDRAFT.md). They keep every measurement and
assertion. They gate on `benchmark.mjs`'s four reference Macs and read mains power, Low Power Mode and thermal state
through its `fingerprint()`. A run under load, or with the machine unfit, still takes its reading and prints it with
every load, then reads INCONCLUSIVE, saying whether the reading would pass.

- **On the base:** at load 99 to 152, the p50 saved is -396 ms, and the peak driver RSS is 232.7 MB at the base and
  234.9 MB at the head. The test reads INCONCLUSIVE (the load is above the cores and the thermal state is `fair`) and
  says the reading would not pass.
- **On the engine (commit `d4f2d0cb6`):** at load 92 to 137, the p50 run is 5675 ms at the base and 850 ms at the
  head, saving 4826 ms; the peak driver RSS is 232.9 MB at the base and 4.8 MB at the head. It reads INCONCLUSIVE for
  the same reasons, and says the reading would pass.
