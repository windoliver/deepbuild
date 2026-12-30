use std::collections::{BTreeMap, BTreeSet};

use serde_json::Value;

pub const LINE_LIMIT: usize = 200;
pub const SEEKS: [i64; 3] = [150, 300, 600];
pub const PARTS: [(&str, u64); 12] = [
    ("input", 1072),
    ("scene3d", 1077),
    ("physics", 1075),
    ("media", 1073),
    ("net", 1074),
    ("voxels", 1080),
    ("skin", 1078),
    ("effects", 1071),
    ("text", 1079),
    ("motion", 1977),
    ("data", 1978),
    ("cells", 1979),
];
pub const SKIN: &str = "skin";
const SKIN_FEATURES: [&str; 11] = [
    "skin.clip",
    "skin.mask",
    "skin.root",
    "skin.plants",
    "skin.bone_channel",
    "skin.look_at",
    "skin.reach2",
    "skin.limit",
    "skin.pose",
    "skin.weights",
    "skin.vertices",
];
pub const LEFT_OUT: [&str; 4] = ["graph", "vector", "record", "sheet"];
pub const CROSS_MACHINE_ISSUE: &str = "#1090";
pub const WEB_ISSUE: &str = "#172";
pub const CROSS_MACHINE_ASK: &str = "cross_machine has not run for this example: run the linux/amd64 container lane (node scripts/lane-x86.mjs, #1983) on its golden and give corpus_run the tree, or lend the x86_64 second machine of #1090";
pub const WEB_ASK: &str = "web has not run for this example: play its web player bundle (#172) in headless Chrome and give corpus_run its step hashes";

pub struct Name<'a> {
    pub module: &'a str,
    pub number: u32,
}

pub fn name(text: &str) -> Option<Name<'_>> {
    let (module, rest) = text.split_once('_')?;
    let (number, idea) = rest.split_once('_')?;
    let word = |s: &str| {
        !s.is_empty()
            && s.bytes()
                .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit())
    };
    let named = word(module)
        && module.as_bytes()[0].is_ascii_lowercase()
        && number.len() == 2
        && number.bytes().all(|b| b.is_ascii_digit())
        && idea.split('_').all(word);
    named.then(|| Name {
        module,
        number: number.parse().unwrap_or(0),
    })
}

pub fn lines(text: &[u8]) -> usize {
    text.iter().filter(|b| **b == b'\n').count()
}

pub fn grade(used: usize) -> u8 {
    match used {
        0..=3 => 1,
        4..=6 => 2,
        7..=10 => 3,
        _ => 4,
    }
}

struct Reader<'a> {
    bytes: &'a [u8],
    at: usize,
}

impl Reader<'_> {
    fn byte(&mut self) -> Option<u8> {
        let b = *self.bytes.get(self.at)?;
        self.at += 1;
        Some(b)
    }

    fn number(&mut self) -> Option<usize> {
        let mut value = 0usize;
        for shift in (0..35).step_by(7) {
            let b = self.byte()?;
            value |= usize::from(b & 0x7f) << shift;
            if b & 0x80 == 0 {
                return Some(value);
            }
        }
        None
    }

    fn text(&mut self) -> Option<String> {
        let n = self.number()?;
        let s = self.bytes.get(self.at..self.at.checked_add(n)?)?;
        self.at += n;
        String::from_utf8(s.to_vec()).ok()
    }

    fn limits(&mut self) -> Option<()> {
        let flags = self.number()?;
        self.number()?;
        if flags & 1 == 1 {
            self.number()?;
        }
        Some(())
    }
}

fn import_section(r: &mut Reader<'_>) -> Option<Vec<(String, String)>> {
    let count = r.number()?;
    let mut out = Vec::with_capacity(count.min(1024));
    for _ in 0..count {
        let module = r.text()?;
        let name = r.text()?;
        match r.byte()? {
            0 => {
                r.number()?;
            }
            1 => {
                r.byte()?;
                r.limits()?;
            }
            2 => r.limits()?,
            3 => {
                r.byte()?;
                r.byte()?;
            }
            4 => {
                r.byte()?;
                r.number()?;
            }
            _ => return None,
        }
        out.push((module, name));
    }
    Some(out)
}

pub fn imports(wasm: &[u8]) -> Vec<(String, String)> {
    if wasm.len() < 8 || &wasm[..4] != b"\0asm" {
        return Vec::new();
    }
    let mut r = Reader { bytes: wasm, at: 8 };
    let mut out = Vec::new();
    while let (Some(id), Some(size)) = (r.byte(), r.number()) {
        let end = r.at.saturating_add(size);
        if id == 2 {
            out.extend(import_section(&mut r).unwrap_or_default());
        }
        r.at = end;
    }
    out
}

