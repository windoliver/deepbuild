use serde_json::Value;

use super::{Raised, Registrar, Rule, Sealed, SealedModule};

pub type PlantedRule = fn(&Value, &str, &Value, Option<&str>) -> Vec<Raised>;

impl Registrar {
    pub fn planted_rule(&mut self, kind: &str, rule: PlantedRule) -> &mut Self {
        self.planted_rules.push((kind.into(), rule));
        self
    }
}

impl Sealed {
    pub fn rules_for<'s>(&'s self, full: &str) -> Vec<(&'s SealedModule, Rule)> {
        let mut out = Vec::new();
        for m in &self.modules {
            for (k, rule) in &m.shapes.rules {
                if k == full {
                    out.push((m, *rule));
                }
            }
        }
        out
    }

    pub fn planted_rules_for<'s>(&'s self, full: &str) -> Vec<(&'s SealedModule, PlantedRule)> {
        let mut out = Vec::new();
        for m in &self.modules {
            for (k, rule) in &m.shapes.planted_rules {
                if k == full {
                    out.push((m, *rule));
                }
            }
        }
        out
    }
}
