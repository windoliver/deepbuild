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

const PICTURE_POINTS: u32 = 16u;

struct PictureLobe {
    f: Facet,
    v: vec3<f32>,
    middle: vec2<f32>,
    wide: vec2<f32>,
    glossy: bool,
};

fn picture_weight(li: Light, lobe: PictureLobe, away: vec3<f32>, cell: vec2<f32>) -> f32 {
    let f = lobe.f;
    let d2 = max(dot(away, away), 1e-8);
    let l = away * inverseSqrt(d2);
    let weight = max(-dot(l, li.dir.xyz), 0.0) * max(dot(f.n, l), 1e-4) / d2;
    if !lobe.glossy {
        return weight;
    }
    let h = half_way(l, lobe.v);
    let tilt = 0.25 * inverseSqrt(d2) / max(dot(h, lobe.v), 1e-2);
    let x = li.right.xyz * (tilt * cell.x);
    let y = li.up.xyz * (tilt * cell.y);
    let along = vec2<f32>(dot(x, f.t), dot(y, f.t));
    let across = vec2<f32>(dot(x, f.b), dot(y, f.b));
    let off = vec2<f32>(dot(h, f.t), dot(h, f.b));
    let blur = max(vec2<f32>(dot(along, along), dot(across, across)) - off * off, vec2<f32>(0.0)) / 3.0;
    let a = min(sqrt(f.along * f.along + blur), vec2<f32>(1.0));
    let lean = vec3<f32>(off / a, dot(h, f.n));
    let falls = max(dot(lean, lean), 1.0);
    return weight * vis_aniso(f.n, f.t, f.b, lobe.v, l, a.x, a.y) / (a.x * a.y * falls * falls);
}

fn sine_of(tangent: vec2<f32>) -> vec2<f32> {
    return tangent / sqrt(1.0 + tangent * tangent);
}

fn picture_seen(li: Light, p: vec3<f32>, lobe: PictureLobe) -> vec3<f32> {
    let layer = emission_layer(li);
    let size = emission_size(layer);
    let columns = 1u << u32(clamp(round(2.0 + 0.5 * log2(size.x / size.y)), 0.0, 4.0));
    let outside = max(abs(lobe.middle) - 1.0, vec2<f32>(0.0)) / lobe.wide;
    let wide = lobe.wide * sqrt(1.0 + dot(outside, outside));
    let first = sine_of((-1.0 - lobe.middle) / wide);
    let step = (sine_of((1.0 - lobe.middle) / wide) - first) / vec2<f32>(vec2<u32>(columns, PICTURE_POINTS / columns));
    var sum = vec4<f32>(0.0);
    for (var i = 0u; i < PICTURE_POINTS; i++) {
        let sine = first + (vec2<f32>(vec2<u32>(i % columns, i / columns)) + 0.5) * step;
        let cosine = sqrt(max(1.0 - sine * sine, vec2<f32>(1e-6)));
        let cell = min(wide * step / (cosine * cosine * cosine), vec2<f32>(2.0));
        let st = on_lamp(lobe.middle + wide * sine / cosine);
        let away = li.pos.xyz + li.right.xyz * st.x + li.up.xyz * st.y - p;
        let weight = picture_weight(li, lobe, away, cell) * cell.x * cell.y + 1e-30;
        let texels = 0.5 * cell * size;
        sum += vec4<f32>(emission_across(layer, 0.5 - 0.5 * st, sqrt(texels.x * texels.y), size), 1.0) * weight;
    }
    return sum.rgb / sum.w;
}

fn picture_wide(li: Light, p: vec3<f32>, n: vec3<f32>) -> vec3<f32> {
    if li.right.w < 1.5 {
        return vec3<f32>(1.0);
    }
    let q = p - li.pos.xyz;
    let half = vec2<f32>(length(li.right.xyz), length(li.up.xyz));
    let wide = clamp(dot(q, li.dir.xyz) / half, vec2<f32>(1e-3), vec2<f32>(1e3));
    let f = Facet(n, n, n, vec2<f32>(1.0));
    return picture_seen(li, p, PictureLobe(f, n, lamp_place(li, q), wide, false));
}

