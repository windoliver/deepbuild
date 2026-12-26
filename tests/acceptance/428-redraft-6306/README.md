# #428 AC1, redrafted after #6306 changed the stretched highlight

A blind redraft of one criterion of #428, written from issues #428 and #6306, the design and the base commit
`3456036ef7` only. No program that follows the new sentence was read or run. The implementing agent doesn't edit these
files (AGENTS.md, Proof); a dispute goes to another blind redraft.

## Criterion

| AC | ID | Criterion | Test |
|---|---|---|---|
| AC1 | `#428.df10ac08` | The Khronos samples SheenChair, AnisotropyStrengthTest and DiffuseTransmissionTest, fetched by hash on first use and never committed, import with their sheen, anisotropy and diffuse transmission and render within 1% of a CPU reference of the same lobes on the same machine; in AnisotropyStrengthTest the roughness 1 column equals its strength 0 sphere within 1 code value, while at roughness 0.2 and strength 1 the highlight is at least 3 times longer along the tangent than across it; a sphere with wrap 0.5 goes dark 120° from its light, within 1°, where wrap 0 goes dark at 90°; and the white-furnace fixture with each lobe at full strength stays at or under 1 at every roughness and angle | `ac1.test.ts` |

The criterion names no planted program, so there is no twin.

1. The first test holds the three samples: each lobe field against its file, SheenChair's fabric and
   DiffuseTransmissionTest's eight planes against the CPU reference, each of AnisotropyStrengthTest's 49 spheres drawn
   alone against the CPU reference, and the roughness 1 column against its strength 0 sphere.
2. The second test holds the highlight's length, the two wrap angles and the white furnace on the ball fixture.

## Run it

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR=<this tree's own target> \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/428-redraft-6306 \
  --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
```

The samples are fetched by SHA-256 into `~/.cache/deepbuild-acceptance/khronos/`. Off macOS the tests read
INCONCLUSIVE.

## The dispute

The design's sentence that changed (Material, Semantics):

> So on direct light, and on environment and probe light, it reads the table as the round lobe that loses about as much:
> with α = roughness² across the stretch and αt = α + (1 − α) × strength² along it, that lobe's width is
> αe = ((α^1.7 + αt^1.7) ÷ 2)^(1 ÷ 1.7), so it reads at roughness √αe and at the cosine n·v ÷ |(αt × t·v ÷ αe,
> α × b·v ÷ αe, n·v)|, with t the stretched direction and b the one across it.

The base commit's text names direct light and finals only; the width and the cosine are the same. Every stretched part
here is lit by a sun alone, or is white metal in the white furnace, which sends back all it receives either way.

This folder replaces two files:

- `tests/acceptance/428/sheen-anisotropy-translucency.test.ts`
- `tests/acceptance/428/redraft-ac1/ac1.test.ts`

Both held a stretched lobe to E at the material's own roughness, which the design no longer says.

**How the old rule fails.** A program that still reads E at the material's own roughness draws the stretched spheres too
dark. The base commit is one. Its largest error on each sphere, drawn against this folder's reference:

| | roughness 1/6 | 1/3 | 1/2 | 2/3 | 5/6 |
|---|---|---|---|---|---|
| strength 1 | −46.8% | −46.7% | −45.2% | −38.6% | −23.7% |
| strength 5/6 | −29.3% | −30.4% | −30.9% | −27.4% | −16.9% |
| strength 2/3 | −18.9% | −19.2% | −18.9% | −17.6% | −11.1% |
| strength 1/2 | −10.6% | −12.0% | −10.6% | −9.8% | −6.4% |
| strength 1/3 | −1.5% | −3.7% | −4.8% | −4.3% | −3.0% |
| strength 1/6 | −0.3% | −0.6% | −1.3% | −1.2% | −0.9% |

So 27 spheres fail: materials 9–13, 16–20, 22–27, 29–34 and 37–41. The strength 0 spheres and the roughness 1 column
stay within 0.3%. Everything else in both tests holds at the base commit: SheenChair within 0.16%,
DiffuseTransmissionTest within 0.05%, the column equal to the code value, the highlight 200 px by 6 px, the wraps dark
at 119.9° and 90.0°, and no furnace ball above 1.

**How the new rule passes.** The base commit's pixels, scaled in a script to E at the new width and cosine from a
32 × 32 table like the renderer's, stay within 0.64% on every sphere.

**What never ran.** Neither test, on any program, nor this folder's own `tsc`: no test grant was asked for and no build
grant came for `npm ci`. The numbers above come from a program built from the base commit, driven by scripts outside
the repo that import `reference.ts`. The types were checked with an editor's TypeScript 6.0.3, with vitest's own types
left open: no errors.

## The CPU reference

`reference.ts` imports the landed `../428/reference.ts` unchanged and adds the new rule to its lobes. E is that file's
quadrature in f64, never the renderer's table and never a number a build printed.

Four things differ from the two landed files, each because a program that follows the design would fail without it:

- **Pick IDs.** A whole scene's node is picked by its import ID (`asset#~0/~42`), as the design has it since #435.
- **One triangle a pixel.** Only a pixel that one triangle covers whole is judged. A pixel shared by triangles averages
  several normals, which put the base commit up to 36.6% from even the landed reference near the limb.
- **Grazing pixels.** A sphere's pixels with n·v under 0.3 aren't judged, the landed redraft's number. The renderer's
  table is up to 1% off the quadrature there. Roughness 0 has no judged pixel, as its highlight is thinner than a pixel.
- **SheenChair's normal map.** Its green is read upward, against the texture's v. The landed reference reads it downward
  where a file has no tangents, and the base commit is up to 32% from that. #435's closing comment leaves this sign to
  the owner.
