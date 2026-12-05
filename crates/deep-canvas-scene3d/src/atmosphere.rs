use deep_canvas::ops::{asin, atan2, cos, exp, sin, sqrt};
use serde_json::Value;

use crate::scene::{num, Refused};

type Vec3 = [f64; 3];

pub const TRANSMITTANCE: [usize; 2] = [256, 64];
pub const MULTI: [usize; 2] = [32, 32];
pub const SKY_VIEW: [usize; 2] = [192, 104];
pub const AERIAL: [usize; 3] = [32, 32, 16];
pub const AERIAL_FAR: f64 = 32_000.0;
const OZONE_WIDTH_PLANTED: f64 = 0.5;
pub const PLANTED: &str = "ozone_half_width";

#[derive(Clone, Debug, PartialEq)]
pub struct Atmosphere {
    pub ground_radius: f64,
    pub ground_albedo: Vec3,
    pub top: f64,
    pub rayleigh: Vec3,
    pub rayleigh_height: f64,
    pub mie_scattering: f64,
    pub mie_absorption: f64,
    pub mie_g: f64,
    pub mie_height: f64,
    pub ozone: Vec3,
    pub ozone_center: f64,
    pub ozone_width: f64,
    pub multi_scattering: f64,
    pub aerial_scale: f64,
    pub aerial_start: f64,
    pub sun_disk: bool,
}

impl Default for Atmosphere {
    fn default() -> Self {
        Atmosphere {
            ground_radius: 6_360_000.0,
            ground_albedo: [0.3; 3],
            top: 60_000.0,
            rayleigh: [5.80e-6, 13.56e-6, 33.1e-6],
            rayleigh_height: 8_000.0,
            mie_scattering: 3.996e-6,
            mie_absorption: 4.40e-6,
            mie_g: 0.8,
            mie_height: 1_200.0,
            ozone: [0.650e-6, 1.881e-6, 0.085e-6],
            ozone_center: 25_000.0,
            ozone_width: 30_000.0,
            multi_scattering: 1.0,
            aerial_scale: 1.0,
            aerial_start: 0.0,
            sun_disk: true,
        }
    }
}

fn length(v: &Value) -> Option<f64> {
    if let Some(s) = v.as_str() {
        let s = s.trim();
        let (n, unit) = s
            .char_indices()
            .find(|(_, c)| c.is_ascii_alphabetic())
            .map_or((s, ""), |(i, _)| (s[..i].trim(), s[i..].trim()));
        let n: f64 = n.replace(',', "").parse().ok()?;
        return match unit {
            "" | "m" => Some(n),
            "km" => Some(n * 1000.0),
            _ => None,
        };
    }
    num(Some(v))
}

fn rgb(v: &Value) -> Option<Vec3> {
    match v {
        Value::Array(a) if a.len() == 3 => {
            let mut out = [0.0; 3];
            for (o, x) in out.iter_mut().zip(a) {
                *o = num(Some(x)).filter(|x| *x >= 0.0)?;
            }
            Some(out)
        }
        _ => num(Some(v)).filter(|x| *x >= 0.0).map(|x| [x; 3]),
    }
}

