//! Instancers above 256 elements culled on the GPU (issue #484; canvas primitives: Instance
//! `instance@1`). Each (prototype, material) batch keeps its records in one buffer. For each view
//! it draws into, a compute pass flags the rows whose bounds reach the view, `compact` keeps them
//! in index order as that view's row list and the count lands in the view's indirect arguments.
//! The vertex stage reads each row's record from storage, so a view costs 4 B a survivor. A view
//! runs again only when its clip or the batch's records change, and nothing reads a count back.
//!
//! Issue #1637: with occlusion on, the camera's frustum list is a step, not the draw. A prepass
//! draws the occluders it kept, a depth pyramid is built from that depth, and each row of the
//! frustum list is tested by its bounds' screen rectangle and nearest depth against it, then
//! compacted in index order into the list the camera draws. Everything is this frame's, so the
//! draw set never depends on an earlier frame. Shadow maps and cascades keep their own lists.

use std::sync::Arc;

use deep_gpu::counted::CountedView as _;
use deep_gpu::counted::Written;
use deep_gpu::degradations::Pipelined as _;
use deep_gpu::device::Device;
use deep_gpu::side::beside;
use deep_gpu::structural::{Plan, Structural};

const SOURCE: &str = include_str!("cull.wgsl");
const PYRAMID: &str = include_str!("pyramid.wgsl");
/// The pyramid's pass, timed and priced under this name (#1637).
pub use deep_canvas_scene3d::module::PYRAMID_PASS;
/// Rows a dispatch's workgroup covers.
const WORKGROUP: u32 = 256;
/// A batch's views: the camera, the key light's fitted map and the sun's four cascades.
pub const VIEWS: usize = 6;
pub const CAMERA: usize = 0;
pub const KEY_MAP: usize = 1;
pub const CASCADES: usize = 2;
/// An indexed indirect draw's arguments, in bytes: index count, instance count, first index,
/// base vertex, first instance.
pub const ARGS: u64 = 20;
const INSTANCE_COUNT: u64 = 4;
const ELEMENTS: u32 = 3;
const CYCLE: u32 = 4;

/// The planted wrong programs: each reachable only from a test.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Plants {
    /// Tests each element's center, never its bounds.
    pub centers: bool,
    /// Compacts in reverse index order.
    pub reversed: bool,
    /// An instances output's draw takes row r as element r, not the element at the step's r.
    pub row_as_element: bool,
    /// #1637: the occlusion test reads each row's centre alone, never its bounds.
    pub occlusion_by_centre: bool,
    pub compact_writes_rows_plus_one: bool,
    pub draw_takes_count_unbounded: bool,
}

pub const PLANTED: [&str; 2] = ["compact_rows_plus_one", "draw_count_unbounded"];

/// An instances output with a count (#484): the instancer it draws, the rows its compact step
/// keeps and their count, all written earlier in the frame.
#[derive(Clone)]
pub struct Source {
    pub instancer: String,
    pub rows: wgpu::Buffer,
    pub count: wgpu::Buffer,
}

deep_gpu::paired! { params: "cull.wgsl", Params;
#[repr(C)]
#[derive(Clone, Copy, bytemuck::Pod, bytemuck::Zeroable)]
struct Params {
    planes: [[f32; 4]; 6],
    lo: [f32; 4],
    hi: [f32; 4],
    n: u32,
    centers: u32,
    reversed: u32,
    row_as_element: u32,
}
}

/// The six planes a clip matrix (column-major) holds, each `q` with `q · (x, y, z, 1) ≥ 0` inside:
/// −w ≤ x ≤ w, −w ≤ y ≤ w, 0 ≤ z ≤ w.
pub fn column_major(rows: &[[f64; 4]; 4]) -> [f64; 16] {
    std::array::from_fn(|i| rows[i % 4][i / 4])
}

pub(crate) fn planes_of(view: usize, clip: &[f64; 16]) -> [[f64; 4]; 6] {
    let [left, right, low, high, nearest, farthest] = planes(clip);
    let lets_all_through = [0.0, 0.0, 0.0, 1.0];
    let nearest = if view < CASCADES {
        nearest
    } else {
        lets_all_through
    };
    [left, right, low, high, nearest, farthest]
}

pub fn planes(clip: &[f64; 16]) -> [[f64; 4]; 6] {
    let row = |r: usize| [clip[r], clip[4 + r], clip[8 + r], clip[12 + r]];
    let (x, y, z, w) = (row(0), row(1), row(2), row(3));
    let add = |a: [f64; 4], b: [f64; 4], k: f64| std::array::from_fn(|i| a[i] + k * b[i]);
    [
        add(w, x, 1.0),
        add(w, x, -1.0),
        add(w, y, 1.0),
        add(w, y, -1.0),
        z,
        add(w, z, -1.0),
    ]
}

