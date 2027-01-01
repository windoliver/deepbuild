# Blind acceptance tests for #6519 S1a

Criterion `#6519.3d5eaab2`: the SHA-256 of the criterion's line, as `scripts/proof-change.mjs` (`criterionId`) computes it.
Written from the issue's S1a text, #5873, the design and the base commit `744ef8212b`, without any implementation of S1a.
Nothing here has been run.

`trace-rows.test.ts` needs a Mac: `deep-drive` answers only `play` elsewhere (`crates/deep-replica/src/deep_drive.rs`).
On another machine it reads `INCONCLUSIVE`, never a pass.

| Test | Surface | Expected | On the base |
|---|---|---|---|
| The jump key's entry | `deep-drive`: `launch`, `show`, `open`, `act press`, `close` → `trace`, `track: {sha256, path}`; then `deep-show run`: `track` with `load`, `deep_query what: input` | two presses of Space write two `jump` rows; their entries are the two jump entries of the track, in order; the input read of each answers that entry with no `code` | fails at the first assertion: two `jump` rows, each `entry: null`, since `Routed::key` works rows out before dispatch and never fills `entry` |
| The chord's action | `deep-drive`, as above, `act press` of `shift-j` | the row of J reads `action: dash`, `dropped` and `why` none | fails: the row reads `action: null`, `dropped: control`, `why: {kind: no_action, key: KeyJ, context: play}`, since `Routed::key` compares a whole chord with one key |

The merge base is the wrong program for both tests, so the folder plants none.

Where the values come from:

- An entry's `step` is the first step at or after its flick (design, Input track entries): the flick over 705,600,000 ÷ 60, rounded up.
- Its `seq` is its place within its step in track order (#6519, decision Q-G).
- An action's index is its place by name in code-point order (design, Control: actions): `dash` 0, `jump` 1.
- The track file is the design's input track, `{entries, fork_at}`. `track` with `load` is how `deep-show run` takes a recorded track, and the read's `of` is the `sha256` that `close` gave.
- `shift-j` holds left Shift while J goes down (`crates/deep-shell/src/ui/test/kit.rs`, `press`), which completes `ShiftLeft+KeyJ`. It is the one way `act press` holds two keys.

The platformer is the character world of `tests/acceptance/5873/helpers.ts` under the flat page of
`tests/acceptance/5873-redraft-router-3/helpers.ts`, whose rectangle gives the replica an item to wait for and click.
