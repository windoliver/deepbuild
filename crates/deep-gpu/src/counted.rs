//! wgpu's device and queue with what they create and upload counted (#1903): the envelope's counts
//! on the noop lane, bind groups, buffers and pipelines created and bytes uploaded, read per frame.
//! Every other call reaches wgpu's own through `Deref`. A function that takes the app's device
//! takes [`Wgpu`], never `&wgpu::Device`, so no creation of ours goes around the count.

use std::collections::hash_map::DefaultHasher;
use std::collections::HashMap;
use std::hash::{Hash, Hasher};
use std::ops::Deref;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};

use deep_canvas::gauge::{Gauge, Place};
use wgpu::util::DeviceExt as _;

/// What a device created and uploaded since it opened.
#[derive(Debug, Default)]
pub struct Counts {
    bind_groups: AtomicU64,
    buffers: AtomicU64,
    pipelines: AtomicU64,
    uploaded: AtomicU64,
    writes: AtomicU64,
    readbacks: AtomicU64,
    index_buffers: AtomicU64,
    command_buffers: AtomicU64,
    compile_ns: AtomicU64,
    textures: AtomicU64,
    samplers: AtomicU64,
    waits: AtomicU64,
    ui_waits: AtomicU64,
    /// #231: each compile, in order: what was made, by its label, and the nanoseconds it took.
    compiles: Mutex<Vec<(String, u64)>>,
}

/// A reading of [`Counts`]; two readings' difference is what happened between them.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Reading {
    pub bind_groups: u64,
    pub buffers: u64,
    pub pipelines: u64,
    /// Bytes written to buffers and textures, a buffer's initial contents included.
    pub uploaded: u64,
    /// The queue's writes to buffers and textures: wgpu stages each in a buffer of its own.
    pub writes: u64,
    /// #2494: the buffers made with `MAP_READ`, the only kind the CPU reads the GPU's bytes through.
    pub readbacks: u64,
    /// #2657: the buffers among `buffers` made for indices.
    pub index_buffers: u64,
    /// #2657: the command buffers handed to the queue.
    pub command_buffers: u64,
    /// #231: the nanoseconds making shader modules and pipelines took: the device's compiles. A
    /// kept one is made once, so a second document's compiles take none.
    pub compile_ns: u64,
    pub textures: u64,
    pub samplers: u64,
    pub texture_views: u64,
    pub waits: u64,
    pub ui_waits: u64,
}

impl Reading {
    pub fn since(self, earlier: Reading) -> Reading {
        Reading {
            bind_groups: self.bind_groups - earlier.bind_groups,
            buffers: self.buffers - earlier.buffers,
            pipelines: self.pipelines - earlier.pipelines,
            uploaded: self.uploaded - earlier.uploaded,
            writes: self.writes - earlier.writes,
            readbacks: self.readbacks - earlier.readbacks,
            index_buffers: self.index_buffers - earlier.index_buffers,
            command_buffers: self.command_buffers - earlier.command_buffers,
            compile_ns: self.compile_ns - earlier.compile_ns,
            textures: self.textures - earlier.textures,
            samplers: self.samplers - earlier.samplers,
            texture_views: self.texture_views - earlier.texture_views,
            waits: self.waits - earlier.waits,
            ui_waits: self.ui_waits - earlier.ui_waits,
        }
    }
}

impl Counts {
    pub fn read(&self) -> Reading {
        Reading {
            bind_groups: self.bind_groups.load(Ordering::Relaxed),
            buffers: self.buffers.load(Ordering::Relaxed),
            pipelines: self.pipelines.load(Ordering::Relaxed),
            uploaded: self.uploaded.load(Ordering::Relaxed),
            writes: self.writes.load(Ordering::Relaxed),
            readbacks: self.readbacks.load(Ordering::Relaxed),
            index_buffers: self.index_buffers.load(Ordering::Relaxed),
            command_buffers: self.command_buffers.load(Ordering::Relaxed),
            compile_ns: self.compile_ns.load(Ordering::Relaxed),
            textures: self.textures.load(Ordering::Relaxed),
            samplers: self.samplers.load(Ordering::Relaxed),
            texture_views: TEXTURE_VIEWS.load(Ordering::Relaxed),
            waits: self.waits.load(Ordering::Relaxed),
            ui_waits: self.ui_waits.load(Ordering::Relaxed),
        }
    }
}

