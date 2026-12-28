# Dispute: the first draft holds criterion 2 to a merge base the PR no longer has

This redraft exists because of this dispute. The first draft is `tests/acceptance/5219/clean-export-hashes.test.ts`,
the one test of "A clean 3D export keeps the merge base's frame hashes". This file is the work's, not the blind job's:
the job wrote the other files of this folder and never saw this one.

## What fails

The first draft's constants were read at b93f8a96f, the base the suite was written at. Main has since changed the 3D
renderer's shaders (`scene3d.wgsl`, the new `thin_film.wgsl`), and the PR merged main to stay mergeable. On the work,
at e2b27fad9 (main 535c7eaf1 merged), the test fails at its hash line:

```
FAIL  tests/acceptance/5219/clean-export-hashes.test.ts > AC2 … measured at b93f8a96fe
AssertionError: the receipt's frame_hashes are the merge base's: expected [ Array(1) ] to deeply equal [ Array(1) ]
-   "841fd375399d24a5225dc810413eafe9dbafd54e2d7930a9afe8155ef1c1a635",
+   "ecaf6e215a0616ee4203c72443fa8346d1e4f7284f490e9238a1c03ec87a9848",
```

Main's own program draws the work's picture. Unit i5219d built the merge's main parent (535c7eaf1's `over3d.rs`) and
the work in one clone and exported the same still twice each: all four receipts read `ecaf6e21…`, on NVIDIA GB10,
Vulkan. So the work keeps the merge base's frame hash. The first draft can't see that: its constant names a base
that is no longer the merge base, and no change to the work could make it pass without undoing main's shader change.

## How the redraft was made

The test went to a fresh run of the suite's blind job with the same inputs as the first: issue #5219, the design
(none linked), and the base, now 492efe4b9, the main the PR merged at landing. It never saw the work, the first draft
or this dispute, and was not told why a redraft was asked for. It wrote the clean still export through the same
surface and left its constants to be read at the base. Unit i5219e read them from a build whose crates equal the
base's (the work's head with the base's `over3d.rs`), twice; the job filled them in.

The base's readings (unit i5219f, NVIDIA GB10, Vulkan): receipt frame hash `ecaf6e21…` on both runs, the hash the
work and 535c7eaf1's main both read in i5219d; PNG `000000.png` SHA-256 `403ce03c…` from the second run. The first
run printed the whole `exported` reply with that frame hash, then the process died with SIGSEGV at exit after a
freedreno driver line on stderr (`VK_ERROR_INCOMPATIBLE_DRIVER` opening `/dev/dri/renderD128`). That is the base's
own behaviour; the redraft still asks `deep-show run` to exit 0. The work's run of the redraft, and its planted twin
(one byte of the drawn frame flipped), are reported on the PR.

## What is decided, and what is yours

Nothing is decided. The first draft stays where it is, unedited, and fails at its hash line; no lane skips it. The
redraft runs beside it. Whether the redraft stands in for it is the owner's ruling.
