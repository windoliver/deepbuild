use std::collections::{BTreeMap, BTreeSet};
use std::sync::Arc;

use deep_canvas_scene3d::light::{is_material, AlphaMode, Lobes, Material};
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::samples::{plan, Blur, Method};
use deep_canvas_scene3d::scene::{Adjust3, Scene, Solid};
use serde_json::{json, Value};

use crate::hub::Hub;
use crate::snapshot::Unfit;

pub(super) const MOST: usize = 8;
const PER_DRAW: usize = 3;
const NAME_BYTES: usize = 247;

#[derive(Clone, Debug, PartialEq)]
pub(super) enum Members {
    Items(Vec<String>),
    Material(String),
}

#[derive(Clone, Debug, PartialEq)]
pub(super) struct Matte {
    pub name: String,
    pub members: Members,
}

impl Matte {
    pub(super) fn as_written(&self) -> Value {
        match &self.members {
            Members::Items(items) => json!({"name": self.name, "items": items}),
            Members::Material(m) => json!({"name": self.name, "material": m}),
        }
    }

    fn holds(&self, owner: &str, material: &str) -> bool {
        match &self.members {
            Members::Items(items) => items.iter().any(|i| i == owner),
            Members::Material(m) => m == material,
        }
    }

    fn holds_item(&self, doc: &Value, owner: &str) -> bool {
        let item = &doc["items"][owner];
        match &self.members {
            Members::Items(items) => items.iter().any(|i| i == owner),
            Members::Material(m) => {
                item["material"].as_str() == Some(m)
                    || (item["materials"].as_object().into_iter().flatten())
                        .any(|(_, v)| v.as_str() == Some(m))
            }
        }
    }
}

#[derive(Clone, Copy, Default)]
pub(super) struct Wrong {
    pub from_ids: bool,
    pub ignores_front: bool,
    pub at_shutter_centre: bool,
    pub srgb: bool,
}

fn refused(code: &str, what: Value, why: String) -> Value {
    let mut out = json!({"code": code, "why": why});
    if let (Some(o), Some(w)) = (out.as_object_mut(), what.as_object()) {
        o.extend(w.clone());
    }
    out
}

pub(super) fn read(doc: &Value, given: Option<&Value>) -> Result<Vec<Matte>, Value> {
    let list = match given {
        None | Some(Value::Null) => return Ok(Vec::new()),
        Some(Value::Array(list)) => list,
        Some(_) => {
            return Err(refused(
                "bad_mattes",
                json!({}),
                "mattes is a list of {name, items: [ID]} or {name, material: ID}".into(),
            ))
        }
    };
    if list.len() > MOST {
        return Err(refused(
            "mattes_over_cap",
            json!({"count": list.len(), "cap": MOST}),
            format!(
                "an exr export takes at most {MOST} mattes, and this one asks for {}",
                list.len()
            ),
        ));
    }
    let items = doc["items"].as_object();
    let kind_of = |id: &str| items.and_then(|i| i.get(id)).map(|i| i["kind"].as_str());
    let mut names = BTreeSet::new();
    let mut out = Vec::new();
    for (k, m) in list.iter().enumerate() {
        let bad = || {
            refused(
                "bad_matte",
                json!({"matte": k}),
                format!("mattes[{k}] is {{name, items: [ID]}} or {{name, material: ID}}, its name 1 to {NAME_BYTES} bytes with no NUL"),
            )
        };
        let name = m["name"]
            .as_str()
            .filter(|n| (1..=NAME_BYTES).contains(&n.len()) && !n.contains('\0'))
            .ok_or_else(bad)?;
        if !names.insert(name) {
            return Err(refused(
                "matte_name_twice",
                json!({"matte": name}),
                format!("two mattes are named {name}"),
            ));
        }
        let members = match (m.get("items"), m.get("material")) {
            (Some(Value::Array(ids)), None) if !ids.is_empty() => {
                let ids: Vec<String> = ids
                    .iter()
                    .map(|i| i.as_str().map(str::to_string))
                    .collect::<Option<_>>()
                    .ok_or_else(bad)?;
                if let Some(id) = ids.iter().find(|id| kind_of(id).is_none()) {
                    return Err(refused(
                        "matte_unknown_item",
                        json!({"matte": name, "item": id}),
                        format!("matte {name} names the item {id}, which the document lacks"),
                    ));
                }
                Members::Items(ids)
            }
            (None, Some(Value::String(id))) => {
                if !kind_of(id).is_some_and(is_material) {
                    return Err(refused(
                        "matte_unknown_material",
                        json!({"matte": name, "material": id}),
                        format!("matte {name} names the material {id}, which the document lacks"),
                    ));
                }
                Members::Material(id.clone())
            }
            _ => return Err(bad()),
        };
        out.push(Matte {
            name: name.to_string(),
            members,
        });
    }
    Ok(out)
}

