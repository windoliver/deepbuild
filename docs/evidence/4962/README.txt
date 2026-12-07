#4962 runs on the Spark, units i4962p2 (head 1700d70db) and i4962p3 (head 39250bde6), base 552df8a88 (origin/main).
base-standalone-locks.txt: node --test tests/standalone-locks.test.mjs at base fails naming tests/acceptance/1858/probe and tests/vendor-raster.
head-standalone-locks.txt: the same test at head 39250bde6 passes, 1 of 1, nothing skipped.
base-vendor-raster.txt / head-vendor-raster.txt: node --test tests/vendor-raster.test.mjs (cargo run --locked --offline) fails 2 of 2 at base, passes 2 of 2 at head.
head-1858-suite.txt: node --test tests/acceptance/1858/*.test.mjs at head 1700d70db: the probe built from the probe's own lock (the laid lock is byte-identical to it after the run, and a cargo build --locked of the laid probe then exits 0); 19 pass, 4 fail.
base-1858-ac5-ac7.txt: the 4 failing tests fail the same way at base (seal error: text in outline.source@1 fails covers_2d_fill), so they are main's, not this change's.
