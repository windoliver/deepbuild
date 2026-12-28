use deep_canvas::document::{Issue, Pack};
use deep_canvas::registry::lists::{entry_digest, SealedEntry};
use deep_canvas::registry::Sealed;
use deep_canvas_graph::layouts::{self, KIT_SEED, REGISTRY};
use deep_canvas_graph::{algo_name, read_graph, write_memory};
use deep_canvas_sandbox::rewrite::hash;
use serde_json::{json, Map, Value};

use super::Host;

const ROWS: [(&str, &str); 3] = [("node", "i64"), ("x", "f64"), ("y", "f64")];

pub(super) fn written(doc: &Value, graph: &str) -> Option<String> {
    let prefix = format!("items/{graph}/params/");
    let targets = ["drivers", "channels"].into_iter().flat_map(|section| {
        let named = doc[section].as_object().into_iter().flat_map(Map::values);
        named.chain(doc[section].as_array().into_iter().flatten())
    });
    targets
        .filter_map(|writer| writer["target"].as_str()?.strip_prefix(&prefix))
        .find(|rest| {
            let parts: Vec<&str> = rest.split('/').collect();
            let held = matches!(parts[0], "graph" | "layout" | "layouts" | "memory");
            let left_out = matches!(
                parts.as_slice(),
                ["graph", "nodes", _, "appear" | "value"]
                    | ["graph", "edges", _, "value"]
                    | ["layout", "mix", "at"]
            );
            held && !left_out
        })
        .map(|rest| format!("{prefix}{rest}"))
}

type Asked<'a> = (&'a str, &'a Value, Option<&'a Value>);

pub(super) fn graphs_in(
    doc: &Value,
    use_: &Value,
    (gen, id, path): (&str, &str, &str),
    issues: &mut Vec<Issue>,
) -> Option<Vec<Vec<u8>>> {
    match super::providers::graph_in(doc, use_) {
        Ok(graphs) => Some(graphs),
        Err((target, why)) => {
            let mut issue = Issue::envelope(
                "provider_graph_in",
                path.to_string(),
                json!({"provider": gen, "item": target, "of": id}),
                &format!("provider `{gen}` of item `{id}` can't take the graph `{target}`: {why}"),
            );
            issue.ids = vec![target];
            issues.push(issue);
            None
        }
    }
}

impl Host {
    pub(super) fn vet_layouts(
        &mut self,
        manifest: &Value,
        pack: &Pack,
        sealed: &Sealed,
        entries: &mut Vec<SealedEntry>,
    ) -> Vec<Issue> {
        let mut issues = Vec::new();
        let Some(reg) = sealed.registry(REGISTRY) else {
            return issues;
        };
        let listed = manifest["entries"][REGISTRY].as_array().cloned();
        let kit = layouts::kit_columns();
        for mut entry in listed.unwrap_or_default() {
            let name = entry["name"].as_str().unwrap_or_default().to_string();
            let spec =
                manifest["providers"][entry["provider"].as_str().unwrap_or_default()].clone();
            let refuse = |rules: Vec<&str>, what: String| {
                Issue::envelope(
                    "out_of_range",
                    format!("entries/{REGISTRY}"),
                    json!({"registry": REGISTRY, "entry": name, "rules": rules}),
                    &what,
                )
            };
            let columns = &spec["out"]["rows"]["columns"];
            if columns.as_object().map_or(0, Map::len) != ROWS.len()
                || ROWS.iter().any(|(column, ty)| columns[column] != *ty)
            {
                let what = format!(
                    "`{name}`'s provider writes {}, not rows of node (i64), x (f64) and y (f64)",
                    spec["out"]
                );
                issues.push(refuse(Vec::new(), what));
                continue;
            }
            let mut run = || {
                let made = self.make(
                    sealed,
                    manifest,
                    &spec,
                    &Map::new(),
                    KIT_SEED,
                    std::slice::from_ref(&kit),
                );
                let rows = made.out.get("rows").cloned();
                rows.unwrap_or_else(|| json!({"trap": made.trap}))
            };
            entry["judged"] = layouts::judged([run(), run()]);
            self.kits += 1;
            let kit = reg.def.run_kit(&name, &entry);
            if !kit.pass() {
                let why: Vec<String> = kit
                    .rules
                    .iter()
                    .filter(|r| !r.pass)
                    .map(|r| format!("{}: {}", r.rule, r.why))
                    .collect();
                let what = format!("`{name}` fails `{REGISTRY}`'s kit: {}", why.join("; "));
                issues.push(refuse(kit.failed(), what));
                continue;
            }
            let since = pack.id.version.to_string();
            entries.push(SealedEntry {
                registry: reg.def.name.clone(),
                origin: "pack",
                module: String::new(),
                pack: pack.id.text(),
                digest: entry_digest(&reg.def.name, &name, &entry, &since),
                value: entry,
                name,
                since,
                kit,
                twin: None,
                description: None,
            });
        }
        issues
    }