impl Counts {
    /// #231: the device's compiles from the `from`th on, each a shader module's or a pipeline's
    /// making: its label and the seconds it took. `compiles(0)` is every one since it opened.
    pub fn compiles(&self, from: usize) -> Vec<(String, f64)> {
        let made = self.compiles.lock().unwrap_or_else(|e| e.into_inner());
        let rows = made.iter().skip(from);
        rows.map(|(what, ns)| (what.clone(), *ns as f64 / 1e9))
            .collect()
    }

    /// How many compiles the device has made.
    pub fn compiled(&self) -> usize {
        self.compiles
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .len()
    }
}

fn add(n: &AtomicU64, by: u64) {
    n.fetch_add(by, Ordering::Relaxed);
}

/// #1381: the compute passes this process's drawing began. Each render module's pass counts itself
/// as it begins; a pass the harness runs to read a frame back, hash it or check it doesn't.
static COMPUTE_PASSES: AtomicU64 = AtomicU64::new(0);

/// Counts one compute pass a frame's drawing begins.
pub fn compute_pass() {
    add(&COMPUTE_PASSES, 1);
}

/// The compute passes drawing began so far; two readings' difference is what a frame ran.
pub fn compute_passes() -> u64 {
    COMPUTE_PASSES.load(Ordering::Relaxed)
}

static TEXTURE_VIEWS: AtomicU64 = AtomicU64::new(0);

pub trait CountedView {
    fn counted_view(&self, desc: &wgpu::TextureViewDescriptor<'_>) -> wgpu::TextureView;
}

impl CountedView for wgpu::Texture {
    fn counted_view(&self, desc: &wgpu::TextureViewDescriptor<'_>) -> wgpu::TextureView {
        add(&TEXTURE_VIEWS, 1);
        self.create_view(desc)
    }
}

// cache: entries one per device alive when the last was made, bytes 16 each
static DEVICES: Mutex<Vec<(u64, std::sync::Weak<Counts>)>> = Mutex::new(Vec::new());

fn devices() -> std::sync::MutexGuard<'static, Vec<(u64, std::sync::Weak<Counts>)>> {
    DEVICES.lock().unwrap_or_else(|e| e.into_inner())
}

pub(crate) fn count_wait(device: &wgpu::Device) {
    let id = key(|h| device.hash(h));
    let counts = devices()
        .iter()
        .find(|(d, _)| *d == id)
        .and_then(|(_, c)| c.upgrade());
    if let Some(counts) = counts {
        add(&counts.waits, 1);
        if std::thread::current().name() == Some("main") {
            add(&counts.ui_waits, 1);
        }
    }
}

const PIPELINE_BYTES: u64 = 60_000;
const LAYOUT_BYTES: u64 = 2_000;
const MODULE_BYTES: u64 = 16_000;
const MOST_RENDER: u64 = 1_024;
const MOST_COMPUTE: u64 = 512;
const MOST_PARTS: u64 = MOST_RENDER + MOST_COMPUTE;

static MODULES: Gauge = Gauge::new("Kept::modules", Place::Heap, MOST_PARTS, 96_000_000);
static GROUP_LAYOUTS: Gauge = Gauge::new(
    "Kept::group_layouts",
    Place::Heap,
    MOST_PARTS,
    MOST_PARTS * LAYOUT_BYTES,
);
static LAYOUTS: Gauge = Gauge::new(
    "Kept::layouts",
    Place::Heap,
    MOST_PARTS,
    MOST_PARTS * LAYOUT_BYTES,
);
static RENDER: Gauge = Gauge::new(
    "Kept::render",
    Place::Heap,
    MOST_RENDER,
    MOST_RENDER * PIPELINE_BYTES,
);
static COMPUTE: Gauge = Gauge::new(
    "Kept::compute",
    Place::Heap,
    MOST_COMPUTE,
    MOST_COMPUTE * PIPELINE_BYTES,
);

