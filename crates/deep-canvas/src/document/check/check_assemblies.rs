use super::*;

/// A constraint kind the design gives a module other than motion (#225: `follow_stream`, the
/// data module's) in a build that left that module out is refused with `module_missing` at
/// `constraints/<id>/kind`, naming the module.
pub(super) fn check_constraints(doc: &Value, sealed: &Sealed, issues: &mut Vec<Issue>) {
    let Some(entries) = member(doc, "constraints").and_then(Value::as_object) else {
        return;
    };
    for (key, entry) in entries {
        let Some(kind) = entry.get("kind").and_then(Value::as_str) else {
            continue;
        };
        let lacks = if kind == "spring_chain" {
            Some("reads a bake that no build makes yet".to_string())
        } else {
            registry::core_lists::constraint_owner(kind)
                .filter(|module| sealed.lacks(module))
                .map(|module| format!("is the {module} module's, which this build lacks"))
        };
        if let Some(lacks) = lacks {
            issues.push(Issue::error(
                "module_missing",
                key,
                format!("constraints/{key}/kind"),
                json!(kind),
                &format!("constraint kind `{kind}` {lacks}"),
            ));
        }
    }
}

const CONTROL_FIELDS: &[&str] = &[
    "kind",
    "class",
    "label",
    "role",
    "binds",
    "range",
    "default",
    "increment",
    "options",
    "keys",
    "handle",
    "verb",
    "targets",
    "variant",
    "enabled",
    "smoothing",
    "value_text",
    "announce",
    "gate",
    "stages",
    "rows",
    "focus",
    "on",
    "buttons",
    "drag",
    "spacing",
    "margin",
    "actions",
    "contexts",
    "context",
    "sticks",
    "look",
    "triggers",
    "bindings",
    "text",
    "pad",
    "scroll",
    "device",
    "fallback",
    "zones",
    "edge_clear",
    "orientation",
    "goto",
    "follow",
];

/// Every control carries a role, so a screen reader can say what it is (Rules every primitive
/// follows: Accessible; Control: `role`, an ARIA role). A control without one is refused, naming
/// the control and the field; the section and its keys are [`check_id_maps`]'s.
/// A control `kind` is an entry of the input module's `control@1` (#308), so a build whose set
/// holds the input module and that left it out refuses one with `module_missing`, naming it.
pub(super) fn check_controls(doc: &Value, sealed: &Sealed, issues: &mut Vec<Issue>) {
    let Some(entries) = member(doc, "controls").and_then(Value::as_object) else {
        return;
    };
    for (key, entry) in entries {
        let Some(fields) = entry.as_object() else {
            issues.push(Issue::error(
                "out_of_range",
                key,
                format!("controls/{key}"),
                entry.clone(),
                "not an object",
            ));
            continue;
        };
        for (field, v) in fields {
            if CONTROL_FIELDS.contains(&field.as_str()) {
                continue;
            }
            let path = format!("controls/{key}/{field}");
            let mut issue = Issue::error(
                "unknown_field",
                key,
                path,
                v.clone(),
                "not a field of a control",
            );
            issue.close =
                crate::document::close::close_names(field, CONTROL_FIELDS.iter().copied())
                    .into_iter()
                    .map(|n| json!({"name": n}))
                    .collect();
            issues.push(issue);
        }
        if let Some(kind) = fields.get("kind").and_then(Value::as_str) {
            if sealed.lacks("input") {
                issues.push(Issue::error(
                    "module_missing",
                    key,
                    format!("controls/{key}/kind"),
                    json!(kind),
                    &format!("control kind `{kind}` is the input module's, which this build lacks"),
                ));
            }
        }
        let what = match fields.get("role") {
            None => "required, and absent",
            Some(Value::String(role)) if !role.is_empty() => continue,
            Some(Value::String(_)) => "required, and empty",
            Some(_) => "not a string",
        };
        issues.push(Issue::error(
            "out_of_range",
            key,
            format!("controls/{key}/role"),
            fields.get("role").cloned().unwrap_or(Value::Null),
            what,
        ));
    }
}

