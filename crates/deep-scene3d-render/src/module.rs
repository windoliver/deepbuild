//! The GPU-layer adapter and its declared pass costs. Public entry remains the crate root.

use crate::{
    ao, clouds, colored, cull, dof, fill, hdr, held_items, history, inset, local, local_tone, lock,
    read_texture, texture2d, After, Planted, Post, Renderer, CASCADE_PASSES, CULL_PASS, FLARE_PASS,
    GEOMETRY_PASS, LABEL_PASS, MIRROR_PASS, MSAA, OUTLINE_PASS, OUTPUT_PASS, SHADOW_PASS,
    SHARPEN_PASS, UPSCALE_PASS, WATER_PASS,
};
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::passes;
use deep_canvas_scene3d::scene::Scene;
use deep_gpu::counted::CountedView as _;
use deep_gpu::degradations::Pipelined as _;
use deep_gpu::device::Device;
use deep_gpu::encode::Job;
use deep_gpu::render::{Determinism, Keep, Pass, RenderModule, Resolution, Target};
use deep_gpu::stamps::resolve_after_passes;
use deep_gpu::surface::FORMAT;
use std::collections::BTreeMap;
use std::sync::{Arc, Mutex};

/// The key light's direction, toward the light: what shades the solids and casts the shadow map.
pub const LIGHT: [f64; 3] = [0.35, 0.8, 0.5];

/// The GPU's pass timer (issue #380: frame GPU time, measured with wgpu-profiler).
pub type Profiler = Arc<Mutex<wgpu_profiler::GpuProfiler>>;

/// Runs `f`, which records one render pass, with that pass's timestamps going to `profiler`
/// under `label` when one is set.
pub fn timed(
    profiler: &Option<Profiler>,
    label: &str,
    encoder: &mut wgpu::CommandEncoder,
    f: impl FnOnce(&mut wgpu::CommandEncoder, Option<wgpu::RenderPassTimestampWrites<'_>>),
) {
    match profiler {
        Some(p) => {
            let p = lock(p);
            let q = p.begin_pass_query(label, encoder);
            f(encoder, q.render_pass_timestamp_writes());
            p.end_query(encoder, q);
        }
        None => f(encoder, None),
    }
}

pub(crate) fn dispatched(
    encoder: &mut wgpu::CommandEncoder,
    label: &str,
    (pipeline, over): (&wgpu::ComputePipeline, wgpu::Extent3d),
    groups: &[Option<&wgpu::BindGroup>],
    timestamps: Option<wgpu::RenderPassTimestampWrites<'_>>,
) {
    deep_gpu::counted::compute_pass();
    let mut pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor {
        label: Some(label),
        timestamp_writes: timestamps.map(|t| wgpu::ComputePassTimestampWrites {
            query_set: t.query_set,
            beginning_of_pass_write_index: t.beginning_of_pass_write_index,
            end_of_pass_write_index: t.end_of_pass_write_index,
        }),
    });
    pass.uses(pipeline);
    for (i, group) in groups.iter().enumerate() {
        pass.set_bind_group(i as u32, *group, &[]);
    }
    pass.dispatch_workgroups(over.width.div_ceil(8), over.height.div_ceil(8), 1);
}

pub(crate) fn compute_pipeline(
    d: &deep_gpu::counted::Wgpu,
    label: &str,
    layout: &wgpu::PipelineLayout,
    module: &wgpu::ShaderModule,
    entry: &str,
) -> wgpu::ComputePipeline {
    d.create_compute_pipeline(&wgpu::ComputePipelineDescriptor {
        label: Some(label),
        layout: Some(layout),
        module,
        entry_point: Some(entry),
        compilation_options: Default::default(),
        cache: None,
    })
}

pub(crate) fn written(binding: u32, format: wgpu::TextureFormat) -> wgpu::BindGroupLayoutEntry {
    wgpu::BindGroupLayoutEntry {
        binding,
        visibility: wgpu::ShaderStages::COMPUTE,
        ty: wgpu::BindingType::StorageTexture {
            access: wgpu::StorageTextureAccess::WriteOnly,
            format,
            view_dimension: wgpu::TextureViewDimension::D2,
        },
        count: None,
    }
}

pub trait Clock {
    fn timed(
        &mut self,
        label: &str,
        encoder: &mut wgpu::CommandEncoder,
        record: &mut dyn FnMut(
            &mut wgpu::CommandEncoder,
            Option<wgpu::RenderPassTimestampWrites<'_>>,
        ),
    );
}

