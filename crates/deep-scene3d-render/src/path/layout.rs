use deep_gpu::counted::Wgpu;

use super::PASS;
use crate::buffer_entry;

pub(super) const OWN_BUFFERS: usize = 16;

pub(super) fn group_layout(d: &Wgpu, catchers: bool) -> wgpu::BindGroupLayout {
    let stage = wgpu::ShaderStages::COMPUTE;
    let buffer = |binding, ty| buffer_entry(binding, stage, ty);
    let read = wgpu::BufferBindingType::Storage { read_only: true };
    let write = wgpu::BufferBindingType::Storage { read_only: false };
    let uniform = wgpu::BufferBindingType::Uniform;
    let structure = |binding| wgpu::BindGroupLayoutEntry {
        binding,
        visibility: stage,
        ty: wgpu::BindingType::AccelerationStructure {
            vertex_return: false,
        },
        count: None,
    };
    let mut entries = vec![
        buffer(0, uniform),
        structure(1),
        buffer(2, read),
        buffer(3, read),
        buffer(4, read),
        buffer(5, read),
        buffer(6, read),
        buffer(7, read),
        buffer(8, write),
        buffer(9, write),
        wgpu::BindGroupLayoutEntry {
            binding: 10,
            visibility: stage,
            ty: wgpu::BindingType::Texture {
                sample_type: wgpu::TextureSampleType::Float { filterable: true },
                view_dimension: wgpu::TextureViewDimension::CubeArray,
                multisampled: false,
            },
            count: None,
        },
        wgpu::BindGroupLayoutEntry {
            binding: 11,
            visibility: stage,
            ty: wgpu::BindingType::Sampler(wgpu::SamplerBindingType::Filtering),
            count: None,
        },
        buffer(12, write),
        buffer(13, uniform),
        buffer(14, write),
        buffer(15, read),
        buffer(16, write),
        buffer(17, read),
        wgpu::BindGroupLayoutEntry {
            binding: 18,
            visibility: stage,
            ty: wgpu::BindingType::Texture {
                sample_type: wgpu::TextureSampleType::Float { filterable: false },
                view_dimension: wgpu::TextureViewDimension::D2,
                multisampled: false,
            },
            count: None,
        },
    ];
    if catchers {
        entries.extend([structure(19), buffer(20, write)]);
    }
    d.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
        label: Some(PASS),
        entries: &entries,
    })
}
