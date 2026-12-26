# Blind redraft of #2856's AC1: the web player stops when the core fails while a piece plays

| ID | Criterion | File |
| --- | --- | --- |
| `#2856.4a55999e` | The core's frame call throws at step 300: the player is paused, says so once, and asks for nothing more | `stopped.test.ts` |

## What I read

Issue #2856's text; the design sections Export: web player, Seam and backend, and Dogfooding; `AGENTS.md`;
`GLOSSARY.md`; and the base, main at `82944da9d0`, as an export with no git history and without #2856's own tests and
evidence. In it: `crates/deep-player/web/element.js`, `crates/deep-player/src/page.rs`, the page glue under
`crates/deep-player/web/dist/full/`, `crates/deep-show/src/export.rs` and `export/web.rs` (the index page and the
planted players), `scripts/wait-ratchet.mjs`, `tests/acceptance/172/` and `169/helpers.ts`, and `322-redraft-a/` and
`5969/` for their form.

My session's context also showed a few of main's newest commit titles and an index of notes on other issues. None names
#2856's tests, and nothing here rests on them.

## The world

#172's lab with its 600-step track, from `../172/helpers.ts`, imported and unchanged: exported by `deep-show run`,
served by its test server and opened in headless Chrome with WebGPU.

The shim goes in once the player is ready. It takes `Player` from `deep-player-glue`, the name the index page's import
map gives the page glue, and wraps `Player.prototype.frame`, the frame call `element.js` makes on every display frame.
The first call at or past step 300 runs the core to step 300 exactly, then throws. Every other call goes through. The
shim's message holds no digit, so only the player can have written the step. `requestAnimationFrame` is wrapped too, to
count what the page asks for after the throw; the watcher's own frames go through the browser's and aren't counted.

Nothing rests on a file name, a hash, or a wasm export's name or arguments, which a rebuild may change. `Player` and
`frame` are the names in `page.rs` that `element.js` calls.

A bundle, page or player that couldn't be set up, and a shim that never threw, are `BLOCKED: …`.

## What each test drives and reads

| Test | Drives | Reads |
| --- | --- | --- |
| The untouched export | `play()` from step 0 into the throw, then every display frame for 5 s | At the next display frame: `paused` is true; one `[data-deep-notice="stopped"]` shows, naming 300 and the shim's message. After the 5 s: `ended` fired 0 times, the page asked for 0 animation callbacks since the throw, and `probe().stopped` names 300 |
| The planted player | The same, on an export with `planted: web_plays_on_failure` | The same judgement fails, on `paused`, naming step 300 |

## Wrong programs

| Program | Fails with |
| --- | --- |
| Planted `web_plays_on_failure`: catches the failure and plays on | `after the core's frame call threw at step 300, paused reads true by the next display frame`. On the base it went on: no notice, 300 animation callbacks asked for, `ended` fired, `probe().stopped` null |
| The program before #2856's work | The same line, by the issue's own account of it. Not run: it isn't in the base |

## Readings I chose

- "Throw at step 300": the core has reached step 300 when its frame call throws. A display frame may land past step 300
  on a busy machine, so the shim asks the core for step 300 itself. "The step the player held" is then 300 on any machine.
- "By the next display frame": read in the first animation callback after the one that threw, before any callback the
  page asked for.
- "In the 5 s after": counted from the throw, until 5 s past that next display frame.
- "Naming step 300": the number 300 stands on its own in the notice's shown text, and in `probe().stopped` as JSON. The
  issue gives neither the notice's wording nor `stopped`'s shape.
- `stopped` is the value of the notice's `data-deep-notice` mark, as #172's README has each notice marked.

## How to run

```sh
node scripts/throttle.mjs test --wait 240 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/2856-redraft-a --no-file-parallelism --testTimeout=1800000 --hookTimeout=1800000
```

It needs `deep-show`'s and `deep-logic`'s debug builds, Google Chrome and a WebGPU adapter. `BASE-RUN.txt` is the run on
the base: both tests pass in 324 s, exit 0.
