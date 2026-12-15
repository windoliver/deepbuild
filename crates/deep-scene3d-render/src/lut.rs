use deep_canvas_marks::color_transform::{Table, Transform};
use deep_gpu::device::Device;

use crate::Renderer;

pub(crate) struct Lut {
    pub(crate) asset: Option<String>,
    pub(crate) buffer: wgpu::Buffer,
}

pub(crate) struct Fields {
    pub(crate) size: u32,
    pub(crate) kind: u32,
    pub(crate) lo: [f32; 4],
    pub(crate) hi: [f32; 4],
}

pub(crate) fn fields(t: Option<&Transform>) -> Fields {
    let Some(t) = t else {
        return Fields {
            size: 0,
            kind: 0,
            lo: [0.0; 4],
            hi: [1.0; 4],
        };
    };
    let [lo, hi] = t.pin.domain;
    let (size, kind) = match &t.table {
        Table::Cube { size, .. } => (*size as u32, 1),
        Table::MatrixCurve { .. } => (0, 2),
    };
    Fields {
        size,
        kind,
        lo: crate::rgb4(lo),
        hi: crate::rgb4(hi),
    }
}

fn rows(t: Option<&Transform>) -> Vec<[f32; 4]> {
    let pad = |r: &[f32; 3]| [r[0], r[1], r[2], 0.0];
    match t.map(|t| &t.table) {
        None => vec![[0.0; 4]],
        Some(Table::Cube { rows, .. }) => rows.iter().map(pad).collect(),
        Some(Table::MatrixCurve { matrix, power }) => {
            matrix.iter().chain([power]).map(pad).collect()
        }
    }
}

impl Lut {
    pub(crate) fn new(d: &deep_gpu::counted::Wgpu, t: Option<&Transform>) -> Lut {
        let buffer = d.create_buffer_init(&wgpu::util::BufferInitDescriptor {
            label: Some("scene3d color transform"),
            contents: bytemuck::cast_slice(&rows(t)),
            usage: wgpu::BufferUsages::STORAGE,
        });
        Lut {
            asset: t.map(|t| t.pin.asset.clone()),
            buffer,
        }
    }

    pub(crate) fn holds(&self, t: Option<&Transform>) -> bool {
        self.asset.as_deref() == t.map(|t| t.pin.asset.as_str())
    }
}

pub(crate) fn entry() -> wgpu::BindGroupLayoutEntry {
    crate::buffer_entry::buffer_entry(
        5,
        wgpu::ShaderStages::FRAGMENT,
        wgpu::BufferBindingType::Storage { read_only: true },
    )
}

pub(crate) fn group(
    d: &deep_gpu::counted::Wgpu,
    label: &str,
    layout: &wgpu::BindGroupLayout,
    resources: &[(u32, wgpu::BindingResource<'_>)],
) -> wgpu::BindGroup {
    let entries: Vec<wgpu::BindGroupEntry<'_>> = resources
        .iter()
        .map(|(binding, resource)| wgpu::BindGroupEntry {
            binding: *binding,
            resource: resource.clone(),
        })
        .collect();
    d.create_bind_group(&wgpu::BindGroupDescriptor {
        label: Some(label),
        layout,
        entries: &entries,
    })
}

impl Renderer {
    /// The output pass's bind group: `linear` and the tone uniform.
    pub(crate) fn output_bind(
        &self,
        d: &deep_gpu::counted::Wgpu,
        linear: &wgpu::TextureView,
    ) -> wgpu::BindGroup {
        group(
            d,
            "scene3d output",
            &self.output_layout,
            &[
                (0, wgpu::BindingResource::TextureView(linear)),
                (1, self.tone_buffer.as_entire_binding()),
                (2, wgpu::BindingResource::TextureView(&self.covered.1)),
                (5, self.lut.buffer.as_entire_binding()),
            ],
        )
    }

    pub(crate) fn pin_lut(&mut self, device: &Device, transform: Option<&Transform>) {
        if self.lut.holds(transform) {
            return;
        }
        self.lut = Lut::new(&device.device, transform);
        self.post_bind = None;
        self.toned_bind = None;
        if let Some(t) = &self.targets {
            let bind = self.output_bind(&device.device, &t.linear_view);
            self.targets.as_mut().expect("checked above").output_bind = bind;
        }
    }
}
