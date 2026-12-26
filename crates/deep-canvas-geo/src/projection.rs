use deep_canvas::expr::{Expr, Nothing};
use deep_canvas::ops;
use serde_json::{Map, Value};

pub use deep_canvas::sphere::RADIUS_KM;

const NODES: usize = 256;
const GIVEN: [&str; 3] = ["lat0", "p1", "p2"];
const EDGE: f64 = 1e-6;

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Domain {
    Lat([f64; 2]),
    Cap(f64),
}

#[derive(Clone, Debug)]
struct Formula {
    expr: Expr,
    reads: Vec<Read>,
}

#[derive(Clone, Copy, Debug)]
enum Read {
    First,
    Second,
    Held(f64),
}

impl Formula {
    fn compile(text: &str, names: [&str; 2], held: &[(String, f64)]) -> Result<Formula, String> {
        let expr = Expr::compile(text, &Nothing, NODES).map_err(|r| r.to_string())?;
        let reads = expr
            .vars
            .iter()
            .map(|v| {
                if v == names[0] {
                    return Ok(Read::First);
                }
                if v == names[1] {
                    return Ok(Read::Second);
                }
                held.iter()
                    .find(|(name, _)| name == v)
                    .map(|(_, x)| Read::Held(*x))
                    .ok_or_else(|| format!("`{text}` reads `{v}`, which nothing binds"))
            })
            .collect::<Result<_, _>>()?;
        Ok(Formula { expr, reads })
    }

    fn at(&self, a: f64, b: f64) -> f64 {
        let mut vars = [0.0; 16];
        for (slot, read) in vars.iter_mut().zip(&self.reads) {
            *slot = match *read {
                Read::First => a,
                Read::Second => b,
                Read::Held(x) => x,
            };
        }
        self.expr.eval_num(&vars[..self.reads.len().min(16)])
    }

    fn batch(&self, a: &[f64], b: &[f64]) -> Vec<f64> {
        let held: Vec<Vec<f64>> = self
            .reads
            .iter()
            .map(|r| match r {
                Read::Held(x) => vec![*x; a.len()],
                _ => Vec::new(),
            })
            .collect();
        let columns: Vec<&[f64]> = self
            .reads
            .iter()
            .zip(&held)
            .map(|(r, h)| match r {
                Read::First => a,
                Read::Second => b,
                Read::Held(_) => h.as_slice(),
            })
            .collect();
        let mut out = vec![0.0; a.len()];
        self.expr.eval_batch(&columns, &mut out);
        out
    }
}

#[derive(Clone, Debug)]
pub struct Projection {
    pub name: String,
    pub center: [f64; 2],
    pub parallels: [f64; 2],
    pub domain: Domain,
    pub unit: f64,
    forward: [Formula; 2],
    inverse: [Formula; 2],
}

fn text_at<'a>(entry: &'a Value, at: &str) -> Result<&'a str, String> {
    entry.pointer(at).and_then(Value::as_str).ok_or_else(|| {
        format!(
            "it states no {}",
            at.trim_start_matches('/').replace('/', ".")
        )
    })
}

fn number(v: &Value, held: &[(String, f64)]) -> Result<f64, String> {
    match v {
        Value::Number(n) => n.as_f64().ok_or_else(|| "a number past f64".to_string()),
        Value::String(text) => Ok(Formula::compile(text, ["", ""], held)?.at(0.0, 0.0)),
        _ => Err("a bound that is neither a number nor an expression".into()),
    }
}

fn domain_of(entry: &Value, held: &[(String, f64)]) -> Result<Domain, String> {
    let d = entry.get("domain").ok_or("it states no domain")?;
    if let Some(Value::Array(lat)) = d.get("lat") {
        if let [lo, hi] = lat.as_slice() {
            return Ok(Domain::Lat([number(lo, held)?, number(hi, held)?]));
        }
    }
    match d.get("cap") {
        Some(deg) => Ok(Domain::Cap(number(deg, held)?)),
        None => Err("its domain is neither {lat: [least, greatest]} nor {cap: deg}".into()),
    }
}

pub fn wrapped(deg: f64) -> f64 {
    if (-180.0..=180.0).contains(&deg) {
        return deg;
    }
    let turned = deg - 360.0 * (deg / 360.0).round();
    if turned == -180.0 && deg > 0.0 {
        180.0
    } else {
        turned
    }
}

