# Acceptance tests for #1870: a 3D render-back that fails to draw reads as a timeout, and one the device raised an error on is presented

Written first, from issue #1870 (its report, scope, criteria and proof line), the two design sections it links and the
base commit `f982cff48a` ("Merge pull request #5180 …"), by a job that never saw an implementation; none existed. The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job. The
seventh criterion, "Shown to you", is a taste call on screenshots and has no test here.

## What was read

- Issue #1870 and `docs/canvas-primitives.md`: Render-back (the reply `{rev, issues, …, presented | not_presented(reason),
  snapshots: [{sha256, w, h}], …}`) and Liveness and recovery ("GPU-layer views take the placeholder rung with the
  reason").
- The base's `crates/deep-show`: `main.rs` (a scenario's `planted` string; a name no list knows answers
  `{"ok":false,"code":"bad_input"}`), `answer.rs` (`run` and `screen`), `hub.rs` (`Hub::draw3d`, `present`),
  `probe.rs` (a 3D `render_back`), `over3d.rs` (`shown3d`, `painted3d`), `maps.rs` (`evaluate3d`), `scene3d.rs`
  (`Gpu3::draw`), `window.rs` (the window `deep-show screen` draws), `hub/bands.rs` (the `screen` call's bands), and
  `crates/deep-gpu/src/device.rs` (`Raised.kind`: `validation`, `out_of_memory`, `internal`).
- `tests/acceptance/1722`, whose scenario shape this suite follows and whose snapshot reader and pixel hash
  (`snapshotOf`, SHA-256 of width, height and RGBA) it imports.

## The fixture

One document `01JB1870D00000000000000001` on panel `main` (`[0, 0, 800, 600]`), written by session `sess-1870`: a
`camera@1` 8 m out on z and one `mark.box@1` with id `box`, no light, `requires: {modules: {scene3d: "^1"}}`, 320 × 240.
The big box has `params.size: "big"`; the clean box has `[2, 2, 2]`. Every call is at t = 0 and 320 × 240.

## Surfaces

`deep-show run`, one scenario a run, with these calls:

- present: `deep_show` with the whole document and no `include` (the revision is checked as rev 1, nothing drawn);
- present with pixels: the same with `include: ["pixels"]`, the presenting render-back;
- render_back: `{"call": "render_back", "session", "doc", "t": 0, "rev": 1, "size"}`.

`deep-show screen` for the third criterion: the same scenario with `window: [800, 600]`, `out` and `t: 0`, its calls
the present and `{"call": "screen"}`, whose reply lists the document's writer layer by name.

| File | Criterion | What it drives and expects |
|---|---|---|
| `coded-refusal.test.ts` | AC1 `#1870.2ee57c9d` | big box: present then render_back. The render_back reply is `outcome: not_presented` with an issue `{path: items/box/params/size, code: out_of_range}`; a failure names the outcome, reason and code it got, and what deep_show answered first. |
| `no-gpu.test.ts` | AC2 `#1870.37f06768` | clean box under plant `gpu_absent`: present then render_back; and present with pixels. Each names `unsupported_platform` as its `reason` or `code`, is not presented, and is never `timeout`. |
| `panel-placeholder.test.ts` | AC3 `#1870.9ed74ada` | big box in `deep-show screen`: the window's reply, its `replies` left out, holds `out_of_range` in an object whose `layer` is the document's layer, or under a key that is the layer's name. No pixel is read (the issue leaves the picture to its taste call). |
| `raised-validation.test.ts` | AC4 `#1870.76a6bc30` | clean box under plant `renderer_raises_validation_error`: present then render_back; and present with pixels. Each is `not_presented` with an issue holding the value `validation`; a failure names the snapshot it got. |
| `clean-hash.test.ts` | AC5 `#1870.623f0895` | clean box, no plant: render_back, and present with pixels. Each raises no issue, is presented, and its snapshot's pixel hash is the one measured at the base (below). |
| `timeout-twin.test.ts` | AC6 `#1870.00ef632e` | the first criterion's scenario under plant `draw3d_errors_as_timeout`: the first criterion's judge fails it, its failure naming `timeout`. |

## Planted programs

Each is set as the scenario's own `"planted": "<name>"`, the field the base already parses, never by an environment
variable. None exists at the base, which refuses each with `bad_input`.

- `gpu_absent`: the hub has no GPU, as on a machine with none.
- `renderer_raises_validation_error`: the 3D renderer raises one validation error on the device during the frame it
  draws.
- `draw3d_errors_as_timeout`: every 3D draw a render-back goes through (`Hub::draw3d`, and `render_back`'s own
  draw) maps every error to `timeout`, as the issue reports the base did.

## The base's pixel hash (AC5)

`f059033a28adfc1116a123b48018458ee610b8b2ee3880564585f2bd86d8412f`, measured at `f982cff48a` on an Apple M5 Max
(Metal 4, macOS 27.2), for both render_back and the presenting deep_show of the clean box: SHA-256 of the snapshot's
width and height (u32, big-endian) and its RGBA bytes, as `tests/acceptance/1722` hashes pixels. It is this GPU's
reading: on another GPU the value has to be measured again at the base before the test can judge anything.

## What the base does

Observed in `BASE-FAILURE.txt` unless marked as read from the code.

- The issue's premise doesn't hold at the base. The issue says a box whose `size` is a string passes the check and is
  refused only when drawn. At `f982cff48a` the check refuses it: `deep_show` answers `outcome: "refused"` with an
  issue `{check: "document.validate", code: "out_of_range", path: "items/box/params/size", actual: "big"}` (the form
  check #1973 added). The presenting deep_show never draws it. render_back of that refused rev 1 still does, which is
  why the first criterion is judged on render_back alone.
- AC1: render_back of rev 1 answers `{"code": "out_of_range", "path": "items/box/params/size", "issues": [{"code":
  "out_of_range", "path": "items/box/params/size", "what": "the 3D frame can't be drawn", …}]}`: already coded, never
  `timeout`, but with no `outcome`, so the test fails naming `outcome undefined` and `code "out_of_range"`. The issue
  expected the base to answer reason `timeout` here; it doesn't.
- AC3: fails on its first step: the document is refused at check, so it is never presented and has no layer in the
  window. Read from the code, not observed: a layer whose 3D draw fails is skipped with `continue` (`window.rs`).
  While the check refuses the issue's document, no implementation can pass this test without a criterion change.
- AC2, AC4, AC6: the base refuses each plant name with `{"ok":false,"code":"bad_input"}`. Read from the code, not
  observed: with no GPU the base's presenting deep_show answers `not_presented`, reason `timeout` (`Hub::present`
  takes an `unsupported_platform` draw as no pixels), while its render_back answers `{"code":"unsupported_platform"}`;
  and nothing in `crates/deep-show` reads `Device::take_raised`, so a frame the device raised an error on is presented.
- AC5 passes at the base by construction: its expected value is the base's own hash.

## Running

    CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- \
      npx vitest run tests/acceptance/1870/<file> --testTimeout=600000

after `npm ci` and a build of the workspace packages (`vitest.config.ts` imports `scripts/lanes.mjs`, which needs
`@deepbuild/config-eval` and `@deepbuild/hub` built). Each file builds `deep-show` with `cargo build --locked --bin
deep-show` into `$CARGO_TARGET_DIR` (or `target/`) and copies the binary out. Every file but `no-gpu.test.ts` draws on
the Metal device and needs macOS; off it they fail INCONCLUSIVE, never pass. `BASE-FAILURE.txt` holds each file's run
at the base.
