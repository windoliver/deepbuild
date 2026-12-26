use std::collections::BTreeSet;

use serde_json::Value;

use super::accessor_in;

pub type Issue = (&'static str, String);

const FLOAT: u64 = 5126;
const NORMALIZED_INTS: [u64; 4] = [5120, 5121, 5122, 5123];
const QUATERNION_SLACK: f64 = 0.00769;

struct Format<'a> {
    kind: &'a str,
    component: u64,
    normalized: bool,
}

fn format_of(a: &Value) -> Format<'_> {
    Format {
        kind: a.get("type").and_then(Value::as_str).unwrap_or(""),
        component: a.get("componentType").and_then(Value::as_u64).unwrap_or(0),
        normalized: a.get("normalized").and_then(Value::as_bool) == Some(true),
    }
}

fn float_of(f: &Format, kind: &str) -> bool {
    f.kind == kind && f.component == FLOAT && !f.normalized
}

fn output_allowed(path: &str, f: &Format) -> Option<bool> {
    let normalized_int = f.normalized && NORMALIZED_INTS.contains(&f.component);
    Some(match path {
        "translation" | "scale" => float_of(f, "VEC3"),
        "rotation" => float_of(f, "VEC4") || (f.kind == "VEC4" && normalized_int),
        "weights" => float_of(f, "SCALAR") || (f.kind == "SCALAR" && normalized_int),
        _ => return None,
    })
}

fn list<'a>(v: &'a Value, k: &str) -> Option<&'a Vec<Value>> {
    v.get(k).and_then(Value::as_array)
}

fn index(v: &Value, k: &str) -> Option<usize> {
    v.get(k).and_then(Value::as_u64).map(|i| i as usize)
}

struct Check {
    accessor: usize,
    kind: Data,
    at: String,
}

enum Data {
    Input,
    Quaternion { cubic: bool },
    InverseBind,
}

struct Tree<'a> {
    nodes: &'a [Value],
    parent: Vec<Option<usize>>,
}

impl Tree<'_> {
    fn chain(&self, n: usize) -> Vec<usize> {
        let mut out = vec![n];
        let mut at = self.parent[n];
        while let Some(p) = at.filter(|p| !out.contains(p)) {
            out.push(p);
            at = self.parent[p];
        }
        out
    }

    fn scenes_of(&self, doc: &Value, n: usize) -> BTreeSet<usize> {
        let root = *self.chain(n).last().unwrap_or(&n);
        list(doc, "scenes")
            .into_iter()
            .flatten()
            .enumerate()
            .filter(|(_, s)| {
                list(s, "nodes")
                    .into_iter()
                    .flatten()
                    .any(|r| r.as_u64() == Some(root as u64))
            })
            .map(|(i, _)| i)
            .collect()
    }
}

pub fn errors(doc: &Value, bin: &[u8], ext: &[Option<Vec<u8>>]) -> Vec<Issue> {
    let mut out = Vec::new();
    let accessors = list(doc, "accessors").map_or(&[][..], Vec::as_slice);
    let nodes = list(doc, "nodes").map_or(&[][..], Vec::as_slice);
    let mut parent = vec![None; nodes.len()];
    for (p, n) in nodes.iter().enumerate() {
        for c in list(n, "children")
            .into_iter()
            .flatten()
            .filter_map(Value::as_u64)
        {
            if let Some(slot) = parent.get_mut(c as usize) {
                slot.get_or_insert(p);
            }
        }
    }
    let tree = Tree { nodes, parent };
    let mut checks = Vec::new();
    structure(doc, &mut out);
    animations(doc, accessors, &tree, &mut out, &mut checks);
    let roots = skins(doc, accessors, &tree, &mut out, &mut checks);
    for (i, n) in nodes.iter().enumerate() {
        let Some(root) = index(n, "skin").and_then(|s| roots.get(s)?.as_ref()) else {
            continue;
        };
        let top = root.iter().find(|r| tree.parent[**r].is_none());
        if let Some(top) = top {
            let held = tree.scenes_of(doc, *top);
            if !tree.scenes_of(doc, i).is_subset(&held) {
                out.push(("NODE_SKIN_NO_SCENE", format!("/nodes/{i}")));
            }
        }
    }
    morph_targets(doc, accessors, &mut out);
    if super::planted("targets_count_strict") {
        out.extend(warnings(doc));
    }
    if super::planted("unequal_targets_admitted") {
        out.retain(|(code, _)| *code != "MESH_PRIMITIVES_UNEQUAL_TARGETS_COUNT");
    }
    buffer_view_uses(doc, accessors, &mut out);
    data(doc, bin, ext, accessors, checks, &mut out);
    out
}

