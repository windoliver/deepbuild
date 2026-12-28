use std::collections::BTreeMap;
use std::sync::Arc;

use deep_canvas_effects::emit::Options;
use deep_canvas_effects::interp::Image;
use deep_gpu::device::Device;
use deep_scene3d_render::rect::Rect;
use deep_scene3d_render::Profiler;
use serde_json::Value;

use crate::frame::{Planted, SparkDraw, SparkGroups};
use crate::runner::{Bound, Runner};
use crate::slot::{Bind, Slot};
use crate::uniforms::Uniforms;

#[derive(Clone, Debug, Default)]
pub struct Sparks {
    pub item: String,
    pub params: BTreeMap<String, Value>,
    pub count: u32,
    pub seed: u32,
    pub size_px: f64,
    pub opacity: f64,
    pub size: [f64; 2],
    pub fade: [f64; 2],
    pub fade_keys: Vec<(f64, f64)>,
    pub stops: Vec<(f64, [f64; 3])>,
    pub draw: u32,
    pub half: bool,
    pub closed: Option<Closed>,
    pub ribbon: Option<(u32, f64, f64, f64)>,
    pub effect: Option<String>,
    pub cost_ns: Option<f64>,
    pub rows: Option<(String, String)>,
    pub baked: Option<(Arc<Vec<u8>>, u64)>,
    pub local: Option<f64>,
}

type Closed = (Vec<Vec<u32>>, Arc<Vec<u32>>, Vec<f32>);

#[derive(Clone, Debug, Default)]
pub struct Settings {
    pub grid: Option<BTreeMap<String, Value>>,
    pub shadow: Option<(BTreeMap<String, Value>, u32)>,
    pub sparks: Vec<Sparks>,
    pub selection: Vec<String>,
    pub outline_width: u32,
    pub edges: Option<BTreeMap<String, Value>>,
    pub bloom: Option<BTreeMap<String, Value>>,
    pub dirt: Option<Arc<Image>>,
    pub roles: BTreeMap<String, [f64; 3]>,
    pub t: f64,
    pub strokes: Option<Arc<Vec<crate::strokes::Dab>>>,
    pub emits: Vec<Emit>,
    pub hazes: Vec<Haze>,
    pub checks: bool,
    pub overdraw: bool,
}

#[derive(Clone, Debug)]
pub struct Emit {
    pub item: String,
    pub kind: &'static str,
    pub op: &'static str,
    pub params: BTreeMap<String, Value>,
    pub seed: u32,
    pub scale: f64,
    pub roles: BTreeMap<String, [f64; 3]>,
}

#[derive(Clone, Debug)]
pub struct Haze {
    pub item: String,
    pub params: BTreeMap<String, Value>,
    pub seed: u32,
}

