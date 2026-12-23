use deep_canvas_scene3d::sky::Curve;
use deep_gpu::device::Device;

use crate::{
    clear, mesh_buffers, specialized, target, LightKind, Renderer, Scene, CULL_SHIFT, CUT_BIT,
    DEPTH, IDS_MS, LOBES_BIT, MASK_BIT,
};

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
    let targets = [
        target(linear, Some(wgpu::BlendState::PREMULTIPLIED_ALPHA_BLENDING)),
        target(IDS_MS, None),
    ];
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

fn clear_cutaway(scene: &Scene) -> bool {
    scene.water.is_none()
        && scene.shadowing.soft.is_none()
        && scene.sky.as_ref().is_none_or(|sky| {
            sky.atmosphere.is_none()
                && sky.froxels.is_none()
                && sky.fog_height.is_none()
                && sky.fog_density == 0.0
                && !matches!(sky.fog_curve, Curve::Linear { .. })
        })
        && scene
            .lights
            .iter()
            .all(|l| l.kind == LightKind::Sun || (l.kind != LightKind::Area && !l.shadow))
        && scene
            .layers
            .iter()
            .flat_map(|l| &l.solids)
            .all(|s| clear(s) || s.material().is_none_or(|m| !m.lobes.on()))
}

pub(super) fn cut_for(scene: &Scene) -> (bool, bool) {
    let capped = scene
        .cutaway
        .as_ref()
        .is_some_and(|c| c.cap.is_some() && !c.planes.is_empty());
    (capped, capped && clear_cutaway(scene))
}

impl Renderer {
    pub(super) fn prepare_cut(&mut self, device: &Device, scene: &Scene) {
        (self.capped, self.cut_clear) = cut_for(scene);
        if let Some(t) = &mut self.targets {
            t.drawn.resolve.2 = self.cut_clear;
        }
        let slot = &mut self.cut_pipeline[usize::from(self.cut_clear)];
        if self.capped && slot.is_none() {
            let (name, constants): (_, &[(&str, f64)]) = if self.cut_clear {
                ("scene3d.cut_clear", &[("CLEAR_CUT", 1.0), ("LOBES", 0.0)])
            } else {
                ("scene3d.cut", &[])
            };
            *slot = Some(shaded(
                &device.device,
                self.families.samples,
                self.families.linear,
                &self.scene_module,
                &self.solid_layout,
                self.planted.forward_z,
                None,
                "mesh_vs",
                "mesh_cut_fs",
                &mesh_buffers(),
                name,
                constants,
            ));
            self.compiled += 1;
            self.names.push(name);
        }
    }

    pub(super) fn prepare_whole(&mut self, device: &Device, cull: usize) {
        if !self.cut_clear || self.whole[cull].is_some() {
            return;
        }
        let name = ["scene3d.whole", "scene3d.whole_back", "scene3d.whole_front"][cull];
        self.whole[cull] = Some(shaded(
            &device.device,
            self.families.samples,
            self.families.linear,
            &self.scene_module,
            &self.solid_layout,
            self.planted.forward_z,
            [None, Some(wgpu::Face::Back), Some(wgpu::Face::Front)][cull],
            "mesh_vs",
            "mesh_fs",
            &mesh_buffers(),
            name,
            &[("CLEAR_CUT", 1.0), ("LOBES", 0.0), ("WHOLE", 1.0)],
        ));
        self.compiled += 1;
        self.names.push(name);
    }

    pub(super) fn opaque_for(&self, maps: u32, banded: bool) -> &wgpu::RenderPipeline {
        let cull = (maps >> CULL_SHIFT) as usize;
        let cut = self.cut_pipeline[usize::from(self.cut_clear)]
            .as_ref()
            .filter(|_| maps & CUT_BIT != 0);
        let lobed = self.lobed[cull].as_ref().filter(|_| maps & LOBES_BIT != 0);
        let whole = self.whole[cull]
            .as_ref()
            .filter(|_| self.cut_clear && maps & MASK_BIT == 0 && !banded);
        cut.or(lobed).or(whole).unwrap_or_else(|| match cull {
            1 => &self.mesh_culled[0],
            2 => &self.mesh_culled[1],
            _ => &self.mesh_pipeline,
        })
    }
}
