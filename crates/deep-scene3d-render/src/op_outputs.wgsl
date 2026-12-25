fn lobe(k: u32, i: u32) -> vec4<f32> {
    if op_lobes_on {
        return op_lobes[i];
    }
    return lobe_table[k - 1u].v[i];
}

fn entry_of(k: u32) -> array<vec4<f32>, 8> {
    if op_lobes_on {
        return op_lobes;
    }
    return lobe_table[k - 1u].v;
}

var<private> op_lobes: array<vec4<f32>, 8>;
var<private> op_lobes_on: bool = false;
var<private> op_occlusion: f32 = 1.0;
var<private> op_normal: vec4<f32> = vec4<f32>(0.0);
var<private> op_coat_normal: vec4<f32> = vec4<f32>(0.0);
var<private> coat_n: vec3<f32> = vec3<f32>(0.0);
var<private> coat_bent: bool = false;
var<private> op_slabs: array<vec4<f32>, 8>;
var<private> op_slabs_on: bool = false;

