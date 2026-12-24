use deep_canvas::ops::sqrt;
use serde_json::{json, Value};

use super::pieces::tops;
use super::{built, items_of, Road, IGNORES_MEETS, RUNS_TO_LINE_END};
use crate::geom::{cross, dot, sub, unit, V3};
use crate::memo::Memo;
use crate::terrain;

const NETWORKS: u64 = 60;
const BESIDE: f64 = 0.002;

struct Dice(u64);

impl Dice {
    fn next(&mut self) -> f64 {
        self.0 = self
            .0
            .wrapping_mul(6_364_136_223_846_793_005)
            .wrapping_add(1_442_695_040_888_963_407);
        ((self.0 >> 33) as f64) / f64::from(1u32 << 31)
    }

    fn between(&mut self, lo: f64, hi: f64) -> f64 {
        lo + (hi - lo) * self.next()
    }

    fn one_in(&mut self, n: u32) -> bool {
        self.next() * f64::from(n) < 1.0
    }
}

fn network(seed: u64) -> Value {
    let mut dice = Dice(seed.wrapping_mul(0x9e37_79b9_7f4a_7c15) | 1);
    for _ in 0..8 {
        dice.next();
    }
    let rise = dice.between(0.0, 3.0);
    let mut corner = |c: f64, r: f64| {
        let (dx, dz) = (dice.between(-6.0, 6.0), dice.between(-6.0, 6.0));
        json!([c * 70.0 + dx, dice.between(-rise, rise), r * 70.0 + dz])
    };
    let at: Vec<Vec<Value>> = (0..3)
        .map(|r| {
            (0..3)
                .map(|c| corner(f64::from(c) - 1.0, f64::from(r) - 1.0))
                .collect()
        })
        .collect();
    let mut items = serde_json::Map::new();
    let mut lines = Vec::new();
    for r in 0..3 {
        for c in 0..3 {
            for (along, down) in [(1, 0), (0, 1)] {
                if c + along > 2 || r + down > 2 || dice.one_in(4) {
                    continue;
                }
                let id = format!("c{}", lines.len());
                let ends = json!([at[r][c], at[r + down][c + along]]);
                items.insert(
                    id.clone(),
                    json!({"kind": "curve@1", "params": {"points": ends}}),
                );
                let mut line = json!({"curve": id});
                match dice.next() {
                    x if x < 0.25 => line["kind"] = json!("path"),
                    x if x < 0.5 => line["lanes"] = json!(1),
                    x if x < 0.75 => line["width"] = json!(dice.between(4.0, 9.0)),
                    _ => {}
                }
                lines.push(line);
            }
        }
    }
    let crossings: Vec<Value> = (0..lines.len())
        .step_by(3)
        .map(|line| json!({"line": line, "at": dice.next()}))
        .collect();
    items.insert(
        "roads".into(),
        json!({"kind": "road@1", "params": {"lines": lines, "crossings": crossings,
               "corner": dice.between(0.5, 6.0), "segment": dice.between(20.0, 90.0)}}),
    );
    items.insert(
        "land".into(),
        json!({"kind": "plate@1", "params": {"meets": {"roads": ["roads"]}, "terrain": {"size": [260, 260],
               "spacing": 2, "tile": 64, "lod_levels": 3, "height": "4 * sin(position.x * 0.05) * cos(position.z * 0.04)"}}}),
    );
    json!({ "items": items })
}

fn paved(doc: &Value, planted: Option<&str>) -> std::sync::Arc<Road> {
    built(&items_of(doc), &doc["items"]["roads"]["params"], planted).expect("the network paves")
}

fn over(t: &[V3; 3], x: f64, z: f64) -> Option<f64> {
    let [a, b, c] = t;
    let det = (b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2]);
    let u = ((x - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (z - a[2])) / det;
    let v = ((b[0] - a[0]) * (z - a[2]) - (x - a[0]) * (b[2] - a[2])) / det;
    let inside = u > 1e-6 && v > 1e-6 && u + v < 1.0 - 1e-6;
    inside.then(|| a[1] + u * (b[1] - a[1]) + v * (c[1] - a[1]))
}

fn middle(t: &[V3; 3]) -> V3 {
    [0, 1, 2].map(|k| (t[0][k] + t[1][k] + t[2][k]) / 3.0)
}

fn paved_twice(road: &Road) -> Option<V3> {
    let all = tops(&road.mesh, 0..road.mesh.triangles());
    all.iter().map(|(_, t)| middle(t)).find(|p| {
        all.iter()
            .filter(|(_, t)| over(t, p[0], p[2]).is_some())
            .count()
            > 1
    })
}

