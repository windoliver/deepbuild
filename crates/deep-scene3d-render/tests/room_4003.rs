use deep_scene3d_render::path::guiding::{Record, Tree};
use std::f64::consts::PI;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Mutex;

type V = [f64; 3];
const SIDE: usize = 256;
const BOUNCES: usize = 4;
const ROULETTE_AFTER: usize = 3;
const LAMP: V = [-0.3, 3.6, 0.0];

fn add(a: V, b: V, s: f64) -> V {
    std::array::from_fn(|k| a[k] + b[k] * s)
}
fn dot(a: V, b: V) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}
fn unit(a: V) -> V {
    let l = dot(a, a).sqrt();
    a.map(|v| v / l)
}
fn cross(a: V, b: V) -> V {
    [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    ]
}

struct Slab {
    lo: V,
    hi: V,
    albedo: f64,
}

fn room() -> Vec<Slab> {
    let slab = |size: V, pos: V, albedo: f64| Slab {
        lo: std::array::from_fn(|k| pos[k] - size[k] / 2.0),
        hi: std::array::from_fn(|k| pos[k] + size[k] / 2.0),
        albedo,
    };
    vec![
        slab([4.1, 0.1, 3.2], [2.05, -0.05, 0.0], 0.2),
        slab([4.1, 0.1, 3.2], [2.05, 2.45, 0.0], 0.2),
        slab([0.1, 2.6, 3.2], [4.05, 1.2, 0.0], 0.2),
        slab([4.1, 2.6, 0.1], [2.05, 1.2, -1.55], 0.2),
        slab([4.1, 2.6, 0.1], [2.05, 1.2, 1.55], 0.2),
        slab([0.2, 2.6, 1.3], [-0.1, 1.2, -1.05], 0.0),
        slab([0.2, 2.6, 1.3], [-0.1, 1.2, 1.05], 0.0),
        slab([0.2, 0.5, 0.8], [-0.1, 2.25, 0.0], 0.0),
        slab([0.2, 0.1, 0.8], [-0.1, -0.05, 0.0], 0.0),
        slab([0.1, 6.0, 8.0], [-3.05, 2.0, 0.0], 0.8),
    ]
}

fn nearest(slabs: &[Slab], o: V, d: V, most: f64) -> Option<(f64, V, f64)> {
    let mut best = None;
    let mut t_best = most;
    for s in slabs {
        let (mut near, mut far, mut axis) = (1e-6, t_best, 3);
        for k in 0..3 {
            let inv = 1.0 / d[k];
            let (a, b) = ((s.lo[k] - o[k]) * inv, (s.hi[k] - o[k]) * inv);
            let (a, b) = if a < b { (a, b) } else { (b, a) };
            if a > near {
                near = a;
                axis = k;
            }
            far = far.min(b);
        }
        if near < far && axis < 3 {
            let mut n = [0.0; 3];
            n[axis] = -d[axis].signum();
            t_best = near;
            best = Some((near, n, s.albedo));
        }
    }
    best
}

fn lowbias32(v: u32) -> u32 {
    let mut x = v;
    x ^= x >> 16;
    x = x.wrapping_mul(0x7feb_352d);
    x ^= x >> 15;
    x = x.wrapping_mul(0x846c_a68b);
    x ^ (x >> 16)
}
fn mix32(h: u32, v: u32) -> u32 {
    lowbias32(h ^ v)
}
fn owen(v: u32, seed: u32) -> u32 {
    let mut x = v.reverse_bits().wrapping_add(seed);
    for m in [0x6c50_b47c, 0xb82f_1e52, 0xc7af_e638, 0x8d22_f6e6u32] {
        x ^= x.wrapping_mul(m);
    }
    x.reverse_bits()
}
const fn directions(s: usize, a: u32, m: [u32; 4]) -> [u32; 32] {
    let mut v = [0u32; 32];
    let mut k = 0;
    while k < 32 {
        if k < s {
            v[k] = m[k] << (31 - k);
        } else {
            let mut w = v[k - s] ^ (v[k - s] >> s);
            let mut j = 1;
            while j < s {
                if (a >> (s - 1 - j)) & 1 != 0 {
                    w ^= v[k - j];
                }
                j += 1;
            }
            v[k] = w;
        }
        k += 1;
    }
    v
}
const SECOND: [u32; 32] = directions(1, 0, [1, 0, 0, 0]);
const HIGH: [[u32; 32]; 4] = [
    directions(2, 1, [1, 3, 0, 0]),
    directions(3, 1, [1, 3, 1, 0]),
    directions(3, 2, [1, 1, 1, 0]),
    directions(4, 1, [1, 1, 3, 3]),
];
fn sobol(index: u32, v: &[u32; 32]) -> u32 {
    let (mut x, mut i) = (0, index);
    while i != 0 {
        x ^= v[i.trailing_zeros() as usize];
        i &= i - 1;
    }
    x
}
fn to_unit(v: u32) -> f64 {
    f64::from(v >> 8) / 16_777_216.0
}

