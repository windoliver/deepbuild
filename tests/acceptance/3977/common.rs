#![allow(dead_code)]

use std::rc::Rc;

use base64::{engine::general_purpose::STANDARD as B64, Engine as _};
use deep_logic::piece::{self, History, Piece};
use deep_logic::world::{track_of, Record, World};
use deep_logic::Planted;
use serde_json::{json, Value};

pub fn checked_piece(id: &str, text: &str, params: Value) -> Result<Rc<Piece>, Value> {
    let bytes = wat::parse_str(text).unwrap_or_else(|e| panic!("the program assembles: {e}"));
    let sha = deep_canvas_sandbox::rewrite::hash(&bytes);
    let mut params = params;
    params["program"] = json!(sha);
    let document = json!({"seed": 3977, "assets": {sha: B64.encode(&bytes)}, "items": {id: {"kind": "logic@1", "params": params}}});
    piece::check(&document, &Planted::default(), &mut History::new()).map(Rc::new).map_err(|r| r.0)
}

pub fn started_world(piece: &Rc<Piece>, ring: bool, rec: &mut Record) -> World {
    World::new(piece.clone(), track_of(&[]), ring, Planted::default(), rec, None)
        .unwrap_or_else(|e| panic!("the world starts: {e}"))
}
