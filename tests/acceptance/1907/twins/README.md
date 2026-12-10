# Twins for the 1907 tests

`#1907.ee5abddf` (AC2) fails on the merge base at its assertion, so it needs none. `#1907.0d8e070f` (AC1) passes on
the merge base (its results against themselves), so it needs a wrong program.

| Criterion | Twin | The planted fault | Tests it fails |
|---|---|---|---|
| `#1907.0d8e070f` (AC1) | `keeps-no-video` | `packages/checks-journey/src/run.ts` trimmed as the issue asks, but the trim also stops keeping `.webm` files: the video is looked up by name among the artifacts, so every browser run keeps no video and fails ("the run kept no video") | `result.test.ts`'s one test, at its assertion (`cart-total`, `login` and `motion` differ) |

The twin is kept as its wrong line in `keeps-no-video/lines.json`. It edits one line of `drive()` in
`packages/checks-journey/src/run.ts`, the filter that picks the artifacts out of the run's folder:

```ts
const artifacts: Artifact[] = readdirSync(out).filter((f) => f.endsWith('.png') || f.endsWith('.webm')).map((name) => ({ name, path: join(out, name) }));
```

becomes

```ts
const artifacts: Artifact[] = readdirSync(out).filter((f) => f.endsWith('.png')).map((name) => ({ name, path: join(out, name) }));
```

The report still names `video.webm`, but `index.ts` finds no artifact by that name, so the run stores no video.

On December 2, 2026 the twin was redrafted blind against the change at commit `fca1a04f0` (#4373). Until then it was a
whole-file copy of the old merge base's `run.ts`. That copy spawned `runtime/driver.mjs`, which #4373 removed, so laid
over the change it found no driver and planted nothing.

Planted over `fca1a04f0`, `result.test.ts` fails at its assertion (`cart-api`, with no browser, still agrees). These
lines are picked from its diff:

```text
 FAIL  result.test.ts > #1907.0d8e070f for the recorded journeys in its suites, the package's result is byte for byte the merge base's, less the deleted fields
AssertionError: this checkout's results, against the merge base's less the deleted fields: expected '{\n  "cart-total": {\n    "run": "<ru…' to be '{\n  "cart-total": {\n    "run": "<ru…' // Object.is equality
    "cart-total": {
-     "outcome": "passed",
+     "outcome": "failed",
+         "message": "the run kept no video"
-     "video": "<sha 1>",
+     "video": null,
-     "cause": null,
+     "cause": "the run kept no video",
    "login": {
-     "outcome": "passed",
+     "outcome": "failed",
+         "message": "the run kept no video"
-     "video": "<sha 4>",
+     "video": null,
    "motion": {
-     "outcome": "passed",
+     "outcome": "failed",
+         "message": "the run kept no video"
-     "video": "<sha 2>",
+     "video": null,
 ❯ result.test.ts:113:111
      Tests  1 failed (1)
```

Unplanted, the same run at `fca1a04f0` passes (`Tests  1 passed (1)`).