/// The f64 test the GPU's kept set always contains: whether bounds `lo..hi`, placed by `m`, reach
/// the inside of every plane.
pub fn reaches(planes: &[[f64; 4]; 6], m: &[[f64; 4]; 3], [lo, hi]: &[[f64; 3]; 2]) -> bool {
    let c: [f64; 3] = std::array::from_fn(|k| (lo[k] + hi[k]) * 0.5);
    let h: [f64; 3] = std::array::from_fn(|k| (hi[k] - lo[k]) * 0.5);
    let at: [f64; 3] =
        std::array::from_fn(|r| m[r][0] * c[0] + m[r][1] * c[1] + m[r][2] * c[2] + m[r][3]);
    let reach: [f64; 3] =
        std::array::from_fn(|r| m[r][0].abs() * h[0] + m[r][1].abs() * h[1] + m[r][2].abs() * h[2]);
    planes.iter().all(|q| {
        (0..3)
            .map(|k| q[k] * at[k] + q[k].abs() * reach[k])
            .sum::<f64>()
            + q[3]
            >= 0.0
    })
}

/// The pipelines, built once per device.
pub struct Kernels {
    pipeline: wgpu::ComputePipeline,
    kept: wgpu::ComputePipeline,
    draw_count: wgpu::ComputePipeline,
    /// #1637: the occlusion test, its two groups' layouts, and the pyramid's three steps.
    occlude: wgpu::ComputePipeline,
    occlude_rows: wgpu::BindGroupLayout,
    occlude_pyramid: wgpu::BindGroupLayout,
    first_ms: (wgpu::ComputePipeline, wgpu::BindGroupLayout),
    first: (wgpu::ComputePipeline, wgpu::BindGroupLayout),
    down: (wgpu::ComputePipeline, wgpu::BindGroupLayout),
    structural: Structural,
    /// The vertex stage's group of a batch's records.
    pub records: wgpu::BindGroupLayout,
    still: wgpu::Buffer,
}

pub fn record_entries() -> [wgpu::BindGroupLayoutEntry; 2] {
    [ELEMENTS, CYCLE].map(|binding| wgpu::BindGroupLayoutEntry {
        binding,
        visibility: wgpu::ShaderStages::VERTEX,
        ty: wgpu::BindingType::Buffer {
            ty: wgpu::BufferBindingType::Storage { read_only: true },
            has_dynamic_offset: false,
            min_binding_size: None,
        },
        count: None,
    })
}

pub fn records(d: &deep_gpu::counted::Wgpu) -> wgpu::BindGroupLayout {
    d.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
        label: Some("scene3d element records"),
        entries: &record_entries(),
    })
}

impl Kernels {
    pub fn new(d: &deep_gpu::counted::Wgpu, records: wgpu::BindGroupLayout) -> Kernels {
        let module = d.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some("scene3d cull"),
            source: wgpu::ShaderSource::Wgsl(SOURCE.into()),
        });
        let pipe = |entry: &str| {
            d.create_compute_pipeline(&wgpu::ComputePipelineDescriptor {
                label: Some(entry),
                layout: None,
                module: &module,
                entry_point: Some(entry),
                compilation_options: Default::default(),
                cache: None,
            })
        };
        let still = d.create_buffer_init(&wgpu::util::BufferInitDescriptor {
            label: Some("scene3d still cycle"),
            contents: &[0; 32],
            usage: wgpu::BufferUsages::STORAGE,
        });
        let pyramid = d.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some(PYRAMID_PASS),
            source: wgpu::ShaderSource::Wgsl(PYRAMID.into()),
        });
        let layout = |label: &str, entries: &[wgpu::BindGroupLayoutEntry]| {
            d.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
                label: Some(label),
                entries,
            })
        };
        let explicit =
            |module: &wgpu::ShaderModule, entry: &str, groups: &[&wgpu::BindGroupLayout]| {
                let groups: Vec<Option<&wgpu::BindGroupLayout>> =
                    groups.iter().map(|g| Some(*g)).collect();
                let layout = d.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
                    label: Some(entry),
                    bind_group_layouts: &groups,
                    immediate_size: 0,
                });
                d.create_compute_pipeline(&wgpu::ComputePipelineDescriptor {
                    label: Some(entry),
                    layout: Some(&layout),
                    module,
                    entry_point: Some(entry),
                    compilation_options: Default::default(),
                    cache: None,
                })
            };
        let occlude_rows = layout(
            "scene3d occlusion rows",
            &[
                buffer(0, wgpu::BufferBindingType::Uniform),
                buffer(1, wgpu::BufferBindingType::Storage { read_only: true }),
                buffer(2, wgpu::BufferBindingType::Storage { read_only: false }),
                buffer(7, wgpu::BufferBindingType::Storage { read_only: true }),
                buffer(8, wgpu::BufferBindingType::Storage { read_only: true }),
            ],
        );
        let occlude_pyramid = layout(
            "scene3d occlusion pyramid",
            &[
                buffer(0, wgpu::BufferBindingType::Uniform),
                texture(
                    1,
                    wgpu::TextureSampleType::Float { filterable: false },
                    false,
                ),
            ],
        );
        let step = |entry: &str, input: wgpu::BindGroupLayoutEntry| {
            let l = layout(entry, &[input, level_out()]);
            (explicit(&pyramid, entry, &[&l]), l)
        };
        let float = wgpu::TextureSampleType::Float { filterable: false };
        let (([pipeline, kept, draw_count], occlude), ((first_ms, first), (down, structural))) =
            beside(
                || {
                    let occluded = [&occlude_rows, &occlude_pyramid];
                    beside(
                        || ["cull", "cull_kept", "draw_count"].map(pipe),
                        || explicit(&module, "occlude", &occluded),
                    )
                },
                || {
                    let depth = wgpu::TextureSampleType::Depth;
                    beside(
                        || {
                            beside(
                                || step("pyramid_first_ms", texture(0, depth, true)),
                                || step("pyramid_first", texture(3, depth, false)),
                            )
                        },
                        || {
                            beside(
                                || step("pyramid_down", texture(2, float, false)),
                                || Structural::new(d),
                            )
                        },
                    )
                },
            );
        Kernels {
            pipeline,
            kept,
            draw_count,
            occlude,
            occlude_rows,
            occlude_pyramid,
            first_ms,
            first,
            down,
            structural,
            records,
            still,
        }
    }
}

