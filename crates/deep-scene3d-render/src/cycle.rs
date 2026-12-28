use deep_canvas_scene3d::cycle::Frames;
use deep_canvas_scene3d::scene::{Layer3, Scene, Solid};
use deep_gpu::device::Device;

use crate::cull::Culled;
use crate::SolidRecord;

const TURNS_AT: u64 = 16;

pub(crate) fn frames(device: &Device, frames: &Frames) -> wgpu::Buffer {
    let mixes = f32::from(u8::from(frames.mixes));
    let head = [frames.count as f32, frames.vertices() as f32, mixes, 0.0];
    let mut words: Vec<f32> = Vec::with_capacity(8 + frames.positions.len() * 8);
    words.extend(head);
    words.extend([0.0; 4]);
    for (p, n) in frames.positions.iter().zip(&frames.normals) {
        words.extend([p[0], p[1], p[2], 0.0, n[0], n[1], n[2], 0.0]);
    }
    (device.device).create_buffer_init(&wgpu::util::BufferInitDescriptor {
        label: Some("scene3d cycle frames"),
        contents: bytemuck::cast_slice(&words),
        usage: wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_DST,
    })
}

pub(crate) fn stamped(layer: &Layer3, s: &Solid, mut record: SolidRecord) -> SolidRecord {
    let cycle = layer.cycles.get(&s.batch);
    if let Some([phase, rate]) = cycle.and_then(|c| c.rows.get(s.row as usize)) {
        record.op[0] = phase.to_bits();
        record.op[1] = rate.to_bits();
    }
    record
}

pub(crate) fn turn(device: &Device, layer: &Layer3, batch: u32, cull: Option<&Culled>) {
    let frames = cull.and_then(|c| c.cycle.as_ref());
    let (Some(cycle), Some(frames)) = (layer.cycles.get(&batch), frames) else {
        return;
    };
    let whole = cycle.turns.floor();
    let turns = [whole as f32, (cycle.turns - whole) as f32, 0.0, 0.0];
    deep_gpu::alloc::outside(|| {
        (device.queue).write_buffer(frames, TURNS_AT, bytemuck::cast_slice(&turns))
    });
}

pub(crate) fn hash_turns(scene: &Scene, h: &mut impl std::hash::Hasher) {
    for cycle in scene.layers.iter().flat_map(|l| l.cycles.values()) {
        h.write_u64(cycle.turns.to_bits());
    }
}