fn unlit(s: &mut Solid, mask: [f64; 3]) {
    let of = s.material.as_deref();
    s.material = Some(Arc::new(Material {
        base: [mask[0], mask[1], mask[2], of.map_or(1.0, |m| m.base[3])],
        metallic: 0.0,
        roughness: 1.0,
        specular_level: 0.0,
        specular_color: [0.0; 3],
        emission: [0.0; 3],
        coat: 0.0,
        coat_roughness: 0.0,
        alpha_mode: of.map_or(AlphaMode::Opaque, |m| m.alpha_mode),
        pattern: 0,
        pattern_scale: 1.0,
        pattern_seed: 0,
        ink: None,
        casts: false,
        colored: false,
        catch: None,
        unlit: true,
        double_sided: of.is_some_and(|m| m.double_sided),
        lobes: Lobes::default(),
    }));
    s.emission = [0.0; 3];
    s.maps = None;
    s.op = None;
    s.stroke = None;
    s.adjust = s.adjust.map(|a| Adjust3 {
        opacity: a.opacity,
        exposure: 0.0,
        contrast: 1.0,
        gamma: 1.0,
        hue: 0.0,
        saturation: 1.0,
        brightness: 1.0,
        tint: None,
        invert: false,
    });
}

fn see_through(s: &Solid) -> bool {
    s.alpha < 1.0
        || s.material
            .as_ref()
            .is_some_and(|m| m.alpha_mode.see_through())
}

fn catches(s: &Solid) -> bool {
    s.material.as_ref().is_some_and(|m| m.catch.is_some())
}

fn masked(scene: &Scene, group: &[&Matte], ignores_front: bool) -> Scene {
    let mut sc = scene.clone();
    sc.ground = [0; 3];
    sc.sun = None;
    sc.lights.clear();
    sc.sky = None;
    sc.overlays.clear();
    sc.motion = None;
    sc.velocity = None;
    sc.readouts.clear();
    sc.readout_lines.clear();
    sc.mirror = None;
    sc.flare = None;
    sc.dof = None;
    sc.water = None;
    sc.probes.clear();
    sc.media.items.clear();
    sc.grids.clear();
    sc.tints.clear();
    sc.covers.clear();
    sc.pictures.clear();
    sc.projected.clear();
    sc.views.clear();
    for layer in sc.every_layer_mut() {
        let names = std::mem::take(&mut layer.draw_names);
        let mask = |s: &Solid| -> [f64; 3] {
            let owner = s.id.split('#').next().unwrap_or(&s.id);
            let material = names
                .get(&(owner.to_string(), s.shape))
                .map_or("", |n| n.1.as_str());
            std::array::from_fn(|c| {
                let held = group.get(c).is_some_and(|m| m.holds(owner, material));
                f64::from(u8::from(held))
            })
        };
        layer
            .solids
            .retain(|s| !catches(s) && !(ignores_front && see_through(s) && mask(s) == [0.0; 3]));
        for s in &mut layer.solids {
            let m = mask(s);
            unlit(s, m);
        }
        layer.draw_names = names;
        layer.lines.iter_mut().for_each(|l| l.color = [0; 3]);
        layer.points.iter_mut().for_each(|p| p.color = [0; 3]);
        layer.labels.iter_mut().for_each(|l| l.color = [0; 3]);
        layer.images.clear();
        layer.puffs.clear();
        layer.hidden.clear();
    }
    sc
}

