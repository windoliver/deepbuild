const PI: f32 = 3.14159265;

struct Fiber {
    v: array<vec4<f32>, 8>,
};

@group(0) @binding(0) var<uniform> fiber: Fiber;
@group(0) @binding(1) var table: texture_storage_2d<rgba16float, write>;

@compute @workgroup_size(8, 8)
fn hair_table(@builtin(global_invocation_id) id: vec3<u32>) {
    let size = textureDimensions(table);
    let angles = size.y / 2u;
    let phi = PI * f32(id.x) / f32(size.x - 1u);
    let sin_o = cos(0.5 * PI * f32(id.y) / f32(angles - 1u));
    let e0 = fiber.v[0];
    let sum = hair_summed(e0.rgb, e0.w, sin_o, phi, fiber.v[1].w, 256u);
    textureStore(table, id.xy, vec4<f32>(sum.through, sum.reflected));
    textureStore(table, id.xy + vec2<u32>(0u, angles), vec4<f32>(sum.inside, 0.0));
}
