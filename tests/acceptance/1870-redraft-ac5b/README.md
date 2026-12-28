# Acceptance tests for #1870, AC5: a clean 3D render-back

Drafted blind from issue #1870's body, the design's Render-back and Liveness and recovery sections
(`docs/canvas-primitives.md`), AGENTS.md, GLOSSARY.md and the base commit `7fe43323b`.

The criterion, `#1870.623f0895`: "A clean 3D render-back raises nothing and is presented with the same pixel hash as
on the merge base."

## Files

| File | What it checks |
|---|---|
| `clean.test.ts` | Two tests, both tagged `AC5 #1870.623f0895`, each through `deep-show run` on a lit one-box 3D document (a camera, a 2 m `mark.box@1` and a `light.sun@1`, drawn at 320 × 240 px at 0 s). The first presents rev 1 with `deep_show` and asks `render_back` for rev 1; the second asks `deep_show` itself for pixels. Each reply must be `presented`, with no `reason`, no refusal `code`, no error issue and no issue naming a device error kind (`validation`, `out_of_memory`, `internal`). Its snapshot must be in the evidence store under its sha256, at the size asked, with the box drawn (its centre unlike its corner), and its pixel hash must equal the merge base's from `base-record.json`. |
| `helpers.ts` | Builds `deep-show`, runs a scenario, reads a snapshot's PNG, and reads or writes the merge base's record. |
| `twins.json`, `twins/one-byte-off/lines.json` | The planted twin. |
| `lane.json` | Runs the suite alone: it draws on the GPU. |

The pixel hash is SHA-256 of the snapshot's width and height (u32, big-endian) and its RGBA bytes, read from the PNG,
so two encodings of the same pixels hash alike.

## The merge base's record

Drawing the base's frame needs the Metal GPU, so the base's hashes are kept in `base-record.json`: the base commit,
the machine model (`sysctl -n hw.model`) and, for `render_back` and `deep_show`, the snapshot's sha256 and pixel hash.
A missing record, or one missing a hash, fails the test as `BLOCKED`; a record taken on another machine model fails
it as `INCONCLUSIVE`. Neither ever passes.

To record it, on the Mac test line, in a checkout of `7fe43323b4be5029174f43eb04fe07f8ccef9769` with this folder copied
in:

```sh
DEEP_1870_AC5B_RECORD=1 node scripts/throttle.mjs test --wait 60 -- \
  npx vitest run tests/acceptance/1870-redraft-ac5b/ --testTimeout=1500000 --no-file-parallelism --reporter=verbose
```

In record mode each test still holds the base's reply to "raises nothing" and "presented", then writes its hash into
`base-record.json`. It refuses to record unless `git rev-parse HEAD` is the base. Copy the written
`base-record.json` back into this folder on the branch and commit it.

## Running

On the branch, on the same machine model:

```sh
node scripts/throttle.mjs test --wait 60 -- \
  npx vitest run tests/acceptance/1870-redraft-ac5b/ --testTimeout=1500000 --no-file-parallelism --reporter=verbose
```

Each file builds `deep-show` with `cargo build --locked --bin deep-show` first.

## Wrong program

`one-byte-off` changes one byte of every 3D frame `Gpu3` draws in `crates/deep-show/src/scene3d.rs`: after the
red-blue swap it flips the low bit of the first pixel's red. Both paths draw through it, so the frame is still
presented and still raises nothing, but its pixel hash is not the merge base's; both tests fail, naming the two
hashes. Its `find` line is a base line the change has no reason to touch; if the change rewrites it, the twin reads
BLOCKED and is laid again on the change's own line with the same one byte flipped.

On the merge base this criterion holds by its own terms (the base is the reference), so the twin is its only wrong
program.

## Not proven here

- That "raises nothing" would be read: the base has no planted renderer for a clean frame that raises, and a twin for
  it would need the change's own lines. AC4's planted validation error covers the other side.
- Any machine but the one the record was taken on.