/// A figure's card (Overlay: a figure's card is a fixed overlay set, #504): its fields, each text
/// line a template whose slots resolve, so every number the card shows is a value the document
/// computes, and its legend a list of `{tone, label, role}`.
pub(super) fn check_card(doc: &Value, issues: &mut Vec<Issue>) {
    let Some(card) = member(doc, "card") else {
        return;
    };
    let Some(fields) = card.as_object() else {
        issues.push(Issue::envelope(
            "out_of_range",
            "card".into(),
            card.clone(),
            "not an object",
        ));
        return;
    };
    for (field, v) in fields {
        let path = format!("card/{field}");
        if field == "legend" {
            let ok = v.as_array().is_some_and(|l| {
                l.iter().all(|e| {
                    e.as_object().is_some_and(|e| {
                        e.keys()
                            .all(|k| ["tone", "label", "role"].contains(&k.as_str()))
                    })
                })
            });
            if !ok {
                issues.push(Issue::envelope(
                    "out_of_range",
                    path,
                    v.clone(),
                    "not a list of {tone, label, role}",
                ));
            }
            continue;
        }
        if !crate::template::CARD_LINES.contains(&field.as_str()) {
            issues.push(Issue::envelope(
                "unknown_field",
                path,
                v.clone(),
                "not a field of a card",
            ));
            continue;
        }
        let Some(text) = v.as_str() else {
            issues.push(Issue::envelope(
                "out_of_range",
                path,
                v.clone(),
                "not a string",
            ));
            continue;
        };
        match crate::template::parts(text) {
            Err(_) => issues.push(Issue::envelope(
                "out_of_range",
                path,
                v.clone(),
                "a brace that opens no slot or closes none",
            )),
            Ok(parts) => {
                for part in parts {
                    if let crate::template::Part::Slot(slot, _) = part {
                        if crate::template::value(doc, slot).is_none() {
                            let what = "the slot's path names no value this build shows";
                            issues.push(Issue::envelope(
                                "ref_unresolved",
                                path.clone(),
                                json!(slot),
                                what,
                            ));
                        }
                    }
                }
            }
        }
    }
}

/// The deepest chain of assemblies (Assembly: it can never nest more than 4 deep).
pub(super) const ASSEMBLY_DEPTH: usize = 4;

/// #1217: `viewer_tools: {measure: bool}`, the tools a document offers its viewer (Selection).
pub(super) fn check_viewer_tools(doc: &Value, issues: &mut Vec<Issue>) {
    let Some(tools) = member(doc, "viewer_tools") else {
        return;
    };
    let Some(fields) = tools.as_object() else {
        let what = "not an object of viewer tools";
        issues.push(Issue::envelope(
            "out_of_range",
            "viewer_tools".into(),
            tools.clone(),
            what,
        ));
        return;
    };
    for (key, value) in fields {
        let (code, what) = match (key.as_str(), value.is_boolean()) {
            ("measure", true) => continue,
            ("measure", false) => ("out_of_range", "not true or false"),
            ("goto", _) => {
                check_goto(value, issues);
                continue;
            }
            _ => ("unknown_field", "not a viewer tool (measure, goto)"),
        };
        issues.push(Issue::envelope(
            code,
            format!("viewer_tools/{key}"),
            value.clone(),
            what,
        ));
    }
}

