use deep_canvas_scene3d::gltf::skinned::merged;

use super::*;

const SUM_SLACK: f64 = 2e-7;

pub(super) fn conform_influences(attributes: &mut BTreeMap<String, Typed>, plants: &Plants) {
    if plants.import_keeps_repeated_joint {
        return;
    }
    let sets: Vec<[String; 2]> = (0..)
        .map(|k| ["JOINTS", "WEIGHTS"].map(|name| format!("{name}_{k}")))
        .take_while(|set| set.iter().all(|name| attributes.contains_key(name)))
        .collect();
    let rows = attributes.get("JOINTS_0").map_or(0, Typed::rows);
    for v in 0..rows {
        let slots: Vec<(u32, f64)> = sets
            .iter()
            .flat_map(|[joints, weights]| {
                let read = |name: &String, c: usize| attributes[name].values[4 * v + c];
                (0..4).map(move |c| (read(joints, c) as u32, read(weights, c)))
            })
            .filter(|(_, w)| *w != 0.0)
            .collect();
        let mut held = merged(&slots);
        let sum = held
            .iter()
            .fold(0f32, |s, (_, w)| (f64::from(s) + w) as f32);
        let whole = (f64::from(sum) - 1.0).abs() <= SUM_SLACK * held.len() as f64;
        if whole && held.len() == slots.len() {
            continue;
        }
        if !whole {
            let total: f64 = held.iter().map(|(_, w)| w).sum();
            match total > 0.0 {
                true => held.iter_mut().for_each(|(_, w)| *w /= total),
                false => held = vec![(0, 1.0)],
            }
        }
        let mut held = held.into_iter();
        for [joints, weights] in &sets {
            let row: [(u32, f64); 4] = std::array::from_fn(|_| held.next().unwrap_or_default());
            if let Some(column) = attributes.get_mut(joints) {
                column.values[4 * v..][..4].copy_from_slice(&row.map(|(j, _)| f64::from(j)));
            }
            if let Some(column) = attributes.get_mut(weights) {
                column.values[4 * v..][..4].copy_from_slice(&row.map(|(_, w)| w));
                if !whole {
                    (column.component, column.normalized) = (FLOAT, false);
                }
            }
        }
    }
}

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

#[cfg(test)]
mod tests {
    use super::*;

    type TwoRows = [[u8; 4]; 2];

    fn skinned(sets: &[(TwoRows, TwoRows)]) -> BTreeMap<String, Typed> {
        let column = |rows: &TwoRows, over: f64| Typed {
            component: 5121,
            normalized: over > 1.0,
            width: 4,
            values: rows
                .iter()
                .flatten()
                .map(|x| f64::from(*x) / over)
                .collect(),
        };
        (sets.iter().enumerate())
            .flat_map(|(k, (joints, weights))| {
                [
                    (format!("JOINTS_{k}"), column(joints, 1.0)),
                    (format!("WEIGHTS_{k}"), column(weights, 255.0)),
                ]
            })
            .collect()
    }

    #[test]
    fn a_joint_named_twice_across_two_sets_is_written_once_and_other_vertices_keep_their_slots() {
        let mut held = skinned(&[
            (
                [[3, 1, 2, 4], [5, 0, 6, 0]],
                [[60, 50, 40, 35], [200, 0, 55, 0]],
            ),
            ([[1, 0, 0, 0], [0; 4]], [[70, 0, 0, 0], [0; 4]]),
        ]);
        conform_influences(&mut held, &Plants::default());
        let written = skinned(&[
            (
                [[3, 1, 2, 4], [5, 0, 6, 0]],
                [[60, 120, 40, 35], [200, 0, 55, 0]],
            ),
            ([[0; 4]; 2], [[0; 4]; 2]),
        ]);
        for (name, want) in &written {
            let got = &held[name];
            assert_eq!((got.component, got.normalized), (5121, want.normalized));
            let far = (got.values.iter().zip(&want.values)).any(|(a, b)| (a - b).abs() > 1e-12);
            assert!(!far, "{name}: {:?}", got.values);
        }
    }

    #[test]
    fn weights_that_miss_one_are_written_as_the_import_draws_them() {
        let mut held = skinned(&[([[1, 2, 3, 0], [4, 0, 0, 0]], [[85, 85, 84, 0], [0; 4]])]);
        conform_influences(&mut held, &Plants::default());
        let weights = &held["WEIGHTS_0"];
        assert_eq!((weights.component, weights.normalized), (FLOAT, false));
        let want = [
            85.0 / 254.0,
            85.0 / 254.0,
            84.0 / 254.0,
            0.0,
            1.0,
            0.0,
            0.0,
            0.0,
        ];
        let far = (weights.values.iter().zip(want)).any(|(a, b)| (a - b).abs() > 1e-12);
        assert!(!far, "{:?}", weights.values);
        assert_eq!(
            held["JOINTS_0"].values,
            [1.0, 2.0, 3.0, 0.0, 0.0, 0.0, 0.0, 0.0]
        );
    }
}