pub(crate) type Clocked = Box<dyn FnOnce(&mut dyn Clock, &mut wgpu::CommandEncoder) + Send>;

pub(crate) fn compute_writes(
    writes: Option<wgpu::RenderPassTimestampWrites<'_>>,
) -> Option<wgpu::ComputePassTimestampWrites<'_>> {
    writes.map(|w| wgpu::ComputePassTimestampWrites {
        query_set: w.query_set,
        beginning_of_pass_write_index: w.beginning_of_pass_write_index,
        end_of_pass_write_index: w.end_of_pass_write_index,
    })
}

impl Clock for Option<Profiler> {
    fn timed(
        &mut self,
        label: &str,
        encoder: &mut wgpu::CommandEncoder,
        record: &mut dyn FnMut(
            &mut wgpu::CommandEncoder,
            Option<wgpu::RenderPassTimestampWrites<'_>>,
        ),
    ) {
        timed(self, label, encoder, record);
    }
}

pub fn read_passes(
    device: &Device,
    timer: &Profiler,
    label: &str,
) -> Option<Vec<(String, [f64; 2])>> {
    let mut t = lock(timer);
    resolve_after_passes(&device.device, &device.queue, label, |encoder| {
        t.resolve_queries(encoder)
    });
    t.end_frame().ok()?;
    deep_gpu::wait::poll(&device.device, label).ok()?;
    let results = t.process_finished_frame(device.queue.get_timestamp_period())?;
    let seconds = |r: &wgpu_profiler::GpuTimerQueryResult| {
        r.time.as_ref().map_or([0.0; 2], |t| [t.start, t.end])
    };
    let passes = results.into_iter().map(|r| (seconds(&r), r.label));
    Some(passes.map(|(span, name)| (name, span)).collect())
}

pub(crate) fn busy_ms(device: &Device, timer: &Profiler, label: &str) -> Option<f64> {
    let mut passes = read_passes(device, timer, label)?;
    passes.sort_by(|a, b| a.1[1].total_cmp(&b.1[1]));
    let mut reached = f64::NEG_INFINITY;
    let mut busy = 0.0;
    for (_, [start, end]) in passes {
        busy += (end - start.max(reached)).max(0.0);
        reached = reached.max(end);
    }
    Some(busy * 1e3)
}

