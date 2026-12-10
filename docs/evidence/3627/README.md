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

Runs were on the merge of `origin/main` at `ae1897bdd`, head `53f9f14db`, and before that on the base `2e686ba22`. Debug
`deep-drive --features env-plants`; every test under a `scripts/throttle.mjs test` grant; builds under `scripts/lease`.

## Criteria

| Criterion | Proof | Base `2e686ba22` | Head `53f9f14db` |
|---|---|---|---|
| A frame that reuses a cached view keeps its accessibility nodes, action listeners and focus, node for node with a refreshed frame | `tests/acceptance/1482/access.test.ts`, tests 1 and 2 | pass | pass |
| The planted switch fails it, naming the node | the same file, test 3 | pass | pass |
| `tests/unseen-window.test.mjs` passes | its two tests | 1 pass, 1 `BLOCKED: the screen is locked` | see below |
| The carried-patch table has no #1482 row | `node scripts/vendor-rebase.mjs check` | exit 0, 12 rows | exit 0, 13 rows |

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

The base run, 03:08 UTC, read the same 21 views and the same planted line.

### `tests/unseen-window.test.mjs`

`a hidden window is drawn for its assistive client, and for nothing else` (`cargo test -p deep-app --test unseen`,
5 passed) passed on the base. `the real app, minimized before a client asks, gives it the open asks and then each
change` reads the real `deep-app` through the Accessibility API, which a locked screen refuses; it skipped `BLOCKED:
the screen is locked` at 03:09 UTC.

### `node scripts/vendor-rebase.mjs check`

Exit 0 on both. The rows name #503, #2434, #4370 (two), #205 (two), #4678, #4378, #1914, #4426, #5129, #4039, and on
the head main's #1552. None names #1482: deep-shell's reuse is our own code, and the four #1482 hunks left with
`vendor/gpui-pre` in #4382.

## Notes

- The base's carried-patch check ran with no build grant, from about 01:18 to 01:37 UTC; the head's ran under
  `scripts/lease`.
- Two earlier requests, 01:18 to 02:18 UTC, got no test grant within 60 minutes and ran nothing.
