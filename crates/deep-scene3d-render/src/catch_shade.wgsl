const CATCH_AROUND: u32 = 65536u;
const AROUND_RAYS: u32 = 32u;
const AROUND_STEPS: u32 = 8u;
const GOLDEN_ANGLE: f32 = 2.3999632;

fn drawn_over(p: vec3<f32>, n: vec3<f32>, d: vec3<f32>, shift: f32) -> bool {
    let radius = ao.size.z;
    let bias = radius * 0.005;
    let size = vec2<f32>(textureDimensions(ao_depth));
    for (var i = 0u; i < AROUND_STEPS; i++) {
        let along = (f32(i) + shift) / f32(AROUND_STEPS);
        let at = p + n * bias + d * radius * along * along;
        let c = ao.clip * vec4<f32>(at, 1.0);
        if c.w <= 1e-6 || any(abs(c.xy) >= vec2<f32>(c.w)) {
            return false;
        }
        let px = floor((vec2<f32>(c.x, -c.y) / c.w * 0.5 + vec2<f32>(0.5)) * size);
        let depth = textureLoad(ao_depth, vec2<i32>(px), 0);
        if depth <= c.z / c.w {
            continue;
        }
        let uv = (px + vec2<f32>(0.5)) / size;
        let seen = ao.inv * vec4<f32>(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, depth, 1.0);
        let q = seen.xyz / seen.w;
        if dot(q - p, n) > bias && distance(q, at) < radius {
            return true;
        }
    }
    return false;
}

fn covered_around(p: vec3<f32>, n: vec3<f32>, pos: vec2<f32>) -> f32 {
    if ao.opts.w == 0u || at_hit {
        return 0.0;
    }
    let turn = fract(52.9829189 * fract(dot(floor(pos), vec2<f32>(0.06711056, 0.00583715))));
    let t = normalize(cross(n, select(vec3<f32>(0.0, 1.0, 0.0), vec3<f32>(1.0, 0.0, 0.0), abs(n.y) > 0.9)));
    let b = cross(n, t);
    var covered = 0.0;
    for (var i = 0u; i < AROUND_RAYS; i++) {
        let spread = (f32(i) + 0.5) / f32(AROUND_RAYS);
        let phi = f32(i) * GOLDEN_ANGLE + turn * TAU;
        let d = (t * cos(phi) + b * sin(phi)) * sqrt(spread) + n * sqrt(1.0 - spread);
        covered += select(0.0, 1.0, drawn_over(p, n, d, fract(turn + f32(i) * 0.618034)));
    }
    return ao.size.w * covered / f32(AROUND_RAYS);
}

fn caught_share(in: MeshOut, n: vec3<f32>, s: Surface, d: Direct) -> f32 {
    if (in.flags & CATCH_AROUND) == 0u {
        return d.removed;
    }
    var around = vec3<f32>(0.0);
    if env.k.x > 0.0 {
        around = env_irradiance(n) * env.k.z;
    } else if frame.sky_top.w > 0.0 {
        around = sky_at(n);
    }
    let ambient = dot(s.base * (1.0 - s.metallic) * around, vec3<f32>(0.2126, 0.7152, 0.0722));
    let open = d.open + ambient;
    if open <= 0.0 {
        return 0.0;
    }
    var covered = 0.0;
    if (in.flags & NO_RECEIVE) == 0u {
        covered = covered_around(in.world, n, in.pos.xy);
    }
    return (d.removed * d.open + ambient * covered) / open;
}

fn caught_shadow(in: MeshOut, share: f32) -> vec4<f32> {
    return vec4<f32>(fogged(vec3<f32>(0.0), in.world) * share, share);
}
