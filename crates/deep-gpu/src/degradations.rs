use std::any::TypeId;
use std::cell::RefCell;
use std::collections::hash_map::DefaultHasher;
use std::collections::BTreeSet;
use std::hash::{Hash, Hasher};
use std::sync::{Arc, Mutex};

use deep_canvas::gauge::{Gauge, Kept, Place};
use serde_json::{json, Value};

use crate::device::Gpu;
use crate::seam::{self, Identity};

thread_local! {
    static OPEN: RefCell<Option<Capture>> = const { RefCell::new(None) };
}

pub fn open() {
    OPEN.with(|o| *o.borrow_mut() = Some(Capture::default()));
}

pub fn is_open() -> bool {
    OPEN.with(|o| o.borrow().is_some())
}

pub fn record(row: Row) {
    OPEN.with(|o| {
        o.borrow_mut()
            .iter_mut()
            .for_each(|c| c.rows.push(row.clone()))
    });
}

pub fn used(pipeline: &str) {
    OPEN.with(|o| {
        if let Some(c) = o
            .borrow_mut()
            .as_mut()
            .filter(|c| !c.pipelines.contains(pipeline))
        {
            c.pipelines.insert(pipeline.to_string());
        }
    });
}

static NAMES_HELD: Gauge = Gauge::new("NAMES", Place::Heap, 4_096, 1_048_576);
// cache: entries 4_096, bytes 1_048_576
static NAMES: Mutex<Option<Kept<u64, String>>> = Mutex::new(None);

fn id<P: Hash + 'static>(pipeline: &P) -> u64 {
    let mut hasher = DefaultHasher::new();
    (TypeId::of::<P>(), pipeline).hash(&mut hasher);
    hasher.finish()
}

pub fn name<P: Hash + 'static>(pipeline: &P, key: &str) {
    let mut names = NAMES.lock().unwrap_or_else(|e| e.into_inner());
    let names = names.get_or_insert_with(|| Kept::new(&NAMES_HELD));
    names.turn();
    names.insert(id(pipeline), key.to_string(), (key.len() + 32) as u64);
    names.evict();
}

fn named<P: Hash + 'static>(pipeline: &P) -> String {
    let mut names = NAMES.lock().unwrap_or_else(|e| e.into_inner());
    names
        .as_mut()
        .and_then(|names| names.get(&id(pipeline)).cloned())
        .unwrap_or_else(|| "unnamed".to_string())
}

fn drew<P: Hash + 'static>(pipeline: &P) {
    if is_open() {
        used(&named(pipeline));
    }
}

thread_local! {
    // cache: entries one per pipeline name the bundle being encoded uses, bytes those names
    static ENCODING: RefCell<BTreeSet<String>> = const { RefCell::new(BTreeSet::new()) };
}

#[derive(Clone, Debug)]
pub struct Bundle {
    raw: wgpu::RenderBundle,
    pipelines: Arc<[String]>,
}

impl<'a> Pipelined<'a, wgpu::RenderPipeline> for wgpu::RenderBundleEncoder<'a> {
    fn uses(&mut self, pipeline: &'a wgpu::RenderPipeline) {
        ENCODING.with(|e| e.borrow_mut().insert(named(pipeline)));
        self.set_pipeline(pipeline);
    }
}

pub trait Bundled {
    fn bundled(self, desc: &wgpu::RenderBundleDescriptor<'_>) -> Bundle;
}

impl Bundled for wgpu::RenderBundleEncoder<'_> {
    fn bundled(self, desc: &wgpu::RenderBundleDescriptor<'_>) -> Bundle {
        Bundle {
            raw: self.finish(desc),
            pipelines: ENCODING.take().into_iter().collect(),
        }
    }
}

pub trait Replays {
    fn replays<'a>(&mut self, bundles: impl IntoIterator<Item = &'a Bundle>);
}

impl Replays for wgpu::RenderPass<'_> {
    fn replays<'a>(&mut self, bundles: impl IntoIterator<Item = &'a Bundle>) {
        let bundles: Vec<&Bundle> = bundles.into_iter().collect();
        for key in bundles.iter().flat_map(|b| b.pipelines.iter()) {
            used(key);
        }
        self.execute_bundles(bundles.iter().map(|b| &b.raw));
    }
}

pub trait Pipelined<'p, P> {
    fn uses(&mut self, pipeline: &'p P);
}

impl<'p> Pipelined<'p, wgpu::RenderPipeline> for wgpu::RenderPass<'_> {
    fn uses(&mut self, pipeline: &'p wgpu::RenderPipeline) {
        drew(pipeline);
        self.set_pipeline(pipeline);
    }
}

