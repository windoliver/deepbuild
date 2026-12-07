#4962 runs on the Spark. Base: 552df8a88 (origin/main when the issue was taken), unit i4962p2/i4962p3, in ~/runs/i4962p/base.
Head: b3521337a (this branch after its one merge of origin/main), unit i4962p4, in a clean worktree ~/runs/i4962p/head outside
~/deepbuild, so cargo reads only this tree's .cargo/config.toml (a worktree under ~/deepbuild also reads the parent checkout's).
base-standalone-locks.txt: node --test tests/standalone-locks.test.mjs at base fails naming tests/acceptance/1858/probe and tests/vendor-raster.
head-standalone-locks.txt: the same test at head passes, 1 of 1, nothing skipped.
base-vendor-raster.txt / head-vendor-raster.txt: node --test tests/vendor-raster.test.mjs (cargo run --locked --offline) fails 2 of 2 at base, passes 2 of 2 at head.
head-1858-suite.txt: node --test tests/acceptance/1858/*.test.mjs at head: the probe builds (its helper tries cargo build --locked first); the laid lock is byte-identical to the probe's after the run, and head-1858-locked-rebuild.txt is cargo build --locked --offline of the laid probe exiting 0 with no output. 19 pass, 4 fail.
base-1858-ac5-ac7.txt: the 4 failing tests fail the same way at base (seal error: text in outline.source@1 fails covers_2d_fill), so they are main's, not this change's.
