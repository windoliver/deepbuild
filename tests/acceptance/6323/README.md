# Acceptance test for #6323: one document counts the same GPU memory at every start

Written blind from the issue, its design section (Meter and degrade ladder) and the base commit `0f880034dd`, before any fix was seen.

## How to run

```sh
node scripts/throttle.mjs test --wait 60 -- npx vitest run tests/acceptance/6323/same-count.test.ts
```

It needs macOS's Metal device and reads INCONCLUSIVE anywhere else. It builds `deep-gpu` once with cargo, as #379's suite does, then copies that build for every start.

## What proves each criterion

| Criterion | Proved by |
| --- | --- |
| 1, `#6323.93f46346`: 30 starts count the same bytes, on a quiet Mac and while it compiles | `same-count.test.ts`, below |
| 2, `#6323.c457f733`: #431's redraft passes in 20 of 20 runs and its planted core still fails | running `tests/acceptance/431/redraft` 20 times. No test here. |
| 3, `#6323.515d2a19`: #379's checks of the count against the device still pass | running `tests/acceptance/379`. No test here. |

## What the test does

- **The figure.** #431's redraft exports nothing, so its `neither` figure is written again here: three boxes, one moving and one emissive, and a half-resolution pass whose inputs `a` and `b` both read the frame's color, 1920 × 1080, class figure. Apart from its name and descriptions, one thing differs. The pass declares 1.1 × its own estimated cost, where the redraft takes the largest estimate of its four figures.
- **A start.** The built program is copied to a path no other start uses. The copy runs one `live` call of 12 frames with the memory report, and is deleted. The reading is `count_bytes` of the figure's writer at frame 12.
- **First 30 starts.** The test compiles a small Rust library before each one and waits for it to end, so nothing the test started runs beside the program.
- **Next 30 starts.** Four loops compile the same library over and over the whole time. Each is a plain `rustc` that writes to the test's own temp folder, never to `target/`. The loops end when the last start does: the test lets each compile finish and waits for its exit, so it kills nothing.
- **The check.** Every start must count exactly what the most frequent of the 60 counts is. The failure says, for each half, how many of its 30 starts are off that count and by how many bytes and 16 KB pages.
- **The floor.** The most frequent count must hold at least one 1920 × 1080 picture of 4 bytes a pixel, 8,294,400 B, so a program that counts nothing fails too.

## Readings where the issue leaves a choice

- **"The same bytes"** is read across both halves. A count that is steady on a quiet Mac and steady at another value under a compile still changes between two starts of one document, which is what the issue's title reports.
- **No expected number of bytes.** The issue's 199,917,568 B is one Mac's usual count, and a fix may count something else. The test asks only that all starts agree.
- **"With other builds started in between"** is read as other compiles. It could also mean other builds of `deep-gpu`, which the test doesn't start.
- **"A quiet Mac"** can't be arranged by a test. The first half only starts nothing of its own beside the program. The test prints the load per core at the start, between the halves and at the end, so a reader can tell how quiet it was. The count must hold under any load, so the suite needs no `lane.json`.

## Wrong programs and what fails them

- main at the base, whose count includes pipeline code that Metal packs differently each time: in the issue's table 21 of 30 starts are off its usual count, and 15 of 16 while the Mac compiles. The issue measures from 199,917,568 B, which only 9 of those 30 starts counted, and this test from the most frequent count. So the test may name another count and other numbers for the same drift.
- A count that is steady only when nothing else runs: the second half fails.
- A count of nothing: the floor fails.
- Not separated here: a count that is steady but isn't the device's size. Criteria 2 and 3 hold it to the device.

## What never ran

The test never ran, at the base or anywhere else, so there is no `BASE-FAILURE.txt`. It was queued once under the throttle for 15 minutes and got no grant. Nothing was built, the program and the Rust library the test compiles among them, so how long the 60 starts take isn't known either.

Checked instead:

- `tsc` on this folder's `tsconfig.json` is clean, and `alone-lint`, `wait-ratchet`, `comment-ratchet`, `public-text` and `repo-rules` name no file of this suite.
- A probe gave the check counts made up from the issue's table. It reports the starts that are off and by how much, passes 60 equal counts, and fails 30 of one count beside 30 of another.

Expected at the base: the test fails on its last assertion, with starts off in both halves.
