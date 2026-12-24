struct LampWalk {
    at: vec3<f32>,
    leaves: vec3<f32>,
    enters: vec3<f32>,
};

struct LampEdge {
    a: vec3<f32>,
    b: vec3<f32>,
    on: bool,
};

fn lamp_sides(li: Light) -> u32 {
    return select(4u, 12u, abs(li.right.w - 1.0) < 0.5);
}

fn lamp_corner(li: Light, p: vec3<f32>, i: u32) -> vec3<f32> {
    var x = select(-1.0, 1.0, ((i + 1u) & 2u) != 0u);
    var y = select(-1.0, 1.0, (i & 2u) != 0u);
    if abs(li.right.w - 1.0) < 0.5 {
        let t = f32(i % 12u) * PI / 6.0;
        x = 1.0233267 * cos(t);
        y = 1.0233267 * sin(t);
    }
    return li.pos.xyz - p + li.right.xyz * x + li.up.xyz * y;
}

fn lamp_walk(li: Light, p: vec3<f32>) -> LampWalk {
    return LampWalk(lamp_corner(li, p, 0u), vec3<f32>(0.0), vec3<f32>(0.0));
}

fn lamp_edge(li: Light, p: vec3<f32>, n: vec3<f32>, i: u32, walk: ptr<function, LampWalk>) -> LampEdge {
    var a = (*walk).leaves;
    var b = (*walk).enters;
    if i < lamp_sides(li) {
        a = (*walk).at;
        b = lamp_corner(li, p, i + 1u);
        (*walk).at = b;
        let da = dot(a, n);
        let db = dot(b, n);
        if !colored_planted(AREA_UNCLIPPED) {
            if da <= 0.0 && db <= 0.0 {
                return LampEdge(a, b, false);
            }
            let x = a + (b - a) * (da / (da - db));
            if db <= 0.0 {
                b = x;
                (*walk).leaves = x;
            } else if da <= 0.0 {
                a = x;
                (*walk).enters = x;
            }
        }
    } else if all(a == vec3<f32>(0.0)) {
        return LampEdge(a, b, false);
    }
    return LampEdge(normalize(a), normalize(b), true);
}

fn bowed(a: vec3<f32>, b: vec3<f32>) -> vec3<f32> {
    let x = cross(a, b);
    let len = length(x);
    return x * select(0.0, atan2(len, dot(a, b)) / len - 1.0, len > 1e-6);
}

fn swept(a: vec3<f32>, b: vec3<f32>, start: vec3<f32>) -> vec3<f32> {
    return cross(a - start, b - start) + bowed(a, b);
}

var<private> lamp_middle: vec3<f32>;

fn area_irradiance(li: Light, p: vec3<f32>, n: vec3<f32>) -> vec3<f32> {
    let start = normalize(li.pos.xyz - p);
    var walk = lamp_walk(li, p);
    var sum = vec3<f32>(0.0);
    var corners = vec3<f32>(0.0);
    for (var i = 0u; i <= lamp_sides(li); i++) {
        let e = lamp_edge(li, p, n, i, &walk);
        if e.on {
            sum += swept(e.a, e.b, start);
            corners += e.a + e.b;
        }
    }
    let arrives = select(0.5, -0.5, dot(sum, n) < 0.0) * sum;
    lamp_middle = arrives + 1e-3 * corners;
    return arrives;
}

const LAMP_FROM_ITS_NEAREST_POINT: bool = false;
const LAMP_ON_THE_BASE_ALONE: bool = false;

var<private> lamp_on: bool = false;
var<private> lamp_solid: f32;
var<private> lamp: Light;
var<private> lamp_from: vec3<f32>;
var<private> lamp_wide: vec3<f32>;

fn half_way(l: vec3<f32>, v: vec3<f32>) -> vec3<f32> {
    let sum = l + v;
    return select(normalize(sum), vec3<f32>(0.0), dot(sum, sum) < 1e-12);
}

struct Facet {
    n: vec3<f32>,
    t: vec3<f32>,
    b: vec3<f32>,
    along: vec2<f32>,
};

fn unstretched(f: Facet, h: vec3<f32>) -> vec3<f32> {
    return normalize(vec3<f32>(dot(h, f.t) / f.along.x, dot(h, f.b) / f.along.y, max(dot(h, f.n), 1e-6)));
}

