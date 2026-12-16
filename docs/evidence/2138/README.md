# Evidence for #2138: a per-point width on a path with two sub-paths

Run `i2138h` on the Linux box drew both pictures with `deep-canvas-render raster` (vello_cpu, 640 × 280) at b6a390a57, the change merged with main 3762caf1e. The document is one `path@1` with `d: "M 40 70 L 600 70 M 40 200 L 600 200"` and `width: [2, 2, 40, 40]`: the top line should be 2 wide and the bottom line 40 wide along its whole length.

- [`ac4-two-sub-paths-before.png`](https://github.com/windoliver/deepbuild/blob/8695da84c7cf5a9f2e2e93f46feee4f90d1a7e2c/docs/evidence/2138/ac4-two-sub-paths-before.png?raw=true), `f2ceced0e309…`: main's `deep-canvas-marks` and `deep-marks-vello` under the change's other crates. The bottom line tapers from 2 to 40, because its first anchor sits at the top line's end.
- [`ac4-two-sub-paths-after.png`](https://github.com/windoliver/deepbuild/blob/8695da84c7cf5a9f2e2e93f46feee4f90d1a7e2c/docs/evidence/2138/ac4-two-sub-paths-after.png?raw=true), `7b444d6834a8…`: the change. The bottom line is 40 wide from end to end; the top line is unchanged.

The pictures are not a criterion's proof; `tests/acceptance/2138/marks.rs` proves the anchors' lengths. The call that the after picture looks right is the session's, by the owner's delegation; the owner overrules by reopening.