/// The device's kept shaders, layouts and pipelines, by what they are made from: a second document
/// opened in the process makes none of them again (#1903's `first frame wait`).
#[derive(Debug)]
struct Kept {
    modules: Tier<wgpu::ShaderModule>,
    group_layouts: Tier<wgpu::BindGroupLayout>,
    layouts: Tier<wgpu::PipelineLayout>,
    render: Tier<wgpu::RenderPipeline>,
    compute: Tier<wgpu::ComputePipeline>,
}

impl Default for Kept {
    fn default() -> Kept {
        Kept {
            modules: Tier::new(&MODULES),
            group_layouts: Tier::new(&GROUP_LAYOUTS),
            layouts: Tier::new(&LAYOUTS),
            render: Tier::new(&RENDER),
            compute: Tier::new(&COMPUTE),
        }
    }
}

struct Tier<T> {
    // fixed: the shipped shaders, layouts and pipelines, a set the renderers' code fixes
    shipped: HashMap<u64, Slot<T>>,
    // cache: entries MOST_PARTS or MOST_RENDER or MOST_COMPUTE by kind, bytes its gauge's bound
    programs: deep_canvas::gauge::Kept<u64, Slot<T>>,
}

impl<T> Tier<T> {
    fn new(gauge: &'static Gauge) -> Tier<T> {
        Tier {
            shipped: HashMap::new(),
            programs: deep_canvas::gauge::Kept::new(gauge),
        }
    }
}

impl<T> std::fmt::Debug for Tier<T> {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("Tier")
            .field("shipped", &self.shipped.len())
            .field("programs", &self.programs.len())
            .finish()
    }
}

type Slot<T> = Arc<Mutex<Option<T>>>;

fn key(f: impl FnOnce(&mut DefaultHasher)) -> u64 {
    let mut h = DefaultHasher::new();
    f(&mut h);
    h.finish()
}

fn options(h: &mut DefaultHasher, o: &wgpu::PipelineCompilationOptions<'_>) {
    for (name, value) in o.constants {
        (name, value.to_bits()).hash(h);
    }
    o.zero_initialize_workgroup_memory.hash(h);
}

/// The app's wgpu device.
#[derive(Clone, Debug)]
pub struct Wgpu {
    raw: wgpu::Device,
    counts: Arc<Counts>,
    kept: Arc<Mutex<Kept>>,
    programs: bool,
    /// The test shim's delay, in ms, before the next pipeline the device makes (#1903).
    delay_ms: Arc<AtomicU64>,
    made_twice: Arc<Mutex<Option<String>>>,
}

impl Deref for Wgpu {
    type Target = wgpu::Device;
    fn deref(&self) -> &wgpu::Device {
        &self.raw
    }
}

/// A validation scope around a creation. In the web player (#172) a scope resolves only once the
/// page's one thread yields, so none is pushed there: the device's uncaptured-error handler reports
/// what it would have caught.
#[cfg(not(target_arch = "wasm32"))]
fn scoped(d: &wgpu::Device) -> Option<wgpu::ErrorScopeGuard> {
    Some(d.push_error_scope(wgpu::ErrorFilter::Validation))
}

#[cfg(target_arch = "wasm32")]
fn scoped(_: &wgpu::Device) -> Option<wgpu::ErrorScopeGuard> {
    None
}

/// Whether the scope around a creation caught an error, the first creation then made again.
fn popped(scope: Option<wgpu::ErrorScopeGuard>) -> bool {
    scope.is_some_and(|s| futures::executor::block_on(s.pop()).is_some())
}

fn diag(line: &str) {
    use std::io::Write;
    let Some(home) = std::env::var_os("HOME") else {
        return;
    };
    let path = std::path::Path::new(&home).join("diag-compiles.txt");
    if let Ok(mut f) = std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(path)
    {
        let _ = writeln!(f, "{}", line.replace('\n', " "));
    }
}

