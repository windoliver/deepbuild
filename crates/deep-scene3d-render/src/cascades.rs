use std::collections::BTreeSet;

use deep_canvas_scene3d::scene::{Scene, Solid};
use deep_gpu::counted::CountedView as _;
use deep_gpu::device::Device;

use crate::{
    air, colored, cycle, local, shadow, shape_code, texture2d, volumes, FrameUniform, Renderer,
    CASCADE_PASS,
};

pub(super) struct Cascaded {
    pub(super) texture: Option<(wgpu::TextureView, Vec<wgpu::TextureView>)>,
    pub(super) frames: Vec<(wgpu::Buffer, wgpu::BindGroup)>,
    pub(super) keys: [Option<u64>; 4],
    pub(super) list: Vec<shadow::Cascade>,
    pub(super) stale: Vec<usize>,
    pub(super) fade: bool,
    pub(super) casters: Option<BTreeSet<String>>,
    pub(super) size: u32,
}

pub(super) fn cascade_stub(d: &deep_gpu::counted::Wgpu) -> wgpu::TextureView {
    texture2d(
        d,
        "scene3d cascade stub",
        [1, 1],
        shadow::FORMAT,
        wgpu::TextureUsages::TEXTURE_BINDING,
    )
    .counted_view(&wgpu::TextureViewDescriptor {
        dimension: Some(wgpu::TextureViewDimension::D2Array),
        ..Default::default()
    })
}

