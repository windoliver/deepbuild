use deep_canvas_scene3d::medium::bricks::{Bricks, ABSENT};
use deep_canvas_scene3d::medium::{records, Field, Medium, Overflow, Region};
use deep_canvas_scene3d::scene::Scene;
use deep_canvas_scene3d::volume::Kind;
use deep_gpu::device::Device;

use crate::path::{read_back, v4, Failure};

pub(super) const HALF_HEIGHT: u64 = 1 << 32;
pub(super) const REMOVED: u64 = 1 << 33;
pub(crate) const MOST: usize = 16;
const ROWS: usize = 10;
const CELL_BITS: u32 = 24;

#[derive(Debug, Default)]
pub(crate) struct Media {
    pub(crate) rows: Vec<[u32; 4]>,
    pub(crate) seen: usize,
    pub(crate) steps_as_live: u32,
    items: Vec<(String, [u32; 3])>,
}

pub fn bytes_held(m: &Medium) -> u64 {
    let grid = match &m.field {
        Field::Grid(l) => 2 * l.values.len().div_ceil(4),
        Field::Bricks(b) => 2 * b.slots.len().div_ceil(4) + b.halves.len().div_ceil(8),
        _ => 0,
    };
    ((ROWS + grid) * std::mem::size_of::<[u32; 4]>()) as u64
}

fn padded(rows: &mut Vec<[u32; 4]>, values: impl Iterator<Item = u32>) {
    let mut row = [0; 4];
    let mut held = 0;
    for v in values {
        row[held] = v;
        held += 1;
        if held == 4 {
            rows.push(std::mem::take(&mut row));
            held = 0;
        }
    }
    if held > 0 {
        rows.push(row);
    }
}

fn bits(v: &[f32]) -> impl Iterator<Item = u32> + '_ {
    v.iter().map(|v| v.to_bits())
}

fn pack_bricks(rows: &mut Vec<[u32; 4]>, b: &Bricks) {
    let held = |slot: &u32| if *slot == ABSENT { 0 } else { slot + 1 };
    padded(rows, b.slots.iter().map(held));
    padded(rows, bits(&b.bounds));
    let pairs = b.halves.as_chunks::<2>().0;
    padded(
        rows,
        pairs
            .iter()
            .map(|[a, b]| u32::from(*b) << 16 | u32::from(*a)),
    );
}

fn header(m: &Medium, share: f64) -> [[f32; 4]; ROWS] {
    let summed = |k: usize| m.sigma_a[k] as f32 + m.sigma_s[k] as f32;
    let peak = summed(0).max(summed(1)).max(summed(2));
    let majorant = f64::from(peak.max(m.majorant as f32));
    let (region, bottom, top) = match m.region {
        Region::Box => (0.0, 0.0, 0.0),
        Region::Ellipsoid => (1.0, 0.0, 0.0),
        Region::World { reach } => (2.0, reach.min(1e30), 0.0),
        Region::Slab { bottom, top } => (3.0, bottom, top),
    };
    let still = [1.0, 0.0, 0.0, 0.0];
    let noise = |n: &deep_canvas_scene3d::volume::Noise| {
        [n.scale, n.amount, f64::from(n.seed % 65_536), n.drift].map(|v| v as f32)
    };
    let (field, edge, coverage, noise) = match &m.field {
        Field::Even => (0.0, 0.0, 0.0, still),
        Field::Shaped { edge, noise: n } => (1.0, *edge, 0.0, n.as_ref().map_or(still, noise)),
        Field::Cloud { coverage, noise: n } => (2.0, 0.0, *coverage, noise(n)),
        Field::Grid(_) => (3.0, 0.0, 0.0, still),
        Field::Bricks(_) => (4.0, 0.0, 0.0, still),
    };
    [
        v4(m.center, region),
        v4(m.axes[0], m.half[0]),
        v4(m.axes[1], m.half[1]),
        v4(m.axes[2], m.half[2]),
        v4(m.sigma_a, majorant * share),
        v4(m.sigma_s, m.g),
        v4(m.emission, edge),
        noise,
        [field, coverage, bottom, top].map(|v| v as f32),
        [m.followed().min(1e30) as f32, 0.0, 0.0, 0.0],
    ]
}