    pub(super) fn lay_out(&mut self, sealed: &Sealed, doc_id: &str, doc: &Value) -> Vec<Issue> {
        let pinned: Vec<&str> = (doc["packs"].as_array().into_iter().flatten())
            .filter_map(Value::as_str)
            .collect();
        let (mut issues, mut laid) = (Vec::new(), Vec::new());
        for (id, item) in doc["items"].as_object().into_iter().flatten() {
            if item["kind"] != "graph@1" {
                continue;
            }
            let params = &item["params"];
            let own = [(
                "layout".to_string(),
                &params["layout"],
                params.get("memory"),
            )];
            let named = (params["layouts"].as_object().into_iter().flatten())
                .map(|(name, layout)| (format!("layouts/{name}"), layout, None));
            for (at, layout, outer) in own.into_iter().chain(named) {
                let entry = algo_name(layout.get("algo")).and_then(|algo| {
                    let mut held = self.layout_entries.iter();
                    held.find(|e| {
                        e.registry == REGISTRY
                            && e.name == algo
                            && pinned.contains(&e.pack.as_str())
                    })
                });
                let Some(entry) = entry.cloned() else {
                    continue;
                };
                match self.lay_one(sealed, (doc, id, params), (&at, layout, outer), &entry) {
                    Ok((memory, row)) => {
                        laid.push((id.clone(), at, memory));
                        self.provided
                            .entry(doc_id.to_string())
                            .or_default()
                            .push(row);
                    }
                    Err(issue) => issues.push(*issue),
                }
            }
        }
        self.laid.insert(doc_id.to_string(), laid);
        issues
    }

    fn lay_one(
        &mut self,
        sealed: &Sealed,
        (doc, id, params): (&Value, &str, &Value),
        (at, layout, outer): Asked<'_>,
        entry: &SealedEntry,
    ) -> Result<(Value, Value), Box<Issue>> {
        let path = format!("items/{id}/params/{at}");
        let issue = |code: &'static str, at: String, actual: Value, what: String| {
            Box::new(Issue::envelope(code, at, actual, &what))
        };
        let manifest = self.packs.get(&entry.pack).cloned().unwrap_or_default();
        let provider = entry.value["provider"].as_str().unwrap_or_default();
        let gen = format!(
            "{}.{provider}",
            manifest["name"].as_str().unwrap_or_default()
        );
        let spec = manifest["providers"][provider].clone();
        let algo = algo_name(layout.get("algo")).unwrap_or_default();
        let mut given = layouts::fields(layout);
        for (field, value) in given.iter_mut() {
            let at = format!("{path}/algo/{algo}/{field}");
            let Some(param) = spec["params"].get(field) else {
                let what = format!("the layout `{algo}` takes no field `{field}`");
                return Err(issue("unknown_field", at, value.clone(), what));
            };
            if let Some(options) = param["options"].as_array() {
                let Some(k) = options.iter().position(|o| o == value) else {
                    let what = format!("`{algo}`'s `{field}` is none of {}", param["options"]);
                    return Err(issue("out_of_range", at, value.clone(), what));
                };
                *value = json!(k);
            }
            let end = |k: usize| param["range"].get(k).and_then(Value::as_f64);
            let within = value.as_f64().is_some_and(|v| {
                end(0).is_none_or(|least| v >= least) && end(1).is_none_or(|most| v <= most)
            });
            if !within {
                let what = format!(
                    "`{algo}`'s `{field}` is outside its range {}",
                    param["range"]
                );
                return Err(issue("out_of_range", at, value.clone(), what));
            }
        }
        let Some(seed) = layout["seed"].as_u64().filter(|seed| *seed != 0) else {
            let what = "a layout's seed is required and non-zero".to_string();
            return Err(issue(
                "layout.seed_required",
                format!("{path}/seed"),
                layout["seed"].clone(),
                what,
            ));
        };
        if let Some(target) = written(doc, id) {
            let what = format!(
                "provider `{gen}` can't take the graph `{id}`: a driver or a channel writes `{target}`"
            );
            let actual = json!({"provider": gen, "item": id, "target": target});
            return Err(issue("provider_graph_in", path, actual, what));
        }
        let unread = |r: deep_canvas_graph::Refused, under: &str| {
            let code = if r.code == "bad_input" {
                "bad_doc"
            } else {
                r.code
            };
            let what = format!("the graph `{id}` can't be handed to its layout `{algo}`");
            issue(
                code,
                format!("items/{id}/params/{under}{}", r.names),
                Value::Null,
                what,
            )
        };
        let graph = read_graph(&params["graph"]).map_err(|r| unread(r, "graph/"))?;
        let bytes = layouts::columns(&graph, layout, outer).map_err(|mut r| {
            r.names = r.names.replacen("layout", at, 1);
            unread(r, "")
        })?;
        let mut assets = vec![bytes];
        if let Some(scale) = params.pointer("/flow/scale").and_then(Value::as_f64) {
            assets.push(flows(&params["graph"], &graph, scale));
        }
        let hashes: Vec<String> = assets.iter().map(|a| hash(a)).collect();
        let key = self.key_of(sealed, &spec, &given, seed as i64, &hashes);
        let (made, ms) = match self.take(&key) {
            Some(made) => (made, None),
            None => {
                let made = self.make(sealed, &manifest, &spec, &given, seed as i64, &assets);
                self.keep(&key, &made);
                let ms = made.ms;
                (made, Some(ms))
            }
        };
        if let Some(kind) = made.trap["kind"].as_str() {
            let what = format!("provider `{gen}` of item `{id}` trapped with kind {kind}");
            let actual = json!({"provider": gen, "item": id, "trap": made.trap});
            return Err(issue("provider_trap", path, actual, what));
        }
        let places = layouts::places(&made.out["rows"], &graph, layout, outer).map_err(|node| {
            let what = format!(
                "the layout `{algo}` of item `{id}` gives the node `{node}` no finite place of its own"
            );
            let actual = json!({"item": id, "node": node, "provider": gen});
            issue("layout.rows", path.clone(), actual, what)
        })?;
        let mut row = json!({"item": id, "provider": gen, "key": key, "trap": made.trap,
                             "out": made.out, "shading": made.shading});
        if let Some(ms) = ms {
            row["ms"] = json!(ms);
        }
        Ok((write_memory(&places), row))
    }

    pub fn inline_layouts(&self, doc_id: &str, form: &mut Value) {
        for (item, at, memory) in self.laid.get(doc_id).into_iter().flatten() {
            let params = &mut form["items"][item.as_str()]["params"];
            let layout = match at.split_once('/') {
                Some((_, name)) => &mut params["layouts"][name],
                None => &mut params["layout"],
            };
            layout["laid_by"] = layout["algo"].take();
            layout["algo"] = json!("pinned");
            layout["memory"] = memory.clone();
            if at == "layout" {
                place_node_items(form, item, memory);
            }
        }
    }
}

