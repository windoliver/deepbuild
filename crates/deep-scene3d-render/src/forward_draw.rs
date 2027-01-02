use deep_canvas_scene3d::sky::Curve;
use deep_gpu::device::Device;
use deep_gpu::side::later;

use crate::{
    clear, det, light, mesh_buffers, row_buffers, specialized, target, AlphaMode, LightKind,
    Renderer, Scene, Solid, CULL_SHIFT, CUT_BIT, DEPTH, IDS_MS, LOBES_BIT,
};

pub(super) const PLAIN: usize = 0;
pub(super) const LOBES: usize = 1;
pub(super) const ROWS: usize = 2;
const WHOLE: [&str; 3] = ["scene3d.whole", "scene3d.whole_lobes", "scene3d.whole_rows"];

#[allow(clippy::too_many_arguments)]
pub(crate) fn draw_pipeline(
    d: &deep_gpu::counted::Wgpu,
    samples: u32,
    linear: wgpu::TextureFormat,
    module: &wgpu::ShaderModule,
    layout: &wgpu::PipelineLayout,
    forward_z: bool,
    cull: Option<wgpu::Face>,
    vs: &str,
    fs: &str,
    buffers: &[Option<wgpu::VertexBufferLayout<'_>>],
) -> wgpu::RenderPipeline {
    shaded(
        d,
        samples,
        linear,
        module,
        layout,
        forward_z,
        cull,
        vs,
        fs,
        buffers,
        vs,
        &[],
    )
}

pub(crate) fn nearest(forward_z: bool) -> wgpu::DepthStencilState {
    wgpu::DepthStencilState {
        format: DEPTH,
        depth_write_enabled: Some(true),
        depth_compare: Some(if forward_z {
            wgpu::CompareFunction::Less
        } else {
            wgpu::CompareFunction::GreaterEqual
        }),
        stencil: Default::default(),
        bias: Default::default(),
    }
}

#[allow(clippy::too_many_arguments)]
pub(crate) fn shaded(
    d: &deep_gpu::counted::Wgpu,
    samples: u32,
    linear: wgpu::TextureFormat,
    module: &wgpu::ShaderModule,
    layout: &wgpu::PipelineLayout,
    forward_z: bool,
    cull: Option<wgpu::Face>,
    vs: &str,
    fs: &str,
    buffers: &[Option<wgpu::VertexBufferLayout<'_>>],
    label: &str,
    constants: &[(&str, f64)],
) -> wgpu::RenderPipeline {
    let blend = (!constants.contains(&("WHOLE", 1.0)))
        .then_some(wgpu::BlendState::PREMULTIPLIED_ALPHA_BLENDING);
    let targets = [target(linear, blend), target(IDS_MS, None)];
    specialized(
        d,
        samples,
        label,
        Some(layout),
        module,
        (vs, buffers),
        Some((fs, &targets)),
        Some(nearest(forward_z)),
        cull,
        constants,
    )
}

pub(super) fn faces(s: &Solid, winding: bool) -> u32 {
    match &s.material {
        Some(m) if !m.double_sided && !clear(s) => 1 + u32::from(winding && det(&s.model) < 0.0),
        _ => 0,
    }
}

pub(super) fn pierced(s: &Solid) -> bool {
    let masked = |m: &light::Material| m.alpha_mode == AlphaMode::Mask;
    s.mask.is_some() || s.cut || s.alpha < 1.0 || s.material().is_some_and(masked)
}

pub(super) fn clear_air(scene: &Scene) -> bool {
    scene.water.is_none()
        && scene.fog_grid().is_none()
        && scene.shadowing.soft.is_none()
        && scene.sky.as_ref().is_none_or(|sky| {
            sky.atmosphere.is_none()
                && sky.fog_height.is_none()
                && sky.fog_density == 0.0
                && !matches!(sky.fog_curve, Curve::Linear { .. })
        })
        && scene
            .lights
            .iter()
            .all(|l| l.kind == LightKind::Sun || (l.kind != LightKind::Area && !l.shadow))
}

fn plain(scene: &Scene) -> bool {
    let mut solids = scene.layers.iter().flat_map(|l| &l.solids);
    solids.all(|s| clear(s) || s.material().is_none_or(|m| !m.lobes.on()))
}

pub(super) fn cut_for(scene: &Scene) -> [bool; 3] {
    let capped = scene
        .cutaway
        .as_ref()
        .is_some_and(|c| c.cap.is_some() && !c.planes.is_empty());
    let clear_air = clear_air(scene);
    [capped, capped && clear_air && plain(scene), clear_air]
}

impl Renderer {
    pub(super) fn choose_depth(&mut self) {
        if let Some(t) = &mut self.targets {
            t.drawn.resolve.2 = self.cut_clear || self.shadow.clip.is_some();
        }
    }

    pub(super) fn prepare_cut(&mut self, device: &Device, scene: &Scene) {
        [self.capped, self.cut_clear, self.clear_air] = cut_for(scene);
        self.choose_depth();
        let slot = &mut self.cut_pipeline[usize::from(self.cut_clear)];
        if self.capped && slot.is_none() {
            let (name, constants): (_, &[(&str, f64)]) = if self.cut_clear {
                ("scene3d.cut_clear", &[("CLEAR_CUT", 1.0), ("LOBES", 0.0)])
            } else {
                ("scene3d.cut", &[])
            };
            let (d, module) = (device.device.clone(), self.scene_module.clone());
            let layout = self.solid_layout.clone();
            let (samples, linear) = (self.families.samples, self.families.linear);
            let forward_z = self.planted.forward_z;
            *slot = Some(later(move || {
                shaded(
                    &d,
                    samples,
                    linear,
                    &module,
                    &layout,
                    forward_z,
                    None,
                    "mesh_vs",
                    "mesh_cut_fs",
                    &mesh_buffers(),
                    name,
                    constants,
                )
            }));
            self.compiled += 1;
            self.names.push(name);
        }
    }

    pub fn compile_whole(&mut self, device: &Device) {
        for (clear_air, cull) in [(false, 0), (false, 1), (true, 0), (true, 1)] {
            self.make_whole(device, PLAIN, clear_air, cull);
        }
    }

    pub(super) fn make_whole(
        &mut self,
        device: &Device,
        kind: usize,
        clear_air: bool,
        cull: usize,
    ) {
        let made = &mut self.whole[kind][usize::from(clear_air)];
        let extra = cfg!(not(target_arch = "wasm32")) && cull < 2;
        if made[cull].is_some() || !(extra || self.cut_clear && kind == PLAIN) {
            return;
        }
        let first = made.iter().flatten().next().cloned();
        let layout = match (kind, &self.rows) {
            (ROWS, Some(rows)) => rows.layout.clone(),
            _ => self.solid_layout.clone(),
        };
        let (d, module) = (device.device.clone(), self.scene_module.clone());
        let (samples, linear) = (self.families.samples, self.families.linear);
        let forward_z = self.planted.forward_z;
        made[cull] = Some(later(move || {
            if let Some(first) = first {
                first.wait();
            }
            let (vs, buffers) = match kind {
                ROWS => ("mesh_row_vs", row_buffers()),
                _ => ("mesh_vs", mesh_buffers()),
            };
            shaded(
                &d,
                samples,
                linear,
                &module,
                &layout,
                forward_z,
                [None, Some(wgpu::Face::Back), Some(wgpu::Face::Front)][cull],
                vs,
                "mesh_fs",
                &buffers,
                WHOLE[kind],
                &[
                    ("CLEAR_CUT", f64::from(u8::from(clear_air))),
                    ("LOBES", f64::from(u8::from(kind != PLAIN))),
                    ("WHOLE", 1.0),
                ],
            )
        }));
        self.compiled += 1;
        if !self.names.contains(&WHOLE[kind]) {
            self.names.push(WHOLE[kind]);
        }
    }

    pub(super) fn whole_for(
        &self,
        kind: usize,
        maps: u32,
        pierced: bool,
    ) -> Option<&wgpu::RenderPipeline> {
        let cull = (maps >> CULL_SHIFT) as usize;
        let [any, clear] = &self.whole[kind];
        let clear = clear[cull].as_ref().filter(|_| self.clear_air);
        let made = clear.or(any[cull].as_ref()).filter(|_| !pierced);
        made.map(|whole| &**whole)
    }

    pub(super) fn turned_over(&self, layer: &str, i: usize, s: &Solid) -> bool {
        let winding = !self.planted.winding_ignores_determinant;
        let slot = self.batches.get(layer).and_then(|b| b.solid_slots.get(i));
        slot.is_some_and(|slot| slot.0 .1 >> CULL_SHIFT != faces(s, winding))
    }

    pub(super) fn opaque_for(&self, maps: u32, pierced: bool) -> &wgpu::RenderPipeline {
        let cull = (maps >> CULL_SHIFT) as usize;
        let cut = self.cut_pipeline[usize::from(self.cut_clear)]
            .as_deref()
            .filter(|_| maps & CUT_BIT != 0);
        let lobes = maps & LOBES_BIT != 0;
        let whole = self.whole_for(usize::from(lobes), maps, pierced);
        let lobed = self.lobed[cull].as_ref().filter(|_| lobes);
        cut.or(whole).or(lobed).unwrap_or_else(|| match cull {
            1 => &self.mesh_culled[0],
            2 => &self.mesh_culled[1],
            _ => &self.mesh_pipeline,
        })
    }
}
