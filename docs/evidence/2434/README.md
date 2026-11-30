# Evidence for #2434: physics steps to the same bits on every machine for every shape

Taken on the reference Mac (Apple M5 Max, macOS 27.2, rustc 1.99.1) on November 30, 2026, on the change before its merge with main. The three targets are the Mac natively (`aarch64-apple-darwin`), the wasm32 module in Node (`wasm32-unknown-unknown`, `node scripts/physics-wasm32.mjs`) and the #1983 lane's linux/amd64 container (`x86_64-unknown-linux-gnu`, emulated, no network at run time). Every call here is one the suite in `tests/acceptance/2434/` makes, with its helpers' worlds and matrices; a throwaway vitest file that imports those helpers wrote the two JSON files.

## The 1,000 decompositions

`decompositions.json` holds the suite's 1,000 seeded matrices, the Mac's answer for each (three moments and nine frame entries, as f32 bits) and the SHA-256 of that list on each target. The three are equal:

```
aarch64-apple-darwin       6ab8cb415a7d49b7…
wasm32-unknown-unknown     6ab8cb415a7d49b7…
x86_64-unknown-linux-gnu   6ab8cb415a7d49b7…
```

The planted build, the twin `old-decomposition` laid over a copy of the change (glamx's three calls back on the f32's own methods), differs between the Mac and wasm32 in 18 of these 1,000, and criterion 1's wasm32 test fails naming the first:

```
18 of 1000 cases differ between on the Mac and in wasm32; the first is case 46, matrix [15583225,14820176,11399613,-217845,-896679,-348975]:
moments 4b2a8315 4b626d55 4b70ec9a on the Mac and 4b2a8315 4b626d57 4b70ec99 in wasm32, …
```

The issue's 32 was its probe's count on its own 1,000 matrices; these are another seeded set.

## The four goldens

`record.json`, `goldens`: each world's 481 step hashes as recorded on the Mac, and each other target's replay. All eight replays read `PASS` with `machines: different` and the golden's own hashes, and each replay shifted one ulp at step 240 reads `FAIL`, first differing at step 240.

With the twin laid, criterion 2's wasm32 test fails with this report:

```
world convex in wasm32: first differs at step 1, body hull, angular.x: 89.43086242675781 on the Mac and 89.4308853149414 in wasm32
world compound in wasm32: first differs at step 1, body pair, pos.x: -0.0016581863164901733 on the Mac and -0.0016581937670707703 in wasm32
world offset in wasm32: first differs at step 1, body twin, rot.x: 0.004310328513383865 on the Mac and 0.004310328979045153 in wasm32
world bound in wasm32: still matched, at all 481 step hashes
```

The bound world is one box, whose inertia matrix has no off-diagonal term, so the old decomposition never reached the faulty branch for it. Its part of the fault was the pose, below.

## The pile

`record.json`, `pile`: #2012's pile keeps its 241 step hashes. `step_hashes_before` is the base's own build's list (`tests/acceptance/2434/fixtures/before.json`), `step_hashes_after` this build's, and no step differs.

## A bound body's pose

`record.json`, `bound_body_start_rotation_bits`: the body bound to the item at `rot: [20, 35, 10]` starts at `3e0e82d4 3e9e6f83 3cf474ad 3f70b145` (x, y, z, w) on all three targets.

## The import list

`record.json`, `math_imports`: the math functions `nm -u` lists for the host's debug `deep-physics`, named as `scripts/physics-build.mjs` names them.

| Build | Imports |
|---|---|
| main at `de320cc80` | `acosf`, `atan2f`, `cos`, `cosf`, `expf`, `float-remainder`, `hypotf`, `log2f`, `powf`, `sin`, `sinf`, `tanhf` |
| this change | `float-remainder` |

`cos` and the f64 `sin` beside it are Apple's paired `__sincos_stret`, and `cosf` with one `sinf` its `__sincosf_stret`. `atan2f`, `hypotf` and `tanhf` joined main's list after the issue was written.

## The bake key

`record.json`, `convex_bake`: the runtime digest and the convex world's bake key, before and after. Both moved, so the store's bake from before the change is not returned.

## Pictures

The fault has one visible form: the same world, stepped on two machines, ends in two places. These pictures are the convex world's hull as each machine stepped it, drawn by the app's renderer (`deep-gpu run`, `view3d`) from the poses `bake` answered natively and in wasm32. No mark kind draws a hull, so its eight corners are drawn: an orange ball where this Mac put a corner, a blue pin where wasm32 put the same corner. The strip above each frame is outside it: red is main at `de320cc80`, green is this change.

- `rest-before-after.png`: the hull at rest, step 480, from 1.3 m. Before, each pin stands beside its ball: the two machines rest the hull 45.4 mm and 0.46° apart. After, each pin runs through its ball's centre.
- `wide-rest-before-after.png`: the same moment from 5 m.
- `drop-before-after.mp4`: the first 2.5 s of the drop at half speed, before beside after.

The numbers under them, over 1,200 steps of each free world, the Mac against wasm32:

| World | Before: steps whose pose differs, and apart at rest | After |
|---|---|---|
| convex | 1,199 of 1,201; 45.430 mm | 0 of 1,201; 0 mm |
| compound | 1,200 of 1,201; 0.058 mm | 0 of 1,201; 0 mm |
| offset | 1,200 of 1,201; 0.023 mm | 0 of 1,201; 0 mm |

The change moved the Mac, not wasm32. wasm32 steps each world to the bits it stepped to before (0 of 1,201 steps differ), and the Mac now steps to those. So on the Mac alone the convex world's hull rests 45.4 mm from where it rested before the change, and the compound and offset bodies 0.058 mm and 0.023 mm.
