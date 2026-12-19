# #5942's twins, redrafted so the planted unwrap installs

`tests/acceptance/5942/`'s two twins edit `packages/jobs/unwrap/check/charts.mjs` only, so in the proof before lane `deep install packages/jobs/unwrap` refused the planted package: the manifest's `digest` no longer matched its files (Spark run k5942c, PR head 29d6b54377). That suite is committed and guarded, so this folder adds the fix beside it, by the same blind job, from the same inputs.

| AC | ID | File | Twin |
|---|---|---|---|
| AC2 | `#5942.91ca9379` | `ac2-apart-faces.test.ts` | `touching-joined-digest` |
| AC3 | `#5942.0ca7e2ed` | `ac3-meeting-faces.test.ts` | `position-joined-digest` |

The tests are `../5942/`'s AC2 and AC3 tests, run through `../5942/helpers.ts` with the same fixtures, planted layouts and assertions; only their proof file names differ.

Each twin holds `../5942/`'s wrong lines for `check/charts.mjs` unchanged, and one more edit: `packages/jobs/unwrap/deepbuild.json`'s `digest` line becomes the package's digest with those lines laid (the digest leaves out the manifest's own `digest` field).

- `touching-joined-digest`: any two faces whose uv1 triangles touch are one chart; digest `d1:2885e48e…82fd20`, the files' digest the lane reported.
- `position-joined-digest`: any two faces sharing an edge by the positions of its ends are one chart, whatever their uv1; digest `d1:e3872495…699632`, the files' digest the lane reported.

Checked without a hub: each twin laid on the change's `packages/jobs/unwrap` (from the PR head) gives a manifest digest equal to `packageDigest` of the folder; the change's check fails both planted layouts (0.00 px and 1.00 px apart, naming chart 0 and chart 1); `touching-joined-digest` passes the apart layout and `position-joined-digest` passes the meeting layout. A change to any file of the package moves the digest, and the twin goes stale.

Run as `../5942/README.md` says, with `--root tests/acceptance/5942-redraft-twins`.
