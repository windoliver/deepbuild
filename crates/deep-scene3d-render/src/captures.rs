use std::collections::{BTreeMap, BTreeSet};
use std::hash::{Hash, Hasher};

use bytemuck::{Pod, Zeroable};
use deep_canvas_scene3d::light::LightKind;
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::probe::{self, Probe, ProbeKind, ProbeShape, Reflection};
use deep_canvas_scene3d::scene::{Scene, Solid};
use deep_canvas_scene3d::volume::Kind;
use deep_gpu::counted::CountedView as _;
use deep_gpu::degradations::Pipelined as _;
use deep_gpu::device::Device;

use crate::{env, Renderer, OUTPUT_PASS};

type Faces = Vec<(Vec<[f32; 3]>, [u32; 2])>;

pub const MOST: usize = 8;
pub const PASS: &str = "scene3d probe capture";
pub const TIMED: &str = "scene3d.probe_capture";
const PARALLAX_ON: &str = "const PROBE_PARALLAX: bool = true;";
const POINTS: &str = include_str!("probe_points.wgsl");

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Planted {
    pub influence_only: bool,
    pub omits_lights: bool,
    pub ignores_far: bool,
    pub parallax_none: bool,
}

pub(crate) fn planted_source(source: String, planted: Planted) -> String {
    if planted.parallax_none {
        source.replace(PARALLAX_ON, "const PROBE_PARALLAX: bool = false;")
    } else {
        source
    }
}

deep_gpu::paired! { reflect_probe: "reflect_probes.wgsl", ReflectProbe;
#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
struct Item {
    center: [f32; 4],
    half: [f32; 4],
    info: [f32; 4],
    times: [f32; 4],
}
}

deep_gpu::paired! { reflect_probes: "reflect_probes.wgsl", ReflectProbes;
#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
struct Uniform {
    count: [u32; 4],
    items: [Item; MOST],
}
}

#[derive(Clone, Debug, PartialEq)]
pub struct Row {
    pub id: String,
    pub key: u64,
    pub captured: bool,
    pub pixel_hash: Option<String>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Point {
    pub weights: Vec<(String, f64)>,
    pub environment: f64,
    pub lookup: Vec<(String, [f64; 3])>,
}

struct Kept {
    key: u64,
    cube: env::Cube,
    pixel_hash: String,
}

struct Capturer {
    view: Box<Renderer>,
    prefilter: env::Prefilter,
    slot: wgpu::TextureView,
    kept: BTreeMap<(String, usize), Kept>,
    packed: Vec<((String, usize), u64)>,
    points: Option<wgpu::ComputePipeline>,
    timer: Option<crate::module::Profiler>,
}

pub struct Reflections {
    pub(crate) view: wgpu::TextureView,
    pub(crate) buffer: wgpu::Buffer,
    capturer: Option<Box<Capturer>>,
    rows: Vec<Row>,
    order: Vec<String>,
    held: Vec<u8>,
}

fn cube_array(d: &deep_gpu::counted::Wgpu, side: u32, mips: u32, layers: u32) -> wgpu::Texture {
    d.create_texture(&wgpu::TextureDescriptor {
        label: Some(PASS),
        size: wgpu::Extent3d {
            width: side,
            height: side,
            depth_or_array_layers: layers,
        },
        mip_level_count: mips,
        sample_count: 1,
        dimension: wgpu::TextureDimension::D2,
        format: env::FORMAT,
        usage: wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::COPY_DST,
        view_formats: &[],
    })
}

fn array_view(t: &wgpu::Texture) -> wgpu::TextureView {
    t.counted_view(&wgpu::TextureViewDescriptor {
        dimension: Some(wgpu::TextureViewDimension::CubeArray),
        ..Default::default()
    })
}

impl Reflections {
    pub(crate) fn free_targets(&mut self, device: &Device) {
        if let Some(capturer) = &mut self.capturer {
            capturer.view.free_targets(device);
        }
    }

    pub fn new(d: &deep_gpu::counted::Wgpu) -> Reflections {
        Reflections {
            view: array_view(&cube_array(d, 1, 1, 6)),
            buffer: d.create_buffer(&wgpu::BufferDescriptor {
                label: Some(PASS),
                size: std::mem::size_of::<Uniform>() as u64,
                usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
                mapped_at_creation: false,
            }),
            capturer: None,
            rows: Vec::new(),
            order: Vec::new(),
            held: Vec::new(),
        }
    }

