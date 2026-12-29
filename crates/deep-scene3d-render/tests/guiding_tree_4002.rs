use deep_scene3d_render::path::guiding::{Record, Tree};

struct Rng(u64);

impl Rng {
    fn next(&mut self) -> u64 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        self.0
    }

    fn unit(&mut self) -> f32 {
        (self.next() >> 40) as f32 / (1u64 << 24) as f32
    }

    fn below(&mut self, n: u64) -> u64 {
        self.next() % n
    }
}

fn records(seed: u64, n: usize) -> Vec<Record> {
    let mut rng = Rng(seed.wrapping_mul(0x9e37_79b9_7f4a_7c15) | 1);
    let hot = [rng.unit() * 2.0 - 1.0, rng.unit() * 2.0 - 1.0, rng.unit()];
    (0..n)
        .map(|_| {
            let cluster = rng.below(3) as f32;
            let at = [
                cluster + rng.unit() * 0.5,
                rng.unit() * 2.0,
                rng.unit() * 0.25 * cluster,
            ];
            let toward_hot = rng.below(4) == 0;
            let dir = match toward_hot {
                true => [
                    hot[0] + rng.unit() * 0.05,
                    hot[1] + rng.unit() * 0.05,
                    hot[2],
                ],
                false => [
                    rng.unit() * 2.0 - 1.0,
                    rng.unit() * 2.0 - 1.0,
                    rng.unit() * 2.0 - 1.0,
                ],
            };
            let radiance = match toward_hot {
                true => 20.0 + rng.unit() * 5.0,
                false => rng.unit() * rng.unit(),
            };
            Record { at, dir, radiance }
        })
        .collect()
}

fn shuffled(mut v: Vec<Record>, seed: u64) -> Vec<Record> {
    let mut rng = Rng(seed | 1);
    for i in (1..v.len()).rev() {
        v.swap(i, rng.below(i as u64 + 1) as usize);
    }
    v
}

fn integral(tree: &Tree, lobe: usize) -> (f64, f32) {
    let (rows, columns) = (512, 1024);
    let mut sum = 0.0f64;
    let mut most = 0.0f32;
    for i in 0..rows {
        let z = -1.0 + (i as f64 + 0.5) * 2.0 / rows as f64;
        let r = (1.0 - z * z).sqrt();
        for j in 0..columns {
            let phi = (j as f64 + 0.5) * std::f64::consts::TAU / columns as f64;
            let dir = [(r * phi.cos()) as f32, (r * phi.sin()) as f32, z as f32];
            let p = tree.lobe_pdf(lobe, dir);
            assert!(
                p.is_finite() && p >= 0.0,
                "lobe {lobe} reads {p} toward {dir:?}"
            );
            sum += f64::from(p);
            most = most.max(p);
        }
    }
    (
        sum * 4.0 * std::f64::consts::PI / (rows * columns) as f64,
        most,
    )
}

#[test]
fn one_set_of_training_samples_builds_one_tree_on_any_thread_count() {
    for seed in 0..12 {
        let r = records(seed, 4_000 + 3_000 * seed as usize);
        let one = Tree::build(&r, 4_096, 1, false).bytes();
        for threads in [2, 3, 5, 8, 16] {
            assert_eq!(
                one,
                Tree::build(&r, 4_096, threads, false).bytes(),
                "seed {seed}, {threads} threads"
            );
        }
    }
}

#[test]
fn the_order_the_training_samples_arrive_in_changes_no_byte() {
    for seed in 0..12 {
        let r = records(seed, 20_000);
        let tree = Tree::build(&r, 4_096, 4, false).bytes();
        assert_eq!(
            tree,
            Tree::build(&shuffled(r, seed + 99), 4_096, 4, false).bytes(),
            "seed {seed}"
        );
    }
}

#[test]
fn a_tree_never_holds_more_nodes_than_max_nodes() {
    let mut rng = Rng(4002);
    for seed in 0..40 {
        let max_nodes = 2 + rng.below(3_000) as u32;
        let r = records(seed, 1 + rng.below(60_000) as usize);
        let tree = Tree::build(&r, max_nodes, 3, false);
        assert!(
            tree.nodes() <= max_nodes as usize,
            "seed {seed}: {} nodes over {max_nodes}",
            tree.nodes()
        );
        assert!(!tree.lobes().is_empty(), "seed {seed}: no lobe");
    }
    let free = Tree::build(&records(7, 60_000), 32_768, 4, false).nodes();
    assert!(
        free > 64,
        "the unbounded tree grows past 64 nodes, it holds {free}"
    );
    assert!(Tree::build(&records(7, 60_000), 64, 4, false).nodes() <= 64);
}

#[test]
fn every_lobe_pdf_integrates_to_one_within_1e_4() {
    for (seed, max_nodes) in [(1, 64), (2, 200), (3, 400)] {
        let tree = Tree::build(&records(seed, 50_000), max_nodes, 4, false);
        let mut sharpest = 0.0f32;
        for lobe in tree.lobes() {
            let (v, most) = integral(&tree, lobe);
            assert!(
                (v - 1.0).abs() <= 1e-4,
                "seed {seed}: lobe {lobe} integrates to {v}"
            );
            sharpest = sharpest.max(most);
        }
        assert!(
            sharpest > 2.0 / (4.0 * std::f32::consts::PI),
            "seed {seed}: no lobe leans toward the bright direction: the sharpest reads {sharpest}, within twice a uniform lobe"
        );
    }
    let empty = Tree::build(&[], 32_768, 4, false);
    assert_eq!(empty.lobes().len(), 1);
    assert!((integral(&empty, empty.lobes()[0]).0 - 1.0).abs() <= 1e-4);
}

#[test]
fn another_frames_samples_build_another_tree() {
    let a = Tree::build(&records(14, 20_000), 4_096, 4, false).bytes();
    let b = Tree::build(&records(15, 20_000), 4_096, 4, false).bytes();
    assert_ne!(a, b);
}

#[test]
fn sums_taken_in_completion_order_differ_between_one_and_eight_threads() {
    let differs = (0..6).any(|seed| {
        let r = records(seed, 40_000);
        Tree::build(&r, 4_096, 1, true).bytes() != Tree::build(&r, 4_096, 8, true).bytes()
    });
    assert!(
        differs,
        "the planted builder's tree reads the same on 1 and 8 threads"
    );
}
