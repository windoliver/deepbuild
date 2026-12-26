struct ShadeProbe {
    view: vec4<f32>,
    count: vec4<u32>,
    base: vec4<f32>,
    surface: vec4<f32>,
    specular: vec4<f32>,
};

@group(2) @binding(0) var<uniform> shade_probe: ShadeProbe;
@group(2) @binding(1) var<storage, read> shade_toward: array<vec4<f32>>;
@group(2) @binding(2) var<storage, read_write> shade_lit: array<vec4<f32>>;

@compute @workgroup_size(64)
fn shade_probe_cs(@builtin(global_invocation_id) id: vec3<u32>) {
    let at = id.x + id.y * 65535u * 64u;
    if at >= shade_probe.count.x {
        return;
    }
    let n = vec3<f32>(0.0, 0.0, 1.0);
    let v = shade_probe.view.xyz;
    let l = shade_toward[at].xyz;
    var s = Surface(shade_probe.base.rgb, shade_probe.surface.x, shade_probe.surface.y, shade_probe.surface.z,
        shade_probe.specular.rgb, shade_probe.surface.w, shade_probe.specular.w, shade_probe.count.y,
        vec3<f32>(0.0), vec3<f32>(0.0), 0.0, 0.0, vec3<f32>(0.0), vec3<f32>(0.0));
    let nv = max(dot(n, v), 1e-4);
    let rough = clamp(s.rough, 0.045, 1.0);
    s.film_f0 = film_normal(s, lobe_f0(s));
    s.film_metal = film_normal(s, s.base);
    let dfg_v = dfg_at(nv, rough);
    let a2 = rough * rough * rough * rough;
    if s.k != 0u {
        s.sheen_ev = sheen_e(nv, lobe(s.k, 0u).w, 1.0);
        let size = lobe(s.k, 5u).w;
        let flake = flake_at(vec3<f32>(0.0), vec4<f32>(0.0, 0.0, 0.0, 1.0), n, v, 2.0 * size, size, lobe(s.k, 6u).w, s.coat_rough, 0u);
        s.flake = flake.n;
        s.flake_a2 = flake.a2;
        let extra = extra_lobes(n, v, l, s, a2, dfg_v);
        shade_lit[at] = vec4<f32>(extra.diffuse + extra.spec, 0.0);
        return;
    }
    let b = lobes(n, v, l, s, a2, dfg_v);
    shade_lit[at] = vec4<f32>((b.diffuse + b.spec) * max(dot(n, l), 0.0), 0.0);
}
