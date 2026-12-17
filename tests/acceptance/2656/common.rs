#![allow(dead_code)]

use std::collections::BTreeMap;
use std::sync::Arc;

use deep_canvas_effects::check::CheckOptions;
use deep_canvas_effects::emit::Options;
use deep_canvas_effects::particles::eval::Baked;
use deep_canvas_effects::particles::pack::{self, Tables};
use deep_canvas_effects::particles::spec::{Launch, Motion, Shape, Space, Spec};
use deep_effects_render::frame::{Effects, Planted, Settings, Sparks};
use deep_effects_render::reference::{f32_to_f16, read};
use deep_effects_render::runner::LINEAR;
use deep_effects_render::strokes::Dab;
use deep_gpu::counted::{CountedView as _, Reading};
use deep_gpu::device::Device;
use deep_scene3d_render::{Post, PostFrame};
use serde_json::{json, Value};

pub const SIZE: [u32; 2] = [128, 96];
pub const RESIZED: [u32; 2] = [96, 64];
pub const T0: f64 = 0.5;
pub const MIB: u64 = 1 << 20;
const NEAR: f64 = 0.1;
const ORBIT: [f64; 2] = [8.0, 3.0];

pub const STROKES: &str = "strokes";
pub const SPARKS: &str = "sparks";
pub const CLOSED: &str = "closed-form kernel";
pub const OPERATOR: &str = "document operator";
pub const ALL: &str = "strokes, sparks, closed-form kernel and document operator together";
pub const PASSES: [&str; 4] = [STROKES, SPARKS, CLOSED, OPERATOR];

pub fn gpu_passes_in(chain: &str) -> u64 {
    match chain {
        STROKES => 1,
        SPARKS | CLOSED => 2,
        OPERATOR => 3,
        _ => 8,
    }
}

pub struct View {
    pub size: [u32; 2],
    pristine: wgpu::Texture,
    linear: wgpu::Texture,
    views: [wgpu::TextureView; 3],
}

fn texture(
    device: &Device,
    size: [u32; 2],
    format: wgpu::TextureFormat,
    usage: wgpu::TextureUsages,
) -> wgpu::Texture {
    device.device.create_texture(&wgpu::TextureDescriptor {
        label: Some("acceptance 2656 view"),
        size: wgpu::Extent3d {
            width: size[0],
            height: size[1],
            depth_or_array_layers: 1,
        },
        mip_level_count: 1,
        sample_count: 1,
        dimension: wgpu::TextureDimension::D2,
        format,
        usage,
        view_formats: &[],
    })
}

fn depth_at_the_strokes_anchor() -> f32 {
    (NEAR / (ORBIT[0] * ORBIT[0] + ORBIT[1] * ORBIT[1]).sqrt()) as f32
}

pub fn view(device: &Device, size: [u32; 2]) -> View {
    use wgpu::TextureUsages as U;
    let pristine = texture(device, size, LINEAR, U::COPY_SRC | U::COPY_DST);
    let blue = size[0] as f32 / 256.0;
    let texels: Vec<u8> = (0..size[0] * size[1])
        .flat_map(|i| {
            let (x, y) = (i % size[0], i / size[0]);
            [
                0.1 + 0.8 * x as f32 / size[0] as f32,
                0.1 + 0.8 * y as f32 / size[1] as f32,
                blue,
                1.0,
            ]
        })
        .flat_map(|c| f32_to_f16(c).to_le_bytes())
        .collect();
    device.queue.write_texture(
        pristine.as_image_copy(),
        &texels,
        wgpu::TexelCopyBufferLayout {
            offset: 0,
            bytes_per_row: Some(size[0] * 8),
            rows_per_image: None,
        },
        pristine.size(),
    );
    let linear = texture(
        device,
        size,
        LINEAR,
        U::TEXTURE_BINDING | U::RENDER_ATTACHMENT | U::COPY_DST | U::COPY_SRC,
    );
    let depth = texture(
        device,
        size,
        wgpu::TextureFormat::Depth32Float,
        U::TEXTURE_BINDING | U::RENDER_ATTACHMENT,
    );
    let ids = texture(
        device,
        size,
        wgpu::TextureFormat::R32Uint,
        U::TEXTURE_BINDING | U::RENDER_ATTACHMENT,
    );
    let views = [&linear, &depth, &ids].map(|t| t.counted_view(&Default::default()));
    let mut encoder = device.device.create_command_encoder(&Default::default());
    drop(encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
        label: Some("acceptance 2656 depth"),
        color_attachments: &[],
        depth_stencil_attachment: Some(wgpu::RenderPassDepthStencilAttachment {
            view: &views[1],
            depth_ops: Some(wgpu::Operations {
                load: wgpu::LoadOp::Clear(depth_at_the_strokes_anchor()),
                store: wgpu::StoreOp::Store,
            }),
            stencil_ops: None,
        }),
        ..Default::default()
    }));
    device.queue.submit([encoder.finish()]);
    View {
        size,
        pristine,
        linear,
        views,
    }
}