fn open_edges(road: &Road) -> usize {
    let points = road.mesh.welded();
    let mut edges = std::collections::BTreeMap::new();
    for t in road.mesh.indices.as_chunks::<3>().0 {
        for (a, b) in [(t[0], t[1]), (t[1], t[2]), (t[2], t[0])] {
            let (a, b) = (points[a as usize], points[b as usize]);
            *edges.entry((a.min(b), a.max(b))).or_insert(0) += if a < b { 1 } else { -1 };
        }
    }
    edges.values().filter(|n| **n != 0).count()
}

#[test]
fn a_random_street_network_closes_and_paves_no_place_twice() {
    for seed in 0..NETWORKS {
        let road = paved(&network(seed), None);
        assert_eq!(open_edges(&road), 0, "network {seed} has open edges");
        assert_eq!(
            paved_twice(&road),
            None,
            "network {seed} paves a place twice"
        );
    }
}

#[test]
fn a_network_whose_roads_run_to_their_lines_ends_paves_its_junctions_twice() {
    let road = paved(&network(0), Some(RUNS_TO_LINE_END));
    assert!(paved_twice(&road).is_some());
}

fn shallow_paving(road: &Road) -> Option<(V3, f64)> {
    let mesh = &road.mesh;
    let below: Vec<[V3; 3]> = mesh
        .indices
        .as_chunks::<3>()
        .0
        .iter()
        .map(|t| [t[0], t[2], t[1]].map(|v| mesh.positions[v as usize]))
        .filter(facing_up)
        .collect();
    let all = tops(mesh, 0..mesh.triangles());
    let near = |t: &[V3; 3], k: usize| {
        [0, 1, 2].map(|i| 0.9 * t[k][i] + 0.05 * (t[(k + 1) % 3][i] + t[(k + 2) % 3][i]))
    };
    let spots = all
        .iter()
        .flat_map(|(_, t)| [middle(t), near(t, 0), near(t, 1), near(t, 2)]);
    let mut depths = spots.flat_map(|p| {
        let under = below.iter().filter_map(move |t| over(t, p[0], p[2]));
        under.map(move |y| (p, p[1] - y))
    });
    depths.find(|(_, depth)| *depth < 0.25)
}

fn facing_up([a, b, c]: &[V3; 3]) -> bool {
    let (u, v) = (sub(*b, *a), sub(*c, *a));
    unit(cross(u, v))[1] > 1e-3
}

#[test]
fn a_random_network_is_as_deep_at_its_junctions_as_along_its_roads() {
    for seed in 0..NETWORKS {
        let road = paved(&network(seed), None);
        assert_eq!(shallow_paving(&road), None, "network {seed}");
    }
}

fn ground_over_road(doc: &Value, planted: Option<&str>) -> Option<(V3, f64)> {
    let road = paved(doc, None);
    let params = &doc["items"]["land"]["params"];
    let get = items_of(doc);
    let land = terrain::of_item(&get, "land", params, planted).expect("the ground meets the roads");
    let heights = land.heights([0.0; 3]);
    let all = tops(&road.mesh, 0..road.mesh.triangles());
    all.iter().map(|(_, t)| middle(t)).find_map(|p| {
        let ground = heights.height(p[0], p[2])?;
        (ground > p[1] + 1e-6).then_some((p, ground))
    })
}

#[test]
fn ground_that_meets_a_random_network_never_rises_over_its_paving() {
    for seed in 0..NETWORKS {
        let over = ground_over_road(&network(seed), None);
        assert_eq!(over, None, "network {seed}");
    }
}

fn hole_beside_road(doc: &Value) -> Option<[f64; 2]> {
    let road = paved(doc, None);
    let params = &doc["items"]["land"]["params"];
    let land = terrain::of_item(&items_of(doc), "land", params, None).expect("the ground is cut");
    let heights = land.heights([0.0; 3]);
    let all = tops(&road.mesh, 0..road.mesh.triangles());
    let beside = all.iter().flat_map(|(_, t)| {
        (0..3).flat_map(move |k| {
            let (p, q) = (t[k], t[(k + 1) % 3]);
            let d = [q[0] - p[0], q[2] - p[2]];
            let by = BESIDE / sqrt(d[0] * d[0] + d[1] * d[1]);
            [0.21, 0.5, 0.83].map(|f| [p[0] + d[0] * f - d[1] * by, p[2] + d[1] * f + d[0] * by])
        })
    });
    beside
        .filter(|at| heights.height(at[0], at[1]).is_none())
        .find(|at| !all.iter().any(|(_, t)| over(t, at[0], at[1]).is_some()))
}

#[test]
fn ground_that_meets_a_random_network_reaches_its_edge_everywhere() {
    for seed in 0..NETWORKS {
        assert_eq!(hole_beside_road(&network(seed)), None, "network {seed}");
    }
}

#[test]
fn ground_that_ignores_the_roads_it_meets_rises_over_them() {
    assert!(ground_over_road(&network(1), Some(IGNORES_MEETS)).is_some());
}