#[cfg(target_os = "linux")]
fn traced_by_any() {
    extern "C" {
        fn prctl(option: i32, a: usize, b: usize, c: usize, d: usize) -> i32;
    }
    unsafe { prctl(0x5961_6d61, usize::MAX, 0, 0, 0) };
}

impl Wgpu {
    pub fn new(raw: wgpu::Device, counts: Arc<Counts>) -> Wgpu {
        #[cfg(target_os = "linux")]
        traced_by_any();
        let id = key(|h| raw.hash(h));
        let mut held = devices();
        held.retain(|(d, c)| *d != id && c.strong_count() > 0);
        held.push((id, Arc::downgrade(&counts)));
        drop(held);
        Wgpu {
            raw,
            counts,
            kept: Arc::default(),
            programs: false,
            delay_ms: Arc::default(),
            made_twice: Arc::default(),
        }
    }

    pub fn programs(&self) -> Wgpu {
        Wgpu {
            programs: true,
            ..self.clone()
        }
    }

    pub fn plant_made_twice(&self, label: &str) {
        *self.made_twice.lock().unwrap_or_else(|e| e.into_inner()) = Some(label.to_string());
    }

    fn made_twice(&self, label: &str) -> bool {
        let twice = self.made_twice.lock().unwrap_or_else(|e| e.into_inner());
        twice.as_deref() == Some(label)
    }

    /// The test shim (#1903's first frame wait): the next pipeline the device makes is made
    /// `ms` late, the thread making it sleeping first.
    pub fn delay_next_pipeline(&self, ms: u64) {
        self.delay_ms.store(ms, Ordering::SeqCst);
    }

    /// The object kept under `key` in `slot`, or one `make` makes now. It is made inside a scope
    /// of the device's own and kept only when valid; an invalid one is made again outside that
    /// scope, so the caller's own scope or callback sees its error, and is never kept.
    fn kept<T: Clone>(
        &self,
        slot: fn(&mut Kept) -> &mut Tier<T>,
        key: Option<u64>,
        bytes: u64,
        made: Option<&AtomicU64>,
        compiles: Option<&str>,
        make: impl Fn() -> T,
    ) -> T {
        // #231: a shader module's or a pipeline's making is a compile, timed where it happens
        // and listed under its label.
        let make = || {
            let at = web_time::Instant::now();
            if let Some(what) = compiles {
                diag(&format!("begin {what}"));
            }
            let object = make();
            if let Some(what) = compiles {
                let ns = at.elapsed().as_nanos() as u64;
                diag(&format!("end {} {what}", ns / 1_000_000));
                add(&self.counts.compile_ns, ns);
                let mut made = self
                    .counts
                    .compiles
                    .lock()
                    .unwrap_or_else(|e| e.into_inner());
                made.push((what.to_string(), ns));
            }
            object
        };
        let held = key.map(|k| {
            let mut kept = self.kept.lock().unwrap_or_else(|e| e.into_inner());
            let tier = slot(&mut kept);
            if !self.programs {
                return Arc::clone(tier.shipped.entry(k).or_default());
            }
            let held = &mut tier.programs;
            held.turn();
            if let Some(found) = held.get(&k) {
                return found.clone();
            }
            let made = Slot::default();
            held.insert(k, Arc::clone(&made), bytes);
            drop(held.evict());
            made
        });
        let mut held = held
            .as_ref()
            .map(|h| h.lock().unwrap_or_else(|e| e.into_inner()));
        if let Some(found) = held.as_deref().and_then(Option::as_ref) {
            return found.clone();
        }
        if made.is_some() {
            let ms = self.delay_ms.swap(0, Ordering::SeqCst);
            if ms > 0 {
                std::thread::sleep(std::time::Duration::from_millis(ms));
            }
        }
        let scope = scoped(&self.raw);
        let object = make();
        made.inspect(|n| add(n, 1));
        if popped(scope) {
            made.inspect(|n| add(n, 1));
            return make();
        }
        if let Some(h) = held.as_mut() {
            **h = Some(object.clone());
        }
        object
    }

