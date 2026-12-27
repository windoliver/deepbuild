use std::collections::BTreeMap;

use serde_json::{json, Value};

use super::{around, lies_at};

pub const DOC: &str = "01JC0687T00000000000000004";
pub const SECOND: &str = "01JC0687T00000000000000005";
pub const SECONDS: i64 = 705_600_000;

pub fn wide_lamp() -> Value {
    let mut doc = super::lamp([960, 632]);
    doc["items"]["lamp"]["params"]["size"] = json!([0.4, 0.4, 0.4]);
    doc
}

pub fn page(size: [u32; 2], card: [i32; 4], control: &str) -> Value {
    json!({"format": 1, "profile": "board", "title": "Card", "description": "A card you tap.",
        "size": size,
        "requires": {"modules": {"motion": "^1", "input": "^1"}},
        "transport": {"span": "10s", "frame_rate": [60, 1]},
        "controls": {control: {"kind": "toggle", "class": "document", "label": "Tap the card",
            "role": "switch", "default": false, "targets": {"card": "card"}}},
        "items": {"card": {"id": "card", "kind": "rect@1", "name": "card", "order": "a1",
            "params": {"box": card, "paint": {"fill": {"role": "accent"}}}}}})
}

pub struct Panel {
    pub store: super::Store,
    world: Value,
    pub core: super::Side,
    held: BTreeMap<String, Value>,
    on_screen: Value,
}

impl Panel {
    pub fn open(name: &str) -> Panel {
        let store = super::Store::new(name);
        let mut world = super::world(&store.0, DOC);
        world["world"]["docs"][SECOND] = json!({"panel": "main"});
        let world = world["world"].take();
        let core = super::Side::open(world.clone());
        Panel {
            store,
            world,
            core,
            held: Default::default(),
            on_screen: Value::Null,
        }
    }

    pub fn show(&mut self, doc: &str, document: Value) -> Value {
        let before = self.held.insert(doc.to_string(), document.clone());
        let before = before.unwrap_or_default();
        let held = ["items", "controls"].map(|section| before[section].as_object());
        let removes: Vec<&String> = held
            .into_iter()
            .flatten()
            .flat_map(|of| of.keys())
            .collect();
        let call = json!({"call": "deep_show", "session": "s", "doc": doc, "document": document,
            "removes": removes});
        let shown = self.core.line(json!({"call": call}));
        assert_eq!(shown["reply"]["outcome"], "presented", "{shown}");
        self.on_screen = shown["presented"].clone();
        self.on_screen.clone()
    }

    pub fn input(&mut self, doc: Option<&str>, mut event: Value) -> Value {
        let at = event.as_object_mut().and_then(|event| event.remove("at"));
        let mut call = json!({"call": "input", "panel": "main", "event": event, "hid": true});
        if let Some(at) = at {
            call["at"] = at;
        }
        if let Some(doc) = doc {
            call["doc"] = json!(doc);
        }
        let reply = self.core.line(json!({"call": call}))["reply"].take();
        if !reply["presented"].is_null() {
            self.on_screen = reply["presented"].clone();
        }
        reply
    }

    pub fn at(&mut self, doc: &str, seconds: f64, mut event: Value) -> Value {
        event["at"] = json!((seconds * SECONDS as f64) as i64);
        self.input(Some(doc), event)
    }

    pub fn reads(&mut self, name: &str, doc: &str, seconds: f64) -> Value {
        let at = (seconds * SECONDS as f64) as i64;
        let call = json!({"call": name, "panel": "main", "doc": doc, "at": at});
        self.core.line(json!({"call": call}))["reply"].clone()
    }

    pub fn track(&mut self, doc: &str) -> Vec<(f64, String)> {
        let call = json!({"call": {"call": "track", "doc": doc}});
        let reply = self.core.line(call)["reply"].clone();
        written(reply["track"].as_array().into_iter().flatten())
    }

    pub fn plays_its_calls_again(&mut self) {
        self.world["again"] = json!(true);
        let answer = self.core.line(json!({"world": self.world}));
        assert_eq!(answer["ok"], json!(true), "{answer}");
    }

