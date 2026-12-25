use std::collections::BTreeMap;

use deep_canvas_scene3d::image::ImagePick;
use deep_canvas_scene3d::scene::{Facing, Image};

use crate::records::TextRecord;

const WHOLE_QUAD_PICK: u32 = 1 << 3;
const MASK_SHIFT: u32 = 10;

pub(crate) type Bind = (wgpu::BindGroup, String, bool);

pub(crate) fn record(i: &Image, picks: &BTreeMap<String, u32>) -> TextRecord {
    let facing = match i.facing {
        Facing::Camera => 0,
        Facing::Upright => 1,
        Facing::Fixed => 2,
    };
    let [w, h] = i.size.map(|s| s as f32);
    let [x, y] = i.offset.map(|s| s as f32);
    let pick = match i.pick {
        ImagePick::None => 0,
        _ => picks[&i.id],
    };
    let whole = match i.pick {
        ImagePick::Whole => WHOLE_QUAD_PICK,
        _ => 0,
    };
    TextRecord {
        p: crate::v4(i.pos, 1.0),
        rect: [x - w / 2.0, y - h / 2.0, w, h],
        uv: [0.0, 0.0, 1.0, 1.0],
        right: crate::v4(i.axes[0], 0.0),
        up: crate::v4(i.axes[1], 0.0),
        color: crate::pack(i.tint),
        pick,
        flags: u32::from(i.world)
            | (facing << 1)
            | whole
            | (u32::from(i.fog) << 9)
            | (crate::mask_code(i.mask) << MASK_SHIFT),
        pad: 0,
    }
}

pub(crate) fn stale(held: &[Bind], images: &[&Image], ready: impl Fn(&str) -> bool) -> bool {
    held.len() != images.len()
        || held
            .iter()
            .zip(images)
            .any(|((_, sha, was), i)| *sha != i.asset || *was != ready(&i.asset))
}

pub(crate) fn bind(
    device: &wgpu::Device,
    layout: &wgpu::BindGroupLayout,
    sampler: &wgpu::Sampler,
    view: &wgpu::TextureView,
) -> wgpu::BindGroup {
    device.create_bind_group(&wgpu::BindGroupDescriptor {
        label: Some("scene3d image"),
        layout,
        entries: &[
            wgpu::BindGroupEntry {
                binding: 1,
                resource: wgpu::BindingResource::Sampler(sampler),
            },
            wgpu::BindGroupEntry {
                binding: 2,
                resource: wgpu::BindingResource::TextureView(view),
            },
        ],
    })
}

pub(crate) fn binds(images: &[&Image], mut made: impl FnMut(&Image) -> Bind) -> Vec<Bind> {
    let mut by_asset: BTreeMap<&str, Bind> = BTreeMap::new();
    images
        .iter()
        .map(|i| by_asset.entry(&i.asset).or_insert_with(|| made(i)).clone())
        .collect()
}

pub(crate) fn draw(enc: &mut wgpu::RenderBundleEncoder<'_>, binds: &[Bind]) {
    let mut start = 0u32;
    for run in binds.chunk_by(|a, b| a.1 == b.1) {
        let end = start + run.len() as u32;
        enc.set_bind_group(2, &run[0].0, &[]);
        enc.draw(0..6, start..end);
        start = end;
    }
}
