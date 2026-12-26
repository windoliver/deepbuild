//! #2310: joints of one tree as one articulation, on the runner: the world check, and the planted
//! one that holds the trees only by counting joints against bodies (tests/acceptance/2310).

use deep_canvas_physics::check::ARTICULATION_TREE;

use super::*;

/// The world check (centre.rs); under the planted `articulated_tree_counts_only`, a world with
/// no more articulated joints than bodies passes whatever trees they form.
pub(super) fn check(v: &Value, run: &Run) -> Result<World, Vec<Refusal>> {
    if run.twin == Twin::EveryGearAdmitted {
        let mut open = v.clone();
        if let Some(joints) = open["joints"].as_object_mut() {
            joints.retain(|_, j| j["kind"] != "gear");
        }
        return centre::check(&open, run);
    }
    let checked = centre::check(v, run);
    let Err(refused) = &checked else {
        return checked;
    };
    let count = |key: &str, of: fn(&Value) -> bool| {
        let all = v.get(key).and_then(Value::as_object);
        all.map_or(0, |m| m.values().filter(|x| of(x)).count())
    };
    let joints = count("joints", |j| j["articulated"] == true);
    if run.twin != Twin::TreeCountsOnly || joints > count("bodies", |_| true) {
        return checked;
    }
    // The joints the tree rule names, checked as if separate, then handed on as written.
    let tree = refused.iter().filter(|r| r.code == ARTICULATION_TREE);
    let named: Vec<&str> = tree.filter_map(|r| r.path.split('/').nth(1)).collect();
    let mut open = v.clone();
    for id in &named {
        if let Some(j) = open["joints"][*id].as_object_mut() {
            j.remove("articulated");
        }
    }
    let mut w = centre::check(&open, run)?;
    for id in named {
        if let Some(j) = w.joints.get_mut(id) {
            j.articulated = true;
        }
    }
    Ok(w)
}
