use std::collections::BTreeMap;

use serde_json::{Map, Value};

use super::{join, Material, Pose, Reader};

pub const KIND: &str = "breakable@1";
pub const MOST_ITERATIONS: f64 = 64.0;
pub const UNRESOLVED: &str = "physics.fracture_unresolved";

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Modes {
    pub tension: f64,
    pub compression: f64,
    pub shear: f64,
    pub per_area: bool,
}

impl Modes {
    pub fn weakest(&self) -> f64 {
        self.tension.min(self.compression).min(self.shear)
    }

    pub fn lower(&self, other: &Modes) -> Modes {
        Modes {
            tension: self.tension.min(other.tension),
            compression: self.compression.min(other.compression),
            shear: self.shear.min(other.shear),
            per_area: self.per_area,
        }
    }
}

#[derive(Clone, Debug, PartialEq)]
pub enum Load {
    Contact,
    Stress { iterations: u32, gravity: bool },
}

#[derive(Clone, Debug, PartialEq)]
pub enum Strength {
    PerLevel(Vec<f64>),
    Material,
}

#[derive(Clone, Debug, PartialEq)]
pub enum Region {
    Box { center: [f64; 3], half: [f64; 3] },
    Plane { point: [f64; 3], normal: [f64; 3] },
}

#[derive(Clone, Debug, PartialEq)]
pub enum Anchored {
    None,
    Region { region: Region, margin: f64 },
    Pieces(Vec<String>),
}

