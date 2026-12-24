use bytemuck::Zeroable;
use deep_canvas_scene3d::light::LightKind;
use deep_canvas_scene3d::scene::Scene;
use deep_canvas_scene3d::sky::{Curve, Fog};
use deep_gpu::device::Device;

use crate::{air, ao, backdrop, env, v4, water, EnvUniform, Renderer};

pub(crate) struct EnvState {
    pub(crate) prefilter: env::Prefilter,
    pub(crate) buffer: wgpu::Buffer,
    pub(crate) sampler: wgpu::Sampler,
    pub(crate) compare: wgpu::Sampler,
    pub(crate) cube: Option<env::Cube>,
    pub(crate) to: Option<env::Cube>,
    pub(crate) bg: [Option<env::Cube>; 2],
    pub(crate) pair: Option<wgpu::TextureView>,
    pub(crate) pair_stub: wgpu::TextureView,
    pub(crate) air: air::Air,
}

#[derive(Clone, Copy, Default)]
pub(crate) struct Shown {
    pub(crate) fields: [[f32; 4]; 5],
    pub(crate) from: [f32; 4],
    pub(crate) on: [f32; 4],
}

impl Shown {
    fn of(u: &EnvUniform, scene: &Scene) -> Self {
        let [x, y, z, _] = u.eye;
        let [shows, blur, height, reach] = u.bg;
        let mip = if blur > 0.0 {
            (blur * u.k[1]).floor()
        } else {
            -1.0
        };
        let [mip, height, reach] = if shows == 1.0 {
            [mip, height, reach]
        } else {
            [-1.0, 0.0, 0.0]
        };
        if let Some((sky, _)) = backdrop::video_frame(scene) {
            let intensity = sky.environment.as_ref().map_or(1.0, |e| e.intensity);
            return Self {
                from: [0.0, 0.0, 0.0, 2.0],
                on: [
                    -1.0,
                    0.0,
                    0.0,
                    (intensity * sky.background_intensity) as f32,
                ],
                ..Self::default()
            };
        }
        Self {
            fields: [u.top, u.low, u.moon, u.sun, u.sun_color],
            from: [x, y, z, f32::from(u8::from(shows > 0.0))],
            on: [mip, height, reach, u.range[2]],
        }
    }

    pub(crate) fn lit() -> Self {
        Self {
            from: [0.0, 0.0, 0.0, 1.0],
            on: [-1.0, 0.0, 0.0, 1.0],
            ..Self::default()
        }
    }
}

