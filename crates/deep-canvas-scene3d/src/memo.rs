use std::collections::BTreeMap;
use std::sync::{Arc, Mutex};

use crate::geom::V3;
use crate::ies::Distribution;
use crate::shore::Field;
use crate::terrain::Tile;

type Creases = BTreeMap<[u8; 16], Arc<Vec<[V3; 2]>>>;
type Tiles = Vec<((u64, usize, usize), Arc<Vec<Tile>>)>;
type Suns = BTreeMap<(String, [u64; 2]), Option<(V3, V3)>>;

#[derive(Default)]
pub struct Memo {
    pub(crate) creases: Mutex<Creases>,
    pub(crate) ies: Mutex<BTreeMap<String, Arc<Distribution>>>,
    pub(crate) shore: Mutex<Vec<Arc<Field>>>,
    pub(crate) tiles: Mutex<Tiles>,
    pub(crate) suns: Mutex<Suns>,
}