fn buffer(binding: u32, ty: wgpu::BufferBindingType) -> wgpu::BindGroupLayoutEntry {
    wgpu::BindGroupLayoutEntry {
        binding,
        visibility: wgpu::ShaderStages::COMPUTE,
        ty: wgpu::BindingType::Buffer {
            ty,
            has_dynamic_offset: false,
            min_binding_size: None,
        },
        count: None,
    }
}

fn texture(
    binding: u32,
    sample_type: wgpu::TextureSampleType,
    multisampled: bool,
) -> wgpu::BindGroupLayoutEntry {
    wgpu::BindGroupLayoutEntry {
        binding,
        visibility: wgpu::ShaderStages::COMPUTE,
        ty: wgpu::BindingType::Texture {
            sample_type,
            view_dimension: wgpu::TextureViewDimension::D2,
            multisampled,
        },
        count: None,
    }
}

fn level_out() -> wgpu::BindGroupLayoutEntry {
    wgpu::BindGroupLayoutEntry {
        binding: 1,
        visibility: wgpu::ShaderStages::COMPUTE,
        ty: wgpu::BindingType::StorageTexture {
            access: wgpu::StorageTextureAccess::WriteOnly,
            format: wgpu::TextureFormat::R32Float,
            view_dimension: wgpu::TextureViewDimension::D2,
        },
        count: None,
    }
}

/// One view's list, arguments and the pass that writes them.
pub struct View {
    pub rows: wgpu::Buffer,
    pub args: wgpu::Buffer,
    pub count: wgpu::Buffer,
    params: wgpu::Buffer,
    /// What the params last uploaded (#1903).
    written: Written,
    bind: wgpu::BindGroup,
    plan: Arc<Plan>,
    draw_count: DrawCount,
    /// What its list was culled from.
    key: Option<u64>,
}

#[derive(Clone)]
struct DrawCount {
    pipeline: wgpu::ComputePipeline,
    bind: wgpu::BindGroup,
    count: wgpu::Buffer,
    args: wgpu::Buffer,
    rows_plus_one: Option<wgpu::Buffer>,
    unbounded: bool,
}

impl DrawCount {
    fn under(&mut self, d: &deep_gpu::counted::Wgpu, rows: u32, plants: Plants) -> DrawCount {
        if plants.compact_writes_rows_plus_one && self.rows_plus_one.is_none() {
            self.rows_plus_one = Some(deep_gpu::alloc::outside(|| {
                d.create_buffer_init(&wgpu::util::BufferInitDescriptor {
                    label: Some("scene3d planted count"),
                    contents: bytemuck::bytes_of(&(rows + 1)),
                    usage: wgpu::BufferUsages::COPY_SRC,
                })
            }));
        }
        self.unbounded = plants.draw_takes_count_unbounded;
        self.clone()
    }

    fn record(&self, encoder: &mut wgpu::CommandEncoder) {
        if let Some(rows_plus_one) = &self.rows_plus_one {
            encoder.copy_buffer_to_buffer(rows_plus_one, 0, &self.count, 0, 4);
        }
        if self.unbounded {
            encoder.copy_buffer_to_buffer(&self.count, 0, &self.args, INSTANCE_COUNT, 4);
            return;
        }
        let mut pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor {
            label: Some("scene3d draw count"),
            timestamp_writes: None,
        });
        pass.uses(&self.pipeline);
        pass.set_bind_group(0, &self.bind, &[]);
        pass.dispatch_workgroups(1, 1, 1);
    }
}