fn slope_length(f: Facet, d: vec3<f32>, c: f32) -> f32 {
    return length(vec3<f32>(f.along.x * dot(d, f.t), f.along.y * dot(d, f.b), c)) / c;
}

fn lamp_glint(f: Facet, v: vec3<f32>) -> vec2<f32> {
    let r = reflect(-v, f.n);
    let start = unstretched(f, normalize(lamp.pos.xyz - lamp_from) + v);
    var walk = lamp_walk(lamp, lamp_from);
    var sum = vec3<f32>(0.0);
    for (var i = 0u; i <= lamp_sides(lamp); i++) {
        let e = lamp_edge(lamp, lamp_from, f.n, i, &walk);
        if !e.on {
            continue;
        }
        var from_a = unstretched(f, e.a + v);
        let to_b = unstretched(f, e.b + v);
        let m = cross(e.a, e.b);
        let near = r - m * (dot(r, m) / max(dot(m, m), 1e-20));
        if dot(cross(e.a, near), m) > 0.0 && dot(cross(near, e.b), m) > 0.0 {
            let c = unstretched(f, normalize(near) + v);
            sum += swept(from_a, c, start);
            from_a = c;
        }
        sum += swept(from_a, to_b, start);
    }
    let flux = select(0.5, -0.5, sum.z < 0.0) * sum;
    let nv = max(dot(f.n, v), 1e-4);
    let seen = dot(flux, vec3<f32>(f.along.x * dot(v, f.t), f.along.y * dot(v, f.b), dot(f.n, v)));
    if seen <= 0.0 {
        return vec2<f32>(0.0, 1.0);
    }
    let h = normalize(f.t * (f.along.x * flux.x) + f.b * (f.along.y * flux.y) + f.n * flux.z);
    let vh = max(dot(v, h), 0.0);
    let l = 2.0 * vh * h - v;
    let from_eye = slope_length(f, v, nv);
    let from_lamp = slope_length(f, l, max(dot(f.n, l), 1e-3));
    let whole = min(2.0 * seen / (PI * nv * (1.0 + from_eye)), 1.0);
    return vec2<f32>(whole * (1.0 + from_eye) / (from_eye + from_lamp), vh);
}

fn lamp_place(li: Light, q: vec3<f32>) -> vec2<f32> {
    let half = vec2<f32>(dot(li.right.xyz, li.right.xyz), dot(li.up.xyz, li.up.xyz));
    return vec2<f32>(dot(q, li.right.xyz), dot(q, li.up.xyz)) / half;
}

fn lamp_behind(v: vec3<f32>) -> bool {
    let q = lamp_from - lamp.pos.xyz;
    let away = dot(v, lamp.dir.xyz);
    let place = abs(lamp_place(lamp, q - v * (dot(q, lamp.dir.xyz) / max(away, 1e-6))));
    return away > 0.0 && max(place.x, place.y) < 1.5;
}

fn nearest_glint(n: vec3<f32>, v: vec3<f32>, a2: f32) -> vec2<f32> {
    let round = abs(lamp.right.w - 1.0) < 0.5;
    let place = mirrored_place(lamp, lamp_from, reflect(-v, n));
    let st = select(on_lamp(place), place / max(length(place), 1.0), round);
    let away = lamp.pos.xyz + lamp.right.xyz * st.x + lamp.up.xyz * st.y - lamp_from;
    let area = select(4.0, PI, round) * length(lamp.right.xyz) * length(lamp.up.xyz);
    let l = normalize(away);
    let share = area / max(dot(away, away), 1e-8);
    let wide = pow(min(sqrt(sqrt(a2)) + 0.5 * sqrt(share / PI), 1.0), 4.0);
    let h = half_way(l, v);
    let nv = max(dot(n, v), 1e-4);
    let nl = max(dot(n, l), 1e-4);
    let vis = 0.5 / (nl * sqrt(nv * nv * (1.0 - wide) + wide) + nv * sqrt(nl * nl * (1.0 - wide) + wide));
    let solid = share * max(-dot(l, lamp.dir.xyz), 0.0);
    return vec2<f32>(ggx(n, h, wide) * vis * nl * a2 / wide * solid, max(dot(v, h), 0.0));
}

