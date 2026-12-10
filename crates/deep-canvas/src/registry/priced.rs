use super::{Pass, Registrar, SealError};
use crate::cost::{Coefficients, Terms, FLOOR_NS_PER_PX};

pub(super) fn every_pass(
    shapes: &[(String, Registrar)],
    costs: Option<Coefficients>,
) -> Result<Coefficients, Box<SealError>> {
    let costs = costs.unwrap_or_else(Coefficients::reference);
    let passes: Vec<(&str, &Pass)> = shapes
        .iter()
        .flat_map(|(name, r)| r.passes.iter().map(move |p| (name.as_str(), p)))
        .collect();
    let refuse = |code: &'static str, found: &[(&str, String)], what: String| {
        let modules: Vec<&str> = found.iter().map(|(m, _)| *m).collect();
        Err(SealError::new(code, &modules, &[], what))
    };
    let unpriced: Vec<(&str, String)> = passes
        .iter()
        .filter(|(_, p)| !costs.terms.contains_key(&p.name))
        .map(|(m, p)| (*m, p.name.clone()))
        .collect();
    if !unpriced.is_empty() {
        let names: Vec<&str> = unpriced.iter().map(|(_, p)| p.as_str()).collect();
        return refuse(
            "pass_without_term",
            &unpriced,
            format!("the coefficients hold no term for {}", names.join(", ")),
        );
    }
    let nothing: Vec<(&str, String)> = passes
        .iter()
        .filter(|(_, p)| costs.terms[&p.name].priced_at_nothing())
        .map(|(m, p)| (*m, p.name.clone()))
        .collect();
    if !nothing.is_empty() {
        let names: Vec<&str> = nothing.iter().map(|(_, p)| p.as_str()).collect();
        return refuse(
            "pass_priced_at_nothing",
            &nothing,
            format!(
                "the coefficients price {} at nothing: a time a pixel at the floor of {FLOOR_NS_PER_PX} ns, no other GPU term and no ns_per_pass",
                names.join(", ")
            ),
        );
    }
    let differs: Vec<(&str, String)> = passes
        .iter()
        .filter(|(_, p)| costs.is_declared(&p.name))
        .filter_map(|(m, p)| {
            let file = costs.terms[&p.name];
            match p.declared {
                Some(stated) if stated == file => None,
                Some(stated) => Some((
                    *m,
                    format!(
                        "{} declares {} where the render side states {}",
                        p.name,
                        unlike(&file, &stated),
                        unlike(&stated, &file)
                    ),
                )),
                None => Some((
                    *m,
                    format!(
                        "{} is declared, and the render side states no term for it",
                        p.name
                    ),
                )),
            }
        })
        .collect();
    if !differs.is_empty() {
        let what: Vec<&str> = differs.iter().map(|(_, w)| w.as_str()).collect();
        return refuse("declared_term_differs", &differs, what.join("; "));
    }
    Ok(costs)
}

fn unlike(a: &Terms, b: &Terms) -> String {
    let (a, b) = (a.to_json(), b.to_json());
    let keys = a
        .as_object()
        .into_iter()
        .chain(b.as_object())
        .flat_map(|m| m.keys());
    let mut named: Vec<String> = keys
        .filter(|k| a.get(*k) != b.get(*k))
        .map(|k| {
            format!(
                "{k} {}",
                a.get(k).map_or("0".to_string(), ToString::to_string)
            )
        })
        .collect();
    named.sort();
    named.dedup();
    named.join(", ")
}
