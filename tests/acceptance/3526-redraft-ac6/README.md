# Blind redraft of #3526's AC6: `unaccounted` after one app run

A blind redraft of the first draft's AC6 tests (`tests/acceptance/3526/app-taste-cards.test.ts` at `98f97fdeec`),
after a dispute. Written from issue #3526, its design sections (`node scripts/design-section.mjs --issue 3526`) and the
merge base `f982cff48a` alone. The first draft stays as it is.

| Criterion | Test |
|---|---|
| `#3526.7714021b` After all of the above in one app run, `unaccounted` is within 10 MB of its value at the start | `unaccounted.test.ts`: "AC6 #3526.7714021b: after 200 taste cards in one app run, …" |
| its wrong program | `unaccounted.test.ts`: "AC6 #3526.7714021b wrong program: an ungauged texture of 100000 B held for each card shown fails, …" |

## How the criterion is read

- **The app run** is the replica, `deep-drive` (the app's own views, record and footprint reading, headless), launched
  once on a fixture of 200 taste cards in 10 sessions, each card pinned to a manifest with one 512 x 512 PNG, 1 MiB
  decoded. Each card is opened, its `picture:<sha256>` node captured, and the process read with `{"call": "footprint"}`.
- **The start** follows the app's first frame on its device: after launch, one capture of the window. The app has its
  device from launch; the replica brings up its headless renderer on its first capture. The reading before that
  capture is kept and printed beside the start.
- **Both readings are at rest**: each is the least of 15 readings a second apart with nothing drawn. While the replica
  draws, the process holds about 380 MB of GPU memory it owns but hasn't mapped (`vmmap`: "owned unmapped (graphics)"),
  in no gauge, in no heap and outside the device's own report; the system takes it back a few seconds after the last
  draw. It came with the first capture, not with the first card, and was back within 6 s of the last draw in a probe at
  the base (`BASE-FAILURE.txt`). A reading taken while it is held, or just after, moves `unaccounted` by about 380 MB
  either way by chance. What a holder keeps is there at rest too. The first draft's 421.7 MB is this memory, read
  right after the last card, and the renderer's bring-up, about 37 MB at rest, which the start now takes in.
- **All of the above** is every churn of the issue that the app process runs and the replica can drive: the taste
  cards, through `DECODED`, `MANIFESTS` and `Renderer::images`. The others aren't in it: the transitions and played
  forms run in `deep-show` alone; the dirt seeds, photometric tables and effect and operator labels are drawn in the
  app by its 3D scene view, and the replica's copy of the hub presents a 2D picture of a shown document (one layer with
  a `picture`, no `scene`), so the replica can't reach them.
- A card whose picture never draws, a reading whose parts don't add up, or an unknown `unaccounted` is a problem,
  never a pass.

## The wrong program

deep-drive's existing env-plants `texture` call (#1431) with `gauge: false`: after each card, a texture of 100,000 B
held on the device with no gauge, an ungauged holder growing a card at a time, 22.9 MB in all. The test passes when the
plain test's check fails on it, naming how far `unaccounted` moved, by at least the planted bytes less 10 MB. No twin
code is added.

## Run

```
ln -s <checkout with node_modules>/node_modules node_modules
PATH=~/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH node scripts/throttle.mjs test --wait 120 -- \
  node_modules/.bin/vitest run tests/acceptance/3526-redraft-ac6 --testTimeout=600000 --reporter=verbose
```

The file builds `deep-drive --features env-plants` itself under `scripts/lease` and copies it to
`target/debug/deep-drive-3526-ac6`. macOS only; elsewhere it is INCONCLUSIVE. `BASE-FAILURE.txt` holds the runs at the
merge base.