    pub fn create_shader_module(
        &self,
        desc: wgpu::ShaderModuleDescriptor<'_>,
    ) -> wgpu::ShaderModule {
        let (key, bytes) = match &desc.source {
            wgpu::ShaderSource::Wgsl(source) => {
                let bytes = MODULE_BYTES + source.len() as u64;
                (Some(key(|h| (desc.label, source).hash(h))), bytes)
            }
            _ => (None, 0),
        };
        self.kept(
            |k| &mut k.modules,
            key,
            bytes,
            None,
            Some(desc.label.unwrap_or("shader module")),
            || self.raw.create_shader_module(desc.clone()),
        )
    }

    pub fn create_bind_group_layout(
        &self,
        desc: &wgpu::BindGroupLayoutDescriptor<'_>,
    ) -> wgpu::BindGroupLayout {
        let key = key(|h| (desc.label, desc.entries).hash(h));
        self.kept(
            |k| &mut k.group_layouts,
            Some(key),
            LAYOUT_BYTES,
            None,
            None,
            || self.raw.create_bind_group_layout(desc),
        )
    }

    pub fn create_pipeline_layout(
        &self,
        desc: &wgpu::PipelineLayoutDescriptor<'_>,
    ) -> wgpu::PipelineLayout {
        let key = key(|h| (desc.label, desc.bind_group_layouts, desc.immediate_size).hash(h));
        self.kept(
            |k| &mut k.layouts,
            Some(key),
            LAYOUT_BYTES,
            None,
            None,
            || self.raw.create_pipeline_layout(desc),
        )
    }

    pub fn counts(&self) -> &Counts {
        &self.counts
    }

    pub fn create_bind_group(&self, desc: &wgpu::BindGroupDescriptor<'_>) -> wgpu::BindGroup {
        add(&self.counts.bind_groups, 1);
        self.raw.create_bind_group(desc)
    }

    fn count_buffer(&self, usage: wgpu::BufferUsages) {
        add(&self.counts.buffers, 1);
        if usage.contains(wgpu::BufferUsages::INDEX) {
            add(&self.counts.index_buffers, 1);
        }
        if usage.contains(wgpu::BufferUsages::MAP_READ) {
            add(&self.counts.readbacks, 1);
        }
    }

    pub fn create_buffer(&self, desc: &wgpu::BufferDescriptor<'_>) -> wgpu::Buffer {
        self.count_buffer(desc.usage);
        self.raw.create_buffer(desc)
    }

    pub fn create_buffer_init(&self, desc: &wgpu::util::BufferInitDescriptor<'_>) -> wgpu::Buffer {
        self.count_buffer(desc.usage);
        add(&self.counts.uploaded, desc.contents.len() as u64);
        self.raw.create_buffer_init(desc)
    }

    #[expect(clippy::disallowed_methods)]
    pub fn create_texture_with_data(
        &self,
        queue: &wgpu::Queue,
        desc: &wgpu::TextureDescriptor<'_>,
        order: wgpu::util::TextureDataOrder,
        data: &[u8],
    ) -> wgpu::Texture {
        add(&self.counts.textures, 1);
        add(&self.counts.uploaded, data.len() as u64);
        self.raw.create_texture_with_data(queue, desc, order, data)
    }

    #[expect(clippy::disallowed_methods)]
    pub fn create_texture(&self, desc: &wgpu::TextureDescriptor<'_>) -> wgpu::Texture {
        add(&self.counts.textures, 1);
        self.raw.create_texture(desc)
    }

    #[expect(clippy::disallowed_methods)]
    pub fn create_sampler(&self, desc: &wgpu::SamplerDescriptor<'_>) -> wgpu::Sampler {
        add(&self.counts.samplers, 1);
        self.raw.create_sampler(desc)
    }

