use base64::{engine::general_purpose::STANDARD as B64, Engine as _};
use serde_json::{json, Map, Value};

use super::*;

struct Unseen;

impl Screens for Unseen {
    fn boxes(&mut self, _: &Value, _: [f64; 2]) -> Result<BTreeMap<String, Box4>, Value> {
        unimplemented!()
    }
    fn frame(&mut self, _: &[Value], _: &Value, _: [f64; 2], _: f64) -> Option<String> {
        unimplemented!()
    }
    fn recording(&mut self, _: &[String]) -> Option<String> {
        unimplemented!()
    }
    fn texts(&mut self, _: &Value, _: [f64; 2]) -> Result<BTreeMap<String, String>, Value> {
        unimplemented!()
    }
    fn colors(&mut self, _: &Value, _: [f64; 2]) -> Result<(Rgb, BTreeMap<String, Rgb>), Value> {
        unimplemented!()
    }
    fn replay(&mut self, _: &Value) -> Result<(), Value> {
        unimplemented!()
    }
    fn posed(&mut self, _: i64, _: &[String]) -> Posed {
        unimplemented!()
    }
}

#[test]
fn a_level_that_reads_the_clock_is_refused_in_a_journey_and_in_a_live_shell() {
    let piece = crate::clock::tests::reader(json!({}));
    let doc = |items: &Value| json!({"size": [1280, 720], "items": items});
    let names = [
        "title",
        "settings",
        "levels",
        "pause",
        "game_over",
        "credits",
    ];
    let screens: Map<String, Value> = names
        .iter()
        .map(|name| (name.to_string(), json!({"doc": doc(&json!({}))})))
        .collect();
    let params =
        json!({"screens": screens, "levels": [{"doc": doc(&piece["items"]), "done": "r.stop"}]});
    let game = doc(&json!({"game": {"kind": "shell@1", "params": params}}));
    let shell = Shell::of(&game, &|_| None).expect("the shell");
    let stored = |sha: &str| B64.decode(piece["assets"][sha].as_str()?).ok();
    for live in [false, true] {
        let mut screens = Unseen;
        let mut run = Run::new(
            &shell,
            &stored,
            &mut screens,
            Plants::default(),
            [1280.0, 720.0],
        );
        run.live = live;
        let refusal = run.load(0, None).expect_err("a level with no clock");
        let said = refusal.to_string();
        assert!(said.contains("neither a clock script"), "{said}");
    }
}