pub fn parse(params: &Value, path: &str, planted: bool) -> Result<Option<Atmosphere>, Refused> {
    let bad = |k: &str| Refused {
        code: "out_of_range",
        path: format!("{path}/{k}"),
    };
    let fields = match params.get("atmosphere") {
        None | Some(Value::Null) => return Ok(None),
        Some(Value::String(s)) if s == "none" => return Ok(None),
        Some(Value::String(s)) if s == "physical" => params,
        Some(v @ Value::Object(o)) if o.get("physical").is_some() => v
            .get("physical")
            .filter(|p| p.is_object())
            .unwrap_or(params),
        Some(_) => return Err(bad("atmosphere")),
    };
    let mut a = Atmosphere::default();
    let at = |k: &str| fields.pointer(k).filter(|v| !v.is_null());
    let positive = |k: &str, slot: &mut f64| -> Result<(), Refused> {
        if let Some(v) = at(k) {
            *slot = length(v)
                .filter(|x| *x > 0.0)
                .ok_or_else(|| bad(k.trim_start_matches('/')))?;
        }
        Ok(())
    };
    let nonneg = |k: &str, slot: &mut f64| -> Result<(), Refused> {
        if let Some(v) = at(k) {
            *slot = num(Some(v))
                .filter(|x| *x >= 0.0)
                .ok_or_else(|| bad(k.trim_start_matches('/')))?;
        }
        Ok(())
    };
    let color = |k: &str, slot: &mut Vec3| -> Result<(), Refused> {
        if let Some(v) = at(k) {
            *slot = rgb(v).ok_or_else(|| bad(k.trim_start_matches('/')))?;
        }
        Ok(())
    };
    positive("/planet/ground_radius", &mut a.ground_radius)?;
    color("/planet/ground_albedo", &mut a.ground_albedo)?;
    if let Some(x) = at("/top").and_then(length) {
        a.top = Some(x).filter(|x| *x > 0.0).ok_or_else(|| bad("top"))?;
    }
    color("/rayleigh/scattering", &mut a.rayleigh)?;
    positive("/rayleigh/scale_height", &mut a.rayleigh_height)?;
    nonneg("/mie/scattering", &mut a.mie_scattering)?;
    nonneg("/mie/absorption", &mut a.mie_absorption)?;
    if let Some(v) = at("/mie/g") {
        a.mie_g = num(Some(v))
            .filter(|g| (-0.999..=0.999).contains(g))
            .ok_or_else(|| bad("mie/g"))?;
    }
    positive("/mie/scale_height", &mut a.mie_height)?;
    color("/ozone/absorption", &mut a.ozone)?;
    nonneg("/ozone/center", &mut a.ozone_center)?;
    positive("/ozone/width", &mut a.ozone_width)?;
    nonneg("/multi_scattering", &mut a.multi_scattering)?;
    nonneg("/aerial_perspective/scale", &mut a.aerial_scale)?;
    nonneg("/aerial_perspective/start", &mut a.aerial_start)?;
    if let Some(v) = at("/sun_disk") {
        a.sun_disk = v.as_bool().ok_or_else(|| bad("sun_disk"))?;
    }
    if planted {
        a.ozone_width *= OZONE_WIDTH_PLANTED;
    }
    Ok(Some(a))
}

impl Atmosphere {
    fn bottom(&self) -> f64 {
        self.ground_radius
    }
    fn outer(&self) -> f64 {
        self.ground_radius + self.top
    }

    pub fn key(&self) -> u64 {
        use std::hash::{Hash, Hasher};
        let mut h = std::collections::hash_map::DefaultHasher::new();
        let numbers = [
            self.ground_radius,
            self.top,
            self.rayleigh_height,
            self.mie_scattering,
            self.mie_absorption,
            self.mie_g,
            self.mie_height,
            self.ozone_center,
            self.ozone_width,
            self.multi_scattering,
        ];
        for v in numbers
            .iter()
            .chain(&self.ground_albedo)
            .chain(&self.rayleigh)
            .chain(&self.ozone)
        {
            v.to_bits().hash(&mut h);
        }
        h.finish()
    }

    fn densities(&self, altitude: f64) -> (f64, f64, f64) {
        let h = altitude.max(0.0);
        let rayleigh = exp(-h / self.rayleigh_height);
        let mie = exp(-h / self.mie_height);
        let ozone = (1.0 - (h - self.ozone_center).abs() / (0.5 * self.ozone_width)).max(0.0);
        (rayleigh, mie, ozone)
    }

    fn extinction(&self, altitude: f64) -> Vec3 {
        let (r, m, o) = self.densities(altitude);
        [0, 1, 2].map(|k| {
            self.rayleigh[k] * r
                + (self.mie_scattering + self.mie_absorption) * m
                + self.ozone[k] * o
        })
    }

    fn scattering(&self, altitude: f64) -> (Vec3, f64) {
        let (r, m, _) = self.densities(altitude);
        (self.rayleigh.map(|s| s * r), self.mie_scattering * m)
    }

    fn to_top(&self, r: f64, mu: f64) -> f64 {
        let top = self.outer();
        (-r * mu + sqrt((r * r * (mu * mu - 1.0) + top * top).max(0.0))).max(0.0)
    }

    fn to_ground(&self, r: f64, mu: f64) -> Option<f64> {
        let b = self.bottom();
        let disc = r * r * (mu * mu - 1.0) + b * b;
        (mu < 0.0 && disc >= 0.0).then(|| (-r * mu - sqrt(disc)).max(0.0))
    }