/// A batch's GPU cull, made once for its records buffer.
pub struct Culled {
    /// The records' allocation and how many this was made for.
    pub made_for: (u64, u32),
    pub records: wgpu::BindGroup,
    records_and_cycle: [wgpu::Buffer; 2],
    pub(crate) ao_shaded: Option<(u64, wgpu::BindGroup)>,
    pub(crate) cycle: Option<wgpu::Buffer>,
    flags: wgpu::Buffer,
    /// What `compact` keeps from: every row in index order, or, drawn from an instances output,
    /// each kept place's row.
    identity: wgpu::Buffer,
    index_count: u32,
    /// How many flags a cull writes: the batch's rows, or the step's kept places.
    flagged: u32,
    /// The instances output it draws from: its source and each element's row in this batch.
    kept: Option<(Source, wgpu::Buffer)>,
    pub views: [Option<View>; VIEWS],
    /// #1637: a view culled by occlusion too: its frustum list, which the prepass draws and the
    /// occlusion test reads, and the test that compacts what may show into `views`.
    pub frustum: [Option<View>; VIEWS],
    tests: [Option<Test>; VIEWS],
}

/// A view's occlusion test: its flags, its rows' group and its compaction into the view's list.
struct Test {
    bind: wgpu::BindGroup,
    plan: Arc<Plan>,
    groups: u32,
}

/// One view's occlusion test this frame, recorded after the pyramid is built (#1637).
pub struct Occlude {
    pipeline: wgpu::ComputePipeline,
    bind: wgpu::BindGroup,
    plan: Arc<Plan>,
    groups: u32,
    /// `None` on #484's planted path, whose arguments come from the CPU.
    draw_count: Option<DrawCount>,
}

impl Occlude {
    /// What it writes, cleared before the frame's timed passes.
    pub fn clear(&self, encoder: &mut wgpu::CommandEncoder) {
        self.plan.clear(encoder);
    }

    /// The test against `pyramid`, then the compaction and the draw's count.
    pub fn record(
        &self,
        encoder: &mut wgpu::CommandEncoder,
        pyramid: &Pyramid,
        writes: Option<wgpu::ComputePassTimestampWrites<'_>>,
    ) {
        {
            deep_gpu::counted::compute_pass();
            let mut pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor {
                label: Some("scene3d occlusion"),
                timestamp_writes: deep_gpu::structural::spanned(writes.as_ref(), 0, 1),
            });
            pass.uses(&self.pipeline);
            pass.set_bind_group(0, &self.bind, &[]);
            pass.set_bind_group(1, &pyramid.test, &[]);
            pass.dispatch_workgroups(self.groups, 1, 1);
        }
        let end = deep_gpu::structural::spanned(writes.as_ref(), 1, 1);
        self.plan.dispatch_spanned(encoder, end);
        if let Some(draw_count) = &self.draw_count {
            draw_count.record(encoder);
        }
    }
}

/// One view's cull, recorded into the frame's first encoder.
pub struct Run {
    pipeline: wgpu::ComputePipeline,
    bind: wgpu::BindGroup,
    plan: Arc<Plan>,
    groups: u32,
    /// `None` on the planted path, whose arguments come from the CPU.
    draw_count: Option<DrawCount>,
}

impl Run {
    /// `runs` timed as one under `writes`, their clears first: on Metal a pass's timestamps read
    /// 0 right after a clear, and a query left unwritten starts the frame's span at 0.
    pub fn record_all(
        runs: &[Run],
        encoder: &mut wgpu::CommandEncoder,
        writes: Option<wgpu::ComputePassTimestampWrites<'_>>,
    ) {
        for run in runs {
            run.plan.clear(encoder);
        }
        let last = runs.len().saturating_sub(1);
        for (k, run) in runs.iter().enumerate() {
            let begin = writes
                .as_ref()
                .filter(|_| k == 0)
                .map(|w| w.beginning_of_pass_write_index);
            let end = writes
                .as_ref()
                .filter(|_| k == last)
                .map(|w| w.end_of_pass_write_index);
            let part = writes.as_ref().map(|w| wgpu::ComputePassTimestampWrites {
                query_set: w.query_set,
                beginning_of_pass_write_index: begin.flatten(),
                end_of_pass_write_index: end.flatten(),
            });
            run.passes(encoder, part);
        }
    }

    /// The flags pass writes `writes`' beginning, the compaction's last pass its end.
    fn passes(
        &self,
        encoder: &mut wgpu::CommandEncoder,
        writes: Option<wgpu::ComputePassTimestampWrites<'_>>,
    ) {
        {
            deep_gpu::counted::compute_pass();
            let mut pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor {
                label: Some("scene3d cull"),
                timestamp_writes: writes
                    .as_ref()
                    .and_then(|w| deep_gpu::structural::spanned(Some(w), 0, 1)),
            });
            pass.uses(&self.pipeline);
            pass.set_bind_group(0, &self.bind, &[]);
            pass.dispatch_workgroups(self.groups, 1, 1);
        }
        let end = writes
            .as_ref()
            .and_then(|w| deep_gpu::structural::spanned(Some(w), 1, 1));
        self.plan.dispatch_spanned(encoder, end);
        if let Some(draw_count) = &self.draw_count {
            draw_count.record(encoder);
        }
    }
}