#[derive(Clone, Copy)]
struct Draws {
    pixel: u32,
    index: u32,
}
impl Draws {
    fn pixel(seed: u32, x: usize, y: usize) -> u32 {
        [seed, 0, 0, x as u32, y as u32].into_iter().fold(0, mix32)
    }
    fn pair(self, group: u32) -> [f64; 2] {
        let g = mix32(self.pixel, group);
        let i = owen(self.index, mix32(g, 0));
        [to_unit(owen(i.reverse_bits(), mix32(g, 1))), to_unit(owen(sobol(i, &SECOND), mix32(g, 2)))]
    }
    fn scatter(self, scatter: usize) -> [f64; 2] {
        let g = mix32(self.pixel, 0);
        let i = owen(self.index, mix32(g, 0));
        std::array::from_fn(|k| to_unit(owen(sobol(i, &HIGH[2 * scatter + k]), mix32(g, (3 + 2 * scatter + k) as u32))))
    }
}

#[derive(Clone, Copy, PartialEq, Debug)]
enum Roulette {
    Throughput,
    WithoutTheGuide,
    None,
    AtLeast(f64),
    ByTheGuide(f64),
}

struct Way<'a> {
    guide: Option<&'a Tree>,
    own: f64,
    roulette: Roulette,
}

fn path(slabs: &[Slab], px: usize, py: usize, way: &Way, draws: Draws, rr: &mut [f64; 8], mut train: Option<&mut Vec<Record>>) -> ([f64; BOUNCES + 1], usize) {
    let eye = [0.5, 1.6, -1.1];
    let f = unit(add([3.2, 0.7, 0.9], eye, -1.0));
    let r = unit(cross(f, [0.0, 1.0, 0.0]));
    let u = cross(r, f);
    let half = (30f64.to_radians()).tan();
    let jitter = draws.pair(0);
    let sx = ((px as f64 + jitter[0]) / SIDE as f64 * 2.0 - 1.0) * half;
    let sy = (1.0 - (py as f64 + jitter[1]) / SIDE as f64 * 2.0) * half;
    let mut d = unit(add(add(f, r, sx), u, sy));
    let mut o = eye;
    let mut beta = 1.0;
    let mut undo = 1.0;
    let mut first = None;
    let mut traced = 0;
    let mut light = [0.0; BOUNCES + 1];
    let mut kept: Vec<(V, V, f64, f64)> = Vec::new();
    for scattered in 0..=BOUNCES {
        traced += 1;
        let Some((t, n, albedo)) = nearest(slabs, o, d, 1e30) else { break };
        if albedo <= 0.0 {
            break;
        }
        let p = add(add(o, d, t), n, 1e-5);
        let to = add(LAMP, p, -1.0);
        let d2 = dot(to, to);
        let w = to.map(|v| v / d2.sqrt());
        let c = dot(n, w);
        if c > 0.0 && nearest(slabs, p, w, d2.sqrt()).is_none() {
            light[scattered] += beta * albedo / PI * c * 300.0 / d2;
        }
        let axis = if n[0].abs() > 0.5 { [0.0, 1.0, 0.0] } else { [1.0, 0.0, 0.0] };
        let tx = cross(n, axis);
        let ty = cross(n, tx);
        let at = p.map(|v| v as f32);
        let lobe = way.guide.map(|g| (g, g.lobe_at(at)));
        let group = 3 + scattered as u32 * 5;
        let [a, b] = if scattered < 2 { draws.scatter(scattered) } else { draws.pair(group) };
        let pick = draws.pair(0x6775_6964 + scattered as u32)[0];
        if lobe.is_none() || pick < way.own {
            let (rad, phi) = (a.sqrt(), b * 2.0 * PI);
            d = add(add(n.map(|v| v * (1.0 - a).sqrt()), tx, rad * phi.cos()), ty, rad * phi.sin());
        } else if let Some((g, l)) = lobe {
            d = unit(g.lobe_sample(l, [a, b]).map(f64::from));
        }
        let cos = dot(d, n);
        if cos <= 1e-9 {
            break;
        }
        let before = beta * albedo;
        let mut expected = 0.0;
        beta *= albedo;
        if let Some((g, l)) = lobe {
            let own = cos / PI;
            let toward = f64::from(g.lobe_pdf(l, d.map(|v| v as f32)));
            let mixed = way.own * own + (1.0 - way.own) * toward;
            let mean = g.mean_at(at);
            expected = before * mean * toward / mixed / *first.get_or_insert(before * mean);
            beta *= own / mixed;
            undo *= mixed / own;
        }
        let after = scattered + 1;
        if after >= ROULETTE_AFTER && way.roulette != Roulette::None {
            let usual = beta * 0.95;
            let q = match way.roulette {
                Roulette::WithoutTheGuide => usual * undo,
                Roulette::AtLeast(least) => usual.max(least),
                Roulette::ByTheGuide(least) => expected.max(least),
                _ => usual,
            }
            .min(1.0);
            let slot = after - ROULETTE_AFTER;
            let sum = rr[slot] + (1.0 - q);
            if sum >= 1.0 {
                rr[slot] = sum - 1.0;
                break;
            }
            rr[slot] = sum;
            beta /= q;
        }
        if train.is_some() {
            kept.push((p, d, light.iter().sum(), beta));
        }
        o = p;
    }
    if let Some(out) = train.as_mut() {
        let whole: f64 = light.iter().sum();
        out.extend(kept.iter().map(|(p, d, l, b)| Record {
            at: p.map(|v| v as f32),
            dir: d.map(|v| v as f32),
            radiance: ((whole - l).max(0.0) / b) as f32,
        }));
    }
    (light, traced)
}