    pub fn optical_depth(&self, r: f64, mu: f64, steps: usize) -> Vec3 {
        let d = self.to_top(r, mu);
        let dx = d / steps as f64;
        let mut tau = [0.0; 3];
        for i in 0..=steps {
            let s = dx * i as f64;
            let ri = sqrt(r * r + 2.0 * r * mu * s + s * s);
            let w = if i == 0 || i == steps { 0.5 } else { 1.0 };
            let e = self.extinction(ri - self.bottom());
            for k in 0..3 {
                tau[k] += w * e[k] * dx;
            }
        }
        tau
    }

    pub fn transmittance_to_top(&self, altitude: f64, mu: f64) -> Vec3 {
        let r = self.bottom() + altitude.max(0.0);
        self.optical_depth(r, mu, 2_000).map(|t| exp(-t))
    }

    pub fn sun_tint(&self, toward: Vec3, altitude: f64) -> Vec3 {
        self.transmittance_to_top(altitude, toward[1].clamp(-1.0, 1.0))
            .map(|t| t.clamp(0.0, 1.0))
    }
}

fn phase_rayleigh(c: f64) -> f64 {
    3.0 / (16.0 * core::f64::consts::PI) * (1.0 + c * c)
}

fn phase_mie(g: f64, c: f64) -> f64 {
    let k = 3.0 / (8.0 * core::f64::consts::PI) * (1.0 - g * g) / (2.0 + g * g);
    let denom = 1.0 + g * g - 2.0 * g * c;
    k * (1.0 + c * c) / (denom * sqrt(denom.max(1e-12)))
}

#[derive(Clone, Debug)]
pub struct Tables {
    pub key: u64,
    pub atmosphere: Atmosphere,
    pub transmittance: Vec<Vec3>,
    pub multi: Vec<Vec3>,
}

fn bilinear(table: &[Vec3], size: [usize; 2], u: f64, v: f64) -> Vec3 {
    let x = (u.clamp(0.0, 1.0) * size[0] as f64 - 0.5).clamp(0.0, (size[0] - 1) as f64);
    let y = (v.clamp(0.0, 1.0) * size[1] as f64 - 0.5).clamp(0.0, (size[1] - 1) as f64);
    let (x0, y0) = (x.floor() as usize, y.floor() as usize);
    let (x1, y1) = ((x0 + 1).min(size[0] - 1), (y0 + 1).min(size[1] - 1));
    let (fx, fy) = (x - x0 as f64, y - y0 as f64);
    let at = |i: usize, j: usize| table[j * size[0] + i];
    [0, 1, 2].map(|k| {
        let a = at(x0, y0)[k] * (1.0 - fx) + at(x1, y0)[k] * fx;
        let b = at(x0, y1)[k] * (1.0 - fx) + at(x1, y1)[k] * fx;
        a * (1.0 - fy) + b * fy
    })
}

impl Tables {
    pub fn build(a: &Atmosphere) -> Tables {
        let mut t = Tables {
            key: a.key(),
            atmosphere: a.clone(),
            transmittance: Vec::with_capacity(TRANSMITTANCE[0] * TRANSMITTANCE[1]),
            multi: Vec::new(),
        };
        let (b, top) = (a.bottom(), a.outer());
        let h = sqrt(top * top - b * b);
        for j in 0..TRANSMITTANCE[1] {
            for i in 0..TRANSMITTANCE[0] {
                let xmu = (i as f64 + 0.5) / TRANSMITTANCE[0] as f64;
                let xr = (j as f64 + 0.5) / TRANSMITTANCE[1] as f64;
                let rho = h * xr;
                let r = sqrt(rho * rho + b * b);
                let dmin = top - r;
                let dmax = rho + h;
                let d = dmin + xmu * (dmax - dmin);
                let mu = if d == 0.0 {
                    1.0
                } else {
                    ((h * h - rho * rho - d * d) / (2.0 * r * d)).clamp(-1.0, 1.0)
                };
                t.transmittance
                    .push(a.optical_depth(r, mu, 40).map(|v| exp(-v)));
            }
        }
        t.multi = (0..MULTI[1])
            .flat_map(|j| (0..MULTI[0]).map(move |i| (i, j)))
            .map(|(i, j)| {
                let mu_s = 2.0 * (i as f64 + 0.5) / MULTI[0] as f64 - 1.0;
                let alt = a.top * (j as f64 + 0.5) / MULTI[1] as f64;
                t.multi_at(alt, mu_s)
            })
            .collect();
        t
    }

