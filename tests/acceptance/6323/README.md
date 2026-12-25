# Acceptance tests for #6323: one document counts the same GPU memory at every start, no more than it holds below full scale, and what its own operators hold

Written blind from the issue, its design section (Meter and degrade ladder) and the base commit `0f880034dd`, before any fix was seen. `below-scale.test.ts` was written a day after `same-count.test.ts`, when the issue gained its fourth criterion, and `operators.test.ts` after that, when it gained its fifth.

## How to run

```sh
node scripts/throttle.mjs test --wait 60 -- npx vitest run tests/acceptance/6323/same-count.test.ts
node scripts/throttle.mjs test --wait 60 -- npx vitest run tests/acceptance/6323/below-scale.test.ts
node scripts/throttle.mjs test --wait 60 -- npx vitest run tests/acceptance/6323/operators.test.ts
```

All three need macOS's Metal device and read INCONCLUSIVE anywhere else. Each builds `deep-gpu` once with cargo, as #379's suite does. `same-count.test.ts` copies that build for every start.

## What proves each criterion

| Criterion | Proved by |
| --- | --- |
| 1, `#6323.93f46346`: 30 starts count the same bytes, on a quiet Mac and while it compiles | `same-count.test.ts`, below |
| 2, `#6323.c457f733`: #431's redraft passes in 20 of 20 runs and its planted core still fails | running `tests/acceptance/431/redraft` 20 times. No test here. |
| 3, `#6323.515d2a19`: #379's checks of the count against the device still pass | running `tests/acceptance/379`. No test here. |
| 4, `#6323.1b97ad3e`: a view drawn below full scale counts what it holds at that scale | `below-scale.test.ts`, below |
| 5, `#6323.80e0264c`: a 3D document's own operators count | `operators.test.ts`, below |

## What `same-count.test.ts` does

- **The figure.** #431's redraft exports nothing, so its `neither` figure is written again here: three boxes, one moving and one emissive, and a half-resolution pass whose inputs `a` and `b` both read the frame's color, 1920 × 1080, class figure. Apart from its name and descriptions, one thing differs. The pass declares 1.1 × its own estimated cost, where the redraft takes the largest estimate of its four figures.
- **A start.** The built program is copied to a path no other start uses. The copy runs one `live` call of 12 frames with the memory report, and is deleted. The reading is `count_bytes` of the figure's writer at frame 12.
- **First 30 starts.** The test compiles a small Rust library before each one and waits for it to end, so nothing the test started runs beside the program.
- **Next 30 starts.** Four loops compile the same library over and over the whole time. Each is a plain `rustc` that writes to the test's own temp folder, never to `target/`. The loops end when the last start does: the test lets each compile finish and waits for its exit, so it kills nothing.
- **The check.** Every start must count exactly what the most frequent of the 60 counts is. The failure says, for each half, how many of its 30 starts are off that count and by how many bytes and 16 KB pages.
- **The floor.** The most frequent count must hold at least one 1920 × 1080 picture of 4 bytes a pixel, 8,294,400 B, so a program that counts nothing fails too.

## What `below-scale.test.ts` does

Both tests draw the issue's figure: #379's showpiece of 20 boxes under a turning camera, with an 8-frame history window. `window-memory.test.ts` exports nothing, so the figure is written again here. The count is `count_bytes` of its writer, and the growth is `device_bytes` less `device_before`, both in the same frame's memory report.

