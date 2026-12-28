# Third blind redraft of #5876's first criterion, `#5876.272b8824`

Written blind from the issue's body, the five design sections it links (`node scripts/design-section.mjs --issue
5876`), the owner's ruling of 2026-12-28 on "the measured drop", and the base worktree, by a job that saw no
implementation of `deep_query what: frame_cost` and no other `tests/acceptance/5876*` folder. The implementing agent
doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

## The fixture

A `figure` scene at 1280 × 720: a camera looking straight down at one 1 cm box, and nothing else. The plant adds
eight `effect@1` wave fields of radius 40 m around that box, at full resolution, so one pass shades every pixel eight
times. The test reads `frame_cost` of `{t: "0s"}` over 120 steps with and without the plant, finds the planted pass as
the one pass row there with it and gone without it, and shows from those two reads that the frame's GPU p95 is over
the class's 2 ms with the plant and within it without, before it judges the ranking. The measured drop is the
frame's GPU p50 with the plant less its p50 without.

The twin reads the planted scene under a coefficient file whose `scene3d.geometry` `ns_per_pass` is 1,000 times the
shipped one, so the estimate and the measurement disagree. The real read must still rank by measured time; the read
under `planted: "frame_cost_ranks_by_estimate"` (a name this job chose) must fail that ranking check, naming its first
row.

## Running

Only on the reference Mac, under the GPU lease; anywhere else a read is INCONCLUSIVE and the test fails as such.
`node scripts/throttle.mjs test --wait <min> -- npx vitest run tests/acceptance/5876-redraft3-272b8824`.