fn skirt_across_road(doc: &Value) -> Option<[f64; 2]> {
    let params = &doc["items"]["land"]["params"];
    let get = items_of(doc);
    let land = terrain::of_item(&get, "land", params, None).expect("the ground is cut");
    let heights = land.heights([0.0; 3]);
    let mesh = terrain::built(&get, "land", params, None).expect("the ground is built");
    let tiles = terrain::tiles(params, &mesh, 0, &Memo::default()).expect("the ground tiles");
    let hung = tiles.iter().flat_map(|t| &t.levels).flat_map(|level| {
        level.mesh.parts["skirt"].iter().map(|t| {
            let at = [0, 1, 2].map(|k| level.mesh.indices[3 * *t as usize + k] as usize);
            let middle = middle(&at.map(|v| level.mesh.positions[v]));
            [middle[0], middle[2]]
        })
    });
    let hung: Vec<[f64; 2]> = hung.collect();
    assert!(!hung.is_empty(), "the ground's tiles hang skirts");
    let across = |at: &[f64; 2]| heights.height(at[0], at[1]).is_none();
    hung.into_iter().find(across)
}

#[test]
fn a_tile_of_ground_hangs_no_skirt_across_a_road() {
    for seed in 0..NETWORKS {
        assert_eq!(skirt_across_road(&network(seed)), None, "network {seed}");
    }
}

fn leans_alone(doc: &Value) -> Option<V3> {
    let params = &doc["items"]["land"]["params"];
    let land = terrain::of_item(&items_of(doc), "land", params, None).expect("the ground is cut");
    let mesh = land.mesh(false);
    let side = 131;
    let mut drawn = vec![false; mesh.positions.len()];
    for v in &mesh.indices {
        drawn[*v as usize] = true;
    }
    let inner = (1..side - 1).flat_map(|r| (1..side - 1).map(move |c| r * side + c));
    inner.filter(|v| !drawn[*v]).find_map(|v| {
        let near = [v - side, v, v + side]
            .into_iter()
            .flat_map(|v| v - 1..v + 2);
        let near: Vec<V3> = near
            .filter(|n| drawn[*n])
            .map(|n| mesh.normals[n])
            .collect();
        let apart = near.iter().flat_map(|a| near.iter().map(|b| dot(*a, *b)));
        let widest = apart.fold(1.0, f64::min);
        let closest = near
            .iter()
            .map(|n| dot(*n, mesh.normals[v]))
            .fold(-1.0, f64::max);
        (!near.is_empty() && closest < widest - 1e-9).then(|| mesh.positions[v])
    })
}

#[test]
fn the_ground_at_a_roads_edge_is_shaded_as_the_ground_beside_it() {
    for seed in 0..NETWORKS {
        assert_eq!(leans_alone(&network(seed)), None, "network {seed}");
    }
}

fn edge_without_hem(doc: &Value) -> Option<[V3; 2]> {
    let params = &doc["items"]["land"]["params"];
    let mesh = terrain::built(&items_of(doc), "land", params, None).expect("the ground is built");
    let sides = |part: &str| {
        let own = mesh.parts.get(part).into_iter().flatten();
        let mut sides = std::collections::BTreeMap::new();
        for t in own {
            let t = [0, 1, 2].map(|k| mesh.indices[3 * *t as usize + k]);
            for (a, b) in [(t[0], t[1]), (t[1], t[2]), (t[2], t[0])] {
                *sides.entry([a.min(b), a.max(b)]).or_insert(0) += 1;
            }
        }
        sides
    };
    let hung = sides("hem");
    let ends = |side: &[u32; 2]| side.map(|v| mesh.positions[v as usize]);
    let on_rim = |[a, b]: [V3; 2]| {
        [0, 2]
            .iter()
            .any(|k| a[*k] == b[*k] && a[*k].abs() == 130.0)
    };
    let open = sides("top").into_iter().filter(|(_, n)| *n == 1);
    let mut open = open
        .map(|(side, _)| side)
        .filter(|side| !on_rim(ends(side)));
    let bare = open.find(|side| !hung.contains_key(side));
    bare.map(|side| ends(&side))
}

#[test]
fn a_hem_hangs_from_the_ground_everywhere_along_a_road() {
    for seed in 0..NETWORKS {
        assert_eq!(edge_without_hem(&network(seed)), None, "network {seed}");
    }
}

#[test]
fn ground_that_meets_a_random_network_is_counted_as_it_is_built() {
    for seed in 0..NETWORKS {
        let doc = network(seed);
        let get = items_of(&doc);
        let params = &doc["items"]["land"]["params"];
        let mesh = terrain::built(&get, "land", params, None).expect("the ground is built");
        let own = (mesh.positions.len() as u64, mesh.triangles() as u64);
        let counted = terrain::counted(&get, "land", params, None);
        assert_eq!(counted, Ok(own), "network {seed}");
    }
}