/// What one frame's preparation did (Render worker; Object; Dirty classes).
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Counts {
    /// Each batch encoded this frame, with every item it draws.
    pub encoded: Vec<(String, Vec<String>)>,
    /// Batches replayed from an earlier encoding.
    pub replayed: u32,
    pub instances_written: u32,
    /// #1921: per instancer, the element IDs whose records this frame wrote to the GPU.
    pub element_uploads: BTreeMap<String, Vec<u32>>,
    /// #537: per line, its segments (by place) whose records this frame wrote to the GPU.
    pub segment_uploads: BTreeMap<String, Vec<u32>>,
    /// Compute culls run this frame: one per batch and view that changed (#484).
    pub culls: u32,
    /// Whether this frame built the camera's depth pyramid (#1637).
    pub pyramid: bool,
    /// Indexed indirect draws this frame, one per batch and view drawn (#484).
    pub indirect_draws: u32,
    /// Elements the CPU tested for a view this frame: only ever the reference's (#484).
    pub cpu_culled: u32,
    /// Counts read back to the CPU this frame: only ever the planted program's (#484).
    pub counts_read_back: u32,
    /// Each indirect draw this frame: its instancer, its view and its batch (#484).
    pub indirect: Vec<(String, String, String)>,
    /// #1636: each draw of a mesh the color pass issues this frame, as its layer's `draw_names`
    /// name its first record: the item it draws for (an instancer, for its elements), the item
    /// whose mesh it draws, its material's ID ("" for none), and the instances it draws (an
    /// indirect draw: the records its cull reads).
    pub draws: Vec<(String, String, String, u32)>,
    pub meshes_built: u32,
    pub chunk_uploads: BTreeMap<String, Vec<u32>>,
    pub chunk_ms: f64,
    /// The lights the light policy left out of this frame's view, by ID (#421).
    pub lights_left_out: Vec<String>,
    /// The lights asking for a shadow that the shadow budget left without one, by ID (#421).
    pub shadows_dropped: Vec<String>,
    /// The clusters past their cap at this frame's view, each with the fill lights it dropped
    /// (#1634: `cluster_over_budget`).
    pub clusters_over: Vec<crate::fill::Over>,
    /// #1634: the CPU time in ms this frame's light policy took to score its lights, order the
    /// fill lights and write them for their pass; the bytes the fill lights and their lists hold
    /// on the device; and the lights the fill lights' pass walked over its cells, in a frame
    /// that ran it.
    pub scoring_ms: f64,
    pub lists_bytes: u64,
    pub fill_walked: usize,
    /// #1634: the cost model's estimate of this frame's GPU time in ms, of the scoring in ms and
    /// of the bytes its fill lights hold.
    pub light_estimate: [f64; 3],
    /// Each material operator this frame couldn't draw, `(operator, why)`: its solids draw with
    /// their material's own values, and a caller refuses the frame (#429).
    pub operators_refused: Vec<(String, String)>,
    /// Each material operator whose light response returned a negative or non-finite value
    /// this frame, with the time it drew at, once per operator and time (#485:
    /// `light_response.range`).
    pub light_response_range: Vec<(String, f64)>,
    pub offset_clamped: Vec<(String, f64)>,
    pub normal_invalid: Vec<(String, String, u32, f64)>,
    pub vertex_steps: Vec<crate::skins::StepsRow>,
    /// The key sun's cascades drawn this frame, by index; a cached one isn't (#422).
    pub cascades_drawn: Vec<u32>,
    pub key_shadow_draws: u32,
    /// How many environment cubes the renderer has prefiltered (#422).
    pub env_builds: u32,
    pub env_prefilters: u32,
    pub apart_ms: BTreeMap<String, f64>,
    pub environment: Option<(u64, bool, bool, Option<u64>)>,
    pub air: Option<[(u64, bool); 4]>,
    pub volumes: crate::volumes::Key,
    pub air_sun: Option<(String, [f64; 3], [f64; 3])>,
    /// This frame's cascade split distances along the view axis, from the near plane to the
    /// last cascade's far end (#422).
    pub cascade_splits: Vec<f64>,
    /// The fragments this frame's per-pixel items wrote, and whether they ran out of room at
    /// the class's cap, so they drew sorted (#424: `fragments_capped`).
    pub fragments: u64,
    pub fragments_capped: bool,
    /// Each shadow map the key sun draws from this frame: its key and its texel in m (#424).
    pub shadow_maps: Vec<(u64, f64, [f64; 16])>,
    /// Each shadowed local light's map this frame (#446).
    pub local_maps: Vec<local::Report>,
    /// #537: per terrain overlay (`<plate>/<layer>`), the runs of rows this frame wrote.
    pub overlay_rows: BTreeMap<String, Vec<[u32; 2]>>,
    /// #538: per instancer fed by logic and per plate with overlays, the CPU time in ms from the
    /// start of writing this frame's changed slot records (or overlay cells) to the return of the
    /// queue's write of them: a proof reading of the upload's cost.
    pub upload_ms: BTreeMap<String, f64>,
    /// #290: each item whose hidden view this frame draws, in the order they draw: one depth
    /// pass and one blended draw each.
    pub hidden_views: Vec<String>,
    pub held_clears: Vec<String>,
    pub held: Vec<held_items::Draw>,
    pub skinning: Vec<crate::skins::Row>,
    pub skinning_gpu_ms: f64,
    pub palette_bytes: u64,
    pub fallbacks: Vec<(String, &'static str)>,
    pub prepared: Vec<(&'static str, bool, deep_gpu::counted::Reading)>,
}

impl Counts {
    pub fn at_rest(&self) -> Counts {
        Counts {
            lights_left_out: self.lights_left_out.clone(),
            shadows_dropped: self.shadows_dropped.clone(),
            clusters_over: self.clusters_over.clone(),
            light_estimate: self.light_estimate,
            operators_refused: self.operators_refused.clone(),
            env_builds: self.env_builds,
            environment: (self.environment).map(|(key, fast, _, hash)| (key, fast, false, hash)),
            air: self.air.map(|tables| tables.map(|(key, _)| (key, false))),
            air_sun: self.air_sun.clone(),
            fallbacks: self.fallbacks.clone(),
            cascade_splits: self.cascade_splits.clone(),
            shadow_maps: self.shadow_maps.clone(),
            local_maps: (self.local_maps.iter())
                .map(|m| local::Report {
                    drawn: false,
                    ..m.clone()
                })
                .collect(),
            ..Counts::default()
        }
    }
}

/// What a frame hands the passes another render module adds between scene3d's geometry and its
/// output (issue #380: the effects chain and bloom): the 3D targets, the camera, and the key
/// light's shadow map when that module asked for it.
pub struct PostFrame<'a> {
    pub size: [u32; 2],
    pub linear: &'a wgpu::TextureView,
    pub depth: &'a wgpu::TextureView,
    pub ids: &'a wgpu::TextureView,
    pub shadow: Option<&'a wgpu::TextureView>,
    /// World to clip, column-major (reversed Z, no far plane).
    pub clip: [f64; 16],
    pub eye: [f64; 3],
    pub near: f64,
    /// World to the shadow map's clip space, column-major (depth 0 nearest the light).
    pub light_clip: Option<[f64; 16]>,
    /// Each item's pick ID.
    pub picks: &'a BTreeMap<String, u32>,
    /// The core's velocity and emission targets this frame, where something reads them (#431).
    pub core: Vec<(&'static str, &'a wgpu::TextureView)>,
    /// #463: the rectangle, px at `size`, a look region's other side draws inside (Scene::crop).
    pub crop: Option<[u32; 4]>,
    pub rect: Option<crate::rect::Rect>,
}

/// What a frame hands the passes after the finish (issue #382: the status guard and the status
/// colors): the finished frame, display-referred and sRGB-encoded in f32, and the slot they write.
pub struct AfterFrame<'a> {
    pub size: [u32; 2],
    pub finished: &'a wgpu::TextureView,
    /// What the guard writes: the slot, or below scale 1 the internal frame the upscale reads
    /// (#386).
    pub guarded: &'a wgpu::TextureView,
    pub slot: &'a wgpu::TextureView,
}

