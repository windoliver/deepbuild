# "I did it" on a held change's unblock ask (#6061)

Not blind: the implementing agent wrote this test for the step after #6061's criteria, which the design's unblock ask
names ("I did it" runs the check again). The criteria themselves are proven by the blind suite in `../6061/`.

`did-it.test.ts` opens `../6061/world.ts`'s run, where #100's landing reads BLOCKED because the hub's code root has no
`deep-js-list`, and the run raises one unblock ask naming `cargo build -p deep-js-list`. It then links this checkout's
`target/debug/deep-js-list` into that code root, answers the ask with `deep inbox answer <ask> done`, and waits up to
20 minutes for #100's newest `work.state` to read `PASS`. It fails if #100 doesn't land, or if a second attempt starts
on #100.

A wrong program fails it: with the work run's branch for a "done" answer taken out, the answer starts a second
attempt, which is sent back on the same held verdict, and #100 never lands.

Run it alone, after the workspaces' `dist` and `target/debug`'s `deep-hook`, `deep-evidence` and `deep-js-list` are
built:

```bash
node scripts/throttle.mjs test --wait 240 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/6061-did-it --testTimeout=3600000 --hookTimeout=600000
```
