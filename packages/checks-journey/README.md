# @deepbuild/checks-journey

## What it is for

The first-party journey check kind (#37). It drives a browser journey with the `deep-journey-cdp` engine (`crates/deep-journey-cdp`, #4373) against a stack env-local started from the run's own checkout, checks the end state, and keeps the video, screenshots and trace as evidence that outlives the stack's teardown; an API journey drives the stack's service with real requests and reads the end state back from it. It also holds the feature list (`.deepbuild/features/`), the changed features' journeys with their neighbors, saved scripts and replays, the "no visible change" comparison with the merge base, the latency check, screens compared with masks, motion assertions, a model's reading of a screen, and the layout reading (#3424): a passed journey's saved script replayed at 390 × 844, in dark and both, each step read for findings (a used control no scroll reaches, cut-off text, overlapping controls, a control with no name, text under 4.5:1), which fail a requirement only when it names the width, theme or finding. It also holds the keys reading (#3237): a passed journey's saved script walked again with no pointer event, each control found by Tab (at most one press more than the page's focusable elements) and pressed by Enter, or Space where its role takes Space, each step read `reached`, `not reached` or `reached and nothing happened` with its Tab stops, which fails a requirement only when it names the keyboard. `journeyCheckKind(host)` fills the check.kind@1 slot for the kind `journey`. Nothing in the hub calls it yet: the hub's kind table (`packages/hub/src/kinds.ts`) holds no `journey` kind, so no gate run reaches this package. The [journey benchmark](../../benchmarks/journeys.mjs) and [journey tests](../../tests/acceptance/37/) drive it directly. The [driver tests](../../tests/acceptance/4373/) cover the Rust boundary.

## Where new code goes

- `src/index.ts`: the public entry and the run itself (the stack, the record, screens, latency, motion, the check.kind@1 fill); `src/journey.ts`: the journey file as data, with lines, and its review; `src/run.ts`: one driver run through host@1; `src/api.ts`: API requests.
- The driver is the Rust binary `deep-journey-cdp`, one process per run, started through host@1; it drives Chromium over `--remote-debugging-pipe`.
- `src/features.ts`, `src/compare.ts` (steps against the last PASS), `src/replay.ts` (saved scripts and the journey they carry), `src/latency.ts`, `src/screens.ts` and `src/png.ts` (pixels, masks, highlights, side by side), `src/motion.ts`, `src/reading.ts` (the quote rule), `src/layout.ts` (layout findings from the facts the driver reads), `src/keys.ts` (the keys reading's steps and its failure).
- Tests: `test/` for regressions; the acceptance suites are `tests/acceptance/37/`, `tests/acceptance/3424/` and `tests/acceptance/3237/`.

## What it may import

Extension layer. It reaches `@deepbuild/checks-command`, `@deepbuild/conformance`, `@deepbuild/env-local`, `@deepbuild/evidence`, `@deepbuild/gate`, `@deepbuild/supervisor` and `@deepbuild/verdicts` (types) through their package entries, plus `yaml` and `node:` built-ins. Every process (the driver, the stack) starts through the host it is given. It never imports the hub, the CLI or the app.

## Deviations

- The driver runs as you (`run_as_you`), not under the file grant: Chromium's GPU process lists `/sys/bus/pci` and fontconfig lists the font folders, which the sandbox's read grant never allows (it reads files, never lists folders), so the browser dies there. It is DeepBuild's own runtime, like env-local's seed step, and still reaches only the stack's host; the page it drives is the repo's, served by the stack started from the run's checkout.
- `src/index.ts`: `journeyCheckKind` answers a spec of kind `command` through `@deepbuild/checks-command`, an extension importing a sibling extension: check.kind@1's kit cases are command suites, and a kind that fills the slot must pass them (tests/acceptance/37/README.md, Readings: The kit).
- The engine decodes PNGs itself (`crates/deep-journey-cdp/src/png.rs`, after `src/png.ts`'s decoder) to tell two frames apart outside the masks: it runs in the run's own process, outside the TypeScript sources.
- The video is a VP9 WebM: Chromium's screencast is encoded with WebCodecs in a page of the engine's own and muxed in Rust, with no transcode, so the evidence store checks a WebM whole at intake (its Segment's size finalized) instead of an MP4.