    pub fn create_render_pipeline(
        &self,
        desc: &wgpu::RenderPipelineDescriptor<'_>,
    ) -> wgpu::RenderPipeline {
        let key = key(|h| {
            let v = &desc.vertex;
            (desc.label, desc.layout, v.module, v.entry_point).hash(h);
            options(h, &v.compilation_options);
            for b in v.buffers.iter().flatten() {
                (b.array_stride, b.step_mode, b.attributes).hash(h);
            }
            (desc.primitive, &desc.depth_stencil, desc.multisample).hash(h);
            if let Some(f) = &desc.fragment {
                (f.module, f.entry_point, f.targets).hash(h);
                options(h, &f.compilation_options);
            }
            (desc.multiview_mask, desc.cache.is_some()).hash(h);
        });
        let label = desc.label.unwrap_or("render pipeline");
        let make = || self.raw.create_render_pipeline(desc);
        let pipelines = Some(&self.counts.pipelines);
        let kept = |key| {
            self.kept(
                |k| &mut k.render,
                key,
                PIPELINE_BYTES,
                pipelines,
                Some(label),
                make,
            )
        };
        let mut made = kept(Some(key));
        if self.made_twice(label) {
            made = kept(None);
        }
        crate::degradations::name(&made, label);
        made
    }

    pub fn create_compute_pipeline(
        &self,
        desc: &wgpu::ComputePipelineDescriptor<'_>,
    ) -> wgpu::ComputePipeline {
        let key = key(|h| {
            (desc.label, desc.layout, desc.module, desc.entry_point).hash(h);
            options(h, &desc.compilation_options);
            desc.cache.is_some().hash(h);
        });
        let label = desc.label.unwrap_or("compute pipeline");
        let make = || self.raw.create_compute_pipeline(desc);
        let pipelines = Some(&self.counts.pipelines);
        let kept = |key| {
            self.kept(
                |k| &mut k.compute,
                key,
                PIPELINE_BYTES,
                pipelines,
                Some(label),
                make,
            )
        };
        let mut made = kept(Some(key));
        if self.made_twice(label) {
            made = kept(None);
        }
        crate::degradations::name(&made, label);
        made
    }
}

/// A uniform's row, in 4-byte words: a vec4.
const ROW: usize = 4;

/// What [`Queue::write_changed`] last wrote to one buffer.
#[derive(Debug, Default)]
pub struct Written(std::sync::Mutex<Option<(wgpu::Buffer, Vec<u8>)>>);

/// The app's wgpu queue, counting the bytes it uploads.
#[derive(Clone, Debug)]
pub struct Queue {
    raw: wgpu::Queue,
    counts: Arc<Counts>,
}

impl Deref for Queue {
    type Target = wgpu::Queue;
    fn deref(&self) -> &wgpu::Queue {
        &self.raw
    }
}

impl Queue {
    pub fn new(raw: wgpu::Queue, counts: Arc<Counts>) -> Queue {
        Queue { raw, counts }
    }

    /// Submits `buffers`; while a frame's spans are armed on this thread and none is open, after
    /// the start of one (#2742).
    pub fn submit<I: IntoIterator<Item = wgpu::CommandBuffer>>(
        &self,
        buffers: I,
    ) -> wgpu::SubmissionIndex {
        let counts = &self.counts.command_buffers;
        let buffers = buffers.into_iter().inspect(|_| add(counts, 1));
        match crate::spans::armed() {
            Some(spans) => spans.submit(&self.raw, buffers),
            None => self.raw.submit(buffers),
        }
    }

    pub fn write_buffer(&self, buffer: &wgpu::Buffer, offset: wgpu::BufferAddress, data: &[u8]) {
        add(&self.counts.uploaded, data.len() as u64);
        add(&self.counts.writes, 1);
        self.raw.write_buffer(buffer, offset, data);
    }

