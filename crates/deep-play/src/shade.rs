use std::cell::RefCell;
use std::collections::BTreeMap;
use std::rc::Rc;
use std::sync::Arc;

use deep_canvas::columns::baked::Arrays;
use deep_canvas::contributed;
use deep_canvas::registry::SealedOutline;
use deep_canvas_scene3d::contributed::Fills;
use deep_canvas_scene3d::memo::Files;
use deep_canvas_scene3d::scene::Labels;
use deep_canvas_scene3d::shade::{self, Handles, Planted};
use deep_logic::piece::{check_in, History, Piece};
use deep_logic::services::{Kind, Service};
use deep_logic::world::{track_of, Entry, Record, World};
use serde_json::{json, Map, Value};

pub const KINDS: [Kind; 2] = [
    Kind {
        fuel: shade::FUEL_LIT,
        most: shade::MAX_PER_STEP,
    },
    Kind {
        fuel: shade::FUEL_FOOTPRINT,
        most: shade::MOST_FOOTPRINTS,
    },
];

fn items(form: &Value) -> impl Iterator<Item = &Value> {
    let items = form.get("items").and_then(Value::as_object);
    items.into_iter().flatten().map(|(_, i)| i)
}

pub fn asked(form: &Value) -> bool {
    items(form).any(|i| {
        let services = i.pointer("/params/services");
        services.is_some_and(|s| s.get(shade::NAME).is_some())
    })
}

fn names(v: &Value, name: &str, sha: &str) -> bool {
    match v {
        Value::String(s) => s == name || s == sha,
        Value::Array(a) => a.iter().any(|v| names(v, name, sha)),
        Value::Object(o) => o.values().any(|v| names(v, name, sha)),
        _ => false,
    }
}

pub fn drawn_assets(form: &Value) -> Vec<String> {
    let listed = form.get("assets").and_then(Value::as_object);
    (listed.into_iter().flatten())
        .filter_map(|(name, a)| Some((name, a.get("sha256")?.as_str()?)))
        .filter(|(name, sha)| {
            items(form)
                .filter(|i| i["kind"] != deep_logic::module::INTERFACE)
                .any(|i| names(&i["params"], name, sha))
        })
        .map(|(_, sha)| sha.to_string())
        .collect()
}

struct Ahead {
    world: World,
    rec: Record,
    piece: Rc<Piece>,
}

impl Ahead {
    fn new(piece: Piece, track: &[Value]) -> Option<Ahead> {
        let entries: Vec<Entry> = track.iter().filter_map(Entry::parse).collect();
        let piece = Rc::new(piece);
        let mut rec = Record::default();
        let world = World::new(
            piece.clone(),
            track_of(&entries),
            false,
            Default::default(),
            &mut rec,
            None,
        )
        .ok()?;
        Some(Ahead { world, rec, piece })
    }

    fn after(&mut self, t: i64) -> (i64, Arrays) {
        let step = self.piece.items.first().map_or(1, |i| i.step.max(1));
        let next = t.div_euclid(step) + 1;
        self.world.run_through(next * step, &mut self.rec);
        let arrays = deep_logic::bake::read::written_at(&self.rec, &self.piece, next);
        (next * step, arrays.into_iter().collect())
    }
}

fn shown(form: &Value, t: i64, seen: &Arrays) -> Value {
    let mut doc = form.clone();
    let written: Map<String, Value> = (seen.iter())
        .map(|(name, a)| (name.clone(), a.to_json()))
        .collect();
    if let Some(o) = doc.as_object_mut() {
        if let Some(all) = (o.entry("arrays").or_insert_with(|| json!({}))).as_object_mut() {
            all.extend(written);
        }
    }
    deep_canvas_physics::written::write(&mut doc, t, None);
    doc
}

pub fn service(
    outlines: &[SealedOutline],
    fills: &[contributed::Sealed],
    form: &Value,
    track: &[Value],
    read: &dyn Fn(&str) -> Option<Vec<u8>>,
    planted: Option<&str>,
) -> Service {
    let none = Value::Null;
    let form = if asked(form) { form } else { &none };
    let assets: BTreeMap<String, Vec<u8>> = drawn_assets(form)
        .into_iter()
        .filter_map(|sha| read(&sha).map(|b| (sha, b)))
        .collect();
    let shaded = Planted::named(planted);
    let ahead = (planted == Some(shade::NEXT_POSE))
        .then(|| {
            let services = [
                crate::cast::service(form, track, false),
                crate::cast::sync_service(form, track, false),
                service(outlines, fills, form, track, read, None),
            ];
            let piece = crate::logic::piece_json(form)?;
            let piece = check_in(
                &piece,
                &Default::default(),
                &mut History::new(),
                read,
                &services,
            )
            .ok()?;
            Ahead::new(piece, track)
        })
        .flatten()
        .map(RefCell::new);
    let (handles, look) = (Handles::of(form), shade::colorless(form));
    let form = form.clone();
    let (outlines, fills) = (outlines.to_vec(), fills.to_vec());
    let size = [0, 1].map(|i| {
        form["size"][i]
            .as_u64()
            .unwrap_or(1)
            .min(u64::from(u16::MAX)) as u16
    });
    let files = Arc::<Files>::default();
    let seeing = move |t: i64, asked: &[u8], seen: &Arrays| {
        let ahead = ahead.as_ref().map(|a| a.borrow_mut().after(t));
        let (t, seen) = ahead.as_ref().map_or((t, seen), |(t, a)| (*t, a));
        let doc = shown(&form, t, seen);
        let read = |sha: &str| assets.get(sha).cloned();
        let fills = Fills {
            outlines: &outlines,
            module: &fills,
            planted: None,
            memo: None,
            clock_ms: None,
            logic: Some(seen),
            bake: None,
        };
        let (scene, _) = crate::scene::evaluate_in(
            &doc,
            t,
            look.clone(),
            size,
            &mut Labels::reading(files.clone()),
            &read,
            fills,
        )
        .map_err(|r| format!("the scene at t {t} is refused: {r:?}"))?;
        shade::answer(&scene, &handles, asked, shaded)
    };
    Service {
        name: shade::NAME.into(),
        request: shade::REQUEST as u32,
        result: shade::RESULT as u32,
        max_per_step: shade::MAX_PER_STEP,
        fuel_per_request: shade::FUEL_LIT,
        answer: Rc::new(|_, _| Err("light.shade@1 answers from the poses a frame draws".into())),
        frozen: None,
        seeing: Some(Rc::new(seeing)),
        kinds: &KINDS,
    }
}
