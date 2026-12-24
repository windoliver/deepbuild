const BRUSH_READS_ROUND: bool = false;

fn brush_albedo(n: vec3<f32>, v: vec3<f32>, s: Surface, strength: f32) -> vec2<f32> {
    let rough = clamp(s.rough, 0.045, 1.0);
    let across = rough * rough;
    let along = across + (1.0 - across) * select(strength * strength, 0.0, BRUSH_READS_ROUND);
    let even = even_width(along, across);
    let nv = max(dot(n, v), 1e-4);
    let slope = vec2<f32>(along * dot(s.t, v), across * dot(cross(n, s.t), v)) / even;
    return dfg_at(nv / length(vec3<f32>(slope, nv)), sqrt(even));
}

const LIGHT_POINTS: f32 = 16.0;

fn brushed(k: u32) -> bool {
    return k != 0u && !slabs_on(k) && !hair_on(k) && lobe(k, 1u).x != 0.0;
}

fn brushed_area_light(li: Light, p: vec3<f32>, n: vec3<f32>, v: vec3<f32>, s: Surface, a2: f32, dfg_v: vec2<f32>, disk: bool) -> vec3<f32> {
    let columns = exp2(clamp(round(2.0 + 0.5 * log2(length(li.right.xyz) / length(li.up.xyz))), 0.0, 4.0));
    let grid = vec2<f32>(columns, LIGHT_POINTS / columns);
    let half_gap = select(1.0 / grid, vec2<f32>(0.5 * sqrt(PI / LIGHT_POINTS)), disk);
    let right = li.right.xyz * half_gap.x;
    let up = li.up.xyz * half_gap.y;
    var part = s;
    var out = vec3<f32>(0.0);
    for (var i = 0.0; i < LIGHT_POINTS; i += 1.0) {
        var st = (2.0 * vec2<f32>(i % columns, floor(i / columns)) + 1.0) / grid - 1.0;
        if disk {
            let turn = i * 2.399963;
            st = sqrt((i + 0.5) / LIGHT_POINTS) * vec2<f32>(cos(turn), sin(turn));
        }
        let d = li.pos.xyz + li.right.xyz * st.x + li.up.xyz * st.y - p;
        let d2 = max(dot(d, d), 1e-8);
        let l = d * inverseSqrt(d2);
        let x = cross(l, right);
        let y = cross(l, up);
        let widened = max(dot(x, x), dot(y, y)) / d2;
        part.coat_rough = pow(min(pow(s.coat_rough, 4.0) + widened, 1.0), 0.25);
        part.flake_a2 = min(s.flake_a2 + widened, 1.0);
        let seen = emission_at(li, st, 2.0 * length(right)) * max(dot(-l, li.dir.xyz), 0.0) / d2;
        out += extra_lobes(n, v, l, part, min(a2 + widened, 1.0), dfg_v) * seen;
    }
    return out * li.color.rgb * 4.0 / LIGHT_POINTS;
}
