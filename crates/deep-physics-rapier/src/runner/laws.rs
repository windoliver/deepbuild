//! #1931: the force laws' world check on the runner, and the planted one that admits a held
//! central force at any substeps (tests/acceptance/1931).

use super::*;

/// The world check (links.rs). Under the planted check, a world holding an `inverse_square`
/// or a `lennard_jones` is checked at the 1 substep those ask for and run at the substeps it
/// wrote, each step's force held across them.
pub(super) fn check(v: &Value, run: &Run) -> Result<World, Vec<Refusal>> {
    let central = |f: &Value| {
        ["inverse_square", "lennard_jones"]
            .iter()
            .any(|law| f["kind"].get(law).is_some() || f["kind"] == *law)
    };
    let holds = v["forces"]
        .as_object()
        .is_some_and(|m| m.values().any(central));
    let written = v["substeps"].as_u64().filter(|n| *n != 1 && holds);
    let (Twin::SubstepsAdmitted, Some(n)) = (run.twin, written) else {
        return links::check(v, run);
    };
    let mut one = v.clone();
    one["substeps"] = json!(1);
    let mut w = links::check(&one, run)?;
    w.substeps = n as u32;
    Ok(w)
}