fn check_goto(goto: &Value, issues: &mut Vec<Issue>) {
    let mut refuse = |code: &'static str, path: String, value: &Value, what: &str| {
        issues.push(Issue::envelope(code, path, value.clone(), what));
    };
    let Some(fields) = goto.as_object() else {
        let what = "{places: labels | [place], max}";
        return refuse("out_of_range", "viewer_tools/goto".into(), goto, what);
    };
    let numbers = |v: &Value, n: usize| {
        v.as_array().is_some_and(|a| {
            a.len() == n && a.iter().all(|x| x.as_f64().is_some_and(f64::is_finite))
        })
    };
    for (key, value) in fields {
        let path = format!("viewer_tools/goto/{key}");
        match key.as_str() {
            "max" if value.as_u64().is_some_and(|m| (1..=255).contains(&m)) => {}
            "max" => refuse("out_of_range", path, value, "a count from 1 to 255"),
            "places" if value == "labels" => {}
            "places" => match value.as_array() {
                Some(rows) => {
                    for (i, row) in rows.iter().enumerate() {
                        let named = row.get("name").is_some_and(Value::is_string);
                        let point = row
                            .get("point")
                            .is_some_and(|p| numbers(p, 2) || numbers(p, 3));
                        let bounds = row.get("bounds").is_some_and(|b| {
                            numbers(b, 4)
                                || b.as_array().is_some_and(|c| {
                                    c.len() == 2 && c.iter().all(|c| numbers(c, 3))
                                })
                        });
                        let keys = row.as_object().is_some_and(|o| o.len() == 2);
                        if !(named && keys && point != bounds) {
                            let what = "{name, point: [x, y] | [x, y, z]} or {name, bounds: [x, y, w, h] | [[x, y, z], [x, y, z]]}";
                            refuse("out_of_range", format!("{path}/{i}"), row, what);
                        }
                    }
                }
                None => refuse("out_of_range", path, value, "labels, or a table of places"),
            },
            _ => refuse(
                "unknown_field",
                path,
                value,
                "not a field of goto (places, max)",
            ),
        }
    }
    if !fields.contains_key("places") {
        let path = "viewer_tools/goto/places".into();
        refuse(
            "out_of_range",
            path,
            &Value::Null,
            "labels, or a table of places",
        );
    }
}