fn storage(
    d: &deep_gpu::counted::Wgpu,
    label: &str,
    n: u32,
    usage: wgpu::BufferUsages,
) -> wgpu::Buffer {
    d.create_buffer(&wgpu::BufferDescriptor {
        label: Some(label),
        size: u64::from(n.max(1)) * 4,
        usage: wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_DST | usage,
        mapped_at_creation: false,
    })
}

/// A draw's indirect arguments, its instance count 0 until a cull writes it.
pub fn indirect_args(d: &deep_gpu::counted::Wgpu, index_count: u32) -> wgpu::Buffer {
    d.create_buffer_init(&wgpu::util::BufferInitDescriptor {
        label: Some("scene3d indirect draw"),
        contents: bytemuck::cast_slice(&[index_count, 0, 0, 0, 0]),
        usage: wgpu::BufferUsages::INDIRECT
            | wgpu::BufferUsages::STORAGE
            | wgpu::BufferUsages::COPY_DST
            | wgpu::BufferUsages::COPY_SRC,
    })
}

fn record_bindings_of([records, cycle]: &[wgpu::Buffer; 2]) -> [wgpu::BindGroupEntry<'_>; 2] {
    [(ELEMENTS, records), (CYCLE, cycle)].map(|(binding, buffer)| wgpu::BindGroupEntry {
        binding,
        resource: buffer.as_entire_binding(),
    })
}

impl Culled {
    pub fn new(
        d: &deep_gpu::counted::Wgpu,
        kernels: &Kernels,
        (records, cycle): (&wgpu::Buffer, Option<&wgpu::Buffer>),
        made_for: (u64, u32),
        index_count: u32,
        reversed: bool,
        kept: Option<(Source, &[u32])>,
    ) -> Culled {
        let n = made_for.1;
        let order: Vec<u32> = if reversed {
            (0..n).rev().collect()
        } else {
            (0..n).collect()
        };
        // Each element's row in this batch, by its row in the instancer.
        let kept = kept.map(|(source, elements)| {
            let mut row_of = vec![u32::MAX; elements.iter().max().map_or(1, |e| *e as usize + 1)];
            for (row, element) in elements.iter().enumerate() {
                row_of[*element as usize] = row as u32;
            }
            let map = d.create_buffer_init(&wgpu::util::BufferInitDescriptor {
                label: Some("scene3d element rows"),
                contents: bytemuck::cast_slice(&row_of),
                usage: wgpu::BufferUsages::STORAGE,
            });
            (source, map)
        });
        let flagged = kept.as_ref().map_or(n, |(s, _)| (s.rows.size() / 4) as u32);
        let records_and_cycle = [records.clone(), cycle.unwrap_or(&kernels.still).clone()];
        Culled {
            made_for,
            records: d.create_bind_group(&wgpu::BindGroupDescriptor {
                label: Some("scene3d element records"),
                layout: &kernels.records,
                entries: &record_bindings_of(&records_and_cycle),
            }),
            records_and_cycle,
            ao_shaded: None,
            cycle: cycle.cloned(),
            flags: storage(
                d,
                "scene3d cull flags",
                flagged,
                wgpu::BufferUsages::empty(),
            ),
            identity: match &kept {
                Some(_) => storage(
                    d,
                    "scene3d kept places",
                    flagged,
                    wgpu::BufferUsages::empty(),
                ),
                None => d.create_buffer_init(&wgpu::util::BufferInitDescriptor {
                    label: Some("scene3d cull rows"),
                    contents: bytemuck::cast_slice(&order),
                    usage: wgpu::BufferUsages::STORAGE,
                }),
            },
            index_count,
            flagged,
            kept,
            views: Default::default(),
            frustum: Default::default(),
            tests: Default::default(),
        }
    }

    pub fn record_bindings(&self) -> [wgpu::BindGroupEntry<'_>; 2] {
        record_bindings_of(&self.records_and_cycle)
    }

    /// Whether it draws from an instances output.
    pub fn from_output(&self) -> bool {
        self.kept.is_some()
    }

    /// Makes view `k`'s list and arguments, which stay its own while this cull lasts.
    pub fn view(
        &mut self,
        d: &deep_gpu::counted::Wgpu,
        kernels: &Kernels,
        records: &wgpu::Buffer,
        k: usize,
    ) {
        if self.views[k].is_none() {
            self.views[k] = Some(self.make_view(d, kernels, records));
        }
    }

