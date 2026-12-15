use std::collections::BTreeMap;

use super::{concrete, lanes, Ctx, Def};
use crate::graph::{Arg, From, Input, Step, Ty};

impl Ctx<'_> {
    pub(super) fn input_of(&self, s: &Step, port: &str) -> Option<&Input> {
        match s.args.get(port) {
            Some(Arg::Ref(name, None)) => self.op.inputs.get(name),
            _ => None,
        }
    }

    pub(super) fn layer_rule(&self, s: &Step, args: &BTreeMap<&str, Ty>) -> Result<(), String> {
        let layered = self
            .input_of(s, "tex")
            .is_some_and(|i| matches!(i.from, From::Layers(_)));
        match (
            layered,
            args.get("layer").map(|t| lanes(&concrete(t.clone()))),
        ) {
            (true, Some(Some((sc, 1)))) if sc.is_int() => Ok(()),
            (true, Some(_)) => Err(format!("{}'s layer is an integer", s.op)),
            (true, None) => Err(format!("{} of a layers texture takes a layer", s.op)),
            (false, Some(_)) => Err(format!("{} takes a layer only on a layers texture", s.op)),
            (false, None) => Ok(()),
        }
    }

    pub(super) fn costed(&self, name: &str, s: &Step, def: &Def) -> Def {
        let arrayed = name == "read"
            && self
                .input_of(s, "buf")
                .is_some_and(|i| matches!(i.from, From::Array { .. }));
        let seeded = matches!(name, "noise" | "fbm" | "cells")
            .then(|| super::seeded_fields(s).ok())
            .flatten();
        let spilled = name == "fbm"
            && seeded
                .as_ref()
                .is_some_and(|f| f.octaves > super::FBM_OCTAVES_AT_FULL_SPEED);
        let wrapped = seeded
            .as_ref()
            .is_some_and(|f| f.period.iter().any(|p| *p > 0));
        Def {
            name: def.name,
            ports: def.ports,
            weight: def.weight
                * if spilled {
                    super::FBM_LATER_OCTAVE_FACTOR
                } else {
                    1.0
                }
                * if wrapped {
                    super::WRAPPED_NOISE_FACTOR
                } else {
                    1.0
                },
            fetches: if arrayed { 0 } else { def.fetches },
            exact: def.exact,
            kinds: def.kinds,
        }
    }
}