fn post_frame<'a>(view: &'a View, picks: &'a BTreeMap<String, u32>, turn: f64) -> PostFrame<'a> {
    let size = view.size;
    let eye = [ORBIT[0] * turn.sin(), ORBIT[1], ORBIT[0] * turn.cos()];
    let dot = |a: [f64; 3], b: [f64; 3]| a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    let unit = |v: [f64; 3]| v.map(|x| x / dot(v, v).sqrt());
    let forward = unit(eye.map(|x| -x));
    let right = unit([-forward[2], 0.0, forward[0]]);
    let up = [
        right[1] * forward[2] - right[2] * forward[1],
        right[2] * forward[0] - right[0] * forward[2],
        right[0] * forward[1] - right[1] * forward[0],
    ];
    let zoom = 2.4;
    let x = right.map(|v| v * zoom * f64::from(size[1]) / f64::from(size[0]));
    let y = up.map(|v| v * zoom);
    let rows = [x, y, [0.0; 3], forward];
    let moved = [-dot(x, eye), -dot(y, eye), NEAR, -dot(forward, eye)];
    let mut clip = [0.0; 16];
    for row in 0..4 {
        for col in 0..3 {
            clip[col * 4 + row] = rows[row][col];
        }
        clip[12 + row] = moved[row];
    }
    let [linear, depth, ids] = &view.views;
    PostFrame {
        size,
        linear,
        depth,
        ids,
        shadow: None,
        clip,
        eye,
        near: NEAR,
        light_clip: None,
        picks,
        core: Vec::new(),
        crop: None,
        rect: None,
    }
}

pub fn run(device: &Device, post: &mut dyn Post, view: &View, turn: f64) -> wgpu::Texture {
    let picks = BTreeMap::new();
    let frame = post_frame(view, &picks, turn);
    let mut encoder = device.device.create_command_encoder(&Default::default());
    encoder.copy_texture_to_texture(
        view.pristine.as_image_copy(),
        view.linear.as_image_copy(),
        view.pristine.size(),
    );
    let (jobs, out) = post.jobs(device, &frame);
    for (_, job) in jobs {
        job(&mut encoder);
    }
    device.queue.submit([encoder.finish()]);
    out.expect("the chain hands the output its target")
        .texture()
        .clone()
}

pub fn readings(device: &Device, post: &mut dyn Post, view: &View, turns: &[f64]) -> Vec<Reading> {
    turns
        .iter()
        .map(|turn| {
            let before = device.device.counts().read();
            run(device, post, view, *turn);
            device.device.counts().read().since(before)
        })
        .collect()
}

pub fn warm_failures(chain: &str, made: &[Reading]) -> Vec<String> {
    let mut failures = Vec::new();
    if made.first().is_none_or(|first| first.buffers == 0) {
        failures.push(format!(
            "{chain}: its first frame made no buffer, so the pass never ran"
        ));
    }
    for (n, r) in made.iter().enumerate().skip(1) {
        if (r.buffers, r.bind_groups) != (0, 0) {
            failures.push(format!(
                "{chain}: frame {n} made {} buffers and {} bind groups",
                r.buffers, r.bind_groups
            ));
        }
    }
    failures
}

pub fn pixels(device: &Device, texture: &wgpu::Texture) -> Vec<u8> {
    let texel = texture
        .format()
        .block_copy_size(None)
        .expect("a color target");
    read(device, texture, wgpu::TextureAspect::All, texel)
}

