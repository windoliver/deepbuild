
struct AirParams {
    planet: vec4<f32>,
    rayleigh: vec4<f32>,
    mie: vec4<f32>,
    ozone: vec4<f32>,
    albedo: vec4<f32>,
    sun: vec4<f32>,
    view: vec4<f32>,
    eye: vec4<f32>,
    inverse_clip: mat4x4<f32>,
}

@group(0) @binding(0) var<uniform> air: AirParams;
@group(1) @binding(0) var transmittance_t: texture_2d<f32>;
@group(1) @binding(1) var transmittance_s: sampler;
@group(2) @binding(0) var multi_t: texture_2d<f32>;
@group(2) @binding(1) var multi_s: sampler;

const PI: f32 = 3.14159265358979;
const TRANSMITTANCE: vec2<u32> = vec2<u32>(256u, 64u);
const MULTI: vec2<u32> = vec2<u32>(32u, 32u);
const SKY_VIEW: vec2<u32> = vec2<u32>(192u, 104u);
const AERIAL: vec3<u32> = vec3<u32>(32u, 32u, 16u);

@vertex
fn air_vs(@builtin(vertex_index) vi: u32) -> @builtin(position) vec4<f32> {
    let x = f32((vi << 1u) & 2u);
    let y = f32(vi & 2u);
    return vec4<f32>(x * 2.0 - 1.0, 1.0 - y * 2.0, 0.0, 1.0);
}

fn bottom() -> f32 {
    return air.planet.x;
}

fn height() -> f32 {
    return air.planet.y;
}

fn lift(alt: f32) -> f32 {
    return alt * (2.0 * bottom() + alt);
}

fn extinction(alt: f32) -> vec3<f32> {
    let h = max(alt, 0.0);
    let r = exp(-h / air.rayleigh.w);
    let m = exp(-h / air.mie.z);
    let o = max(1.0 - abs(h - air.ozone.w) / (0.5 * air.albedo.w), 0.0);
    return air.rayleigh.xyz * r + (air.mie.x + air.mie.y) * m + air.ozone.xyz * o;
}

fn scattering(alt: f32) -> vec4<f32> {
    let h = max(alt, 0.0);
    return vec4<f32>(air.rayleigh.xyz * exp(-h / air.rayleigh.w), air.mie.x * exp(-h / air.mie.z));
}

fn to_top(r: f32, alt: f32, mu: f32) -> f32 {
    let t = height();
    let disc = r * r * mu * mu + (t - alt) * (2.0 * bottom() + t + alt);
    return max(-r * mu + sqrt(max(disc, 0.0)), 0.0);
}

fn to_ground(r: f32, alt: f32, mu: f32) -> f32 {
    let up = lift(alt);
    let disc = r * r * mu * mu - up;
    if mu >= 0.0 || disc < 0.0 {
        return -1.0;
    }
    return max(up / (-r * mu + sqrt(disc)), 0.0);
}

fn along(r: f32, alt: f32, mu: f32, x: f32) -> vec2<f32> {
    let lifted = lift(alt) + 2.0 * r * mu * x + x * x;
    let rp = sqrt(bottom() * bottom() + lifted);
    return vec2<f32>(rp, lifted / (rp + bottom()));
}

fn optical_depth(r: f32, alt: f32, mu: f32) -> vec3<f32> {
    const STEPS: u32 = 40u;
    let dx = to_top(r, alt, mu) / f32(STEPS);
    var tau = vec3<f32>(0.0);
    for (var i = 0u; i <= STEPS; i++) {
        let w = select(1.0, 0.5, i == 0u || i == STEPS);
        tau += w * extinction(along(r, alt, mu, dx * f32(i)).y) * dx;
    }
    return tau;
}

fn transmittance(rp: f32, alt: f32, mu: f32) -> vec3<f32> {
    let t = height();
    let b = bottom();
    let a = clamp(alt, 0.0, t);
    let r = clamp(rp, b, b + t);
    let h = sqrt(lift(t));
    let rho = sqrt(lift(a));
    let d = to_top(r, a, mu);
    let dmin = t - a;
    let dmax = rho + h;
    let uv = vec2<f32>((d - dmin) / max(dmax - dmin, 1e-3), rho / h);
    return textureSampleLevel(transmittance_t, transmittance_s, clamp(uv, vec2<f32>(0.0), vec2<f32>(1.0)), 0.0).rgb;
}

fn sun_seen(rp: f32, alt: f32, mu_s: f32) -> vec3<f32> {
    if to_ground(rp, alt, mu_s) >= 0.0 {
        return vec3<f32>(0.0);
    }
    return transmittance(rp, alt, mu_s);
}

