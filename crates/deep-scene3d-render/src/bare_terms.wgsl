struct Bare {
    kept: vec3<f32>,
    plastic: vec3<f32>,
    metal: vec3<f32>,
};

fn bare_terms(s: Surface, f0: vec3<f32>, f90: f32, f_half: vec3<f32>, nl: f32, dfg_v: vec4<f32>) -> Bare {
    let off = direct_uncompensated();
    if colored_planted(PUBLISHED_BARE_LOBES) {
        return Bare(vec3<f32>(1.0 - max3(f_half)), compensation(f0, dfg_v, off), compensation(s.base, dfg_v, off));
    }
    let dfg_l = dfg_at(nl, clamp(s.rough, 0.045, 1.0));
    let kept = diffuse_kept(f0 * dfg_v.x + f90 * dfg_v.y, f0 * dfg_l.x + f90 * dfg_l.y, f0 * dfg_v.z + f90 * dfg_v.w);
    let metal = select(metal_restored(s.base, dfg_v.xy, dfg_v.z + dfg_v.w), vec3<f32>(1.0), off);
    return Bare(kept, vec3<f32>(1.0), metal);
}
