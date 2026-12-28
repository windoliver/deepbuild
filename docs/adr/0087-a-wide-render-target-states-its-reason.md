# 0087: A render target wider than 8 bytes a pixel states its reason

Status: accepted (#4819).

## The check

- **`scripts/wide-target-lint.mjs` lists every target wider than 8 bytes a pixel in the render crates.** It reads the Rust of each `crates/deep-*-render` crate and finds each use of `Rgba32Float`, `Rgba32Uint` or `Rgba32Sint`, the formats of 16 bytes a pixel, in code. Strings and comments don't count. A use that only reads a format (a match arm's pattern before `=>` or `|`, or a side of `==` or `!=`) makes no target and isn't listed.
- **A reason is a comment beside the format that names what a half float would get wrong.** The comment can be on the format's line or in the unbroken run of comment and attribute lines just above it. It must name the half float (`half float`, `16-bit`, `f16`) or the exactness the width keeps (`exact`). `ACC` in `groups.rs` and `FINISHED` in `status.rs` already said so in their doc comments. A comment that only says what the target holds, such as "linear, f32 RGBA", is no reason. The check reads only those words, not whether the error the comment states is right; that stays for review, and every `LIST` line prints the reason so a reviewer reads them all in one place.
- **A new reason is written as `// wide-target: <reason>`.** The comment ratchet doesn't count that marker in a render crate's Rust (0001), so a reason costs no comment ceiling.
- **The check runs in the lint lane.** It prints one `LIST` line for each target with its reason and one `FAIL` line, naming the file and line, for each with none. It exits 1 on a FAIL. `--root <dir>` checks another checkout, and one with no `crates/` prints BLOCKED and exits 2.

## The targets (#4819)

- **Moved to `Rgba16Float`:** the water's `REFLECTION` and `NORMAL` (`water.rs`), the light shafts' `SHAFTS` (`shafts.rs`), the froxel volumes' shafts read-out `READ` (`volumes.rs`, #478) and the print finish's `LINEAR` (`print.rs`). Nothing in a frame samples any of them; each is written to be read out. `read_half` in `crates/deep-scene3d-render/src/lib.rs` and `read_f32` in `crates/deep-gpu-layer/src/print2d.rs` decode the half floats, so the read-out stays f32 RGBA at 16 bytes a pixel.
- **Kept at four 32-bit floats:** `ACC`, `FINISHED`, the drawn ground's `FORMAT` (copied into `ACC`), the strip renderer's layers (`strips.rs`), the `tone` call's targets (`tone.rs`), the probe grid's cells (`grids.rs`), the atmosphere's gather tables (`air.rs`), the froxel volumes' cells and moments (`CELLS` in `volumes.rs`) and a document operator's precise output (`docops/methods.rs`). Each states its reason beside its format.
- **Motion's `VELOCITY` and `TILES`** are #4815's to move.
