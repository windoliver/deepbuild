const SLAB_BASE: u32 = 0u;
const SLAB_DIELECTRIC: u32 = 1u;
const SLAB_CONDUCTOR: u32 = 2u;
const SLAB_SUBSURFACE: u32 = 3u;
const SLAB_SHEEN: u32 = 4u;
const SLAB_FLAKE: u32 = 5u;
const SHEEN_FLOOR: f32 = 0.1;

struct Slab {
    color: vec3<f32>,
    ior: f32,
    depth: vec3<f32>,
    rough: f32,
    coverage: f32,
    kind: u32,
};

fn slab_from(a: vec4<f32>, b: vec4<f32>) -> Slab {
    let bits = bitcast<u32>(b.w);
    let rough = f32(bits & 8191u) / 8191.0;
    let coverage = f32((bits >> 13u) & 8191u) / 8191.0;
    return Slab(a.rgb, a.w, b.rgb, rough, coverage, (bits >> 26u) & 7u);
}

fn slab_fresnel(c: Slab) -> vec2<f32> {
    let r = (c.ior - 1.0) / (c.ior + 1.0);
    return vec2<f32>(r * r, min(50.0 * r * r, 1.0));
}

fn slab_secant(mu: f32, ior: f32) -> f32 {
    return 1.0 / sqrt(max(1.0 - (1.0 - mu * mu) / (ior * ior), 1e-6));
}

fn slab_mean_secant(ior: f32) -> f32 {
    return 2.0 * ior * ior * (1.0 - sqrt(max(1.0 - 1.0 / (ior * ior), 0.0)));
}

fn slab_passes(c: Slab, reflected: f32, secants: f32) -> vec3<f32> {
    var through = vec3<f32>(0.0);
    if c.kind == SLAB_DIELECTRIC {
        through = (1.0 - reflected) * c.color;
    } else if c.kind == SLAB_SHEEN {
        through = vec3<f32>(1.0 - reflected * max(c.color.r, max(c.color.g, c.color.b)));
    }
    return vec3<f32>(1.0 - c.coverage) + c.coverage * through * exp(-c.depth * secants);
}
