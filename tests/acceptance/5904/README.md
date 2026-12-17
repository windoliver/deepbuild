# #5904 acceptance tests: the game shell in the web player

Written blind from issue #5904, the design sections it links and base commit `6926c9064c`, by a job that saw no
implementation, branch, PR or plan. Every expected value comes from the issue, the design or this suite's own fixture
game. Code at the base was read only to learn how to build and call things. The implementing agent never edits these
files (AGENTS.md, Proof); a dispute goes to a blind redraft.

## How the two sides are compared

The web player's steps advance on the page's clock, so the step a key lands on differs run by run. So **the replica plays
the inputs the page recorded, by step**: a test drives the page with real keys, a pad or touches, reads
`probe().shell.inputs`, and hands that list to the replica's `play`. Both then took the same device inputs at the same
shell steps, and each row is compared: `screen`, `level`, `level_step`, `focus` and `hash`. The inputs the page recorded
are first held to the ones the test sent, in order. A test sends an input only once the step of the one before has run,
so a step takes at most one. No comparison reads a pixel.

## The surface under test

Everything the base has is used as it is: `deep-show run` (one JSON line in, one answer line out) with its `planted` key,
`deep show`, `deep_query`, `logic` and `export` with `video.codec: web`; the bundle's `index.html` with its one
`<deep-player>`, whose canvas takes the keys when it has focus; `ready`, `play()`, `pause()`, `currentTime`, `probe()`;
`probe().records`, the carry records the origin's storage holds; and `deep-drive`'s `play` call with `shell`. Each name
marked *(chosen)* is this suite's, the smallest one the criteria need, shaped like its neighbours.

### `probe().shell` *(chosen)*

`null` on a piece with no shell. Else an object whose names are the ones the replica's answer gives a shell:

| Key | What it holds |
|---|---|
| `size` | `[w, h]`: the size the shell is shown at, the view's pixels that taps and drags are given in. The view is the frame the player's canvas shows, centred in the canvas's box as `object-fit: contain` centres it |
| `steps` | rows `{step, screen, level, level_step, paused, unlocked, done, focus, layers, focus_stack, hash}`, each as the replica's row gives it (`screen` a screen's name or `null` while a level plays, `focus` a control's ID or `null`). `probe()` gives the last step run alone, `[]` before the first; `probe({shell: {from, to}})` *(chosen)* gives every step run with `from` ≤ `step` < `to` |
| `inputs` | every device input taken so far, `{step, key}`, `{step, pad}`, `{step, tap: [x, y]}` or `{step, drag: [[x, y], …]}`: `step` the shell step it entered at, the first not yet run. `key` is the key's `KeyboardEvent.code` (`ArrowDown`, `Enter`, `Escape`, `KeyC`), `pad` the pad button's name (`south`, `down`, `start`). One press is one input: a release or a repeat lists none |
| `track` | the entries written, as the replica's `track`: `{shell: {control, value} \| back \| pause, step, device}` |
| `arrays` | the shell item's arrays at the last step run, `{name → values}`, every array its hash covers |
| `entered`, `carry`, `refusals` | as the replica's answer gives them |

A shell game plays on for as long as its clock runs: it has no end, and `currentTime` is the seconds played *(chosen)*.
Shell step k runs at k / 60 s, so once `currentTime` is set to (k + 1) / 60 the last step run is k, as for any logic item.

### The replica's `inputs` journey *(chosen)*

`{call: "play", document, assets, seed, shell: {journey: "inputs", inputs, steps, size}}`: shell steps 0 to `steps` − 1,
each given the input `inputs` lists for it or none, with `inputs` and `size` as `probe().shell` gives them. It answers
`{ok: true, shell: {steps, entered, carry, track, refusals, refused, …}}` as the `moves` journey does. An input carries its own
device, so the call names none. Each `assets` value is base64 by SHA-256, the screens' and the levels' documents among them.

### `logic` on a shell game *(chosen)*

`{call: "logic", doc, steps, inputs, size, check: "logic.determinism", compare: "web", web: {step_hashes: {<shell ID>: [hash by step]}}}`:
the document's shell played on `inputs` at `size` for `steps` steps, its full-state hash at each step held to the web run's. It
answers `check: {kind, verdict, failures}` as it does for a logic item today: `PASS` with no failure, or `FAIL` whose
failure gives `item` (the shell's ID) and `step`, the first that differs or that the web run lacks.

### The bundle

The shell document names each screen's and each level's document by SHA-256. The export's `receipt.files` lists each by that
hash, in `sha256` or, for a file stored compressed, in `inflated.sha256`, as it lists every file today.

### Planted players and exports *(chosen)*

Named by the scenario's `planted` key on `deep-show run`, as `web_saves_keyed_by_origin` is, never an environment variable. Each
is the shipped player or export with one thing wrong.

| Name | What it does wrong | AC |
|---|---|---|
| `web_shell_never_loads_level` | draws the screens, and never loads a level's document: its logic never steps | 1 |
| `web_shell_focus_in_arrays` | the shell's arrays hold one more, `focus`, the focused control's index or −1, and the hash covers it | 2 |
| `web_shell_leaves_out_level` | the export writes every file but the last level's document | 3 |
| `web_shell_records_in_memory` | the player keeps the carry records and the profile record in memory, never in the browser's storage | 4 |
| `web_shell_runs_paused_level` | the level steps on behind the pause screen | 5 |
| `web_shell_opens_ninth_layer` | an activation with eight modal layers open opens a ninth | 6 |

AC7's wrong program is the merge base. AC8 has none.