    pub fn rows(&self) -> &[Row] {
        &self.rows
    }
}

fn hash_seen(s: &Solid, h: &mut impl Hasher) {
    crate::local::hash_caster(s, h);
    s.color.hash(h);
    format!("{:?}", s.material).hash(h);
    for v in s.emission.iter().chain([&s.alpha]) {
        v.to_bits().hash(h);
    }
    s.maps.as_ref().map(|m| m.key.clone()).hash(h);
    if let Some(m) = &s.mesh {
        for p in &m.positions {
            for v in p {
                v.to_bits().hash(h);
            }
        }
        m.indices.hash(h);
    }
}

fn key(
    scene: &Scene,
    p: &Probe,
    r: &Reflection,
    seen: &[&Solid],
    side: u32,
    planted: Planted,
) -> u64 {
    let mut h = std::collections::hash_map::DefaultHasher::new();
    for v in p.pos.iter().chain([&r.far]) {
        v.to_bits().hash(&mut h);
    }
    (r.resolution, side, r.shadows, &r.include).hash(&mut h);
    let mut reached = Vec::new();
    for s in seen {
        let b = probe::world_box(s);
        if planted.influence_only && !probe::inside_influence(p, b) {
            continue;
        }
        hash_seen(s, &mut h);
        reached.push(b);
    }
    if !planted.omits_lights {
        let lights_media = scene.media.drawn && !scene.media.items.is_empty();
        for l in &scene.lights {
            let reaches = l.kind == LightKind::Sun
                || lights_media
                || reached.iter().any(|b| probe::within(*b, l.pos, l.range));
            if reaches {
                format!("{l:?}").hash(&mut h);
                crate::local::pages(scene, l).hash(&mut h);
            }
        }
        format!("{:?}", scene.sun).hash(&mut h);
    }
    scene.media.drawn.hash(&mut h);
    for v in &scene.media.items {
        let mut v = v.clone();
        let grid = match &mut v.kind {
            Kind::Data(d) => d.values.take(),
            Kind::Smoke(s) => s.values.take(),
            Kind::Sparse(_, b) => {
                (b.slots, b.halves) = (Default::default(), Default::default());
                None
            }
            Kind::Fog(_) | Kind::Cloud(_) => None,
        };
        grid.map(|g| g.sha.clone()).hash(&mut h);
        format!("{v:?}").hash(&mut h);
    }
    if let Some(sky) = &scene.sky {
        let mut bare = sky.clone();
        let environment = bare.environment.take();
        format!("{bare:?}").hash(&mut h);
        if let Some(e) = environment {
            env::key(sky, &e.from, e.size).hash(&mut h);
            for v in [e.intensity, e.rotation] {
                v.to_bits().hash(&mut h);
            }
        }
    }
    h.finish()
}

fn texel(face: &(Vec<[f32; 3]>, [u32; 2]), x: i64, y: i64) -> [f32; 3] {
    let (rgb, [w, hgt]) = face;
    let x = x.clamp(0, i64::from(*w) - 1) as usize;
    let y = y.clamp(0, i64::from(*hgt) - 1) as usize;
    rgb[y * *w as usize + x]
}

fn sample(faces: &[(Vec<[f32; 3]>, [u32; 2])], d: [f64; 3]) -> [f64; 3] {
    let a = d.map(f64::abs);
    let f = if a[0] >= a[1] && a[0] >= a[2] {
        usize::from(d[0] < 0.0)
    } else if a[1] >= a[2] {
        2 + usize::from(d[1] < 0.0)
    } else {
        4 + usize::from(d[2] < 0.0)
    };
    let (forward, up) = probe::FACES[f];
    let right = probe::right_of(forward, up);
    let dot = |u: [f64; 3]| u[0] * d[0] + u[1] * d[1] + u[2] * d[2];
    let depth = dot(forward);
    let (sx, sy) = (dot(right) / depth, dot(up) / depth);
    let face = &faces[f];
    let [w, hgt] = face.1.map(f64::from);
    let px = (sx * 0.5 + 0.5) * w - 0.5;
    let py = (0.5 - sy * 0.5) * hgt - 0.5;
    let (x0, y0) = (px.floor(), py.floor());
    let (fx, fy) = ((px - x0) as f32, (py - y0) as f32);
    let (x0, y0) = (x0 as i64, y0 as i64);
    let mut out = [0.0; 3];
    for (dx, dy, wgt) in [
        (0, 0, (1.0 - fx) * (1.0 - fy)),
        (1, 0, fx * (1.0 - fy)),
        (0, 1, (1.0 - fx) * fy),
        (1, 1, fx * fy),
    ] {
        let c = texel(face, x0 + dx, y0 + dy);
        for k in 0..3 {
            out[k] += f64::from(c[k] * wgt);
        }
    }
    out
}

fn read_cube(device: &Device, texture: &wgpu::Texture, side: u32, mips: u32) -> Option<Vec<u8>> {
    let mut out = Vec::new();
    for m in 0..mips {
        let s = (side >> m).max(1);
        let row = s * 8;
        let padded =
            row.div_ceil(wgpu::COPY_BYTES_PER_ROW_ALIGNMENT) * wgpu::COPY_BYTES_PER_ROW_ALIGNMENT;
        let bytes = u64::from(padded) * u64::from(s) * 6;
        let data = crate::read_back(device, PASS, bytes, |encoder, staging| {
            encoder.copy_texture_to_buffer(
                wgpu::TexelCopyTextureInfo {
                    texture,
                    mip_level: m,
                    origin: wgpu::Origin3d::ZERO,
                    aspect: wgpu::TextureAspect::All,
                },
                wgpu::TexelCopyBufferInfo {
                    buffer: staging,
                    layout: wgpu::TexelCopyBufferLayout {
                        offset: 0,
                        bytes_per_row: Some(padded),
                        rows_per_image: Some(s),
                    },
                },
                wgpu::Extent3d {
                    width: s,
                    height: s,
                    depth_or_array_layers: 6,
                },
            );
        })?;
        for y in 0..(s * 6) as usize {
            let start = y * padded as usize;
            out.extend_from_slice(&data[start..start + row as usize]);
        }
    }
    Some(out)
}

impl Capturer {
    fn new(device: &Device, planted: crate::Planted) -> Capturer {
        let slot = crate::texture2d(
            &device.device,
            PASS,
            [1, 1],
            wgpu::TextureFormat::Bgra8UnormSrgb,
            wgpu::TextureUsages::RENDER_ATTACHMENT,
        )
        .counted_view(&Default::default());
        Capturer {
            view: Renderer::view_of(device, planted),
            prefilter: env::Prefilter::new(&device.device),
            slot,
            kept: BTreeMap::new(),
            packed: Vec::new(),
            points: None,
            timer: None,
        }
    }
}

impl Renderer {
    #[allow(clippy::too_many_arguments)]
    fn capture_faces(
        &mut self,
        c: &mut Capturer,
        device: &Device,
        scene: &Scene,
        p: &Probe,
        r: &Reflection,
        drawn: &BTreeSet<String>,
        look: &Look3,
    ) -> Option<Faces> {
        let mut faces = Vec::with_capacity(6);
        for f in 0..6 {
            let face = probe::face(scene, p, r, drawn, f);
            self.lend(&mut c.view);
            c.view.prepare(device, &face, look);
            let jobs = c.view.jobs(device, &c.slot, None, None);
            self.lend(&mut c.view);
            let mut encoder = device.device.create_command_encoder(&Default::default());
            for (_, job) in jobs.into_iter().take_while(|(name, _)| name != OUTPUT_PASS) {
                job(&mut encoder);
            }
            device.queue.submit([encoder.finish()]);
            let (texture, _) = c.view.linear()?;
            let size = [texture.width(), texture.height()];
            let bytes = crate::read_texture(device, texture, size, 8)?;
            let rgb = bytes
                .as_chunks::<8>()
                .0
                .iter()
                .map(|t| {
                    [0, 1, 2]
                        .map(|k| crate::f16_to_f32(u16::from_le_bytes([t[2 * k], t[2 * k + 1]])))
                })
                .collect();
            faces.push((rgb, size));
        }
        Some(faces)
    }