fn escaped(name: &str) -> String {
    name.replace('~', "~0").replace('/', "~1")
}

fn morph_targets(doc: &Value, accessors: &[Value], out: &mut Vec<Issue>) {
    for (m, mesh) in list(doc, "meshes").into_iter().flatten().enumerate() {
        let mut first: Option<usize> = None;
        for (p, prim) in list(mesh, "primitives").into_iter().flatten().enumerate() {
            let here = format!("/meshes/{m}/primitives/{p}");
            let Some(targets) = list(prim, "targets") else {
                continue;
            };
            match first {
                None => first = Some(targets.len()),
                Some(n) if n != targets.len() => out.push((
                    "MESH_PRIMITIVES_UNEQUAL_TARGETS_COUNT",
                    format!("{here}/targets"),
                )),
                Some(_) => {}
            }
            let base = prim.get("attributes").and_then(Value::as_object);
            for (k, target) in targets.iter().enumerate() {
                for (name, a) in target.as_object().into_iter().flatten() {
                    let at = format!("{here}/targets/{k}/{}", escaped(name));
                    let Some(own) = base.and_then(|b| b.get(name)) else {
                        out.push(("MESH_PRIMITIVE_MORPH_TARGET_NO_BASE_ACCESSOR", at));
                        continue;
                    };
                    let Some(acc) = a.as_u64().and_then(|i| accessors.get(i as usize)) else {
                        out.push(("UNRESOLVED_REFERENCE", at));
                        continue;
                    };
                    let bounded = acc.get("min").is_some() && acc.get("max").is_some();
                    if name == "POSITION" && !bounded {
                        out.push((
                            "MESH_PRIMITIVE_POSITION_ACCESSOR_WITHOUT_BOUNDS",
                            at.clone(),
                        ));
                    }
                    let own = own.as_u64().and_then(|i| accessors.get(i as usize));
                    let count = |a: &Value| index(a, "count");
                    if own.is_some_and(|b| count(b) != count(acc)) {
                        out.push(("MESH_PRIMITIVE_MORPH_TARGET_INVALID_ATTRIBUTE_COUNT", at));
                    }
                }
            }
        }
        if let (Some(w), Some(n)) = (list(mesh, "weights"), first) {
            if w.len() != n {
                out.push(("MESH_INVALID_WEIGHTS_COUNT", format!("/meshes/{m}/weights")));
            }
        }
    }
}

const VERTEX_BUFFER: u64 = 34962;
const INDEX_BUFFER: u64 = 34963;

