use deep_gpu::device::Device;

use crate::cascades::cascade_stub;
use crate::{bind_group, local, oit, EnvState, Renderer};

#[allow(clippy::too_many_arguments)]
pub(crate) fn lights_bind(
    d: &deep_gpu::counted::Wgpu,
    layout: &wgpu::BindGroupLayout,
    [lights, dfg, adjusts, lobes]: [&wgpu::Buffer; 4],
    oit: &oit::Oit,
    cascades: &wgpu::TextureView,
    env: &EnvState,
    glass: &wgpu::TextureView,
    locals: &wgpu::TextureView,
    ies: &local::Tables,
    grid: &wgpu::Buffer,
    [tints, insets, covers]: [&wgpu::Buffer; 3],
    (probe_cubes, probes): (&wgpu::TextureView, &wgpu::Buffer),
    grids: &crate::grids::Store,
    colored: Option<&wgpu::TextureView>,
) -> wgpu::BindGroup {
    bind_group(
        d,
        "scene3d lights",
        layout,
        [
            lights.as_entire_binding(),
            dfg.as_entire_binding(),
            wgpu::BindingResource::TextureView(cascades),
            wgpu::BindingResource::TextureView(env.pair.as_ref().unwrap_or(&env.pair_stub)),
            wgpu::BindingResource::Sampler(&env.sampler),
            env.buffer.as_entire_binding(),
            grids.heads.as_entire_binding(),
            wgpu::BindingResource::Sampler(&env.compare),
            adjusts.as_entire_binding(),
            oit.heads.as_entire_binding(),
            oit.nodes.as_entire_binding(),
            oit.info.as_entire_binding(),
            lobes.as_entire_binding(),
            wgpu::BindingResource::TextureView(glass),
            wgpu::BindingResource::TextureView(locals),
            wgpu::BindingResource::TextureView(&ies.view),
            wgpu::BindingResource::Sampler(&ies.sampler),
            grid.as_entire_binding(),
            wgpu::BindingResource::TextureView(&grids.view),
            wgpu::BindingResource::TextureView(colored.unwrap_or(env.air.view())),
            tints.as_entire_binding(),
            insets.as_entire_binding(),
            covers.as_entire_binding(),
            wgpu::BindingResource::TextureView(probe_cubes),
            probes.as_entire_binding(),
        ],
    )
}

impl Renderer {
    pub(crate) fn rebind_lights(&mut self, device: &Device) {
        let glass = self.glass.as_ref().map(|g| &g.view);
        self.lights_bind = self.bind_lights(device, &self.lights_buffer, None, glass);
        self.lights_generation += 1;
        self.bound = self.shared_bound();
    }

    pub(crate) fn bind_lights(
        &self,
        device: &Device,
        lights: &wgpu::Buffer,
        lists: Option<&wgpu::Buffer>,
        glass: Option<&wgpu::TextureView>,
    ) -> wgpu::BindGroup {
        let stub;
        let cascades = match &self.cascaded.texture {
            Some((array, _)) => array,
            None => {
                stub = cascade_stub(&device.device);
                &stub
            }
        };
        let local_stub;
        let locals = match &self.locals.texture {
            Some((array, _)) => array,
            None => {
                local_stub = cascade_stub(&device.device);
                &local_stub
            }
        };
        lights_bind(
            &device.device,
            &self.lights_layout,
            [
                lights,
                &self.dfg_buffer,
                &self.adjust_buffer,
                &self.lobe_buffer,
            ],
            &self.oit,
            cascades,
            &self.env,
            glass.unwrap_or(&self.glass_stub),
            locals,
            &self.ies,
            lists.unwrap_or(&self.cluster_buffer),
            [&self.tints.buffer, &self.insets.buffer, &self.covers.buffer],
            (&self.reflections.view, &self.reflections.buffer),
            &self.grids,
            self.colored.view(),
        )
    }
}