    #[allow(clippy::too_many_arguments)]
    fn capture(
        &mut self,
        c: &mut Capturer,
        device: &Device,
        scene: &Scene,
        p: &Probe,
        drawn: &BTreeSet<String>,
        look: &Look3,
        (key, side): (u64, u32),
    ) -> Option<Kept> {
        let r = p.reflection.as_ref()?;
        if self.profiler.is_some() && c.timer.is_none() {
            c.timer = wgpu_profiler::GpuProfiler::new(&device.device, Default::default())
                .ok()
                .map(|t| std::sync::Arc::new(std::sync::Mutex::new(t)));
        }
        c.view.profiler = self.profiler.as_ref().and(c.timer.clone());
        let faces = self.capture_faces(c, device, scene, p, r, drawn, look);
        if let Some(ms) = c
            .view
            .profiler
            .take()
            .and_then(|t| crate::module::busy_ms(device, &t, PASS))
        {
            let key = format!("{TIMED}.{}", p.id);
            *self.counts.apart_ms.entry(key).or_insert(0.0) += ms;
        }
        let faces = faces?;
        let source = env::Equirect::from_fn([2 * side, side], |d| sample(&faces, d));
        let cube = c
            .prefilter
            .build(device, key, &source, side, None, None, false);
        let bytes = read_cube(device, cube.view.texture(), side, cube.mips)?;
        let pixel_hash = deep_canvas::canon::sha256_hex(&bytes);
        Some(Kept {
            key,
            cube,
            pixel_hash,
        })
    }