/// Each assembly (Assembly, #504): its fields, its one parent another assembly with no cycle and
/// no chain deeper than four, a slide or a turn with an axis, a pivot and an ordered range, its
/// apart offset and its place in the take-apart. A `repeat` or a motion along a path isn't in
/// this build, so both are refused, named.
pub(super) fn check_assemblies(doc: &Value, issues: &mut Vec<Issue>) {
    let Some(entries) = member(doc, "assemblies").and_then(Value::as_object) else {
        return;
    };
    let items = member(doc, "items").and_then(Value::as_object);
    let parent_of = |id: &str| {
        entries
            .get(id)
            .and_then(|a| member(a, "parent"))
            .and_then(Value::as_str)
    };
    let vec3 = |v: &Value| {
        v.as_array()
            .is_some_and(|a| a.len() == 3 && a.iter().all(Value::is_number))
    };
    for (key, entry) in entries {
        let Some(fields) = entry.as_object() else {
            let path = format!("assemblies/{key}");
            issues.push(Issue::error(
                "out_of_range",
                key,
                path,
                entry.clone(),
                "not an object",
            ));
            continue;
        };
        if items.is_some_and(|i| i.contains_key(key)) {
            let what = "an item of the document has the same ID";
            issues.push(Issue::error(
                "out_of_range",
                key,
                format!("assemblies/{key}"),
                entry.clone(),
                what,
            ));
        }
        let mut bad = |code, field: &str, actual: Value, what: &str| {
            let path = format!("assemblies/{key}/{field}");
            issues.push(Issue::error(code, key, path, actual, what));
        };
        for field in fields.keys() {
            match field.as_str() {
                "parent" | "at" | "motion" | "value" | "apart" | "order" | "shown_at"
                | "certainty" => {}
                "repeat" => bad(
                    "out_of_range",
                    field,
                    fields[field].clone(),
                    "not in this build",
                ),
                _ => bad(
                    "unknown_field",
                    field,
                    fields[field].clone(),
                    "not a field of an assembly",
                ),
            }
        }
        match fields.get("parent") {
            None | Some(Value::Null) => {}
            Some(Value::String(p)) if entries.contains_key(p) => {
                // Up the chain from this assembly: back to it is a cycle, past four is too deep.
                let (mut at, mut depth) = (p.as_str(), 1);
                loop {
                    if at == key {
                        bad(
                            "cycle",
                            "parent",
                            json!(p),
                            "the parents lead back to the assembly",
                        );
                        break;
                    }
                    depth += 1;
                    if depth > ASSEMBLY_DEPTH {
                        bad("out_of_range", "parent", json!(p), "nests more than 4 deep");
                        break;
                    }
                    match parent_of(at) {
                        Some(next) if entries.contains_key(next) => at = next,
                        _ => break,
                    }
                }
            }
            Some(Value::String(p)) => bad(
                "ref_unresolved",
                "parent",
                json!(p),
                "names no assembly of the document",
            ),
            Some(other) => bad(
                "out_of_range",
                "parent",
                other.clone(),
                "not one assembly ID or null",
            ),
        }
        if fields.get("at").is_some_and(|a| !a.is_object()) {
            bad(
                "out_of_range",
                "at",
                fields["at"].clone(),
                "not a transform",
            );
        }
        if fields.get("value").is_some_and(|v| !v.is_number()) {
            bad(
                "out_of_range",
                "value",
                fields["value"].clone(),
                "not a number",
            );
        }
        if fields.get("apart").is_some_and(|v| !vec3(v)) {
            bad(
                "out_of_range",
                "apart",
                fields["apart"].clone(),
                "not three numbers, in m",
            );
        }
        if fields
            .get("order")
            .is_some_and(|v| !v.as_u64().is_some_and(|n| n <= u64::from(u16::MAX)))
        {
            bad(
                "out_of_range",
                "order",
                fields["order"].clone(),
                "not a u16",
            );
        }
        let Some(motion) = fields.get("motion") else {
            continue;
        };
        let Some(m) = motion.as_object() else {
            bad("out_of_range", "motion", motion.clone(), "not an object");
            continue;
        };
        for field in m.keys() {
            if !["kind", "axis", "pivot", "range", "path"].contains(&field.as_str()) {
                bad(
                    "unknown_field",
                    &format!("motion/{field}"),
                    m[field].clone(),
                    "not a field of a motion",
                );
            }
        }
        match m.get("kind").and_then(Value::as_str) {
            Some("slide" | "turn") => {}
            Some("path") => bad(
                "out_of_range",
                "motion/kind",
                json!("path"),
                "not in this build",
            ),
            _ => bad(
                "out_of_range",
                "motion/kind",
                m.get("kind").cloned().unwrap_or(Value::Null),
                "one of slide or turn",
            ),
        }
        let axis = m.get("axis");
        let zero = axis
            .and_then(Value::as_array)
            .is_some_and(|a| a.iter().all(|x| x.as_f64() == Some(0.0)));
        if !axis.is_some_and(vec3) || zero {
            bad(
                "out_of_range",
                "motion/axis",
                axis.cloned().unwrap_or(Value::Null),
                "three numbers, not all zero",
            );
        }
        if m.get("pivot").is_some_and(|p| !vec3(p)) {
            bad(
                "out_of_range",
                "motion/pivot",
                m["pivot"].clone(),
                "not three numbers, in m",
            );
        }
        if let Some(range) = m.get("range") {
            let ends = range
                .as_array()
                .filter(|r| r.len() == 2)
                .and_then(|r| Some((r[0].as_f64()?, r[1].as_f64()?)));
            if !ends.is_some_and(|(lo, hi)| lo <= hi) {
                bad(
                    "out_of_range",
                    "motion/range",
                    range.clone(),
                    "not [min, max] with min ≤ max",
                );
            }
        }
    }
}