fn buffer_view_uses(doc: &Value, accessors: &[Value], out: &mut Vec<Issue>) {
    let views = list(doc, "bufferViews").map_or(&[][..], Vec::as_slice);
    let declared: Vec<Option<u64>> = views
        .iter()
        .map(|v| v.get("target").and_then(Value::as_u64))
        .collect();
    let mut seen = |a: Option<&Value>, usage: u64, at: String| {
        let view = a
            .and_then(Value::as_u64)
            .and_then(|i| accessors.get(i as usize))
            .and_then(|acc| index(acc, "bufferView"));
        if view
            .and_then(|v| declared.get(v).copied().flatten())
            .is_some_and(|held| held != usage)
        {
            out.push(("BUFFER_VIEW_TARGET_OVERRIDE", at));
        }
    };
    for (m, mesh) in list(doc, "meshes").into_iter().flatten().enumerate() {
        for (p, prim) in list(mesh, "primitives").into_iter().flatten().enumerate() {
            let here = format!("/meshes/{m}/primitives/{p}");
            let attributes = prim.get("attributes").and_then(Value::as_object);
            for (name, a) in attributes.into_iter().flatten() {
                seen(
                    Some(a),
                    VERTEX_BUFFER,
                    format!("{here}/attributes/{}", escaped(name)),
                );
            }
            seen(prim.get("indices"), INDEX_BUFFER, format!("{here}/indices"));
            for (k, target) in list(prim, "targets").into_iter().flatten().enumerate() {
                for (name, a) in target.as_object().into_iter().flatten() {
                    let at = format!("{here}/targets/{k}/{}", escaped(name));
                    seen(Some(a), VERTEX_BUFFER, at);
                }
            }
        }
    }
}

pub fn warnings(doc: &Value) -> Vec<Issue> {
    let mut errors = Vec::new();
    morph_targets(doc, &[], &mut errors);
    let mut out = Vec::new();
    for (m, mesh) in list(doc, "meshes").into_iter().flatten().enumerate() {
        let prims = list(mesh, "primitives").map_or(&[][..], Vec::as_slice);
        let count = |p: &Value| list(p, "targets").map_or(0, Vec::len);
        let Some(reference) = prims.first().map(count) else {
            continue;
        };
        if prims.iter().all(|p| list(p, "targets").is_none()) {
            continue;
        }
        for (p, prim) in prims.iter().enumerate().skip(1) {
            if count(prim) == reference {
                continue;
            }
            let at = match list(prim, "targets") {
                Some(_) => format!("/meshes/{m}/primitives/{p}/targets"),
                None => format!("/meshes/{m}/primitives/{p}"),
            };
            let issue = ("MESH_PRIMITIVES_UNEQUAL_TARGETS_COUNT", at);
            if !errors.contains(&issue) {
                out.push(issue);
            }
        }
        let weights = ("MESH_INVALID_WEIGHTS_COUNT", format!("/meshes/{m}/weights"));
        if list(mesh, "weights").is_some_and(|w| w.len() != reference) && !errors.contains(&weights)
        {
            out.push(weights);
        }
    }
    out
}

fn structure(doc: &Value, out: &mut Vec<Issue>) {
    if list(doc, "animations").is_some_and(Vec::is_empty) {
        out.push(("EMPTY_ENTITY", "/animations".into()));
    }
    for (a, anim) in list(doc, "animations").into_iter().flatten().enumerate() {
        let here = format!("/animations/{a}");
        for (k, each) in [
            (
                "channels",
                channel_structure as fn(&Value, &str, &mut Vec<Issue>),
            ),
            ("samplers", sampler_structure),
        ] {
            match list(anim, k) {
                None => out.push(("UNDEFINED_PROPERTY", here.clone())),
                Some(l) if l.is_empty() => out.push(("EMPTY_ENTITY", format!("{here}/{k}"))),
                Some(l) => {
                    for (i, v) in l.iter().enumerate() {
                        each(v, &format!("{here}/{k}/{i}"), out);
                    }
                }
            }
        }
    }
    if list(doc, "skins").is_some_and(Vec::is_empty) {
        out.push(("EMPTY_ENTITY", "/skins".into()));
    }
    for (s, skin) in list(doc, "skins").into_iter().flatten().enumerate() {
        match list(skin, "joints") {
            None => out.push(("UNDEFINED_PROPERTY", format!("/skins/{s}"))),
            Some(j) if j.is_empty() => out.push(("EMPTY_ENTITY", format!("/skins/{s}/joints"))),
            Some(_) => {}
        }
    }
}

fn channel_structure(c: &Value, here: &str, out: &mut Vec<Issue>) {
    if c.get("sampler").is_none() {
        out.push(("UNDEFINED_PROPERTY", here.to_string()));
    }
    match c.get("target") {
        None => out.push(("UNDEFINED_PROPERTY", here.to_string())),
        Some(t) if t.get("path").is_none() => {
            out.push(("UNDEFINED_PROPERTY", format!("{here}/target")))
        }
        Some(_) => {}
    }
}