    pub(crate) fn prepare_captures(&mut self, device: &Device, scene: &Scene, look: &Look3) {
        let wanted: Vec<&Probe> = scene
            .probes
            .iter()
            .filter(|p| p.kind == ProbeKind::Reflection && p.reflection.is_some())
            .take(MOST)
            .collect();
        if self.lent || wanted.is_empty() {
            self.reflections.rows.clear();
            if self.reflections.capturer.take().is_some() || !self.reflections.order.is_empty() {
                self.reflections.order.clear();
                self.reflections.view = array_view(&cube_array(&device.device, 1, 1, 6));
                self.write_probes(device, &[]);
                self.rebind_lights(device);
            }
            return;
        }
        let planted = self.planted.captures;
        let mut c = self
            .reflections
            .capturer
            .take()
            .unwrap_or_else(|| Box::new(Capturer::new(device, self.planted)));
        let side = wanted
            .iter()
            .filter_map(|p| p.reflection.as_ref().map(|r| r.resolution))
            .max()
            .unwrap_or(128);
        let mut rows = Vec::new();
        let mut ready: BTreeSet<&str> = BTreeSet::new();
        for p in &wanted {
            let mut keys = Vec::with_capacity(p.times.len().max(1));
            let mut captured = false;
            for i in 0..p.times.len().max(1) {
                let src: &Scene = p.at_times.get(i).map_or(scene, |s| &**s);
                let q = src.probes.iter().find(|x| x.id == p.id).unwrap_or(p);
                let Some(r) = q.reflection.as_ref().or(p.reflection.as_ref()) else {
                    continue;
                };
                let seen = probe::capture_set(src, q, r, !planted.ignores_far);
                let key = key(src, q, r, &seen, side, planted);
                let at = (p.id.clone(), i);
                if c.kept.get(&at).is_none_or(|k| k.key != key) {
                    let drawn: BTreeSet<String> = seen.iter().map(|s| s.id.clone()).collect();
                    if let Some(kept) =
                        self.capture(&mut c, device, src, q, &drawn, look, (key, side))
                    {
                        c.kept.insert(at, kept);
                        captured = true;
                    }
                }
                keys.push(key);
            }
            let (a, b, w) = p.blend;
            let shown = if w < 0.5 { a } else { b };
            let held = |i: usize| {
                let k = keys.get(i)?;
                c.kept.get(&(p.id.clone(), i)).filter(|kept| kept.key == *k)
            };
            if held(a).is_some() && held(b).is_some() {
                ready.insert(p.id.as_str());
            }
            rows.push(Row {
                id: p.id.clone(),
                key: keys.get(shown).copied().unwrap_or(0),
                captured,
                pixel_hash: held(shown)
                    .filter(|_| ready.contains(p.id.as_str()))
                    .map(|k| k.pixel_hash.clone()),
            });
        }
        self.ies.upload(device, &scene.distributions, &self.hairs);
        let current: BTreeSet<(&str, usize)> = wanted
            .iter()
            .flat_map(|p| (0..p.times.len().max(1)).map(|i| (p.id.as_str(), i)))
            .collect();
        c.kept
            .retain(|(id, i), _| current.contains(&(id.as_str(), *i)));
        let packed: Vec<((String, usize), u64)> =
            c.kept.iter().map(|(at, k)| (at.clone(), k.key)).collect();
        let repacked = packed != c.packed;
        if repacked {
            self.pack(device, &c, side);
            c.packed = packed;
        }
        let mut order: Vec<&Probe> = wanted
            .iter()
            .copied()
            .filter(|p| ready.contains(p.id.as_str()))
            .collect();
        order.sort_by(|a, b| {
            b.priority
                .total_cmp(&a.priority)
                .then_with(|| a.id.cmp(&b.id))
        });
        let layers: BTreeMap<(&str, usize), usize> = c
            .packed
            .iter()
            .enumerate()
            .map(|(n, ((id, i), _))| ((id.as_str(), *i), n))
            .collect();
        let layer =
            |p: &Probe, i: usize| layers.get(&(p.id.as_str(), i)).copied().unwrap_or(0) as f32;
        let mips = c.kept.values().next().map_or(1, |k| k.cube.mips);
        let o = self.origin;
        let items: Vec<Item> = order
            .iter()
            .map(|p| {
                let r = p.reflection.as_ref().expect("filtered above");
                let parallax = r.parallax && p.shape == ProbeShape::Box;
                let (a, b, w) = p.blend;
                Item {
                    center: [
                        (p.pos[0] - o[0]) as f32,
                        (p.pos[1] - o[1]) as f32,
                        (p.pos[2] - o[2]) as f32,
                        p.falloff as f32,
                    ],
                    half: [
                        (p.size[0] / 2.0) as f32,
                        (p.size[1] / 2.0) as f32,
                        (p.size[2] / 2.0) as f32,
                        f32::from(u8::from(p.shape == ProbeShape::Ellipsoid)),
                    ],
                    info: [
                        f32::from(u8::from(parallax)),
                        layer(p, a),
                        (mips - 1) as f32,
                        f32::from_bits(r.receiver_bit),
                    ],
                    times: [layer(p, b), w as f32, 0.0, 0.0],
                }
            })
            .collect();
        self.reflections.order = order.iter().map(|p| p.id.clone()).collect();
        self.reflections.capturer = Some(c);
        self.reflections.rows = rows;
        self.write_probes(device, &items);
        if repacked {
            self.rebind_lights(device);
        }
    }

