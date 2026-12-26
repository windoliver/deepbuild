const COLORED: u32 = 32u;

const COLORED_NO_DEPTH: u32 = 1u;
const FILTER_IN_COLOR_PASS: u32 = 2u;
const FILTER_UNCLAMPED: u32 = 4u;
const AMBIENT_IGNORES_NORMAL: u32 = 8u;
const AREA_AS_POINT: u32 = 16u;
const FOUR_FIXED_TAPS: u32 = 64u;
const AREA_UNCLIPPED: u32 = 128u;
const NEAREST_LEVEL: u32 = 256u;
const COARSEST_PAST_LAST: u32 = 512u;
const COAT_SHARE_TWICE: u32 = 1024u;
const COAT_BASE_UNDIMMED: u32 = 2048u;
const AMBIENT_DROPPED: u32 = 4096u;
const PUBLISHED_BARE_LOBES: u32 = 8192u;
const SUN_RAISED: f32 = 1.45;
override COLORED_PLANT: u32 = 0u;

fn colored_planted(bit: u32) -> bool {
    return (bitcast<u32>(lights.fill_view.y) & bit) != 0u;
}

fn coat_share(s: Surface, nv: f32) -> f32 {
    return (0.04 + 0.96 * pow(max(1.0 - nv, 0.0), 5.0)) * s.coat;
}

fn coated(s: Surface) -> bool {
    return s.coat > 0.0 && (HAIR_OVER_BASE || !hair_on(s.k));
}

fn past_coat(share: f32) -> f32 {
    var under = 1.0 - share;
    if colored_planted(COAT_SHARE_TWICE) {
        under = under * under;
    }
    if colored_planted(COAT_BASE_UNDIMMED) {
        under = 1.0;
    }
    return under;
}

fn coat_lobe(n: vec3<f32>, v: vec3<f32>, l: vec3<f32>, s: Surface) -> vec4<f32> {
    let cn = select(n, coat_n, coat_bent);
    let share = coat_share(s, max(dot(cn, v), 1e-4));
    let a = max(s.coat_rough * s.coat_rough, 0.002);
    return vec4<f32>(share * glint(cn, v, l, vec3<f32>(0.0), 0.0, a * a).xyz, past_coat(share));
}

fn layers_pass(n: vec3<f32>, v: vec3<f32>, s: Surface) -> f32 {
    let nv = max(dot(select(n, coat_n, coat_bent), v), 1e-4);
    return past_coat(coat_share(s, nv)) * (1.0 - max3(lobe(s.k, 0u).rgb) * s.sheen_ev) * past_flakes(s.k);
}

fn film_normal(s: Surface, below: vec3<f32>) -> vec3<f32> {
    if s.k == 0u || lobe(s.k, 4u).w <= 0.0 {
        return vec3<f32>(0.0);
    }
    let film = lobe(s.k, 5u);
    return iridescence(film.x, 1.0, film.y, below);
}

fn mip_level(level: f32) -> f32 {
    return select(level, round(level), colored_planted(NEAREST_LEVEL));
}

fn frosted(uv: vec2<f32>, lod: f32) -> vec3<f32> {
    if colored_planted(COARSEST_PAST_LAST) {
        return textureSampleLevel(opaque, env_sampler, uv, lod).rgb;
    }
    let size = vec2<f32>(textureDimensions(opaque));
    let level = max(-log2(exp2(-lod) + 2.0 / max(size.x, size.y)), 0.0);
    if level == 0.0 {
        return textureSampleLevel(opaque, env_sampler, uv, 0.0).rgb;
    }
    let apart = (exp2(level) - 1.0) * 0.375 / size;
    var sum = vec3<f32>(0.0);
    for (var k = 0; k < 9; k++) {
        let o = vec2<f32>(f32(k % 3) - 1.0, f32(k / 3) - 1.0);
        let w = (2.0 - abs(o.x)) * (2.0 - abs(o.y));
        sum += w * textureSampleLevel(opaque, env_sampler, uv + o * apart, max(level - 2.0, 0.0)).rgb;
    }
    return sum / 16.0;
}

fn transmittance(in: MeshOut) -> vec3<f32> {
    var base = vec4<f32>(in.base.rgb, in.emission.w);
    if (in.flags & MAPS) != 0u && has_map(0u) {
        base = base * textureSampleLevel(map_base, sampler_base, map_uv(0u, in.uv), 0.0);
    }
    let k = (in.op.w >> 10u) & 1023u;
    var through = 0.0;
    var open = 1.0;
    if k != 0u {
        through = lobe_table[k - 1u].v[3].x;
        open = past_flakes(k);
    }
    let tau = select(base.rgb, through * base.rgb, through > 0.0) * open;
    let a = select(1.0, clamp(base.a, 0.0, 1.0), ((in.flags >> 7u) & 3u) == 2u);
    return clamp(vec3<f32>(1.0 - a) + a * tau, vec3<f32>(0.0), vec3<f32>(1.0));
}

