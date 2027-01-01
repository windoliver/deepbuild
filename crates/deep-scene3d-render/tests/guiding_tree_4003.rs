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

#[test]
fn a_lit_cell_no_training_record_hit_has_a_density_above_zero() {
    let tree = Tree::build(&a_bright_doorway_in_a_dim_room(), 32_768, 4, false);
    for lobe in tree.lobes() {
        for row in 0..64 {
            for column in 0..128 {
                let dir = toward(row, column, 64, 128);
                let pdf = tree.lobe_pdf(lobe, dir);
                assert!(pdf > 0.0, "lobe {lobe} reads {pdf} toward {dir:?}");
            }
        }
    }
}
