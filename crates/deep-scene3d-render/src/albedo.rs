pub(super) fn dfg_table() -> Vec<[f32; 4]> {
    const N: u32 = 1024;
    let mut out = vec![[0f32; 4]; 2048];
    for j in 0..32u32 {
        let rough = f64::from(j) / 31.0;
        let a = (rough * rough).max(1e-4);
        let a2 = a * a;
        let mut row = [[0.0; 2]; 32];
        for (i, sent) in row.iter_mut().enumerate() {
            let nv = (i as f64 / 31.0).max(1.0 / 64.0);
            let v = [(1.0 - nv * nv).sqrt(), 0.0, nv];
            let (mut sa, mut sb) = (0.0, 0.0);
            for k in 0..N {
                let u = (f64::from(k) + 0.5) / f64::from(N);
                let w = f64::from(k.reverse_bits()) / 4_294_967_296.0;
                let phi = std::f64::consts::TAU * u;
                let cos_t = ((1.0 - w) / (1.0 + (a2 - 1.0) * w)).sqrt();
                let sin_t = (1.0 - cos_t * cos_t).sqrt();
                let h = [sin_t * phi.cos(), sin_t * phi.sin(), cos_t];
                let vh = v[0] * h[0] + v[1] * h[1] + v[2] * h[2];
                let nl = 2.0 * vh * h[2] - v[2];
                if nl <= 0.0 || vh <= 0.0 {
                    continue;
                }
                let gv = nl * (nv * nv * (1.0 - a2) + a2).sqrt();
                let gl = nv * (nl * nl * (1.0 - a2) + a2).sqrt();
                let g = 0.5 / (gv + gl) * 4.0 * nl * vh / h[2];
                let fc = (1.0 - vh).powi(5);
                sa += (1.0 - fc) * g;
                sb += fc * g;
            }
            *sent = [sa / f64::from(N), sb / f64::from(N)];
        }
        let [mean_a, mean_b] =
            [0, 1].map(|k| crate::path_tables::average(&row.map(|sent| sent[k])));
        for (entry, [sent_a, sent_b]) in out[j as usize * 32..].iter_mut().zip(row) {
            *entry = [sent_a, sent_b, mean_a, mean_b].map(|x| x as f32);
        }
    }
    out
}

pub(super) fn sheen_d(nh: f64, a: f64) -> f64 {
    let sin2 = (1.0 - nh * nh).max(1e-7);
    (2.0 + 1.0 / a) * sin2.powf(0.5 / a) / (2.0 * std::f64::consts::PI)
}

pub(super) fn sheen_v(nv: f64, nl: f64, a: f64) -> f64 {
    let l = |x: f64| {
        let t = (1.0 - a) * (1.0 - a);
        let m = |p: f64, q: f64| p + (q - p) * t;
        m(21.5473, 25.3245) / (1.0 + m(3.82987, 3.32435) * x.powf(m(0.19823, 0.16801)))
            + m(-1.97760, -1.27393) * x
            + m(-4.32054, -4.85967)
    };
    let lambda = |c: f64| {
        if c < 0.5 {
            l(c).exp()
        } else {
            (2.0 * l(0.5) - l(1.0 - c)).exp()
        }
    };
    (1.0 / ((1.0 + lambda(nv) + lambda(nl)) * 4.0 * nv * nl)).clamp(0.0, 1.0)
}

pub(super) fn sheen_albedo(nv: f64, rough: f64) -> f64 {
    use std::f64::consts::PI;
    const T: u32 = 128;
    const P: u32 = 64;
    let a = rough.max(1e-3).powi(2);
    let v = [(1.0 - nv * nv).sqrt(), 0.0, nv];
    let mut e = 0.0;
    for ti in 0..T {
        let th = (f64::from(ti) + 0.5) * PI / 2.0 / f64::from(T);
        let (st, ct) = th.sin_cos();
        let vis = sheen_v(nv, ct, a);
        for pi in 0..P {
            let ph = (f64::from(pi) + 0.5) * 2.0 * PI / f64::from(P);
            let h = [v[0] + st * ph.cos(), v[1] + st * ph.sin(), v[2] + ct];
            let nh = h[2] / (h[0] * h[0] + h[1] * h[1] + h[2] * h[2]).sqrt();
            e += sheen_d(nh, a) * vis * ct * st;
        }
    }
    e * ((PI / 2.0 / f64::from(T)) * (2.0 * PI / f64::from(P)))
}

pub(super) fn sheen_table() -> Vec<[f32; 4]> {
    let sent: Vec<[f64; 64]> = (0..32u32)
        .map(|j| {
            std::array::from_fn(|i| {
                sheen_albedo((i as f64 / 63.0).max(1.0 / 128.0), f64::from(j) / 31.0)
            })
        })
        .collect();
    let dims = sent.iter().map(|row| {
        let row = row.map(|e| e.min(1.0));
        row.map(|seen| {
            (0..63)
                .map(|k| seen.max((row[k] + row[k + 1]) / 2.0) * (2 * k + 1) as f64 / 3969.0)
                .sum()
        })
    });
    let flat: Vec<f32> = (sent.iter().copied().chain(dims))
        .flatten()
        .map(|x: f64| x as f32)
        .collect();
    flat.chunks(4).map(|c| [c[0], c[1], c[2], c[3]]).collect()
}