impl Media {
    pub(crate) fn of(scene: &Scene, planted: u64) -> Result<Media, Failure> {
        if planted & REMOVED != 0 {
            return Ok(Media::default());
        }
        let share = match planted & HALF_HEIGHT {
            0 => 1.0,
            _ => 0.5,
        };
        let (mut listed, unseen): (Vec<_>, Vec<_>) =
            (records(scene).into_iter()).partition(|m| scene.camera.draws(&m.item));
        let seen = listed.len();
        listed.extend(unseen);
        let mut media = Vec::new();
        for m in listed {
            media.push(
                m.proved()
                    .map_err(|Overflow { item, cell }| Failure::Medium {
                        code: "majorant_overflow",
                        item,
                        cell,
                    })?,
            );
        }
        if media.len() > MOST {
            return Err(Failure::Blocked(format!(
                "a final tracks {MOST} media, and the scene draws {}",
                media.len()
            )));
        }
        let steps_as_live = (scene.media.items.iter())
            .filter(|v| scene.camera.draws(&v.id))
            .find_map(|v| match &v.kind {
                Kind::Cloud(c) => Some(c.steps),
                _ => None,
            })
            .unwrap_or(1);
        let mut out = Media {
            seen,
            steps_as_live,
            ..Media::default()
        };
        for m in &media {
            out.rows
                .extend(header(m, share).map(|row| row.map(f32::to_bits)));
        }
        for (k, m) in media.iter().enumerate() {
            let from = out.rows.len();
            let voxels = match &m.field {
                Field::Grid(l) => {
                    padded(&mut out.rows, bits(&l.values));
                    padded(&mut out.rows, bits(&l.bounds));
                    Some(l.dims)
                }
                Field::Bricks(b) => {
                    pack_bricks(&mut out.rows, b);
                    Some(b.dims)
                }
                _ => None,
            };
            if let Some([w, h, d]) = voxels {
                out.rows[k * ROWS + ROWS - 1] =
                    [from as f32, w as f32, h as f32, d as f32].map(f32::to_bits);
            }
            let cells = m.field.cells().map_or([1; 3], |c| c.count);
            out.items.push((m.item.clone(), cells));
        }
        Ok(out)
    }

    pub(crate) fn count(&self) -> usize {
        self.items.len()
    }

    pub(crate) fn unbroken(
        &self,
        device: &Device,
        ids: &wgpu::Buffer,
        after: u64,
    ) -> Result<(), Failure> {
        let told: Vec<u32> = read_back(device, ids, after, 4);
        let broken = told.first().and_then(|word| self.broken(*word));
        broken.map_or(Ok(()), Err)
    }

    fn broken(&self, word: u32) -> Option<Failure> {
        let code = match word >> 30 {
            1 => "majorant_exceeded",
            2 => "tracking_unfinished",
            _ => return None,
        };
        let (item, [w, h, _]) = self.items.get((word >> CELL_BITS & 63) as usize)?;
        let cell = word & ((1 << CELL_BITS) - 1);
        Some(Failure::Medium {
            code,
            item: item.clone(),
            cell: [cell % w, cell / w % h, cell / w / h],
        })
    }
}

#[cfg(test)]
mod tests {
    use std::collections::BTreeSet;

    use deep_canvas_scene3d::medium::bricks::Bricks;
    use deep_canvas_scene3d::medium::{Field, Medium, Proof, Region};
    use naga::{Block, Expression, Function, Handle, Literal, Module, Statement};

    use super::{bytes_held, pack_bricks, ROWS};
    use crate::path::{shader, Uses};

