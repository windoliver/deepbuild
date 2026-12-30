use std::path::Path;

use deep_canvas::canon::sha256_hex;
use deep_canvas_marks::modules::clean;
use deep_logic::shell::run::{Clock, Run};
use deep_logic::shell::{Shell, SIX};
use deep_play::shell::Painter;
use serde_json::{json, Map, Value};

use crate::evidence;
use crate::hub::Hub;
use crate::picks::{against_web, LogicCall};

pub(crate) const LEAVES_OUT_LEVEL: &str = "web_shell_leaves_out_level";
const RECORDS_IN_MEMORY: &str = "web_shell_records_in_memory";
pub(crate) const PLANTED: [&str; 6] = [
    "web_shell_never_loads_level",
    "web_shell_focus_in_arrays",
    LEAVES_OUT_LEVEL,
    RECORDS_IN_MEMORY,
    "web_shell_runs_paused_level",
    "web_shell_opens_ninth_layer",
];

pub(crate) fn planted_element(element: &str, name: &str) -> String {
    let plant = match name {
        "web_shell_never_loads_level" => "never-loads-level",
        "web_shell_focus_in_arrays" => "focus-in-arrays",
        "web_shell_runs_paused_level" => "pause-runs-level-clock",
        "web_shell_opens_ninth_layer" => "opens-ninth-layer",
        RECORDS_IN_MEMORY => return element.replace("    if (this.#db) this.#due();\n", ""),
        _ => return element.to_string(),
    };
    let loads = "    player.load(bundle.document,";
    element.replace(
        loads,
        &format!("    player.shell_plant('{plant}');\n{loads}"),
    )
}

pub(crate) struct Part {
    pub name: String,
    pub level: Option<usize>,
    pub sha: String,
    pub bytes: Vec<u8>,
    pub doc: Value,
}

fn item_of(doc: &Value) -> Option<&String> {
    let items = doc["items"].as_object()?;
    items
        .iter()
        .find_map(|(id, i)| (i["kind"] == "shell@1").then_some(id))
}

pub(crate) fn parts(doc: &mut Value, root: &Path) -> Result<Vec<Part>, Value> {
    let Some(id) = item_of(doc).cloned() else {
        return Ok(Vec::new());
    };
    let refused = |code: &Value, why: &Value| json!({"outcome": "refused", "code": code, "item": id, "why": why});
    let document = |sha: &str| serde_json::from_slice(&evidence::read(root, sha)?).ok();
    let shell = Shell::of(doc, &document).map_err(|r| refused(&r["code"], &r["message"]))?;
    let params = &mut doc["items"][&id]["params"];
    let screens = params["screens"].as_object().into_iter().flatten();
    let more = screens
        .map(|(name, _)| name.as_str())
        .filter(|n| !SIX.contains(n));
    let names: Vec<String> = SIX.into_iter().chain(more).map(str::to_string).collect();
    let mut out = Vec::new();
    let mut keep = |name: String, level, doc: &Value, named: &mut Value| {
        let held = named.as_str().and_then(|sha| evidence::read(root, sha));
        let bytes = held.unwrap_or_else(|| named.to_string().into_bytes());
        let sha = sha256_hex(&bytes);
        *named = json!(sha);
        let doc = deep_play::shell::stamped(doc).map_err(|r| refused(&r["code"], &r["what"]))?;
        out.push(Part {
            name,
            level,
            sha,
            bytes,
            doc,
        });
        Ok::<(), Value>(())
    };
    for (name, screen) in names.iter().zip(&shell.screens) {
        let named = &mut params["screens"][name]["doc"];
        keep(format!("the {name} screen"), None, &screen.doc, named)?;
    }
    for (i, level) in shell.levels.iter().enumerate() {
        let named = &mut params["levels"][i]["doc"];
        keep(format!("level {}", i + 1), Some(i), &level.doc, named)?;
    }
    Ok(out)
}

pub(crate) fn most_needs(needs: Vec<Value>) -> Value {
    let lists = ["features", "any_of"].map(|field| {
        let mut all: Vec<&Value> = Vec::new();
        for of in needs.iter().flat_map(|n| n[field].as_array()).flatten() {
            if !all.contains(&of) {
                all.push(of);
            }
        }
        json!(all)
    });
    let mut limits = Map::new();
    for (limit, n) in needs.iter().flat_map(|n| n["limits"].as_object()).flatten() {
        if limits.get(limit).and_then(Value::as_u64) < n.as_u64() {
            limits.insert(limit.clone(), n.clone());
        }
    }
    let [features, any_of] = lists;
    json!({"features": features, "any_of": any_of, "limits": limits})
}

impl Hub<'_> {
    pub(crate) fn shell_against_web(
        &self,
        form: &Value,
        l: &LogicCall,
        web: Option<&Value>,
    ) -> Option<Value> {
        let id = item_of(form)?;
        let root = &self.scenario.evidence;
        let read = |sha: &str| evidence::read(root, sha);
        let document = |sha: &str| serde_json::from_slice(&read(sha)?).ok();
        let shell = match Shell::of(form, &document) {
            Ok(shell) => shell,
            Err(refusal) => return Some(refusal),
        };
        let side = |i: usize| form["size"][i].as_f64().unwrap_or(1.0);
        let size = l.size.unwrap_or([side(0), side(1)]);
        let mut screens = Painter::new(&self.startup.sealed, clean(), root.clone());
        let mut run = Run::new(&shell, &read, &mut screens, Default::default(), size);
        run.live = true;
        run.clock = Clock::of(l.clock.as_ref());
        if let Err(stopped) = run.play_inputs(&l.inputs, l.steps) {
            return Some(stopped);
        }
        let hashes = run
            .rows
            .iter()
            .map(|r| json!({"step": r["step"], "hash": {id: r["hash"]}}));
        let steps: Vec<Value> = hashes.collect();
        let check = against_web(&steps, web, &[id]);
        Some(json!({"steps": steps, "track": run.track, "check": check}))
    }
}