    /// Writes `data` at the buffer's start, but only the 4-byte words that differ from what this
    /// call last wrote to the same buffer, as `written` holds it: a uniform rewritten each frame
    /// uploads what changed (#1903: at most 1 KB a frame while only the camera moves). Changed
    /// words with at most a row of unchanged ones between them go up in one write, the unchanged
    /// ones as the buffer holds them: wgpu stages every write in a buffer of its own.
    pub fn write_changed(&self, buffer: &wgpu::Buffer, written: &Written, data: &[u8]) {
        let mut kept = written.0.lock().unwrap_or_else(|e| e.into_inner());
        let last = match &mut *kept {
            Some((b, last)) if b == buffer && last.len() == data.len() => last,
            _ => {
                self.write_buffer(buffer, 0, data);
                *kept = Some((buffer.clone(), data.to_vec()));
                return;
            }
        };
        let words = data.len().div_ceil(4);
        let span = |w: usize| w * 4..(w * 4 + 4).min(data.len());
        let mut w = 0;
        while w < words {
            if data[span(w)] == last[span(w)] {
                w += 1;
                continue;
            }
            let from = w * 4;
            // One past the run's last changed word, and the next word to look at.
            let (mut end, mut next) = (w + 1, w + 1);
            while next < words && next - end <= ROW {
                if data[span(next)] != last[span(next)] {
                    end = next + 1;
                }
                next += 1;
            }
            let to = (end * 4).min(data.len());
            self.write_buffer(buffer, from as u64, &data[from..to]);
            last[from..to].copy_from_slice(&data[from..to]);
            w = end;
        }
    }

    pub fn write_buffer_with(
        &self,
        buffer: &wgpu::Buffer,
        offset: wgpu::BufferAddress,
        size: wgpu::BufferSize,
    ) -> Option<wgpu::QueueWriteBufferView> {
        add(&self.counts.uploaded, size.get());
        add(&self.counts.writes, 1);
        self.raw.write_buffer_with(buffer, offset, size)
    }

