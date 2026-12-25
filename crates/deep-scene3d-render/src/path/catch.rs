use std::f32::consts::FRAC_1_PI;

use deep_canvas::color::srgb_encode;
use deep_canvas_scene3d::scene::Solid;
use deep_gpu::device::Device;

use super::placed::Placed;
use super::tiles::Cell;
use super::{read_back, Inst, Mat, Traced, I_LEFT_OUT};

pub(super) const BYTES: u64 = 32;

pub const PLANTED: [&str; 5] = [
    "final_catcher_draws_lit_ground",
    "final_shadow_catch_counts_environment",
    "final_catch_alpha_on_display_values",
    "final_catcher_blocks_paths",
    "final_ignores_catch_strength",
];

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Planted {
    #[default]
    None,
    DrawsLitGround,
    CountsEnvironment,
    OnDisplayValues,
    BlocksPaths,
    IgnoresStrength,
}

impl Planted {
    pub fn of(name: &str) -> Planted {
        let [lit, environment, display, blocks, strength] = PLANTED;
        [
            (lit, Planted::DrawsLitGround),
            (environment, Planted::CountsEnvironment),
            (display, Planted::OnDisplayValues),
            (blocks, Planted::BlocksPaths),
            (strength, Planted::IgnoresStrength),
        ]
        .into_iter()
        .find(|(n, _)| *n == name)
        .map_or(Planted::None, |(_, p)| p)
    }
}

pub(super) fn catch_strength(s: &Solid) -> Option<f64> {
    s.material()?
        .catch
        .as_ref()
        .map(|c| match s.receive_shadow {
            true => c.strength,
            false => 0.0,
        })
}

pub(super) fn in_the_way(catcher: &Placed) -> Placed {
    Placed {
        shape: catcher.shape,
        transform: catcher.transform,
        mask: catcher.mask,
        inst: Inst {
            flags: catcher.inst.flags | I_LEFT_OUT,
            ..catcher.inst
        },
    }
}

pub(super) fn catcher_row(s: &Solid, strength: f64, planted: Planted) -> Mat {
    let around = planted == Planted::CountsEnvironment
        || s.material()
            .is_some_and(|m| m.catch.is_some_and(|c| c.around));
    let strength = match planted {
        Planted::IgnoresStrength => 1.0,
        _ => strength,
    };
    Mat {
        base: [0.0, 0.0, 0.0, s.alpha.clamp(0.0, 1.0) as f32],
        surf: [strength as f32, f32::from(u8::from(around)), 0.0, 0.0],
        ..Mat::default()
    }
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Caught {
    pub share: Vec<f32>,
    pub seen: Vec<f32>,
    behind: Vec<[f32; 4]>,
    planted: Planted,
}

impl Caught {
    pub(super) fn blank(pixels: usize, planted: Planted) -> Caught {
        Caught {
            share: vec![0.0; pixels],
            seen: vec![0.0; pixels],
            behind: vec![[0.0; 4]; pixels],
            planted,
        }
    }

    fn keep(&mut self, at: usize, n: f32, [light, behind]: [[f32; 4]; 2]) {
        let [removed, open, seen, _] = light;
        let share = if open > 0.0 { removed / open } else { 0.0 };
        self.share[at] = match self.planted {
            Planted::OnDisplayValues => 1.0 - srgb_encode(f64::from(1.0 - share)) as f32,
            _ => share,
        };
        self.seen[at] = seen / n;
        self.behind[at] = behind.map(|v| v / n);
    }

    pub(super) fn read(
        &mut self,
        device: &Device,
        from: &wgpu::Buffer,
        cell: Cell,
        tile: [u32; 2],
        width: u32,
        (samples, color): (u32, &mut [[f32; 4]]),
    ) -> Result<(), String> {
        let held = u64::from(tile[0]) * u64::from(cell.size[1]);
        let shadows: Vec<[[f32; 4]; 2]> = read_back(device, from, 0, held * BYTES);
        if shadows.len() as u64 != held {
            return Err("the traced shadow could not be read back from the GPU".into());
        }
        for (y, row) in shadows.chunks(tile[0] as usize).enumerate() {
            let first = (cell.at[1] as usize + y) * width as usize + cell.at[0] as usize;
            for (x, shadow) in row[..cell.size[0] as usize].iter().enumerate() {
                self.keep(first + x, samples as f32, *shadow);
                if self.planted == Planted::DrawsLitGround {
                    let lit = (shadow[0][1] - shadow[0][0]) * FRAC_1_PI / samples as f32;
                    color[first + x][..3].iter_mut().for_each(|c| *c += lit);
                }
            }
        }
        Ok(())
    }

    pub fn share_behind_items(&self, size: [u32; 2]) -> Vec<f32> {
        carried(size.map(|s| s as usize), &self.share, &self.seen)
    }

    pub fn shade(&self, light: &mut [[f32; 4]], from: &[f32], to: &[f32]) {
        for (at, l) in light.iter_mut().enumerate() {
            let more = to[at] - from[at];
            if self.seen[at] == 0.0 || more == 0.0 {
                continue;
            }
            let [r, g, b, hit] = self.behind[at];
            let added = [-r, -g, -b, self.seen[at] - hit];
            for (l, a) in l.iter_mut().zip(added) {
                *l += more * a;
            }
        }
    }
}

fn carried([w, h]: [usize; 2], share: &[f32], seen: &[f32]) -> Vec<f32> {
    if w * h == 1 || seen.iter().all(|s| *s >= 1.0) {
        return share.to_vec();
    }
    let half = [w.div_ceil(2), h.div_ceil(2)];
    let cell = |i: usize| i / w / 2 * half[0] + i % w / 2;
    let mut sums = vec![[0.0f32; 2]; half[0] * half[1]];
    for (i, (share, seen)) in share.iter().zip(seen).enumerate() {
        sums[cell(i)][0] += share * seen;
        sums[cell(i)][1] += seen;
    }
    let mean = |[share, seen]: &[f32; 2]| if *seen > 0.0 { share / seen } else { 0.0 };
    let means: Vec<f32> = sums.iter().map(mean).collect();
    let known: Vec<f32> = sums.iter().map(|s| s[1].min(1.0)).collect();
    let around = carried(half, &means, &known);
    (share.iter().zip(seen).enumerate())
        .map(|(i, (share, seen))| share * seen + around[cell(i)] * (1.0 - seen))
        .collect()
}

impl Traced {
    pub(super) fn shade_catchers(&mut self) {
        if let Some(caught) = &self.caught {
            let none = vec![0.0; caught.share.len()];
            caught.shade(&mut self.color, &none, &caught.share);
        }
    }
}
