use std::collections::BTreeMap;
use std::path::Path;
use std::rc::Rc;

use deep_canvas::canon::sha256_hex;
use deep_canvas::registry::Sealed;
use deep_net::card::Card;
use deep_net::server::Server;
use deep_play::net::Logic;
use serde_json::Value;

const OPEN: &str = "<script type=\"application/json\" id=\"deep-bundle\">";
const CLOSE: &str = "</script>";

pub struct Bundle {
    pub hash: String,
    pub doc: Value,
    pub track: Vec<Value>,
    pub files: BTreeMap<String, Vec<u8>>,
    pub logic: Vec<(String, String)>,
    pub document: String,
    pub recorded: String,
}

pub struct Piece {
    pub server: Server,
    pub logic: Logic,
    pub runtime: String,
}

fn gunzip(bytes: &[u8]) -> Option<Vec<u8>> {
    let flags = *bytes.get(3)?;
    if bytes.get(..3)? != [0x1f, 0x8b, 8] {
        return None;
    }
    let mut at = 10;
    if flags & 4 != 0 {
        let n = u16::from_le_bytes(bytes.get(at..at + 2)?.try_into().ok()?) as usize;
        at += 2 + n;
    }
    for bit in [8, 16] {
        if flags & bit != 0 {
            at += bytes.get(at..)?.iter().position(|b| *b == 0)? + 1;
        }
    }
    if flags & 2 != 0 {
        at += 2;
    }
    let body = bytes.get(at..bytes.len().checked_sub(8)?)?;
    miniz_oxide::inflate::decompress_to_vec(body).ok()
}

fn manifest(index: &str) -> Result<Value, String> {
    let start = index
        .find(OPEN)
        .ok_or("its index.html holds no bundle manifest (#deep-bundle)")?
        + OPEN.len();
    let end = index[start..]
        .find(CLOSE)
        .ok_or("its index.html's bundle manifest isn't closed")?;
    serde_json::from_str(&index[start..start + end])
        .map_err(|e| format!("its index.html's bundle manifest isn't JSON: {e}"))
}

fn checked(dir: &Path, f: &Value) -> Result<(String, Vec<u8>), String> {
    let path = f["path"].as_str().ok_or("a file it names has no path")?;
    let sha = f["sha256"].as_str().unwrap_or_default();
    let bytes = std::fs::read(dir.join(path)).map_err(|e| format!("the file {path}: {e}"))?;
    let got = sha256_hex(&bytes);
    if got != sha {
        return Err(format!(
            "the file {path} doesn't match its SHA-256 {sha} (it hashes to {got})"
        ));
    }
    let Some(inflated) = f.get("inflated") else {
        return Ok((got, bytes));
    };
    let want = inflated["sha256"].as_str().unwrap_or_default();
    let whole = gunzip(&bytes).ok_or(format!("the file {path} isn't gzip"))?;
    let got = sha256_hex(&whole);
    let size = inflated["bytes"].as_u64();
    if got != want || size.is_some_and(|n| n != whole.len() as u64) {
        return Err(format!(
            "the file {path} doesn't inflate to its SHA-256 {want} (it inflates to {got})"
        ));
    }
    Ok((got, whole))
}

pub fn load(dir: &Path) -> Result<Bundle, String> {
    let index = std::fs::read(dir.join("index.html")).map_err(|e| format!("index.html: {e}"))?;
    let hash = sha256_hex(&index);
    let m = manifest(&String::from_utf8_lossy(&index))?;
    let named = m["files"]
        .as_array()
        .into_iter()
        .chain(m["fallback"]["files"].as_array())
        .flatten();
    let mut files = BTreeMap::new();
    for f in named {
        let (sha, bytes) = checked(dir, f)?;
        files.insert(sha, bytes);
    }
    for entry in std::fs::read_dir(dir).map_err(|e| e.to_string())? {
        let path = entry.map_err(|e| e.to_string())?.path();
        let name = path
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or_default();
        let stem = name.split('.').next().unwrap_or_default();
        if stem.len() == 64 && stem.bytes().all(|b| b.is_ascii_hexdigit()) && path.is_file() {
            let got = std::fs::read(&path)
                .map(|b| sha256_hex(&b))
                .unwrap_or_default();
            if got != stem {
                return Err(format!(
                    "the file {name} doesn't match its SHA-256 {stem} (it hashes to {got})"
                ));
            }
        }
    }
    let text = |key: &str| -> Result<(String, Value), String> {
        let sha = m[key]
            .as_str()
            .ok_or(format!("its manifest names no {key}"))?;
        let bytes = files
            .get(sha)
            .ok_or(format!("the bundle holds no {key} {sha}"))?;
        let v = serde_json::from_slice(bytes).map_err(|e| format!("its {key} {sha}: {e}"))?;
        Ok((sha.to_string(), v))
    };
    let (document, doc) = text("document")?;
    let (recorded, track) = text("track")?;
    let logic = m["logic"]
        .as_array()
        .into_iter()
        .flatten()
        .map(|l| {
            let at = |k: &str| l[k].as_str().unwrap_or_default().to_string();
            (at("item"), at("sha256"))
        })
        .collect();
    Ok(Bundle {
        hash,
        track: track["entries"].as_array().cloned().unwrap_or_default(),
        doc,
        files,
        logic,
        document,
        recorded,
    })
}