    /// Makes view `k`'s frustum list and its occlusion test, beside its list (#1637).
    fn occluded_view(
        &mut self,
        d: &deep_gpu::counted::Wgpu,
        kernels: &Kernels,
        records: &wgpu::Buffer,
        k: usize,
    ) {
        self.view(d, kernels, records, k);
        if self.frustum[k].is_none() {
            self.frustum[k] = Some(self.make_view(d, kernels, records));
        }
        if self.tests[k].is_some() {
            return;
        }
        let (Some(frustum), Some(view)) = (&self.frustum[k], &self.views[k]) else {
            return;
        };
        let n = self.made_for.1;
        let flags = storage(d, "scene3d occlusion flags", n, wgpu::BufferUsages::empty());
        fn entry(binding: u32, buffer: &wgpu::Buffer) -> wgpu::BindGroupEntry<'_> {
            wgpu::BindGroupEntry {
                binding,
                resource: buffer.as_entire_binding(),
            }
        }
        let bind = d.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some("scene3d occlusion rows"),
            layout: &kernels.occlude_rows,
            entries: &[
                entry(0, &frustum.params),
                entry(1, records),
                entry(2, &flags),
                entry(7, &frustum.rows),
                entry(8, &frustum.count),
            ],
        });
        let plan = kernels
            .structural
            .compact(d, &frustum.rows, &flags, &view.rows, &view.count, n);
        self.tests[k] = Some(Test {
            bind,
            plan: Arc::new(plan),
            groups: n.div_ceil(WORKGROUP),
        });
    }

    fn make_view(
        &self,
        d: &deep_gpu::counted::Wgpu,
        kernels: &Kernels,
        records: &wgpu::Buffer,
    ) -> View {
        let n = self.made_for.1;
        let rows = storage(
            d,
            "scene3d culled rows",
            n,
            wgpu::BufferUsages::VERTEX | wgpu::BufferUsages::COPY_SRC,
        );
        let count = storage(d, "scene3d culled count", 1, wgpu::BufferUsages::COPY_SRC);
        let params = d.create_buffer(&wgpu::BufferDescriptor {
            label: Some("scene3d cull params"),
            size: std::mem::size_of::<Params>() as u64,
            usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        fn entry(binding: u32, buffer: &wgpu::Buffer) -> wgpu::BindGroupEntry<'_> {
            wgpu::BindGroupEntry {
                binding,
                resource: buffer.as_entire_binding(),
            }
        }
        let mut entries = vec![entry(0, &params), entry(1, records), entry(2, &self.flags)];
        if let Some((source, row_of)) = &self.kept {
            entries.extend([
                entry(3, &source.rows),
                entry(4, &source.count),
                entry(5, row_of),
                entry(6, &self.identity),
            ]);
        }
        let pipeline = match self.kept {
            Some(_) => &kernels.kept,
            None => &kernels.pipeline,
        };
        let bind = d.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some("scene3d cull"),
            layout: &pipeline.get_bind_group_layout(0),
            entries: &entries,
        });
        let plan =
            kernels
                .structural
                .compact(d, &self.identity, &self.flags, &rows, &count, self.flagged);
        let args = indirect_args(d, self.index_count);
        let listed = wgpu::BindGroupEntry {
            binding: 10,
            resource: wgpu::BindingResource::Buffer(wgpu::BufferBinding {
                buffer: &rows,
                offset: 0,
                size: wgpu::BufferSize::new(u64::from(n.max(1)) * 4),
            }),
        };
        let draw_count = DrawCount {
            pipeline: kernels.draw_count.clone(),
            bind: d.create_bind_group(&wgpu::BindGroupDescriptor {
                label: Some("scene3d draw count"),
                layout: &kernels.draw_count.get_bind_group_layout(0),
                entries: &[entry(9, &count), listed, entry(11, &args)],
            }),
            count: count.clone(),
            args: args.clone(),
            rows_plus_one: None,
            unbounded: false,
        };
        View {
            args,
            rows,
            count,
            params,
            written: Written::default(),
            bind,
            plan: Arc::new(plan),
            draw_count,
            key: None,
        }
    }

    /// Makes view `k`'s list current for `clip` and the records at `revision`: the run that
    /// culls it when it's stale. With `occluded` (#1637), the run writes the view's frustum list,
    /// and the test that keeps what may show from it into the view's list runs every frame.
    #[allow(clippy::too_many_arguments)]
    pub fn cull(
        &mut self,
        device: &Device,
        kernels: &Kernels,
        records: &wgpu::Buffer,
        k: usize,
        clip: &[f64; 16],
        revision: u64,
        bounds: &[[f64; 3]; 2],
        plants: Plants,
        count_read_back: bool,
        occluded: bool,
    ) -> (Option<Run>, Option<Occlude>) {
        use std::hash::{Hash, Hasher};
        let mut h = std::collections::hash_map::DefaultHasher::new();
        clip.map(f64::to_bits).hash(&mut h);
        revision.hash(&mut h);
        let key = h.finish();
        let d = &device.device;
        deep_gpu::alloc::outside(|| {
            if occluded {
                self.occluded_view(d, kernels, records, k)
            } else {
                self.view(d, kernels, records, k)
            }
        });
        let rows = self.made_for.1;
        let test = if occluded {
            let draw_count = self.views[k].as_mut().map(|v| {
                v.key = None;
                v.draw_count.under(d, rows, plants)
            });
            match (&self.tests[k], draw_count) {
                (Some(t), Some(draw_count)) => Some(Occlude {
                    pipeline: kernels.occlude.clone(),
                    bind: t.bind.clone(),
                    plan: t.plan.clone(),
                    groups: t.groups,
                    draw_count: (!count_read_back).then_some(draw_count),
                }),
                _ => None,
            }
        } else {
            None
        };
        let run = self.frustum_run(
            device,
            kernels,
            k,
            clip,
            key,
            bounds,
            plants,
            count_read_back,
            occluded,
        );
        (run, test)
    }

    #[allow(clippy::too_many_arguments)]
    fn frustum_run(
        &mut self,
        device: &Device,
        kernels: &Kernels,
        k: usize,
        clip: &[f64; 16],
        key: u64,
        bounds: &[[f64; 3]; 2],
        plants: Plants,
        count_read_back: bool,
        occluded: bool,
    ) -> Option<Run> {
        let n = self.flagged;
        let rows = self.made_for.1;
        let view = if occluded {
            self.frustum[k].as_mut()?
        } else {
            self.views[k].as_mut()?
        };
        // What an operator kept can change with no change the CPU sees.
        if view.key == Some(key) && self.kept.is_none() {
            return None;
        }
        view.key = Some(key);
        let [lo, hi] = bounds;
        let params = Params {
            planes: planes_of(k, clip).map(|q| q.map(|v| v as f32)),
            lo: [lo[0] as f32, lo[1] as f32, lo[2] as f32, 0.0],
            hi: [hi[0] as f32, hi[1] as f32, hi[2] as f32, 0.0],
            n,
            centers: u32::from(plants.centers),
            reversed: u32::from(plants.reversed),
            row_as_element: u32::from(plants.row_as_element),
        };
        deep_gpu::alloc::outside(|| {
            device
                .queue
                .write_changed(&view.params, &view.written, bytemuck::bytes_of(&params))
        });
        Some(Run {
            pipeline: match self.kept {
                Some(_) => kernels.kept.clone(),
                None => kernels.pipeline.clone(),
            },
            bind: view.bind.clone(),
            plan: view.plan.clone(),
            groups: n.div_ceil(WORKGROUP),
            draw_count: (!count_read_back)
                .then(|| view.draw_count.under(&device.device, rows, plants)),
        })
    }

    /// View `k`'s list from the CPU's f64 cull: the reference a GPU frame is judged against.
    pub fn write_kept(
        &mut self,
        device: &Device,
        kernels: &Kernels,
        records: &wgpu::Buffer,
        k: usize,
        kept: &[u32],
    ) {
        deep_gpu::alloc::outside(|| {
            self.view(&device.device, kernels, records, k);
            if let Some(view) = &self.views[k] {
                device
                    .queue
                    .write_buffer(&view.rows, 0, bytemuck::cast_slice(kept));
                device.queue.write_buffer(
                    &view.args,
                    INSTANCE_COUNT,
                    bytemuck::bytes_of(&(kept.len() as u32)),
                );
            }
        });
    }
}