    pub fn transmittance(&self, r: f64, mu: f64) -> Vec3 {
        let a = &self.atmosphere;
        let (b, top) = (a.bottom(), a.outer());
        let h = sqrt(top * top - b * b);
        let r = r.clamp(b, top);
        let rho = sqrt((r * r - b * b).max(0.0));
        let d = a.to_top(r, mu);
        let (dmin, dmax) = (top - r, rho + h);
        let u = (d - dmin) / (dmax - dmin).max(1e-9);
        bilinear(&self.transmittance, TRANSMITTANCE, u, rho / h)
    }

    fn sun_seen(&self, r: f64, mu_s: f64) -> Vec3 {
        if self.atmosphere.to_ground(r, mu_s).is_some() {
            return [0.0; 3];
        }
        self.transmittance(r, mu_s)
    }

    fn multi_at(&self, altitude: f64, mu_s: f64) -> Vec3 {
        let a = &self.atmosphere;
        let r = a.bottom() + altitude;
        let sun = [sqrt((1.0 - mu_s * mu_s).max(0.0)), mu_s, 0.0];
        const DIRS: usize = 8;
        const STEPS: usize = 20;
        let mut l2 = [0.0; 3];
        let mut fms = [0.0; 3];
        let iso = 1.0 / (4.0 * core::f64::consts::PI);
        for di in 0..DIRS {
            for dj in 0..DIRS {
                let theta = core::f64::consts::PI * (di as f64 + 0.5) / DIRS as f64;
                let phi = 2.0 * core::f64::consts::PI * (dj as f64 + 0.5) / DIRS as f64;
                let d = [sin(theta) * cos(phi), cos(theta), sin(theta) * sin(phi)];
                let mu = d[1];
                let ground = a.to_ground(r, mu);
                let dist = ground.unwrap_or_else(|| a.to_top(r, mu));
                let dx = dist / STEPS as f64;
                let mut through = [1.0; 3];
                let mut lum = [0.0; 3];
                let mut f = [0.0; 3];
                for s in 0..STEPS {
                    let x = dx * (s as f64 + 0.5);
                    let p = [d[0] * x, r + d[1] * x, d[2] * x];
                    let rp = sqrt(p[0] * p[0] + p[1] * p[1] + p[2] * p[2]);
                    let up = p.map(|c| c / rp);
                    let mu_sp = up[0] * sun[0] + up[1] * sun[1] + up[2] * sun[2];
                    let alt = rp - a.bottom();
                    let (sr, sm) = a.scattering(alt);
                    let ext = a.extinction(alt);
                    let ts = self.sun_seen(rp, mu_sp);
                    for k in 0..3 {
                        let scat = sr[k] + sm;
                        let step_t = exp(-ext[k] * dx);
                        let integ = if ext[k] > 0.0 {
                            (1.0 - step_t) / ext[k]
                        } else {
                            dx
                        };
                        lum[k] += through[k] * scat * ts[k] * iso * integ;
                        f[k] += through[k] * scat * integ;
                        through[k] *= step_t;
                    }
                }
                if let Some(g) = ground {
                    let p = [d[0] * g, r + d[1] * g, d[2] * g];
                    let rp = sqrt(p[0] * p[0] + p[1] * p[1] + p[2] * p[2]);
                    let up = p.map(|c| c / rp);
                    let n_s = (up[0] * sun[0] + up[1] * sun[1] + up[2] * sun[2]).max(0.0);
                    let ts = self.transmittance(rp, n_s);
                    for k in 0..3 {
                        lum[k] +=
                            through[k] * ts[k] * n_s * a.ground_albedo[k] / core::f64::consts::PI;
                    }
                }
                let w =
                    sin(theta) * core::f64::consts::PI / DIRS as f64 * 2.0 * core::f64::consts::PI
                        / DIRS as f64;
                for k in 0..3 {
                    l2[k] += lum[k] * w * iso;
                    fms[k] += f[k] * w * iso;
                }
            }
        }
        [0, 1, 2].map(|k| l2[k] / (1.0 - fms[k]).max(1e-6))
    }

    fn multi(&self, altitude: f64, mu_s: f64) -> Vec3 {
        let a = &self.atmosphere;
        bilinear(&self.multi, MULTI, 0.5 * (mu_s + 1.0), altitude / a.top)
            .map(|v| v * a.multi_scattering)
    }

