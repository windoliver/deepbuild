const PI: f32 = 3.14159265;
const STEPS: u32 = 256u;

struct Fiber {
    v: array<vec4<f32>, 8>,
};

@group(0) @binding(0) var<uniform> fiber: Fiber;
@group(0) @binding(1) var table: texture_storage_2d<rgba16float, write>;

fn hair_np(x: f32, s: f32) -> f32 {
    let d = x - 2.0 * PI * round(x / (2.0 * PI));
    let e = exp(-abs(d) / s);
    let cdf = 1.0 / (1.0 + exp(-PI / s));
    return e / (s * (1.0 + e) * (1.0 + e)) / (2.0 * cdf - 1.0);
}

@compute @workgroup_size(8, 8)
fn hair_table(@builtin(global_invocation_id) id: vec3<u32>) {
    let size = textureDimensions(table);
    let angles = size.y / 4u;
    let row = u32(fiber.v[4].y) + id.y;
    let phi = PI * f32(id.x) / f32(size.x - 1u);
    let sin_o = cos(0.5 * PI * f32(id.y) / f32(angles - 1u));
    let s = fiber.v[1].w;
    var through = vec4<f32>(0.0);
    var inside = vec4<f32>(0.0);
    let step = PI / f32(STEPS);
    for (var j = 0u; j < STEPS; j++) {
        let g = -0.5 * PI + (f32(j) + 0.5) * step;
        let w = 0.5 * cos(g) * step;
        let p = hair_paths(fiber.v[0].rgb, fiber.v[0].w, sin_o, g);
        let r = p.reflected * hair_np(phi + 2.0 * g, s);
        through += w * vec4<f32>(p.through * hair_np(phi - (2.0 * p.gamma_t - 2.0 * g + PI), s), r);
        inside += w * vec4<f32>(p.inside * hair_np(phi - (4.0 * p.gamma_t - 2.0 * g + 2.0 * PI), s), 0.0);
    }
    textureStore(table, vec2<u32>(id.x, row), through);
    textureStore(table, vec2<u32>(id.x, row + angles), inside);
}
