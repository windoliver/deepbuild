# Spike #1392: the longest submission a Mac lets run

Issue #1392 asks how long one GPU submission may run on an M1 and an M3 with a window on screen, and sets the limit for
a final's submissions at a quarter of the shorter one. The program is in
[`spikes/1392/`](../../../spikes/1392/README.md), and every reading goes to `record.json`.

**Neither chip has been read, so no limit is set.** The spike was built where only an M5 Max was in reach.

| Mac | Longest submission that survived |
|---|---|
| Apple M1 | `BLOCKED`: none in reach |
| Apple M3 | `BLOCKED`: none in reach |

`limit_ms` stays null until both rows are read, and `deep-gpu`'s `adapter` reply gives it as `submission_limit_ms`.
Until then a final reports its longest submission in `receipt.final.longest_submission_ms`, with nothing to hold it to.