const PICTURE_POINTS: f32 = 16.0;

fn streaked_color(f: Facet, v: vec3<f32>) -> vec3<f32> {
    let layer = emission_layer(lamp);
    let size = emission_size(layer);
    let columns = exp2(clamp(round(2.0 + 0.5 * log2(size.x / size.y)), 0.0, 4.0));
    let grid = vec2<f32>(columns, PICTURE_POINTS / columns);
    let level = u32(round(log2(max(max(size.x / grid.x, size.y / grid.y), 1.0))));
    let right = lamp.right.xyz / grid.x;
    let up = lamp.up.xyz / grid.y;
    var sum = vec4<f32>(0.0);
    for (var i = 0.0; i < PICTURE_POINTS; i += 1.0) {
        let st = (2.0 * vec2<f32>(i % columns, floor(i / columns)) + 1.0) / grid - 1.0;
        let d = lamp.pos.xyz + lamp.right.xyz * st.x + lamp.up.xyz * st.y - lamp_from;
        let d2 = max(dot(d, d), 1e-8);
        let l = d * inverseSqrt(d2);
        let x = cross(l, right);
        let y = cross(l, up);
        let wide = min(sqrt(f.along * f.along + max(dot(x, x), dot(y, y)) / d2), vec2<f32>(1.0));
        let lobe = ggx_aniso(f.n, f.t, f.b, half_way(l, v), wide.x, wide.y) * vis_aniso(f.n, f.t, f.b, v, l, wide.x, wide.y);
        let weight = lobe * max(dot(f.n, l), 1e-4) * max(-dot(l, lamp.dir.xyz), 0.0) / d2;
        sum += vec4<f32>(emission_level(layer, 0.5 - 0.5 * st, level, size), 1.0) * weight;
    }
    return sum.rgb / max(sum.w, 1e-20);
}

fn lamp_color(f: Facet, v: vec3<f32>, stretched: bool) -> vec3<f32> {
    if lamp.right.w < 1.5 {
        return vec3<f32>(1.0);
    }
    let st = on_lamp(mirrored_place(lamp, lamp_from, reflect(-v, f.n)));
    let away = lamp.pos.xyz + lamp.right.xyz * st.x + lamp.up.xyz * st.y - lamp_from;
    let wide = 4.0 * f.along.x * length(away);
    if stretched && wide * wide > 4.0 / PICTURE_POINTS * length(lamp.right.xyz) * length(lamp.up.xyz) {
        return streaked_color(f, v);
    }
    return emission_at(lamp, st, wide);
}

fn glint(n: vec3<f32>, v: vec3<f32>, l: vec3<f32>, t: vec3<f32>, x: f32, a2: f32) -> vec4<f32> {
    let a = max(sqrt(a2), 1e-4);
    let at = a + (1.0 - a) * x * x;
    if lamp_on {
        let under = 1e-3 - dot(n, v);
        var up = n;
        if under > 0.0 && lamp_behind(v) {
            up = normalize(n + v * under);
        }
        let along = select(onb(up)[0], normalize(t - up * dot(t, up)), x != 0.0);
        let f = Facet(up, along, cross(up, along), vec2<f32>(at, a));
        var sent: vec2<f32>;
        if LAMP_FROM_ITS_NEAREST_POINT {
            sent = nearest_glint(n, v, a2);
        } else {
            sent = lamp_glint(f, v);
        }
        return vec4<f32>(sent.x * lamp_color(f, v, x != 0.0), sent.y);
    }
    let h = half_way(l, v);
    let vh = max(dot(v, h), 0.0);
    let nl = dot(n, l);
    if nl <= 0.0 {
        return vec4<f32>(0.0, 0.0, 0.0, vh);
    }
    if x != 0.0 {
        let b = cross(n, t);
        return vec4<f32>(vec3<f32>(ggx_aniso(n, t, b, h, at, a) * vis_aniso(n, t, b, v, l, at, a) * nl), vh);
    }
    let nv = max(dot(n, v), 1e-4);
    let vis = 0.5 / max(nl * sqrt(nv * nv * (1.0 - a2) + a2) + nv * sqrt(nl * nl * (1.0 - a2) + a2), 1e-6);
    return vec4<f32>(vec3<f32>(ggx(n, h, a2) * vis * nl), vh);
}