#[derive(Clone, Debug, PartialEq)]
pub struct Piece {
    pub name: String,
    pub cell: u32,
    pub hull: Vec<[f64; 3]>,
    pub strength: Option<f64>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Link {
    pub a: usize,
    pub b: usize,
    pub strength: Option<f64>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Fracture {
    pub pieces: Vec<Piece>,
    pub bonds: Vec<Link>,
    pub source: Option<String>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Breakable {
    pub asset: String,
    pub at: Pose,
    pub material: Option<String>,
    pub member: u32,
    pub collides: u32,
    pub strength: Strength,
    pub anchored: Anchored,
    pub spin: bool,
    pub max_active: u32,
    pub load: Load,
    pub fracture: Fracture,
}

impl Breakable {
    pub fn modes(&self, link: &Link, materials: &BTreeMap<String, Material>) -> Option<Modes> {
        if let Some(n) = link.strength {
            return Some(Modes {
                tension: n,
                compression: n,
                shear: n,
                per_area: false,
            });
        }
        match &self.strength {
            Strength::PerLevel(levels) => {
                let (a, b) = (&self.fracture.pieces[link.a], &self.fracture.pieces[link.b]);
                let level = usize::from(a.cell == b.cell && levels.len() > 1);
                let n = levels.get(level).or(levels.last()).copied()?;
                Some(Modes {
                    tension: n,
                    compression: n,
                    shear: n,
                    per_area: false,
                })
            }
            Strength::Material => {
                let m = materials.get(self.material.as_ref()?)?;
                m.strength
            }
        }
    }

    pub fn anchored(&self) -> Vec<bool> {
        let pieces = &self.fracture.pieces;
        match &self.anchored {
            Anchored::None => vec![false; pieces.len()],
            Anchored::Pieces(names) => pieces.iter().map(|p| names.contains(&p.name)).collect(),
            Anchored::Region { region, margin } => pieces
                .iter()
                .map(|p| p.hull.iter().any(|x| region.holds(*x, *margin)))
                .collect(),
        }
    }
}

impl Region {
    fn holds(&self, x: [f64; 3], margin: f64) -> bool {
        match self {
            Region::Box { center, half } => {
                (0..3).all(|k| (x[k] - center[k]).abs() <= half[k] + margin)
            }
            Region::Plane { point, normal } => {
                let d: f64 = (0..3).map(|k| (x[k] - point[k]) * normal[k]).sum();
                d <= margin
            }
        }
    }
}

const KEYS: &[&str] = &[
    "kind",
    "pieces",
    "at",
    "contact_material",
    "collision_group",
    "strength",
    "anchored",
    "release",
    "max_active",
    "load",
    "stress",
    "fracture",
];

impl Reader {
    pub(super) fn breakables(
        &mut self,
        m: &Map<String, Value>,
        materials: &BTreeMap<String, Material>,
        groups: &[String],
    ) -> BTreeMap<String, Breakable> {
        let mut out = BTreeMap::new();
        for (id, v) in self.map(m, "breakables") {
            let p = format!("breakables/{id}");
            if let Some(b) = self.breakable(v, &p, materials, groups) {
                out.insert(id.clone(), b);
            }
        }
        out
    }

    pub(super) fn bond_modes(&mut self, c: &Map<String, Value>, p: &str) -> Option<Modes> {
        let v = c.get("strength")?;
        let sp = join(p, "strength");
        let modes = match v {
            Value::Object(_) => {
                let m = &self.obj(v, &sp, &["tension", "compression", "shear"]);
                Modes {
                    tension: self.num(
                        m,
                        "tension",
                        &sp,
                        f64::INFINITY,
                        f64::MIN_POSITIVE,
                        f64::MAX,
                    ),
                    compression: self.num(
                        m,
                        "compression",
                        &sp,
                        f64::INFINITY,
                        f64::MIN_POSITIVE,
                        f64::MAX,
                    ),
                    shear: self.num(m, "shear", &sp, f64::INFINITY, f64::MIN_POSITIVE, f64::MAX),
                    per_area: true,
                }
            }
            _ => {
                let n = self.num(c, "strength", p, 1.0, f64::MIN_POSITIVE, f64::MAX);
                Modes {
                    tension: n,
                    compression: n,
                    shear: n,
                    per_area: true,
                }
            }
        };
        Some(modes)
    }

    fn breakable(
        &mut self,
        v: &Value,
        p: &str,
        materials: &BTreeMap<String, Material>,
        groups: &[String],
    ) -> Option<Breakable> {
        let b = &self.obj(v, p, KEYS);
        if let Some(k) = b.get("kind").filter(|k| *k != KIND) {
            self.refuse(
                "out_of_range",
                join(p, "kind"),
                k,
                format!("{p}/kind must be {KIND}"),
            );
        }
        let asset = match b.get("pieces").and_then(Value::as_str) {
            Some(s) => s.to_string(),
            None => {
                let what = format!("{p}/pieces must name a fracture asset");
                self.refuse(
                    "out_of_range",
                    join(p, "pieces"),
                    b.get("pieces").unwrap_or(&Value::Null),
                    what,
                );
                return None;
            }
        };
        let at = self.pose(b.get("at"), &join(p, "at"));
        let material = b
            .get("contact_material")
            .and_then(Value::as_str)
            .map(String::from);
        if let Some(m) = &material {
            if !materials.contains_key(m) {
                let what = format!("{m:?} is not a contact material of this world");
                self.refuse(
                    "ref_unresolved",
                    join(p, "contact_material"),
                    &b["contact_material"],
                    what,
                );
            }
        }
        let group = self.group(b, p, groups);
        let strength = self.bond_strength(b, p, material.as_ref().and_then(|m| materials.get(m)));
        let release = &self.obj(
            b.get("release").unwrap_or(&Value::Null),
            &join(p, "release"),
            &["inherit", "spin"],
        );
        self.word(
            release,
            "inherit",
            &join(p, "release"),
            "velocity",
            &["velocity"],
        );
        let spin = self.flag(release, "spin", &join(p, "release"), true);
        let max_active = self.num(b, "max_active", p, 512.0, 1.0, f64::from(u16::MAX)) as u32;
        let stress = &self.obj(
            b.get("stress").unwrap_or(&Value::Null),
            &join(p, "stress"),
            &["iterations", "gravity"],
        );
        let iterations = self.num(
            stress,
            "iterations",
            &join(p, "stress"),
            12.0,
            1.0,
            MOST_ITERATIONS,
        );
        if iterations.fract() != 0.0 {
            let what =
                format!("{p}/stress/iterations must be a whole number from 1 to {MOST_ITERATIONS}");
            self.refuse(
                "out_of_range",
                join(p, "stress/iterations"),
                &stress["iterations"],
                what,
            );
        }
        let gravity = self.flag(stress, "gravity", &join(p, "stress"), true);
        let load = match self.word(b, "load", p, "contact", &["contact", "stress"]) {
            "stress" => Load::Stress {
                iterations: iterations as u32,
                gravity,
            },
            _ => Load::Contact,
        };
        let Some(fracture) = b
            .get("fracture")
            .and_then(|f| self.fracture(f, &join(p, "fracture")))
        else {
            let what = format!("{p}'s fracture asset {asset} isn't held where this world runs, so its pieces can't be built");
            self.refuse(
                UNRESOLVED,
                join(p, "pieces"),
                &Value::from(asset.clone()),
                what,
            );
            return None;
        };
        let anchored = self.anchored(b, p, &fracture);
        Some(Breakable {
            asset,
            at,
            material,
            member: group,
            collides: u32::MAX,
            strength,
            anchored,
            spin,
            max_active,
            load,
            fracture,
        })
    }

    fn bond_strength(
        &mut self,
        b: &Map<String, Value>,
        p: &str,
        material: Option<&Material>,
    ) -> Strength {
        let sp = join(p, "strength");
        let s = &self.obj(
            b.get("strength").unwrap_or(&Value::Null),
            &sp,
            &["per_level", "from"],
        );
        if let Some(levels) = s.get("per_level") {
            let ok: Option<Vec<f64>> = levels
                .as_array()
                .and_then(|a| a.iter().map(|x| x.as_f64().filter(|n| *n > 0.0)).collect());
            match ok {
                Some(l) if !l.is_empty() => return Strength::PerLevel(l),
                _ => {
                    let what =
                        format!("{sp}/per_level must be one or more strengths in N, each above 0");
                    self.refuse("out_of_range", join(&sp, "per_level"), levels, what);
                    return Strength::PerLevel(vec![f64::INFINITY]);
                }
            }
        }
        self.word(s, "from", &sp, "contact_material", &["contact_material"]);
        if material.is_none_or(|m| m.strength.is_none()) {
            let what = format!(
                "{p} takes its bonds' strength from its contact material, which sets no strength"
            );
            self.refuse(
                "out_of_range",
                sp,
                b.get("strength").unwrap_or(&Value::Null),
                what,
            );
        }
        Strength::Material
    }

    fn anchored(&mut self, b: &Map<String, Value>, p: &str, fracture: &Fracture) -> Anchored {
        let ap = join(p, "anchored");
        match b.get("anchored") {
            None => Anchored::None,
            Some(Value::Array(a)) => {
                let mut names = Vec::new();
                for (i, x) in a.iter().enumerate() {
                    match x.as_str() {
                        Some(n) if fracture.pieces.iter().any(|q| q.name == n) => {
                            names.push(n.to_string())
                        }
                        _ => {
                            let what =
                                format!("{x} is not a piece of this breakable's fracture asset");
                            self.refuse("ref_unresolved", join(&ap, &i.to_string()), x, what);
                        }
                    }
                }
                Anchored::Pieces(names)
            }
            Some(v) => {
                let m = &self.obj(v, &ap, &["region", "m"]);
                let margin = self.num(m, "m", &ap, 0.0, 0.0, f64::MAX);
                let rp = join(&ap, "region");
                let r = &self.obj(
                    m.get("region").unwrap_or(&Value::Null),
                    &rp,
                    &["box", "plane"],
                );
                let region = if let Some(bx) = r.get("box") {
                    let bp = join(&rp, "box");
                    let o = &self.obj(bx, &bp, &["center", "half"]);
                    Region::Box {
                        center: self.vec3(o, "center", &bp, [0.0; 3]),
                        half: self.vec3(o, "half", &bp, [0.0; 3]),
                    }
                } else if let Some(pl) = r.get("plane") {
                    let pp = join(&rp, "plane");
                    let o = &self.obj(pl, &pp, &["point", "normal"]);
                    Region::Plane {
                        point: self.vec3(o, "point", &pp, [0.0; 3]),
                        normal: self.vec3(o, "normal", &pp, [0.0, 1.0, 0.0]),
                    }
                } else {
                    let what = format!("{rp} must be a box or a plane");
                    self.refuse(
                        "out_of_range",
                        rp,
                        m.get("region").unwrap_or(&Value::Null),
                        what,
                    );
                    return Anchored::None;
                };
                Anchored::Region { region, margin }
            }
        }
    }

    fn fracture(&mut self, v: &Value, p: &str) -> Option<Fracture> {
        let pieces: Vec<Piece> = v
            .get("pieces")?
            .as_array()?
            .iter()
            .map(|x| {
                Some(Piece {
                    name: x.get("name")?.as_str()?.to_string(),
                    cell: x.get("cell").and_then(Value::as_u64).unwrap_or(0) as u32,
                    hull: x
                        .get("hull")?
                        .as_array()?
                        .iter()
                        .map(|q| {
                            let a = q.as_array()?;
                            Some([
                                a.first()?.as_f64()?,
                                a.get(1)?.as_f64()?,
                                a.get(2)?.as_f64()?,
                            ])
                        })
                        .collect::<Option<Vec<_>>>()?,
                    strength: x.get("strength").and_then(Value::as_f64),
                })
            })
            .collect::<Option<Vec<_>>>()?;
        let index = |n: &Value| {
            pieces
                .iter()
                .position(|q| Some(q.name.as_str()) == n.as_str())
        };
        let mut bonds = Vec::new();
        for (i, x) in v.get("bonds")?.as_array()?.iter().enumerate() {
            match (x.get("a").and_then(index), x.get("b").and_then(index)) {
                (Some(a), Some(b)) if a != b => bonds.push(Link {
                    a: a.min(b),
                    b: a.max(b),
                    strength: x.get("strength").and_then(Value::as_f64),
                }),
                _ => {
                    let what = format!("{p}/bonds/{i} must join two pieces of the asset");
                    self.refuse("out_of_range", join(p, &format!("bonds/{i}")), x, what);
                }
            }
        }
        if pieces.is_empty() || pieces.iter().any(|q| q.hull.len() < 4) {
            let what = format!("{p} must hold pieces, each a hull of at least 4 points");
            self.refuse(
                "out_of_range",
                join(p, "pieces"),
                v.get("pieces").unwrap_or(&Value::Null),
                what,
            );
            return None;
        }
        Some(Fracture {
            pieces,
            bonds,
            source: v.get("source").and_then(Value::as_str).map(String::from),
        })
    }
}