/// Each time remap (Time remap): its target a recipe instance the check expanded, a placement or
/// the document, and its map `reverse`, a preset or a channel of keys, whose fields the motion
/// module reads. A reverse over anything but a placement runs over the document's span.
pub(super) fn check_time_remaps(doc: &Value, expansions: &[Expansion], issues: &mut Vec<Issue>) {
    let Some(entries) = member(doc, "time_remaps").and_then(Value::as_object) else {
        return;
    };
    let span = member(doc, "transport").and_then(|t| member(t, "span"));
    let placements = member(doc, "placements").and_then(Value::as_object);
    for (key, entry) in entries {
        let Some(fields) = entry.as_object() else {
            issues.push(Issue::error(
                "out_of_range",
                key,
                format!("time_remaps/{key}"),
                entry.clone(),
                "not an object",
            ));
            continue;
        };
        let mut bad = |code, field: &str, what: &str| {
            let actual = fields.get(field).cloned().unwrap_or(Value::Null);
            let path = format!("time_remaps/{key}/{field}");
            issues.push(Issue::error(code, key, path, actual, what));
        };
        for field in fields.keys() {
            if !["target", "map", "clamp"].contains(&field.as_str()) {
                bad("unknown_field", field, "not a field of a time remap");
            }
        }
        let target = fields.get("target").and_then(Value::as_str);
        let placed = target.is_some_and(|t| placements.is_some_and(|p| p.contains_key(t)));
        let instance = target.is_some_and(|t| expansions.iter().any(|e| e.instance == t));
        if let Some(rate) = fields.get("map").and_then(|m| m.get("logic")) {
            let slowed = placed || instance || target.is_some_and(|t| slows(doc, t));
            if !slowed {
                bad(
                    "ref_unresolved",
                    "target",
                    "a logic map's target is a placement, a recipe instance, a world or a particles item",
                );
            }
            if !rate_array(doc, rate.get("rate")) {
                bad(
                    "bad_array",
                    "map",
                    "a logic map's rate is a logic item's f64 array of count 1",
                );
            }
            continue;
        }
        let known = instance || target == Some("document");
        if !known && !placed {
            bad(
                "ref_unresolved",
                "target",
                "names no recipe instance or placement of the document",
            );
        }
        let map = fields.get("map");
        if !map.is_some_and(|m| m.as_str() == Some("reverse") || m.is_object()) {
            bad(
                "out_of_range",
                "map",
                "a time remap's map is `reverse`, a preset or a channel of keys",
            );
        }
        let reverses = map.and_then(Value::as_str) == Some("reverse");
        if reverses && !placed && span.is_none_or(|s| s == "auto" || s == "open") {
            bad(
                "out_of_range",
                "map",
                "a reverse map runs over the document's span, which it doesn't give",
            );
        }
    }
}

fn slows(doc: &Value, target: &str) -> bool {
    let world = member(doc, "worlds").is_some_and(|w| w.get(target).is_some());
    let kind = member(doc, "items")
        .and_then(|i| i.get(target))
        .and_then(|i| i.get("kind"));
    world || kind.and_then(Value::as_str) == Some("particles@1")
}

fn rate_array(doc: &Value, rate: Option<&Value>) -> bool {
    let Some((logic, name)) = rate.and_then(Value::as_str).and_then(|r| r.split_once('.')) else {
        return false;
    };
    let item = member(doc, "items").and_then(|i| i.get(logic));
    let write = item
        .filter(|i| i.get("kind").and_then(Value::as_str) == Some("logic@1"))
        .and_then(|i| i.pointer(&format!("/params/writes/{name}")));
    write.is_some_and(|w| {
        w.get("type").and_then(Value::as_str) == Some("f64")
            && w.get("count").map_or(Some(1), Value::as_u64) == Some(1)
    })
}

