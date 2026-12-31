use std::sync::Arc;

use deep_canvas::ops::sqrt;
use deep_canvas_scene3d::geom::unit;
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::medium::bricks::{Bricks, INVALID, OVER_CAP};
use deep_canvas_scene3d::medium::estimate::Tally;
use deep_canvas_scene3d::medium::track::{Rng, Tracker};
use deep_canvas_scene3d::medium::{Field, Lattice, Medium, Proof, Region};
use deep_canvas_scene3d::scene::{evaluate_with, Labels};
use deep_canvas_scene3d::volume::Kind;
use serde_json::json;

const DIMS: [usize; 3] = [40, 24, 21];
const HELD: [[usize; 3]; 3] = [[1, 1, 1], [2, 1, 1], [4, 2, 2]];
const HALVES: [(u16, f32); 4] = [
    (0x3800, 0.5),
    (0x3e00, 1.5),
    (0x4200, 3.0),
    (0x0001, 5.960_464_5e-8),
];

fn voxel(at: [usize; 3]) -> (u16, f32) {
    match HELD.contains(&at.map(|v| v / 8)) {
        true => HALVES[(at[0] * 7 + at[1] * 3 + at[2] * 5) % 4],
        false => (0, 0.0),
    }
}

fn asset(cap: u64) -> Vec<u8> {
    let cells = DIMS.map(|d| d.div_ceil(8));
    let mut mask = vec![0u8; 4 * cells.iter().product::<usize>().div_ceil(32)];
    let (mut pool, mut majorants) = (Vec::new(), Vec::new());
    for cell in HELD {
        let n = cell[0] + cells[0] * (cell[1] + cells[1] * cell[2]);
        mask[n / 8] |= 1 << (n % 8);
        for k in 0..512 {
            let within = [k % 8, k / 8 % 8, k / 64];
            let at = std::array::from_fn(|a| cell[a] * 8 + within[a]);
            pool.extend(voxel(at).0.to_le_bytes());
        }
        majorants.extend([HALVES[3].1, HALVES[2].1].map(f32::to_le_bytes).concat());
    }
    let mut bytes = b"VOLSPAR1".to_vec();
    for d in DIMS {
        bytes.extend((d as u16).to_le_bytes());
    }
    bytes.extend(8u16.to_le_bytes());
    bytes.extend((HELD.len() as u32).to_le_bytes());
    bytes.extend([0; 4]);
    bytes.extend(cap.to_le_bytes());
    [bytes, mask, pool, majorants].concat()
}

fn medium(field: Field) -> Medium {
    let turned = [[0.6, 0.0, 0.8], [0.0, 1.0, 0.0], [-0.8, 0.0, 0.6]];
    let plume = Medium {
        item: "plume".into(),
        sigma_a: [0.4, 0.1, 0.0],
        sigma_s: [0.5, 0.5, 0.2],
        emission: [0.0; 3],
        g: 0.0,
        center: [0.3, -0.2, 0.1],
        axes: turned,
        half: [2.0, 1.2, 1.05],
        region: Region::Box,
        field,
        proof: Proof::Trilinear,
        majorant: 0.0,
    };
    plume.proved().unwrap()
}

fn sparse() -> Medium {
    medium(Field::Bricks(Bricks::read("a", &asset(1 << 20)).unwrap()))
}

fn dense() -> Medium {
    let [w, h, d] = DIMS;
    let values = (0..w * h * d).map(|i| voxel([i % w, i / w % h, i / w / h]).1);
    medium(Field::Grid(Lattice {
        sha: "a".into(),
        dims: DIMS.map(|d| d as u32),
        values: values.collect(),
        bounds: Arc::from([]),
    }))
}

#[test]
fn a_sparse_grid_holds_its_dense_grids_density_everywhere_and_never_more_than_its_bound() {
    let (sparse, dense) = (sparse(), dense());
    let mut rng = Rng::new(4001, 0);
    let mut met = 0;
    for _ in 0..200_000 {
        let p = std::array::from_fn(|k| dense.center[k] + 5.0 * (rng.unit() - 0.5));
        let density = dense.density(p);
        assert_eq!(sparse.density(p), density, "at {p:?}");
        met += u32::from(density > 0.0);
        assert_eq!(sparse.probed(1.0, &mut rng), Ok(()));
    }
    assert!(met > 1_000, "{met} points met density");
}