@vertex
fn colored_vs(
    @builtin(vertex_index) vi: u32,
    @location(0) p: vec3<f32>,
    @location(1) n: vec4<f32>,
    @location(2) r0: vec4<f32>,
    @location(3) r1: vec4<f32>,
    @location(4) r2: vec4<f32>,
    @location(5) color: u32,
    @location(6) pick: u32,
    @location(7) flags: u32,
    @location(8) tie: u32,
    @location(9) emission: vec4<f32>,
    @location(10) base: vec4<f32>,
    @location(11) surface: vec4<f32>,
    @location(12) specular: vec4<f32>,
    @location(13) uv: vec4<f32>,
    @location(14) tangent: vec4<f32>,
    @location(15) op: vec4<u32>,
) -> MeshOut {
    var out = mesh_out(p, n, Element(r0, r1, r2, color, pick, flags, tie, emission, base, surface, specular, op), uv, tangent);
    out.pos = frame.clip * vec4<f32>(out.world, 1.0);
    out.pos.z = clamp(out.pos.z, 0.0, out.pos.w);
    return out;
}

fn colored_out(in: MeshOut, front: bool, light_filter: vec3<f32>) -> vec4<f32> {
    if (front == ((in.flags & MIRRORED) != 0u) && (in.flags & DOUBLE_SIDED) == 0u)
        || ((in.flags & CUT) != 0u && cut_hides(in.world))
        || !band_keeps(vec2<u32>(in.pos.xy), in.mask.x) {
        discard;
    }
    var f = clamp(light_filter, vec3<f32>(0.0), vec3<f32>(1.0));
    if (COLORED_PLANT & FILTER_UNCLAMPED) != 0u {
        f = max(light_filter, vec3<f32>(0.0));
    }
    if (COLORED_PLANT & FILTER_IN_COLOR_PASS) != 0u {
        f = vec3<f32>(1.0);
    }
    return vec4<f32>(transmittance(in) * f, in.pos.z);
}

@fragment
fn colored_fs(in: MeshOut, @builtin(front_facing) front: bool) -> @location(0) vec4<f32> {
    if cut_out(in, in.emission.w) {
        discard;
    }
    return colored_out(in, front, vec3<f32>(1.0));
}

fn tint_tap(i: u32, t: Tap) -> vec3<f32> {
    let size = f32(textureDimensions(shadow_map).x);
    let at = t.uv * size - 0.5;
    let base = vec2<i32>(floor(at));
    let f = at - floor(at);
    let most = i32(size) - 1;
    var sum = vec3<f32>(0.0);
    for (var y = 0; y < 2; y++) {
        for (var x = 0; x < 2; x++) {
            let q = clamp(base + vec2<i32>(x, y), vec2<i32>(0), vec2<i32>(most));
            let c = textureLoad(air, q, i32(i) + 1, 0);
            let past = t.z - 1e-4 > c.a || colored_planted(COLORED_NO_DEPTH);
            let w = select(1.0 - f.x, f.x, x == 1) * select(1.0 - f.y, f.y, y == 1);
            sum += w * select(vec3<f32>(1.0), c.rgb, past);
        }
    }
    return sum;
}

fn sun_tint(place: vec3<f32>, n: vec3<f32>, curved: bool) -> vec3<f32> {
    if !colored_planted(COLORED) {
        return vec3<f32>(1.0);
    }
    let d = dot(place - lights.view.xyz, lights.forward.xyz);
    for (var i = 0u; i < lights.count.w; i++) {
        if cascade_holds(i, d, place) {
            let c = clamp(dot(n, frame.light.xyz), 0.05, 1.0);
            let slope = min(sqrt(1.0 - c * c) / c, 4.0);
            let toward = frame.light.xyz * (1.0 + 1.5 * slope);
            let world = off_facet(place, frame.light.xyz, curved);
            let drawn_n = facet_normal(place, n, frame.light.xyz, curved);
            let p = world + select(toward, drawn_n * 1.5, curved) * lights.texels[i];
            let t = cascade_tap(i, p);
            if !inside_cascade(t) {
                return vec3<f32>(1.0);
            }
            return tint_tap(i, t);
        }
    }
    return vec3<f32>(1.0);
}

fn shaft_tint(p: vec3<f32>) -> vec3<f32> {
    if !colored_planted(COLORED) {
        return vec3<f32>(1.0);
    }
    let d = dot(p - lights.view.xyz, lights.forward.xyz);
    for (var i = 0u; i < lights.count.w; i++) {
        if cascade_holds(i, d, p) {
            let t = cascade_tap(i, p);
            if !inside_cascade(t) {
                return vec3<f32>(1.0);
            }
            return tint_tap(i, t);
        }
    }
    return vec3<f32>(1.0);
}
