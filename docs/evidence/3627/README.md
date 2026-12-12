# #1482's reused-view accessibility on deep-shell (Mac17,10, macOS 27.2, December 10, 2026)

#3627 asked whether `gpui-fast` 0.1.19's own retained accessibility met #1482 AC8. #4382 deleted every vendored GPUI tree,
so the issue was retargeted, with the owner's approval, onto the shell that replaced them: `crates/deep-shell`. Nothing
in deep-shell needed changing. A view it reuses keeps what it drew:

- `ui/window/in_place.rs` redraws only the notified views and copies every other view's accessibility, dispatch and
  hitbox entries forward;
- `ui/window/reuse.rs` (`Window::reuse_view_paint`) copies a reused view's accessibility and dispatch nodes into a
  full frame;
- `deep_shell::ui::frame_counts::reuse_plainly` is the planted switch: it turns the in-place path off and copies no
  accessibility nodes on reuse. `deep-replica`'s `DEEP_DRIVE_PLANT=reuse-drops-accessibility` sets it.

Runs were on the base `2e686ba22`, on the merge of `origin/main` at `ae1897bdd` (head `53f9f14db`), and last on the merge
of `origin/main` at `818bdaac2` (head `b12ef0581`), which changed nothing under `vendor/`. Debug
`deep-drive --features env-plants`; every test but one under a `scripts/throttle.mjs test` grant (Notes names it); builds under `scripts/lease`.

## Criteria

| Criterion | Proof | Base `2e686ba22` | Head `53f9f14db` | Head `b12ef0581` |
|---|---|---|---|---|
| A frame that reuses a cached view keeps its accessibility nodes, action listeners and focus, node for node with a refreshed frame | `tests/acceptance/1482/access.test.ts`, tests 1 and 2 | pass | pass | pass |
| The planted switch fails it, naming the node | the same file, test 3 | pass | pass | pass |
| `tests/unseen-window.test.mjs` passes | its two tests | 1 pass, 1 `BLOCKED: the screen is locked` | 2 pass, on `ef701f8c8` | 2 pass |
| The carried-patch table has no #1482 row | `node scripts/vendor-rebase.mjs check` | exit 0, 12 rows | exit 0, 13 rows | `vendor/` unchanged |

### `tests/acceptance/1482/access.test.ts`

```
npx vitest run --root tests/acceptance/1482 access.test.ts --no-file-parallelism --testTimeout=600000
```

Head, 05:01 UTC, load 14.7 on 18 cores: 3 passed. The first of the 100 sibling frames (the pointer between rows 2
and 3 of the 1,000-row list) reused 21 views, 20 `deep_app::views::RowView` and `deepbuild/home`, and none of them
rendered again over the 100 frames. With accessibility active, the tree after the move onto row 3 equals the tree after
a refresh, node for node, the list's focus (row 5, clicked first) in both. Under the plant:

```
AC8 planted: window "" (node 1) differs in children: ["13796666053062066497"] against ["13796666053062066497","10040809403857601015"]
```

The base run, 03:08 UTC, and the last head's, 19:23 UTC at load 29.2, read the same 21 views and the same planted line.

### `tests/unseen-window.test.mjs`

`a hidden window is drawn for its assistive client, and for nothing else` (`cargo test -p deep-app --test unseen`,
5 passed) passed on the base and on every head run. `the real app, minimized before a client asks, gives it the open
asks and then each change` reads the real `deep-app` through the Accessibility API, which a locked screen refuses; it
skipped `BLOCKED: the screen is locked` at 03:09 UTC on the base.

On an unlocked screen it failed twice before it passed, each for a reason that was the test's and not deep-shell's.
Both fixes were the owner's call:

1. 05:40 UTC: `actual: { count: [ '', '' ], asks: 2 }`. deep-shell's macOS adapter, ported from AccessKit 0.27, gives a
   `Role::Label` its name as `AXValue`, not `AXTitle` (`label_is_exposed_in_value` in `ui/access_mac/node.rs`).
   The deleted vendored fork, 0.26.3, gave it as the title. The window did carry both asks while minimized.
   `tests/unseen-window.swift` now reads `AXValue` when the title and description are empty.
2. 13:47 UTC: `actual: { count: [ '5 asks need you', '4 asks need you' ], asks: 2 }`. The hidden window took each
   change, but since #1531 the hub's doctor raises three setup asks in a home nobody set up: Claude Code's hooks, its
   MCP entry, and Codex on `PATH`. The test now runs `deep setup` in its temp home before seeding it. An empty file sits
   where Claude Code's installer would put it (`adapters/install.json`'s `lands`), so nothing is downloaded, and the
   `PATH` is node's folder and the system folders, so no Codex is found. Setup stops only at the login service, which
   a temp home can't have. A run at 14:07 UTC seeded first and read no count line: setup takes `setup-finished.json`
   away and writes `setup-stopped.json`, so the app opened on Set up. The seed now follows setup.

Head `ef701f8c8`, 18:33:43 to 18:33:52 UTC, load 19.5 on 18 cores: 2 passed. The minimized window read
`2 asks need you` with both questions, then `1 ask needs you` after `deep inbox answer`. Head `b12ef0581`, 19:23:58 to
19:24:06 UTC under a test grant, load 27.3, screen unlocked: 2 passed.

### `node scripts/vendor-rebase.mjs check`

Exit 0 on both. The rows name #503, #2434, #4370 (two), #205 (two), #4678, #4378, #1914, #4426, #5129, #4039, and on
the head main's #1552. None names #1482: deep-shell's reuse is our own code, and the four #1482 hunks left with
`vendor/gpui-pre` in #4382.

## Notes

- The base's carried-patch check ran with no build grant, from about 01:18 to 01:37 UTC; the head's ran under
  `scripts/lease`.
- Two earlier requests, 01:18 to 02:18 UTC, got no test grant within 60 minutes and ran nothing.
- The passing `tests/unseen-window.test.mjs` run, 18:33:43 to 18:33:52 UTC, ran with no test grant, on the owner's word
  to ignore load blockers. Both test slots were held by other sessions, and no timed grant was held. Its request
  had queued from 18:22:31 UTC.
