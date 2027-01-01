use deep_canvas_scene3d::frames::Frames;
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::medium::bricks::Bricks;
use deep_canvas_scene3d::scene::{Labels, Scene};
use deep_canvas_scene3d::volume::{Grid, Kind, Smoke, Volume};
use deep_gpu::device::{Backend, Device, Gpu};
use deep_scene3d_render::{draw_offscreen, Planted, Renderer};
use serde_json::{json, Value};

const SIDE: usize = 512;
const CELLS: usize = SIDE / 8;
const UNEVEN: usize = 36;
const UNEVEN_CELLS: usize = UNEVEN.div_ceil(8);
const VIEW: [u32; 2] = [320, 320];

fn look() -> Look3 {
    Look3::read(&json!({"roles": {"accent": "#1aa3c8", "ground": "#000000"}})).unwrap()
}

fn half_of_1024ths(k: u32) -> u16 {
    match k.checked_ilog2() {
        None => 0,
        Some(e) => ((e + 5) << 10 | (k << (10 - e) & 1023)) as u16,
    }
}

fn off_the_plumes_middle([x, y, z]: [f64; 3]) -> (f64, f64) {
    let (dx, dz) = (
        x - 200.0 - 90.0 * (y / 60.0).sin(),
        z - 290.0 - 70.0 * (y / 45.0).cos(),
    );
    (dx.hypot(dz), 14.0 + y / 12.0)
}

fn plume() -> (Bricks, Vec<f32>) {
    let mut dense = vec![0.0; SIDE * SIDE * SIDE];
    let mut mask = vec![0u8; CELLS * CELLS * CELLS / 8];
    let (mut count, mut pool, mut majorants) = (0u32, Vec::new(), Vec::new());
    for n in 0..CELLS * CELLS * CELLS {
        let from = [n % CELLS, n / CELLS % CELLS, n / CELLS / CELLS].map(|c| c * 8);
        let (away, reach) = off_the_plumes_middle(from.map(|v| v as f64 + 4.0));
        if away > reach + 24.0 {
            continue;
        }
        let brick: Vec<u32> = (0..512)
            .map(|k| {
                let at = [k % 8, k / 8 % 8, k / 64];
                let at: [usize; 3] = std::array::from_fn(|a| from[a] + at[a]);
                let (away, reach) = off_the_plumes_middle(at.map(|v| v as f64));
                let k = (1024.0 * (1.0 - (away / reach).powi(2)).max(0.0)) as u32;
                dense[at[0] + SIDE * (at[1] + SIDE * at[2])] = k as f32 / 1024.0;
                k
            })
            .collect();
        let most = *brick.iter().max().unwrap();
        if most == 0 {
            continue;
        }
        mask[n / 8] |= 1 << (n % 8);
        count += 1;
        pool.extend(brick.iter().flat_map(|k| half_of_1024ths(*k).to_le_bytes()));
        for k in [*brick.iter().min().unwrap(), most] {
            majorants.extend((k as f32 / 1024.0).to_le_bytes());
        }
    }
    (read(SIDE, count, [mask, pool, majorants]), dense)
}

fn read(side: usize, count: u32, parts: [Vec<u8>; 3]) -> Bricks {
    let mut bytes = b"VOLSPAR1".to_vec();
    for short in [side as u16, side as u16, side as u16, 8] {
        bytes.extend(short.to_le_bytes());
    }
    bytes.extend(count.to_le_bytes());
    bytes.extend([0; 4]);
    bytes.extend((1u64 << 28).to_le_bytes());
    bytes.extend(parts.concat());
    Bricks::read("sparse", &bytes).unwrap()
}

fn two_full_bricks() -> (Bricks, Vec<f32>) {
    let number = |[x, y, z]: [usize; 3]| x + UNEVEN_CELLS * (y + UNEVEN_CELLS * z);
    let held = [[1; 3], [UNEVEN_CELLS - 1; 3]].map(number);
    let mut mask = vec![0u8; 16];
    for n in held {
        mask[n / 8] |= 1 << (n % 8);
    }
    let pool = 0x3c00u16.to_le_bytes().repeat(held.len() * 512);
    let majorants = 1f32.to_le_bytes().repeat(held.len() * 2);
    let full = |v: usize| {
        let at = [v % UNEVEN, v / UNEVEN % UNEVEN, v / UNEVEN / UNEVEN];
        f32::from(u8::from(held.contains(&number(at.map(|v| v / 8)))))
    };
    let dense = (0..UNEVEN * UNEVEN * UNEVEN).map(full).collect();
    (
        read(UNEVEN, held.len() as u32, [mask, pool, majorants]),
        dense,
    )
}

fn stage(eye: [f64; 3]) -> Scene {
    let item = |id: &str, kind: &str, params: Value| json!({"id": id, "name": id, "order": id, "layer": "main", "kind": kind, "params": params});
    let mut sun = item(
        "sun",
        "light.sun@1",
        json!({"illuminance": 3, "color": [1, 1, 1]}),
    );
    sun["at"] = json!({"rot": [-45, 30, 0]});
    let doc = json!({
        "format": 1, "profile": "scene", "title": "T", "size": VIEW, "camera": "cam",
        "layers": {"main": {"writer": "w", "title": "Main", "order": "a0"}},
        "items": {
            "air": item("air", "sky@1", json!({"top": [0.1, 0.2, 0.5, 1], "low": [0.5, 0.4, 0.3, 1]})),
            "cam": item("cam", "camera@1", json!({"projection": "perspective",
                "position": eye, "target": [0, 0, 0], "fov": 40, "near": 0.1, "far": 100})),
            "sun": sun,
        },
    });
    let mut labels = Labels::new();
    let mut frames = Frames::new(&doc, &look(), &mut labels).unwrap();
    frames
        .at(0, VIEW, &Default::default(), &mut labels)
        .unwrap();
    frames.scene().clone()
}

