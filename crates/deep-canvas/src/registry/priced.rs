use super::{Registrar, SealError};
use crate::cost::{Coefficients, Terms, FLOOR_NS_PER_PX};

pub(super) fn every_pass(
    shapes: &[(String, Registrar)],
    costs: Option<Coefficients>,
) -> Result<Coefficients, Box<SealError>> {
    let costs = costs.unwrap_or_else(Coefficients::reference);
    let unpriced: Vec<(&str, &str)> = shapes
        .iter()
        .flat_map(|(name, r)| {
            r.passes
                .iter()
                .map(move |p| (name.as_str(), p.name.as_str()))
        })
        .filter(|(_, pass)| costs.terms.get(*pass).is_some_and(Terms::priced_at_nothing))
        .collect();
    if unpriced.is_empty() {
        return Ok(costs);
    }
    let modules: Vec<&str> = unpriced.iter().map(|(m, _)| *m).collect();
    let passes: Vec<&str> = unpriced.iter().map(|(_, p)| *p).collect();
    Err(SealError::new(
        "pass_priced_at_nothing",
        &modules,
        &[],
        format!(
            "the coefficients price {} at nothing: a time a pixel at the floor of {FLOOR_NS_PER_PX} ns, no other GPU term and no ns_per_pass",
            passes.join(", ")
        ),
    ))
}