/// What the GPU-layer view and the driver share: the next frame's scene and look, and the
/// renderer, which the render module builds on the view's device.
pub struct Shared {
    pub next: Option<(Arc<Scene>, Look3)>,
    pub renderer: Option<Renderer>,
    pub planted: Planted,
    /// Passes another render module adds between geometry and output.
    pub post: Option<Box<dyn Post>>,
    /// Passes after the finish: the status guard and the status colors, where status can show.
    pub after: Option<Box<dyn After>>,
    /// The next frame's point sets from a depth video, as the driver's effects wrote them (#503).
    pub clouds: clouds::Clouds,
    /// Samples a pixel its renderer's geometry pass draws (#173: one under temporal upscaling).
    pub samples: u32,
    pub linear: wgpu::TextureFormat,
    /// The next frame's HDR surface, when the view presents one (#177).
    pub hdr: Option<HdrFrame>,
    setup: Vec<Setup>,
}

type Setup = Box<dyn FnOnce(&mut Renderer, &Device) + Send>;

impl Shared {
    pub fn setup(
        &mut self,
        device: &Device,
        f: impl FnOnce(&mut Renderer, &Device) + Send + 'static,
    ) {
        if self.renderer.is_none() && self.planted.builds_on_first_frame {
            self.setup.push(Box::new(f));
            return;
        }
        let planted = self.planted;
        f(
            self.renderer
                .get_or_insert_with(|| Renderer::new(device, planted)),
            device,
        );
    }
}

/// A live frame's HDR surface (#177): the texture it writes and the display's headroom then.
#[derive(Clone, Debug)]
pub struct HdrFrame {
    pub into: wgpu::TextureView,
    pub headroom: f32,
}

/// scene3d as the GPU layer's render module: one view's renderer.
pub struct Module3 {
    shared: Arc<Mutex<Shared>>,
}

impl Module3 {
    pub fn new(planted: Planted) -> (Module3, Arc<Mutex<Shared>>) {
        let shared = Arc::new(Mutex::new(Shared {
            next: None,
            renderer: None,
            planted,
            post: None,
            after: None,
            clouds: Default::default(),
            samples: if planted.single_sample { 1 } else { MSAA },
            linear: crate::LINEAR,
            hdr: None,
            setup: Vec::new(),
        }));
        (
            Module3 {
                shared: shared.clone(),
            },
            shared,
        )
    }
}

