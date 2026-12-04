use std::collections::BTreeMap;

use deep_canvas_scene3d::look::Look3;
use serde_json::Value;

use crate::look_ops::Finish;
use crate::regions::{Key, Named};

pub(super) fn finishes(
    call: &Value,
    look_json: &Value,
    look: &Look3,
    named: &BTreeMap<String, Named>,
) -> Result<BTreeMap<Key, Finish>, Value> {
    let manifests = crate::op_transition::manifests(call)?;
    let of = |json: &Value, look: &Look3| {
        let roles = look
            .roles
            .iter()
            .map(|(k, c)| (k.clone(), c.map(|v| f64::from(v) / 255.0)))
            .collect();
        crate::look_ops::of(json, &manifests, &roles)
    };
    let mut f = BTreeMap::from([(None, of(look_json, look)?)]);
    for (name, n) in named {
        f.insert(Some(name.clone()), of(&n.json, &n.look)?);
    }
    Ok(f)
}
