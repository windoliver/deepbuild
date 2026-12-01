use serde_json::{Map, Value};

use super::Refusal;

pub const FIXED_ROLES: [&str; 3] = ["status_mark", "card", "prompt"];

pub const MATERIALS: [&str; 4] = ["metal", "plastic", "glass", "paper"];

#[derive(Clone, Debug, PartialEq)]
pub enum Lamp {
    Distant {
        id: String,
        direction: [f64; 3],
        spread: f64,
        intensity: f64,
    },
    Pointer {
        id: String,
        height: f64,
        radius: f64,
        intensity: f64,
    },
}

impl Lamp {
    pub fn intensity(&self) -> f64 {
        match self {
            Lamp::Distant { intensity, .. } | Lamp::Pointer { intensity, .. } => *intensity,
        }
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct Lit {
    pub lamps: Vec<Lamp>,
    pub ambient: f64,
    pub materials: Vec<(String, String)>,
}

impl Lit {
    pub fn material(&self, role: &str) -> Option<&str> {
        self.materials
            .iter()
            .find(|(r, _)| r == role)
            .map(|(_, m)| m.as_str())
    }
}

fn bad(path: &str) -> Refusal {
    Refusal::Bad(format!("lit/{path}"))
}

fn number(v: &Value, path: &str, lo: f64, hi: f64) -> Result<f64, Refusal> {
    v.as_f64()
        .filter(|x| x.is_finite() && (lo..=hi).contains(x))
        .ok_or_else(|| bad(path))
}

fn lamp(v: &Value, i: usize) -> Result<Lamp, Refusal> {
    let at = |k: &str| format!("lamps/{i}/{k}");
    let id = v["id"].as_str().ok_or_else(|| bad(&at("id")))?.to_string();
    let intensity = number(&v["intensity"], &at("intensity"), 0.0, 64.0)?;
    match v["kind"].as_str() {
        Some("distant") => {
            let d = v["direction"]
                .as_array()
                .filter(|d| d.len() == 3)
                .ok_or_else(|| bad(&at("direction")))?;
            let mut direction = [0.0; 3];
            for (o, x) in direction.iter_mut().zip(d) {
                *o = number(x, &at("direction"), -1e6, 1e6)?;
            }
            if direction[2] <= 0.0 {
                return Err(bad(&at("direction")));
            }
            Ok(Lamp::Distant {
                id,
                direction,
                spread: number(&v["spread"], &at("spread"), 0.0, 60.0)?,
                intensity,
            })
        }
        Some("pointer") => Ok(Lamp::Pointer {
            id,
            height: number(&v["height"], &at("height"), 1.0, 10_000.0)?,
            radius: number(&v["radius"], &at("radius"), 0.0, 10_000.0)?,
            intensity,
        }),
        _ => Err(bad(&at("kind"))),
    }
}

pub fn lit(def: &Map<String, Value>) -> Result<Option<Lit>, Refusal> {
    let Some(v) = def.get("lit") else {
        return Ok(None);
    };
    let materials = v["materials"].as_object().ok_or_else(|| bad("materials"))?;
    if let Some(role) = materials.keys().find(|r| FIXED_ROLES.contains(&r.as_str())) {
        return Err(Refusal::LitFixedRole(role.clone()));
    }
    let materials = materials
        .iter()
        .map(
            |(role, m)| match m.as_str().filter(|m| MATERIALS.contains(m)) {
                Some(m) => Ok((role.clone(), m.to_string())),
                None => Err(bad(&format!("materials/{role}"))),
            },
        )
        .collect::<Result<Vec<_>, _>>()?;
    let lamps = v["lamps"]
        .as_array()
        .ok_or_else(|| bad("lamps"))?
        .iter()
        .enumerate()
        .map(|(i, l)| lamp(l, i))
        .collect::<Result<Vec<_>, _>>()?;
    if lamps.len() > 4 {
        return Err(bad("lamps"));
    }
    let ambient = match &v["shadow"]["ambient"] {
        Value::Null => 0.0,
        a => number(a, "shadow/ambient", 0.0, 1.0)?,
    };
    Ok(Some(Lit {
        lamps,
        ambient,
        materials,
    }))
}