impl RenderModule for Module3 {
    fn name(&self) -> &'static str {
        "scene3d@1"
    }

    fn declared(&self) -> Vec<&'static str> {
        vec![
            "frame:buffer",
            "tone:buffer",
            "instances:buffer",
            "meshes:buffer",
            "glyph atlas:texture",
            "linear:texture",
            "ids:texture",
            "depth:texture",
            "shader:shader_module",
            "draws:render_pipeline",
            "output:render_pipeline",
            "finished:texture",
            "batches:render_bundle",
        ]
    }

    fn passes(&self) -> Vec<Pass> {
        let s = lock(&self.shared);
        let mut passes = self.own_passes();
        // Below internal scale 1, the upscale's two passes; then thin lines and outlines at
        // full size (#386).
        let pass = |name: &str, order, reads, writes, ns_per_px, determinism| Pass {
            name: name.into(),
            place: "upscale",
            order,
            reads,
            writes,
            keeps: Vec::new(),
            resolution: Resolution::Full,
            ns_per_px,
            determinism,
        };
        passes.push(pass(
            UPSCALE_PASS,
            0,
            vec!["slot"],
            vec!["upscaled"],
            0.08,
            Determinism::LiveOnly,
        ));
        passes.push(pass(
            SHARPEN_PASS,
            1,
            vec!["upscaled"],
            vec!["slot"],
            0.04,
            Determinism::LiveOnly,
        ));
        // Or frame history's resolve, from the window into the slot (#173).
        passes.push(Pass {
            writes: vec!["slot", "display depth"],
            keeps: vec![kept("display depth")],
            ..pass(
                history::RESOLVE_PASS,
                1,
                vec!["depth"],
                vec!["slot"],
                0.4,
                Determinism::LiveOnly,
            )
        });
        // #506: the unlit projected insets, under the outlines and labels.
        passes.push(pass(
            inset::UNLIT_PASS,
            2,
            vec!["depth", "ids"],
            vec!["slot"],
            passes::INSET_UNLIT.ns_per_px as f32,
            Determinism::SameMachine,
        ));
        passes.push(pass(
            OUTLINE_PASS,
            2,
            vec!["depth", "display depth"],
            vec!["slot"],
            0.01,
            Determinism::SameMachine,
        ));
        passes.push(pass(
            LABEL_PASS,
            3,
            vec!["depth", "display depth"],
            vec!["slot"],
            0.01,
            Determinism::SameMachine,
        ));
        passes.push(pass(
            crate::targets::lens::LENS_PASS,
            4,
            vec!["slot"],
            vec!["slot"],
            0.05,
            Determinism::LiveOnly,
        ));
        if let Some(after) = s.after.as_ref() {
            passes.extend(after.passes());
        }
        let Some(post) = s.post.as_ref() else {
            return passes;
        };
        passes.push(Pass {
            name: SHADOW_PASS.into(),
            place: "shadows",
            order: 0,
            reads: Vec::new(),
            writes: vec!["shadow"],
            keeps: vec![kept("shadow")],
            resolution: Resolution::Full,
            ns_per_px: passes::SHADOW.ns_per_px as f32,
            determinism: Determinism::SameMachine,
        });
        passes.extend(post.passes());
        passes
    }

    fn build(&mut self, device: &Device) -> Result<(), String> {
        let mut s = lock(&self.shared);
        let planted = s.planted;
        if !planted.builds_on_first_frame {
            let mut renderer = Renderer::sampled(device, planted, s.samples, s.linear);
            renderer.compile_whole(device);
            s.renderer = Some(renderer);
        }
        Ok(())
    }

    fn built_on(&self) -> Option<u64> {
        lock(&self.shared).renderer.as_ref().map(Renderer::epoch)
    }

    fn layers(&mut self, device: &Device, target: &Target) -> Vec<(String, Job)> {
        let mut s = lock(&self.shared);
        let Some((scene, look)) = s.next.clone() else {
            return Vec::new();
        };
        // The planted renderer compiles everything it draws with here, in the frame.
        if s.renderer.is_none() && s.planted.builds_on_first_frame {
            let mut built = Renderer::sampled(device, s.planted, s.samples, s.linear);
            for f in std::mem::take(&mut s.setup) {
                f(&mut built, device);
            }
            s.renderer = Some(built);
        }
        let Shared {
            renderer,
            post,
            after,
            clouds,
            hdr,
            ..
        } = &mut *s;
        let Some(renderer) = renderer.as_mut() else {
            return Vec::new();
        };
        renderer.clouds.clone_from(clouds);
        renderer.hdr.clone_from(hdr);
        // The instances outputs the frame's instancers draw from (#484).
        if let Some(p) = post.as_deref_mut() {
            renderer.feed(p.sources(device));
        }
        renderer.prepare(device, &scene, &look);
        renderer.stage_window(device, &scene);
        renderer.core.lens.open.clone_from(&look.lens);
        crate::targets::lens::jobs(
            renderer,
            device,
            &target.view,
            target.size,
            post.as_deref_mut().map(|p| p as &mut dyn Post),
            after.as_deref_mut().map(|a| a as &mut dyn After),
        )
    }

    fn written(&self, pass: &str, target: &str) -> Option<deep_gpu::trail::Written> {
        let s = lock(&self.shared);
        let posted = (target == "linear")
            .then(|| s.post.as_deref()?.written(pass))
            .flatten();
        match posted {
            Some(texture) => Some(deep_gpu::trail::Written::Texture(texture, 0)),
            None => s.renderer.as_ref()?.written(pass, target),
        }
    }
}

