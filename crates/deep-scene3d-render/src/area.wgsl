fn area_irradiance(li: Light, p: vec3<f32>, n: vec3<f32>, radiance: vec3<f32>) -> vec3<f32> {
    let c = li.pos.xyz - p;
    let r = li.right.xyz;
    let u = li.up.xyz;
    var poly: array<vec3<f32>, 12>;
    var count = 4u;
    if abs(li.right.w - 1.0) < 0.5 {
        count = 12u;
        let k = 1.0233267;
        for (var i = 0u; i < 12u; i++) {
            let t = f32(i) * PI / 6.0;
            poly[i] = c + (r * cos(t) + u * sin(t)) * k;
        }
    } else {
        poly[0] = c - r - u;
        poly[1] = c + r - u;
        poly[2] = c + r + u;
        poly[3] = c - r + u;
    }
    var clipped: array<vec3<f32>, 16>;
    var m = 0u;
    let whole = colored_planted(AREA_UNCLIPPED);
    for (var i = 0u; i < count; i++) {
        let a = poly[i];
        let b = poly[(i + 1u) % count];
        let da = dot(a, n);
        let db = dot(b, n);
        if da > 0.0 || whole {
            clipped[m] = a;
            m++;
        }
        if !whole && (da > 0.0) != (db > 0.0) {
            clipped[m] = a + (b - a) * (da / (da - db));
            m++;
        }
    }
    var sum = 0.0;
    for (var i = 0u; i < m; i++) {
        let a = normalize(clipped[i]);
        let b = normalize(clipped[(i + 1u) % m]);
        let x = cross(a, b);
        let len = length(x);
        if len > 1e-7 {
            sum += acos(clamp(dot(a, b), -1.0, 1.0)) * dot(x / len, n);
        }
    }
    return radiance * (0.5 * abs(sum));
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

fn emission_at(li: Light, st: vec2<f32>, footprint: f32) -> vec3<f32> {
    if li.right.w < 1.5 {
        return vec3<f32>(1.0);
    }
    let layer = i32(li.right.w - 2.0 + 0.5);
    let size = vec2<f32>(
        textureLoad(ies_tables, vec2<i32>(128, 64), layer, 0).r,
        textureLoad(ies_tables, vec2<i32>(129, 64), layer, 0).r,
    );
    let last = floor(log2(max(max(size.x, size.y), 1.0)));
    let texel = 2.0 * length(li.right.xyz) / max(size.x, 1.0);
    let lod = clamp(log2(max(footprint / texel, 1.0)), 0.0, last);
    let uv = vec2<f32>(0.5 - 0.5 * st.x, 0.5 - 0.5 * st.y);
    let k = u32(floor(lod));
    let a = emission_level(layer, uv, k, size);
    let b = emission_level(layer, uv, min(k + 1u, u32(last)), size);
    return mix(a, b, lod - f32(k));
}

fn area_light(li: Light, p: vec3<f32>, n: vec3<f32>, v: vec3<f32>, s: Surface, a2: f32, dfg_v: vec2<f32>) -> vec3<f32> {
    let dir = li.dir.xyz;
    let depth = dot(p - li.pos.xyz, dir);
    if depth <= 0.0 {
        return vec3<f32>(0.0);
    }
    let hx = length(li.right.xyz);
    let hy = length(li.up.xyz);
    let disk = abs(li.right.w - 1.0) < 0.5;
    if brushed(s.k) {
        return brushed_area_light(li, p, n, v, s, a2, dfg_v, disk);
    }
    let area = select(4.0 * hx * hy, PI * hx * hy, disk);
    let radiance = li.color.rgb * 4.0 / area;
    let below = p - dir * depth - li.pos.xyz;
    let near = clamp(vec2<f32>(dot(below, li.right.xyz) / (hx * hx), dot(below, li.up.xyz) / (hy * hy)), vec2<f32>(-1.0), vec2<f32>(1.0));
    var e = area_irradiance(li, p, n, radiance) * emission_at(li, near, 2.0 * depth);
    if colored_planted(AREA_AS_POINT) {
        let d = li.pos.xyz - p;
        let d2 = max(dot(d, d), 1e-8);
        let l = d * inverseSqrt(d2);
        e = li.color.rgb * 4.0 * max(dot(-l, dir), 0.0) * max(dot(n, l), 0.0) / d2;
    }
    var out = lobes(n, v, n, s, a2, dfg_v).diffuse * e;
    if slabs_on(s.k) {
        out = slab_spread(n, v, normalize(li.pos.xyz - p), s) * e;
    }
    let rr = reflect(-v, n);
    let toward = dot(rr, dir);
    var q = p - dir * dot(p - li.pos.xyz, dir);
    if toward < -1e-4 {
        q = p + rr * (dot(li.pos.xyz - p, dir) / toward);
    }
    var st = vec2<f32>(dot(q - li.pos.xyz, li.right.xyz) / (hx * hx), dot(q - li.pos.xyz, li.up.xyz) / (hy * hy));
    if disk {
        st = st / max(length(st), 1.0);
    } else {
        st = clamp(st, vec2<f32>(-1.0), vec2<f32>(1.0));
    }
    let at = li.pos.xyz + li.right.xyz * st.x + li.up.xyz * st.y;
    let d = at - p;
    let d2 = max(dot(d, d), 1e-8);
    let l = d * inverseSqrt(d2);
    let nl = dot(n, l);
    let facing = dot(-l, dir);
    if nl > 0.0 && facing > 0.0 {
        let a = sqrt(sqrt(a2));
        let widened = 0.5 * sqrt(area / PI) * inverseSqrt(d2);
        let wide = clamp(a + widened, 0.0, 1.0);
        let a2w = wide * wide * wide * wide;
        let energy = a2 / max(a2w, 1e-8);
        let seen = emission_at(li, st, 2.0 * a * sqrt(d2));
        var spec = lobes(n, v, l, s, a2w, dfg_v).spec * energy;
        if slabs_on(s.k) {
            spec = slab_lobes(n, v, l, s, a2, widened).spec;
        }
        out += spec * radiance * seen * area * facing / d2 * nl;
    }
    return out;
}
