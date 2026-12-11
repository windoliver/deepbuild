# 0095: a first-party pack takes its recorded check

Status: accepted (#1724). The design says a first-party pack is "checked once per version like any pack" (`docs/canvas-primitives.md`). Since #1805, the planted libraries' judgements for every first-party pack with interfaces are recorded in the binary (`crates/deep-logic/src/first_party_judged.json`). The decisions below are the ones written nowhere else.

## Why the core reads the record instead of running the check

- **A fresh home's first canvas call checks every pack the release ships before it answers.** #1724's dry run starts the hub in a fresh home, as a new user does. Its first `deep_kinds sheet` waited for that check. Under load, behave's check alone took 52 s and navlib's passed the core's 60 s deadline, so the call answered `unavailable` and the run stopped at call 1.
- **A first-party pack's check is fixed by its bytes and the binary.** For each such pack, `the_recorded_judgements_are_the_first_party_packs_checks` keeps the record equal to a fresh `pack_check`. Since a refused check yields no interfaces, that test also proves every recorded pack passes its check. Running that check again on each user's first call repeats work the release already did, so the core now takes the record (`recorded_check` in `crates/deep-logic/src/first_party.rs`, called from `vet_libs` in `crates/deep-show/src/sandbox.rs`).

## When the record stands in

- **Only for a pack whose name, version, origin, libraries and interfaces equal a first-party pack the binary holds, and whose every asset byte equals the binary's copy.** Change one field or one asset byte and the pack takes the full check, like any other pack. A pack can't claim the record by its name.
- **references, the one first-party library pack with no interfaces, has no record and takes the full check.** Packs without libraries never reach `vet_libs`.
- **#3044's test times a copy of lanes at version 1.0.1, which has no record**, so the check it proves runs once a process is still a real check.
