# Acceptance tests for #1870, AC5: a clean 3D render-back (blind redraft)

Criterion `#1870.623f0895`: "A clean 3D render-back raises nothing and is presented with the same pixel hash as on the
merge base." The merge base for this draft is `7fe43323b`.

Drafted blind from issue #1870's body, the design sections it links (`docs/canvas-primitives.md`: Render-back,
Liveness and recovery), AGENTS.md, GLOSSARY.md and the code at the base commit.

## What each file checks

- `clean-render-back.test.ts`, through `deep-show run`:
  - `render_back` of a stored one-box document with no light and a whole `size` of `[1, 1, 1]` (AC1's document made
    valid), at rev 0, 320 × 240: its reply raises nothing (no issue of severity `error`, none coded `validation`,
    `out_of_memory` or `internal`), its `outcome` is `presented`, and its snapshot's pixel hash equals the base's.
  - `deep_show` with `include: ["issues", "pixels"]` of a one-box document under a `light.sun@1`: the same three checks
    on its presenting reply.
- `helpers.ts`: builds `deep-show` with `cargo build --locked --bin deep-show`, writes the scenario, reads the snapshot
  PNG from the evidence store, hashes its decoded RGBA with its width and height, and reads or writes the base's
  record.
- `base-record.json`: the base's pixel hashes, by key `render_back` and `deep_show`, with the commit they were taken at.
  It is written by the recording mode below; a missing file, a missing key or another commit fails the test.
- `twins.json`, `twins/clean-frame-raises-validation/lines.json`: the planted twin.

A machine with no GPU answers `unsupported_platform`; the test then fails as INCONCLUSIVE, never passes.

## The base's record

Drawing needs the Mac's Metal GPU, so the base's hashes are recorded on the base and kept here. On a checkout of
`7fe43323b` with this folder laid over it:

```sh
DEEP_1870_AC5A_RECORD=1 node scripts/throttle.mjs test --wait 60 -- npx vitest run tests/acceptance/1870-redraft-ac5a/
```

The recording mode refuses to write unless `git rev-parse HEAD` is `7fe43323b4be5029174f43eb04fe07f8ccef9769`, and it
still requires each reply to be presented with nothing raised. Commit the `base-record.json` it writes.

## Run

```sh
node scripts/throttle.mjs test --wait 60 -- npx vitest run tests/acceptance/1870-redraft-ac5a/
```

The suite runs alone (`lane.json`): it builds `deep-show` and draws 3D frames on the Metal device.

## The planted twin

`clean-frame-raises-validation` turns the planted renderer's condition in `Gpu3::draw_edited`
(`crates/deep-show/src/scene3d.rs`) from `==` to `!=`, so every unplanted frame makes a buffer the device refuses and
raises one validation error during its own frame. A clean render-back then answers `not_presented` with an issue coded
`validation`, and both tests fail at "raises nothing", naming the issue.

## What this suite does not prove

- A twin that keeps the frame presented but changes its pixels is not planted; the hash comparison would name it.
- The hash is of this machine's GPU. A record taken on one Mac is compared on the same Mac test line.