    pub fn march(&self, eye: Vec3, d: Vec3, sun: Vec3, limit: f64, steps: usize) -> (Vec3, Vec3) {
        let a = &self.atmosphere;
        let o = [eye[0], a.bottom() + eye[1].max(0.5), eye[2]];
        let r = sqrt(o[0] * o[0] + o[1] * o[1] + o[2] * o[2]);
        let up = o.map(|c| c / r);
        let mu = up[0] * d[0] + up[1] * d[1] + up[2] * d[2];
        let dist = a
            .to_ground(r, mu)
            .unwrap_or_else(|| a.to_top(r, mu))
            .min(limit);
        let cos_sun = d[0] * sun[0] + d[1] * sun[1] + d[2] * sun[2];
        let (pr, pm) = (phase_rayleigh(cos_sun), phase_mie(a.mie_g, cos_sun));
        let dx = dist / steps as f64;
        let mut through = [1.0; 3];
        let mut lum = [0.0; 3];
        for s in 0..steps {
            let x = dx * (s as f64 + 0.3);
            let p = [o[0] + d[0] * x, o[1] + d[1] * x, o[2] + d[2] * x];
            let rp = sqrt(p[0] * p[0] + p[1] * p[1] + p[2] * p[2]);
            let n = p.map(|c| c / rp);
            let mu_s = n[0] * sun[0] + n[1] * sun[1] + n[2] * sun[2];
            let alt = rp - a.bottom();
            let (sr, sm) = a.scattering(alt);
            let ext = a.extinction(alt);
            let ts = self.sun_seen(rp, mu_s);
            let ms = self.multi(alt, mu_s);
            for k in 0..3 {
                let single = (sr[k] * pr + sm * pm) * ts[k];
                let multiple = (sr[k] + sm) * ms[k];
                let step_t = exp(-ext[k] * dx);
                let integ = if ext[k] > 0.0 {
                    (1.0 - step_t) / ext[k]
                } else {
                    dx
                };
                lum[k] += through[k] * (single + multiple) * integ;
                through[k] *= step_t;
            }
        }
        (lum, through)
    }

    pub fn sky(&self, height: f64, d: Vec3, sun: Vec3) -> Vec3 {
        self.march([0.0, height, 0.0], d, sun, f64::INFINITY, 32).0
    }
}

pub fn sky_view_dir(i: usize, j: usize, azimuth: f64) -> Vec3 {
    let u = (i as f64 + 0.5) / SKY_VIEW[0] as f64;
    let v = (j as f64 + 0.5) / SKY_VIEW[1] as f64;
    let c = 2.0 * v - 1.0;
    let lat = c * c.abs() * 0.5 * core::f64::consts::PI;
    let lon = 2.0 * core::f64::consts::PI * (u - 0.5) + azimuth;
    [cos(lat) * sin(lon), sin(lat), -cos(lat) * cos(lon)]
}

pub fn azimuth(d: Vec3) -> f64 {
    atan2(d[0], -d[2])
}

pub fn sky_view(t: &Tables, height: f64, sun: Vec3, azimuth: f64) -> Vec<Vec3> {
    (0..SKY_VIEW[1])
        .flat_map(|j| (0..SKY_VIEW[0]).map(move |i| (i, j)))
        .map(|(i, j)| t.sky(height, sky_view_dir(i, j, azimuth), sun))
        .collect()
}

pub fn sky_view_at(table: &[Vec3], d: Vec3, azimuth: f64) -> Vec3 {
    let lat = asin(d[1].clamp(-1.0, 1.0)) / (0.5 * core::f64::consts::PI);
    let c = lat.signum() * sqrt(lat.abs());
    let v = 0.5 * (c + 1.0);
    let turn = (self::azimuth(d) - azimuth) / (2.0 * core::f64::consts::PI) + 0.5;
    bilinear_wrapped(table, SKY_VIEW, turn - turn.floor(), v)
}

fn bilinear_wrapped(table: &[Vec3], size: [usize; 2], u: f64, v: f64) -> Vec3 {
    let x = u * size[0] as f64 - 0.5;
    let y = (v.clamp(0.0, 1.0) * size[1] as f64 - 0.5).clamp(0.0, (size[1] - 1) as f64);
    let (xf, y0) = (x.floor(), y.floor() as usize);
    let wrap = |i: f64| (i.rem_euclid(size[0] as f64)) as usize;
    let (x0, x1) = (wrap(xf), wrap(xf + 1.0));
    let y1 = (y0 + 1).min(size[1] - 1);
    let (fx, fy) = (x - xf, y - y0 as f64);
    let at = |i: usize, j: usize| table[j * size[0] + i];
    [0, 1, 2].map(|k| {
        let a = at(x0, y0)[k] * (1.0 - fx) + at(x1, y0)[k] * fx;
        let b = at(x0, y1)[k] * (1.0 - fx) + at(x1, y1)[k] * fx;
        a * (1.0 - fy) + b * fy
    })
}