deep_gpu::paired! { occlusion_params: "cull.wgsl", Occlusion;
#[repr(C)]
#[derive(Clone, Copy, bytemuck::Pod, bytemuck::Zeroable)]
struct OcclusionParams {
    clip: [[f32; 4]; 4],
    size: [f32; 2],
    levels: u32,
    centre: u32,
}
}

/// The camera's prepass depth and the pyramid built from it each frame (#1637), at the frame's
/// internal size and sample count.
pub struct Pyramid {
    pub size: [u32; 2],
    pub samples: u32,
    pub depth: wgpu::TextureView,
    levels: u32,
    first: (wgpu::ComputePipeline, wgpu::BindGroup),
    down: wgpu::ComputePipeline,
    downs: Vec<wgpu::BindGroup>,
    uniform: wgpu::Buffer,
    /// What the uniform last uploaded (#1903).
    written: Written,
    /// The occlusion test's group 1: the camera and the pyramid.
    test: wgpu::BindGroup,
}

impl Pyramid {
    pub fn new(
        d: &deep_gpu::counted::Wgpu,
        kernels: &Kernels,
        size: [u32; 2],
        samples: u32,
        depth: &wgpu::TextureView,
        own: bool,
    ) -> Pyramid {
        let [w, h] = size.map(|v| v.max(1));
        let levels = 32 - w.max(h).leading_zeros();
        let extent = |depth| wgpu::Extent3d {
            width: w,
            height: h,
            depth_or_array_layers: depth,
        };
        let owned = own.then(|| {
            d.create_texture(&wgpu::TextureDescriptor {
                label: Some("scene3d occluders' depth"),
                size: extent(1),
                mip_level_count: 1,
                sample_count: samples,
                dimension: wgpu::TextureDimension::D2,
                format: crate::DEPTH,
                usage: wgpu::TextureUsages::RENDER_ATTACHMENT
                    | wgpu::TextureUsages::TEXTURE_BINDING,
                view_formats: &[],
            })
            .counted_view(&Default::default())
        });
        let depth = owned.as_ref().unwrap_or(depth);
        let texture = d.create_texture(&wgpu::TextureDescriptor {
            label: Some(PYRAMID_PASS),
            size: extent(1),
            mip_level_count: levels,
            sample_count: 1,
            dimension: wgpu::TextureDimension::D2,
            format: wgpu::TextureFormat::R32Float,
            usage: wgpu::TextureUsages::STORAGE_BINDING | wgpu::TextureUsages::TEXTURE_BINDING,
            view_formats: &[],
        });
        let levels_views: Vec<wgpu::TextureView> = (0..levels)
            .map(|l| {
                texture.counted_view(&wgpu::TextureViewDescriptor {
                    base_mip_level: l,
                    mip_level_count: Some(1),
                    ..Default::default()
                })
            })
            .collect();
        let level = |l: u32| &levels_views[l as usize];
        let group = |layout: &wgpu::BindGroupLayout,
                     input: (u32, &wgpu::TextureView),
                     out: &wgpu::TextureView| {
            d.create_bind_group(&wgpu::BindGroupDescriptor {
                label: Some(PYRAMID_PASS),
                layout,
                entries: &[
                    wgpu::BindGroupEntry {
                        binding: input.0,
                        resource: wgpu::BindingResource::TextureView(input.1),
                    },
                    wgpu::BindGroupEntry {
                        binding: 1,
                        resource: wgpu::BindingResource::TextureView(out),
                    },
                ],
            })
        };
        let first = if samples > 1 {
            (
                kernels.first_ms.0.clone(),
                group(&kernels.first_ms.1, (0, depth), level(0)),
            )
        } else {
            (
                kernels.first.0.clone(),
                group(&kernels.first.1, (3, depth), level(0)),
            )
        };
        let downs = (1..levels)
            .map(|l| group(&kernels.down.1, (2, level(l - 1)), level(l)))
            .collect();
        let uniform = d.create_buffer(&wgpu::BufferDescriptor {
            label: Some("scene3d occlusion"),
            size: std::mem::size_of::<OcclusionParams>() as u64,
            usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        let all = texture.counted_view(&Default::default());
        let test = d.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some("scene3d occlusion pyramid"),
            layout: &kernels.occlude_pyramid,
            entries: &[
                wgpu::BindGroupEntry {
                    binding: 0,
                    resource: uniform.as_entire_binding(),
                },
                wgpu::BindGroupEntry {
                    binding: 1,
                    resource: wgpu::BindingResource::TextureView(&all),
                },
            ],
        });
        Pyramid {
            size: [w, h],
            samples,
            depth: depth.clone(),
            levels,
            first,
            down: kernels.down.0.clone(),
            downs,
            uniform,
            written: Written::default(),
            test,
        }
    }

