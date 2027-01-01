use deep_canvas::camera::Vec3;
use deep_canvas::ops;
use deep_canvas::registry::{Raised, Registrar};
use serde_json::{json, Map, Value};

use super::{color3, AlphaMode, Material, Rays};
use crate::hdr::luminance;
use crate::scene::{num, Refused};
use crate::spec::{item, p, Spec, P, S};

pub const KIND: &str = "material.slabs@1";
pub const MOST: usize = 4;
pub const TOO_DEEP: &str = "material.slab_depth";
const HIGHEST_IOR: f64 = 4.0;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Layer {
    Base,
    Dielectric,
    Conductor,
    Subsurface,
    Sheen,
    Flake,
}

impl Layer {
    fn read(word: &str) -> Option<Layer> {
        Some(match word {
            "base" => Layer::Base,
            "dielectric" => Layer::Dielectric,
            "conductor" => Layer::Conductor,
            "subsurface" => Layer::Subsurface,
            "sheen" => Layer::Sheen,
            "flake" => Layer::Flake,
            _ => return None,
        })
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Slab {
    pub layer: Layer,
    pub ior: f64,
    pub roughness: f64,
    pub color: Vec3,
    pub thickness: f64,
    pub absorption: Vec3,
    pub coverage: f64,
}

impl Slab {
    fn passes_straight(&self) -> Option<Vec3> {
        let color = match self.layer {
            Layer::Dielectric => self.color,
            Layer::Sheen => [1.0; 3],
            _ => return None,
        };
        Some([0, 1, 2].map(|k| color[k] * ops::exp(-2.0 * self.thickness * self.absorption[k])))
    }

    fn mirrors_straight(&self) -> Vec3 {
        match self.layer {
            Layer::Dielectric => [ops::powi((self.ior - 1.0) / (self.ior + 1.0), 2); 3],
            Layer::Conductor => self.color,
            _ => [0.0; 3],
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Slabs {
    held: [Slab; MOST],
    count: usize,
}

impl Slabs {
    pub fn bottom_up(&self) -> &[Slab] {
        &self.held[..self.count]
    }

    pub fn holds(&self, layer: Layer) -> bool {
        self.bottom_up().iter().any(|s| s.layer == layer)
    }

    pub(crate) fn paint(&self) -> Vec3 {
        self.bottom_up().iter().fold([0.0; 3], |under, s| {
            let passes = s.passes_straight();
            [0, 1, 2].map(|k| {
                let over = passes.map_or(s.color[k], |p| under[k] * p[k]);
                under[k] + (over - under[k]) * s.coverage
            })
        })
    }

    fn mirror_roughness(&self) -> f64 {
        let roughest_traced = Rays::default().max_roughness;
        let mut left = [1.0; 3];
        let mut brightest = ((false, 0.0), 1.0);
        for s in self.bottom_up().iter().rev() {
            let mirrors = s.mirrors_straight();
            let light = luminance([0, 1, 2].map(|k| left[k] * s.coverage * mirrors[k]));
            let rank = (light > 0.0 && s.roughness <= roughest_traced, light);
            if rank > brightest.0 {
                brightest = (rank, s.roughness);
            }
            let passes = s.passes_straight().unwrap_or_default();
            left = [0, 1, 2].map(|k| {
                left[k] * (1.0 - s.coverage + s.coverage * (1.0 - mirrors[k]) * passes[k])
            });
        }
        brightest.1
    }
}

pub fn is_material(kind: Option<&str>) -> bool {
    matches!(kind, Some("material@1" | KIND))
}

fn slab(v: &Value) -> Result<Slab, &'static str> {
    let held = |k: &str| v.get(k).filter(|x| !x.is_null());
    let number = |k: &'static str, default: f64, most: f64| match held(k) {
        None => Ok(default),
        x => num(x).filter(|x| (0.0..=most).contains(x)).ok_or(k),
    };
    let color = |k: &'static str, default: f64, most: f64| match held(k) {
        None => Ok([default; 3]),
        x => color3(x)
            .filter(|c| c.iter().all(|x| (0.0..=most).contains(x)))
            .ok_or(k),
    };
    Ok(Slab {
        layer: (v.get("kind").and_then(Value::as_str))
            .and_then(Layer::read)
            .ok_or("kind")?,
        ior: number("ior", 1.5, HIGHEST_IOR).and_then(|n| (n >= 1.0).then_some(n).ok_or("ior"))?,
        roughness: number("roughness", 0.5, 1.0)?,
        color: color("color", 1.0, 1.0)?,
        thickness: number("thickness", 0.0, f64::MAX)?,
        absorption: color("absorption", 0.0, f64::MAX)?,
        coverage: number("coverage", 1.0, 1.0)?,
    })
}

pub fn read(id: &str, item: &Value) -> Result<Slabs, Refused> {
    let path = format!("items/{id}/params/slabs");
    let refused = |code: &'static str, path: String| Refused { code, path };
    let listed = item.pointer("/params/slabs").and_then(Value::as_array);
    let Some([first, rest @ ..]) = listed.map(Vec::as_slice) else {
        return Err(refused("out_of_range", path));
    };
    if rest.len() >= MOST {
        return Err(refused(TOO_DEEP, path));
    }
    let at = |i: usize, v: &Value| {
        slab(v).map_err(|k| refused("out_of_range", format!("{path}/{i}/{k}")))
    };
    let mut held = [at(0, first)?; MOST];
    for (i, v) in rest.iter().enumerate() {
        held[i + 1] = at(i + 1, v)?;
    }
    Ok(Slabs {
        held,
        count: rest.len() + 1,
    })
}

pub(super) fn material(id: &str, item: &Value) -> Result<Material, Refused> {
    let slabs = read(id, item)?;
    let [r, g, b] = slabs.paint();
    let mut lobes = super::lobes(&Map::new(), [r, g, b]).unwrap_or_default();
    lobes.flake_weight = f64::from(u8::from(slabs.holds(Layer::Flake)));
    lobes.slabs = Some(slabs);
    Ok(Material {
        base: [r, g, b, 1.0],
        metallic: 0.0,
        roughness: slabs.mirror_roughness(),
        specular_level: 0.5,
        specular_color: [1.0; 3],
        emission: [0.0; 3],
        coat: 0.0,
        coat_roughness: 0.0,
        alpha_mode: AlphaMode::Opaque,
        pattern: 0,
        pattern_scale: 1.0,
        pattern_seed: 0,
        ink: None,
        casts: true,
        colored: false,
        catch: None,
        unlit: false,
        double_sided: false,
        caustics: false,
        lobes,
    })
}

fn op() -> P {
    p("op", "ID", "", Value::Null, S, Value::Null, json!("shader"))
}

pub(crate) fn spec() -> Spec {
    let wood = json!({"kind": "base", "color": [0.4, 0.2, 0.1], "roughness": 0.8});
    let varnish = json!({"kind": "dielectric", "roughness": 0.1, "thickness": 0.001, "absorption": [20, 60, 200]});
    Spec {
        kind: KIND,
        module: "scene3d",
        params: vec![op(), p(
            "slabs",
            "[{kind, ior, roughness, color, thickness: m, absorption, coverage}]",
            "m",
            Value::Null,
            S,
            json!([wood]),
            json!([wood, varnish]),
        )
        .takes("[{kind: base | dielectric | conductor | subsurface | sheen | flake, ior?: 1 to 4, roughness?: 0..1, color?: linear RGB, thickness?: m, absorption?: linear RGB, coverage?: 0..1}] (1 to 4 slabs, the lowest first)")],
        reads: None,
        fixture: json!({"it": item(KIND, json!({"slabs": [wood, varnish]}))}),
    }
}

pub(crate) fn register(r: &mut Registrar) {
    r.rule("material.slabs", refusals);
    r.code(
        TOO_DEEP,
        "A material.slabs@1 stacks more than 4 slabs; a stack is one bounded loop of at most 4.",
        "Leave at most 4 slabs: join two whose colors and thicknesses can be one, or drop one the others hide.",
        false,
    );
    let stack = |top: usize| {
        let coat = |i: usize| json!({"kind": "dielectric", "roughness": 0.1 * i as f64, "thickness": 0.001, "absorption": [5, 20, 80]});
        let slabs = (0..top).map(|i| match i {
            0 => json!({"kind": "base", "color": [0.45, 0.2, 0.08], "roughness": 0.6}),
            1 => json!({"kind": "sheen", "color": [0.9, 0.8, 0.7], "roughness": 0.4, "coverage": 0.5}),
            _ => coat(i),
        });
        json!({
            "format": 1, "profile": "figure", "title": "A lacquered ball",
            "description": "A ball of wood under a cloth sheen and clear coats, each a slab of one material.",
            "size": [480, 360], "camera": "cam", "requires": {"modules": {"scene3d": "^1"}},
            "items": {
                "cam": {"id": "cam", "kind": "camera@1", "name": "Camera", "order": "a0",
                        "params": {"projection": "isometric", "target": [0, 0, 0], "view_width": 3}},
                "key": {"id": "key", "kind": "light.sun@1", "name": "Key", "order": "a1",
                        "params": {"illuminance": 10_000}},
                "lacquer": {"id": "lacquer", "kind": KIND, "name": "Lacquer", "order": "a2",
                            "params": {"slabs": slabs.collect::<Vec<_>>()}},
                "ball": {"id": "ball", "kind": "mark.sphere@1", "name": "Ball", "order": "a3",
                         "material": "lacquer", "params": {"size": [1, 1, 1]}}
            }
        })
    };
    let covers = json!({"kinds": [KIND], "fields": [format!("{KIND}/params/slabs")]});
    r.fixture("slabs", stack(MOST), None)
        .sidecar(json!({"codes": [], "covers": covers}));
    r.fixture("slabs-too-deep", stack(MOST + 1), None)
        .planted()
        .sidecar(json!({"codes": [TOO_DEEP], "covers": covers}));
}

fn refusals(_: &Value, id: &str, item: &Value) -> Vec<Raised> {
    let Err(Refused { code, path }) = read(id, item) else {
        return Vec::new();
    };
    let slabs = item.pointer("/params/slabs").and_then(Value::as_array);
    let what = match slabs {
        Some(s) if code == TOO_DEEP => format!(
            "{id} stacks {} slabs; a stack holds at most {MOST}",
            s.len()
        ),
        _ => format!("{path} is missing or out of its range"),
    };
    vec![Raised {
        code,
        severity: "error",
        path,
        what,
        fix_ops: None,
        actual: slabs.filter(|_| code == TOO_DEEP).map(|s| json!(s.len())),
    }]
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_stack_drawn_as_one_plain_color_keeps_the_tint_of_the_varnish_over_it() {
        let varnish =
            json!({"kind": "dielectric", "thickness": 0.001, "absorption": [0, 100, 1000]});
        let item =
            json!({"params": {"slabs": [{"kind": "base", "color": [0.8, 0.8, 0.8]}, varnish]}});
        let stack = material("board", &item).unwrap();
        let there_and_back = [0.0, 0.2, 2.0].map(|depth| 0.8 * ops::exp(-depth));
        for (got, want) in stack.base.iter().zip(there_and_back) {
            assert!(
                (got - want).abs() < 1e-12,
                "{:?} for {there_and_back:?}",
                stack.base
            );
        }
    }
}