fn sheen_glint(n: vec3<f32>, v: vec3<f32>, l: vec3<f32>, a: f32) -> f32 {
    let nl = max(dot(n, l), 1e-4);
    return sheen_d(max(dot(n, half_way(l, v)), 0.0), a) * sheen_v(max(dot(n, v), 1e-4), nl, a) * nl;
}

struct WideLobe {
    diffuse: bool,
    rough: f32,
    rho: vec3<f32>,
    ms: bool,
};

fn wide_sector(f: WideLobe, n: vec3<f32>, v: vec3<f32>, middle: vec3<f32>, from_a: vec3<f32>, to_b: vec3<f32>) -> vec3<f32> {
    let arrives = 0.5 * (swept(from_a, to_b, middle) + bowed(middle, from_a) + bowed(to_b, middle));
    let solid = select(1.0, -1.0, dot(arrives, middle) < 0.0) * max(length(arrives), 1e-12);
    let along = arrives / solid;
    if f.diffuse {
        return eon(f.rho, f.rough, n, v, along, f.ms) * max(dot(n, along), 0.0) * solid;
    }
    return vec3<f32>(sheen_glint(n, v, along, f.rough) * solid);
}

fn wide_shone(f: WideLobe, n: vec3<f32>, v: vec3<f32>) -> vec3<f32> {
    let middle = normalize(lamp_middle);
    var walk = lamp_walk(lamp, lamp_from);
    let in_halves = lamp_sides(lamp) < 12u;
    var sum = vec3<f32>(0.0);
    for (var i = 0u; i <= lamp_sides(lamp); i++) {
        let e = lamp_edge(lamp, lamp_from, n, i, &walk);
        if !e.on {
            continue;
        }
        let cut = select(e.b, normalize(e.a + e.b), in_halves);
        sum += wide_sector(f, n, v, middle, e.a, cut);
        if in_halves {
            sum += wide_sector(f, n, v, middle, cut, e.b);
        }
    }
    return abs(sum);
}

fn sheen_shone(n: vec3<f32>, v: vec3<f32>, l: vec3<f32>, a: f32) -> vec3<f32> {
    if !lamp_on {
        return vec3<f32>(sheen_glint(n, v, l, a));
    }
    return wide_shone(WideLobe(false, a, vec3<f32>(0.0), false), n, v) * lamp_wide;
}

fn eon_shone(rho: vec3<f32>, r: f32, n: vec3<f32>, v: vec3<f32>, l: vec3<f32>, ms: bool) -> vec3<f32> {
    let nl = dot(n, l);
    if !lamp_on || r <= 0.0 || nl <= 0.0 {
        return eon(rho, r, n, v, l, ms);
    }
    return wide_shone(WideLobe(true, r, rho, ms), n, v) / max(nl * lamp_solid, 1e-12);
}

fn lamp_spread(l: vec3<f32>, t: vec3<f32>) -> vec2<f32> {
    if !lamp_on {
        return vec2<f32>(0.0);
    }
    let to = lamp.pos.xyz - lamp_from;
    let aside = cross(t, l);
    let steep = max(dot(aside, aside), 1e-3);
    let right = lamp.right.xyz - l * dot(lamp.right.xyz, l);
    let up = lamp.up.xyz - l * dot(lamp.up.xyz, l);
    let along = vec2<f32>(dot(right, t), dot(up, t));
    let across = vec2<f32>(dot(right, aside), dot(up, aside));
    let share = select(1.0 / 3.0, 0.25, abs(lamp.right.w - 1.0) < 0.5) / (dot(to, to) * steep);
    return min(vec2<f32>(dot(along, along), dot(across, across) / steep) * share, vec2<f32>(1.0));
}