fn lamp_color(f: Facet, v: vec3<f32>) -> vec3<f32> {
    if lamp.right.w < 1.5 {
        return vec3<f32>(1.0);
    }
    let r = reflect(-v, f.n);
    let middle = mirrored_place(lamp, lamp_from, r);
    let away = lamp.pos.xyz + lamp.right.xyz * middle.x + lamp.up.xyz * middle.y - lamp_from;
    let tilt = 0.5 / max(length(away) * max(dot(f.n, v), 1e-2), 1e-6);
    let x = (lamp.right.xyz - r * dot(lamp.right.xyz, r)) * tilt;
    let y = (lamp.up.xyz - r * dot(lamp.up.xyz, r)) * tilt;
    let a = vec2<f32>(dot(x, f.t), dot(x, f.b)) / f.along;
    let b = vec2<f32>(dot(y, f.t), dot(y, f.b)) / f.along;
    let wide = vec2<f32>(length(b), length(a)) / max(abs(a.x * b.y - a.y * b.x), 1e-6);
    let lobe = PictureLobe(f, v, middle, clamp(wide, vec2<f32>(1e-3), vec2<f32>(1e3)), true);
    return picture_seen(lamp, lamp_from, lobe);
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
        return vec4<f32>(sent.x * lamp_color(f, v), sent.y);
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
    return wide_shone(WideLobe(false, a, vec3<f32>(0.0), false), n, v) * picture_wide(lamp, lamp_from, n);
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

fn emission_layer(li: Light) -> i32 {
    return i32(li.right.w - 2.0 + 0.5);
}

fn emission_across(layer: i32, uv: vec2<f32>, texels: f32, size: vec2<f32>) -> vec3<f32> {
    let lod = min(log2(max(texels, 1.0)), floor(log2(max(size.x, size.y))));
    let k = u32(lod);
    return mix(emission_level(layer, uv, k, size), emission_level(layer, uv, k + 1u, size), fract(lod));
}

fn on_lamp(st: vec2<f32>) -> vec2<f32> {
    return clamp(st, vec2<f32>(-1.0), vec2<f32>(1.0));
}

fn mirrored_place(li: Light, p: vec3<f32>, r: vec3<f32>) -> vec2<f32> {
    let q = p - li.pos.xyz;
    return lamp_place(li, q - r * (dot(q, li.dir.xyz) / min(dot(r, li.dir.xyz), -1e-2)));
}

fn area_light(li: Light, p: vec3<f32>, n: vec3<f32>, v: vec3<f32>, s: Surface, a2: f32, dfg_v: vec4<f32>) -> vec3<f32> {
    let depth = dot(p - li.pos.xyz, li.dir.xyz);
    if depth <= 0.0 {
        return vec3<f32>(0.0);
    }
    let area = select(4.0, PI, abs(li.right.w - 1.0) < 0.5) * length(li.right.xyz) * length(li.up.xyz);
    lamp = li;
    lamp_from = p;
    lamp_on = true;
    var below = s;
    below.coat = 0.0;
    if LAMP_ON_THE_BASE_ALONE {
        below.k = 0u;
    }
    var out = vec3<f32>(0.0);
    let hair = hair_on(s.k);
    let through = s.k != 0u && (hair || lobe(s.k, 7u).y > 0.0);
    for (var side = 0u; side < select(1u, 2u, through); side++) {
        let facing = select(n, -n, side == 1u);
        var arrives = area_irradiance(li, p, facing);
        if colored_planted(AREA_AS_POINT) {
            let to = li.pos.xyz - p;
            let l = normalize(to);
            arrives = l * area * max(dot(-l, li.dir.xyz), 0.0) / max(dot(to, to), 1e-8);
        }
        lamp_solid = length(arrives);
        if lamp_solid <= 0.0 {
            continue;
        }
        var seen = vec3<f32>(1.0);
        if s.metallic < 1.0 || s.k != 0u {
            seen = picture_wide(li, p, select(facing, vec3<f32>(0.0), hair));
        }
        let b = lobes_along(n, v, arrives / lamp_solid, below, a2, dfg_v);
        out += b.diffuse * lamp_solid * seen + b.spec;
    }
    if coated(s) {
        let coat = coat_lobe(n, v, n, s);
        out = out * coat.w + coat.xyz * spec_on();
    }
    lamp_on = false;
    return out * li.color.rgb * 4.0 / area;
}

fn seen_corner(a: vec3<f32>, b: vec3<f32>, c: vec3<f32>) -> f32 {
    return 2.0 * atan2(abs(dot(a, cross(b, c))), 1.0 + dot(a, b) + dot(b, c) + dot(c, a));
}

fn arriving_from(li: Light, p: vec3<f32>, n: vec3<f32>) -> Arriving {
    let table = u32(li.up.w);
    if li.pos.w < 2.5 {
        return arriving(li, p, table);
    }
    let q = p - li.pos.xyz;
    let d2 = max(dot(q, q), 1e-12);
    let w = q * inverseSqrt(d2);
    let depth = dot(q, li.dir.xyz);
    if depth <= 0.0 {
        return Arriving(-w, vec3<f32>(0.0));
    }
    let side = select(1.0, 0.8862269, abs(li.right.w - 1.0) < 0.5);
    let x = li.right.xyz * side;
    let y = li.up.xyz * side;
    let area = 4.0 * length(x) * length(y);
    var share = area * depth / (d2 * sqrt(d2));
    if d2 < 1e4 * area {
        let a = normalize(x + y - q);
        let c = normalize(-x - y - q);
        share = seen_corner(a, normalize(y - x - q), c) + seen_corner(a, c, normalize(x - y - q));
    }
    let light = li.color.rgb * 4.0 * share / area * picture_wide(li, p, n);
    return Arriving(-w, light * lamp_shape(li, table, w));
}
