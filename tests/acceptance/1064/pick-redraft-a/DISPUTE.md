# Dispute: the first draft looks for the ask's source in an event that doesn't carry it

This redraft exists because of this dispute. The first draft is `tests/acceptance/1064/pick.test.ts`, its test "AC3
#1064.81b00290 candidates: 4 opens one taste ask with c1 to c4; asked again it is held on that ask; the pick c2 is
recorded by its hash and answered from the cache with no ask or process; a changed prompt opens a new ask". This file
is the work's, not the blind job's: the job wrote the other files of this folder and never saw this one.

## What fails

#1064's criterion 3: "A `sound` job with `candidates: 4` opens one taste ask for its kind and prompt; the pick is
recorded by its hash, the same prompt and model asked again plays the pick with no second ask, and a changed prompt
opens a new one; a planted flow that opens one ask per candidate fails, naming the second ask."

On the work, every step of the test holds but one. The job is held on one ask with the options `c1` to `c4`. Each
candidate's outputs and hash are the stub's. Asked again, it is held on the same ask with no process. The answer `c2`
is taken. The same request is then a done cache hit on `c2`'s outputs with `receipt.pick` `{candidate: "c2",
sha256}`, no ask and no process. The changed prompt opens one new ask. The one failure is the test's check that the
`ask.created` event's text holds `job.pick`:

```
AssertionError: the sound job with candidates: 4 and its pick:
  ask:01M9M02BMGNJ4KFFRAMDJFVV51 isn't a taste ask from job.pick: {"v":6,"id":"01M9M02BMGNJ4KFFRAMDJFVV51","kind":"ask.created","writer":"core",...,"data":{"kind":"taste","may_answer":"verified_channel","question":"Which of the 4 candidates stub-sound@1.0.0 made for sound for the prompt \"a coin pickup\" do you keep? ...","options":[{"id":"c1",...
```

The hub raises the ask from the source `job.pick`, a row of `ask.sources@2`, as #125's mesh pick does. But the asks
core (`packages/asks/src/index.ts`, `raiseNow`) checks the source and never writes it into the record:
`ask.created@6` holds the ask alone, and its taste shape (`packages/contracts/schemas/ask.created@6.json`) has no
field that could name it. Its `key` must be a SHA-256. The work could pass only by writing the word `job.pick` into
the question a person reads, which would be special-casing the test.

The test read the source from the brief: "raises one taste ask (the hub's ask source `job.pick`)". That sentence named
where the ask comes from, not something the record shows, so the misreading is the brief's.

## How the redraft was made

Criterion 3 went to a fresh run of the suite's blind job with the same inputs: issue #1064, the design and the base
commit, `850a2d2bf1`, which holds no soundgen. Its checkout held the suite's shared harness (`helpers.ts`,
`tsconfig.json`) and no test file. It never saw the work, the first draft's tests or README, or this dispute. Its
brief was the first brief's contract for the plug-in, the `sound` kind and candidates, with the ask stated as the
`ask.created` event the held reply names, whose data is the ask and which doesn't name the part of the hub that
raised it. It was not told why a redraft was asked for.

## The redraft on the work

`pick-redraft-a` passes on the work, 2 of 2 (one run through the throttle, 37 s): the `candidates: 4` job is held on one
taste ask with the options `c1` to `c4`, pinned to a manifest that lists each candidate by its hash; the pick `c3` is a
done cache hit with `receipt.pick` and no ask or process; the changed prompt runs the tool and opens one new ask; and
the planted `gen-asks-per-candidate` fails, naming the second ask. The first draft's planted twin passes on the work
too and keeps running; only its main test is retired, in `known-failures/acceptance-1064.json`.