fn emission_level(layer: i32, uv: vec2<f32>, k: u32, size: vec2<f32>) -> vec3<f32> {
    let w = max(floor(size / exp2(f32(k))), vec2<f32>(1.0));
    var ox = 0.0;
    for (var j = 0u; j < k; j++) {
        ox += max(floor(size.x / exp2(f32(j))), 1.0);
    }
    let px = clamp(uv * w, vec2<f32>(0.5), w - 0.5) + vec2<f32>(ox, 0.0);
    let page = vec2<f32>(256.0, 128.0);
    return vec3<f32>(
        textureSampleLevel(ies_tables, ies_sampler, px / page, layer, 0.0).r,
        textureSampleLevel(ies_tables, ies_sampler, (px + vec2<f32>(128.0, 0.0)) / page, layer, 0.0).r,
        textureSampleLevel(ies_tables, ies_sampler, (px + vec2<f32>(0.0, 64.0)) / page, layer, 0.0).r,
    );
}

fn emission_layer(li: Light) -> i32 {
    return i32(li.right.w - 2.0 + 0.5);
}

fn emission_size(layer: i32) -> vec2<f32> {
    return max(vec2<f32>(
        textureLoad(ies_tables, vec2<i32>(128, 64), layer, 0).r,
        textureLoad(ies_tables, vec2<i32>(129, 64), layer, 0).r,
    ), vec2<f32>(1.0));
}

fn emission_at(li: Light, st: vec2<f32>, footprint: f32) -> vec3<f32> {
    if li.right.w < 1.5 {
        return vec3<f32>(1.0);
    }
    let layer = emission_layer(li);
    let size = emission_size(layer);
    let last = floor(log2(max(size.x, size.y)));
    let texel = 2.0 * length(li.right.xyz) / size.x;
    let lod = clamp(log2(max(footprint / texel, 1.0)), 0.0, last);
    let uv = 0.5 - 0.5 * st;
    let k = u32(floor(lod));
    let a = emission_level(layer, uv, k, size);
    let b = emission_level(layer, uv, min(k + 1u, u32(last)), size);
    return mix(a, b, lod - f32(k));
}

fn on_lamp(st: vec2<f32>) -> vec2<f32> {
    return clamp(st, vec2<f32>(-1.0), vec2<f32>(1.0));
}

fn mirrored_place(li: Light, p: vec3<f32>, r: vec3<f32>) -> vec2<f32> {
    var q = p - li.pos.xyz;
    let toward = dot(r, li.dir.xyz);
    if toward < -1e-4 {
        q -= r * (dot(q, li.dir.xyz) / toward);
    }
    return lamp_place(li, q);
}

fn area_light(li: Light, p: vec3<f32>, n: vec3<f32>, v: vec3<f32>, s: Surface, a2: f32, dfg_v: vec4<f32>) -> vec3<f32> {
    let depth = dot(p - li.pos.xyz, li.dir.xyz);
    if depth <= 0.0 {
        return vec3<f32>(0.0);
    }
    let area = select(4.0, PI, abs(li.right.w - 1.0) < 0.5) * length(li.right.xyz) * length(li.up.xyz);
    lamp = li;
    lamp_from = p;
    lamp_wide = emission_at(li, on_lamp(lamp_place(li, p - li.pos.xyz)), 2.0 * depth);
    lamp_on = true;
    var below = s;
    below.coat = 0.0;
    if LAMP_ON_THE_BASE_ALONE {
        below.k = 0u;
    }
    var out = vec3<f32>(0.0);
    let through = s.k != 0u && (hair_on(s.k) || lobe(s.k, 7u).y > 0.0);
    for (var side = 0u; side < select(1u, 2u, through); side++) {
        var arrives = area_irradiance(li, p, select(n, -n, side == 1u));
        if colored_planted(AREA_AS_POINT) {
            let to = li.pos.xyz - p;
            let l = normalize(to);
            arrives = l * area * max(dot(-l, li.dir.xyz), 0.0) / max(dot(to, to), 1e-8);
        }
        lamp_solid = length(arrives);
        if lamp_solid <= 0.0 {
            continue;
        }
        let b = lobes_along(n, v, arrives / lamp_solid, below, a2, dfg_v);
        out += b.diffuse * lamp_solid * lamp_wide + b.spec;
    }
    if coated(s) {
        let coat = coat_lobe(n, v, n, s);
        out = out * coat.w + coat.xyz * spec_on();
    }
    lamp_on = false;
    return out * li.color.rgb * 4.0 / area;
}
