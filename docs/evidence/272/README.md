# #272: node tags, static.shapes@1 and nav.reach's `level`

`proof.json` is written by `evidence.mjs` from the jobs the blind suite writes to `$TMPDIR/deep-272-proof/`, the
`deep-physics` binary it builds, and the `deep job export` of a real Linux x86_64 hub:

```sh
node docs/evidence/272/evidence.mjs $TMPDIR/deep-272-proof target/debug/deep-physics target/linux-x64-272/out/export
```

The export was made on Dec 7, 2026 with `docs/evidence/183/linux-hub.sh 272`, on the x86_64 colima VM, with the
helper, `deep-hook` and `deep-evidence` cross-built for #271 from sources identical to this tree's. Its `jobs.json`
keeps `graph`, `receipt` and `shapes` for each of the four jobs.

## The levels, on both machines

`levels/` holds each level's world document and params as the suite baked them.

| Level | Graph (sha256) | static.shapes@1 (sha256) | Linux x86_64 |
|---|---|---|---|
| pier | `2904d16e38013481…` | `8e6413eafdfde776…` | same bytes |
| patch | `86da425bcd01b793…` | `6c27d46538f49075…` | same bytes |
| box | `90452a24d95a9de7…` | `64291692f9e7d168…` | same bytes |
| kinds | `7948615161c02621…` | `39a603ef94560b39…` | same bytes |

## What `proof.json` holds

- The pier: 240 of its 960 nodes tagged `drop_edge`, those within 1.2 m of the east edge.
- Each planted tagger's wrong node: `near_drop_any_distance` and `near_drop_ignores_floor_below` both tag the pier
  node at x 10.625 (3.375 m from the east edge, 0.625 m from the west edge); `inside_plan_only` tags the deck node
  at x 6.625, 2 m up.
- nav.reach's replies on the box level: PASS when `level_bot` names the job's asset; FAIL `nav.level`, naming the
  item, the asset and the planted copy (`copy_box_moved`) it names; and, with `crate_a` moved 1 m, `nav.stale`
  naming the asset's source and the world's hash now.
