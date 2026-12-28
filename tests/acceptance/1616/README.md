# Acceptance tests for #1616: `asset.game`'s vehicle class

Written blind from the issue, its Oracle page, the design and the base commit `658b8cd641`, against a contract of surfaces the job was handed. No implementation was seen. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

No test here has run yet: no machine grant came in the job's hour. `BASE-FAILURE.txt` says what was checked in its place.

## What was read

- Issue #1616 (it has no comments), its Oracle page (no upstream test for any criterion) and what `node scripts/design-section.mjs --issue 1616` prints.
- `AGENTS.md`, `GLOSSARY.md`, `tests/acceptance/936-redraft-b`, `tests/acceptance/5962`, `tests/acceptance/527/mirror/helpers.ts`, `tests/acceptance/251` (the sag).
- At the base, for surfaces only: `packages/hub/src/{mcp,jobs}.ts` (the 55 s answer, the sentence round an output check's findings), `packages/jobs/game/{index.ts,tool,check}` (the plan, #936's codes, the physics in `check/wasm.mjs`).

## Criteria and files

| AC | ID | File | Passes | Its twin fails |
|---|---|---|---|---|
| AC1 | `#1616.f305ed46` | `vehicle-job.test.ts` | the clean car is `done`, and its LOD 0 draws the body, the glass, both lights and four wheels, each as a node with a mesh | the wheels merged into the body: `vehicle.parts` names the asset, and its fix names a separate job |
| AC2 | `#1616.bfc2e392` | `vehicle-job.test.ts` | on each delivered wheel, 64 points turned by 1/16 turn land within 1 mm of its surface, and the node is within 1 mm of the axle | `wheel_rr` with its pivot 3 cm off: `wheel.pivot` names that wheel and 0.03 m |
| AC3 | `#1616.a52466e6` | `vehicle-job.test.ts`, `typed-radius.test.ts` | each wheel's physics radius is the drawn one within 1%, its mount puts the hub within 1 cm of the drawn hub, and the wheelbase, track and clearance rows are the drawn lengths within 1 cm | `wheel_fl` typed as 0.25 m: `wheel.physics` names that wheel, 0.25 m and 0.344 m |
| AC4 | `#1616.7fbc99fd` | `wheel-roll.test.ts` | wheels that stand, then roll at 3 m/s; one is 1% fast, and one leaves the ground and stops turning | two wheels at half rate from 1 s and one 4% slow throughout: one `wheel.roll` error each, naming the wheel and a time it skids; the fourth, which rolls, isn't named |
| AC5 | `#1616.47322c9b` | `vehicle-job.test.ts` | the delivered `shape` agrees with the drawn body within 1 mm on 20,480 rays, and the delivered vehicle settles at #251's sag on every spring | a roof with seven valleys fails `physics.agree`; the delivered vehicle with its mass 0.4 m forward misses the sag on both rear springs |
| AC6 | `#1616.70d236e4` | `vehicle-job.test.ts` | the clean car, whose one-sided exhaust is tagged `asymmetric`, is `done`, and its delivered body is its own mirror image within 1 mm | the left door 1 cm lower: `vehicle.symmetry` names `body` and a region round that door |

| File | Holds |
|---|---|
| `car.ts` | the fixture car, built in code, its .glb and the four ways to spoil it |
| `measure.ts` | the readings of a delivered .glb |
| `ground.ts` | the base's physics on a delivered asset and set: the agreement, and a vehicle set down on a floor |
| `job.ts` | the runs of `asset.game`, and the reading of a finding |
| `roll.ts` | the keyed shot AC4 judges |
| `twins.json` | AC3's plant; every other twin is an input |

## The car

A two-door hatchback 4.27 m long, 1.375 m high, 6,516 triangles: a body of flat panels made of a few convex blocks with no faces between them, four 32-sided wheels, bulged glass, two lamps, and an exhaust on one side. All its measures are binary fractions of a metre, so a value read from its 32-bit floats is the value written. Checked in plain Node before the commit, on the car as given:

- The body is closed and its own mirror image. Every part reads 0 hidden faces and no more than 4 islands.
- Its body as `decompose {max_hulls: 8}` agrees with the drawn body: PASS, 20,480 rays, 0 failing. The corrugated roof FAILS with 1,144. The low door passes, so AC6's twin fails for its symmetry alone.
- The base's own `unwrap` and `simplify` tools, run on its parts with no hub, make a set that fits the class: at 323 px/m one 2,048 px atlas is 65% full, and levels of 6,516, 3,258, 1,652 and 872 triangles have errors that rise from each to the next.
- A wheel turned by 1/16 turn lands within 0.00000002 m. With its pivot 3 cm off it lands 0.0112 m away, and its axle is 0.0300 m from the node.
- A vehicle written by hand at the drawn hubs (2 Hz, rest 0.3 m, travel 0.2 m, 1,200 kg) settles within 0.01% of the sag on every spring, with the wheel cylinders and without them. With its mass 0.4 m forward the rear springs are 32% short; with one radius typed as 0.25 m that spring is 81% short.