fn sampler_structure(s: &Value, here: &str, out: &mut Vec<Issue>) {
    for k in ["input", "output"] {
        if s.get(k).is_none() {
            out.push(("UNDEFINED_PROPERTY", here.to_string()));
        }
    }
}

fn strided(doc: &Value, a: &Value) -> bool {
    index(a, "bufferView")
        .and_then(|v| doc.pointer(&format!("/bufferViews/{v}")))
        .is_some_and(|v| v.get("byteStride").is_some())
}

fn animations(
    doc: &Value,
    accessors: &[Value],
    tree: &Tree,
    out: &mut Vec<Issue>,
    checks: &mut Vec<Check>,
) {
    for (a, anim) in list(doc, "animations").into_iter().flatten().enumerate() {
        let (Some(channels), Some(samplers)) = (list(anim, "channels"), list(anim, "samplers"))
        else {
            continue;
        };
        for (k, s) in samplers.iter().enumerate() {
            let here = format!("/animations/{a}/samplers/{k}");
            let cubic = s.get("interpolation").and_then(Value::as_str) == Some("CUBICSPLINE");
            if let Some(i) = index(s, "input") {
                match accessors.get(i) {
                    None => out.push(("UNRESOLVED_REFERENCE", format!("{here}/input"))),
                    Some(acc) => {
                        if strided(doc, acc) {
                            out.push((
                                "ANIMATION_SAMPLER_ACCESSOR_WITH_BYTESTRIDE",
                                format!("{here}/input"),
                            ));
                        }
                        match float_of(&format_of(acc), "SCALAR") {
                            false => out.push((
                                "ANIMATION_SAMPLER_INPUT_ACCESSOR_INVALID_FORMAT",
                                format!("{here}/input"),
                            )),
                            true => checks.push(Check {
                                accessor: i,
                                kind: Data::Input,
                                at: format!("{here}/input"),
                            }),
                        }
                        if acc.get("min").is_none() || acc.get("max").is_none() {
                            out.push((
                                "ANIMATION_SAMPLER_INPUT_ACCESSOR_WITHOUT_BOUNDS",
                                format!("{here}/input"),
                            ));
                        }
                        let count = index(acc, "count").unwrap_or(0);
                        if cubic && count < 2 {
                            out.push((
                                "ANIMATION_SAMPLER_INPUT_ACCESSOR_TOO_FEW_ELEMENTS",
                                format!("{here}/input"),
                            ));
                        }
                    }
                }
            }
            if let Some(o) = index(s, "output") {
                match accessors.get(o) {
                    None => out.push(("UNRESOLVED_REFERENCE", format!("{here}/output"))),
                    Some(acc) if strided(doc, acc) => out.push((
                        "ANIMATION_SAMPLER_ACCESSOR_WITH_BYTESTRIDE",
                        format!("{here}/output"),
                    )),
                    Some(_) => {}
                }
            }
        }
        for (c, ch) in channels.iter().enumerate() {
            let here = format!("/animations/{a}/channels/{c}");
            let target = ch.get("target");
            let path = target.and_then(|t| t.get("path")).and_then(Value::as_str);
            let node_i = target.and_then(|t| index(t, "node"));
            let node = node_i.and_then(|n| tree.nodes.get(n));
            if node_i.is_some() && node.is_none() {
                out.push(("UNRESOLVED_REFERENCE", format!("{here}/target/node")));
            }
            let morphs = |n: &Value| -> Option<usize> {
                let mesh = doc.pointer(&format!("/meshes/{}", index(n, "mesh")?))?;
                Some(super::morph::count(mesh)).filter(|c| *c > 0)
            };
            if let Some(n) = node {
                match path {
                    Some("translation" | "rotation" | "scale") if n.get("matrix").is_some() => out
                        .push((
                            "ANIMATION_CHANNEL_TARGET_NODE_MATRIX",
                            format!("{here}/target"),
                        )),
                    Some("weights") if morphs(n).is_none() => out.push((
                        "ANIMATION_CHANNEL_TARGET_NODE_WEIGHTS_NO_MORPHS",
                        format!("{here}/target"),
                    )),
                    _ => {}
                }
            }
            if let Some(s) = index(ch, "sampler") {
                match samplers.get(s) {
                    None => out.push(("UNRESOLVED_REFERENCE", format!("{here}/sampler"))),
                    Some(sampler) => {
                        let output =
                            index(sampler, "output").and_then(|o| Some((o, accessors.get(o)?)));
                        if let (Some(path), Some((o, acc))) =
                            (path.filter(|_| target.is_some()), output)
                        {
                            let f = format_of(acc);
                            if path == "rotation" && f.kind == "VEC4" {
                                let cubic = sampler.get("interpolation").and_then(Value::as_str)
                                    == Some("CUBICSPLINE");
                                checks.push(Check {
                                    accessor: o,
                                    kind: Data::Quaternion { cubic },
                                    at: format!("{here}/sampler"),
                                });
                            }
                            if output_allowed(path, &f) == Some(false) {
                                out.push((
                                    "ANIMATION_SAMPLER_OUTPUT_ACCESSOR_INVALID_FORMAT",
                                    format!("{here}/sampler"),
                                ));
                            }
                            let input = index(sampler, "input").and_then(|i| accessors.get(i));
                            let cubic = sampler.get("interpolation").and_then(Value::as_str)
                                == Some("CUBICSPLINE");
                            if let Some(input) = input {
                                let mut want = index(input, "count").unwrap_or(0);
                                if cubic {
                                    want *= 3;
                                }
                                match path {
                                    "weights" => want *= node.and_then(morphs).unwrap_or(0),
                                    "translation" | "rotation" | "scale" => {}
                                    _ => want = 0,
                                }
                                let held = index(acc, "count").unwrap_or(0);
                                if want != 0 && want != held {
                                    out.push((
                                        "ANIMATION_SAMPLER_OUTPUT_ACCESSOR_INVALID_COUNT",
                                        format!("{here}/sampler"),
                                    ));
                                }
                            }
                        }
                    }
                }
            }
            if let (Some(n), Some(_)) = (node_i, target) {
                for later in channels.iter().skip(c + 1) {
                    let t = later.get("target");
                    let same_node = t.and_then(|t| index(t, "node")) == Some(n);
                    let same_path = t.and_then(|t| t.get("path")).and_then(Value::as_str) == path;
                    if same_node && same_path {
                        out.push(("ANIMATION_DUPLICATE_TARGETS", format!("{here}/target")));
                    }
                }
            }
        }
    }
}