    fn write_probes(&mut self, device: &Device, items: &[Item]) {
        let mut u = Uniform::zeroed();
        u.count[0] = items.len() as u32;
        u.items[..items.len()].copy_from_slice(items);
        let bytes = bytemuck::bytes_of(&u).to_vec();
        if bytes != self.reflections.held {
            device
                .queue
                .write_buffer(&self.reflections.buffer, 0, &bytes);
            self.reflections.held = bytes;
        }
    }

    fn pack(&mut self, device: &Device, c: &Capturer, side: u32) {
        let mips = c.kept.values().next().map_or(1, |k| k.cube.mips);
        let n = c.kept.len().max(1) as u32;
        let array = cube_array(&device.device, side, mips, 6 * n);
        let mut encoder = device.device.create_command_encoder(&Default::default());
        for (i, k) in c.kept.values().enumerate() {
            for m in 0..mips.min(k.cube.mips) {
                let s = (side >> m).max(1);
                encoder.copy_texture_to_texture(
                    wgpu::TexelCopyTextureInfo {
                        texture: k.cube.view.texture(),
                        mip_level: m,
                        origin: wgpu::Origin3d::ZERO,
                        aspect: wgpu::TextureAspect::All,
                    },
                    wgpu::TexelCopyTextureInfo {
                        texture: &array,
                        mip_level: m,
                        origin: wgpu::Origin3d {
                            x: 0,
                            y: 0,
                            z: 6 * i as u32,
                        },
                        aspect: wgpu::TextureAspect::All,
                    },
                    wgpu::Extent3d {
                        width: s,
                        height: s,
                        depth_or_array_layers: 6,
                    },
                );
            }
        }
        device.queue.submit([encoder.finish()]);
        self.reflections.view = array_view(&array);
    }

    pub fn rest(&mut self) {
        for row in &mut self.reflections.rows {
            row.captured = false;
        }
    }