fn rows<T: Send>(threads: usize, work: &(dyn Fn(usize) -> T + Sync)) -> Vec<T> {
    let next = AtomicUsize::new(0);
    let done = Mutex::new(Vec::new());
    std::thread::scope(|s| {
        for _ in 0..threads {
            s.spawn(|| loop {
                let y = next.fetch_add(1, Ordering::Relaxed);
                if y >= SIDE {
                    break;
                }
                let got = work(y);
                done.lock().unwrap().push((y, got));
            });
        }
    });
    let mut all = done.into_inner().unwrap();
    all.sort_by_key(|(y, _)| *y);
    all.into_iter().map(|(_, v)| v).collect()
}

fn start(pixel: u32) -> [f64; 8] {
    std::array::from_fn(|k| to_unit(lowbias32(mix32(pixel, 0x7272 + k as u32))))
}

fn tree(slabs: &[Slab], threads: usize, per_pixel: usize, nodes: u32, seed: u64) -> (Tree, usize) {
    let way = Way { guide: None, own: 1.0, roulette: Roulette::Throughput };
    let records: Vec<Record> = rows(threads, &|y| {
        let mut out = Vec::new();
        for x in 0..SIDE {
            let pixel = mix32(Draws::pixel(seed as u32 + 1, x, y), 0x7472_6e67);
            let mut rr = start(pixel);
            for index in 0..per_pixel as u32 {
                path(slabs, x, y, &way, Draws { pixel, index }, &mut rr, Some(&mut out));
            }
        }
        out
    })
    .concat();
    (Tree::build(&records, nodes, threads, false), records.len())
}

