# Acceptance tests for #5986, part "laps": the driver's laps on the bike, unchanged hashes, seeks, the golden, the refusals and the taste call

Written first, blind, from issue #5986 as it read on December 24, 2026, the design sections it links and base commit
`d1986341d0`, by a job that saw no implementation and no other worktree, branch or pull request. This part covers the
issue's last three criteria; a second blind job writes the first four in `tests/acceptance/5986/ride/`. The implementer
doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft.

## What was read

- The issue and `node scripts/design-section.mjs --issue 5986 --all`; AGENTS.md; `scripts/proof-change.mjs` for the IDs.
- At the base, for spelling: the suites `923/`, `5985/engine/`, `5985-redraft-ac8b/`, `5990/helpers.ts`, `251/`, `191/`,
  `190/`, `556/`, `524/`, `2012/`; `crates/deep-logic/src/driver.rs`, `crates/deep-replica/src/drive/{play,vehicle}.rs`,
  `crates/deep-canvas-physics/src/{inertia.rs, doc/vehicle.rs, doc/centre.rs, doc/dims.rs, doc/reads.rs}`,
  `crates/deep-physics-rapier/src/{runner.rs, runner/vehicle.rs}`.

## Files

| Criterion | File | Test | What fails it |
|---|---|---|---|
| AC5 `#5986.5792c69b` | `ac5-laps` | laps | the playtest not passing its one run; the eight gates not passed in order three times in 120 s; a bend's lean off by more than 1°; a step whose lean passes 45°, or at which neither wheel touches; the replica, the bake and the `lean` output disagreeing |
| | | twin: a bike whose `locks` hold its roll | no failure naming a bend and a lean of 0° |
| AC6 `#5986.0e4d4f58` | `ac6-unchanged` | hashes | the fixture bike's `balance` refused; a world in `base-hashes.json` not baking, or its step hashes not the base's |
| | | refusals | `balance` refused on the fixture bike, or not refused on three wheels, on two not in line, or with a front wheel that doesn't steer, naming `balance` |
| | `ac6-seeks` | seeks | a restore from a checkpoint whose step hash or vehicle state differs from the straight run's, naming the first step and the fields; the state holding no `lean` or no `roll_rate` |
| | | golden | not recorded on macOS; the linux/amd64 replay not PASS, `machines: different`, step for step equal |
| | | twin `checkpoint_drops_balance` | no failure naming a step and `lean` or `roll_rate` |
| AC7 `#5986.d182e3ea` | `ac7-taste` | taste | a recording's bake without what it is for; a frame not drawn, or with the bike on under 1% of it; no call on these recordings (INCONCLUSIVE); `looks_wrong` |

AC6 has two files so that its hashes and refusals run without a replica.

## Names

From the issue: `balance {speed, stand, lean_max}`, the output `read: lean` in degrees, the logic read
`<world>.<body>.lean`, "the balance's last lean and roll rate" as state.

| Name (*ours*) | Criterion | What it is | What the judge's failure must name |
|---|---|---|---|
| `deep-physics --planted checkpoint_drops_balance` | AC6 | a checkpoint that leaves out the balance's state, so a seek starts with it cleared | the checkpoint's step, the first step that differs, and `lean` or `roll_rate` |
| `lean`, `roll_rate` | AC6 | the balance's state in a vehicle body's own state, in the `vehicles` of a `bake` and a `restore`, either beside `steer` or in one object there, such as `balance` | |

Criterion 5 names no planted program. Its judge is shown failing on a wrong world that needs none: the same bike with
no `balance`, its roll and pitch held by `locks {angular: [true, false, true]}`, the thing the issue says takes the lean
away. That twin uses only what the base has. Criterion 7 names none either.

## The bike (`bike.ts`)

From the issue: 200 kg, wheels 1.4 m apart, radius 0.3 m, 3 Hz springs, the centre of mass 0.7 m behind the front wheel
and 0.9 m above the floor once settled, 12 kg·m² of roll inertia about it, grip 1, 120 Hz. *Ours*: the wheels `front` and
`rear`; rest 0.3 m, travel 0.2 m, damping ratio 0.3; pitch and yaw inertia 24 and 20 kg·m²; a chassis box 0.2 × 0.5 × 1 m
about the centre of mass, whose lowest edge is 0.39 m above the floor at 45°. The body keeps #923's ID, `kart`, so that
its interface, its gates and its world outputs hold as they are.

## The laps (`helpers.ts`)

#923's oval, start, gates, line, controls, interface, judge and program, imported. The program's two forces are scaled by
the bike's mass, 200 ÷ 1,000: drive 400 N and brake 800 N, so that the bike gains and sheds speed as #923's car does; both
stay under the 1,526 N that lifts a wheel. It also copies `track.kart.lean` to `race.lean`. The driver is #923's, with no
parameter but its line, so its `grip_use` is 0.8 as in #923's first criterion.

A replica plays one run through the playtest extension. Its reply's `tracks` gives the inputs the piece fired into the
world; `deep-physics` bakes the same world with them, which gives every step's pose, lean, wheels, hash and checkpoint.
The bake's position must equal the replica's at every logic step, within 1e-6 m, so what is judged is the driver's ride.
The world keeps a checkpoint every 300 steps in place of #923's 60: each is played to the end.

## Readings where the issue leaves a choice

- **The lean's sign.** It is positive to the bike's left, and the oval's bends turn right, so in them the lean must read
  −atan(v² ÷ (g R)).