pub fn hash(bytes: &[u8]) -> String {
    let h = bytes.iter().fold(0xcbf2_9ce4_8422_2325u64, |h, b| {
        (h ^ u64::from(*b)).wrapping_mul(0x0100_0000_01b3)
    });
    format!("{h:016x}")
}

fn dabs() -> Arc<Vec<Dab>> {
    Arc::new(
        (0..6)
            .map(|k| {
                let k = f64::from(k);
                Dab {
                    at: [24.0 + 14.0 * k, 20.0 + 8.0 * k],
                    near: [0.0; 3],
                    angle: 0.4 * k,
                    length: 22.0,
                    width: 6.0,
                    color: [0.9, 0.2, 0.1],
                    seed: 0.15 * k,
                }
            })
            .collect(),
    )
}

fn drawn(item: &str, half: bool) -> Sparks {
    Sparks {
        item: item.into(),
        count: 64,
        seed: 7,
        size_px: 5.0,
        opacity: 1.0,
        size: [1.0, 1.0],
        fade: [1.0, 1.0],
        stops: vec![(0.0, [1.0, 0.6, 0.2])],
        half,
        ..Sparks::default()
    }
}

fn sparks() -> Sparks {
    Sparks {
        params: BTreeMap::from([("particles.count".to_string(), json!(64))]),
        ..drawn("sparks", true)
    }
}

fn kernel() -> (Baked, Tables) {
    let spec = Spec {
        count: 64,
        life: [1.5, 1.5],
        shape: Shape::Point,
        on_surface: false,
        rate: 60.0,
        span: 10.0,
        motion: Motion::Ballistic {
            launch: Launch::Vector([1.0, 2.0, 0.5]),
            gravity: [0.0, -2.0, 0.0],
            drag: 0.0,
        },
        bounce: None,
        land: None,
        kill: None,
        turbulence: None,
        bursts: Vec::new(),
        inherit: [0.0, 0.0],
        follow: false,
        space: Space::Local,
        dimensions: 3,
        per_edge: None,
    };
    let baked = Baked::new("closed", spec, 7, [0.0, 0.0, 0.0]);
    let tables = pack::tables(&baked);
    (baked, tables)
}

thread_local! {
    static KERNEL: (Baked, Tables) = kernel();
}

fn closed(t: f64) -> Sparks {
    KERNEL.with(|(baked, tables)| Sparks {
        closed: Some((
            vec![pack::uniform(baked, t, tables, 0)],
            tables.words.clone(),
            Vec::new(),
        )),
        ..drawn("closed", false)
    })
}

pub fn settings(chain: &str, t: f64) -> Settings {
    let mut s = Settings {
        t,
        ..Settings::default()
    };
    if [STROKES, ALL].contains(&chain) {
        s.strokes = Some(dabs());
    }
    if [SPARKS, ALL].contains(&chain) {
        s.sparks.push(sparks());
    }
    if [CLOSED, ALL].contains(&chain) {
        s.sparks.push(closed(t));
    }
    s
}

fn step(op: &str, args: Value) -> Value {
    json!({"op": op, "args": args})
}

pub fn document() -> Value {
    let paint = json!({"kind": "gpu.compute@1", "params": {
        "origin": "composed", "about": "Paints an 8 by 8 texture, each texel by where it is.",
        "inputs": {},
        "steps": {
            "e": step("element@1", json!({})),
            "x": step("and@1", json!({"a": "e", "b": 7})),
            "y": step("shr@1", json!({"a": "e", "b": 3})),
            "xf": step("convert@1", json!({"x": "x", "to": "f32"})),
            "yf": step("convert@1", json!({"x": "y", "to": "f32"})),
            "u": step("mul@1", json!({"a": "xf", "b": 0.125})),
            "v": step("mul@1", json!({"a": "yf", "b": 0.125})),
            "c": step("compose@1", json!({"x": "u", "y": "v", "z": 0.5, "w": 1})),
            "p": step("compose@1", json!({"x": "x", "y": "y"})),
            "st": step("store@1", json!({"tex": "tex", "ixy": "p", "v": "c"})),
        },
        "outputs": {"tex": {"texture": {"format": "rgba8unorm", "size": [8, 8]}}},
        "elements": 64, "workgroup": 64, "cost": {"ns_per_element": 1}}});
    let show = json!({"kind": "gpu.pass@1", "params": {
        "origin": "composed", "about": "Halves the frame and adds the painted texture over it.",
        "inputs": {
            "src": {"type": "texture", "from": {"texture": {"target": {"op": "core", "output": "color"}}}},
            "tex": {"type": "texture", "from": {"texture": {"target": {"op": "paint", "output": "tex"}}}},
        },
        "steps": {
            "uv": step("screen_uv@1", json!({})),
            "a": step("sample@1", json!({"tex": "src", "uv": "uv", "lod": 0})),
            "b": step("sample@1", json!({"tex": "tex", "uv": "uv", "lod": 0})),
            "ac": step("clamp@1", json!({"x": "a", "lo": 0, "hi": 64})),
            "bc": step("clamp@1", json!({"x": "b", "lo": 0, "hi": 1})),
            "half": step("mul@1", json!({"a": "ac", "b": 0.5})),
            "out": step("add@1", json!({"a": "half", "b": "bc"})),
        },
        "outputs": {"color": "out", "blend": "replace"},
        "chain": "effects", "order": "a0", "resolution": "full", "cost": {"ns_per_px": 0.1}, "fallback": "look"}});
    json!({"items": {"paint": paint, "show": show}})
}