impl<'p> Pipelined<'p, wgpu::ComputePipeline> for wgpu::ComputePass<'_> {
    fn uses(&mut self, pipeline: &'p wgpu::ComputePipeline) {
        drew(pipeline);
        self.set_pipeline(pipeline);
    }
}

pub fn clear() {
    OPEN.with(|o| o.borrow_mut().iter_mut().for_each(|c| c.rows.clear()));
}

pub fn take() -> Capture {
    OPEN.with(|o| o.borrow_mut().take()).unwrap_or_default()
}

pub fn peek() -> Capture {
    OPEN.with(|o| o.borrow().clone()).unwrap_or_default()
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum Kind {
    EncodeFallback,
    FeatureAbsent,
    LadderRung,
    LightFallback,
    LiveOnlyFallback,
    PipelineFallback,
    QuirkWithheld,
    SoftwareAdapter,
    TimingFallback,
}

impl Kind {
    pub const ALL: [Kind; 9] = [
        Kind::EncodeFallback,
        Kind::FeatureAbsent,
        Kind::LadderRung,
        Kind::LightFallback,
        Kind::LiveOnlyFallback,
        Kind::PipelineFallback,
        Kind::QuirkWithheld,
        Kind::SoftwareAdapter,
        Kind::TimingFallback,
    ];

    pub fn name(self) -> &'static str {
        match self {
            Kind::EncodeFallback => "encode_fallback",
            Kind::FeatureAbsent => "feature_absent",
            Kind::LadderRung => "ladder_rung",
            Kind::LightFallback => "light_fallback",
            Kind::LiveOnlyFallback => "live_only_fallback",
            Kind::PipelineFallback => "pipeline_fallback",
            Kind::QuirkWithheld => "quirk_withheld",
            Kind::SoftwareAdapter => "software_adapter",
            Kind::TimingFallback => "timing_fallback",
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub struct Row {
    pub kind: Kind,
    pub name: String,
    pub consequence: String,
}

impl Row {
    pub fn new(kind: Kind, name: impl Into<String>, consequence: impl Into<String>) -> Row {
        Row {
            kind,
            name: name.into(),
            consequence: consequence.into(),
        }
    }

    pub fn json(&self) -> Value {
        json!({"kind": self.kind.name(), "name": self.name, "consequence": self.consequence})
    }
}

pub fn absent(feature: &seam::Row, quirked: bool) -> Row {
    let fallback = feature.fallback.unwrap_or(feature.feature);
    let (kind, why) = if quirked {
        (Kind::QuirkWithheld, "a quirk row withheld")
    } else {
        (Kind::FeatureAbsent, "the device was created without")
    };
    Row::new(
        kind,
        fallback,
        format!(
            "{why} {}, so what it gates drew through {fallback}",
            feature.feature
        ),
    )
}

pub fn derived(granted: wgpu::Features, quirked: &[&'static str], adapter: &Identity) -> Vec<Row> {
    let gated = seam::TABLE
        .iter()
        .filter(|r| !r.required && !granted.contains(r.wgpu));
    let mut rows: Vec<Row> = gated
        .map(|r| absent(r, quirked.contains(&r.feature)))
        .collect();
    if adapter.software() {
        rows.push(Row::new(
            Kind::SoftwareAdapter,
            adapter.name.clone(),
            format!(
                "the adapter is not a hardware GPU (device type {}), so a hardware lane on it is BLOCKED",
                adapter.kind
            ),
        ));
    }
    rows
}

#[derive(Clone, Debug, Default)]
pub struct Capture {
    rows: Vec<Row>,
    pipelines: BTreeSet<String>,
}

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Finished {
    pub degradations: Vec<Row>,
    pub pipelines: Vec<String>,
}

impl Finished {
    pub fn fields(self) -> [(String, Value); 2] {
        let rows = self.degradations.iter().map(Row::json).collect();
        [
            ("degradations".to_string(), rows),
            ("pipelines".to_string(), json!(self.pipelines)),
        ]
    }

    pub fn into(self, receipt: &mut Value) {
        for (key, value) in self.fields() {
            receipt[key] = value;
        }
    }
}

pub fn of(gpu: &Gpu) -> Vec<Row> {
    gpu.seam().map_or_else(Vec::new, |c| {
        derived(gpu.device().device.features(), &c.quirked, &c.adapter)
    })
}

impl Capture {
    pub fn finish(mut self, derived: Vec<Row>) -> Finished {
        self.rows.extend(derived);
        self.rows.sort();
        self.rows
            .dedup_by(|b, a| a.kind == b.kind && a.name == b.name);
        Finished {
            degradations: self.rows,
            pipelines: self.pipelines.into_iter().collect(),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::{clear, derived, open, record, take, used, Kind, Row};
    use crate::seam::{Identity, TABLE};

    fn adapter(name: &str, kind: &str) -> Identity {
        Identity {
            name: name.into(),
            vendor: 0,
            device: 0,
            driver: String::new(),
            kind: kind.into(),
            memory: 0,
            test: true,
            ray_class: None,
            clock: None,
        }
    }

    fn all() -> wgpu::Features {
        TABLE
            .iter()
            .fold(wgpu::Features::empty(), |f, r| f | r.wgpu)
    }

    fn pairs(rows: &[Row]) -> Vec<(&'static str, &str)> {
        rows.iter()
            .map(|r| (r.kind.name(), r.name.as_str()))
            .collect()
    }

    #[test]
    fn a_fallback_recorded_on_each_of_600_frames_is_one_row() {
        open();
        for _ in 0..600 {
            record(Row::new(Kind::LiveOnlyFallback, "glow", "drew nothing"));
        }
        let done = take().finish(Vec::new());
        assert_eq!(pairs(&done.degradations), [("live_only_fallback", "glow")]);
    }

    #[test]
    fn rows_are_sorted_by_kind_then_name() {
        open();
        record(Row::new(Kind::TimingFallback, "cpu_timing", "x"));
        record(Row::new(Kind::FeatureAbsent, "pancaked_near_plane", "x"));
        record(Row::new(Kind::FeatureAbsent, "cpu_timing", "x"));
        record(Row::new(Kind::EncodeFallback, "copy", "x"));
        let done = take().finish(Vec::new());
        assert_eq!(
            pairs(&done.degradations),
            [
                ("encode_fallback", "copy"),
                ("feature_absent", "cpu_timing"),
                ("feature_absent", "pancaked_near_plane"),
                ("timing_fallback", "cpu_timing"),
            ]
        );
        let names: Vec<&str> = Kind::ALL.iter().map(|k| k.name()).collect();
        let mut sorted = names.clone();
        sorted.sort_unstable();
        assert_eq!(names, sorted);
    }

    #[test]
    fn an_absent_feature_is_listed_with_nothing_recorded_and_after_a_clear() {
        let granted = all() - wgpu::Features::DEPTH_CLIP_CONTROL;
        let hardware = adapter("Apple M5 Max", "integrated_gpu");
        open();
        let silent = take().finish(derived(granted, &[], &hardware));
        assert_eq!(
            pairs(&silent.degradations),
            [("feature_absent", "pancaked_near_plane")]
        );
        open();
        record(Row::new(Kind::FeatureAbsent, "pancaked_near_plane", "x"));
        clear();
        let cleared = take().finish(derived(granted, &[], &hardware));
        assert_eq!(cleared.degradations, silent.degradations);
        assert!(derived(all(), &[], &hardware).is_empty());
    }

    #[test]
    fn a_feature_a_quirk_row_withheld_reads_quirk_withheld() {
        let granted = all() - wgpu::Features::TIMESTAMP_QUERY;
        let rows = derived(
            granted,
            &["timestamps"],
            &adapter("Apple M5 Max", "integrated_gpu"),
        );
        assert_eq!(pairs(&rows), [("quirk_withheld", "cpu_timing")]);
    }

    #[test]
    fn a_paravirtual_adapter_is_a_software_adapter_whatever_its_device_type() {
        let rows = derived(
            all(),
            &[],
            &adapter("Apple Paravirtual device", "integrated_gpu"),
        );
        assert_eq!(
            pairs(&rows),
            [("software_adapter", "Apple Paravirtual device")]
        );
        assert_eq!(
            pairs(&derived(all(), &[], &adapter("llvmpipe", "cpu"))),
            [("software_adapter", "llvmpipe")]
        );
        assert!(derived(all(), &[], &adapter("Apple M5 Max", "integrated_gpu")).is_empty());
    }

    #[test]
    fn a_render_lists_only_what_was_recorded_while_it_was_open() {
        open();
        record(Row::new(Kind::EncodeFallback, "copy", "x"));
        used("scene3d shadow");
        used("scene3d opaque");
        used("scene3d opaque");
        let first = take().finish(Vec::new());
        record(Row::new(Kind::EncodeFallback, "software", "x"));
        used("between renders");
        open();
        used("scene3d opaque");
        let second = take().finish(Vec::new());
        assert_eq!(first.pipelines, ["scene3d opaque", "scene3d shadow"]);
        assert_eq!(pairs(&first.degradations), [("encode_fallback", "copy")]);
        assert_eq!(second.pipelines, ["scene3d opaque"]);
        assert!(second.degradations.is_empty());
    }
}
