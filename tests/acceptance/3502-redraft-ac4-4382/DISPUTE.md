# Dispute: the first draft's AC4 can't pass once the app leaves GPUI

The first draft is the first test in `tests/acceptance/3502/still.test.mjs`. AC4 (#3502.e758e239): "A shown window
holding a still document for 60 s runs 0 request-frame callbacks on the new pin, as #1551 reads it. A planted link that
never pauses fails, naming the count".

Its first line is `requireNewPin()` from `tests/acceptance/3502/common.mjs`. That runs `judgePin`, which reads
`vendor/gpui-pre`, `vendor/gpui-pre-apple` and `vendor/gpui-pre-macos` and asks for one release at or past 0.3.13,
`gpui-kit` in `Cargo.lock` and a `gpui-kit` commit in the manifests. Issue #4382 retires all of them: its Scope deletes
the three trees and `gpui-kit`, and its first criterion requires that no `gpui-*` crate is left in `Cargo.lock` or
`vendor/`. The app now runs on `crates/deep-shell`. On any tree that meets #4382, the test throws before it opens a
window:

```
this tree isn't on the new pin, one release at or past 0.3.13:
vendor/gpui-pre/Cargo.toml names no [package] version
...
```

So the real test can never pass after #4382, even though what it guards still holds. The planted twin never calls
`requireNewPin`, so it keeps passing and proves nothing about the real half.

The behavior the criterion protects doesn't depend on the pin. A still window must request no frames. The window's
frame source now lives in deep-shell, as a per-window `CADisplayLink` (`crates/deep-shell/src/ui/frame_link.rs`).
`deep-show live` still answers #1551's `request_frames` and `window.state`. It still takes the scenario's
`planted: "link_never_stops"`, and now maps it to deep-shell's `frame_link::Planted::NeverStops`.

This redraft keeps the judge (`stillProblem`), the 60 s watch from `settled`, the count of 0, and the planted twin with
its "names the count" assertion. It drops only the pin precondition. "On the new pin" now reads "on the toolkit the app
ships", which after #4382 is deep-shell.
