#![allow(dead_code)]

use std::collections::BTreeMap;
use std::sync::{Arc, Mutex};

use deep_canvas::grammar::FLICKS_PER_SECOND;
use deep_canvas_effects::interp::Image;
use deep_canvas_scene3d::frames::Frames;
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::Labels;
use deep_effects_render::frame::{Effects, Planted, Settings, Shared};
use deep_effects_render::reference::{depth_texture, f16_to_f32, f32_to_f16, read};
use deep_effects_render::runner::LINEAR;
use deep_effects_render::scene::{staged, Staged};
use deep_gpu::counted::CountedView as _;
use deep_gpu::device::{Backend, Device, Gpu};
use deep_gpu::encode::Job;
use deep_scene3d_render::{Post, PostFrame};
use serde_json::{json, Value};

use crate::chains::{
    dabs, document, seconds, Chain, Declares, GROUND, HALF_SIZE, SIZE, TICKS, TICKS_A_SECOND,
};

const EYE_HEIGHT: f64 = 3.0;
const EYE_AWAY: f64 = 8.0;
const NEAR: f64 = 0.1;
const ZOOM: f64 = 2.4;

#[derive(Clone, Copy)]
pub enum Program {
    Shipped,
    KeepsItsFirstValues,
    Skips(&'static str),
}

struct KeepsItsFirstValues {
    chain: Shared,
    first: Option<Settings>,
}

struct Skips {
    chain: Shared,
    job: &'static str,
}

impl Post for KeepsItsFirstValues {
    fn shadows(&self) -> bool {
        self.chain.shadows()
    }
    fn jobs(
        &mut self,
        device: &Device,
        frame: &PostFrame<'_>,
    ) -> (Vec<(String, Job)>, Option<wgpu::TextureView>) {
        let mut fx = self.chain.0.lock().unwrap();
        let first = self.first.get_or_insert_with(|| fx.settings.clone());
        fx.settings = first.clone();
        drop(fx);
        self.chain.jobs(device, frame)
    }
}

impl Post for Skips {
    fn shadows(&self) -> bool {
        self.chain.shadows()
    }
    fn jobs(
        &mut self,
        device: &Device,
        frame: &PostFrame<'_>,
    ) -> (Vec<(String, Job)>, Option<wgpu::TextureView>) {
        let (mut jobs, out) = self.chain.jobs(device, frame);
        jobs.retain(|(name, _)| name != self.job);
        (jobs, out)
    }
}

pub struct Frame {
    pub tick: u32,
    pub clip: [f64; 16],
    pub pixels: Vec<u8>,
}

pub fn metal() -> Arc<Device> {
    Gpu::open(Backend::Gpu)
        .expect("this test runs on the machine's GPU")
        .device()
}

fn stage(doc: &Value, tick: u32) -> Staged {
    let look = json!({"roles": {"accent": "#1aa3c8", "ground": "#000000"}});
    let flicks = i64::from(tick) * FLICKS_PER_SECOND / i64::from(TICKS_A_SECOND);
    staged(doc, flicks, &look, &mut |doc, t| {
        let read = Look3::read(&look).expect("the look reads");
        let mut labels = Labels::new();
        let mut frames = Frames::new(doc, &read, &mut labels).expect("the document draws");
        let scene = frames
            .at(t, SIZE, &Default::default(), &mut labels)
            .expect("the document draws at t")
            .clone();
        Ok((scene, read))
    })
    .expect("the document stages")
}

fn camera(turn: f64) -> ([f64; 16], [f64; 3]) {
    let eye = [EYE_AWAY * turn.sin(), EYE_HEIGHT, EYE_AWAY * turn.cos()];
    let dot = |a: [f64; 3], b: [f64; 3]| a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    let unit = |v: [f64; 3]| v.map(|x| x / dot(v, v).sqrt());
    let forward = unit(eye.map(|x| -x));
    let right = unit([-forward[2], 0.0, forward[0]]);
    let up = [
        right[1] * forward[2] - right[2] * forward[1],
        right[2] * forward[0] - right[0] * forward[2],
        right[0] * forward[1] - right[1] * forward[0],
    ];
    let x = right.map(|v| v * ZOOM * f64::from(SIZE[1]) / f64::from(SIZE[0]));
    let y = up.map(|v| v * ZOOM);
    let rows = [x, y, [0.0; 3], forward];
    let moved = [-dot(x, eye), -dot(y, eye), NEAR, -dot(forward, eye)];
    let mut clip = [0.0; 16];
    for row in 0..4 {
        for col in 0..3 {
            clip[col * 4 + row] = rows[row][col];
        }
        clip[12 + row] = moved[row];
    }
    (clip, eye)
}

fn target(device: &Device, format: wgpu::TextureFormat, more: wgpu::TextureUsages) -> wgpu::Texture {
    device.device.create_texture(&wgpu::TextureDescriptor {
        label: Some("2656 target"),
        size: wgpu::Extent3d {
            width: SIZE[0],
            height: SIZE[1],
            depth_or_array_layers: 1,
        },
        mip_level_count: 1,
        sample_count: 1,
        dimension: wgpu::TextureDimension::D2,
        format,
        usage: wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::RENDER_ATTACHMENT | more,
        view_formats: &[],
    })
}

fn ground() -> Vec<u8> {
    let texel = GROUND.map(|c| f32_to_f16(c as f32).to_le_bytes()).concat();
    texel.repeat((SIZE[0] * SIZE[1]) as usize)
}

pub fn ten_frames(device: &Device, chain: &Chain, program: Program) -> Vec<Frame> {
    let doc = document(chain);
    let mut effects = Effects::new(Settings::default(), Planted::default());
    effects.op_resolution = BTreeMap::from([(HALF_SIZE.to_string(), 0.5)]);
    let effects = Arc::new(Mutex::new(effects));
    let shared = Shared(effects.clone());
    let mut post: Box<dyn Post> = match program {
        Program::Shipped => Box::new(shared),
        Program::KeepsItsFirstValues => Box::new(KeepsItsFirstValues {
            chain: shared,
            first: None,
        }),
        Program::Skips(job) => Box::new(Skips { chain: shared, job }),
    };
    let copied = wgpu::TextureUsages::COPY_DST | wgpu::TextureUsages::COPY_SRC;
    let linear = target(device, LINEAR, copied);
    let ids = target(device, wgpu::TextureFormat::R32Uint, wgpu::TextureUsages::empty());
    let mut wall = Image::new(SIZE[0], SIZE[1]);
    wall.px.fill([NEAR / EYE_HEIGHT.hypot(EYE_AWAY); 4]);
    let depth = depth_texture(device, &wall);
    let [linear_view, ids_view, depth_view] =
        [&linear, &ids, &depth].map(|t| t.counted_view(&Default::default()));
    let picks = BTreeMap::new();
    let frames = TICKS
        .into_iter()
        .map(|tick| {
            {
                let mut fx = effects.lock().unwrap();
                fx.stage(&stage(&doc, tick));
                fx.settings.strokes = chain.strokes.then(|| Arc::new(dabs(tick)));
            }
            device.queue.write_texture(
                linear.as_image_copy(),
                &ground(),
                wgpu::TexelCopyBufferLayout {
                    offset: 0,
                    bytes_per_row: Some(SIZE[0] * 8),
                    rows_per_image: None,
                },
                linear.size(),
            );
            let (clip, eye) = camera(0.04 * f64::from(tick));
            let (jobs, out) = post.jobs(
                device,
                &PostFrame {
                    size: SIZE,
                    linear: &linear_view,
                    depth: &depth_view,
                    ids: &ids_view,
                    shadow: None,
                    clip,
                    eye,
                    near: NEAR,
                    light_clip: None,
                    picks: &picks,
                    core: Vec::new(),
                    crop: None,
                    rect: None,
                },
            );
            let mut encoder = device.device.create_command_encoder(&Default::default());
            for (_, job) in jobs {
                job(&mut encoder);
            }
            device.queue.submit([encoder.finish()]);
            let out = out.expect("the chain hands the output its target");
            Frame {
                tick,
                clip,
                pixels: read(device, out.texture(), wgpu::TextureAspect::All, 8),
            }
        })
        .collect();
    let raised = device.take_raised();
    assert!(raised.is_empty(), "{}: the device raised {raised:?}", chain.name);
    frames
}

pub fn hash(pixels: &[u8]) -> String {
    let fnv = pixels.iter().fold(0xcbf2_9ce4_8422_2325_u64, |h, b| {
        (h ^ u64::from(*b)).wrapping_mul(0x0100_0000_01b3)
    });
    format!("{fnv:016x}")
}

fn color(frame: &Frame, [x, y]: [u32; 2]) -> [f64; 4] {
    let at = ((y * SIZE[0] + x) * 8) as usize;
    [0, 1, 2, 3].map(|c| {
        let half = [frame.pixels[at + 2 * c], frame.pixels[at + 2 * c + 1]];
        f64::from(f16_to_f32(u16::from_le_bytes(half)))
    })
}

fn every_pixel() -> impl Iterator<Item = [u32; 2]> {
    (0..SIZE[1]).flat_map(|y| (0..SIZE[0]).map(move |x| [x, y]))
}

fn projected(clip: &[f64; 16], p: [f64; 3]) -> [u32; 2] {
    let row = |r: usize| clip[r] * p[0] + clip[4 + r] * p[1] + clip[8 + r] * p[2] + clip[12 + r];
    let (x, y, w) = (row(0), row(1), row(3));
    [
        ((0.5 + 0.5 * x / w) * f64::from(SIZE[0])) as u32,
        ((0.5 - 0.5 * y / w) * f64::from(SIZE[1])) as u32,
    ]
}

fn undeclared(frame: &Frame, declares: Declares) -> Option<String> {
    match declares {
        Declares::Color(adds) => every_pixel().find_map(|at| {
            let more = adds(frame.tick, at);
            let want = [0, 1, 2, 3].map(|c| GROUND[c] + more[c]);
            let drawn = color(frame, at);
            (drawn != want).then(|| format!("pixel {at:?} is {drawn:?}, its steps declare {want:?}"))
        }),
        Declares::Dabs => {
            let laid = dabs(frame.tick);
            let bare = laid
                .iter()
                .map(|d| d.at.map(|v| v as u32))
                .find(|at| color(frame, *at) == GROUND)
                .map(|at| format!("no stroke is laid at {at:?}"));
            let strayed = every_pixel().find(|[x, y]| {
                let off = |d: &deep_effects_render::strokes::Dab| {
                    (f64::from(*x) - d.at[0]).hypot(f64::from(*y) - d.at[1])
                };
                color(frame, [*x, *y]) != GROUND && laid.iter().all(|d| off(d) > d.length)
            });
            bare.or(strayed.map(|at| format!("a stroke is laid at {at:?}, where none is")))
        }
        Declares::Dot(place) => {
            let at = projected(&frame.clip, place(seconds(frame.tick)));
            (color(frame, at) == GROUND).then(|| format!("no particle is drawn at {at:?}"))
        }
        Declares::Hash => None,
    }
}

pub fn declared_failures(chain: &Chain, frames: &[Frame]) -> Vec<String> {
    let name = chain.name;
    let steps = frames.iter().enumerate().filter_map(|(n, frame)| {
        undeclared(frame, chain.declares).map(|why| format!("{name}: frame {n}: {why}"))
    });
    let moves = frames.windows(2).enumerate().filter_map(|(n, pair)| {
        let held = pair[0].tick == pair[1].tick;
        let same = pair[0].pixels == pair[1].pixels;
        (held != same).then(|| {
            let word = if same { "repeats" } else { "differs from" };
            format!("{name}: frame {} {word} the frame before it", n + 1)
        })
    });
    steps.chain(moves).collect()
}

pub fn base_failures(base: &Value, chain: &Chain, frames: &[Frame]) -> Vec<String> {
    let name = chain.name;
    let recorded = base["passes"][name].as_array();
    let recorded = recorded.unwrap_or_else(|| panic!("{name} has no base pixels: BLOCKED"));
    assert_eq!(recorded.len(), frames.len(), "{name}: ten base frames");
    frames
        .iter()
        .zip(recorded)
        .enumerate()
        .filter_map(|(n, (frame, base))| {
            let drawn = hash(&frame.pixels);
            (*base != drawn.as_str())
                .then(|| format!("{name}: frame {n} hashes {drawn}, the merge base's {base}"))
        })
        .collect()
}