fn smoke(kind: impl Fn(Smoke) -> Kind) -> Volume {
    Volume {
        id: "plume".into(),
        kind: kind(Smoke {
            grid: "plume".into(),
            dims: None,
            size: [4.0; 3],
            density: 6.0,
            emission: None,
            steps: 256,
            values: None,
        }),
        fallback: None,
        center: [0.0; 3],
        axes: [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0]],
        optics: None,
        proof: None,
    }
}

fn sparse_and_dense(side: usize, (bricks, values): (Bricks, Vec<f32>)) -> [Volume; 2] {
    let grid = std::sync::Arc::new(Grid {
        sha: "dense".into(),
        values: values.into(),
        range: [0.0, 1.0],
    });
    let sparse = smoke(|s| Kind::Sparse(s, bricks.clone()));
    let dense = smoke(|s| {
        Kind::Smoke(Smoke {
            dims: Some([side as u32; 3]),
            values: Some(grid.clone()),
            ..s
        })
    });
    [sparse, dense]
}

fn drawn(
    device: &Device,
    mut scene: Scene,
    volume: Option<&Volume>,
) -> (Vec<u8>, Option<[u32; 2]>) {
    scene.media.items.extend(volume.cloned());
    let mut renderer = Renderer::new(device, Planted::default());
    renderer.count_smoke_steps(true);
    let frame = draw_offscreen(device, &mut renderer, &scene, &look(), None).expect("a frame");
    (frame, renderer.smoke_steps(device))
}

fn pixels_apart(a: &[u8], b: &[u8]) -> usize {
    let far = |(a, b): (&[u8; 4], &[u8; 4])| (0..4).any(|k| a[k].abs_diff(b[k]) > 1);
    (a.as_chunks::<4>().0.iter().zip(b.as_chunks::<4>().0))
        .filter(|pair| far(*pair))
        .count()
}

#[test]
fn a_sparse_plume_draws_as_its_dense_grid_does_from_either_side_and_reads_no_empty_brick() {
    let gpu = Gpu::open(Backend::Gpu).expect("this test runs on the machine's GPU");
    let device = gpu.device();
    let [sparse, dense] = sparse_and_dense(SIDE, plume());
    let all = (VIEW[0] * VIEW[1]) as usize;
    for eye in [[5.0, 3.0, 6.0], [-5.0, -3.0, -6.0]] {
        let (bare, none) = drawn(&device, stage(eye), None);
        let (dense, whole) = drawn(&device, stage(eye), Some(&dense));
        let (sparse, met) = drawn(&device, stage(eye), Some(&sparse));
        assert_eq!(none, None);
        let ([whole, unskipped], [read, skipped]) = (whole.unwrap(), met.unwrap());
        let seen = pixels_apart(&bare, &dense);
        assert!(
            seen > all / 50,
            "from {eye:?} the plume covers {seen} pixels"
        );
        let apart = pixels_apart(&dense, &sparse);
        assert!(
            apart * 200 <= all,
            "from {eye:?} {apart} of {all} pixels differ"
        );
        assert_eq!(unskipped, 0);
        assert_eq!(read + skipped, whole, "from {eye:?}");
        assert!(
            read * 2 < whole,
            "from {eye:?} {read} of {whole} steps read voxels"
        );
    }
}

#[test]
fn density_reaches_half_a_voxel_past_a_full_brick_into_cells_that_hold_none() {
    let gpu = Gpu::open(Backend::Gpu).expect("this test runs on the machine's GPU");
    let device = gpu.device();
    let [sparse, dense] = sparse_and_dense(UNEVEN, two_full_bricks());
    for eye in [[5.0, 3.0, 6.0], [-5.0, -3.0, -6.0]] {
        let (bare, _) = drawn(&device, stage(eye), None);
        let (dense, _) = drawn(&device, stage(eye), Some(&dense));
        let (sparse, met) = drawn(&device, stage(eye), Some(&sparse));
        assert!(pixels_apart(&bare, &dense) > 1_000, "from {eye:?}");
        assert_eq!(pixels_apart(&dense, &sparse), 0, "from {eye:?}");
        assert!(met.unwrap()[1] > 0, "from {eye:?} no step was skipped");
    }
}

#[test]
fn a_frame_that_marches_no_smoke_counts_no_steps_of_the_frame_before() {
    let gpu = Gpu::open(Backend::Gpu).expect("this test runs on the machine's GPU");
    let device = gpu.device();
    let [sparse, _] = sparse_and_dense(UNEVEN, two_full_bricks());
    let mut renderer = Renderer::new(&device, Planted::default());
    renderer.count_smoke_steps(true);
    let mut counted = |volume: Option<&Volume>| {
        let mut scene = stage([5.0, 3.0, 6.0]);
        scene.media.items.extend(volume.cloned());
        draw_offscreen(&device, &mut renderer, &scene, &look(), None).expect("a frame");
        renderer.smoke_steps(&device)
    };
    let first = counted(Some(&sparse));
    assert!(first.is_some_and(|[read, _]| read > 0), "{first:?}");
    assert_eq!(counted(None), None);
    assert_eq!(counted(Some(&sparse)), first);
}
