const GLOW_OUTSIDE_COAT: bool = false;
const GLOW_UNDER_FULL_COAT: bool = false;
const GLOW_DIMMED_WITHOUT_COAT: bool = false;
const TARGET_GLOW_UNDIMMED: bool = false;

fn coat_keeps(coat: f32, n: vec3<f32>, p: vec3<f32>) -> f32 {
    let toward = dot(select(n, coat_n, coat_bent), view_at(p));
    return coat * schlick(vec3<f32>(0.04), 1.0, toward).x;
}

fn coat_over(s: Surface) -> f32 {
    return select(s.coat, 0.0, hair_on(s.k) || slabs_on(s.k));
}

fn less_coat(lit: vec3<f32>, in: MeshOut, n: vec3<f32>, s: Surface, glow: vec3<f32>) -> vec3<f32> {
    var coat = coat_over(s);
    if GLOW_DIMMED_WITHOUT_COAT || (GLOW_UNDER_FULL_COAT && coat > 0.0) {
        coat = 1.0;
    }
    if coat <= 0.0 || GLOW_OUTSIDE_COAT {
        return lit;
    }
    return lit - glow * coat_keeps(coat, n, in.world);
}

fn target_glow(in: MeshOut, front: bool, g: array<vec4<f32>, 2>, glow: vec3<f32>) -> vec3<f32> {
    if (in.flags & UNLIT) != 0u || in.surface.w <= 0.0 || TARGET_GLOW_UNDIMMED {
        return glow;
    }
    let n = normalize(in.normal);
    let geometric = select(-n, n, front != ((in.flags & MIRRORED) != 0u));
    var m = Mapped(surface_of(in, geometric), 1.0, geometric, 1.0, glow, 1.0);
    if (in.flags & MAPS) != 0u {
        m = mapped(in, geometric, m.s, g);
    }
    return glow * (1.0 - coat_keeps(coat_over(m.s), m.n, in.world));
}