    pub fn write_texture(
        &self,
        texture: wgpu::TexelCopyTextureInfo<'_>,
        data: &[u8],
        layout: wgpu::TexelCopyBufferLayout,
        size: wgpu::Extent3d,
    ) {
        add(&self.counts.uploaded, data.len() as u64);
        add(&self.counts.writes, 1);
        self.raw.write_texture(texture, data, layout, size);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::device::{Backend, Gpu};

    /// wgpu stages every queue write in a buffer of its own, so a uniform's changed words go up
    /// in one write where at most a row of unchanged words sits between them: a matrix whose
    /// zeros hold, a vector whose fourth word does, a row a camera's turn leaves alone.
    #[test]
    fn changed_words_within_a_row_of_each_other_go_up_in_one_write() {
        let gpu = Gpu::open(Backend::Noop).expect("the noop backend gives a device");
        let device = gpu.device();
        let buffer = device.device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("test uniform"),
            size: 128,
            usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        let written = Written::default();
        // 32 words; `bump` changes one of them.
        let mut data = [0u8; 128];
        let bump = |data: &mut [u8; 128], word: usize| data[word * 4] += 1;
        let write = |data: &[u8; 128]| {
            let before = device.device.counts().read();
            device.queue.write_changed(&buffer, &written, data);
            let made = device.device.counts().read().since(before);
            (made.writes, made.uploaded)
        };
        assert_eq!(write(&data), (1, 128), "the first write is whole");
        assert_eq!(write(&data), (0, 0), "nothing changed");
        // Words 0 to 2 and 4 to 6 of two rows, each row's fourth word held; then word 11, a
        // whole row (words 7 to 10) further on.
        for word in [0, 1, 2, 4, 5, 6, 11] {
            bump(&mut data, word);
        }
        assert_eq!(
            write(&data),
            (1, 48),
            "words 0 to 11, the held ones among them"
        );
        // Word 17 sits five unchanged words past word 11: more than a row, so a write of its own.
        for word in [11, 17] {
            bump(&mut data, word);
        }
        assert_eq!(write(&data), (2, 8), "words 11 and 17, each alone");
        // The held words between two changed ones went up as they were: a change to one of them
        // is still seen, and one changed back is written back.
        bump(&mut data, 3);
        assert_eq!(write(&data), (1, 4), "word 3 alone");
        data[12] = 0;
        bump(&mut data, 31);
        assert_eq!(write(&data), (2, 8), "word 3 back, and the last word");
        let raised = device.take_raised();
        assert!(raised.is_empty(), "the device raised: {raised:?}");
    }
    fn texture(device: &Wgpu) -> wgpu::Texture {
        device.create_texture(&wgpu::TextureDescriptor {
            label: Some("test texture"),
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
        })
    }

    #[test]
    fn a_texture_and_a_sampler_made_each_count_one() {
        let gpu = Gpu::open(Backend::Noop).expect("the noop backend gives a device");
        let device = gpu.device();
        let before = device.device.counts().read();
        let _texture = texture(&device.device);
        let _sampler = device
            .device
            .create_sampler(&wgpu::SamplerDescriptor::default());
        let made = device.device.counts().read().since(before);
        assert_eq!((made.textures, made.samplers), (1, 1));
    }

    #[test]
    fn programs_made_past_the_bound_keep_the_device_within_it_and_drop_the_oldest() {
        let gpu = Gpu::open(Backend::Noop).expect("the noop backend gives a device");
        let shipped = &gpu.device().device;
        let programs = shipped.programs();
        let pipeline = |device: &Wgpu, source: String| {
            let module = device.create_shader_module(wgpu::ShaderModuleDescriptor {
                label: Some("test program"),
                source: wgpu::ShaderSource::Wgsl(source.into()),
            });
            device.create_compute_pipeline(&wgpu::ComputePipelineDescriptor {
                label: Some("test program"),
                layout: None,
                module: &module,
                entry_point: Some("main"),
                compilation_options: Default::default(),
                cache: None,
            })
        };
        let program = |n: u32| format!("@compute @workgroup_size(1) fn main() {{ let n = {n}u; }}");
        let made = |device: &Wgpu, source: String| {
            let before = shipped.counts().read().pipelines;
            drop(pipeline(device, source));
            shipped.counts().read().pipelines - before
        };
        let first = "@compute @workgroup_size(1) fn main() {}".to_string();
        assert_eq!(
            made(shipped, first.clone()),
            1,
            "the shipped pipeline is made once"
        );
        let count = 3_000;
        (0..count).for_each(|n| drop(pipeline(&programs, program(n))));
        let gauges = deep_canvas::gauge::all();
        let kept = shipped.kept.lock().unwrap_or_else(|e| e.into_inner());
        let held = [
            ("Kept::modules", kept.modules.programs.len()),
            ("Kept::compute", kept.compute.programs.len()),
        ];
        drop(kept);
        for (holder, entries) in held {
            let gauge = gauges.iter().find(|g| g.name == holder);
            let gauge =
                gauge.unwrap_or_else(|| panic!("{holder} keeps the device's programs unbounded"));
            let bound = gauge.bound.entries;
            assert!(
                entries as u64 <= bound,
                "{holder} holds {entries} entries, past its bound of {bound}"
            );
        }
        assert_eq!(
            made(&programs, program(count - 1)),
            0,
            "the program made last is kept"
        );
        assert_eq!(
            made(&programs, program(0)),
            1,
            "the program used longest ago left first"
        );
        assert_eq!(
            made(shipped, first),
            0,
            "the shipped pipeline stays past the programs"
        );
    }

    #[test]
    fn each_blocking_wait_counts_once_and_the_ui_threads_apart() {
        let gpu = Gpu::open(Backend::Noop).expect("the noop backend gives a device");
        let device = gpu.device();
        let waits = |f: &dyn Fn()| {
            let before = device.device.counts().read();
            f();
            let made = device.device.counts().read().since(before);
            (made.waits, made.ui_waits)
        };
        assert_eq!(waits(&|| {}), (0, 0), "a frame that waits on nothing");
        let twice = || {
            let sent = device.queue.submit([]);
            let _ = crate::wait::poll(&device.device, "test");
            let _ = crate::wait::poll_until(&device.device, sent, "test");
        };
        assert_eq!(waits(&twice), (2, 0), "poll and poll_until each count");
        let on_ui = std::thread::scope(|s| {
            std::thread::Builder::new()
                .name("main".into())
                .spawn_scoped(s, || waits(&twice))
                .expect("a thread named as the UI thread")
                .join()
                .expect("the UI thread's waits")
        });
        assert_eq!(on_ui, (2, 2), "the UI thread's waits are counted apart");
    }
}