impl Module3 {
    /// scene3d's own passes: geometry and the output.
    fn own_passes(&self) -> Vec<Pass> {
        vec![
            // Instancers above 256 elements, culled per view (#484): a batch's cost is its
            // elements', never its pixels'.
            Pass {
                name: CULL_PASS.into(),
                place: "compute",
                // After the document's own compute, whose kept rows it reads.
                order: u32::MAX,
                reads: Vec::new(),
                writes: vec!["rows"],
                keeps: Vec::new(),
                resolution: Resolution::Full,
                ns_per_px: passes::CULL.ns_per_px as f32,
                determinism: Determinism::SameMachine,
            },
            // The camera's occluders and the depth pyramid built from them (#1637): its cost is the
            // pyramid's, a read of every sample and the levels above.
            Pass {
                name: cull::PYRAMID_PASS.into(),
                place: "compute",
                order: u32::MAX,
                reads: vec!["rows"],
                writes: vec!["rows"],
                keeps: Vec::new(),
                resolution: Resolution::Full,
                ns_per_px: passes::PYRAMID.ns_per_px as f32,
                determinism: Determinism::SameMachine,
            },
            // The fill lights listed cell by cell in the light policy's grid (#1634), when a light
            // or the view changes: its cost is its cells' walk of the lights, never its pixels'.
            Pass {
                name: fill::PASS.into(),
                place: "compute",
                order: u32::MAX,
                reads: Vec::new(),
                writes: vec!["light_lists"],
                keeps: Vec::new(),
                resolution: Resolution::Full,
                ns_per_px: passes::LIGHT_CLUSTERS.ns_per_px as f32,
                determinism: Determinism::SameMachine,
            },
        ]
        .into_iter()
        // The key sun's cascades (#422), each drawn only when its key changed.
        .chain(CASCADE_PASSES.map(|name| Pass {
            name: name.into(),
            place: "shadows",
            order: 1,
            reads: Vec::new(),
            writes: vec!["cascades"],
            keeps: vec![Keep {
                target: "cascades",
                outside: Some("later frames' lighting reads the cascades they don't redraw"),
            }],
            resolution: Resolution::Full,
            ns_per_px: passes::CASCADE.ns_per_px as f32,
            determinism: Determinism::SameMachine,
        }))
        .chain([
            // Local-light shadow maps (#446).
            Pass {
                name: local::PASS.into(),
                place: "shadows",
                order: 2,
                reads: Vec::new(),
                writes: vec!["local_maps"],
                keeps: vec![kept("local_maps")],
                resolution: Resolution::Full,
                ns_per_px: passes::LOCAL_SHADOW.ns_per_px as f32,
                determinism: Determinism::SameMachine,
            },
            Pass {
                name: colored::PASS.into(),
                place: "shadows",
                order: 3,
                reads: vec!["cascades"],
                writes: vec!["tints"],
                keeps: vec![kept("tints")],
                resolution: Resolution::Full,
                ns_per_px: passes::COLORED.ns_per_px as f32,
                determinism: Determinism::SameMachine,
            },
            // One scheduled AO job records prepass, occlusion and blur. This declaration is
            // their aggregate estimate, not the occlusion-only timestamp scope (#2516).
            Pass {
                name: ao::OCCLUSION.into(),
                place: "geometry",
                order: 0,
                reads: Vec::new(),
                writes: vec!["ao"],
                keeps: vec![kept("ao")],
                resolution: Resolution::Full,
                ns_per_px: passes::AO.ns_per_px as f32,
                determinism: Determinism::SameMachine,
            },
            Pass {
                name: GEOMETRY_PASS.into(),
                place: "geometry",
                order: 0,
                reads: vec!["cascades", "local_maps", "ao", "tints"],
                writes: vec!["linear", "ids", "depth"],
                keeps: vec![read_back("depth")],
                resolution: Resolution::Full,
                ns_per_px: 0.5,
                determinism: Determinism::SameMachine,
            },
            Pass {
                name: crate::path::PASS.into(),
                place: "geometry",
                order: 7,
                reads: vec!["depth"],
                writes: vec!["linear"],
                keeps: Vec::new(),
                resolution: Resolution::Full,
                ns_per_px: 0.0,
                determinism: Determinism::SameMachine,
            },
            // #465: the mirror's view and its picture, drawn only while a frame has a mirror.
            Pass {
                name: MIRROR_PASS.into(),
                place: "geometry",
                order: 1,
                reads: vec!["ids"],
                writes: vec!["linear"],
                keeps: Vec::new(),
                resolution: Resolution::Half,
                ns_per_px: passes::MIRROR.ns_per_px as f32,
                determinism: Determinism::SameMachine,
            },
            // #506: each view inset's own view, drawn before the geometry reads it.
            Pass {
                name: inset::VIEW_PASS.into(),
                place: "shadows",
                order: 3,
                reads: Vec::new(),
                writes: Vec::new(),
                keeps: Vec::new(),
                resolution: Resolution::Full,
                ns_per_px: passes::INSET_VIEW.ns_per_px as f32,
                determinism: Determinism::SameMachine,
            },
            // #166: the water's parts, after the mirror's view, drawn only while a frame has water.
            Pass {
                name: WATER_PASS.into(),
                place: "geometry",
                order: 2,
                reads: vec!["linear", "depth"],
                writes: vec!["linear", "ids", "depth"],
                keeps: vec![read_back("depth")],
                resolution: Resolution::Full,
                ns_per_px: passes::WATER.ns_per_px as f32,
                determinism: Determinism::SameMachine,
            },
            Pass {
                name: crate::shafts::SHAFTS_PASS.into(),
                place: "geometry",
                order: 3,
                reads: vec!["depth", "tints"],
                writes: vec!["linear"],
                keeps: Vec::new(),
                resolution: Resolution::Half,
                ns_per_px: passes::SHAFTS.ns_per_px as f32,
                determinism: Determinism::SameMachine,
            },
            Pass {
                name: crate::volumes::FROXEL_PASS.into(),
                place: "shadows",
                order: 4,
                reads: Vec::new(),
                writes: Vec::new(),
                keeps: Vec::new(),
                resolution: Resolution::Full,
                ns_per_px: passes::FROXELS.ns_per_px as f32,
                determinism: Determinism::SameMachine,
            },
            Pass {
                name: crate::volumes::VOLUME_PASS.into(),
                place: "geometry",
                order: 4,
                reads: vec!["depth"],
                writes: vec!["linear"],
                keeps: Vec::new(),
                resolution: Resolution::Half,
                ns_per_px: passes::VOLUMES.ns_per_px as f32,
                determinism: Determinism::SameMachine,
            },
            Pass {
                name: crate::data_volume::DATA_PASS.into(),
                place: "geometry",
                order: 5,
                reads: vec!["depth"],
                writes: vec!["linear"],
                keeps: Vec::new(),
                resolution: Resolution::Full,
                ns_per_px: passes::DATA_VOLUME.ns_per_px as f32,
                determinism: Determinism::SameMachine,
            },
            Pass {
                name: crate::lens_resample::LENS_RESAMPLE_PASS.into(),
                place: "geometry",
                order: 6,
                reads: vec!["linear", "depth", "ids"],
                writes: vec!["linear", "depth", "ids"],
                keeps: Vec::new(),
                resolution: Resolution::Full,
                ns_per_px: passes::LENS_RESAMPLE.ns_per_px as f32,
                determinism: Determinism::SameMachine,
            },
            // #468: depth of field, after geometry and before bloom, only while a frame has one.
            Pass {
                name: dof::DOF_PASS.into(),
                place: "geometry",
                order: 7,
                reads: vec!["linear", "depth"],
                writes: vec!["linear"],
                keeps: Vec::new(),
                resolution: Resolution::Full,
                ns_per_px: passes::DOF.ns_per_px as f32,
                determinism: Determinism::SameMachine,
            },
            Pass {
                name: held_items::HELD_PASS.into(),
                place: "geometry",
                order: 8,
                reads: vec!["linear", "depth", "cascades", "local_maps", "tints"],
                writes: vec!["linear", "ids", "depth"],
                keeps: vec![read_back("depth")],
                resolution: Resolution::Full,
                ns_per_px: passes::HELD.ns_per_px as f32,
                determinism: Determinism::SameMachine,
            },
            // #465: the flare, after the effects' bloom, drawn only while a frame has one.
            Pass {
                name: FLARE_PASS.into(),
                place: "bloom",
                order: u32::MAX,
                reads: vec!["depth"],
                writes: vec!["linear"],
                keeps: Vec::new(),
                resolution: Resolution::Full,
                ns_per_px: passes::FLARE.ns_per_px as f32,
                determinism: Determinism::SameMachine,
            },
            // #971: the look's local tone map, before the output (which its name follows), drawn
            // only while the look has one off its identity.
            Pass {
                name: local_tone::LOCAL_TONE_PASS.into(),
                place: "tone_mapping",
                order: 0,
                reads: vec!["linear"],
                writes: vec!["linear"],
                keeps: Vec::new(),
                resolution: Resolution::Full,
                ns_per_px: passes::LOCAL_TONE.ns_per_px as f32,
                determinism: Determinism::SameMachine,
            },
            Pass {
                name: OUTPUT_PASS.into(),
                place: "tone_mapping",
                order: 0,
                reads: vec!["linear"],
                writes: vec!["slot"],
                keeps: Vec::new(),
                resolution: Resolution::Full,
                ns_per_px: 0.1,
                determinism: Determinism::SameMachine,
            },
            // #177: the HDR surface, live only, after every pass that writes the slot; a frame
            // with no HDR surface doesn't run it.
            Pass {
                name: hdr::HDR_PASS.into(),
                place: "overlays",
                order: u32::MAX,
                reads: vec!["linear", "slot"],
                writes: vec!["hdr surface"],
                keeps: Vec::new(),
                resolution: Resolution::Full,
                ns_per_px: 0.02,
                determinism: Determinism::LiveOnly,
            },
        ])
        .collect()
    }
}