- **Opened below full scale.** The figure opens at 3456 × 2234 and at 2560 × 1664, the issue's two sizes, for 12 frames each in a process of its own. Every frame must draw below full scale and count no more than the growth. Then the two sizes are compared at frame 12: the larger view must count as much more than the smaller one as the device grew more for it. The tolerance is 4,489,216 B. That is the criterion's 1 MiB and 210 pages of 16 KB, the widest gap between two starts in the issue's table (from −164 to +46), since the two views open in two starts.
- **A rung in play.** The figure opens at 1280 × 720. A showpiece's render scale while moving is 0.5 (the design's budget classes), so its base rung draws below full scale at any size, and the first climb rung, `scale_1_moving`, raises it to 1. The view holds the base rung, goes up to `scale_1_moving` and back twice, then takes the other climb rungs and every rung below the base, 20 frames each. A ladder steps down by itself only after 30 frames over budget, counted again after each change, so no rung moves on its own. In every frame the count must not pass the growth. Going up the second time and back down, the count must move by what the device's allocated size moves by, within 1 MiB.
- **The floor in play.** At the three holds compared, the count must hold at least two slots of 4 bytes a pixel (the design's 2 or 3 slots of BGRA8) and the color of its history frames in half floats, 8 bytes a pixel at the scale drawn.

## What `operators.test.ts` does

Each view is #429's figure of three boxes, one moving, at 1280 × 720 in class figure, with composed operators added. It runs 12 frames in a process of its own. Each test opens one small view and a few larger ones, and each larger view differs from the small one in one thing its operators hold. At frame 12 the count must have grown by what the device's allocated size grew by, within 4,489,216 B, the tolerance `below-scale.test.ts` uses between two starts. In every frame of every view the count must not pass the device's growth.

- **What passes draw into.** The small view has one pass, whose `iterate` step runs twice over two quarter-size targets. The pass clamps the result to 0 to 1 and adds it to the frame's color. One larger view has four such passes. The other has one pass, with full-size targets for its `iterate`. A pass that iterates never fuses with its neighbours, so four passes draw into four targets.
- **What compute operators write.** Every view has three compute operators: one writes a storage buffer, one a 2D texture in half floats, and one a 3D texture of 8-bit color. The small view's outputs are tiny. Each larger view makes one of them 16 MiB: 4,194,304 `u32`s, 2048 × 1024, or 128 × 128 × 256. That is inside a figure's 32 MB of operator storage.
- **The guard.** The device must grow by more than twice the tolerance for each larger view, or the comparison would prove nothing. This and the setup checks (each operator accepted, each frame reporting the count) stop the test. The criterion's own checks are soft, so one run shows them all. The readings are printed before any of them.

The operators of a pair are the same apart from their number or their sizes, so the pipelines are close to the same too. Each operator declares 1.1 × the cost its own check estimates.

## Readings where the issue leaves a choice

- **"The same bytes"** is read across both halves. A count that is steady on a quiet Mac and steady at another value under a compile still changes between two starts of one document, which is what the issue's title reports.
- **No expected number of bytes.** The issue's 199,917,568 B is one Mac's usual count, and a fix may count something else. The test asks only that all starts agree.
- **"With other builds started in between"** is read as other compiles. It could also mean other builds of `deep-gpu`, which the test doesn't start.
- **"A quiet Mac"** can't be arranged by a test. The first half only starts nothing of its own beside the program. The test prints the load per core at the start, between the halves and at the end, so a reader can tell how quiet it was. The count must hold under any load, so the suite needs no `lane.json`.
- **"Once the pipelines of both scales are made"** is read as the second time each scale is drawn. The first hold at each scale makes that scale's pipelines, so the comparison starts at the third hold and uses the last frame of a hold, when the change has long taken effect.
- **"At any rung"** is read as every rung of the ladder, the climb rungs too. The view is one that draws below full scale at its base, and its count is held to the growth wherever the ladder takes it.
- **"When a rung changes its scale in play"** is read on the issue's own figure. No rung below its base changes its scale, because 0.5 is already the lowest, so the change is the climb rung's, up and back. Only the moves between 0.5 and 1 are compared. The three rungs above `scale_1_moving` draw at scale 2, and there the test checks only that the count doesn't pass the growth.
- **"Counts what it holds at that scale"** has no number in the issue, and the pipelines and the app's own buffers are part of the device's growth without being the view's targets. So the test doesn't ask how close one count is to one growth. It asks that the difference between two sizes, or two scales, is the device's.
- **"The targets its passes draw into"** is read as a pass's own target and the two its `iterate` step draws into.
- **"Textures"** is read as 2D and 3D, the design's two kinds of texture output.
- **The size of the operators' figures** is 1280 × 720, not the issue's 1920 × 1080, so the largest view stays well under a figure's 256 MB a window.
- **The issue's two counts** (917,078,016 B and 501,612,544 B) are what main reports wrongly, and its two growths are one Mac's. Neither is written into the test.

## Wrong programs and what fails them

- main at the base, whose count includes pipeline code that Metal packs differently each time: in the issue's table 21 of 30 starts are off its usual count, and 15 of 16 while the Mac compiles. The issue measures from 199,917,568 B, which only 9 of those 30 starts counted, and this test from the most frequent count. So the test may name another count and other numbers for the same drift.
- A count that is steady only when nothing else runs: the second half fails.
- A count of nothing: the floor fails.
- Not separated by `same-count.test.ts`: a count that is steady but isn't the device's size. The other three criteria hold it to the device.
- main below full scale, which counts far more than it holds: the first of `below-scale.test.ts`'s tests fails on the count passing the growth and on the difference between the sizes. The second fails on the count passing the growth and on both moves.
- A count of nothing, or one that leaves out the slots, the history or the targets drawn at the internal scale: the difference between the two sizes is short by them. Leaving out only one target of 8 bytes a pixel is 6,921,728 B short. In play the move between the scales is short too, and a count of nothing is under the floor.
- main's count less a fixed amount, so it never passes the growth: it still moves by the wrong amount between sizes and between scales.
- Not separated here: a count that is simply the device's growth. Criterion 1 fails it, because the growth holds the pipeline code that changes between starts.
- Not separated here: a target of 4 bytes a pixel left out of a view that opens below full scale (3,460,864 B between the two sizes, under the tolerance). In play it moves by 2,764,800 B, which is over 1 MiB and fails.

- main at the base, which leaves the operators out: each larger view in `operators.test.ts` is short by what its operators hold.
- **The kinds `operators.test.ts` separates.** Leaving out any one of these fails on a line that names the view. The numbers are width × height × bytes a pixel, not readings.

| Left out | Short by | The view that fails |
| --- | --- | --- |
| the passes' own targets | 22,118,400 B | three more passes |
| the targets an `iterate` step draws into | 13,824,000 B | full-size iterate targets |
| storage buffers | about 16 MiB | a larger storage buffer |
| 2D textures | about 16 MiB | a larger 2D texture |
| 3D textures, or their depth | about 16 MiB | a larger 3D texture |

- One pass's target counted however many there are: the view with three more passes fails. A fixed allowance for operators fails every pair, and so does counting an output twice.
- Not separated by `operators.test.ts`: a texture's mip chain, a stepped operator's copy of its last step and its ring of checkpoints, the full-size copy of a pass that the ladder has stepped down, and the targets of a group's passes. No view here has any of them.

## What ran at the base

All three files ran at `0f880034dd` and fail there.

**`same-count.test.ts`** got no grant while it was written and ran later. 5 of its 60 starts are off 199,917,568 B, three by +16 pages and two by +42. Its output isn't kept in this folder.

**`below-scale.test.ts`** fails in both tests. `BASE-FAILURE.txt` holds what it printed and its failures.

- Opened below full scale, the count passes the device's growth in every frame: 917,078,016 B against 482,689,024 B at 3456 × 2234, and 501,612,544 B against 264,437,760 B at 2560 × 1664. The larger view counts 415,465,472 B more, where the device grew by 218,251,264 B more for it.
- In play, the count is 113,180,672 B wherever the view draws at 0.5, where the device grew by 64,798,720 B. Between 0.5 and 1 the count moves by 71,958,528 B each way and the device's allocated size by 128,401,408 B.

The second test was redrafted once before that run. Its first draft expected the base rung to draw at full scale at 1280 × 720, and stopped on that setup check because a showpiece's base rung draws at 0.5. The first test didn't change between the two runs and read the same bytes in both.

**`operators.test.ts`** fails in both tests, on all five differences. `BASE-FAILURE.txt` holds what it printed and its failures. The count is 89,194,496 B in every view, whatever its operators hold.

| Larger view | More counted | The device grew by |
| --- | --- | --- |
| three more passes | 0 B | 25,853,952 B |
| full-size iterate targets | 0 B | 14,188,544 B |
| a larger storage buffer | 0 B | 16,777,216 B |
| a larger 2D texture | 0 B | 16,842,752 B |
| a larger 3D texture | 0 B | 16,908,288 B |

The check that the count never passes the device's growth holds at the base in these views, because main counts too little there. It is for a fix that counts too much.

The first test was redrafted once before that run. Its first figure added the `iterate` step's result to the frame's color with no bound, and the operator check refused it for a possible overflow before any figure opened. The clamp is the only change. The second test didn't change between the two runs and read the same bytes in both.