impl Renderer {
    pub(super) fn prepare_cascades(
        &mut self,
        device: &Device,
        scene: &Scene,
        frame: &FrameUniform,
        casters: &[shadow::Caster],
    ) {
        self.counts.cascades_drawn.clear();
        self.counts.cascade_splits.clear();
        let size = shadow::SIZE * self.shadow_scale.max(1);
        let colored_on = self.colored_on(device, scene);
        let froxels = (scene.sky.as_ref().and_then(|s| s.froxels))
            .map(|g| air::size(Some(volumes::layout(g).0)));
        let side = froxels.map_or(size, |f| size.max(f[0]).max(f[1]));
        let layers = shadow::cascade_layers(scene);
        if self.colored.ensure(device, colored_on, side, 1 + layers) {
            self.cascaded.keys = [None; 4];
            self.rebind_lights(device);
        }
        let c = &mut self.cascaded;
        c.list.clear();
        c.stale.clear();
        if c.size != size {
            c.size = size;
            c.texture = None;
            c.keys = [None; 4];
        }
        let Some(sun) = scene.sun.as_ref().filter(|_| scene.cascaded()) else {
            if c.texture.take().is_some() {
                c.keys = [None; 4];
                self.rebind_lights(device);
            }
            return;
        };
        let fits = |t: &Option<(_, Vec<_>)>| t.as_ref().is_some_and(|t| t.1.len() as u32 == layers);
        if !fits(&c.texture) {
            c.keys = [None; 4];
        }
        if !scene.camera.perspective {
            c.list = shadow::light_clip(scene, sun.toward, 0.0)
                .map(|clip| shadow::Cascade {
                    near: 0.0,
                    far: f64::MAX,
                    center: [0.0; 3],
                    radius: 1.0
                        / (clip[0] * clip[0] + clip[4] * clip[4] + clip[8] * clip[8]).sqrt(),
                    clip,
                    depth: 1.0
                        / (clip[2] * clip[2] + clip[6] * clip[6] + clip[10] * clip[10]).sqrt(),
                })
                .into_iter()
                .collect();
        } else {
            let angle = scene
                .lights
                .iter()
                .find(|l| l.id == sun.id)
                .map_or(0.53, |l| l.angle);
            let reach = scene
                .shadowing
                .soft
                .filter(|_| !self.planted.local.no_reach)
                .map(|s| shadow::Reach {
                    angle,
                    max_penumbra: s.max_penumbra,
                });
            let snap = !self.planted.local.unsnapped;
            let (toward, settings) = (sun.toward, &sun.cascades);
            c.list = match &self.planted_view {
                Some((camera, _)) if self.planted.inset_takes_view_cascades => {
                    let mut fitted = scene.clone();
                    fitted.camera = camera.clone();
                    shadow::cascades(&fitted, casters, toward, settings, size, reach, snap)
                }
                _ => shadow::cascades(scene, casters, toward, settings, size, reach, snap),
            };
        }
        c.fade = sun.cascades.fade;
        if let Some(first) = c.list.first() {
            self.counts.cascade_splits = std::iter::once(first.near)
                .chain(c.list.iter().map(|k| k.far))
                .collect();
        }
        let stale_plant = self.planted.cascade_cache_keeps_stale;
        let solid_count = scene.layers.iter().map(|l| l.solids.len()).sum::<usize>();
        let elements: Vec<&Solid> = scene
            .layers
            .iter()
            .flat_map(|l| &l.solids)
            .filter(|s| s.batch != 0 && s.cast_shadow)
            .collect();
        let sun_caster = scene
            .lights
            .iter()
            .find(|l| l.id == sun.id)
            .map_or(0, |l| l.caster_bit);
        for (i, cascade) in c.list.iter().enumerate() {
            use std::hash::{Hash, Hasher};
            let mut h = std::collections::hash_map::DefaultHasher::new();
            for v in sun.toward.iter().chain(&cascade.clip) {
                v.to_bits().hash(&mut h);
            }
            for s in &elements {
                s.id.hash(&mut h);
                shape_code(s.shape).hash(&mut h);
                for v in s.model.iter().flatten() {
                    v.to_bits().hash(&mut h);
                }
                local::hash_caster(s, &mut h);
                local::hash_time(s, self.planted.local, &mut h);
            }
            cycle::hash_turns(scene, &mut h);
            for (s, corners) in shadow::sun_casters(scene, casters) {
                let drawn = sun_caster == 0 || s.caster_sets & sun_caster != 0;
                if !drawn || !shadow::inside(&cascade.clip, corners) {
                    continue;
                }
                local::hash_caster(s, &mut h);
                local::hash_time(s, self.planted.local, &mut h);
                if !self.planted.colored.has("colored_key_omits_color") {
                    colored::hash_color(s, &mut h);
                }
            }
            for s in scene
                .layers
                .iter()
                .flat_map(|l| &l.solids)
                .filter(|s| s.cast_only)
            {
                s.id.hash(&mut h);
                shape_code(s.shape).hash(&mut h);
                for v in s.model.iter().flatten() {
                    v.to_bits().hash(&mut h);
                }
                s.mask.map(|m| (m.level, m.lower, m.pair)).hash(&mut h);
            }
            sun_caster.hash(&mut h);
            if !self.planted.cuts_color_only && !self.planted.local.ignores_cut {
                local::hash_cut(scene, &mut h);
            }
            let key = if stale_plant {
                solid_count as u64
            } else {
                h.finish()
            };
            let texel = 2.0 * cascade.radius / f64::from(size);
            self.counts.shadow_maps.push((key, texel, cascade.clip));
            if c.keys[i] != Some(key) {
                c.keys[i] = Some(key);
                c.stale.push(i);
            }
        }
        if c.stale.is_empty() {
            return;
        }
        if !fits(&c.texture) {
            let t = device.device.create_texture(&wgpu::TextureDescriptor {
                label: Some(CASCADE_PASS),
                size: wgpu::Extent3d {
                    width: size,
                    height: size,
                    depth_or_array_layers: layers,
                },
                mip_level_count: 1,
                sample_count: 1,
                dimension: wgpu::TextureDimension::D2,
                format: shadow::FORMAT,
                usage: wgpu::TextureUsages::RENDER_ATTACHMENT
                    | wgpu::TextureUsages::TEXTURE_BINDING
                    | wgpu::TextureUsages::COPY_SRC,
                view_formats: &[],
            });
            let array = t.counted_view(&wgpu::TextureViewDescriptor {
                dimension: Some(wgpu::TextureViewDimension::D2Array),
                ..Default::default()
            });
            let layers = (0..layers)
                .map(|z| {
                    t.counted_view(&wgpu::TextureViewDescriptor {
                        dimension: Some(wgpu::TextureViewDimension::D2),
                        base_array_layer: z,
                        array_layer_count: Some(1),
                        ..Default::default()
                    })
                })
                .collect();
            c.texture = Some((array, layers));
            self.rebind_lights(device);
        }
        let c = &self.cascaded;
        for &i in &c.stale {
            let m = c.list[i].clip;
            let mut f = *frame;
            for col in 0..4 {
                for r in 0..4 {
                    f.clip[col][r] = m[col * 4 + r] as f32;
                }
            }
            f.light[3] = self.shadow_mark;
            if self.planted.cascade_2_bias_doubled && i == 1 {
                let texel_depth = 2.0 * c.list[i].radius / f64::from(c.size) / c.list[i].depth;
                f.clip[3][2] -= (2.0 * (texel_depth + 7.0 / 65535.0)) as f32;
            }
            Self::cut_casts(&self.planted, scene, &mut f);
            deep_gpu::alloc::outside(|| {
                device
                    .queue
                    .write_buffer(&c.frames[i].0, 0, bytemuck::bytes_of(&f))
            });
        }
        self.counts.cascades_drawn = c.stale.iter().map(|&i| i as u32).collect();
        self.cascaded.casters = (sun_caster != 0).then(|| {
            scene
                .layers
                .iter()
                .flat_map(|l| &l.solids)
                .filter(|s| s.caster_sets & sun_caster != 0)
                .map(|s| s.id.clone())
                .collect()
        });
    }
}
