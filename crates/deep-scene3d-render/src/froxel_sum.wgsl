@group(0) @binding(0) var froxel_cells: texture_2d<f32>;
@group(0) @binding(1) var<uniform> froxel_grid: vec4<u32>;
@group(0) @binding(2) var froxel_moments: texture_2d<f32>;

@vertex
fn froxel_sum_vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4<f32> {
    let uv = vec2<f32>(f32((i << 1u) & 2u), f32(i & 2u));
    return vec4<f32>(uv * 2.0 - 1.0, 0.0, 1.0);
}

@fragment
fn froxel_sum_fs(@builtin(position) pos: vec4<f32>) -> @location(0) vec4<f32> {
    let cells = froxel_grid.xy;
    let cols = froxel_grid.z & 0xffffu;
    let slices = froxel_grid.z >> 16u;
    let band = cells.y * ((slices + cols - 1u) / cols);
    let px = vec2<u32>(floor(pos.xy)) - vec2<u32>(0u, froxel_grid.w);
    if px.y >= band {
        return textureLoad(froxel_moments, vec2<i32>(px - vec2<u32>(0u, band)), 0);
    }
    let tile = px / cells;
    let cell = px % cells;
    let last = tile.y * cols + tile.x;
    if last >= slices {
        return vec4<f32>(0.0, 0.0, 0.0, 1.0);
    }
    var scattered = vec3<f32>(0.0);
    var keep = 1.0;
    for (var k = 0u; k <= last; k++) {
        let at = vec2<u32>(k % cols, k / cols) * cells + cell;
        let c = textureLoad(froxel_cells, vec2<i32>(at), 0);
        scattered += keep * c.rgb;
        keep *= c.a;
    }
    return vec4<f32>(scattered, keep);
}
