# 0185: A still mesh gets its distance field without being asked

Status: accepted (#4015, by coord-test-runs' RULING 4015-fields and the Spark parent's choice of how; the owner may overrule at her merge).

## Context

On a GPU without ray queries, the SDF fallback traces `mesh.sdf@1` distance fields. As first built, only a caller could hand those fields in, through the test seam's `sdfs` argument on `view3d`. Nothing in the app, the player or an export baked or passed them, so no person would ever see the fallback. Blind redrafts b and c of acceptance criterion 2 asked for the fallback with no fields given, and read `without_history`. Neither the issue nor the design says that a caller must hand the fields in. The design says only that they are offline-baked, and that a job is offline work.

## Decision

With rays withheld, the renderer bakes the field of each still, rigid mesh it has no field for. It bakes once, keyed by the mesh's content hash, before the frame that needs it draws, at the job's default resolution of 32. A field given by the caller is used in its place.

The bake is a Rust port of the `mesh.sdf@1` job's tool, in `deep-canvas-scene3d`, so the canvas never reaches into a job package. It follows the design's one precedent for a bake nobody asks for: `from_clip`, which the core evaluates at check into a table kept by content key. The port does the job's arithmetic in the same order, so the two give the same bytes. A test pins one mesh's field, baked by the job, and requires the port to give it byte for byte.

## Consequences

- The job's tool and the port are two copies of one computation. A change to either must change the pinned field, and the other must follow.
- The first frame of a document with rays withheld pays for the bake of each still mesh. Later frames and seeks reuse the baked field, so nothing is carried between frames that the frame at t doesn't already depend on.
- The web player gains the bake, so a player rebuild is owed with this change.

## Not decided here

Whether the design names this bake in its own words. That text is the owner's.
