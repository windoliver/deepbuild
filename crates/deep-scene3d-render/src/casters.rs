use deep_canvas_scene3d::light::AlphaMode;
use deep_canvas_scene3d::scene::{Scene, Solid};
use deep_gpu::device::Device;

use crate::{created, mesh_buffers, shadow, Renderer, MAPS_INDEX, MASK_BIT, SHADOW_PASS};

impl Renderer {
    pub(crate) fn shadow_cut(
        &self,
        op: u64,
        maps: u32,
        local: usize,
    ) -> Option<(wgpu::RenderPipeline, wgpu::BindGroup)> {
        let index = maps & MAPS_INDEX;
        let effect = self.materials.get(&op).and_then(|m| m.as_ref().ok());
        if let Some(cuts) = effect.and_then(|m| m.shadow.as_ref()) {
            return Some((
                cuts[local].clone(),
                self.op_binds.get(&(op, index))?.clone(),
            ));
        }
        let mapped = maps & MASK_BIT != 0 && index != 0 && self.mask_casts;
        let p = self.shadow.mask_maps[local].as_ref().filter(|_| mapped)?;
        Some((p.clone(), self.maps.by_index(index).clone()))
    }

    #[doc(hidden)]
    pub fn ensure_casters(&mut self, device: &Device, scene: &Scene) {
        let mask = |s: &Solid| {
            s.material
                .as_ref()
                .is_some_and(|m| m.alpha_mode == AlphaMode::Mask)
        };
        let casting = || {
            scene
                .layers
                .iter()
                .flat_map(|l| &l.solids)
                .filter(|s| s.cast_shadow)
        };
        self.mask_casts = casting().any(mask);
        let sun_maps = scene.sun.as_ref().is_some_and(|s| s.shadow)
            && (!self.cascaded.list.is_empty() || self.shadow.clip.is_some());
        let wanted = [sun_maps, !self.locals.list.is_empty()];
        let has =
            |p: &[Option<wgpu::RenderPipeline>; 2]| (0..2).all(|k| !wanted[k] || p[k].is_some());
        let made = (has(&self.shadow.pipeline), has(&self.shadow.mask));
        let any = self
            .shadow
            .pipeline
            .iter()
            .chain(&self.shadow.mask)
            .any(Option::is_some);
        if self.planted.casters_once_any && any {
            return;
        }
        let wants = |kind_mask: bool, made: bool| !made && casting().any(|s| mask(s) == kind_mask);
        if !wants(false, made.0) && !wants(true, made.1) {
            return;
        }
        let mut maps: Vec<String> = Vec::new();
        if let Some(sun) = scene.sun.as_ref().filter(|s| s.shadow) {
            if !self.cascaded.list.is_empty() {
                maps.push(format!("{}/cascades", sun.id));
            } else if self.shadow.clip.is_some() {
                maps.push(format!("{}/shadow", sun.id));
            }
        }
        for m in &self.locals.list {
            if let Some(l) = scene.lights.get(m.light) {
                if !maps.contains(&l.id) {
                    maps.push(l.id.clone());
                }
            }
        }
        if maps.is_empty() || (self.log.warming && !self.warm_shadows) {
            return;
        }
        let target = maps.join(", ");
        for kind_mask in [false, true] {
            let made = if kind_mask { made.1 } else { made.0 };
            let casters: Vec<&Solid> = casting().filter(|s| mask(s) == kind_mask).collect();
            if made || casters.is_empty() {
                continue;
            }
            let (name, fs) = if kind_mask {
                (
                    "scene3d.shadow_mask",
                    ["shadow_mask_fs", "local_shadow_mask_fs"],
                )
            } else {
                (SHADOW_PASS, ["shadow_fs", "local_shadow_fs"])
            };
            let module = &self.scene_module;
            let layout = &self.families.draw_layout;
            let slots = if kind_mask {
                &mut self.shadow.mask
            } else {
                &mut self.shadow.pipeline
            };
            for (k, slot) in slots.iter_mut().enumerate() {
                if wanted[k] && slot.is_none() {
                    *slot = Some(shadow_pipeline(
                        &device.device,
                        name,
                        layout,
                        module,
                        ("mesh_vs", &mesh_buffers()),
                        fs[k],
                    ));
                }
            }
            if kind_mask {
                let maps_layout =
                    device
                        .device
                        .create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
                            label: Some("scene3d.shadow_mask_maps"),
                            bind_group_layouts: &[
                                Some(&self.frame_layout),
                                None,
                                None,
                                Some(&self.maps.layout),
                            ],
                            immediate_size: 0,
                        });
                let fs = ["shadow_mask_map_fs", "local_shadow_mask_map_fs"];
                for (k, slot) in self.shadow.mask_maps.iter_mut().enumerate() {
                    if wanted[k] && slot.is_none() {
                        *slot = Some(shadow_pipeline(
                            &device.device,
                            "scene3d.shadow_mask_maps",
                            &maps_layout,
                            module,
                            ("mesh_vs", &mesh_buffers()),
                            fs[k],
                        ));
                    }
                }
            }
            let slots = if kind_mask {
                &mut self.shadow.mask
            } else {
                &mut self.shadow.pipeline
            };
            for (k, slot) in slots.iter_mut().enumerate() {
                if wanted[k] && slot.is_none() {
                    *slot = Some(shadow_pipeline(
                        &device.device,
                        name,
                        layout,
                        module,
                        ("mesh_vs", &mesh_buffers()),
                        fs[k],
                    ));
                }
            }
            let mut sets: Vec<&str> = casters.iter().map(|s| created::caster_set(s)).collect();
            sets.sort_unstable();
            sets.dedup();
            let items = casters
                .iter()
                .map(|s| created::item_of(&s.id).to_string())
                .collect();
            self.made_for
                .insert(name, (items, sets.join(","), target.clone()));
            self.compiled += 1;
            self.names.push(name);
        }
    }
}

pub(crate) fn shadow_pipeline(
    d: &deep_gpu::counted::Wgpu,
    label: &str,
    layout: &wgpu::PipelineLayout,
    module: &wgpu::ShaderModule,
    (vs, buffers): (&str, &[Option<wgpu::VertexBufferLayout>]),
    fs: &str,
) -> wgpu::RenderPipeline {
    d.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
        label: Some(label),
        layout: Some(layout),
        vertex: wgpu::VertexState {
            module,
            entry_point: Some(vs),
            compilation_options: Default::default(),
            buffers,
        },
        primitive: wgpu::PrimitiveState {
            unclipped_depth: d.features().contains(wgpu::Features::DEPTH_CLIP_CONTROL),
            ..Default::default()
        },
        depth_stencil: Some(wgpu::DepthStencilState {
            format: shadow::FORMAT,
            depth_write_enabled: Some(true),
            depth_compare: Some(wgpu::CompareFunction::Less),
            stencil: Default::default(),
            bias: Default::default(),
        }),
        multisample: Default::default(),
        fragment: Some(wgpu::FragmentState {
            module,
            entry_point: Some(fs),
            compilation_options: Default::default(),
            targets: &[],
        }),
        multiview_mask: None,
        cache: None,
    })
}