/// The entries of `channels` or `bound_values`; the section and its keys are [`check_id_maps`]'s.
pub(super) fn check_targets(
    doc: &Value,
    section: &str,
    with_source: bool,
    kinds: &crate::kinds::Registry,
    sealed: &Sealed,
    issues: &mut Vec<Issue>,
) {
    let Some(entries) = member(doc, section).and_then(Value::as_object) else {
        return;
    };
    // A channel has the fields of Channel and key, whose values the motion module reads; a bound
    // value has the fields of Bound value; nothing else.
    let allowed: &[&str] = if with_source {
        BOUND_VALUE_FIELDS
    } else {
        CHANNEL_FIELDS
    };
    for (key, entry) in entries {
        let Some(fields) = entry.as_object() else {
            issues.push(Issue::error(
                "out_of_range",
                key,
                format!("{section}/{key}"),
                entry.clone(),
                "not an object",
            ));
            continue;
        };
        for (field, value) in fields {
            if !allowed.contains(&field.as_str()) {
                issues.push(Issue::error(
                    "unknown_field",
                    key,
                    format!("{section}/{key}/{field}"),
                    value.clone(),
                    &format!("not a field of a {section} entry"),
                ));
            }
        }
        let target_path = format!("{section}/{key}/target");
        match member(entry, "target") {
            // #504: a take-apart's target: the share of each target assembly's `apart` its
            // follow's stagger writes (Assembly: "timed by the follow's stagger"). #508: with no
            // stagger, every assembly at once.
            Some(Value::String(text))
                if text == "assemblies/apart" && entry.pointer("/follow").is_some() => {}
            Some(Value::String(text)) => match Path::parse(text) {
                Ok(path) => {
                    if let Err(what) = resolve(doc, &path, kinds) {
                        issues.push(Issue::error(
                            "ref_unresolved",
                            key,
                            target_path,
                            json!(text),
                            &what,
                        ));
                    } else if moves_a_dither(doc, &path) {
                        // Paint: dither fill: it can never vary with time or frame.
                        issues.push(Issue::error(
                            "out_of_range",
                            key,
                            target_path,
                            json!(text),
                            "a dither fill never varies with time, so nothing drives it",
                        ));
                    } else if let Some((module, missing)) =
                        left_out_param(doc, &path, kinds, sealed)
                    {
                        // A channel or bound value drives the param, so the document uses the
                        // feature its evaluator reads, as a written value would.
                        issues.push(Issue::error(
                            "module_missing",
                            key,
                            target_path,
                            json!(text),
                            &lacks(&path.fields()[1], module, &missing),
                        ));
                    }
                }
                Err(r) => {
                    let code = if r.code == "bad_id" {
                        "bad_id"
                    } else {
                        "bad_path"
                    };
                    issues.push(Issue::error(code, key, target_path, json!(text), &r.what));
                }
            },
            other => issues.push(Issue::error(
                "out_of_range",
                key,
                target_path,
                other.cloned().unwrap_or(Value::Null),
                "not a path",
            )),
        }
        if let Some(stale_after) = member(entry, "stale_after") {
            if let Err(what) = duration(doc, stale_after) {
                issues.push(Issue::error(
                    "bad_time",
                    key,
                    format!("{section}/{key}/stale_after"),
                    stale_after.clone(),
                    &what,
                ));
            }
        }
        if with_source {
            let source_path = format!("{section}/{key}/source");
            let refused = match member(entry, "source") {
                Some(Value::String(text)) => Handle::parse_source(text)
                    .err()
                    .map(|r| Issue::error("bad_handle", key, source_path, json!(text), &r.what)),
                other => Some(Issue::error(
                    "out_of_range",
                    key,
                    source_path,
                    other.cloned().unwrap_or(Value::Null),
                    "not a handle",
                )),
            };
            if let Some(mut issue) = refused {
                // The source is what the number on screen rests on, so its issue also names the
                // item, or the mark set's row, the value fills (picking's `<id>#<key>`).
                if let Some(path) = member(entry, "target")
                    .and_then(Value::as_str)
                    .and_then(|t| Path::parse(t).ok())
                    .filter(|p| p.section() == Section::Items)
                {
                    issue.ids.push(match path.sub() {
                        Some(sub) => format!("{}#{sub}", path.id().as_str()),
                        None => path.id().as_str().to_string(),
                    });
                }
                issues.push(issue);
            }
        }
    }
}

/// A channel's fields (Channel and key).
pub(super) const CHANNEL_FIELDS: &[&str] = &[
    "target",
    "type",
    "space",
    "mode",
    "keys",
    "extrapolate",
    "modifiers",
    "range",
    "morph",
    // Follow: a `mode: follow` channel's source, model, outputs and stagger.
    "follow",
    "exaggerate", // #1183: a measured length mapped at another ratio than its `shown_at`.
];
