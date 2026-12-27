use std::collections::BTreeMap;

use deep_canvas_scene3d::scene::Shape;
use deep_gpu::counted::Wgpu;

use super::{Inst, I_LEFT_OUT, I_LIT_THROUGH, I_PASS};

pub(super) type Structures =
    BTreeMap<(Shape, bool), (wgpu::Blas, wgpu::BlasTriangleGeometrySizeDescriptor, bool)>;

pub(super) struct Placed {
    pub(super) shape: Shape,
    pub(super) transform: [f32; 12],
    pub(super) mask: u8,
    pub(super) inst: Inst,
}

impl Placed {
    pub(super) fn structure(&self) -> (Shape, bool) {
        (
            self.shape,
            self.inst.flags & (I_PASS | I_LIT_THROUGH | I_LEFT_OUT) == 0 && self.inst.slot == 0,
        )
    }
}

pub(super) fn top_structure(
    d: &Wgpu,
    built: &Structures,
    placed: &[Placed],
    first: usize,
) -> wgpu::Tlas {
    let mut tlas = deep_gpu::alloc::outside(|| {
        d.create_tlas(&wgpu::CreateTlasDescriptor {
            label: Some("scene3d path tlas"),
            max_instances: placed.len().max(1) as u32,
            flags: wgpu::AccelerationStructureFlags::PREFER_FAST_TRACE,
            update_mode: wgpu::AccelerationStructureUpdateMode::Build,
        })
    });
    for (k, p) in placed.iter().enumerate() {
        let (blas, ..) = &built[&p.structure()];
        let row = (first + k) as u32;
        tlas[k] = Some(wgpu::TlasInstance::new(blas, p.transform, row, p.mask));
    }
    tlas
}