    pub fn tap(&mut self, doc: Option<&str>, [x, y]: [f64; 2], more: Value) -> Value {
        let [_, up] = ["down", "up"].map(|kind| {
            let mut event = more.clone();
            (event["type"], event["pos"]) = (json!(kind), json!([x, y]));
            self.input(doc, event)
        });
        up
    }

    pub fn names(&mut self, at: [f64; 2]) -> String {
        let call = json!({"call": "ask", "panel": "main", "session": "s",
            "words": "What is this?", "pointer": at.map(|side| side * 800.0 / 960.0)});
        let asked = self.core.line(json!({"call": call}));
        let handle = &asked["reply"]["message"]["attachment"]["handles"][0];
        let named = handle.as_str().and_then(|handle| handle.split('#').nth(1));
        named.unwrap_or_else(|| panic!("{asked}")).to_string()
    }

    pub fn takes_taps_on_its_card_alone(&mut self, page: Value) -> [f64; 4] {
        let shown = self.show(DOC, page);
        let drawn = self.drawn(&shown, DOC);
        let [x0, y0, x1, y1] = drawn;
        let [x, y] = middle(drawn);
        for beside in [[x0 - 6.0, y], [x1 + 6.0, y], [x, y0 - 6.0], [x, y1 + 6.0]] {
            let up = self.tap(None, beside, json!({}));
            assert!(
                entered(&up).is_empty(),
                "drawn at {drawn:?}: a tap at {beside:?} is beside the card: {up}"
            );
        }
        for inside in [[x0 + 6.0, y0 + 6.0], [x1 - 6.0, y1 - 6.0], [x, y]] {
            let up = self.tap(None, inside, json!({}));
            assert_eq!(
                entered(&up),
                ["flip"],
                "drawn at {drawn:?}: a tap at {inside:?} is on the card: {up}"
            );
        }
        drawn
    }

    pub fn drags(&mut self, doc: Option<&str>, path: &[[f64; 2]]) -> Value {
        let moves = path[1..].iter().map(|pos| ("move", *pos));
        let up = [("up", path[path.len() - 1])];
        for (kind, pos) in [("down", path[0])].into_iter().chain(moves).chain(up) {
            self.input(doc, json!({"type": kind, "pos": pos}));
        }
        self.on_screen.clone()
    }

    pub fn takes_a_tap_where_a_drag_leaves_its_card(&mut self, page: &str, place: [f64; 4]) {
        let dragged = self.drags(None, &[[600.0, 450.0], [630.0, 465.0], [660.0, 480.0]]);
        let drawn = self.drawn(&dragged, DOC);
        assert!(lies_at(drawn, place), "{page}: {drawn:?}, not {place:?}");
        let up = self.tap(None, middle(drawn), json!({}));
        assert_eq!(entered(&up), ["flip"], "{page}: {up}");
    }

    pub fn view(&mut self) -> image::RgbaImage {
        let call = json!({"call": {"call": "view", "panel": "main"}});
        let reply = self.core.line(call)["reply"].take();
        let sha = reply["snapshot"]["sha256"].as_str();
        super::picture(&self.store.0, sha.expect("the panel's view")).to_rgba8()
    }

    pub fn viewed(&mut self) -> [f64; 4] {
        let view = self.view();
        let (ground, to_points) = (*view.get_pixel(0, 0), 800.0 / f64::from(view.width()));
        around(&view, |p| *p != ground).map(|side| side * to_points)
    }

    pub fn drawn(&self, presented: &Value, doc: &str) -> [f64; 4] {
        let layers = presented["layers"].as_array().expect("the page's layers");
        let of = |l: &&Value| l["doc"] == doc;
        let layer = layers.iter().find(of).expect("the page's layer");
        self.inked(layer["picture"].as_str().expect("the page's picture"))
    }

    pub fn inked(&self, picture: &str) -> [f64; 4] {
        let picture = super::picture(&self.store.0, picture).to_rgba8();
        let to_points = 800.0 / f64::from(picture.width());
        around(&picture, |p| p.0[3] > 127).map(|side| side * to_points)
    }
}

