use deep_canvas::geometry_audit::{audit, Config, Fault, Solid, FLOATING};

use super::Planted;

pub(super) fn at_rest(planted: Option<Planted>, s: &[Solid], cfg: &Config) -> Vec<Fault> {
    let faults = audit(s, cfg);
    if planted != Some(Planted::SupportAnyContact) {
        return faults;
    }
    let figure = Config {
        scene: false,
        ..cfg.clone()
    };
    let held_by_any = audit(s, &figure).into_iter().filter(|f| f.code == FLOATING);
    faults
        .into_iter()
        .filter(|f| f.code != FLOATING)
        .chain(held_by_any)
        .collect()
}