    struct Reader<'a> {
        module: &'a Module,
        seen: BTreeSet<Handle<Function>>,
    }

    impl Reader<'_> {
        fn is_off(&self, f: &Function, condition: Handle<Expression>) -> bool {
            let value = match f.expressions[condition] {
                Expression::Constant(c) => {
                    &self.module.global_expressions[self.module.constants[c].init]
                }
                ref value => value,
            };
            matches!(value, Expression::Literal(Literal::Bool(false)))
        }

        fn reads_media(&mut self, f: &Function, block: &Block) -> bool {
            let is_media = |e: &Expression| {
                matches!(e, Expression::GlobalVariable(g)
                    if self.module.global_variables[*g].name.as_deref() == Some("media_rows"))
            };
            f.expressions.iter().any(|(_, e)| is_media(e))
                || block.iter().any(|s| match s {
                    Statement::Call { function, .. } => {
                        let called = &self.module.functions[*function];
                        self.seen.insert(*function) && self.reads_media(called, &called.body)
                    }
                    Statement::Block(inner) => self.reads_media(f, inner),
                    Statement::If {
                        condition,
                        accept,
                        reject,
                    } => {
                        !self.is_off(f, *condition) && self.reads_media(f, accept)
                            || self.reads_media(f, reject)
                    }
                    Statement::Loop {
                        body, continuing, ..
                    } => self.reads_media(f, body) || self.reads_media(f, continuing),
                    Statement::Switch { cases, .. } => {
                        cases.iter().any(|c| self.reads_media(f, &c.body))
                    }
                    _ => false,
                })
        }
    }

    fn a_final_reads_media(media: bool) -> bool {
        let text = shader(Uses {
            media,
            ..Uses::default()
        });
        let module = naga::front::wgsl::parse_str(&text).expect("the tracer parses");
        let traced = (module.entry_points.iter())
            .find(|e| e.name == "path_cs")
            .expect("the tracer has its entry");
        let mut reader = Reader {
            module: &module,
            seen: BTreeSet::new(),
        };
        reader.reads_media(&traced.function, &traced.function.body)
    }

    #[test]
    fn a_final_of_a_scene_without_a_medium_reaches_no_code_that_reads_one() {
        assert!(a_final_reads_media(true));
        assert!(!a_final_reads_media(false));
    }

    fn plume_of_one_brick() -> Medium {
        let brick = (0..512u16).flat_map(|k| (0x3c00 + k).to_le_bytes());
        let mut bytes = b"VOLSPAR1".to_vec();
        for short in [24u16, 8, 8, 8, 1, 0, 0, 0] {
            bytes.extend(short.to_le_bytes());
        }
        bytes.extend((1u64 << 20).to_le_bytes());
        bytes.extend([0b010, 0, 0, 0]);
        bytes.extend(brick);
        for v in [1.0f32, 1.0 + 511.0 / 1024.0] {
            bytes.extend(v.to_le_bytes());
        }
        let medium = Medium {
            item: "plume".into(),
            sigma_a: [0.5; 3],
            sigma_s: [0.5; 3],
            emission: [0.0; 3],
            g: 0.0,
            center: [0.0; 3],
            axes: [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0]],
            half: [3.0, 1.0, 1.0],
            region: Region::Box,
            field: Field::Bricks(Bricks::read("a", &bytes).unwrap()),
            proof: Proof::Trilinear,
            majorant: 0.0,
        };
        medium.proved().unwrap()
    }

    #[test]
    fn a_sparse_grid_takes_the_bytes_it_is_told_to_and_keeps_each_voxel_where_the_tracer_reads() {
        let medium = plume_of_one_brick();
        let Field::Bricks(bricks) = &medium.field else {
            panic!("a sparse grid");
        };
        let mut rows = Vec::new();
        pack_bricks(&mut rows, bricks);
        assert_eq!(((ROWS + rows.len()) * 16) as u64, bytes_held(&medium));
        let words = rows.as_flattened();
        assert_eq!(words[..4], [0, 1, 0, 0]);
        assert!(words[4..7].iter().all(|b| f32::from_bits(*b) >= 1.4));
        assert_eq!(words[8], 0x3c01_3c00);
        assert_eq!(words[8 + 255], 0x3dff_3dfe);
    }
}
