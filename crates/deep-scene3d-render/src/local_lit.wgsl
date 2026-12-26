const LAMP_GRAZES: f32 = 0.02;

fn beside_on_face(l: Local, layer: i32, p: vec3<f32>, step: vec3<f32>) -> Tap {
    let ahead = local_tap(l, p + step);
    if ahead.layer == layer {
        return ahead;
    }
    return local_tap(l, p - step);
}

fn lamp_depth_slope(l: Local, t: Tap, p: vec3<f32>, n: vec3<f32>, ray: vec3<f32>, reach: f32) -> vec2<f32> {
    let b = onb(ray);
    let down = ray / min(dot(n, ray), -LAMP_GRAZES);
    let q = beside_on_face(l, t.layer, p, (b[0] - down * dot(n, b[0])) * reach);
    let r = beside_on_face(l, t.layer, p, (b[1] - down * dot(n, b[1])) * reach);
    let u = q.uv - t.uv;
    let v = r.uv - t.uv;
    let det = u.x * v.y - v.x * u.y;
    if q.layer != t.layer || r.layer != t.layer || abs(det) < 1e-12 {
        return vec2<f32>(0.0);
    }
    return vec2<f32>((q.z - t.z) * v.y - (r.z - t.z) * u.y, u.x * (r.z - t.z) - v.x * (q.z - t.z)) / det;
}

fn local_lit(l: Local, place: vec3<f32>, n: vec3<f32>, curved: bool, px: vec2<f32>) -> f32 {
    if l.size.z > 0.5 {
        return tile_lit(l, place, n, curved, px);
    }
    let to = place - l.pos.xyz;
    let dist = max(length(to), 1e-4);
    let ray = to / dist;
    let size = lights.local_size.x;
    let texel = 2.0 * l.info.z * dist / size;
    let world = off_facet(place, -ray, curved);
    let drawn_n = facet_normal(place, n, -ray, curved);
    let p = world + select(-ray * (1.0 + 1.5 * min(tan(acos(clamp(dot(n, -ray), 0.05, 1.0))), 4.0)), drawn_n * 1.5 - ray, curved) * texel;
    let t = local_tap(l, p);
    if !inside_map(t) {
        return 1.0;
    }
    let bias = local_bias(l, texel);
    var lit = 1.0;
    if lights.soft.x > 0.5 && lights.soft.x < 1.5 {
        cast_slope = lamp_depth_slope(l, t, p, drawn_n, ray, texel);
        lit = castano(local_maps, t.uv, t.z - bias, t.layer, size);
        cast_slope = vec2<f32>(0.0);
    } else if lights.soft.x < 0.5 {
        let h = 0.5 / size;
        lit = 0.0;
        lit += textureSampleCompareLevel(local_maps, shadow_cmp, t.uv + vec2<f32>(-h, -h), t.layer, t.z - bias);
        lit += textureSampleCompareLevel(local_maps, shadow_cmp, t.uv + vec2<f32>(h, -h), t.layer, t.z - bias);
        lit += textureSampleCompareLevel(local_maps, shadow_cmp, t.uv + vec2<f32>(-h, h), t.layer, t.z - bias);
        lit += textureSampleCompareLevel(local_maps, shadow_cmp, t.uv + vec2<f32>(h, h), t.layer, t.z - bias);
        lit *= 0.25;
    } else {
        let b = onb(ray);
        let most = lights.soft.w * texel;
        let turn = disk_turn(px);
        let r = l.size.x;
        let search = clamp(r * (dist - l.info.x) / dist, texel, most);
        let taps = u32(lights.soft.y);
        var sum = 0.0;
        var found = 0.0;
        let centre = textureLoad(local_maps, clamp(vec2<i32>(t.uv * size), vec2<i32>(0), vec2<i32>(i32(size) - 1)), t.layer, 0);
        let covered = centre < t.z - bias;
        var under = select(0.0, local_distance(l, centre), covered);
        var below = select(0.0, 1.0, covered);
        for (var j = 0u; j < taps; j++) {
            let v = vogel(j, taps, turn) * search;
            let q = local_tap(l, on_plane(p, b[0] * v.x + b[1] * v.y, drawn_n, ray));
            let at = clamp(vec2<i32>(q.uv * size), vec2<i32>(0), vec2<i32>(i32(size) - 1));
            let d = textureLoad(local_maps, at, q.layer, 0);
            if d < q.z - bias {
                sum += local_distance(l, d);
                found += 1.0;
                if covered && d >= centre {
                    under += local_distance(l, d);
                    below += 1.0;
                }
            }
        }
        if found > 0.5 {
            let blocker = select(sum / found, under / below, covered);
            let radius = clamp(r * max(dist - blocker, 0.0) / blocker, texel, most);
            let count = u32(lights.soft.z);
            lit = 0.0;
            for (var j = 0u; j < count; j++) {
                let v = vogel(j, count, turn) * radius;
                let q = local_tap(l, on_plane(p, b[0] * v.x + b[1] * v.y, drawn_n, ray));
                lit += textureSampleCompareLevel(local_maps, shadow_cmp, q.uv, q.layer, q.z - bias);
            }
            lit = saturate((lit / f32(count) - 0.5 * texel / radius) / (1.0 - 0.5 * texel / radius));
        }
    }
    return mix(1.0, lit, l.size.y);
}
