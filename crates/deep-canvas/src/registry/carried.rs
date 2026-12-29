use super::{Registrar, SealError};

pub(super) const CARRIED_KINDS: &[&str] = &["bake", "tail", "checkpoint"];

#[derive(Clone, Debug)]
pub struct Carried {
    pub kind: String,
    pub key: String,
    pub bytes: u64,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct CacheEntry {
    pub name: String,
    pub store: String,
    pub rebuild: String,
    pub kept_while: Vec<String>,
}

impl CacheEntry {
    pub fn on_disk(&self) -> bool {
        self.store != "memory"
    }
}

pub fn sealed(payload: &[u8], source_digest: &str) -> Vec<u8> {
    let sha256 = crate::canon::sha256_hex(payload);
    let trailer = serde_json::json!({"source_digest": source_digest, "sha256": sha256});
    let mut out = payload.to_vec();
    out.push(b'\n');
    out.extend(trailer.to_string().into_bytes());
    out
}

pub fn opened<'b>(bytes: &'b [u8], source_digest: &str) -> Option<&'b [u8]> {
    let end = bytes.iter().rposition(|b| *b != 0).map_or(0, |i| i + 1);
    let cut = bytes[..end].iter().rposition(|b| *b == b'\n')?;
    let payload = &bytes[..cut];
    if cfg!(feature = "test-cache-trusts-key") {
        return Some(payload);
    }
    let trailer: serde_json::Value = serde_json::from_slice(&bytes[cut + 1..end]).ok()?;
    let built_here = trailer["source_digest"] == source_digest;
    (built_here && trailer["sha256"] == crate::canon::sha256_hex(payload)).then_some(payload)
}

impl Registrar {
    pub fn carried(&mut self, kind: &str, key: &str, bytes: u64) -> &mut Self {
        self.carried.push(Carried {
            kind: kind.into(),
            key: key.into(),
            bytes,
        });
        self
    }

    pub fn cache(
        &mut self,
        name: &str,
        store: &str,
        rebuild: &str,
        kept_while: &[&str],
    ) -> &mut Self {
        self.caches.push(CacheEntry {
            name: name.into(),
            store: store.into(),
            rebuild: rebuild.into(),
            kept_while: kept_while.iter().map(|w| w.to_string()).collect(),
        });
        self
    }

    pub fn keeps_on_disk(&mut self, kind: &str) -> &mut Self {
        self.on_disk.push(kind.into());
        self
    }

    pub fn cache_entry(&self, name: &str) -> Option<&CacheEntry> {
        self.caches.iter().find(|c| c.name == name)
    }
}

pub(super) fn illegal(name: &str, r: &Registrar) -> Result<(), Box<SealError>> {
    let odd = r
        .carried
        .iter()
        .find(|c| !CARRIED_KINDS.contains(&c.kind.as_str()));
    let Some(c) = odd else {
        return Ok(());
    };
    let what = format!(
        "carried `{}` of `{name}` is a `{}`; carried state is a bake, a tail or a checkpoint",
        c.key, c.kind
    );
    Err(SealError::of("illegal_carried", name, what))
}

pub(super) fn check(shapes: &[(String, Registrar)]) -> Result<(), Box<SealError>> {
    let mut modules: Vec<&str> = Vec::new();
    let mut kinds: Vec<String> = Vec::new();
    for (name, r) in shapes {
        let missing = r
            .on_disk
            .iter()
            .filter(|k| !r.cache_entry(k).is_some_and(CacheEntry::on_disk));
        let missing: Vec<&String> = missing.collect();
        if !missing.is_empty() {
            modules.push(name.as_str());
            kinds.extend(missing.into_iter().cloned());
        }
    }
    if kinds.is_empty() {
        return Ok(());
    }
    kinds.sort();
    kinds.dedup();
    let what = format!(
        "`{}` keeps {} on disk with no manifest entry",
        modules.join("`, `"),
        kinds.join(", ")
    );
    let mut err = SealError::new("manifest_entry_missing", &modules, &[], what);
    err.kinds = kinds;
    Err(err)
}
