use std::sync::Arc;

use deep_canvas_scene3d::medium::bricks::Bricks;
use deep_canvas_scene3d::medium::estimate::Tally;
use deep_canvas_scene3d::medium::track::{Rng, Tracker};
use deep_canvas_scene3d::medium::{Field, Lattice, Medium, Proof, Region};

const N: usize = 256;
const CENTRE: [f64; 3] = [131.3, 126.6, 124.9];

fn inside(at: [usize; 3]) -> bool {
    (0..3)
        .map(|k| (at[k] as f64 + 0.5 - CENTRE[k]).powi(2))
        .sum::<f64>()
        <= 64.0 * 64.0
}

fn asset() -> Vec<u8> {
    let side = N / 8;
    let mut mask = vec![0u8; side * side * side / 8];
    let (mut pool, mut bounds, mut count) = (Vec::new(), Vec::new(), 0u32);
    for n in 0..side * side * side {
        let cell = [n % side, n / side % side, n / side / side];
        let held: Vec<bool> = (0..512)
            .map(|v| inside([cell[0] * 8 + v % 8, cell[1] * 8 + v / 8 % 8, cell[2] * 8 + v / 64]))
            .collect();
        if !held.contains(&true) {
            continue;
        }
        mask[n / 8] |= 1 << (n % 8);
        count += 1;
        for v in &held {
            pool.extend((if *v { 0x3c00u16 } else { 0 }).to_le_bytes());
        }
        let least = if held.contains(&false) { 0.0f32 } else { 1.0 };
        bounds.extend([least, 1.0].map(f32::to_le_bytes).concat());
    }
    let mut head = b"VOLSPAR1".to_vec();
    for v in [N as u16, N as u16, N as u16, 8] {
        head.extend(v.to_le_bytes());
    }
    head.extend(count.to_le_bytes());
    head.extend([0; 4]);
    head.extend((128u64 << 20).to_le_bytes());
    [head, mask, pool, bounds].concat()
}

fn medium(field: Field) -> Medium {
    let sphere = Medium {
        item: "sphere".into(),
        sigma_a: [0.5; 3],
        sigma_s: [1.0; 3],
        emission: [0.0; 3],
        g: 0.0,
        center: [0.0; 3],
        axes: [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0]],
        half: [1.28; 3],
        region: Region::Box,
        field,
        proof: Proof::Trilinear,
        majorant: 0.0,
    };
    sphere.proved().unwrap()
}

#[test]
fn lookups_of_the_sparse_sphere_beside_its_dense_grids() {
    let values = (0..N * N * N).map(|i| f32::from(u8::from(inside([i % N, i / N % N, i / N / N]))));
    let dense = medium(Field::Grid(Lattice {
        sha: "a".into(),
        dims: [N as u32; 3],
        values: values.collect(),
        bounds: Arc::from([]),
    }));
    let sparse = medium(Field::Bricks(Bricks::read("a", &asset()).unwrap()));
    let mut lines = Rng::new(4001, 0);
    let rays: Vec<_> = (0..200)
        .flat_map(|_| {
            let through: [f64; 3] = std::array::from_fn(|_| (lines.unit() - 0.5) * 2.56);
            let d = loop {
                let d: [f64; 3] = std::array::from_fn(|_| lines.unit());
                let long = d.iter().map(|c| c * c).sum::<f64>().sqrt();
                if long > 0.1 && long <= 1.0 {
                    break d.map(|c| c / long);
                }
            };
            [d, d.map(|c| -c)].map(|d| (std::array::from_fn(|k| through[k] - 5.0 * d[k]), d))
        })
        .collect();
    for (name, m) in [("sparse", sparse), ("dense", dense)] {
        let media = [m];
        let tracker = Tracker { media: &media, majorant_share: 1.0 };
        let (mut all, mut mean) = (0, 0.0);
        for (i, (o, d)) in rays.iter().enumerate() {
            let mut t = Tally::default();
            for k in 0..2_500 {
                let mut rng = Rng::new(40_010_000 + i as u64, k);
                let (through, n) = tracker.looked_up(*o, *d, f64::INFINITY, &mut rng).unwrap();
                t.add(through);
                all += n;
            }
            mean += t.mean()[0] / rays.len() as f64;
        }
        println!("READING {name}: {all} lookups over 1000000 rays, mean transmittance {mean}");
        assert!(all > 0);
    }
}