fn skins(
    doc: &Value,
    accessors: &[Value],
    tree: &Tree,
    out: &mut Vec<Issue>,
    checks: &mut Vec<Check>,
) -> Vec<Option<BTreeSet<usize>>> {
    let mut roots = Vec::new();
    for (s, skin) in list(doc, "skins").into_iter().flatten().enumerate() {
        let here = format!("/skins/{s}");
        let joints = list(skin, "joints");
        let mut common: Option<BTreeSet<usize>> = None;
        for (k, j) in joints.into_iter().flatten().enumerate() {
            let Some(j) = j
                .as_u64()
                .map(|j| j as usize)
                .filter(|j| *j < tree.nodes.len())
            else {
                out.push(("UNRESOLVED_REFERENCE", format!("{here}/joints/{k}")));
                continue;
            };
            let chain: BTreeSet<usize> = tree.chain(j).into_iter().collect();
            common = Some(match common {
                None => chain,
                Some(c) => c.intersection(&chain).copied().collect(),
            });
        }
        if joints.is_some_and(|j| !j.is_empty()) && common.as_ref().is_none_or(BTreeSet::is_empty) {
            out.push(("SKIN_NO_COMMON_ROOT", format!("{here}/joints")));
        }
        if let Some(i) = index(skin, "inverseBindMatrices") {
            let at = format!("{here}/inverseBindMatrices");
            match accessors.get(i) {
                None => out.push(("UNRESOLVED_REFERENCE", at)),
                Some(acc) => {
                    if strided(doc, acc) {
                        out.push(("SKIN_IBM_ACCESSOR_WITH_BYTESTRIDE", at.clone()));
                    }
                    match float_of(&format_of(acc), "MAT4") {
                        false => out.push(("SKIN_IBM_INVALID_FORMAT", at.clone())),
                        true => checks.push(Check {
                            accessor: i,
                            kind: Data::InverseBind,
                            at: at.clone(),
                        }),
                    }
                    let held = index(acc, "count").unwrap_or(0);
                    if joints.is_some_and(|j| held < j.len()) {
                        out.push(("INVALID_IBM_ACCESSOR_COUNT", at));
                    }
                }
            }
        }
        if let Some(k) = index(skin, "skeleton") {
            let at = format!("{here}/skeleton");
            match tree.nodes.get(k) {
                None => out.push(("UNRESOLVED_REFERENCE", at)),
                Some(_) if !common.as_ref().is_some_and(|c| c.contains(&k)) => {
                    out.push(("SKIN_SKELETON_INVALID", at))
                }
                Some(_) => {}
            }
        }
        roots.push(common);
    }
    roots
}

