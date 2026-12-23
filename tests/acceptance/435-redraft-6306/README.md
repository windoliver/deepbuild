# #435 AC16, redrafted after #6306 changed the stretched highlight

A blind redraft of one criterion of #435, written from issues #435 and #6306, the design and the base commit
`3456036ef7` only. No program that follows the new sentence was read or run. The implementing agent doesn't edit these
files (AGENTS.md, Proof); a dispute goes to another blind redraft.

## Criterion

| AC | ID | Criterion | Test |
|---|---|---|---|
| AC16 | `#435.f0f1df8d` | The Khronos samples IridescenceLamp, AnisotropyBarnLamp, SpecularTest, AttenuationTest, TransmissionTest and SheenChair, fetched by hash on first use, import with an empty `dropped` and render within 1% of a CPU reference that samples the same textures, at 20 sampled pixels each on one machine. A planted importer that still drops a lobe texture fails, naming the material and the texture | `ac16.test.ts` |

1. The first test probes the six files as fetched, whose `dropped` must each be empty, and draws each once. In each frame
   the landed redraft's 20 pixels, in its seeded order, are within 1% of the CPU reference in every channel (1% of 0.02
   where the reference is under 0.02).
2. The second test runs the same under `--planted drops_lobe_texture`. For every material in the six files with exactly
   one lobe texture, a failure names that material and that texture.

Twin: `drops_lobe_texture` (`twins.json`).

The samples, pins, licenses, views, lights and judged materials are the landed redraft's
(`../435/materials-redraft-ac16/samples.ts`, its README's table).

## Run it

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR=<this tree's own target> \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/435-redraft-6306 \
  --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
```

Off macOS the tests read INCONCLUSIVE; without the network and an empty cache they read BLOCKED, naming the file.

## The dispute

The design's sentence that changed (Material, Semantics):

> So on direct light, and on environment and probe light, it reads the table as the round lobe that loses about as much:
> with α = roughness² across the stretch and αt = α + (1 − α) × strength² along it, that lobe's width is
> αe = ((α^1.7 + αt^1.7) ÷ 2)^(1 ÷ 1.7), so it reads at roughness √αe and at the cosine n·v ÷ |(αt × t·v ÷ αe,
> α × b·v ÷ αe, n·v)|, with t the stretched direction and b the one across it.

The base commit's text names direct light and finals only; the width and the cosine are the same. The one stretched
part here, AnisotropyBarnLamp's metal, is lit by a sun alone.

This folder replaces:

- `tests/acceptance/435/materials-redraft-ac16/ac16.test.ts`
- `tests/acceptance/435/materials/lobe-textures.test.ts`: its first test and that test's twin

Both held the lamp's metal to E at the material's own roughness, which the design no longer says.

**How the old rule fails.** A program that still reads E at the material's own roughness fails on AnisotropyBarnLamp
material 0 (Lamp Metal). The base commit is one: 18 of its 20 pixels are off by 1.07% to 7.22% of the larger of the
reference and 0.02. On those 18 the red channel is 12% to 40% too dark, green 7% to 26% and blue 4% to 19%. The other
two hold: at one the texture gives strength 0, and at the other most of the light is diffuse.

**How the new rule passes.** The base commit's pixels, moved in a script to E at the new width and cosine from a 32 × 32
table like the renderer's, are within 0.23% at all 20.

The other five samples hold at the base commit, at most 0.08% off, but for TransmissionTest at 0.98%. That margin is
thin and isn't about this change: of its first 200 pixels in the same order, 4 are over 1%, by up to 3.36%.

**What never ran.** Neither test, on any program, nor this folder's own `tsc`: no test grant was asked for and no build
grant came for `npm ci`. The numbers above come from a program built from the base commit, driven by scripts outside
the repo that import `reference.ts`. The same scripts saw every `dropped` empty as built, and each of the 12 materials
with one lobe texture named under the planted importer. The types were checked with an editor's TypeScript 6.0.3, with
vitest's own types left open: no errors.

## For the owner

Two of #435's open disputes reach this criterion. This folder steps round them so that the changed sentence can be
judged; it doesn't settle either.

- **The lamp's maps are over the cap.** The program refuses AnisotropyBarnLamp as fetched: "the document's maps take
  111848100 B on the device, over its 64 MiB decoded-image cap". Its four PNGs are 2,048 px a side, and the design has a
  PNG decode to RGBA8. So the file as fetched is held to its empty `dropped` only, and the picture is of a copy whose
  four maps are halved to 1,024 px, with the reference sampling the same halved maps. The landed test fails on that
  refusal whatever E is read. If the file is to draw as fetched, `withMapsUnderTheCap` goes.
- **Which way a normal map's green points.** Where a file has no tangents, this reference reads green upward, against
  the texture's v, for normal maps and for the stretch's direction. The landed reference reads it downward, and 19 of
  SheenChair's 20 pixels fail at the base commit for that, by up to 17%. Read upward, all 20 are within 0.08%.

## The CPU reference

`reference.ts` calls the landed `../435/materials-redraft-ac16/reference.ts` for the 20 pixels and their values. On a
stretched material it adds the difference between the two rules, from `../428-redraft-6306/reference.ts`, under the
coat. E is quadrature in f64, never the renderer's table and never a number a build printed.
