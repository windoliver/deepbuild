# deep-app

## What it is for

The macOS app shell on deep-shell's `ui` (issues #337, #338, #326, #327, #339, #105, #1172 and on): the window as one list and one page (#1461: the list on the left, then an ask's card, a session's page or a project's page, with the box at the foot of every page), the menu-bar count, the question card with its arming and confirmation, notifications, setup, capture, and the canvas drawn from the canvas crates. It reads the record only from the hub's socket through one record reader. People run it; deep-replica and deep-gpu-layer build on it.

## Where new code goes

- One module per surface in `src/` (`card.rs`, `question.rs`, `views.rs`, `list.rs` for the list's rows and when they move, `empties.rs`, `unread.rs`, `commands.rs` for ⌘K, `capture.rs` and so on), declared in `src/lib.rs`. `src/main.rs` holds only the app's start, its menu bar and its notifications; the probes the suites run as `deep-app --flag` are each a file in `src/probes/` (#1457).
- Hub calls go through `src/hub.rs`, and the record is read only through `src/record.rs`. A view that draws the record or bound values observes them with `record::observe`, and an age it shows sets its next tick from `states::ages_written` (#1546), so a change marks the window dirty with no input.
- Canvas text goes through deep-text-gpui (`src/text.rs`), never GPUI's text system, which stays for the chrome.
- What the window says with nothing drawn is `src/said.rs` (#3232): the one polite live region, its last five lines as rows, and the closed list of changes it says. A new kind of line is a change read there from the record's events or the card's state table, in the copy table's words; no view announces anything itself.
- Unit tests sit in a `#[cfg(test)]` module in the file; integration tests in `tests/`; pixel tests rendered offscreen in `screens.rs`.
- Brand assets live in the repo's `brand/` folder, listed in `brand/surfaces.json`; `src/brand.rs` embeds their bytes as they are.

- A view's `render` reads no fixture state, which `scripts/render-lint.mjs` holds (#1454). Installed views mount through `src/installed.rs`; the app's paired key and its signature are `src/device.rs`, and a card's answer leaves through `src/answer.rs`.

## What it may import

The app: the top of the stack. It may use the canvas crates (deep-canvas-marks, deep-canvas-cells, deep-text-gpui, deep-marks-gpui, deep-gpu, deep-effects-render for the chrome operators, #1434, deep-canvas-effects for the chrome-fx@1 pack read as data, #1436, deep-images for chrome thumbnails, #1486, deep-text for the bundled code face's bytes, #1458, and deep-scene3d-render, deep-canvas-scene3d, deep-canvas-motion and deep-play's `scene` for the canvas panel's GPU-layer view of a 3D writer layer, #2494) by crate name only, and talks to the hub over its socket, never by linking hub code. No core crate imports it. It sits outside `scripts/canvas-lint.mjs`'s and `scripts/text-lint.mjs`'s scope.

## Deviations

- `screens.rs`: a `harness = false` test target outside `tests/`, since AppKit needs the main thread and preflight's perf run drops a change's own `tests/` files, so this suite counts in its measured workload.
- `Cargo.toml`: the `acceptance_34` test target points at `tests/acceptance/34`, outside the crate; those tests are written blind and never edited here.
- `src/answer.rs`: under the `test-confirm` feature, in no shipped build, a file stands in for the OS's prompt, since an environment variable in the shipped app would let an agent answer for you (#1454).
- `src/plain.rs`: the planted programs (#992's in `states.rs` among them) read `DEEP_HUB_PLANT` once, through `plain::planted`, and only in a build with the `env-plants` feature, which a release build refuses (#1408, #1457). The `fixtures` feature holds the replica's doors (`AppState`, `events.rs`, `bound::set`); no shipped build has it (#1457).
- `src/chrome_fixture.rs`: #1434's `chrome@1` fixture and the wrong programs `DEEP_CHROME_PLANT` selects, in no shipped build. It builds under the `chrome-fixture` feature, which unlike `env-plants` builds in release, since the budget run times a release build.
- `src/spike.rs`: #337's spike window, in no shipped build. It builds under the `spike` feature, through the crate's dev-dependency on itself, for the suites that keep #337's and #79's proof, and for the planted build #1172's suite opens.
- `panels/`: JavaScript panels that are test fixtures, not app code to tidy. `claude-code/` and `codex/` were written by each agent from `docs/spikes/337/panel-brief.md` and the toolkit's docs of the time (gpui-shell, retired by #4375) alone; the `338-*` ones fill #338's slots, and `338-cap20`, `338-drop-folded`, `338-hide-newest` and `338-list-superseded` are planted faults the kit must name.
- `fixtures/quotes.json`: a synthetic seeded random walk recorded once, not market data; #337's panels read it, under the `spike` feature only, and the tests compute their expected values from the same recording.
