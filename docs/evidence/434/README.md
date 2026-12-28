# #434 evidence: the house as glTF, and the sheared box

`record.test.ts` exports the blind export suite's house (`tests/acceptance/434/export/helpers.ts`, `houseDoc`) with deep-show's `export` call and `video: {codec: "gltf"}`, at commit b89044eb15.

- `house.glb`: the written file, 19,500 bytes, sha256 `13ec3547…0fba9`. It holds 7 meshes, 228 triangles, 378 vertices, 2 UV sets and 7 materials, and lists no warnings.
- `validator-report.json`: the pinned Khronos glTF Validator 2.0.0-dev.3.10 on that file: 0 errors and 0 warnings, with 228 triangles, 378 vertices and 7 materials. Those match the receipt's counts. The report's `uri` is redacted to `<tmp>`.
- `house.json`: the commit and the full receipt. `roundtrip.primitives` holds the geometry hash of each of the 7 items' primitives (wa, wb, door, floor, roof, stair, chimney), as scene3d's importer reads the file back.
- `shear-before.png` and `shear-after.png` (on `refs/evidence/434`, listed in `media.json`): an upright box and a box with `at: {shear: 20}`, drawn as a `png_seq` still. Before is the merge base 1c55869618, where scene3d ignores `at.shear`, so both boxes stand upright. After is this branch: the right box leans 20° about its center.

The planted exporters' failures are the blind suites' own twin tests (`tests/acceptance/434/*/twins.json`), not recorded here.

To record again, build deep-show at the base into a folder of your own (`BEFORE_SHOW`), then:

```bash
RECORD_MEDIA="$PWD/target/evidence-434" BEFORE_SHOW=<base deep-show> node scripts/throttle.mjs test --wait 90 -- node node_modules/vitest/vitest.mjs run --root docs/evidence/434
```