impl Renderer {
    pub(crate) fn prepare_env(&mut self, device: &Device, scene: &Scene, camera: &[f64; 16]) {
        let mut u = EnvUniform::zeroed();
        u.moon[3] = 2.0;
        let video = backdrop::planted_source(self.planted.video_background_prefiltered, scene);
        let fast_always = self.planted.prefilter_fast_always;
        let wanted = scene.sky.as_ref().and_then(|s| {
            let e = s.environment.as_ref()?;
            let fast = e.moving || fast_always;
            let key = video.map_or_else(|| env::key(s, &e.from, e.size), |v| v.0)
                ^ u64::from(fast).wrapping_mul(0x9e37_79b9_7f4a_7c15);
            Some((key, e, fast))
        });
        let inv = ao::invert(camera);
        let mut rebuilt = self.env.air.prepare(
            device,
            scene.sky.as_ref(),
            (&inv, scene.camera.eye),
            self.planted.atmosphere_tables_every_frame,
            self.profiler.is_some(),
            self.froxel_region.map(|r| r.0),
        );
        if let Some(ms) = self.env.air.ms {
            self.counts.apart_ms.insert(crate::air::TIMED.into(), ms);
        }
        let mut built = false;
        let mut paired = false;
        let builds_before = self.env.prefilter.builds;
        let mut backgrounds = 0;
        let blended = self.planted.colored.has("mix_prefilter_blended_each_frame");
        match wanted {
            None => {
                rebuilt |= self.env.cube.take().is_some() | self.env.to.take().is_some();
                for slot in &mut self.env.bg {
                    paired |= slot.take().is_some();
                }
            }
            Some((key, e, fast)) => {
                let sky = scene.sky.as_ref().expect("an environment is a sky's");
                let partial = self.planted.prefilter_over_frames;
                let behind = self.env.cube.as_ref().is_some_and(|c| c.filled < c.mips);
                if let Some((to, by)) = e.mix.as_ref().filter(|_| blended) {
                    let mut source = env::source(sky, &e.from);
                    let other = env::source(sky, to);
                    if other.size == source.size {
                        for (a, b) in source.rgb.iter_mut().zip(&other.rgb) {
                            for k in 0..3 {
                                a[k] += (b[k] - a[k]) * *by as f32;
                            }
                        }
                    }
                    self.env.cube = Some(
                        self.env
                            .prefilter
                            .build(device, key, &source, e.size, None, None, fast),
                    );
                    rebuilt = true;
                    built = true;
                } else if self.env.cube.as_ref().map(|c| c.key) != Some(key) || (partial && behind)
                {
                    let source = match (&e.from, &sky.atmosphere, video) {
                        (deep_canvas_scene3d::sky::Source::Sky, Some(a), None) => {
                            env::air(self.env.air.cpu_tables(a), sky.air_sun.as_ref())
                        }
                        _ => (video.map(|v| backdrop::equirect(v.1)))
                            .unwrap_or_else(|| env::source(sky, &e.from)),
                    };
                    let filled = match (&self.env.cube, partial) {
                        (Some(c), true) if c.key == key => Some(c.filled + 1),
                        (_, true) => Some(1),
                        _ => None,
                    };
                    self.env.cube = Some(
                        self.env
                            .prefilter
                            .build(device, key, &source, e.size, filled, None, fast),
                    );
                    rebuilt = true;
                    built = true;
                }
                let to_key = e
                    .mix
                    .as_ref()
                    .filter(|_| !blended)
                    .map(|(to, _)| env::key(sky, to, e.size));
                if self.env.to.as_ref().map(|c| c.key) != to_key {
                    self.env.to = e.mix.as_ref().zip(to_key).map(|((to, _), k)| {
                        let source = env::source(sky, to);
                        self.env
                            .prefilter
                            .build(device, k, &source, e.size, None, None, fast)
                    });
                    rebuilt = true;
                }
                let blur = sky.background_blur as f32;
                let bg_keys = [Some(key), to_key].map(|k| {
                    k.filter(|_| blur > 0.0)
                        .map(|k| k ^ u64::from(blur.to_bits()).wrapping_mul(0x9e37_79b9_7f4a_7c15))
                });
                let froms = [Some(&e.from), e.mix.as_ref().map(|(to, _)| to)];
                for ((slot, k), from) in self.env.bg.iter_mut().zip(bg_keys).zip(froms) {
                    if slot.as_ref().map(|c| c.key) != k {
                        *slot = k.zip(from).map(|(k, from)| {
                            let source = env::source(sky, from);
                            self.env.prefilter.build(
                                device,
                                k,
                                &source,
                                e.size,
                                None,
                                Some(blur),
                                fast,
                            )
                        });
                        paired = true;
                        backgrounds += 1;
                    }
                }
                let cube = self.env.cube.as_ref().expect("built above");
                u.sh = cube.sh;
                if let Some(to) = &self.env.to {
                    u.sh_to = to.sh;
                    u.m[0] = e.mix.as_ref().map_or(0.0, |m| m.1) as f32;
                }
                let last = (cube.mips - 1) as f32;
                u.k = [
                    1.0,
                    last,
                    e.intensity as f32,
                    e.rotation.to_radians() as f32,
                ];
                u.bg[1] = blur;
            }
        }
        if rebuilt || paired {
            let e = &self.env;
            let k = e
                .cube
                .as_ref()
                .map_or(0, |c| (u.bg[1] * (c.mips - 1) as f32) as u32);
            self.env.pair = env::Prefilter::layered(
                device,
                [
                    (e.cube.as_ref(), 0),
                    (e.to.as_ref(), 0),
                    (e.bg[0].as_ref(), k),
                    (e.bg[1].as_ref(), k),
                ],
            );
        }
        if rebuilt || paired {
            self.rebind_lights(device);
        }
        self.counts.env_builds = self.env.prefilter.builds;
        self.counts.env_prefilters = self.env.prefilter.builds - builds_before + backgrounds;
        self.counts.environment = (self.env.cube.as_ref()).map(|c| (c.key, c.fast, built, c.hash));
        self.counts.air = self.env.air.report;
        self.counts.air_sun = (scene.sky.as_ref())
            .and_then(|k| k.air_sun.as_ref())
            .map(|s| {
                (
                    s.id.clone(),
                    s.tint,
                    [0, 1, 2].map(|c| s.light[c] * s.tint[c]),
                )
            });
        if let Some(sky) = &scene.sky {
            for c in 0..4 {
                for r in 0..4 {
                    u.inv[c][r] = inv[c * 4 + r] as f32;
                }
            }
            let cam = &scene.camera;
            u.eye = v4(cam.eye, if cam.perspective { 1.0 } else { 0.0 });
            u.top = v4(sky.top, sky.stars);
            u.low = v4(sky.low, 1.0);
            if let Some([az, el, radius]) = sky.moon {
                u.moon = v4(env::direction(az, el), radius.to_radians().cos());
            }
            let (h_top, h_density) = sky.fog_height.unwrap_or((0.0, 0.0));
            let (curve, near, far) = match sky.fog_curve {
                Curve::Exp => (0.0, 0.0, 0.0),
                Curve::Exp2 => (1.0, 0.0, 0.0),
                Curve::Linear { near, far } => (2.0, near, far),
            };
            u.fog = [
                sky.fog_density as f32,
                curve,
                h_top as f32,
                h_density as f32,
            ];
            u.range = [
                near as f32,
                far as f32,
                sky.background_intensity as f32,
                0.0,
            ];
            u.fog_color = match sky.fog {
                Fog::Color(c) => v4(c, 0.0),
                Fog::Background => [0.0, 0.0, 0.0, 1.0],
            };
            u.bg[0] = if sky.shows_environment() { 1.0 } else { 0.0 };
            if let Some((h, r)) = sky.background_ground {
                u.bg[2] = h as f32;
                u.bg[3] = r as f32;
            }
            u.sun[3] = 2.0;
            if let (Some(a), Some(s)) = (&sky.atmosphere, &sky.air_sun) {
                u.bg[0] = 2.0;
                u.air = [
                    air::Air::forward_azimuth(&inv, scene.camera.eye) as f32,
                    deep_canvas_scene3d::atmosphere::AERIAL_FAR as f32,
                    1.0,
                    0.0,
                ];
                u.air_light = v4(s.light, 0.0);
                if a.sun_disk {
                    let radius = (s.angle.max(0.01) / 2.0).to_radians();
                    let omega = std::f64::consts::TAU * (1.0 - radius.cos());
                    u.sun = v4(s.toward, radius.cos());
                    u.sun_color = v4([0, 1, 2].map(|k| s.light[k] * s.tint[k] / omega), 0.0);
                }
            } else if let Some(l) = sky.sun.as_ref().and_then(|id| {
                scene
                    .lights
                    .iter()
                    .find(|l| &l.id == id && l.kind == LightKind::Sun)
            }) {
                let radius = (0.53f64 / 2.0).to_radians();
                let omega = std::f64::consts::TAU * (1.0 - radius.cos());
                u.sun = v4([-l.dir[0], -l.dir[1], -l.dir[2]], radius.cos());
                u.sun_color = v4(l.color.map(|c| c * l.intensity / omega), 0.0);
            }
        }
        if let (Some((_, cols)), Some(g)) = (self.froxel_region, scene.fog_grid()) {
            u.froxel = [
                g.froxels.cells[0] as f32,
                g.froxels.cells[1] as f32,
                g.froxels.slices as f32,
                g.froxels.range as f32,
            ];
            u.froxel_span = [
                g.from as f32,
                g.even as f32,
                g.growth as f32,
                f32::from(u8::from(g.holds_sky)),
            ];
            u.froxel_at = [
                cols as f32,
                air::ATLAS[1] as f32,
                self.planted.volumes.lookup(),
                1.0,
            ];
        }
        self.paths.shown = Shown::of(&u, scene);
        if let Some(under) = water::under(scene, self.planted.water) {
            [u.eye, u.under, u.under_color] = under;
        }
        deep_gpu::alloc::outside(|| {
            device
                .queue
                .write_changed(&self.env.buffer, &self.written.env, bytemuck::bytes_of(&u))
        });
    }
}