/// Draws one frame offscreen on `device` (a snapshot): BGRA8 bytes, rows top-down; `None` on a
/// backend with no pixels.
pub fn draw_offscreen(
    device: &Device,
    renderer: &mut Renderer,
    scene: &Scene,
    look: &Look3,
    post: Option<&mut dyn Post>,
) -> Option<Vec<u8>> {
    let texture = draw_offscreen_texture(device, renderer, scene, look, post);
    read_texture(device, &texture, scene.size, 4)
}

/// #231: [`draw_offscreen`]'s frame as the texture it is drawn into (BGRA8, the scene's size),
/// which an export hashes and hands on without reading it back.
pub fn draw_offscreen_texture(
    device: &Device,
    renderer: &mut Renderer,
    scene: &Scene,
    look: &Look3,
    mut post: Option<&mut dyn Post>,
) -> wgpu::Texture {
    let size = scene.size;
    let texture = texture2d(
        &device.device,
        "scene3d snapshot",
        size,
        FORMAT,
        wgpu::TextureUsages::RENDER_ATTACHMENT | wgpu::TextureUsages::COPY_SRC,
    );
    // The instances outputs its instancers draw from, as a live frame's (#484, #1719).
    renderer.feed(post.as_mut().map_or(Vec::new(), |p| p.sources(device)));
    renderer.prepare(device, scene, look);
    let mut encoder = device.device.create_command_encoder(&Default::default());
    renderer.core.lens.open.clone_from(&look.lens);
    let slot = texture.counted_view(&Default::default());
    for (_, job) in crate::targets::lens::jobs(renderer, device, &slot, size, post, None) {
        job(&mut encoder);
    }
    device.queue.submit([encoder.finish()]);
    texture
}

pub(crate) fn read_back(target: &'static str) -> Keep {
    Keep {
        target,
        outside: Some("picks, look regions and view depth read it back after the frame"),
    }
}

pub(crate) fn kept(target: &'static str) -> Keep {
    Keep {
        target,
        outside: None,
    }
}

pub(crate) fn inner_pass(
    name: &str,
    order: u32,
    reads: Vec<&'static str>,
    writes: Vec<&'static str>,
    keeps: Vec<Keep>,
) -> Pass {
    Pass {
        name: name.into(),
        place: "geometry",
        order,
        reads,
        writes,
        keeps,
        resolution: Resolution::Full,
        ns_per_px: 0.0,
        determinism: Determinism::SameMachine,
    }
}
