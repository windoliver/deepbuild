# Blind redraft for #5297 of #4380 AC2's planted twins, `tests/acceptance/4380/ktx2.test.ts`

Written blind: this job saw issue #5297, issue #4380's body, the first draft `tests/acceptance/4380/` (README,
helpers, `ktx2.test.ts`, `tool/maps.rs`, `lane.json`, `BASE-FAILURE.txt`) and `crates/deep-codecs` (`src/maps.rs`,
`Cargo.toml`) at the base commit `535c7eaf1a`, whose history holds `ec34a00a62`. It never saw an implementation of
#5297; none existed. `node scripts/design-section.mjs --issue 4380` prints no section for a closed issue, so #4380's
linked sections were read one by one (`docs/technical-design.md#the-media-module`,
`docs/canvas-primitives.md#decode-worker`, `docs/canvas-primitives.md#material-texture-maps`); none names the plants.
The implementing agent doesn't edit these files (AGENTS.md, Proof). The first draft's folder is unchanged.

## Old test → new test → criterion

| Old test | New test | Criterion |
| --- | --- | --- |
| `tests/acceptance/4380/ktx2.test.ts`, "planted twins: a transcoder that drops mip levels and one that swaps a normal map's channels each fail the chain check, naming what is wrong" | `ktx2.test.ts` here, the same title plus " (redraft 5297)" | AC2 `#4380.350422fe`: "a planted transcoder that drops mip levels or swaps normal-map channels fails `#423`" |

The first draft's other tests, and its other files, stand unchanged.

## Why the old test no longer holds

The first draft builds one maps tool, `MAPS_TOOL`, whose manifest depends on `deep-codecs` with no feature, and runs
its planted twins by setting `DEEP_CODECS_PLANT` on that build. At the base `maps.rs`'s `planted()` reads the variable
in every build, so a release `deep-show` names it and `scripts/release-stage.mjs` refuses every release (#5297). #5297
moves the read behind a cargo feature: a build without it never reads the variable, so both plants on the plain tool
transcode as a right program does, `transcodeFailures` finds nothing, and the old twin fails a correct #5297.

## What changed, and what was kept

- Kept: the same two plants, `transcoder_drops_mips` over all 12 cases and `transcoder_swaps_normal_channels` over the
  4 normal-map cases, chosen by the same variable `DEEP_CODECS_PLANT`; the first draft's tool source `tool/maps.rs`,
  fixtures and judge (`transcodeFailures` with its messages), and the same two expectations ("dropped mip level", and
  a normal map "under 40 dB"). All imported from `../4380/helpers.ts`.
- Changed: the planted program is a maps tool of its own, `PLANTED_MAPS_TOOL` (`helpers.ts`), built by the first
  draft's `buildTool` from the same source and dependencies, except `deep-codecs` with `features = ["env-plants"]`.
  It builds in `target/acceptance/4380/maps-env-plants/` with its own `CARGO_TARGET_DIR` (`…/maps-env-plants/target`),
  so it never replaces the plain tool in `target/acceptance/4380/maps/` that the first draft's other tests use.

## The surface this needs

`crates/deep-codecs` gains a cargo feature `env-plants`, off by default and allowed in a release build. Only a build
with it reads `DEEP_CODECS_PLANT`, as `transcoder_drops_mips` and `transcoder_swaps_normal_channels` in
`crates/deep-codecs/src/maps.rs`. A tool with its own manifest turns it on in its dependency line:
`deep-codecs = { path = "…", features = ["env-plants"] }`. Everything else is the first draft's surface (its README,
"The surface under test", `tool/maps.rs`).

## How to run

```sh
npm ci --no-audit --no-fund
PATH=/opt/homebrew/opt/rustup/bin:$PATH node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/4380-redraft-5297 --no-file-parallelism --testTimeout=1800000 --hookTimeout=1800000
```

The tool fetches `basisu_c_sys 0.9.1` and `texture2ddecoder 0.1.2` from crates.io on its first build, as the first
draft's does (a build that can't is `BLOCKED`). `BASE-RUN.txt` records the run at the base.