struct Read {
    mean: f64,
    noise: f64,
    traced: f64,
    parts: [f64; BOUNCES + 1],
}

fn read(slabs: &[Slab], threads: usize, trees: &[Tree], own: f64, roulette: Roulette, samples: usize, batches: usize) -> Read {
    let lines = rows(threads, &|y| {
        let (mut mean, mut noise, mut parts, mut traced) = (0.0, 0.0, [0.0; BOUNCES + 1], 0);
        for x in 0..SIDE {
            let takes: Vec<[f64; BOUNCES + 2]> = (0..batches)
                .map(|b| {
                    let way = Way { guide: trees.get(b % trees.len().max(1)), own, roulette };
                    let pixel = Draws::pixel(b as u32 + 1, x, y);
                    let mut rr = start(pixel);
                    let mut sum = [0.0; BOUNCES + 2];
                    for index in 0..samples as u32 {
                        let (l, n) = path(slabs, x, y, &way, Draws { pixel, index }, &mut rr, None);
                        traced += n;
                        for k in 0..=BOUNCES {
                            sum[k] += l[k] / samples as f64;
                            sum[BOUNCES + 1] += l[k] / samples as f64;
                        }
                    }
                    sum
                })
                .collect();
            let spread = |k: usize| {
                let m = takes.iter().map(|t| t[k]).sum::<f64>() / batches as f64;
                (m, takes.iter().map(|t| (t[k] - m).powi(2)).sum::<f64>() / (batches - 1) as f64)
            };
            let (m, v) = spread(BOUNCES + 1);
            mean += m;
            noise += v;
            for (k, part) in parts.iter_mut().enumerate() {
                *part += spread(k).1;
            }
        }
        (mean, noise, parts, traced)
    });
    let n = (SIDE * SIDE) as f64;
    Read {
        mean: lines.iter().map(|l| l.0).sum::<f64>() / n,
        noise: lines.iter().map(|l| l.1).sum::<f64>() / n,
        traced: lines.iter().map(|l| l.3).sum::<usize>() as f64 / n / (samples * batches) as f64,
        parts: std::array::from_fn(|k| lines.iter().map(|l| l.2[k]).sum::<f64>() / n),
    }
}

#[test]
fn the_doorway_room_on_the_cpu() {
    let slabs = room();
    let threads = std::env::var("ROOM_THREADS").ok().and_then(|t| t.parse().ok()).unwrap_or(6);
    let batches = 8;
    let plain = read(&slabs, threads, &[], 1.0, Roulette::Throughput, 128, batches);
    let say = |name: &str, r: &Read| {
        println!(
            "ROOM {name}: ratio {:.4}, mean {:.5}, noise {:.4} of the mean squared, rays a path {:.3}, by scatter over unguided whole {:?}",
            r.noise / plain.noise,
            r.mean,
            r.noise / (r.mean * r.mean),
            r.traced,
            r.parts.map(|p| (p / plain.noise * 1e4).round() / 1e4)
        );
    };
    say("unguided", &plain);
    say("unguided, no roulette", &read(&slabs, threads, &[], 1.0, Roulette::None, 128, batches));
    let grown: Vec<Tree> = (0..4).map(|s| tree(&slabs, threads, 16, 1 << 15, s).0).collect();
    for own in [0.5, 0.25] {
        for roulette in [
            Roulette::Throughput,
            Roulette::WithoutTheGuide,
            Roulette::None,
            Roulette::AtLeast(0.1),
            Roulette::AtLeast(0.25),
            Roulette::ByTheGuide(0.05),
            Roulette::ByTheGuide(0.1),
        ] {
            say(&format!("own {own}, {roulette:?}"), &read(&slabs, threads, &grown, own, roulette, 112, batches));
        }
    }
}