## How each value is measured

Every measure is this suite's own code over the delivered .glb and set; the job's own readings are never the evidence.

- **A part** is a child of the root node `hatchback_LOD0`. Its pivot is the root's translation plus the node's.
- **The 1/16 turn** (AC2): 64 points, one in each of 64 equal shares of the wheel's area, turned about X through the node's origin; the farthest from the wheel's surface is judged. The axle is where the surface's centroid lies, which is on the axle for any wheel with turning symmetry.
- **The drawn radius** (AC3) is the farthest vertex from the axle.
- **The mount** (AC3) is read in closed form: `at` less `rest`, plus the sag g ÷ (2π hz)², against the drawn hub. The settled hub can't show it: a wheel's cylinder at the drawn radius rests on the floor and holds a car whose mount is up to a whole sag too high at the right height. The sag test catches that car too, 48% short.
- **The agreement** (AC5) is the base's own `agree` on the delivered bytes, on a static body that holds the body's shape alone, on its 64 × 64 grid.
- **The sag** (AC5) is #251's fixture: the delivered vehicle is set down with its springs at rest length on a floor at y = 0, and each spring is read 3 s later at 120 Hz.
- **A finding** starts at its code inside the hub's sentence and ends at the next code. The findings of one code are read together, and lengths in them are read as metres. A failure may come from the plan, the tool or the output check, as `failed` or `refused`; a `BLOCKED` run is neither.

## Run them

```sh
npm ci
scripts/lease npm run build --workspaces
scripts/lease cargo build --locked -p deep-hook -p deep-evidence -p deep-show
NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/1616 --no-file-parallelism --testTimeout=3600000 --hookTimeout=3600000
node node_modules/typescript/bin/tsc -p tests/acceptance/1616/tsconfig.json
```

- **One at a time** (`lane.json`): two files each start a real hub that installs four plug-ins and runs `asset.game`'s chained jobs in the platform sandbox. `vehicle-job.test.ts` runs five cars on one hub, one after the other. `typed-radius.test.ts` needs a hub of its own, because the plant is a variable of the hub's environment.
- **Safety:** the hub's home is a temporary folder from the imported helpers, removed after each file; every process is stopped by its PID.

## Choices beyond the contract

- **A long run.** `deep mcp` answers "unavailable" after 55 s while the job runs on. `job.ts` asks again on that one answer, which joins the running job, and on no other.
- **Trim.** The exhaust is read as a part like any other: it keeps a node of its own, so the delivered `body` doesn't hold it. The contract's "trim goes with the body" could also be read as merged into it; AC6's clean test would then fail.
- **The fix** (AC1) is accepted when the finding holds a word starting `separat` within 160 characters of the word `job`, since the issue names no job.
- **Numbers in a finding.** The offset and the typed radius are accepted within 1 mm, and the drawn radius within 5 mm, so a finding may round to the centimetre.
- **The assumption rows** have no tolerance in the issue; they take the mount's 1 cm. The clearance is the drawn body's lowest point.
- **AC5's sag twin.** No input makes a right tool deliver a car that misses its sag, so the twin is the delivered vehicle with its mass moved. No test reads a `vehicle.sag` finding.
- **AC6's region** is accepted on either flank, or across both, since neither side is the right one. In height and length it must stay within 0.15 m of the door's bounds and touch them, so the whole body isn't a region.
- **AC4's shot** is one document a case: 2 s at 30 frames a second, the wheels alone. A time is accepted within one frame of when the wheel skids.

## Not tested

No criterion names these parts of the Scope, so no test reads them: which parts each level keeps, each level's budget, the optional `interior`, `wheel.roll` with a `support`, and a drawn wheel following the physics wheel's pose.

## Where the contract and the issue differ

No contradiction was found. Three things a right program has to work out for itself:

- **Levels of a small car.** The base's plan simplifies by `min(1, budget ÷ triangles)`. A car of under 12,000 triangles, as the contract asks for, would get a LOD 1 identical to LOD 0 and fail `lod.error`, so the vehicle plan has to take its levels from the car's own count.
- **The centre of mass.** #251's sag on every spring holds only with the mass centred over the wheels, and neither text says where it goes. This car is the same front and back, so its body's centroid is there.
- **Merged wheels.** The base's `agree` doesn't answer for a body with its wheels merged in: after about a minute the wasm stops with `RuntimeError: unreachable`. `vehicle.parts` has to be named before the body's physics is measured.