fn srgb(v: f32) -> f32 {
    match v <= 0.003_130_8 {
        true => v * 12.92,
        false => 1.055 * v.powf(1.0 / 2.4) - 0.055,
    }
}

impl Hub<'_> {
    pub(super) fn matte_planes(
        &mut self,
        doc: &Value,
        (t, frame): (i64, i64),
        size: [u16; 2],
        mattes: &[Matte],
        (ids, wrong): (&[u32], Wrong),
    ) -> Result<Vec<Vec<f32>>, Unfit> {
        let n = ids.len();
        if wrong.from_ids {
            let picks = self.gpu3().map(|g| g.picks()).unwrap_or_default();
            let planes = mattes
                .iter()
                .map(|m| {
                    let member: BTreeMap<u32, bool> = (picks.iter())
                        .map(|(p, id)| {
                            let owner = id.split('#').next().unwrap_or(id);
                            (*p, m.holds_item(doc, owner))
                        })
                        .collect();
                    let held = |p: &u32| member.get(p).copied().unwrap_or(false);
                    ids.iter().map(|p| f32::from(u8::from(held(p)))).collect()
                })
                .collect();
            return Ok(planes);
        }
        let look = self.look3(doc)?.look;
        let samples = &look.samples;
        let time_only = Blur {
            samples: 1,
            ..Default::default()
        };
        let blur = (look.blur.as_ref())
            .filter(|b| b.method == Method::Samples)
            .or(samples.vary.time.then_some(&time_only));
        let subs = match wrong.at_shutter_centre {
            true => plan(1, 1, samples, false),
            false => {
                let pixel = samples.export;
                let all = blur.map_or(pixel, |b| b.samples.max(pixel));
                plan(all, pixel, samples, blur.is_some())
            }
        };
        let shutter = blur.map_or(0.0, |b| b.shutter_angle / 360.0 * frame as f64);
        let neutral = Look3::from_roles(BTreeMap::from([("ground".to_string(), [0u8; 3])]));
        let groups: Vec<Vec<&Matte>> = mattes
            .chunks(if wrong.ignores_front { 1 } else { PER_DRAW })
            .map(|g| g.iter().collect())
            .collect();
        let mut sums = vec![vec![0f64; n]; mattes.len()];
        let mut weights = 0f64;
        let mut held: Option<(i64, Scene)> = None;
        for sub in &subs {
            let at = t + (sub.time * shutter).round() as i64;
            let scene = match held.take() {
                Some((was, scene)) if was == at => scene,
                _ => self.scene3d_at(doc, at, size)?,
            };
            let mut jittered = scene.clone();
            jittered.jitter = sub.offset;
            let mut first = 0;
            for group in &groups {
                let drawn = self
                    .gpu3()
                    .and_then(|g| {
                        g.draw_coverage(&masked(&jittered, group, wrong.ignores_front), &neutral)
                    })
                    .ok_or_else(|| Unfit {
                        code: "gpu_unavailable",
                        path: String::new(),
                    })?;
                let rgba = super::exr::floats(&drawn);
                if rgba.len() != n * 4 {
                    return Err(Unfit {
                        code: "matte_size",
                        path: String::new(),
                    });
                }
                for (c, _) in group.iter().enumerate() {
                    let sum = &mut sums[first + c];
                    for (i, s) in sum.iter_mut().enumerate() {
                        *s += sub.weight * f64::from(rgba[i * 4 + c]);
                    }
                }
                first += group.len();
            }
            weights += sub.weight;
            held = Some((at, scene));
        }
        Ok(sums
            .into_iter()
            .map(|sum| {
                sum.into_iter()
                    .map(|s| {
                        let v = (s / weights) as f32;
                        match wrong.srgb {
                            true => srgb(v),
                            false => v,
                        }
                    })
                    .collect()
            })
            .collect())
    }
}
