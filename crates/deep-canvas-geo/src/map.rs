use serde_json::{Map, Value};

use crate::projection::Projection;

pub const KIND: &str = "projection@1";
pub const SCALE: &str = "geo";
pub const PARALLELS: [f64; 2] = [0.0, 0.0];

const CONICS: [&str; 2] = ["albers", "lambert_conic"];

#[derive(Clone, Debug, PartialEq)]
pub enum Placement {
    Plane,
    Sphere {
        radius: f64,
    },
    Plate {
        plate: String,
        scale: f64,
        exaggerate: f64,
    },
}

#[derive(Clone, Debug)]
pub struct Atlas {
    pub item: String,
    pub projection: Projection,
    pub at: [f64; 3],
    pub placement: Placement,
}

pub(crate) fn numbers<const N: usize>(v: Option<&Value>) -> Option<[f64; N]> {
    let list = v?.as_array().filter(|l| l.len() == N)?;
    let mut out = [0.0; N];
    for (slot, v) in out.iter_mut().zip(list) {
        *slot = v.as_f64().filter(|x| x.is_finite())?;
    }
    Some(out)
}

pub fn is_map(item: &Value) -> bool {
    item["kind"]
        .as_str()
        .is_some_and(|k| k == KIND || k == "projection")
}

pub fn placement(v: Option<&Value>) -> Option<Placement> {
    let Some(v) = v else {
        return Some(Placement::Plane);
    };
    let above = |v: &Value| v.as_f64().filter(|x| x.is_finite() && *x > 0.0);
    if v == "plane" {
        return Some(Placement::Plane);
    }
    if let Some(sphere) = v.get("sphere") {
        return Some(Placement::Sphere {
            radius: above(&sphere["radius"])?,
        });
    }
    let plate = v.get("plate")?;
    Some(Placement::Plate {
        plate: plate["plate"].as_str()?.to_string(),
        scale: above(&plate["scale"])?,
        exaggerate: match plate.get("exaggerate") {
            None => 1.0,
            Some(e) => e
                .get("factor")
                .unwrap_or(e)
                .as_f64()
                .filter(|e| e.is_finite())?,
        },
    })
}

pub struct Exaggerated {
    pub map: String,
    pub plate: String,
    pub factor: f64,
    pub disclose: Option<String>,
}

pub fn exaggerated(doc: &Value) -> Vec<Exaggerated> {
    let items = doc.get("items").and_then(Value::as_object);
    let plates = items.into_iter().flatten().filter(|(_, item)| is_map(item));
    let read = |(id, item): (&String, &Value)| {
        let e = item.pointer("/params/placement/plate/exaggerate")?;
        let Some(Placement::Plate {
            plate, exaggerate, ..
        }) = placement(item.pointer("/params/placement"))
        else {
            return None;
        };
        (exaggerate != 1.0).then(|| Exaggerated {
            map: id.clone(),
            plate,
            factor: exaggerate,
            disclose: e
                .get("disclose")
                .and_then(Value::as_str)
                .map(str::to_string),
        })
    };
    plates.filter_map(read).collect()
}

impl Atlas {
    pub fn read(id: &str, item: &Value) -> Result<Atlas, (&'static str, String)> {
        let p = &item["params"];
        let kind = p["kind"].as_str().unwrap_or_default();
        let center = numbers::<2>(p.get("center"))
            .filter(|c| c[0].abs() <= 360.0 && c[1].abs() <= 90.0)
            .ok_or_else(|| ("center", "`center` isn't [lon, lat] in degrees".to_string()))?;
        let parallels = match p.get("parallels") {
            None if CONICS.contains(&kind) => {
                return Err(("parallels", format!("`{kind}` needs two standard `parallels`")))
            }
            None => PARALLELS,
            given => numbers::<2>(given)
                .filter(|v| v.iter().all(|v| v.abs() < 90.0))
                .filter(|v| !CONICS.contains(&kind) || (v[0] + v[1]).abs() > 1e-9)
                .ok_or_else(|| {
                    let what = "`parallels` aren't two latitudes a cone stands on: both inside ±90°, and not each other's mirror about the equator";
                    ("parallels", what.to_string())
                })?,
        };
        let scale = p["scale"]
            .as_f64()
            .filter(|s| s.is_finite() && *s > 0.0)
            .ok_or_else(|| ("scale", "`scale` isn't above 0 u per km".to_string()))?;
        let projection = Projection::named(kind, center, parallels, scale)
            .ok_or_else(|| {
                (
                    "kind",
                    format!("`{kind}` is no entry of {}", crate::registry::PROJECTION),
                )
            })?
            .map_err(|why| ("kind", format!("`{kind}`: {why}")))?;
        if projection.forward(center[0], center[1]).is_none() {
            return Err(("center", format!("the center is outside `{kind}`'s domain")));
        }
        let placement = placement(p.get("placement")).ok_or_else(|| {
            let forms =
                "`placement` is plane, {sphere: {radius}} or {plate: {plate, scale, exaggerate}}";
            ("placement", forms.to_string())
        })?;
        let pos = item.pointer("/at/pos");
        let at = numbers::<3>(pos)
            .or_else(|| numbers::<2>(pos).map(|[x, y]| [x, y, 0.0]))
            .unwrap_or_default();
        Ok(Atlas {
            item: id.to_string(),
            projection,
            at,
            placement,
        })
    }

    pub fn find(items: &Map<String, Value>, scale: &str) -> Option<Atlas> {
        let mut maps = items
            .iter()
            .filter(|(id, item)| is_map(item) && (scale == SCALE || *id == scale));
        let (id, item) = maps.next()?;
        if maps.next().is_some() {
            return None;
        }
        Atlas::read(id, item).ok()
    }

    pub fn beside<'a>(items: &'a Map<String, Value>, item: &Value) -> Option<&'a str> {
        let held = |parent: Option<&str>| {
            let mut maps = items
                .iter()
                .filter(|(_, i)| is_map(i) && (parent.is_none() || i["parent"].as_str() == parent));
            let one = maps.next().map(|(id, _)| id.as_str());
            one.filter(|_| maps.next().is_none())
        };
        if let Some(only) = held(None) {
            return Some(only);
        }
        let mut at = item["parent"].as_str();
        for _ in 0..=items.len() {
            let parent = at?;
            if let Some(map) = held(Some(parent)) {
                return Some(map);
            }
            at = items.get(parent)?["parent"].as_str();
        }
        None
    }

    pub fn place(&self, lon: f64, lat: f64) -> Option<[f64; 2]> {
        let p = self.projection.forward(lon, lat)?;
        Some([p[0] + self.at[0], p[1] + self.at[1]])
    }

    pub fn back(&self, at: [f64; 2]) -> Option<[f64; 2]> {
        self.projection
            .inverse([at[0] - self.at[0], at[1] - self.at[1]])
    }
}

pub fn lon_lat_scale(encode: &Value) -> Option<(&str, &str, &str)> {
    Some((
        encode.get("lon")?.as_str()?,
        encode.get("lat")?.as_str()?,
        encode.get("scale")?.as_str()?,
    ))
}