pub fn middle([x0, y0, x1, y1]: [f64; 4]) -> [f64; 2] {
    [(x0 + x1) / 2.0, (y0 + y1) / 2.0]
}

pub fn written<'a>(entries: impl Iterator<Item = &'a Value>) -> Vec<(f64, String)> {
    let told = |entry: &Value| {
        let control = entry["control"].as_str().unwrap_or_default();
        let value = &entry["value"];
        match (entry["seat"]["state"].as_str(), &value["release"]) {
            (Some(state), _) => format!("{} {state}", entry["player"]),
            (_, Value::Number(action)) => format!("{control} lets go of {action}"),
            _ => format!("{control} {}", value["action"].as_u64().unwrap_or(9)),
        }
    };
    let seconds = |entry: &Value| entry["t"].as_i64().unwrap_or_default() as f64 / SECONDS as f64;
    entries.map(|entry| (seconds(entry), told(entry))).collect()
}

pub fn on_the_frame_at(seconds: i64) -> Value {
    json!({"t": seconds * SECONDS, "at": seconds * SECONDS})
}

pub fn entered(reply: &Value) -> Vec<&str> {
    let entries = reply["appended"].as_array().into_iter().flatten();
    entries.filter_map(|e| e["control"].as_str()).collect()
}

pub fn with_camera(mut page: Value, params: Value) -> Value {
    page["camera"] = json!("cam");
    page["items"]["cam"] = json!({"id": "cam", "kind": "camera@1", "name": "cam", "order": "a0",
        "params": params});
    page
}

pub fn seen_through(page: Value, target: [u32; 2], view_width: u32, user: Value) -> Value {
    let [x, y] = target;
    let flat = json!({"projection": "orthographic", "target": [x, y, 0], "view_width": view_width,
        "user": user});
    with_camera(page, flat)
}

pub fn small_card_seen_from(target: [u32; 2]) -> Value {
    let page = page([400, 300], [90, 90, 20, 20], "flip");
    seen_through(page, target, 400, json!({}))
}

pub fn hold(from: &str, to: &str, target: [u32; 2], view_width: u32) -> Value {
    let [x, y] = target;
    json!({"start": from, "end": to, "camera": "cam", "move": "hold", "target": [x, y, 0],
        "view_width": view_width})
}

pub fn switched_on(path: &str, range: [i32; 2]) -> Value {
    json!({"kind": "toggle", "class": "document", "label": "On", "role": "switch",
        "default": true, "binds": [path], "range": range})
}

pub fn picked(mut page: Value, patch: Value) -> Value {
    page["variants"] = json!({"seen": {"default": "near", "options": [
        {"name": "near", "patch": patch}, {"name": "far", "patch": []}]}});
    page["controls"]["pick"] = json!({"kind": "choice", "class": "document", "variant": "seen",
        "label": "Seen", "role": "radiogroup", "default": "near"});
    page
}

pub fn beside_a_block(mut page: Value) -> Value {
    page["requires"]["modules"]["scene3d"] = json!("^1");
    page["items"]["block"] = json!({"id": "block", "kind": "mark.box@1", "name": "block",
        "order": "a2", "role": "decoration", "params": {"size": [40, 40, 40]},
        "at": {"pos": [220, 220, 0]}});
    page
}

pub fn lamp_under(card: [i32; 4], note: [i32; 4]) -> Value {
    let drawn_over = |id: &str, order: &str, area: [i32; 4]| {
        json!({"id": id, "kind": "rect@1", "name": id, "order": order,
            "params": {"box": area, "paint": {"fill": {"role": "muted"}}}})
    };
    let mut lamp = wide_lamp();
    lamp["requires"]["modules"]["marks2d"] = json!("^1");
    lamp["controls"]["over"] = json!({"kind": "toggle", "class": "document",
        "label": "Tap the card", "role": "switch", "default": false, "targets": {"card": "card"}});
    lamp["items"]["card"] = drawn_over("card", "a2", card);
    lamp["items"]["note"] = drawn_over("note", "a3", note);
    lamp
}