impl Bundle {
    pub fn piece(&self, sealed: &Sealed) -> Result<Piece, String> {
        let server = Server::of(&self.doc).ok_or("its document holds no net.server@1 item")?;
        let read = |sha: &str| self.files.get(sha).cloned();
        let form = deep_play::form::played(sealed, &self.doc, &self.track, &read)
            .map_err(|i| format!("{}: {}", i.code, i.to_json()))?;
        let piece = deep_play::logic::logic_piece(sealed, &form, &self.track, &read, false)
            .map_err(|i| format!("{}: {}", i.code, i.to_json()))?
            .ok_or("its document holds no logic item for the host to step")?;
        for (item, recorded) in &self.logic {
            let ours = piece
                .items
                .iter()
                .find(|i| &i.id == item)
                .map_or("none".to_string(), |i| sha256_hex(&i.bytes));
            if &ours != recorded {
                return Err(format!(
                    "the logic item {item}'s program {recorded} isn't the program this host rewrote ({ours})"
                ));
            }
        }
        let mut logic =
            Logic::new(Rc::new(piece), &self.track, false).map_err(|e| e.to_string())?;
        let doc = deep_play::net_worlds::sourced(&self.doc, &read);
        logic.worlds(&doc).map_err(|e| e.to_string())?;
        let card = Card::of(
            sealed,
            &self.doc,
            self.document.clone(),
            self.recorded.clone(),
        );
        Ok(Piece {
            server,
            logic,
            runtime: card.runtime,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    const BLOCK: &[u8] = include_bytes!("../../../packages/jobs/game/fixtures/block.glb");
    const VAULT: &str = include_str!("../../deep-show/gallery/net_04_vault.json");
    const PROGRAM: &[u8] = include_bytes!("../../deep-show/gallery/net_04_vault.wasm");

    #[test]
    fn a_hosted_match_steps_a_world_shaped_by_a_stored_mesh() {
        let mut doc: Value = serde_json::from_str(VAULT).expect("the vault");
        doc.as_object_mut().expect("a document").remove("drivers");
        doc["requires"]["modules"]["physics"] = json!("^1");
        doc["worlds"] = json!({"yard": {
            "kind": "physics.world@1", "dimensions": 3, "step_rate": 60, "gravity": [0, -9.81, 0],
            "backend": {"name": "rapier3d", "version": "=0.36.1"}, "checkpoint": {"every": 60},
            "capacity": {"bodies": 1, "shapes": 1, "joints": 0, "contacts": 8, "particles": 0},
            "contact_materials": {"m": {"density": 1000}},
            "shapes": {"block": {"kind": "convex", "from": {"asset": sha256_hex(BLOCK)}}},
            "bodies": {"block": {"kind": "dynamic", "shapes": [{"shape": "block", "contact_material": "m"}]}},
        }});
        let bundle = Bundle {
            hash: String::new(),
            track: Vec::new(),
            doc,
            files: BTreeMap::from([BLOCK, PROGRAM].map(|b| (sha256_hex(b), b.to_vec()))),
            logic: Vec::new(),
            document: String::new(),
            recorded: String::new(),
        };
        let sealed = crate::seal::sealed().expect("the sealed set");
        assert_eq!(bundle.piece(&sealed).map(|_| ()), Ok(()));
    }
}
