use deep_gpu::device::Device;

use super::{read_back, split_light, Failure, Traced};
use crate::aov::{Aov, Texel};

pub const WHOLE_FRAME_PIXELS: u64 = 1_000_000;
pub const TILE_SIDE: u32 = 1024;
const READ_PIXELS: u64 = 1 << 19;

pub fn tile(size: [u32; 2]) -> [u32; 2] {
    if area(size) <= WHOLE_FRAME_PIXELS {
        size
    } else {
        size.map(|side| side.min(TILE_SIDE))
    }
}

pub(crate) fn area(size: [u32; 2]) -> u64 {
    u64::from(size[0]) * u64::from(size[1])
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) struct Cell {
    pub at: [u32; 2],
    pub size: [u32; 2],
}

pub(crate) fn grid(size: [u32; 2], tile: [u32; 2]) -> Vec<Cell> {
    let starts = |axis: usize| (0..size[axis]).step_by(tile[axis].max(1) as usize);
    starts(1)
        .flat_map(|y| starts(0).map(move |x| [x, y]))
        .map(|at| Cell {
            at,
            size: std::array::from_fn(|axis| tile[axis].min(size[axis] - at[axis])),
        })
        .collect()
}

pub(crate) struct Accumulators<'a> {
    pub light: &'a wgpu::Buffer,
    pub aux: &'a wgpu::Buffer,
    pub ids: &'a wgpu::Buffer,
    pub caught: Option<&'a wgpu::Buffer>,
    pub tile: [u32; 2],
    pub splits: bool,
}

impl Accumulators<'_> {
    pub fn read_aov(
        &self,
        device: &Device,
        cell: Cell,
        width: u32,
        aov: &mut Aov,
    ) -> Result<(), String> {
        let stride = self.tile[0] as usize;
        let held = stride * cell.size[1] as usize;
        let texels: Vec<Texel> = read_back(device, self.aux, 0, (held * size_of::<Texel>()) as u64);
        if texels.len() != held {
            return Err("the traced material could not be read back from the GPU".into());
        }
        for (k, texel) in texels.into_iter().enumerate() {
            let (x, y) = (k % stride, k / stride);
            if x < cell.size[0] as usize {
                let row = (cell.at[1] as usize + y) * width as usize;
                aov.keep(row + cell.at[0] as usize + x, texel);
            }
        }
        Ok(())
    }

    pub fn read_into(
        &self,
        device: &Device,
        cell: Cell,
        traced: &mut Traced,
    ) -> Result<(), String> {
        let stride = u64::from(self.tile[0]);
        let held = stride * u64::from(cell.size[1]);
        let light: Vec<[f32; 4]> = read_back(device, self.light, 0, held * 16);
        let ids: Vec<u32> = read_back(device, self.ids, 0, held * 4);
        let rows = (READ_PIXELS / stride).max(1) as u32;
        for first in (0..cell.size[1]).step_by(rows as usize) {
            let from = u64::from(first) * stride;
            let count = u64::from(rows.min(cell.size[1] - first)) * stride;
            let seen: Vec<[[f32; 4]; 2]> = read_back(device, self.aux, from * 32, count * 32);
            let split: Vec<[[f32; 4]; 2]> = match self.splits {
                true => {
                    let base = area(self.tile) * 64;
                    read_back(device, self.aux, base + from * 32, count * 32)
                }
                false => vec![Default::default(); seen.len()],
            };
            let whole = light.len() as u64 == held && ids.len() as u64 == held;
            if !whole || seen.len() as u64 != count || split.len() as u64 != count {
                return Err("the traced light could not be read back from the GPU".into());
            }
            for k in 0..count as usize {
                let (x, y) = (
                    (k as u64 % stride) as u32,
                    first + (k as u64 / stride) as u32,
                );
                if x < cell.size[0] {
                    let at = from as usize + k;
                    let pixel = [cell.at[0] + x, cell.at[1] + y];
                    traced.keep(pixel, light[at], seen[k], split[k], ids[at]);
                }
            }
        }
        if let (Some(from), Some(caught)) = (self.caught, traced.caught.as_mut()) {
            caught.read(
                device,
                from,
                cell,
                self.tile,
                traced.size[0],
                (traced.samples, &mut traced.color),
            )?;
        }
        Ok(())
    }
}

impl From<String> for Failure {
    fn from(why: String) -> Self {
        Failure::Submission(why)
    }
}

impl Traced {
    pub(crate) fn blank(samples: u32, size: [u32; 2]) -> Traced {
        let pixels = area(size) as usize;
        Traced {
            samples,
            size,
            color: vec![[0.0; 4]; pixels],
            albedo: vec![[0.0; 3]; pixels],
            normal: vec![[0.0; 3]; pixels],
            hits: vec![0.0; pixels],
            ids: vec![0; pixels],
            ..Default::default()
        }
    }

    fn keep(
        &mut self,
        [x, y]: [u32; 2],
        light: [f32; 4],
        [albedo, normal]: [[f32; 4]; 2],
        [split, counts]: [[f32; 4]; 2],
        id: u32,
    ) {
        let at = y as usize * self.size[0] as usize + x as usize;
        let n = self.samples as f32;
        let hit = albedo[3] / n;
        let l = split_light(light, split, counts);
        self.color[at] = [l[0] / n, l[1] / n, l[2] / n, hit];
        let guided = normal[3].max(1.0);
        self.albedo[at] = [albedo[0] / guided, albedo[1] / guided, albedo[2] / guided];
        let length = (normal[0] * normal[0] + normal[1] * normal[1] + normal[2] * normal[2]).sqrt();
        self.normal[at] = match length > 0.0 {
            true => [normal[0] / length, normal[1] / length, normal[2] / length],
            false => [0.0; 3],
        };
        self.hits[at] = hit;
        self.ids[at] = id;
    }
}

#[cfg(test)]
mod tests {
    use super::tile;

    #[test]
    fn a_frame_up_to_a_megapixel_is_one_tile_and_a_larger_one_takes_1024_squares() {
        assert_eq!(tile([1000, 1000]), [1000, 1000]);
        assert_eq!(tile([1280, 720]), [1280, 720]);
        assert_eq!(tile([1920, 1080]), [1024, 1024]);
        assert_eq!(tile([3840, 2160]), [1024, 1024]);
        assert_eq!(tile([4000, 300]), [1024, 300]);
    }
}
