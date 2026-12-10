use std::collections::BTreeMap;

use deep_canvas::steps::procedural::{self as pr, MAX_OCTAVES, RAMP_STOPS};
use serde_json::Value;

use super::{cell_fields, float, seeded_fields, Ctx, Def, Issue, Sc, Step, Tex, Ty};

type Ports = Vec<(Option<String>, Ty)>;

const VEC3: Ty = Ty::V(Sc::F32, 3);

impl Ctx<'_> {
    pub(super) fn procedural(
        &mut self,
        id: &str,
        s: &Step,
        def: &Def,
        args: &BTreeMap<&str, Ty>,
        trips: u32,
    ) -> Option<Result<Ports, Issue>> {
        let name = s.op.split('@').next().unwrap_or("");
        let known = matches!(
            name,
            "noise3"
                | "cells"
                | "voronoi_3d"
                | "fbm_3d"
                | "ridge_3d"
                | "wave_3d"
                | "brick_3d"
                | "triplanar_sample"
                | "color_ramp"
                | "surface.curvature"
                | "surface.pointiness"
        );
        known.then(|| self.typed(id, s, name, def, args, trips))
    }

    fn typed(
        &mut self,
        id: &str,
        s: &Step,
        name: &str,
        def: &Def,
        args: &BTreeMap<&str, Ty>,
        trips: u32,
    ) -> Result<Ports, Issue> {
        let bad = |m: String| Issue::at_step("operator_type", id, m);
        let need = |p: &str| {
            args.get(p)
                .cloned()
                .ok_or_else(|| bad(format!("{} needs {p}", s.op)))
        };
        let seed = || match need("seed")? {
            Ty::Int | Ty::V(Sc::U32, 1) => Ok(()),
            t => Err(bad(format!("{} takes a u32 seed, not {}", s.op, t.wgsl()))),
        };
        let vec3 = |p: &str| {
            if float(&need(p)?).map_err(bad)? == VEC3 {
                Ok(())
            } else {
                Err(bad(format!("{}'s {p} is a vec3<f32>", s.op)))
            }
        };
        let (out, times) = match name {
            "noise3" | "cells" => return self.cells(id, s, name, def, args, trips),
            "voronoi_3d" | "brick_3d" => {
                vec3("p")?;
                seed()?;
                if name == "voronoi_3d" {
                    pr::Feature::parse(s.fields.get("feature")).map_err(bad)?;
                }
                (Ty::F32, 1)
            }
            "fbm_3d" | "ridge_3d" => {
                let asked = s.fields.get("octaves").and_then(Value::as_f64);
                if let Some(n) = asked.filter(|n| *n > f64::from(MAX_OCTAVES)) {
                    return Err(Issue::at_step(
                        "op.octaves_cap",
                        id,
                        format!("{} takes at most {MAX_OCTAVES} octaves, not {n}", s.op),
                    ));
                }
                vec3("p")?;
                seed()?;
                if s.fields.contains_key("period") {
                    return Err(bad(format!("{} takes no period", s.op)));
                }
                (Ty::F32, seeded_fields(s).map_err(bad)?.octaves)
            }
            "wave_3d" => {
                vec3("p")?;
                pr::wave_of(&|k| s.fields.get(k)).map_err(bad)?;
                (Ty::F32, 1)
            }
            "color_ramp" => {
                let stops = s.fields.get("stops");
                let count = stops.and_then(Value::as_array).map_or(0, Vec::len);
                if count > RAMP_STOPS {
                    return Err(Issue::at_step(
                        "op.ramp_stops_cap",
                        id,
                        format!("color_ramp takes at most {RAMP_STOPS} stops, not {count}"),
                    ));
                }
                if float(&need("x")?).map_err(bad)? != Ty::F32 {
                    return Err(bad("color_ramp's x is an f32".into()));
                }
                pr::ramp_of(stops, s.fields.get("space")).map_err(bad)?;
                (Ty::V(Sc::F32, 4), count as u32)
            }
            "triplanar_sample" => {
                if need("tex")? != Ty::Tex(Tex::Float) {
                    return Err(bad("triplanar_sample's tex is a float texture".into()));
                }
                vec3("p")?;
                vec3("n")?;
                self.cost(id, def, args, &Ty::V(Sc::F32, 4), trips);
                return Ok(vec![
                    (Some("color".into()), Ty::V(Sc::F32, 4)),
                    (Some("weights".into()), VEC3),
                ]);
            }
            _ => (Ty::F32, 1),
        };
        self.cost(id, def, args, &out, trips * times);
        Ok(vec![(None, out)])
    }

    fn cells(
        &mut self,
        id: &str,
        s: &Step,
        name: &str,
        def: &Def,
        args: &BTreeMap<&str, Ty>,
        trips: u32,
    ) -> Result<Ports, Issue> {
        let bad = |m: String| Issue::at_step("operator_type", id, m);
        let p = args
            .get("p")
            .ok_or_else(|| bad(format!("{} needs p", s.op)))?;
        let dims = match float(p).map_err(bad)? {
            Ty::V(Sc::F32, 2) => 2,
            Ty::V(Sc::F32, 3) if name == "cells" => 3,
            _ if name == "cells" => return Err(bad("cells' p is a vec2 or a vec3<f32>".into())),
            _ => return Err(bad("noise3's p is a vec2<f32>".into())),
        };
        match args.get("seed") {
            Some(Ty::Int | Ty::V(Sc::U32, 1)) => {}
            Some(t) => return Err(bad(format!("{} takes a u32 seed, not {}", s.op, t.wgsl()))),
            None => return Err(bad(format!("{} needs seed", s.op))),
        }
        seeded_fields(s).map_err(bad)?;
        if name == "noise3" {
            self.cost(id, def, args, &VEC3, trips);
            return Ok(vec![(None, VEC3)]);
        }
        cell_fields(s).map_err(bad)?;
        self.cost(
            id,
            def,
            args,
            &Ty::F32,
            trips * if dims == 3 { 3 } else { 1 },
        );
        Ok(vec![
            (Some("f1".into()), Ty::F32),
            (Some("f2".into()), Ty::F32),
            (Some("id".into()), Ty::U32),
            (Some("center".into()), Ty::V(Sc::F32, dims)),
        ])
    }
}
