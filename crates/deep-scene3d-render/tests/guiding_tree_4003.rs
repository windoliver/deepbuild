use deep_scene3d_render::path::guiding::{Record, Tree};

fn toward(row: usize, column: usize, rows: usize, columns: usize) -> [f32; 3] {
    let z = -1.0 + (row as f32 + 0.5) * 2.0 / rows as f32;
    let phi = (column as f32 + 0.5) * std::f32::consts::TAU / columns as f32;
    let r = (1.0 - z * z).sqrt();
    [r * phi.cos(), r * phi.sin(), z]
}

fn a_bright_doorway_in_a_dim_room() -> Vec<Record> {
    (0..4_096usize)
        .map(|i| {
            let doorway = i % 16 != 0;
            Record {
                at: [i as f32 / 4_096.0, 0.0, 0.0],
                dir: match doorway {
                    true => toward(40 + i % 3, 20 + i % 5, 64, 128),
                    false => toward(i / 16 % 32, 0, 64, 128),
                },
                radiance: if doorway { 8.0 } else { 0.01 },
            }
        })
        .collect()
}

const TRIES: [(bool, u64); 4] = [(false, 8), (false, 4), (true, 8), (true, 4)];

#[test]
fn every_try_reaches_every_direction_and_integrates_to_one() {
    for tried in TRIES {
        let tree = Tree::tried(&a_bright_doorway_in_a_dim_room(), 32_768, 4, false, tried);
        for lobe in tree.lobes() {
            let mut sum = 0.0f64;
            for row in 0..512 {
                for column in 0..1_024 {
                    let dir = toward(row, column, 512, 1_024);
                    let pdf = tree.lobe_pdf(lobe, dir);
                    assert!(pdf > 0.0, "{tried:?}: lobe {lobe} reads {pdf} toward {dir:?}");
                    sum += f64::from(pdf);
                }
            }
            let whole = sum * 4.0 * std::f64::consts::PI / (512.0 * 1_024.0);
            assert!((whole - 1.0).abs() <= 1e-4, "{tried:?}: lobe {lobe} integrates to {whole}");
        }
    }
}

#[test]
fn every_try_builds_one_tree_on_any_threads_and_in_any_order() {
    let records = a_bright_doorway_in_a_dim_room();
    let backward: Vec<Record> = records.iter().rev().copied().collect();
    for tried in TRIES {
        let one = Tree::tried(&records, 32_768, 1, false, tried).bytes();
        assert_eq!(one, Tree::tried(&records, 32_768, 8, false, tried).bytes(), "{tried:?}");
        assert_eq!(one, Tree::tried(&backward, 32_768, 3, false, tried).bytes(), "{tried:?}");
    }
}
