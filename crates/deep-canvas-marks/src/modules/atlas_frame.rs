use std::sync::Arc;

use deep_canvas::registry::Registrar;
use deep_canvas::schedule::core_ops::{Datum, Edit, Edits};
use deep_canvas::schedule::{OpError, Val, View};
use serde_json::{json, Map, Value};

use super::refused;

fn atlas_frame(v: &mut View<'_>) -> Result<(), OpError> {
    let t = v.t()?;
    let id = v.id().unwrap_or_default();
    let doc = v.document()?;
    let empty = Map::new();
    let doc = doc.as_object().unwrap_or(&empty);
    let items = doc
        .get("items")
        .and_then(Value::as_object)
        .unwrap_or(&empty);
    let shown = crate::atlas::apply(doc, items, t).map_err(refused)?;
    let tile = shown
        .as_ref()
        .and_then(|s| s.get(id))
        .and_then(|i| i.pointer("/params/columns/tile"))
        .cloned();
    let edits = tile
        .into_iter()
        .map(|tile| Edit {
            add: false,
            path: ["params", "columns", "tile"].map(str::to_string).to_vec(),
            value: Datum::Typed(Val::Json(Arc::new(tile))),
        })
        .collect();
    v.write("marks2d.atlas_frame", Val::typed(Edits(edits)))
}

pub(super) fn register(r: &mut Registrar) {
    r.contribution(
        "marks2d.atlas_frame",
        "fields",
        "item",
        "geometry",
        "items",
        "core.fields",
    );
    r.operator(
        "atlas_frame",
        "items",
        &["self", "refs", "t"],
        &["marks2d.atlas_frame"],
    )
    .applies(|_, _, item| crate::atlas::animates(item))
    .run(atlas_frame);
    r.fixture("hearth", hearth_board(), None)
        .fixture_assets(vec![ATLAS_PNG.to_vec()])
        .sidecar(json!({
            "checks": [{"kind": "document.validate"}],
            "oracles": ["analytic"],
            "codes": ["unknown_kind"],
        }));
}

const ATLAS_PNG: &[u8] = &[
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    0x00, 0x00, 0x00, 0x08, 0x00, 0x00, 0x00, 0x04, 0x08, 0x06, 0x00, 0x00, 0x00, 0xb3, 0xcd, 0x7e,
    0xf0, 0x00, 0x00, 0x00, 0x16, 0x49, 0x44, 0x41, 0x54, 0x78, 0xda, 0x63, 0xf8, 0xdf, 0xc0, 0xf0,
    0x1f, 0x19, 0x33, 0x34, 0xfc, 0x47, 0xc5, 0xb4, 0x57, 0x00, 0x00, 0x79, 0x50, 0x4f, 0xc1, 0xca,
    0x68, 0xa1, 0xde, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
];

fn hearth_board() -> Value {
    json!({
        "format": 1, "profile": "board", "title": "Hearth", "size": [64, 64], "transport": {"span": "1s"},
        "description": "A hearth whose atlas row plays its two cells: the marks2d module's atlas fixture.",
        "items": {"hearth": {"id": "hearth", "kind": "marks@1", "name": "Hearth", "order": "a0",
            "at": {"pos": [16, 16, 0]},
            "params": {"mark": "image", "n": 1,
                "atlas": {"asset": deep_canvas::canon::sha256_hex(ATLAS_PNG), "cell": [4, 4], "margin": [0, 0], "separation": [0, 0]},
                "grid": {"shape": "square", "cell": [4, 4]},
                "columns": {
                    "cx": {"dtype": "i32", "len": 1, "data": "AAAAAA=="},
                    "cy": {"dtype": "i32", "len": 1, "data": "AAAAAA=="},
                    "tile": {"dtype": "u16", "len": 1, "data": "AAA="},
                    "flip": {"dtype": "u8", "len": 1, "data": "AA=="},
                    "frames": {"dtype": "u8", "len": 1, "data": "Ag=="},
                    "frame_rate": {"dtype": "str", "len": 1, "data": ["2"]}}}}}
    })
}

#[cfg(test)]
mod atlas_frames {
    use deep_canvas::registry::{BuildSet, Registry};
    use deep_canvas::schedule::{default_view, Options, Scheduler, Session};
    use serde_json::json;

    use crate::modules::{data, look, marks2d, text, tokens, Drawing};
    use crate::scene::{Mark, Palette};

    #[test]
    fn a_scheduled_frame_draws_an_animated_atlas_row_at_its_time() {
        let mut registry = Registry::new(BuildSet::R1);
        for m in [text(), look(), data(), marks2d()] {
            registry = registry.with(m);
        }
        let sealed = registry.seal().expect("seals");
        let doc = json!({"format": 1, "profile": "film", "title": "Hearth", "description": "d", "size": [8, 8],
            "layers": {"main": {"writer": "agent:t", "title": "Main", "order": "a0"}},
            "items": {"hearth": {"id": "hearth", "kind": "marks@1", "layer": "main", "name": "Hearth", "order": "a0",
                "at": {"pos": [2, 2, 0]},
                "params": {"mark": "image", "n": 1,
                    "atlas": {"asset": "0".repeat(64), "cell": [4, 4], "margin": [0, 0], "separation": [0, 0]},
                    "grid": {"shape": "square", "cell": [4, 4]},
                    "columns": {
                        "cx": {"dtype": "i32", "len": 1, "data": "AAAAAA=="},
                        "cy": {"dtype": "i32", "len": 1, "data": "AAAAAA=="},
                        "tile": {"dtype": "u16", "len": 1, "data": "AAA="},
                        "flip": {"dtype": "u8", "len": 1, "data": "AA=="},
                        "frames": {"dtype": "u8", "len": 1, "data": "Ag=="},
                        "frame_rate": {"dtype": "str", "len": 1, "data": ["2"]}}}}}});
        let mut s = Scheduler::new(&sealed, Options::default());
        let palette: Palette = [
            ("ground".to_string(), [255, 255, 255]),
            ("ink".to_string(), [0, 0, 0]),
        ]
        .into();
        let mut session = Session::new(0, tokens(&palette));
        session.load(&mut s, &doc);
        let mut cell_at = |t: i64| {
            session.frame(&mut s, t, &default_view(&doc));
            let drawing = session
                .value(&s, "marks2d.frame", None)
                .and_then(|v| v.as_typed::<Drawing>())
                .expect("a drawing");
            drawing
                .frame
                .layers
                .iter()
                .flat_map(|l| &l.marks)
                .find_map(|d| match &d.mark {
                    Mark::Image { tile: Some(c), .. } => Some(c.index),
                    _ => None,
                })
                .expect("the hearth's atlas mark")
        };
        assert_eq!(cell_at(0), 0, "at 0 s the row draws its first frame's cell");
        assert_eq!(
            cell_at(705_600_000 * 3 / 5),
            1,
            "at 0.6 s, 2 frames a second, it draws its second frame's cell"
        );
    }
}