pub fn chain(name: &str, planted: Planted) -> Effects {
    let mut fx = Effects::new(settings(name, T0), planted);
    if [OPERATOR, ALL].contains(&name) {
        fx.op_doc = Some((document(), Options::default(), CheckOptions::default()));
    }
    fx
}

pub fn switch(fx: &mut Effects, name: &str, on: bool) {
    if name == OPERATOR {
        for item in ["paint", "show"] {
            if on {
                fx.op_resolution.remove(item);
            } else {
                fx.op_resolution.insert(item.to_string(), 0.0);
            }
        }
    } else {
        fx.settings = settings(if on { name } else { "" }, T0);
    }
}

pub fn ten_frames(device: &Device) -> BTreeMap<String, (Vec<String>, bool)> {
    let view = view(device, SIZE);
    let input = pixels(device, &view.pristine);
    PASSES
        .iter()
        .map(|pass| {
            let mut fx = chain(pass, Planted::default());
            let mut drew = false;
            let hashes = (0..10)
                .map(|k| {
                    fx.settings = settings(pass, T0 + f64::from(k) / 30.0);
                    let out = run(device, &mut fx, &view, 0.1 * f64::from(k));
                    let px = pixels(device, &out);
                    drew |= px != input;
                    hash(&px)
                })
                .collect();
            (pass.to_string(), (hashes, drew))
        })
        .collect()
}

pub fn unlike_a_fresh_chain(
    device: &Device,
    pass: &str,
    planted: Planted,
    frames: &[([u32; 2], f64, bool)],
) -> Vec<String> {
    let views = [view(device, SIZE), view(device, RESIZED)];
    let at = |size: [u32; 2]| views.iter().find(|v| v.size == size).expect("a view");
    let mut fx = chain(pass, planted);
    let mut failures = Vec::new();
    for (n, &(size, turn, on)) in frames.iter().enumerate() {
        switch(&mut fx, pass, on);
        let out = run(device, &mut fx, at(size), turn);
        let kept = pixels(device, &out);
        if !on {
            continue;
        }
        let mut fresh = chain(pass, Planted::default());
        let out = run(device, &mut fresh, at(size), turn);
        let first = pixels(device, &out);
        if kept != first {
            let differ = kept.iter().zip(&first).filter(|(a, b)| a != b).count();
            failures.push(format!(
                "{pass}: frame {n} at {} × {} draws other pixels than a fresh chain's first frame ({differ} bytes differ of {})",
                size[0],
                size[1],
                first.len()
            ));
        }
    }
    failures
}

pub const LET_GO_AND_MADE_AGAIN: [([u32; 2], f64, bool); 5] = [
    (SIZE, 0.0, true),
    (SIZE, 0.1, true),
    (SIZE, 0.2, false),
    (SIZE, 0.3, false),
    (SIZE, 0.4, true),
];

pub const RESIZED_AND_BACK: [([u32; 2], f64, bool); 4] = [
    (SIZE, 0.0, true),
    (SIZE, 0.1, true),
    (RESIZED, 0.2, true),
    (SIZE, 0.3, true),
];
