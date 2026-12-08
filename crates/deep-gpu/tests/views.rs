use deep_gpu::counted::CountedView as _;
use deep_gpu::device::{Backend, Gpu};

#[test]
fn each_view_of_a_kept_texture_counts_one_and_makes_no_texture() {
    let gpu = Gpu::open(Backend::Noop).expect("the noop backend gives a device");
    let device = gpu.device();
    let kept = device.device.create_texture(&wgpu::TextureDescriptor {
        label: Some("kept"),
        size: wgpu::Extent3d {
            width: 4,
            height: 4,
            depth_or_array_layers: 1,
        },
        mip_level_count: 1,
        sample_count: 1,
        dimension: wgpu::TextureDimension::D2,
        format: wgpu::TextureFormat::Rgba8Unorm,
        usage: wgpu::TextureUsages::TEXTURE_BINDING,
        view_formats: &[],
    });
    for frame in 0..3 {
        let before = device.device.counts().read();
        let _view = kept.counted_view(&Default::default());
        let made = device.device.counts().read().since(before);
        assert_eq!(
            (made.textures, made.texture_views),
            (0, 1),
            "frame {frame}: one view, no texture"
        );
    }
}
