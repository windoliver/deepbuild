# Twins for the 1821 tests

No implementation existed when these tests were drafted, so no twin folder is here yet. A twin is the merged
implementation with exactly one rule broken as below, and nothing else changed. A twin changes product files only,
never a file under `tests/`, and is kept as its wrong lines in `twins/<name>/lines.json` (the line form,
`tests/acceptance/1832/README.md`). "Replaces" names the file its lines change; the implementer names the real one.

| Criterion | Twin | Replaces | The one rule it breaks | Test it fails, and where |
|---|---|---|---|---|
| `#1821.ced841a8` | `media-without-bell` | the file that registers the media module's kit fixtures (at the base, `crates/deep-canvas-media/src/module.rs`, the `r.fixture("bell", …)` line and its `.sidecar(…)`) | The media module never registers its `bell` fixture, in any build, scene3d in it or not. Its other fixtures, its manifest and everything else are as shipped | `bell.test.ts`, at `media registers its bell fixture in a build with scene3d; its fixtures are …` |

`#1821.92695bab` has no twin: its wrong program is the merge base, which has no `test-core-motion-media` feature and
whose media manifest requires scene3d (`../BASE-FAILURE.txt`). The criterion's own planted manifest,
`--planted media_requires_scene3d`, is a surface of the shipped binary that the second test of `film.test.ts` drives,
not a twin.

`bell.test.ts` is expected to pass on the merge base (the base registers the bell wherever media is built), so the
before lane needs this twin to see it fail.
