# Acceptance tests for #4363: a ray on a box's face and a hit at exactly max, bit for bit

Written blind from issue #4363, the design sections it links and base commit `705300a61ec9f4a07a27dd475bca02c79d385f58`
(main), by a job that saw no implementation, diff, other worktree, branch, stash or pull request. It adds to criterion 1
(`#4363.c6a756d6`, every ray hit's `shape`, `distance`, `point` and `normal` equals the merge base's bit for bit) the
edges a naive single `cast_ray_and_get_normal` call changes: the base answers a distance of +0.0 where one call returns
-0.0 (`==` holds, the sign bit differs), and the base's answer at a hit of exactly `max`.

## Surface

`deep_physics_rapier::Rapier::hits` and its backend `Backend::query`, on a world built through
`check::check(.., caps::RAPIER3D, ..)` and `Backend::build`, with `Query::Ray`, at step 0 and after 3 steps. Each
hit is written as the IEEE bits of `distance`, `point` and `normal` and compared with `base-readings.json`, taken from
a run at the base (a missing key makes a test print `READING` lines instead of passing).

## Cases, base readings

| Key | Ray | Base answer |
|---|---|---|
| `box_top_in` | from a box's top face, down into it | one hit, distance +0.0, normal +y |
| `box_x_in` | from its +x face, in | one hit, distance +0.0, normal +x |
| `box_top_along`, `box_x_along` | along the face | one hit, distance +0.0, normal zero |
| `box_at_max` | box top met at distance 2, max 2 | one hit, distance 2 |
| `mesh_at_max`, `compound_at_max` | meeting at exactly max | no hit |
| `mesh_inside_max`, `compound_inside_max` | same rays, larger max | one hit each |

## Planted twin

`twins/one-cast-ray`: in `hits.rs`'s ray arm of `meet`, one `cast_ray_and_get_normal(..)?` whose `time_of_impact` is the
distance. Fails `box_top_in` and `box_x_in` (the sign of zero); the other cases do not tell it from the base.

## Run

```sh
CARGO_INCREMENTAL=0 cargo test -p deep-physics-rapier --test acceptance_4363_edges
```
