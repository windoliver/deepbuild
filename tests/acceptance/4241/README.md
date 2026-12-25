# Acceptance tests for #4241: fit a world to a reading

Written blind from issue #4241, the design sections it names (The physics module, Asset job, Check input:
`physics.query`, Bake) and base commit `708434bda8`, before and without sight of any implementation. The implementing
agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft.

## The surface

Neither the issue nor the design names a package, a tool, a file or a plant, so this section does. The issue's own field
names are kept.

### The package

- `packages/jobs/fit/` is a first-party job package with its own `deepbuild.json`. It installs from its folder with
  `grant: {}`, passes its conformance and loads on an in-process extension host.
- It registers the job kind `fit.world`, one tool of it whose `run` is `{dir, entry}` (a process of its own, so never the
  UI thread), and the check kind `fit.patch`, listed in the kind's `output_checks`.

### What goes in

`host.runJobTool(tool, 'fit.world', params, {world})`:

- Input `world`: the bytes of one `physics.world@1` document as JSON.
- Params `{params, targets, bakes, seed}`:
  - `params: [{path, min, max}]`, 1 to 4. `path` names one number of the world document by its field names and list
    positions from the document's root, joined by `/`: `bodies/ball/velocity/linear/0`, `bodies/ramp/pose/rot/2`,
    `bodies/idle/mass`. Its start value is the number the document holds there.
  - `targets: [{probe, value, tolerance, weight}]`, 1 to 4, `weight` 1 when left out. `probe` is a `physics.query` probe
    exactly as the `query` call of `deep-physics` takes it, of kind `output` or `occurrences`. `value` and `tolerance`
    are in the unit that probe reads: metres for a position, flicks for `measure: 'first'`.
  - `bakes`: a whole number from 1 to 200. `seed`: a whole number from 0.
- A trial bakes the patched world for as long as its probes need and never past the world's `span` (flicks).

### What comes out

One output, `fit`, JSON:

```
{ patch: [{op: 'set', path, value}], loss, readings: [{probe, value}], bakes, stop, not_recoverable: [path], at_bound: [{path, bound, value}] }
```

- `patch` holds at most one op a parameter, its `path` spelled as in `params`. A parameter the patch leaves out keeps
  its start value.
- `readings` has one entry a target, in the targets' order: the probe as given and what it reads on the patched world,
  the same number `physics.query` reads on that world's own bake. `value` is `null` when the probe reads nothing.
- `loss` is a number of at least 0. `bakes` counts every bake the job ran.
- `stop` is `met`, `budget` or `bounds`.
- `at_bound` names each parameter the best patch is pinned to when `stop` is `bounds`: `bound` is `min` or `max` and
  `value` is that bound as `params` gives it. It is empty or absent on any other stop.
- `not_recoverable` lists the paths of parameters no target feels. The patch leaves each at its start value.

### How a patch is checked

`host.runCheck('fit.patch', spec, …)` with the spec the hub gives every output check: `outputs.fit` and
`job.inputs.world` in base64, and `job.params`. It answers `passed` for a patch that names only paths in `params`.
Otherwise it answers `failed`, and a failure's `message` holds the path that isn't in `params`, spelled as in the patch.

### Environment

The host forwards two variables to the job's tool, as it forwards the other job plants
(`packages/extension-host/src/plant.ts`):

- `DEEP_4241_TRIALS=<n>`: how many trials run at once. Unset, the job chooses. It is no param, since the result may not
  depend on it.
- `DEEP_4241_PLANT=<name>`, a wrong job:
  - `finish-order`: takes trials in the order they finish instead of the order they were asked. So that the plant shows
    every time, of the trials that run at once the last started finishes first. At 1 trial at once it changes nothing.
  - `start-as-met`: answers the start values as its patch, with `stop: 'met'`.
  - `moves-another-body`: fits as the real job does, then adds one op to the patch that sets
    `bodies/idle/pose/pos/0`, a path that isn't in `params`.

## The worlds

`path` names one number, and a body's velocity is written along the world's axes. So the launch world is written in a
frame turned by 45°: the launch is along x, gravity is `[-g cos 45°, -g cos 45°, 0]`, the level ground is turned by -45°
about z, and the speed is `bodies/ball/velocity/linear/0`. The ball starts at x = 0. The x of the landing at launch height is the range × cos 45°,
so a range of 10 m within 1 cm is an x of 7.0711 m within 7.07 mm. At landing the ball moves square to x, so x hardly
changes from step to step there and the target can be read at 120 Hz.

The ramp world has the ramp's centre at the origin and the floor's top 1 m under it, at 480 Hz. The ramp's angle is
`bodies/ramp/pose/rot/2` and the drop height above the ramp's centre is `bodies/ball/pose/pos/1`.

## The tests

| File | Expects | Planted twin |
| --- | --- | --- |
| `ac1-launch.test.ts` | `met` in at most 40 bakes, a speed within 1% of √(10 g), and `physics.query` on the patched world's own bake reading a range within 1 cm of 10 m | |
| `ac2-ramp.test.ts` | from 15° and 1.8 m, `met` in at most 200 bakes, and both `physics.query` checks PASS on the patched world's own bake | |
| `ac3-trials.test.ts` | the same output bytes at 1 trial at once and at 8 | `finish-order` |
| `ac4-unfelt.test.ts` | the idle body's mass in `not_recoverable` and at its start value | `start-as-met` |
| `ac5-stops.test.ts` | 100 m ends as `bounds` naming the speed and its `max` 20; 5 bakes end as `budget` | |
| `ac6-patch.test.ts` | one output, no call that writes a document, and a patch `fit.patch` passes | `moves-another-body` |
| `ac7-budget.test.ts` | the launch under 5 s and the ramp under 60 s; a miss with the load above the core count is INCONCLUSIVE and doesn't pass | |

Neither world has been baked with `deep-physics` yet: no build grant came in this job's 30 minutes. That their targets
can be reached rests on a small model of this job's own (a ball that never spins, the issue's gravity, a bounce of 0.5): 9.905 m/s lands
9.99 m out, and about 1% of the ramp's box of angles and heights lands inside both tolerances. Bake both worlds before
taking a failure here as the job's.

Every judged world is baked here with `deep-physics`, from the world given and the patch returned.

## How to run

```
npx vitest run tests/acceptance/4241 --testTimeout=600000
```

It builds `deep-physics` with cargo. `BASE-FAILURE.txt` records its one try on the base commit, which got no
test grant and ran nothing.