impl Projection {
    pub fn of_entry(
        entry: &Value,
        center: [f64; 2],
        parallels: [f64; 2],
        unit: f64,
    ) -> Result<Projection, String> {
        let mut held: Vec<(String, f64)> = GIVEN
            .iter()
            .zip([center[1], parallels[0], parallels[1]])
            .map(|(n, v)| (n.to_string(), v))
            .collect();
        let empty = Map::new();
        let constants = entry.get("constants").and_then(Value::as_object);
        for (name, text) in constants.unwrap_or(&empty) {
            let v = number(text, &held).map_err(|why| format!("constants.{name}: {why}"))?;
            if !v.is_finite() {
                return Err(format!(
                    "its constant `{name}` is not finite at this center"
                ));
            }
            held.push((name.clone(), v));
        }
        let formula = |at: &str, names| Formula::compile(text_at(entry, at)?, names, &held);
        Ok(Projection {
            name: text_at(entry, "/name")?.to_string(),
            center,
            parallels,
            domain: domain_of(entry, &held)?,
            unit,
            forward: [
                formula("/forward/x", ["dlon", "lat"])?,
                formula("/forward/y", ["dlon", "lat"])?,
            ],
            inverse: [
                formula("/inverse/dlon", ["x", "y"])?,
                formula("/inverse/lat", ["x", "y"])?,
            ],
        })
    }

    pub fn named(
        name: &str,
        center: [f64; 2],
        parallels: [f64; 2],
        scale: f64,
    ) -> Option<Result<Projection, String>> {
        let entry = crate::registry::entry(name)?;
        Some(Projection::of_entry(
            &entry,
            center,
            parallels,
            scale * RADIUS_KM,
        ))
    }

    pub fn id(&self) -> String {
        format!(
            "{}:{:?}:{:?}:{:?}",
            self.name, self.center, self.parallels, self.unit
        )
    }

    pub fn dlon(&self, lon: f64) -> f64 {
        wrapped(lon - self.center[0])
    }

    pub fn holds(&self, dlon: f64, lat: f64) -> bool {
        self.inside(dlon, lat) >= 0.0
    }

    pub fn inside(&self, dlon: f64, lat: f64) -> f64 {
        match self.domain {
            Domain::Lat([lo, hi]) => (lat - lo).min(hi - lat),
            Domain::Cap(deg) => {
                let (a, b) = (ops::rad(lat), ops::rad(self.center[1]));
                let cos = ops::sin(a) * ops::sin(b)
                    + ops::cos(a) * ops::cos(b) * ops::cos(ops::rad(dlon));
                cos - if deg == 90.0 {
                    0.0
                } else {
                    ops::cos(ops::rad(deg))
                }
            }
        }
    }

    pub fn plane(&self, dlon: f64, lat: f64) -> [f64; 2] {
        [
            self.unit * self.forward[0].at(dlon, lat),
            -self.unit * self.forward[1].at(dlon, lat),
        ]
    }

    pub fn plane_batch(&self, dlon: &[f64], lat: &[f64]) -> Vec<[f64; 2]> {
        let xs = self.forward[0].batch(dlon, lat);
        let ys = self.forward[1].batch(dlon, lat);
        xs.iter()
            .zip(&ys)
            .map(|(x, y)| [self.unit * x, -self.unit * y])
            .collect()
    }

    pub fn forward(&self, lon: f64, lat: f64) -> Option<[f64; 2]> {
        let d = self.dlon(lon);
        let p = self.holds(d, lat).then(|| self.plane(d, lat))?;
        p.iter().all(|v| v.is_finite()).then_some(p)
    }

    pub fn lifted(&self, at: [f64; 2]) -> Option<[f64; 2]> {
        let (x, y) = (at[0] / self.unit, -at[1] / self.unit);
        let p = [self.inverse[0].at(x, y), self.inverse[1].at(x, y)];
        p.iter().all(|v| v.is_finite()).then_some(p)
    }

    pub fn inverse(&self, at: [f64; 2]) -> Option<[f64; 2]> {
        let (x, y) = (at[0] / self.unit, -at[1] / self.unit);
        let [dlon, lat] = self.lifted(at).filter(|p| p[0].abs() <= 180.0 + EDGE)?;
        let back = self.plane(dlon, lat);
        let off = ops::hypot(back[0] - at[0], back[1] - at[1]);
        let holds =
            self.inside(dlon, lat) >= -EDGE && off <= EDGE * self.unit * (1.0 + ops::hypot(x, y));
        holds.then(|| [wrapped(self.center[0] + dlon), lat])
    }
}
