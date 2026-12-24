struct Flake {
    n: vec3<f32>,
    a2: f32,
};

const JUST_VISIBLE: f32 = 1e-3;
const INSIDE_ITS_CELL: f32 = 0.01;

fn part_of(c0: vec3<f32>, c1: vec3<f32>, c2: vec3<f32>) -> vec4<f32> {
    let x = normalize(c0);
    let y = normalize(c1 - x * dot(x, c1));
    let z = cross(x, y) * select(-1.0, 1.0, dot(cross(c0, c1), c2) >= 0.0);
    let tr = x.x + y.y + z.z;
    var q: vec4<f32>;
    if tr > 0.0 {
        let k = 0.5 / sqrt(tr + 1.0);
        q = vec4<f32>((y.z - z.y) * k, (z.x - x.z) * k, (x.y - y.x) * k, 0.25 / k);
    } else if x.x > y.y && x.x > z.z {
        let k = 2.0 * sqrt(1.0 + x.x - y.y - z.z);
        q = vec4<f32>(0.25 * k, (y.x + x.y) / k, (z.x + x.z) / k, (y.z - z.y) / k);
    } else if y.y > z.z {
        let k = 2.0 * sqrt(1.0 + y.y - x.x - z.z);
        q = vec4<f32>((y.x + x.y) / k, 0.25 * k, (z.y + y.z) / k, (z.x - x.z) / k);
    } else {
        let k = 2.0 * sqrt(1.0 + z.z - x.x - y.y);
        q = vec4<f32>((z.x + x.z) / k, (z.y + y.z) / k, 0.25 * k, (x.y - y.x) / k);
    }
    q = normalize(q) * select(-1.0, 1.0, q.w >= 0.0);
    return vec4<f32>(q.xyz, pow(abs(dot(c0, cross(c1, c2))), 1.0 / 3.0));
}

fn onb(n: vec3<f32>) -> array<vec3<f32>, 2> {
    let sg = select(-1.0, 1.0, n.z >= 0.0);
    let a = -1.0 / (sg + n.z);
    let b = n.x * n.y * a;
    return array<vec3<f32>, 2>(
        vec3<f32>(1.0 + sg * n.x * n.x * a, sg * b, -sg * n.x),
        vec3<f32>(b, sg + n.y * n.y * a, -n.y),
    );
}

fn rotate_q(q: vec4<f32>, v: vec3<f32>) -> vec3<f32> {
    let t = 2.0 * cross(q.xyz, v);
    return v + q.w * t + cross(q.xyz, t);
}

fn turn_of(part: vec3<f32>) -> vec4<f32> {
    return vec4<f32>(part, sqrt(max(1.0 - dot(part, part), 0.0)));
}

fn laid_on(n: vec3<f32>, v: vec3<f32>, across: vec3<f32>) -> f32 {
    let c = dot(n, v);
    return length(across - v * dot(n, across) * select(-1.0, 1.0, c >= 0.0) / max(abs(c), 1e-3));
}

fn flake_at(at: vec3<f32>, turn: vec4<f32>, n: vec3<f32>, v: vec3<f32>, foot: f32, size: f32, cos_tilt: f32, rough: f32, seed: u32) -> Flake {
    let own = normalize(rotate_q(vec4<f32>(-turn.xyz, turn.w), n));
    let cell = vec3<i32>(floor(at / size - own * INSIDE_ITS_CELL));
    let ct = 1.0 - hash3(cell, seed) * (1.0 - cos_tilt);
    let st = sqrt(max(1.0 - ct * ct, 0.0));
    let phi = 2.0 * PI * hash3(cell, seed + 1u);
    let tb = onb(select(own, vec3<f32>(own.xy, 0.0), abs(own.z) < 1e-3));
    let tilted = tb[0] * (st * cos(phi)) + tb[1] * (st * sin(phi)) + own * ct;
    let wide = clamp(foot / size - 1.0, 0.0, 1.0);
    let spread = 1.0 - (1.0 + cos_tilt + cos_tilt * cos_tilt) / 3.0;
    let a = max(rough * rough, 0.002);
    let m = normalize(mix(rotate_q(turn, tilted), n, wide));
    return Flake(normalize(m + v * max(JUST_VISIBLE - dot(m, v), 0.0)), min(a * a + wide * 2.0 * spread, 1.0));
}