    pub fn reflection_rows(&self) -> &[Row] {
        self.reflections.rows()
    }

    pub fn reflection_points(
        &mut self,
        device: &Device,
        eye: [f64; 3],
        at: &[([f64; 3], [f64; 3], u32)],
    ) -> Vec<Point> {
        let order = self.reflections.order.clone();
        let blank = || Point {
            weights: Vec::new(),
            environment: 1.0,
            lookup: Vec::new(),
        };
        let Some(c) = self
            .reflections
            .capturer
            .as_mut()
            .filter(|_| !at.is_empty() && !order.is_empty())
        else {
            return at.iter().map(|_| blank()).collect();
        };
        let d = &device.device;
        let pipeline = c.points.get_or_insert_with(|| {
            let source = planted_source(
                format!("{}\n{}", include_str!("reflect_probes.wgsl"), POINTS),
                self.planted.captures,
            );
            let module = d.create_shader_module(wgpu::ShaderModuleDescriptor {
                label: Some(PASS),
                source: wgpu::ShaderSource::Wgsl(source.into()),
            });
            d.create_compute_pipeline(&wgpu::ComputePipelineDescriptor {
                label: Some(PASS),
                layout: None,
                module: &module,
                entry_point: Some("points"),
                compilation_options: Default::default(),
                cache: None,
            })
        });
        let o = self.origin;
        let moved = |v: [f64; 3]| [0, 1, 2].map(|k| (v[k] - o[k]) as f32);
        let mut input: Vec<[f32; 4]> = Vec::with_capacity(at.len() * 3);
        for (p, n, sets) in at {
            let [x, y, z] = moved(*p);
            input.push([x, y, z, f32::from_bits(*sets)]);
            input.push([n[0] as f32, n[1] as f32, n[2] as f32, 0.0]);
            let [x, y, z] = moved(eye);
            input.push([x, y, z, 0.0]);
        }
        let inputs = d.create_buffer_init(&wgpu::util::BufferInitDescriptor {
            label: Some(PASS),
            contents: bytemuck::cast_slice(&input),
            usage: wgpu::BufferUsages::STORAGE,
        });
        let size = (at.len() * MOST * 16) as u64;
        let outputs = d.create_buffer(&wgpu::BufferDescriptor {
            label: Some(PASS),
            size,
            usage: wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_SRC,
            mapped_at_creation: false,
        });
        let probes = d.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some(PASS),
            layout: &pipeline.get_bind_group_layout(1),
            entries: &[wgpu::BindGroupEntry {
                binding: 24,
                resource: self.reflections.buffer.as_entire_binding(),
            }],
        });
        let io = d.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some(PASS),
            layout: &pipeline.get_bind_group_layout(0),
            entries: &[
                wgpu::BindGroupEntry {
                    binding: 0,
                    resource: inputs.as_entire_binding(),
                },
                wgpu::BindGroupEntry {
                    binding: 1,
                    resource: outputs.as_entire_binding(),
                },
            ],
        });
        let count = at.len() as u32;
        let pipeline = pipeline.clone();
        let Some(data) = crate::read_back(device, PASS, size, |encoder, staging| {
            {
                let mut pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor {
                    label: Some(PASS),
                    timestamp_writes: None,
                });
                pass.uses(&pipeline);
                pass.set_bind_group(1, &probes, &[]);
                pass.set_bind_group(0, &io, &[]);
                pass.dispatch_workgroups(count, 1, 1);
            }
            encoder.copy_buffer_to_buffer(&outputs, 0, staging, 0, size);
        }) else {
            return at.iter().map(|_| blank()).collect();
        };
        let values: Vec<f32> = data
            .as_chunks::<4>()
            .0
            .iter()
            .map(|b| f32::from_le_bytes(*b))
            .collect();
        (0..at.len())
            .map(|k| {
                let mut point = blank();
                for (i, id) in order.iter().enumerate() {
                    let v = &values[(k * MOST + i) * 4..(k * MOST + i) * 4 + 4];
                    point.weights.push((id.clone(), f64::from(v[3])));
                    point
                        .lookup
                        .push((id.clone(), [0, 1, 2].map(|j| f64::from(v[j]))));
                    point.environment -= f64::from(v[3]);
                }
                point
            })
            .collect()
    }
}
