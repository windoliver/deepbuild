use std::collections::BTreeMap;
use std::sync::{Arc, Mutex};

use deep_canvas::gauge::{once, Gauge, Kept, Place};
use serde_json::Value;

use crate::curve::{sample, Sampled};
use crate::geom::{Mesh, V3};
use crate::gltf::{Imported, Primitive};
use crate::ies::Distribution;
use crate::rounding::RoundedAs;
use crate::scene::Assets;
use crate::shore::Field;
use crate::terrain::Tile;

type Creases = BTreeMap<[u8; 16], Arc<Vec<[V3; 2]>>>;
type Tiles = Vec<((u64, usize, usize), Arc<Vec<Tile>>)>;
type Suns = BTreeMap<(String, [u64; 2]), Option<(V3, V3)>>;
type Curves = BTreeMap<String, (Value, Arc<Sampled>)>;
type Scene = (String, usize, bool);

// cache: entries 64, bytes 33_554_432
static IES: Gauge = Gauge::new("Memo::ies", Place::Heap, 64, 64 * TABLE_BYTES);
const TABLE_BYTES: u64 = (crate::ies::WIDTH * crate::ies::HEIGHT * 16) as u64;
// cache: entries 1_024, bytes 134_217_728
static SCENES: Gauge = Gauge::new("Files::scenes", Place::Heap, 1_024, 128 << 20);
// cache: entries 1_024, bytes 134_217_728
static MESHES: Gauge = Gauge::new("Files::meshes", Place::Heap, 1_024, 128 << 20);
// cache: entries 4_096, bytes 1_048_576
static SHADED: Gauge = Gauge::new("Files::shaded", Place::Heap, 4_096, 1 << 20);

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
        once((&self.ies, &IES), sha.to_string(), || {
            Ok((Arc::new(parse()?), TABLE_BYTES))
        })
    }
}

pub(crate) type Stored<'a> = (Assets<'a>, &'a Files);

#[derive(Default)]
pub struct Files {
    // cache: entries 1_024, bytes 134_217_728
    scenes: Mutex<Option<Kept<Scene, Arc<Imported>>>>,
    // cache: entries 1_024, bytes 134_217_728
    meshes: Mutex<Option<Kept<String, Arc<Mesh>>>>,
    // cache: entries 4_096, bytes 1_048_576
    shaded: Mutex<Option<Kept<(String, String), bool>>>,
}

impl Files {
    pub(crate) fn scene<E>(
        &self,
        key: Scene,
        import: impl FnOnce() -> Result<Imported, E>,
    ) -> Result<Arc<Imported>, E> {
        once((&self.scenes, &SCENES), key, || {
            let mut file = import()?;
            file.images.clear();
            let bytes = (file.nodes.iter_mut())
                .map(|n| rounded_as_one_whole(&mut n.primitives))
                .sum::<usize>();
            Ok((Arc::new(file), bytes as u64))
        })
    }

    pub(crate) fn mesh<E>(
        &self,
        name: String,
        read: impl FnOnce() -> Result<Mesh, E>,
    ) -> Result<Arc<Mesh>, E> {
        once((&self.meshes, &MESHES), name, || {
            let mesh = read()?;
            let bytes = bytes_of(&mesh);
            Ok((Arc::new(mesh), bytes as u64))
        })
    }

    pub(crate) fn shaded(
        &self,
        key: (String, String),
        read: impl FnOnce() -> Option<bool>,
    ) -> bool {
        let bytes = key.0.len() + key.1.len();
        let read = || read().map(|shaded| (shaded, bytes as u64)).ok_or(());
        once((&self.shaded, &SHADED), key, read).unwrap_or(false)
    }
}

fn rounded_as_one_whole(parts: &mut [Primitive]) -> usize {
    let bytes = parts.iter().map(|p| bytes_of(&p.mesh)).sum::<usize>();
    if parts.len() < 2 {
        return bytes;
    }
    let whole = RoundedAs::one_whole(parts.iter().map(|p| p.mesh.clone()).collect());
    let mut from = 0;
    for part in parts {
        let own = from..from + part.mesh.positions.len();
        from = own.end;
        Arc::make_mut(&mut part.mesh).rounded_as = Some(whole.within(own));
    }
    2 * bytes
}

const F64: usize = 0f64.to_le_bytes().len();
const U32: usize = 0u32.to_le_bytes().len();

fn bytes_of(mesh: &Mesh) -> usize {
    let points = rows(&mesh.positions) + rows(&mesh.normals);
    let maps = rows(&mesh.uv0) + rows(&mesh.uv1) + rows(&mesh.tangents);
    let columns = mesh.attributes.values().map(|v| v.len() * F64);
    let levels = mesh.lods.iter().map(|(indices, _)| indices.len());
    let indices = levels.sum::<usize>() + mesh.indices.len() + mesh.faces.len();
    points + maps + columns.sum::<usize>() + indices * U32
}

fn rows<const N: usize>(rows: &[[f64; N]]) -> usize {
    rows.len() * N * F64
}

#[cfg(test)]
mod tests {
    use super::*;

    const WIDTHS: [(&str, usize); 9] = [
        ("positions", 24),
        ("normals", 24),
        ("uv0", 16),
        ("uv1", 16),
        ("tangents", 32),
        ("attribute", 8),
        ("indices", 4),
        ("faces", 4),
        ("lod", 4),
    ];

    fn add(mesh: &mut Mesh, list: &str, n: usize) {
        match list {
            "positions" => mesh.positions = vec![[0.5; 3]; n],
            "normals" => mesh.normals = vec![[0.0, 0.0, 1.0]; n],
            "uv0" => mesh.uv0 = vec![[0.25; 2]; n],
            "uv1" => mesh.uv1 = vec![[0.75; 2]; n],
            "tangents" => mesh.tangents = vec![[1.0, 0.0, 0.0, 1.0]; n],
            "attribute" => drop(mesh.attributes.insert("wind".into(), vec![0.5; n])),
            "indices" => mesh.indices = vec![0; n],
            "faces" => mesh.faces = vec![0; n],
            "lod" => mesh.lods = vec![(vec![0; n], 0.5)],
            other => panic!("no list {other}"),
        }
    }

    fn wrongly_counted(count: fn(&Mesh) -> usize) -> Vec<&'static str> {
        let wrong = |(list, width): &(&'static str, usize)| {
            let mut mesh = Mesh::default();
            add(&mut mesh, list, 5);
            (count(&mesh) != 5 * width).then_some(*list)
        };
        WIDTHS.iter().filter_map(wrong).collect()
    }

    fn dropping_faces(mesh: &Mesh) -> usize {
        bytes_of(mesh) - 4 * mesh.faces.len()
    }

    fn tangents_by_length(mesh: &Mesh) -> usize {
        bytes_of(mesh) - 31 * mesh.tangents.len()
    }

    #[test]
    fn each_list_counts_its_length_times_its_element_width() {
        assert_eq!(wrongly_counted(bytes_of), Vec::<&str>::new());
    }

    #[test]
    fn a_mesh_with_every_list_counts_the_merge_base_bytes() {
        let mut mesh = Mesh::default();
        for (n, (list, _)) in WIDTHS.iter().enumerate() {
            add(&mut mesh, list, n + 1);
        }
        assert_eq!(bytes_of(&mesh), 488);
    }

    #[test]
    fn a_count_dropping_a_list_or_counting_elements_is_named() {
        assert_eq!(wrongly_counted(dropping_faces), ["faces"]);
        assert_eq!(wrongly_counted(tangents_by_length), ["tangents"]);
    }
}