fn multi(alt: f32, mu_s: f32) -> vec3<f32> {
    let uv = clamp(vec2<f32>(0.5 * (mu_s + 1.0), alt / height()), vec2<f32>(0.0), vec2<f32>(1.0));
    return textureSampleLevel(multi_t, multi_s, uv, 0.0).rgb * air.planet.z;
}

@fragment
fn transmittance_fs(@builtin(position) pos: vec4<f32>) -> @location(0) vec4<f32> {
    let t = height();
    let b = bottom();
    let h = sqrt(lift(t));
    let x = pos.xy / vec2<f32>(TRANSMITTANCE);
    let rho = h * x.y;
    let r = sqrt(rho * rho + b * b);
    let alt = rho * rho / (r + b);
    let dmin = t - alt;
    let dmax = rho + h;
    let d = dmin + x.x * (dmax - dmin);
    var mu = 1.0;
    if d > 0.0 {
        mu = clamp(((t - alt) * (2.0 * b + t + alt) - d * d) / (2.0 * r * d), -1.0, 1.0);
    }
    return vec4<f32>(exp(-optical_depth(r, alt, mu)), 1.0);
}

const DIRS: u32 = 8u;

struct Gathered {
    @location(0) lum: vec4<f32>,
    @location(1) f: vec4<f32>,
}

@group(3) @binding(0) var gathered_lum: texture_2d<f32>;
@group(3) @binding(1) var gathered_f: texture_2d<f32>;

@fragment
fn multi_dir_fs(@builtin(position) pos: vec4<f32>) -> Gathered {
    let p = vec2<u32>(pos.xy);
    let cell = p / DIRS;
    let dir = p % DIRS;
    let mu_s = 2.0 * (f32(cell.x) + 0.5) / f32(MULTI.x) - 1.0;
    let alt = height() * (f32(cell.y) + 0.5) / f32(MULTI.y);
    let r = bottom() + alt;
    let sun = vec3<f32>(sqrt(max(1.0 - mu_s * mu_s, 0.0)), mu_s, 0.0);
    const STEPS: u32 = 20u;
    let iso = 1.0 / (4.0 * PI);
    let theta = PI * (f32(dir.x) + 0.5) / f32(DIRS);
    let phi = 2.0 * PI * (f32(dir.y) + 0.5) / f32(DIRS);
    let d = vec3<f32>(sin(theta) * cos(phi), cos(theta), sin(theta) * sin(phi));
    let mu = d.y;
    let ground = to_ground(r, alt, mu);
    let dist = select(to_top(r, alt, mu), ground, ground >= 0.0);
    let dx = dist / f32(STEPS);
    var through = vec3<f32>(1.0);
    var lum = vec3<f32>(0.0);
    var f = vec3<f32>(0.0);
    for (var s = 0u; s < STEPS; s++) {
        let x = dx * (f32(s) + 0.5);
        let q = along(r, alt, mu, x);
        let up = vec3<f32>(d.x * x, r + d.y * x, d.z * x) / q.x;
        let sc = scattering(q.y);
        let ext = extinction(q.y);
        let ts = sun_seen(q.x, q.y, dot(up, sun));
        let scat = sc.rgb + sc.w;
        let step_t = exp(-ext * dx);
        let integ = select(vec3<f32>(dx), (1.0 - step_t) / ext, ext > vec3<f32>(0.0));
        lum += through * scat * ts * iso * integ;
        f += through * scat * integ;
        through *= step_t;
    }
    if ground >= 0.0 {
        let q = along(r, alt, mu, ground);
        let up = vec3<f32>(d.x * ground, r + d.y * ground, d.z * ground) / q.x;
        let n_s = max(dot(up, sun), 0.0);
        lum += through * transmittance(q.x, q.y, n_s) * n_s * air.albedo.rgb / PI;
    }
    let w = sin(theta) * PI / f32(DIRS) * 2.0 * PI / f32(DIRS) * iso;
    var out: Gathered;
    out.lum = vec4<f32>(lum * w, 1.0);
    out.f = vec4<f32>(f * w, 1.0);
    return out;
}

@fragment
fn multi_rows_fs(@builtin(position) pos: vec4<f32>) -> Gathered {
    let p = vec2<u32>(pos.xy);
    var lum = vec3<f32>(0.0);
    var f = vec3<f32>(0.0);
    for (var k = 0u; k < DIRS; k++) {
        let q = vec2<u32>(p.x, p.y * DIRS + k);
        lum += textureLoad(gathered_lum, q, 0).rgb;
        f += textureLoad(gathered_f, q, 0).rgb;
    }
    var out: Gathered;
    out.lum = vec4<f32>(lum, 1.0);
    out.f = vec4<f32>(f, 1.0);
    return out;
}