fn data(
    doc: &Value,
    bin: &[u8],
    ext: &[Option<Vec<u8>>],
    accessors: &[Value],
    mut checks: Vec<Check>,
    out: &mut Vec<Issue>,
) {
    checks.sort_by_key(|c| c.accessor);
    let mut found: Vec<(usize, usize, Issue)> = Vec::new();
    for check in checks {
        let Some(acc) = accessors.get(check.accessor) else {
            continue;
        };
        if acc.get("bufferView").is_none() {
            continue;
        }
        let width = match check.kind {
            Data::Input => 1,
            Data::Quaternion { .. } => 4,
            Data::InverseBind => 16,
        };
        let Ok(rows) = accessor_in(doc, bin, ext, check.accessor, width) else {
            continue;
        };
        match check.kind {
            Data::Input => {
                let mut last = 0.0;
                for (e, r) in rows.iter().enumerate() {
                    let v = r[0];
                    if v < 0.0 {
                        found.push((
                            check.accessor,
                            e,
                            ("ACCESSOR_ANIMATION_INPUT_NEGATIVE", check.at.clone()),
                        ));
                        continue;
                    }
                    if e != 0 && v <= last {
                        found.push((
                            check.accessor,
                            e,
                            ("ACCESSOR_ANIMATION_INPUT_NON_INCREASING", check.at.clone()),
                        ));
                    }
                    last = v;
                }
            }
            Data::Quaternion { cubic } => {
                for (e, q) in rows.iter().enumerate() {
                    if cubic && e % 3 != 1 {
                        continue;
                    }
                    let len = deep_canvas::ops::sqrt(q.iter().map(|x| x * x).sum());
                    if (len - 1.0).abs() > QUATERNION_SLACK {
                        found.push((
                            check.accessor,
                            e,
                            (
                                "ACCESSOR_ANIMATION_SAMPLER_OUTPUT_NON_NORMALIZED_QUATERNION",
                                check.at.clone(),
                            ),
                        ));
                    }
                }
            }
            Data::InverseBind => {
                for (e, m) in rows.iter().enumerate() {
                    for (k, want) in [(3, 0.0), (7, 0.0), (11, 0.0), (15, 1.0)] {
                        if m[k] != want {
                            found.push((
                                check.accessor,
                                e,
                                ("ACCESSOR_INVALID_IBM", check.at.clone()),
                            ));
                        }
                    }
                }
            }
        }
    }
    found.sort_by_key(|(a, e, _)| (*a, *e));
    out.extend(found.into_iter().map(|(_, _, issue)| issue));
}
