use deep_canvas_marks::look::Look;
use deep_canvas_marks::places::View;
use deep_canvas_marks::scene::{self, Palette, Planted, Record, Type};
use serde_json::{Map, Value};

use super::{items_at, Request};
use crate::graphs::{self, Board, Graphs};
use crate::{palette_of, refused};

pub fn label_board(
    doc: &Map<String, Value>,
    look: &Look,
    t: i64,
    vectors: &crate::Vectors,
    (base, planted): (f64, Planted),
) -> Result<Board, Value> {
    let (items, graphs, _) = items_at(
        doc,
        t,
        vectors,
        deep_canvas_vector::Write::Honest,
        (Default::default(), &Default::default()),
    )?;
    let mut bare = items.clone();
    bare.retain(|_, i| i["kind"] != "label@1");
    let theme = crate::Theme::Light;
    let record = Record {
        pinned: t,
        ..Record::default()
    };
    let under = scene::frame_planted(
        doc,
        &bare,
        (palette_of(look, theme), crate::type_of(look, theme)),
        &record,
        base,
        planted,
    )
    .map_err(|r| refused(r.code, &r.path))?;
    let ty = crate::type_of(look, theme);
    graphs::board(doc, &items, &graphs, (&under, ty), base)
}

pub(super) fn laid(
    req: &Request,
    items: &Map<String, Value>,
    graphs: &Graphs,
    look: (&Palette, &Type),
    record: &Record,
    bare: &mut Map<String, Value>,
) -> Result<(), Value> {
    let (base, at) = match graphs::counts(&req.doc) {
        true => {
            let bucket = deep_canvas_graph::labels::bucket(req.view.zoom, 1.0);
            let seen = View {
                within: req.view.rect,
                ..req.view.placed()
            };
            (graphs::stop_zoom(bucket), seen)
        }
        false => (1.0, 1.0.into()),
    };
    let under = scene::frame_planted(&req.doc, bare, look, record, base, req.planted)
        .map_err(|r| refused(r.code, &r.path))?;
    let mut board = graphs::board(&req.doc, items, graphs, (&under, look.1), base)?;
    board.draw(bare, req.labels, &at);
    Ok(())
}