@fragment
fn multi_fs(@builtin(position) pos: vec4<f32>) -> @location(0) vec4<f32> {
    let p = vec2<u32>(pos.xy);
    var l2 = vec3<f32>(0.0);
    var fms = vec3<f32>(0.0);
    for (var k = 0u; k < DIRS; k++) {
        let q = vec2<u32>(p.x * DIRS + k, p.y);
        l2 += textureLoad(gathered_lum, q, 0).rgb;
        fms += textureLoad(gathered_f, q, 0).rgb;
    }
    return vec4<f32>(l2 / max(1.0 - fms, vec3<f32>(1e-6)), 1.0);
}

fn phase_rayleigh(c: f32) -> f32 {
    return 3.0 / (16.0 * PI) * (1.0 + c * c);
}

fn phase_mie(g: f32, c: f32) -> f32 {
    let k = 3.0 / (8.0 * PI) * (1.0 - g * g) / (2.0 + g * g);
    let denom = 1.0 + g * g - 2.0 * g * c;
    return k * (1.0 + c * c) / (denom * sqrt(max(denom, 1e-12)));
}

struct Marched {
    lum: vec3<f32>,
    through: vec3<f32>,
}

fn march(eye: vec3<f32>, d: vec3<f32>, limit: f32, steps: u32) -> Marched {
    let b = bottom();
    let sun = air.sun.xyz;
    let ey = max(eye.y, 0.5);
    let o = vec3<f32>(eye.x, b + ey, eye.z);
    let lifted = lift(ey) + eye.x * eye.x + eye.z * eye.z;
    let r = sqrt(b * b + lifted);
    let alt = lifted / (r + b);
    let mu = dot(o / r, d);
    let ground = to_ground(r, alt, mu);
    let dist = min(select(to_top(r, alt, mu), ground, ground >= 0.0), limit);
    let c = dot(d, sun);
    let pr = phase_rayleigh(c);
    let pm = phase_mie(air.planet.w, c);
    let dx = dist / f32(steps);
    var out: Marched;
    out.through = vec3<f32>(1.0);
    out.lum = vec3<f32>(0.0);
    for (var s = 0u; s < steps; s++) {
        let x = dx * (f32(s) + 0.3);
        let q = along(r, alt, mu, x);
        let n = (o + d * x) / q.x;
        let mu_s = dot(n, sun);
        let sc = scattering(q.y);
        let ext = extinction(q.y);
        let ts = sun_seen(q.x, q.y, mu_s);
        let ms = multi(q.y, mu_s);
        let single = (sc.rgb * pr + sc.w * pm) * ts;
        let multiple = (sc.rgb + sc.w) * ms;
        let step_t = exp(-ext * dx);
        let integ = select(vec3<f32>(dx), (1.0 - step_t) / ext, ext > vec3<f32>(0.0));
        out.lum += out.through * (single + multiple) * integ;
        out.through *= step_t;
    }
    return out;
}

@fragment
fn sky_view_fs(@builtin(position) pos: vec4<f32>) -> @location(0) vec4<f32> {
    let uv = pos.xy / vec2<f32>(SKY_VIEW);
    let c = 2.0 * uv.y - 1.0;
    let lat = c * abs(c) * 0.5 * PI;
    let lon = 2.0 * PI * (uv.x - 0.5) + air.view.x;
    let d = vec3<f32>(cos(lat) * sin(lon), sin(lat), -cos(lat) * cos(lon));
    return vec4<f32>(march(vec3<f32>(0.0, air.sun.w, 0.0), d, 3.0e38, 32u).lum, 1.0);
}

@fragment
fn aerial_fs(@builtin(position) pos: vec4<f32>) -> @location(0) vec4<f32> {
    let p = vec2<u32>(pos.xy) - vec2<u32>(0u, SKY_VIEW.y);
    let k = p.x / AERIAL.x;
    let uv = (vec2<f32>(f32(p.x % AERIAL.x), f32(p.y)) + 0.5) / vec2<f32>(AERIAL.xy);
    let w = air.inverse_clip * vec4<f32>(2.0 * uv.x - 1.0, 1.0 - 2.0 * uv.y, 0.5, 1.0);
    let d = normalize(w.xyz / w.w - air.eye.xyz);
    let slice = air.view.z * (f32(k) + 0.5) / f32(AERIAL.z);
    let dist = max((slice - air.mie.w) * air.view.y, 0.0);
    if dist <= 0.0 {
        return vec4<f32>(0.0, 0.0, 0.0, 1.0);
    }
    let m = march(air.eye.xyz, d, dist, 8u);
    return vec4<f32>(m.lum, (m.through.r + m.through.g + m.through.b) / 3.0);
}