- **"In the middle third of each bend its lean reads … within 1°."** Each of the six passes through a bend's middle third
  (60° to 120° of arc, #923's `bendThird`) is judged by its mean lean against the mean of atan(v² ÷ (g × 20)) over the
  same steps. A per-step reading would fail a correct bike: the driver's stick has whole steps of 30° ÷ 64, and a 20 m
  bend on a 1.4 m wheelbase asks for 8.54 of them, so it swings between 8 and 9, radii of 21.4 m and 19.0 m, whose leans
  at 12.5 m/s are 36.8° and 40.1°. A point bike with an ideal second-order lean, driven by the driver's rule outside this
  repository, was off by up to 1.6° at single steps even at a response of 16 rad/s, and by at most 0.1° in a pass's mean.
  The tolerance stays 1°.
- **"Its speed there"**: the body's horizontal speed.
- **"Both wheels' contacts end"**: a step from step 1 on at which neither wheel is `touching`. Step 0 is the state before
  any ray is cast.
- **"Naming the field"** (refusals): an error issue on `bodies/kart/vehicle…` whose path or text says `balance`, and whose
  code isn't `unknown_field`, which is what the base answers. The path may be `balance` or the wheel's own field.
- **"A seek from each checkpoint"**: every checkpoint the laps' bake keeps before its end.
- **The golden** is recorded in the test, on macOS, from the driver's laps, and replayed in the lane's linux/amd64 image,
  as #5985's is; none is stored.

## The base's hashes

`base-hashes.json` holds worlds, tracks, step counts, the SHA-256 of each bake's step hashes and every 60th of them. The
worlds are every fixture of the base's behavior kit that holds a vehicle body (#251's car, #5985's tyres and engine),
#251's lap as #5985 kept it (`plain-lap`), and three two-wheeled bodies with no `balance`: free, so that it falls; held by
its `locks`; and held, on tyres.

The file was recorded on December 24, 2026, on macOS arm64, by the base's own `deep-physics`, built in this job's worktree,
whose only difference from `d1986341d0` is this folder. It holds 28 worlds and 23,520 steps. Without it the hash test reads
`BLOCKED` by name. To record it again, on the base's own program:

```sh
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  sh scripts/lease cargo build --locked -p deep-physics-rapier --bin deep-physics     # in a checkout at d1986341d0
node tests/acceptance/5986/laps/record-base.ts <that checkout>/target/debug/deep-physics d1986341d0
```

## The taste call

Three recordings, drawn by `deep-gpu` from scenes that `scenes.ts` holds: `bends.apng`, the driver's first 20 s, from
behind the bike; `wheelie.apng`, a drive raised at 500 N/s to 1,600 N, held 0.2 s and let go; `fall-at-rest.apng`, the bike
with no stand set at a lean of 1°. The bakes are held to what each is for: a lean past 20° in both bends, a ride
of 0.25 s or more on the rear wheel alone that never goes over and ends on both wheels, and an end past 45° of lean. No picture judges any other
criterion.

The test prints each file and its SHA-256 and keeps them in `DEEPBUILD_EVIDENCE_DIR`, or in `<tmp>/deep-5986-taste`.
`DEEPBUILD_TASTE_5986` names the record:

```json
{
  "criterion": "#5986.d182e3ea",
  "verdict": "looks_right",
  "who": "<who made the call>",
  "when": "<an ISO time>",
  "maker": { "agent": { "model": "<model>", "session": "<session>" } },
  "recordings": { "bends.apng": "<sha256>", "wheelie.apng": "<sha256>", "fall-at-rest.apng": "<sha256>" }
}
```

`maker` is `{"person": "<name>"}` or `{"agent": {"model", "session"}}`. No record, or one made on other recordings, reads
`INCONCLUSIVE` and fails the test; `looks_wrong` fails it.

## Run them

```sh
npm ci && npm run build --workspaces        # once, under scripts/lease
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/5986/laps \
  --testTimeout=3600000 --hookTimeout=5400000 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/5986/laps/tsconfig.json
```

The laps and the drawing need macOS on Apple silicon with a Metal device; the golden's second leg needs docker.

## At the base

`balance` is an unknown field there, so every world of the fixture bike with one is refused. No test here was run
under vitest, at the base or elsewhere: no grant came.

On December 24, 2026, a probe outside the repository ran the suite's own code with a stand-in for vitest's `expect`, on a
built `deep-physics` handed to this job as one whose `crates/deep-physics-rapier` and `crates/deep-canvas-physics` are the
base's:

- `record-base.ts` recorded 28 worlds, twice alike; the 13 that #5985 recorded too have #5985's hashes. That trial isn't
  the recorded file.
- The hash test, against the trial, fails only because the fixture bike's `balance` is an unknown field. With two worlds
  changed in the trial, one's mass by 1 g and one's last input by 0.001, it names those two. The refusals test fails on
  all four of its worlds, each refused as `unknown_field`.
- The bike held up by its `locks`, driven by a port of the driver's rule, laps the oval three times in 52.2 s. The twin's
  judge fails in all six bend passes at 0.00° against −38.7°, and the ride never leaves the ground.
- On those laps the seek judge finds nothing wrong with the program (with its demand for `lean` and `roll_rate` taken out),
  and under the base's planted `checkpoint_drops_steer` it names step 600 and `steer`. Their golden is recorded and
  verified on this Mac, and the judge of the Linux leg refuses that same-machine replay.
- The three scenes bake. With no `balance`, the bike falls on its side; with its roll and yaw held by `locks`, the wheelie
  rises 9.6° and ends on both wheels, and the same drive held 0.5 s longer goes over backwards and fails the check on it.

Not tried: the replica's play and the piece's program in it, the Linux leg, the drawing, and anything that needs `balance`.
The folder type-checks.
