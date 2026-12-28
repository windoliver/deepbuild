use serde_json::{json, Value};

use super::{parse, Chunk, Fault, Payload, Tree, LAYOUT, MOST_POINTS, TRUSTS_DECLARED};
use crate::geom::V3;

struct Shape {
    positions: Vec<V3>,
    indices: Vec<u32>,
}

type Read<'a> = &'a dyn Fn(&str) -> Option<Vec<u8>>;

fn outside(p: V3, bounds: [V3; 2]) -> bool {
    (0..3).any(|k| {
        let slack = 1e-6 * bounds[0][k].abs().max(bounds[1][k].abs()).max(1.0);
        p[k] < bounds[0][k] - slack || p[k] > bounds[1][k] + slack
    })
}

fn loaded(tree: &Tree, chunk: &Chunk, read: Read<'_>) -> Result<Option<Shape>, Fault> {
    let Some(sha) = &chunk.payload else {
        return Ok(None);
    };
    let id = chunk.id;
    let here = |what: String| Fault::at("out_of_range", Some(id), format!("chunk {id}: {what}"));
    let Some(bytes) = read(sha) else {
        let what = format!("chunk {id}: its payload {sha} isn't in the store");
        return Err(Fault::at("chunk_missing", Some(id), what));
    };
    let shape = match tree.payload {
        Payload::Mesh => {
            let mesh = crate::gltf::mesh(&bytes, &json!(0)).map_err(here)?;
            Shape {
                positions: mesh.positions,
                indices: mesh.indices,
            }
        }
        Payload::Points => {
            let positions = crate::gltf::point_rows(&bytes).map_err(here)?;
            if positions.len() > MOST_POINTS {
                let rows = positions.len();
                return Err(here(format!("{rows} point rows, over {MOST_POINTS}")));
            }
            Shape {
                positions,
                indices: Vec::new(),
            }
        }
        Payload::HeightTile => return Err(here("a height tile isn't read by this build".into())),
    };
    if let Some(p) = shape.positions.iter().find(|p| outside(**p, chunk.bounds)) {
        let what = format!(
            "chunk {id}: its payload's point [{}, {}, {}] lies outside its bounds",
            p[0], p[1], p[2]
        );
        return Err(Fault::at("chunks.bounds", Some(id), what));
    }
    Ok(Some(shape))
}

fn ordered(chunk: &Chunk) -> Result<(), Fault> {
    for child in &chunk.children {
        if child.error >= chunk.error {
            let what = format!(
                "chunk {}: its error of {} m isn't below the {} m of its parent, chunk {}",
                child.id, child.error, chunk.error, chunk.id
            );
            return Err(Fault::at("chunks.order", Some(child.id), what));
        }
        ordered(child)?;
    }
    Ok(())
}

fn apart(tree: &Tree, chunk: &Chunk, own: &Shape, kids: &[Option<Shape>]) -> Result<f64, Fault> {
    if tree.payload != Payload::Mesh {
        let what = format!(
            "chunk {}: the error between point rows and their children isn't measured by this build",
            chunk.id
        );
        return Err(Fault::at("out_of_range", Some(chunk.id), what));
    }
    let (mut positions, mut indices) = (Vec::new(), Vec::new());
    for kid in kids.iter().flatten() {
        let from = positions.len() as u32;
        positions.extend_from_slice(&kid.positions);
        indices.extend(kid.indices.iter().map(|i| i + from));
    }
    let found =
        crate::deviation::measure(&own.positions, &own.indices, &positions, &indices, false);
    Ok(found.largest_m)
}

fn measured(tree: &Tree, chunk: &Chunk, own: Option<Shape>, read: Read<'_>) -> Result<(), Fault> {
    if chunk.children.is_empty() {
        return Ok(());
    }
    let mut kids = Vec::with_capacity(chunk.children.len());
    for child in &chunk.children {
        kids.push(loaded(tree, child, read)?);
    }
    let filled = |shape: &Option<Shape>| {
        (shape.as_ref()).is_some_and(|s| match tree.payload {
            Payload::Mesh => !s.indices.is_empty(),
            _ => !s.positions.is_empty(),
        })
    };
    let below = kids.iter().any(filled);
    if filled(&own) != below {
        let what = format!(
            "chunk {}: only one of it and its children holds geometry, so its error can't be measured",
            chunk.id
        );
        return Err(Fault::at("out_of_range", Some(chunk.id), what));
    }
    let trusted = crate::gltf::planted(TRUSTS_DECLARED);
    if let Some(own) = own.filter(|_| !trusted && below) {
        let finest = chunk.children.iter().map(|c| c.error).fold(0.0, f64::max);
        let measured = apart(tree, chunk, &own, &kids)?;
        if chunk.error * (1.0 + 1e-9) < measured + finest {
            return Err(Fault {
                code: "chunks.error",
                chunk: Some(chunk.id),
                declared: Some(chunk.error),
                measured: Some(measured),
                what: format!(
                    "chunk {}: it declares an error of {} m, under the {measured} m measured between it and its children plus their largest declared error, {finest} m",
                    chunk.id, chunk.error
                ),
            });
        }
    }
    for (child, shape) in chunk.children.iter().zip(kids) {
        measured(tree, child, shape, read)?;
    }
    Ok(())
}

pub(crate) fn checked(bytes: &[u8], read: Read<'_>) -> Result<Tree, Fault> {
    let tree = parse(bytes)?;
    ordered(&tree.root)?;
    let root = loaded(&tree, &tree.root, read)?;
    measured(&tree, &tree.root, root, read)?;
    Ok(tree)
}

pub fn probe(bytes: &[u8], sha: &str, read: Read<'_>) -> Value {
    match checked(bytes, read) {
        Ok(tree) => {
            let mut chunks = 0u64;
            tree.root.each(&mut |_| chunks += 1);
            json!({"sha256": sha, "layout": LAYOUT, "payload": tree.payload.name(),
                   "origin": tree.origin, "chunks": chunks})
        }
        Err(fault) => fault.entry(sha),
    }
}