pub struct Effects {
    pub settings: Settings,
    pub planted: Planted,
    pub profiler: Option<Profiler>,
    pub(crate) runners: BTreeMap<String, Arc<Runner>>,
    pub(crate) targets: Vec<([u32; 2], wgpu::TextureView)>,
    pub(crate) linear: wgpu::TextureFormat,
    pub(crate) used: usize,
    pub(crate) crop: Option<[u32; 4]>,
    pub(crate) lens: [f32; 2],
    pub(crate) window: Option<(Rect, [u32; 2], Vec<wgpu::TextureView>)>,
    pub(crate) bound: Vec<Option<(String, Bound)>>,
    pub(crate) passes: usize,
    pub(crate) uniforms: Uniforms,
    pub(crate) sparks: Option<SparkDraw>,
    pub(crate) instances: Option<(u32, wgpu::Buffer)>,
    pub(crate) sparked: Vec<Option<Slot<SparkGroups>>>,
    pub(crate) strokes: Option<crate::strokes::Draw>,
    pub(crate) stroked: Option<Slot<wgpu::BindGroup>>,
    pub(crate) upsampled: Vec<Option<(Vec<Bind>, wgpu::BindGroup)>>,
    pub(crate) checked: Option<(Vec<Bind>, wgpu::BindGroup)>,
    pub(crate) closed: Option<Arc<crate::closed::Closed>>,
    pub(crate) closed_tables: BTreeMap<String, (Arc<Vec<u32>>, wgpu::Buffer)>,
    pub(crate) half: Option<([u32; 2], wgpu::TextureView)>,
    pub(crate) dirt: Option<(Option<Arc<Image>>, wgpu::TextureView)>,
    pub op_doc: Option<(Value, Options, deep_canvas_effects::check::CheckOptions)>,
    pub op_hooks: crate::docops::Hooks,
    pub op_images: BTreeMap<String, Image>,
    pub docops: Option<crate::docops::DocOps>,
    pub op_resolution: BTreeMap<String, f64>,
    pub op_canonical: bool,
    pub op_rows: Vec<crate::docops::Row>,
    pub(crate) clouds: BTreeMap<String, crate::cloud::Held>,
    pub(crate) checks: Option<([u32; 2], wgpu::Texture, wgpu::TextureView)>,
    pub(crate) counts: Option<([u32; 2], wgpu::Texture, wgpu::TextureView)>,
    pub(crate) built_on: Option<u64>,
    pub(crate) wrote: Vec<(&'static str, wgpu::Texture)>,
    pub(crate) previous_ids: Option<wgpu::Texture>,
}

impl Effects {
    pub(crate) fn build_docops(&mut self, device: &Device) {
        let replaced = self
            .built_on
            .replace(device.epoch)
            .is_some_and(|e| e != device.epoch);
        if replaced {
            let kept = Effects::new(self.settings.clone(), self.planted);
            let lost = std::mem::replace(self, kept);
            self.profiler = lost.profiler;
            self.op_doc = lost.op_doc;
            self.op_hooks = lost.op_hooks;
            self.op_images = lost.op_images;
            self.op_resolution = lost.op_resolution;
            self.op_canonical = lost.op_canonical;
            self.built_on = Some(device.epoch);
        }
        if self.docops.is_some() {
            return;
        }
        if let Some((doc, options, planted)) = &self.op_doc {
            let mut ops = crate::docops::DocOps::with(
                device,
                doc,
                *options,
                *planted,
                &[],
                crate::docops::Hooks {
                    kept_after_resize: self.planted.kept_after_resize,
                    ..self.op_hooks
                },
                BTreeMap::new(),
            );
            ops.hold_images(device, &self.op_images);
            self.docops = Some(ops);
        }
        if let Some(ops) = self.docops.as_mut().filter(|_| replaced) {
            ops.rebuild_after_loss();
        }
    }

    pub(crate) fn free_targets(&mut self) {
        self.targets.clear();
        self.bound.clear();
        self.sparked.clear();
        self.upsampled.clear();
        self.wrote.clear();
        (self.stroked, self.checked) = (None, None);
        (self.half, self.window) = (None, None);
        self.docops.iter_mut().for_each(|ops| ops.free_targets());
    }

    pub(crate) fn operator_marks(&self) -> Vec<(String, f64, bool)> {
        match (&self.docops, &self.op_doc) {
            (Some(ops), _) => ops
                .ops
                .iter()
                .map(|o| {
                    (
                        o.mark.to_string(),
                        o.declared_ns,
                        ops.early.contains(&o.item),
                    )
                })
                .collect(),
            (None, Some((doc, ..))) => {
                let early = crate::docops::feeders(doc);
                crate::docops::marks(doc)
                    .into_iter()
                    .map(|(mark, ns)| {
                        let item = crate::docops::item_of_mark(&mark).unwrap_or_default();
                        let early = early.contains(item);
                        (mark, ns, early)
                    })
                    .collect()
            }
            (None, None) => Vec::new(),
        }
    }
}
