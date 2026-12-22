# 0116: a scrubber that gives no answer is given up on

Decision in `packages/evidence/src/scrub.ts`, from the UI and agent-use audit of December 21.

- **The wait for `deep-evidence` has a limit.** The calling thread waits for each answer. A helper that had stopped held it for ever: the hub's own thread, or a test file whose timed-out test went on scrubbing after `tests/vitest-setup.ts` had stopped its helper.
- **The limit is 30 seconds, and one more for each 8 KB of text.** The slowest start measured took 1.2 seconds, on a machine at a load of 418. The slowest text, private-key armor, went at 79 bytes a millisecond. So the limit is 25 times the slowest start and ten times the slowest text, and only a helper that has stopped reaches it.
- **Past the limit the text is withheld.** The call throws, as it does when the helper crashes, so nothing passes on unscrubbed. The helper is killed, and the next text gets a new one. Each helper signals its own waiter, so a late answer is never read as a later text's.
