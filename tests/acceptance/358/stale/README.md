# #358.155a7e2a: a panel whose update throws keeps its last good tree, marked stale

Written blind from issue #358, `docs/technical-design.md` (Dogfooding; Tests written first; Panel; the Decided row "Where agent-built panels run"), `docs/canvas-primitives.md` (Panel runtime and panel host), `docs/extension-guide.md`, `AGENTS.md` and the base commit `32fabf01`. The implementing agent doesn't edit these files; a dispute goes to a blind redraft of this job.

Criterion: "A test panel whose fifth update throws keeps showing its fourth tree marked stale, and the error reaches its author's page once; a host that blanks the panel or drops the stale mark fails, naming the panel".

## Run

```sh
node --test --test-concurrency=1 tests/acceptance/358/stale/stale.live.test.mjs
```

macOS only. The file builds `cargo build --release --locked -p deep-panel-host -p deep-app --features deep-app/panel-check`, the same build `docs/spikes/358/record.json` names, and runs `target/release/deep-app` (`CARGO_TARGET_DIR` honored). No window is shown: the check is headless.

## The surface (my choice: the issue names none)

The base's served panel check, `deep-app panel-check ... --serve` (`crates/deep-app/src/panel_check.rs`), driven as `../README.md` describes it, with these additions:

- **`--author-page <file>`**: where the check delivers what goes to the panel's author. Each message is one JSON line appended to the file, `{"panel": "<the panel's id>", "error": "<text>"}`, and `error` holds the message the script threw. The panel's id is `id` in its `gpui-shell.json`, as the host reads it at the base.
- **`{"cmd": "shown", "png": "<path>"}`**: what the window shows for the panel now. The reply is `{"panel": "<id>", "stale": true | false, "tree": <the tree>}`. `tree` has the shape of a served `invalidate` reply's (`{kind, text?, bounds, children}`, a string child a node of its own). The check also writes the window's render to `png`, as `--png` does: 8-bit RGB or RGBA, at `--scale`.
- **`--planted <name>`**, the wrong hosts, built with `panel-check` only and in no shipped build. The served `ready` line gains `"planted": "<name>"`, and lacks it for the real host. Apart from the one change, a plant behaves like the real host:
  - `blanks_on_error`: when an update fails, the panel shows nothing.
  - `drops_stale_mark`: when an update fails, the last good tree stays, with no stale mark, neither in `shown.stale` nor drawn.

Where the plants live (the host, the app's side of the check, or both) is the implementer's call. The flag goes to `deep-app panel-check`, because the check starts the host itself.

## The panel and the run

A gpui-shell script on `@deepbuild/panel`, with its numbers drawn per run. Render `n` fills the panel with a light color for that update and draws `update <n> of <a*b>` in `#111111`. Render 5 throws `new Error("stale358 " + a*b*7)`. The panel's area moves a little on each run, inside a 1512 × 982 window at scale 2.

The check starts with `--updates 1`, so update 1 is made before `ready`. Then the steps are three `invalidate`s (updates 2 to 4), `shown`, `invalidate` (update 5, which throws), `shown`, `ping`, `shown` again. Then stdin closes, and the test reads the author's page.

## What is judged (`judge.mjs`, every failure starting `panel <id>:`)

- After update 4: `shown` names the panel. Its tree holds `update 4 of <a*b>`, `stale` is `false`, and at least 80% of the area's pixels are the fourth fill.
- Right after update 5 threw, and again a frame later:
  - **Kept.** The tree still holds `update 4 of <a*b>`. At least half of the area isn't the window's ground (read at its corner), so the panel didn't go blank.
  - **Marked.** `stale` is `true`. Also, at least 200 device pixels in and around the area (12 points out) differ from the render after update 4, so a mark is drawn.
- **Once.** After the run, the author's page holds exactly one line naming the panel, and its `error` holds `stale358 <a*b*7>`. No line names another panel.

## The tests, and what fails each

| Test | Passes when | Fails on |
|---|---|---|
| the real host | the judge finds nothing, and `ready` names no plant | the base (no `shown`: `panel <id>: after its fourth update, \`shown\` names null`); a host that blanks, drops the mark, or sends the error twice or never |
| `blanks_on_error` | `ready.planted` is the plant, it got through update 4, and the judge finds a `blank` failure; every failure names the panel | the base (`ready` names no plant) |
| `drops_stale_mark` | the same, with an `unmarked` failure and no `blank` one | the base (`ready` names no plant) |

No twin is needed. Each test fails at an assertion on the merge base, and the plants are flags the implementer adds. `BASE-FAILURE.txt` holds the base run, once the caller has made it.

## Assumptions a redraft may revisit

- **The author's page is a file the check writes.** No page exists for a plug-in or for an agent-built panel's agent at the base, and the panel check has no hub. So "reaches its author's page" means "is delivered once to where the check sends the author's messages". A page in the hub, read from the record, would be the same test with a different reader.
- **The panel's origin is `agent_built`**, the only one `panel-check` takes at the base. Its author is then the agent that built it.
- **"Its fifth update" counts invalidations.** The script counts its own renders, so a host that renders more often than it is invalidated fails the update-4 step, naming that step.
- **The stale mark must show in pixels** in or around the panel's area, as well as in `shown.stale`. What it looks like is the implementer's call: a scrim, a badge, a border or a grayed tree all pass. A mark drawn more than 12 points from the area doesn't pass.
- **"Once" is judged over two later frames and a ping**, not over later updates. The criterion names no sixth update, so recovery after a good update isn't tested.
- **The invalidate reply to the throwing update isn't pinned**, beyond its arriving within a minute.
