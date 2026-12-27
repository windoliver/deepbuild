# #5990 evidence: racing rivals

Every picture and the video are drawn from the body positions `deep-drive` recorded while it played the blind suite's own documents and seeds (`tests/acceptance/5990/fixtures.ts`, `helpers.ts`). None is an app screen: the change draws nothing. The oval is 225.66 m round and 8 m wide.

- `races.mp4`: the pass, the stopped car (run 1 of 20), the field (run 1 of 20), the catch-up race, and the planted library that ignores cars ahead hitting the stopped one at step 619. A car's heading is drawn from its last 0.2 s of travel.
- `replay-stopped-car.png`: one frame of the video, 13 s into the stopped-car race.
- `bends.png`: speed over the third lap of a lone car. The fastest step in a bend's middle third is 12.56 m/s at skill 0.8 and 9.93 m/s at 0.5, under 12.83 and 10.20 m/s; best laps 17.25 s and 21.07 s.
- `stopped.png`: every path of the 20 runs past the stopped car. The closest two cars come is 0.52 m, and the last car is home at 52.22 s.
- `field.png`: the time each of the seven takes for two laps from its own start, in all 20 runs. First to last is 7.92 to 8.13 s; with the planted library that ignores skill it is 0.50 s.
- `catch-up.png`: the rival's lead with catch-up (57.7 to 67.9 m over laps 3 to 6) beside the same race without it (235.9 m at the end of lap 6). The planted library that ignores `catch_up` drives the second race exactly.

## Hashes

The suite's eight-car piece (AC7) baked for 120 steps, twice in `deep-logic` and once in headless Chrome (159.0.0.0): every array of every step is the same, and so are the full-state hashes at all 13 checkpoints. The dearest step takes 2,276,094 fuel.

| Step | Hash, native twice and Chrome |
|---|---|
| 0 | `f2e6c819940203b7` |
| 10 | `3b25153bf622b07b` |
| 20 | `ce456f858510f359` |
| 30 | `dd0892792f4742a2` |
| 40 | `2ae44d8abdb2190e` |
| 50 | `813622c5a77e9bf5` |
| 60 | `db813d0af100827b` |
| 70 | `44cf3e8b7a8dc16e` |
| 80 | `b1dbae5fe5e244a7` |
| 90 | `756380a080700793` |
| 100 | `e01179a3071e60e0` |
| 110 | `f1a4c44417c0a1f7` |
| 120 | `2bb6249d6f52b95e` |
