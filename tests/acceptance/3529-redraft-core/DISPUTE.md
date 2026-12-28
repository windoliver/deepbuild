# Dispute: the first redraft's ac1-core FAIL

The disputed run, `tests/acceptance/3529-redraft-interfaces/ac1-core.test.mjs` at b957548618:

> the core counted 193 compiles before its first answer; deep-logic of the same build, checking the same packs in one
> process, counts 132 for the packs the issue didn't read (...), which leaves 61 for the 21 it read

and it failed with no program named compiled twice. deep-logic's checks counted 180, 48 on the issue's packs.

Finding: a misattribution. A core's pack check also runs each layout validator (`vet_fresh`) and each provider
(`vet_providers`, `vet_layouts`), each counted once a thread a program by `cache::kept`. Only packs the issue didn't
read ship them: `physics2d-2.0.0` 1 validator, `flow-1.0.0` 1 provider, `mech-1.0.0` 3, `network-1.0.0` 8. 180 + 13 =
193, so the 13 the test charged to the issue's packs are those programs' compiles. `ac1-core.test.mjs` here reads the
core with the issue's packs alone and with every shipped pack, and accounts each share by pack and kind.
