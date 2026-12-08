# #927 evidence

The blind suite `tests/acceptance/927/` on this branch, one run on macOS arm64 (Mac17,10) at load 10 to 14, `node scripts/throttle.mjs test -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/927 --no-file-parallelism`: 17 passed, 1 INCONCLUSIVE.

| File | Test | Result |
|---|---|---|
| `ac01-road.test.ts` | AC1 mesh {from: {item: road}} builds the road's evaluated vertices and triangles byte for byte | PASS |
| `ac01-road.test.ts` | AC1 #251's car set down at 100 points along the road rests with every wheel's contact within 1 mm of the drawn surface under it | PASS |
| `ac02-stale.test.ts` | AC2 editing the road's curve changes the bake key and the static shapes' hash, and nav.reach refuses the old graph naming both hashes | PASS |
| `ac02-stale.test.ts` | AC2 a world that keeps the old source hash after the edit is refused at check naming the item and both hashes, and one naming the hash now is admitted | PASS |
| `ac03-agree.test.ts` | AC3 mesh {from: {asset, part: "floor"}} is the floor's triangles and passes physics.agree's 64 × 64 grid down and four slanted grids within 1 mm | PASS |
| `ac03-agree.test.ts` | AC3 convex {from} over a crate is at most 64 points and every collided hit comes at or before the drawn hit, within the hull's distance | PASS |
| `ac03-agree.test.ts` | AC3 a planted floor built from the asset's second level of detail (part_from_lod1) fails physics.agree, naming the ray and the gap | PASS |
| `ac04-decompose.test.ts` | AC4 at most 4 hulls of at most 64 points, the same bytes at 1 and 8 worker threads here and in headless Chrome's wasm32 on this Mac | PASS |
| `ac04-decompose.test.ts` | AC4 a 0.2 m sphere dropped at 25 points over the block comes to rest within 1 cm of the drawn surface | PASS |
| `ac04-decompose.test.ts` | AC4 a planted decomposer following thread order (decompose_thread_order) gives different bytes at 1 and 8 worker threads and fails physics.determinism naming the shape | PASS |
| `ac04-decompose.test.ts` | AC4 Linux x86_64's bytes match macOS arm64's in #520's cross-machine run on #1090, with its physics.determinism cross_machine failure for the plant; INCONCLUSIVE (cross-machine) until that run exists | INCONCLUSIVE: the bytes match on Linux x86_64 (emulated replay below); the plant's cross_machine `physics.determinism` reads BLOCKED until #520's run exists |
| `ac05-sources.test.ts` | AC5 a skinned item, an item with a channel on its transform and a mesh.logic@1 item are each refused as a source, naming the item, while a still item is admitted | PASS |
| `ac05-sources.test.ts` | AC5 a world with no built or mesh shape writes the merge base's static.shapes@1 and graph byte for byte | PASS |
| `ac05-sources.test.ts` | AC5 a world holding a built mesh writes static.shapes@2, whose validator admits it and refuses its malformed twin, naming the offset | PASS |
| `ac06-fits.test.ts` | AC6 a crate turned 30° gets a box whose half extents are within 1 mm of its oriented bounds and which passes physics.agree, and a chair's seat and four legs give 5 boxes that pass it | PASS |
| `ac06-fits.test.ts` | AC6 a planted fit taking the axis-aligned bounds of the turned crate (box_axis_aligned) gives over 1.3 times the oriented box's volume and fails physics.agree, naming the shape | PASS |
| `ac07-inset.test.ts` | AC7 a crate box with inset: 0.01 is shrunk by 1 cm along its normals and passes physics.agree | PASS |
| `ac07-inset.test.ts` | AC7 the same shrunk box declared with inset 0 (inset_declared_zero) fails physics.agree, naming the ray and the gap | PASS |

`l-block.call.json` and `l-block-planted.determinism.call.json` are the two `determinism` calls the suite writes for the L-shaped block's `decompose {max_hulls: 4}`, unplanted and with `decompose_thread_order`. #520's cross-machine run on #1090 replays them on Linux x86_64 in the linux/amd64 container lane (#1983) to read the Linux bytes AC4 still needs.

A replay on the reference Mac in the #1983 lane's pinned image (`rust:1.99.1-bookworm@sha256:e6f2cff3…`, linux/amd64 under emulation, `uname -m` x86_64) built `deep-physics` and answered both calls. `l-block.linux-x86_64.json` is byte-identical to macOS arm64's reply (sha256 `932af4b2dd6cf4fbb69c6d8aa3430eeb988fc2b5cd0dfb0ece28e792209fd030`), and AC4's Linux test, run with `DEEP_927_X64_LINUX_EXPORT` naming these replies, passes its bytes assertion. `l-block-planted.determinism.linux-x86_64.json` reads `BLOCKED` ("compare cross_machine needs runs on other machines"): comparing runs across machines is #520's, so that clause stays INCONCLUSIVE as the issue allows. Emulation is not #1090's second machine, so this does not stand in for that run.

The crate's convex hull first failed `physics.agree` by 1.5 to 2.1 mm on slanted rays near its rounded corners. Parry 0.31.1's GJK ray cast stalls there: `VoronoiSimplex::add_point` refuses a centimetre-wide triangle as flat (its area test is absolute, 1.2e-6 m⁴), and the cast returns a witness 1.8 mm past the top face (1.9541 against the exact 1.9523 on the reference ray). A shape built from a source now takes its rays by clipping against each hull's face planes (`crates/deep-physics-rapier/src/exact_ray.rs`), so every other shape's hits stay parry's bit for bit (#4363's suite passes).