pub struct Aerial {
    pub inscatter: Vec<Vec3>,
    pub transmittance: Vec<Vec3>,
    pub far: f64,
}

pub fn aerial(t: &Tables, eye: Vec3, dirs: &dyn Fn(f64, f64) -> Vec3, sun: Vec3) -> Aerial {
    let a = &t.atmosphere;
    let n = AERIAL[0] * AERIAL[1] * AERIAL[2];
    let mut out = Aerial {
        inscatter: Vec::with_capacity(n),
        transmittance: Vec::with_capacity(n),
        far: AERIAL_FAR,
    };
    for k in 0..AERIAL[2] {
        let slice = AERIAL_FAR * (k as f64 + 0.5) / AERIAL[2] as f64;
        for j in 0..AERIAL[1] {
            for i in 0..AERIAL[0] {
                let d = dirs(
                    (i as f64 + 0.5) / AERIAL[0] as f64,
                    (j as f64 + 0.5) / AERIAL[1] as f64,
                );
                let dist = ((slice - a.aerial_start) * a.aerial_scale).max(0.0);
                let (l, tr) = if dist > 0.0 {
                    t.march(eye, d, sun, dist, 8)
                } else {
                    ([0.0; 3], [1.0; 3])
                };
                out.inscatter.push(l);
                out.transmittance.push(tr);
            }
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn close(a: Vec3, b: Vec3, rel: f64) -> bool {
        a.iter()
            .zip(&b)
            .all(|(x, y)| (x - y).abs() <= rel * y.abs())
    }

    #[test]
    fn the_default_atmosphere_lets_through_exp_minus_tau_at_the_zenith() {
        let a = Atmosphere::default();
        let t = a.transmittance_to_top(0.0, 1.0);
        assert!(close(t, [0.936, 0.864, 0.759], 0.003), "{t:?}");
        let half = parse(&json!({"atmosphere": "physical"}), "p", true)
            .unwrap()
            .unwrap();
        let th = half.transmittance_to_top(0.0, 1.0);
        assert!((th[1] - 0.864).abs() > 0.01 * 0.864, "{th:?}");
    }

    #[test]
    fn a_low_sun_is_redder_than_a_high_one() {
        let a = Atmosphere::default();
        let high = a.sun_tint([0.0, 1.0, 0.0], 0.0);
        let low = a.sun_tint([0.0, 0.05, sqrt(1.0 - 0.0025)], 0.0);
        assert!(low[2] / low[0] < high[2] / high[0], "{low:?} {high:?}");
    }

    #[test]
    fn the_table_matches_the_direct_integral_and_the_sky_is_blue_overhead() {
        let a = Atmosphere::default();
        let t = Tables::build(&a);
        let r = a.bottom() + 100.0;
        let direct = a.optical_depth(r, 0.5, 400).map(|v| exp(-v));
        assert!(close(t.transmittance(r, 0.5), direct, 0.02));
        let h = core::f64::consts::FRAC_1_SQRT_2;
        let sky = t.sky(2.0, [0.0, 1.0, 0.0], [0.0, h, h]);
        assert!(sky[2] > sky[0] && sky[0] > 0.0, "{sky:?}");
        assert_eq!(t.key, Tables::build(&a).key);
    }

    #[test]
    fn a_length_literal_converts_and_a_bad_field_is_refused_naming_it() {
        let a = parse(
            &json!({"atmosphere": "physical", "planet": {"ground_radius": "6360 km"}, "top": 80000}),
            "items/sky/params",
            false,
        )
        .unwrap()
        .unwrap();
        assert_eq!((a.ground_radius, a.top), (6_360_000.0, 80_000.0));
        let e = parse(
            &json!({"atmosphere": "physical", "mie": {"g": 2}}),
            "items/sky/params",
            false,
        )
        .unwrap_err();
        assert_eq!(e.path, "items/sky/params/mie/g");
    }
}
