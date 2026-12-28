# Acceptance tests for #164, Oracle lane: upstream's sample-accurate scheduling, equal-power panner and inverse distance model, run on the hits a lab plays for its contacts

Written first, by a job that never saw an implementation, from issue #164, its Oracle page (`oracles/issues/164.md`),
the five upstream files that page pins, the design and base commit `9cfbd1cd7`. #136's rule applies: a linked test
counts only when run against our output, so each upstream case's rule is re-expressed here against the mix
`deep-show run`'s `media_mix` makes. The implementing agent doesn't edit these files; a dispute goes to a blind
redraft (design: Dogfooding).

Scope: the two criteria the Oracle page links upstream tests to, and only what upstream checks. The sound chosen by
the contact material's tag, seek against play and the 0.25× replay are ours and stay in `tests/acceptance/164/`.

## Source

| Criterion | Upstream, pinned | Files | Use | License |
|---|---|---|---|---|
| 12 `#164.a92cdba9` | wpt, commit `2f57f45d21482f94b36123dfcec77ae7ab859bc1` | `webaudio/the-audio-api/the-audiobuffersourcenode-interface/sample-accurate-scheduling.html` | port, in `sample-accurate.test.ts` | 3-Clause BSD, its notice kept in the file |
| 13 `#164.30d41db3` | the same | `webaudio/the-audio-api/the-pannernode-interface/panner-equalpower.html`, `webaudio/resources/panner-model-testing.js` | port, in `panner-equalpower.test.ts` | the same |
| 13 `#164.30d41db3` | the same | `webaudio/the-audio-api/the-pannernode-interface/distance-inverse.html`, `webaudio/resources/distance-model-testing.js` | port, in `distance-inverse.test.ts` | the same |

Each upstream check (`checkSampleAccuracy`, `checkResult_W3CTH` with `equalPowerGain`, `checkDistanceResult` with
`inverseDistance`) is re-expressed beside its upstream name, with upstream's thresholds (1.1597e-6 and 2.2720e-6).

## How each runs on our output

- **The impulse** is upstream's: 512 samples, the first 0.5 and the rest 0, a 48 kHz mono WAV the test writes.
- **The schedule** is a world's contacts: balls of radius 0.05 m dropped from 0.16 m up and higher, each landing
  once, so each `hit` occurrence starts one impulse. Its expected sample is the first sample at or after the row's
  flick, read from `deep-physics`'s bake of the same world.
- **Sample-accurate scheduling**: nine contacts of a 70 Hz world, whose steps fall between samples and at several
  places inside 128-sample quanta. The film binds paper and metal and its spawn plays `foley.hit`, each of the two
  jobs' twelve variants being the impulse (`tests/acceptance/164/README.md`, Sound). Upstream's check passes on the
  two channels; the mix with each impulse moved to its quantum's start, built here from our own mix, is rejected.
- **Equal-power panner**: nine contacts at upstream's positions (cos θ, 0, sin θ), θ from 0 to π in eighths, about
  a camera at the origin looking down −z; upstream uses 100. Each impulse's two gains, over the level of the first,
  are upstream's `equalPowerGain` of its angle within 1.1597e-6, on its sample. The mix with its channels swapped
  is rejected.
- **Inverse distance**: contacts at upstream's first nine distances along z (1 m, then every 99.99 m) and at the
  criterion's own 4 m, once with no `distance` and once with `distance: {model: "inverse", ref: 1}`. Each gain,
  over the level with no distance, is upstream's `inverseDistance` of the contact point within 2.2720e-6; the 4 m
  hit is 12.04 dB down within 0.01 dB. The mix with no distance is rejected.

## Run it

As `tests/acceptance/164/README.md` (it imports that folder's helpers and needs the same two binaries):

```sh
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run \
  --root tests/acceptance/164-oracle --testTimeout=600000 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/164-oracle/tsconfig.json
```

## At the base

`BASE-FAILURE.txt`: `sample-accurate.test.ts` fails (`media_mix` answers `foley.unbound`: a contact finds no sound
by its tag). `panner-equalpower.test.ts` and `distance-inverse.test.ts` pass: #499 and #500 built the pan from an
occurrence's point and the distance models, so those two hold the base's behavior against upstream and fail on a
pan from elsewhere or another model, as the two rejected mixes show.

## Readings

- Upstream renders at 32,768 Hz from sample 0 with 100 nodes a millisecond apart; here the times are the contacts'
  own and the nodes nine, their positions upstream's.
- A contact's point lies a few millimetres off the floor's top, so the distance is taken from the row's own point.
- "Non-zero" is a sample of the float mix other than 0; the master is 20 dB down so its limiter never acts.
