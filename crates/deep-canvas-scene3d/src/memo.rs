use std::collections::BTreeMap;
use std::sync::{Arc, Mutex};

use deep_canvas::gauge::{Gauge, Kept, Place};
use serde_json::Value;

use crate::curve::{sample, Sampled};
use crate::geom::V3;
use crate::ies::Distribution;
use crate::shore::Field;
use crate::terrain::Tile;

type Creases = BTreeMap<[u8; 16], Arc<Vec<[V3; 2]>>>;
type Tiles = Vec<((u64, usize, usize), Arc<Vec<Tile>>)>;
type Suns = BTreeMap<(String, [u64; 2]), Option<(V3, V3)>>;
type Curves = BTreeMap<String, (Value, Arc<Sampled>)>;

// cache: entries 64, bytes 33_554_432
static IES: Gauge = Gauge::new("Memo::ies", Place::Heap, 64, 64 * TABLE_BYTES);
const TABLE_BYTES: u64 = (crate::ies::WIDTH * crate::ies::HEIGHT * 16) as u64;

#[derive(Default)]
pub struct Memo {
    pub(crate) creases: Mutex<Creases>,
    // cache: entries 64, bytes 33_554_432
    pub(crate) ies: Mutex<Option<Kept<String, Arc<Distribution>>>>,
    pub(crate) shore: Mutex<Vec<Arc<Field>>>,
    pub(crate) tiles: Mutex<Tiles>,
    pub(crate) suns: Mutex<Suns>,
    curves: Mutex<Curves>,
}

impl Memo {
    pub(crate) fn curve(&self, id: &str, params: &Value) -> Option<Arc<Sampled>> {
        let mut curves = self.curves.lock().unwrap_or_else(|e| e.into_inner());
        if let Some((_, curve)) = curves.get(id).filter(|(of, _)| of == params) {
            return Some(curve.clone());
        }
        let curve = Arc::new(sample(params).ok()?);
        curves.insert(id.to_string(), (params.clone(), curve.clone()));
        Some(curve)
    }

    pub(crate) fn table(
        &self,
        sha: &str,
        parse: impl FnOnce() -> Result<Distribution, &'static str>,
    ) -> Result<Arc<Distribution>, &'static str> {
        let mut seen = self.ies.lock().unwrap_or_else(|e| e.into_inner());
        let seen = seen.get_or_insert_with(|| Kept::new(&IES));
        seen.turn();
        let key = sha.to_string();
        if let Some(t) = seen.get(&key) {
            return Ok(t.clone());
        }
        let table = Arc::new(parse()?);
        seen.insert(key, table.clone(), TABLE_BYTES);
        seen.evict();
        Ok(table)
    }
}
