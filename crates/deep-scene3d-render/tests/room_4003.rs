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

struct Rng(u64);
impl Rng {
    fn next(&mut self) -> f64 {
        self.0 = self.0.wrapping_add(0x9e37_79b9_7f4a_7c15);
        let mut z = self.0;
        z = (z ^ (z >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
        ((z ^ (z >> 31)) >> 11) as f64 / (1u64 << 53) as f64
    }
    fn of(a: u64, b: u64, c: u64) -> Rng {
        let mut r = Rng(a.wrapping_mul(0x1000_0000_01b3) ^ (b << 40) ^ c.wrapping_mul(0xff51_afd7_ed55_8ccd));
        r.next();
        r.next();
        Rng(r.0 ^ (r.next() * 1e18) as u64)
    }
}

#[derive(Clone, Copy, PartialEq, Debug)]
enum Roulette {
    Throughput,
    WithoutTheGuide,
    None,
}

struct Way<'a> {
    guide: Option<&'a Tree>,
    own: f64,
    roulette: Roulette,
}

fn path(slabs: &[Slab], px: usize, py: usize, way: &Way, rng: &mut Rng, rr: &mut [f64; 8], mut train: Option<&mut Vec<Record>>) -> [f64; BOUNCES + 1] {
    let eye = [0.5, 1.6, -1.1];
    let f = unit(add([3.2, 0.7, 0.9], eye, -1.0));
    let r = unit(cross(f, [0.0, 1.0, 0.0]));
    let u = cross(r, f);
    let half = (30f64.to_radians()).tan();
    let sx = ((px as f64 + rng.next()) / SIDE as f64 * 2.0 - 1.0) * half;
    let sy = (1.0 - (py as f64 + rng.next()) / SIDE as f64 * 2.0) * half;
    let mut d = unit(add(add(f, r, sx), u, sy));
    let mut o = eye;
    let mut beta = 1.0;
    let mut undo = 1.0;
    let mut light = [0.0; BOUNCES + 1];
    let mut kept: Vec<(V, V, f64, f64)> = Vec::new();
    for scattered in 0..=BOUNCES {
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
        let (a, b) = (rng.next(), rng.next());
        let pick = rng.next();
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
        beta *= albedo;
        if let Some((g, l)) = lobe {
            let own = cos / PI;
            let mixed = way.own * own + (1.0 - way.own) * f64::from(g.lobe_pdf(l, d.map(|v| v as f32)));
            beta *= own / mixed;
            undo *= mixed / own;
        }
        let after = scattered + 1;
        if after >= ROULETTE_AFTER && way.roulette != Roulette::None {
            let by = if way.roulette == Roulette::WithoutTheGuide { undo } else { 1.0 };
            let q = (beta * by * 0.95).min(1.0);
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
    light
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

fn start(rng: &mut Rng) -> [f64; 8] {
    std::array::from_fn(|_| rng.next())
}

fn tree(slabs: &[Slab], threads: usize, per_pixel: usize, nodes: u32, seed: u64) -> (Tree, usize) {
    let way = Way { guide: None, own: 1.0, roulette: Roulette::Throughput };
    let records: Vec<Record> = rows(threads, &|y| {
        let mut out = Vec::new();
        for x in 0..SIDE {
            let mut rng = Rng::of(1000 + seed, (y * SIDE + x) as u64, 77);
            let mut rr = start(&mut rng);
            for _ in 0..per_pixel {
                path(slabs, x, y, &way, &mut rng, &mut rr, Some(&mut out));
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
    parts: [f64; BOUNCES + 1],
}

fn read(slabs: &[Slab], threads: usize, trees: &[Tree], own: f64, roulette: Roulette, samples: usize, batches: usize) -> Read {
    let lines = rows(threads, &|y| {
        let (mut mean, mut noise, mut parts) = (0.0, 0.0, [0.0; BOUNCES + 1]);
        for x in 0..SIDE {
            let takes: Vec<[f64; BOUNCES + 2]> = (0..batches)
                .map(|b| {
                    let way = Way { guide: trees.get(b % trees.len().max(1)), own, roulette };
                    let mut rng = Rng::of(b as u64 + 1, (y * SIDE + x) as u64, samples as u64);
                    let mut rr = start(&mut rng);
                    let mut sum = [0.0; BOUNCES + 2];
                    for _ in 0..samples {
                        let l = path(slabs, x, y, &way, &mut rng, &mut rr, None);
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
        (mean, noise, parts)
    });
    let n = (SIDE * SIDE) as f64;
    Read {
        mean: lines.iter().map(|l| l.0).sum::<f64>() / n,
        noise: lines.iter().map(|l| l.1).sum::<f64>() / n,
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
            "ROOM {name}: ratio {:.4}, mean {:.5}, noise {:.5e}, by scatter over unguided whole {:?}",
            r.noise / plain.noise,
            r.mean,
            r.noise,
            r.parts.map(|p| (p / plain.noise * 1e4).round() / 1e4)
        );
    };
    say("unguided", &plain);
    say("unguided, no roulette", &read(&slabs, threads, &[], 1.0, Roulette::None, 128, batches));
    for (label, per_pixel, nodes, trees) in [("today's tree", 16, 1 << 15, 4), ("many nodes", 16, 1 << 20, 2), ("16 times the training, many nodes", 256, 1 << 20, 1)] {
        let grown: Vec<(Tree, usize)> = (0..trees).map(|s| tree(&slabs, threads, per_pixel, nodes, s)).collect();
        println!("ROOM {label}: {} records, {} nodes", grown[0].1, grown[0].0.nodes());
        let grown: Vec<Tree> = grown.into_iter().map(|t| t.0).collect();
        for own in [0.5, 0.25] {
            for roulette in [Roulette::Throughput, Roulette::WithoutTheGuide, Roulette::None] {
                say(&format!("{label}, own {own}, {roulette:?}"), &read(&slabs, threads, &grown, own, roulette, 112, batches));
            }
        }
    }
}