    /// The camera the test projects with this frame, and the planted test of centres.
    pub fn write(&self, queue: &deep_gpu::counted::Queue, clip: &[f64; 16], centre: bool) {
        let params = OcclusionParams {
            clip: std::array::from_fn(|c| std::array::from_fn(|r| clip[c * 4 + r] as f32)),
            size: self.size.map(|v| v as f32),
            levels: self.levels,
            centre: u32::from(centre),
        };
        deep_gpu::alloc::outside(|| {
            queue.write_changed(&self.uniform, &self.written, bytemuck::bytes_of(&params))
        });
    }

    /// Builds every level from the prepass's depth, in one compute pass.
    pub fn record(
        &self,
        encoder: &mut wgpu::CommandEncoder,
        timestamp_writes: Option<wgpu::ComputePassTimestampWrites<'_>>,
    ) {
        deep_gpu::counted::compute_pass();
        let mut pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor {
            label: Some(PYRAMID_PASS),
            timestamp_writes,
        });
        let size_of = |l: u32| self.size.map(|v| (v >> l).max(1));
        pass.uses(&self.first.0);
        pass.set_bind_group(0, &self.first.1, &[]);
        pass.dispatch_workgroups(self.size[0].div_ceil(8), self.size[1].div_ceil(8), 1);
        pass.uses(&self.down);
        for (k, bind) in self.downs.iter().enumerate() {
            let [w, h] = size_of(k as u32 + 1);
            pass.set_bind_group(0, bind, &[]);
            pass.dispatch_workgroups(w.div_ceil(8), h.div_ceil(8), 1);
        }
    }
}

pub(crate) fn view_name(k: usize) -> String {
    match k {
        CAMERA => "view".to_string(),
        KEY_MAP => "key".to_string(),
        k => format!("cascade{}", k - CASCADES),
    }
}
