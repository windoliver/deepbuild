# #687 blind redraft: AC15, the receipt names the fallback the design allows

This folder redrafts `tests/acceptance/687/ac15-web-player.test.ts`, which proves AC15 `#687.63769bc3`: "The web
player, driven in headless Chrome with WebGPU by the recorded input track, gives evaluated data and physics step
hashes equal to the app's at 20 sampled times on the reference Mac, makes no network request, and holds no record
write or ask; with WebGPU switched off, the index page opens the fallback page, never starts the player, and the
receipt names the fallback".

Written from issue #687, `docs/canvas-primitives.md`, `tests/acceptance/687/` and base `3362b4276` (with the original
suite, `e3503d48b`). It never saw an implementation of #687. `tests/acceptance/687/` is not edited.

## The dispute

The original's second test asserts `expect(e.fallback, 'the receipt names the fallback').toBe('page')`. The criterion
asks only that the receipt *name* the fallback. The design gives two fallbacks, and the lesson's playable page is past
its caps, so a right export names `tour_only`.

`docs/canvas-primitives.md`, "Export: web player":

- line 8785: "Bundle: … and as its fallback the piece's playable page, or past the page's caps a page of its tour"
- line 8786: "Receipt adds: `player: {…}, fallback: page | tour_only, …`"
- line 8792: "Without WebGPU, … the fallback page plays instead: the full playable page for a piece within the page's
  caps, and past them a page of the piece's tour, which the receipt marks `tour_only`."

`docs/canvas-primitives.md`, "Export: playable page", line 8770:

- "Each state is keyed too by the hash of every carried state the core's carried-state list holds (bakes, tails,
  checkpoints and world pages, whichever modules registered them), … so two paths that leave any carried state
  different stay two states even when everything drawn matches, such as a logic item's private flag"
- "A piece past 64 states or 256 edges is refused, naming the controls that multiply or the logic item; the web player
  runs such a piece live, and its bundle falls back to a page of the piece's tour (Export: web player)."

The issue's lesson has stages 0 to 5 with back and next, a 3-option term choice, a 3-option predict choice, the push
and the flap press, a tap control over eight objects, and a Paper/Night view-class choice. Stage 5 alone has the
counter "computed from the taps on the input track", where "a second tap on the same object leaves the counter
unchanged". So which of the eight objects have been tapped is carried state, and the page keys every state by it:
2⁸ tapped sets × the tapped object × two looks, far past 64 states. Even without the counter, stage 5's 9 × 2 states
with 8 tap edges each come to over 140 edges before any other stage is counted. A right export is past the caps, its
bundle carries the tour page, and its receipt reads `fallback: tour_only`. The original fails that right program.

## What changed, and nothing else

| | Original (`687/ac15-web-player.test.ts`) | Redraft (`687-redraft-web/ac15-web-player.test.ts`) |
|---|---|---|
| Helpers | `from './helpers.ts'` | `from '../687/helpers.ts'`, the same file |
| The receipt's fallback | `expect(e.fallback, 'the receipt names the fallback').toBe('page')` | `expect(['page', 'tour_only'], 'the receipt names the fallback, page or tour_only').toContain(e.fallback)` |
| The page the index opens | `expect(at, …).not.toBe('/index.html')` only | the same, then `expect(e.files.map((f) => f.path), 'the page it opens is one of the bundle\'s files').toContain(at.replace(/^\/+/, ''))` |
| Everything else | | the same: describe and test titles word for word, the 20 sampled times, the paths compared, the network, record and ask checks, the WebGPU-off check, the 5 s wait, "the player is never loaded" and "no player reports ready" |

The second added line ties "opens the fallback page" to the bundle's own fallback: the WebGPU-off index must land on a
file the receipt lists, not just on any page other than `/index.html`.

## Criteria → test → planted twin

| Criterion | Test | Wrong program it fails |
|---|---|---|
| `#687.63769bc3`, "the receipt names the fallback" | the second test, `toContain(e.fallback)` | a receipt with no `fallback` (`e.fallback` reads `null`), or one naming a fallback outside `page \| tour_only`, such as `none` or `video` |
| `#687.63769bc3`, "the index page opens the fallback page" | the second test, the page's path among `e.files` | a WebGPU-off index that sends the browser to a page not in the bundle, such as `/unsupported.html` (404 on the bundle's server) or another host's page |
| the rest of `#687.63769bc3` | both tests, unchanged | as in the original |

## Run

On the reference Mac, from the checkout's root, after `npm ci`, with Rust and Chrome as the original needs:

```sh
npx vitest run --root tests/acceptance/687-redraft-web
node node_modules/typescript/bin/tsc -p tests/acceptance/687-redraft-web/tsconfig.json
```

## Runs

- `node node_modules/typescript/bin/tsc -p tests/acceptance/687-redraft-web/tsconfig.json`, with `node_modules`
  linked into the worktree for the run and removed after: clean, exit 0.
- The vitest file was not run, and cargo was not built. The base has no lesson piece, so both tests stop at the
  fixture's first assertion in `lesson()` (reading the energy-stores lesson), as the original does
  (`687/BASE-FAILURE.txt`). Neither planted twin was run.
