# #5876 criterion 5, the GPU-shared half (blind redraft)

`#5876.651ba07b`: "On a machine that isn't the reference Mac, or with other processes on the GPU past the frame budget
check's line, the read is INCONCLUSIVE, naming why, and carries no number". This folder redrafts only the GPU-shared
half, written from the issue, the design sections it links and the base `acee732048`, by a job that saw no
implementation. The first draft's folder was not in the base's tree, so nothing of it is reused.

## Why the redraft

The dispute: the first draft's load was a second `deep-show` making the same `frame_cost` read. That read takes the same
GPU lease as the read under test, so the two never drew at once, and on the reference Mac the read came back measured.

## The load

Frame budget (canvas primitives) defines the GPU's other users: "the GPU seconds every process outside the run's own
tree used from its start to its end ... read from the GPU's clients before and after it as the sampler reads them", with
a line of 0.05, and an INCONCLUSIVE "naming the run, its share and the command that used the most". The issue runs the
read "under the GPU lease, as the frame budget check does", so its GPU-shared line is that one.

The load is `gpu-neighbour`, the Metal compute drawer `tests/acceptance/4630-redraft/neighbour.m` (read only, built here
with `clang -fobjc-arc -O2 -framework Foundation -framework Metal`), at duty 1: four command buffers always in flight,
no lease, started by the test outside the read's process tree and drawing for the whole read. The test reads each GPU
client's `accumulatedGPUTime` from ioreg before and after the read, as the sampler does, and judges only when the
drawer used more than 0.05 of the read's span and was the outside command that used the most; otherwise it is
INCONCLUSIVE, never a pass.

## Tests

`ac5-gpu-shared.test.ts`:

1. Beside the drawer, the read is INCONCLUSIVE (a string `INCONCLUSIVE` in the reply), names `gpu-neighbour`, and holds
   no number under `frame`, `rows` or `against`.
2. The twin: with nothing started and every outside client under 0.05 by ioreg, the same read is not INCONCLUSIVE and
   carries `frame.cpu_ms` and `frame.gpu_ms` numbers and its `machine`, so a read that is always INCONCLUSIVE fails. The
   issue names no planted program for this criterion.

Off a reference Mac (Mac15,7, Mac15,12, Mac17,10, Mac18,1) each test still makes the read and requires it answered, not
refused, then ends INCONCLUSIVE: the drawer is Metal and the read is timed only there.

## The surface used

`deep-show run` through `../213/helpers.ts` (`useBuilds(['show'])`, `scenario`, `runShow`, `showCall`, `presented`,
`sceneDoc`, `markBox`): a 4 s scene of two boxes, then `{"call": "deep_query", "session", "doc", "what": "frame_cost",
"of": {"t": 0}, "window": 120}` as the issue's Fields write it.

## Run

Display asleep on the reference Mac, nothing touching the keyboard or mouse:

```sh
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 120 -- \
  npx vitest run --root tests/acceptance/5876-redraft-ac5 --testTimeout=3600000 --no-file-parallelism
npx tsc -p tests/acceptance/5876-redraft-ac5
```
