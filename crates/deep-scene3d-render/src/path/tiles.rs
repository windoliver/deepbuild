use bytemuck::Pod;
use deep_gpu::device::Device;

use super::{read_back, Failure, Traced};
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
    pub halves: u64,
    pub splits: bool,
}

fn read<T: Pod>(
    device: &Device,
    buffer: &wgpu::Buffer,
    first: u64,
    count: u64,
) -> Result<Vec<T>, String> {
    let bytes = std::mem::size_of::<T>() as u64;
    let values: Vec<T> = read_back(device, buffer, first * bytes, count * bytes);
    match values.len() as u64 == count {
        true => Ok(values),
        false => Err("the traced light could not be read back from the GPU".into()),
    }
}

impl Accumulators<'_> {
    fn summed<const N: usize>(
        &self,
        device: &Device,
        buffer: &wgpu::Buffer,
        first: u64,
        count: u64,
    ) -> Result<Vec<[[f32; 4]; N]>, String>
    where
        [[f32; 4]; N]: Pod,
    {
        let mut sum: Vec<[[f32; 4]; N]> = read(device, buffer, first, count)?;
        for half in 1..self.halves {
            let from = first + half * area(self.tile);
            let other: Vec<[[f32; 4]; N]> = read(device, buffer, from, count)?;
            let into = sum.iter_mut().flatten().flatten();
            into.zip(other.iter().flatten().flatten())
                .for_each(|(a, b)| *a += b);
        }
        Ok(sum)
    }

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
        let light: Vec<[[f32; 4]; 1]> = self.summed(device, self.light, 0, held)?;
        let ids: Vec<u32> = read(device, self.ids, 0, held)?;
        let rows = (READ_PIXELS / stride).max(1) as u32;
        let splits_from = area(self.tile) * self.halves * 2;
        for first in (0..cell.size[1]).step_by(rows as usize) {
            let from = u64::from(first) * stride;
            let count = u64::from(rows.min(cell.size[1] - first)) * stride;
            let seen: Vec<[[f32; 4]; 2]> = self.summed(device, self.aux, from, count)?;
            let split: Vec<[[f32; 4]; 2]> = match self.splits {
                true => self.summed(device, self.aux, splits_from + from, count)?,
                false => vec![Default::default(); seen.len()],
            };
            for k in 0..count as usize {
                let (x, y) = (
                    (k as u64 % stride) as u32,
                    first + (k as u64 / stride) as u32,
                );
                if x < cell.size[0] {
                    let at = from as usize + k;
                    let pixel = [cell.at[0] + x, cell.at[1] + y];
                    traced.keep(pixel, light[at][0], seen[k], split[k], ids[at]);
                }
            }
        }
        if let (Some(from), Some(caught)) = (self.caught, traced.caught.as_mut()) {
            let shadows: Vec<[[f32; 4]; 2]> = self.summed(device, from, 0, held)?;
            let width = traced.size[0] as usize;
            for (k, (shadow, [light])) in shadows.into_iter().zip(&light).enumerate() {
                let (x, y) = (k % stride as usize, k / stride as usize);
                if x < cell.size[0] as usize {
                    let at = (cell.at[1] as usize + y) * width + cell.at[0] as usize + x;
                    caught.keep(at, light[3].max(1.0), shadow, &mut traced.color[at]);
                }
            }
        }
        Ok(())
    }
}

fn split_light(whole: [f32; 4], split: [f32; 4], counts: [f32; 4]) -> [f32; 3] {
    let all = counts[0] + counts[1] + counts[2];
    std::array::from_fn(|c| {
        let share = if counts[c] > 0.0 {
            all / counts[c]
        } else {
            0.0
        };
        whole[c] + split[c] * share
    })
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
        let n = light[3].max(1.0);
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