fn place_node_items(form: &mut Value, graph: &str, memory: &Value) {
    let origin = &form["items"][graph]["at"]["pos"];
    let [gx, gy] = [0, 1].map(|k| origin.get(k).and_then(Value::as_f64).unwrap_or(0.0));
    let nodes = form["items"][graph]["params"]["graph"]["nodes"].clone();
    for n in nodes.as_array().into_iter().flatten() {
        let (Some(id), Some(drawn_by)) = (n["id"].as_str(), n["item"].as_str()) else {
            continue;
        };
        let place = &memory[id];
        let (Some(x), Some(y)) = (
            place.get(2).and_then(Value::as_f64),
            place.get(3).and_then(Value::as_f64),
        ) else {
            continue;
        };
        let [w, h] = ["w", "h"].map(|k| n[k].as_f64().unwrap_or(0.0));
        if let Some(target) = form["items"]
            .get_mut(drawn_by)
            .and_then(Value::as_object_mut)
        {
            let at = target.entry("at").or_insert_with(|| json!({}));
            at["pos"] = json!([gx + x + w / 2.0, gy + y + h / 2.0]);
        }
    }
}

fn flows(written: &Value, graph: &deep_canvas_graph::Graph, scale: f64) -> Vec<u8> {
    let value_of = |rows: &str, id: &str| {
        let rows = written[rows].as_array().into_iter().flatten();
        rows.filter(|r| r["id"] == id)
            .find_map(|r| r["value"].as_f64())
    };
    let mut out = Vec::with_capacity(16 + 16 * graph.nodes.len() + 8 * graph.edges.len());
    out.extend((graph.nodes.len() as u32).to_le_bytes());
    out.extend((graph.edges.len() as u32).to_le_bytes());
    out.extend(scale.to_le_bytes());
    for node in &graph.nodes {
        let own = value_of("nodes", &node.id);
        out.extend(own.unwrap_or(0.0).to_le_bytes());
        out.extend(u32::from(own.is_some()).to_le_bytes());
        out.extend(0u32.to_le_bytes());
    }
    for edge in &graph.edges {
        out.extend(value_of("edges", &edge.id).unwrap_or(0.0).to_le_bytes());
    }
    out
}