#[test]
fn rays_every_way_through_a_sparse_grid_let_through_what_its_dense_grid_does() {
    let media = [[sparse()], [dense()]];
    for sign in 0..8 {
        let d = unit(std::array::from_fn(|k| {
            [0.5, 0.7, 0.51][k] * if sign >> k & 1 == 1 { -1.0 } else { 1.0 }
        }));
        let o = std::array::from_fn(|k| media[0][0].center[k] - 4.0 * d[k]);
        let [(a, ea), (b, eb)] = [0, 1].map(|m| {
            let tracker = Tracker {
                media: &media[m],
                majorant_share: 1.0,
            };
            let mut t = Tally::default();
            let mut rng = Rng::new(7, m as u64);
            for _ in 0..60_000 {
                let through = tracker.transmittance(o, d, f64::INFINITY, &mut rng);
                t.add(through.unwrap());
            }
            (t.mean()[0], t.error()[0])
        });
        assert!(a < 0.95, "the ray meets density: {a}");
        assert!(
            (a - b).abs() < 4.0 * sqrt(ea * ea + eb * eb),
            "{d:?}: {a} against {b}"
        );
    }
}

#[test]
fn an_asset_that_breaks_its_own_rules_is_refused_by_name() {
    let right = asset(1 << 20);
    let refused = |bytes: &[u8]| Bricks::read("a", bytes).map(|_| ()).map_err(|r| r.0);
    assert_eq!(refused(&right), Ok(()));
    assert_eq!(refused(&asset(right.len() as u64)), Ok(()));
    assert_eq!(refused(&asset(right.len() as u64 - 1)), Err(OVER_CAP));
    let pool = right.len() - HELD.len() * 1032;
    for (at, byte, what) in [
        (0, b'W', "the magic"),
        (9, 5, "an axis over 1,024"),
        (14, 4, "the brick size"),
        (20, 1, "the word after the count"),
        (16, 2, "the count of bricks"),
        (34, 0, "the count of bits"),
        (pool - 1, 0x80, "a bit past the last cell"),
        (pool + 1, 0x7e, "a voxel that is not a number"),
        (pool + 1, 0xb8, "a voxel under its brick's least"),
        (right.len() - 1, 0x3f, "a majorant under a voxel"),
    ] {
        let mut wrong = right.clone();
        wrong[at] = byte;
        assert_eq!(refused(&wrong), Err(INVALID), "{what}");
    }
    let mut under = right.clone();
    under[pool..pool + 2].copy_from_slice(&0xb800u16.to_le_bytes());
    let least = right.len() - HELD.len() * 8;
    under[least..least + 4].copy_from_slice(&(-0.5f32).to_le_bytes());
    assert_eq!(refused(&under), Err(INVALID), "a density under 0");
    assert_eq!(refused(&right[..right.len() - 1]), Err(INVALID));
    assert_eq!(refused(&right[..20]), Err(INVALID));
}

#[test]
fn a_scene_holds_a_smoke_whose_grid_is_sparse_with_the_bricks_of_its_asset() {
    let sha = "a".repeat(64);
    let doc = json!({"size": [64, 64], "camera": "cam", "items": {
        "plume": {"kind": "volume@1", "params": {"kind": "smoke", "grid": sha}},
        "cam": {"kind": "camera@1", "params": {"projection": "perspective",
            "position": [0, 0, 5], "target": [0, 0, 0], "fov": 40}}}});
    let look = Look3::read(&json!({"roles": {}})).unwrap();
    let held = |bytes: Vec<u8>| {
        let read = |asked: &str| (asked == sha).then(|| bytes.clone());
        let scene = evaluate_with(&doc, 0, &look, &mut Labels::new(), &read);
        scene.map(|s| s.media.items.into_iter().map(|v| v.kind).collect::<Vec<_>>())
    };
    assert!(matches!(held(vec![0; 64]).unwrap()[..], [Kind::Smoke(_)]));
    let [Kind::Sparse(_, bricks)] = &held(asset(1 << 20)).unwrap()[..] else {
        panic!("the scene holds no sparse smoke");
    };
    assert_eq!(*bricks, Bricks::read(&sha, &asset(1 << 20)).unwrap());
}