pub type Interfaces = BTreeMap<String, BTreeSet<String>>;

pub fn interfaces() -> Interfaces {
    let mut out = Interfaces::new();
    for pack in deep_logic::first_party::packs() {
        for (name, entry) in pack["interfaces"].as_object().into_iter().flatten() {
            let exports = entry["exports"].as_array().into_iter().flatten();
            out.entry(name.clone())
                .or_default()
                .extend(exports.filter_map(|e| e["name"].as_str().map(str::to_string)));
        }
    }
    out
}

pub fn uses(document: &Value, programs: &[Vec<u8>], interfaces: &Interfaces) -> BTreeSet<String> {
    let items = document["items"].as_object().into_iter().flatten();
    let mut used: BTreeSet<String> = items
        .filter_map(|(_, item)| item["kind"].as_str().map(str::to_string))
        .collect();
    for program in programs {
        for (module, export) in imports(program) {
            let Some(interface) = module.strip_prefix("lib:") else {
                continue;
            };
            if interfaces
                .get(interface)
                .is_some_and(|e| e.contains(&export))
            {
                used.insert(format!("{interface}.{export}"));
            }
        }
    }
    used
}

pub fn skin_features() -> Vec<&'static str> {
    let mut out = SKIN_FEATURES.to_vec();
    if cfg!(feature = "test-skin-ladder-kind") {
        out.push("skin.unused");
    }
    out
}

pub fn skin_uses(document: &Value) -> BTreeSet<String> {
    let table = |name: &str| document[name].as_object().into_iter().flatten();
    let is_model = |id: &str| document["items"][id]["kind"] == "mesh.asset@1";
    let bone_of_model = |address: &str| {
        address
            .split_once('#')
            .is_some_and(|(item, _)| is_model(item))
    };
    let acts = |row: &Value| row["influence"].as_f64() != Some(0.0);
    let listed = |names: &Value| names.as_array().is_some_and(|n| !n.is_empty());
    let mut used = BTreeSet::new();
    let mut mark = |feature: &str, uses: bool| {
        if uses {
            used.insert(format!("{SKIN}.{feature}"));
        }
    };
    for (_, p) in table("placements") {
        let clip = p["clip"].as_str().unwrap_or_default();
        let item = p["slots"]["item"].as_str().unwrap_or_default();
        if !is_model(item)
            || !acts(p)
            || document["items"][item]["params"]["skin"]["pose"] == "bind"
            || !document["clips"][clip]["from_asset"].is_object()
        {
            continue;
        }
        mark("clip", true);
        mark("mask", listed(&p["only"]) || listed(&p["except"]));
        mark("root", p["root"]["along"].is_object());
        let plants = &p["plants"];
        let some_bones = plants["bones"].is_null() || listed(&plants["bones"]);
        mark("plants", plants.is_object() && some_bones);
    }
    for (_, writer) in table("channels").chain(table("drivers")) {
        let target = writer["target"].as_str().unwrap_or_default();
        let Some((address, field)) = target
            .strip_prefix("items/")
            .and_then(|t| t.split_once('/'))
        else {
            continue;
        };
        mark(
            "bone_channel",
            bone_of_model(address) && field.starts_with("at/"),
        );
        mark(
            "weights",
            is_model(address) && field.starts_with("params/weights/"),
        );
    }
    for (_, c) in table("constraints") {
        let kind = c["kind"].as_str().unwrap_or_default();
        mark(
            kind,
            matches!(kind, "look_at" | "reach2" | "limit")
                && acts(c)
                && c["owner"].as_str().is_some_and(bone_of_model),
        );
    }
    for (_, item) in table("items") {
        let params = &item["params"];
        let of = params["vertices"]["of"].as_str().unwrap_or_default();
        let of = of.split_once('#').map_or(of, |(item, _)| item);
        mark("vertices", item["kind"] == "mark.point@1" && is_model(of));
        let posed = ["pose", "pose_positions", "pose_scales"];
        mark(
            "pose",
            item["kind"] == "mesh.asset@1" && posed.iter().any(|f| params[*f].is_object()),
        );
    }
    used
}

pub fn module_state(module: &str, batches: &Value) -> (&'static str, Option<u64>) {
    if let Some((_, issue)) = PARTS.iter().find(|(m, _)| *m == module) {
        return ("part", Some(*issue));
    }
    if LEFT_OUT.contains(&module) {
        return ("left out", None);
    }
    let batch = &batches[module];
    let issue = batch["issue"].as_u64();
    if batch["closed"] == true {
        ("counted", issue)
    } else {
        ("no examples", issue)
    }
}
