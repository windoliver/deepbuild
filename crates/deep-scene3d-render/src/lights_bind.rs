use crate::{EnvState, bind_group, local, oit};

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
) -> wgpu::BindGroup {
    let cube = env.cube.as_ref().map_or(&env.stub, |c| &c.view);
    let to = env.to.as_ref().map_or(&env.stub, |c| &c.view);
    bind_group(
        d,
        "scene3d lights",
        layout,
        [
            lights.as_entire_binding(),
            dfg.as_entire_binding(),
            wgpu::BindingResource::TextureView(cascades),
            wgpu::BindingResource::TextureView(cube),
            wgpu::BindingResource::Sampler(&env.sampler),
            env.buffer.as_entire_binding(),
            wgpu::BindingResource::TextureView(to),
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
            wgpu::BindingResource::TextureView(env.bg_pair.as_ref().unwrap_or(&env.pair_stub)),
            wgpu::BindingResource::TextureView(env.air.view()),
            tints.as_entire_binding(),
            insets.as_entire_binding(),
            covers.as_entire_binding(),
            wgpu::BindingResource::TextureView(probe_cubes),
            probes.as_entire_binding(),
            grids.cells.as_entire_binding(),
            grids.heads.as_entire_binding(),
        ],
    )
}
