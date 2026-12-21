use super::*;

pub(super) fn asset_tree(doc: &Value, scene: usize) -> Vec<(usize, Option<usize>, Rows)> {
    let nodes = doc.get("nodes").and_then(Value::as_array);
    let roots = doc
        .pointer(&format!("/scenes/{scene}/nodes"))
        .and_then(Value::as_array);
    let mut stack: Vec<(usize, Option<usize>)> = roots
        .into_iter()
        .flatten()
        .rev()
        .filter_map(Value::as_u64)
        .map(|n| (n as usize, None))
        .collect();
    let mut seen = BTreeSet::new();
    let mut out = Vec::new();
    while let Some((i, parent)) = stack.pop() {
        let Some(node) = nodes.and_then(|l| l.get(i)).filter(|_| seen.insert(i)) else {
            continue;
        };
        out.push((i, parent, trs::node_local(node)));
        stack.extend(
            node.get("children")
                .and_then(Value::as_array)
                .into_iter()
                .flatten()
                .rev()
                .filter_map(Value::as_u64)
                .map(|c| (c as usize, Some(i))),
        );
    }
    out
}

pub(super) fn pass_skins(
    plan: &mut Plan,
    file: &decoded::File,
    item: &str,
    tree: &[(usize, Option<usize>, Rows)],
    written: &BTreeMap<usize, usize>,
) -> Result<(), String> {
    let mut passed: BTreeMap<usize, usize> = BTreeMap::new();
    for (i, _, _) in tree {
        let Some(&node) = written.get(i).filter(|n| plan.nodes[**n].mesh.is_some()) else {
            continue;
        };
        let Some(s) = file
            .doc
            .pointer(&format!("/nodes/{i}/skin"))
            .and_then(Value::as_u64)
            .map(|s| s as usize)
        else {
            continue;
        };
        if let Some(k) = passed.get(&s) {
            plan.nodes[node].skin = Some(*k);
            continue;
        }
        let skin = file
            .doc
            .pointer(&format!("/skins/{s}"))
            .cloned()
            .unwrap_or(Value::Null);
        let joints: Option<Vec<usize>> =
            skin.get("joints").and_then(Value::as_array).and_then(|j| {
                j.iter()
                    .map(|j| j.as_u64().and_then(|j| written.get(&(j as usize)).copied()))
                    .collect()
            });
        let Some(joints) = joints else {
            plan.warn(
                item,
                format!("its skin {s} not written: a joint is outside the scene the item draws"),
            );
            continue;
        };
        let inverse = match skin.get("inverseBindMatrices").and_then(Value::as_u64) {
            Some(a) => Some(typed_of(file, a as usize, false)?.values),
            None => None,
        };
        let skeleton = skin
            .get("skeleton")
            .and_then(Value::as_u64)
            .and_then(|n| written.get(&(n as usize)).copied());
        let own = ["name", "extras"]
            .into_iter()
            .filter_map(|k| Some((k.to_string(), skin.get(k)?.clone())))
            .collect();
        plan.skins.push(SkinOut {
            joints,
            inverse,
            skeleton,
            own,
        });
        passed.insert(s, plan.skins.len() - 1);
        plan.nodes[node].skin = Some(plan.skins.len() - 1);
    }
    Ok(())
}
