use std::cell::RefCell;
use std::collections::BTreeMap;
use std::rc::Rc;

use serde_json::{json, Map, Value};
use sha2::{Digest, Sha256};

use crate::piece::{refusal, Item, Read, Shape};
use crate::planted::Planted;
use crate::services::Service;
use crate::world::Entry;

pub const SERVICE: &str = "gen.ask@1";
pub const ASSET_BYTES: u32 = 40;
const REQUEST: u32 = 72;
const RESULT: u32 = 8;
const MAX_PER_STEP: u32 = 16;
const FUEL_PER_REQUEST: i64 = 100;
const TEXT_MAX: usize = 800;
const SLOTS_MAX: usize = 8;
const TYPED_MAX: u64 = 200;
const AMOUNT_UNITS: [&str; 2] = ["usd", "gpu_hours"];
const STATES: [&str; 3] = ["ready", "refused", "failed"];

pub type Asks = Rc<RefCell<Vec<Value>>>;

#[derive(Clone, Debug)]
enum Slot {
    List(Vec<Value>),
    Bounded(f64, f64),
    Typed(String, usize),
}

#[derive(Clone, Debug)]
pub struct Template {
    name: String,
    text: String,
    slots: Vec<(String, Slot)>,
    fallback: String,
    typed: Option<Typed>,
}

#[derive(Clone, Debug)]
struct Typed {
    slot: String,
    control: String,
    max: usize,
}

#[derive(Clone, Debug)]
struct Image {
    id: String,
    template: String,
    request: String,
}

#[derive(Debug, Default)]
pub struct Pictures {
    fallbacks: BTreeMap<String, String>,
    typed: BTreeMap<String, Typed>,
    images: Vec<Image>,
    pub asks: Asks,
}

fn refused(template: &str, what: String) -> Value {
    refusal("live", what, json!({"template": template}))
}

fn slot_of(v: &Value) -> Option<Slot> {
    match v {
        Value::Array(a) if !a.is_empty() && a.iter().all(|x| x.is_string() || x.is_number()) => {
            Some(Slot::List(a.clone()))
        }
        Value::Object(o) if o.contains_key("typed") => {
            let control = o.get("typed")?.as_str()?;
            let max = o
                .get("max")?
                .as_u64()
                .filter(|m| (1..=TYPED_MAX).contains(m))?;
            (o.len() == 2).then(|| Slot::Typed(control.to_string(), max as usize))
        }
        Value::Object(o) => {
            let (min, max) = (o.get("min")?.as_f64()?, o.get("max")?.as_f64()?);
            (o.len() == 2 && min.is_finite() && max.is_finite() && min <= max)
                .then_some(Slot::Bounded(min, max))
        }
        _ => None,
    }
}

fn named(text: &str) -> Vec<&str> {
    let mut out = Vec::new();
    let mut rest = text;
    while let Some(open) = rest.find('{') {
        let after = &rest[open + 1..];
        let Some(close) = after.find('}') else { break };
        out.push(&after[..close]);
        rest = &after[close + 1..];
    }
    out
}

fn amount_of(v: &Value) -> bool {
    v.as_object().is_some_and(|o| {
        !o.is_empty()
            && o.iter().all(|(unit, n)| {
                AMOUNT_UNITS.contains(&unit.as_str())
                    && n.as_f64().is_some_and(|n| n.is_finite() && n >= 0.0)
            })
    })
}

fn rules_of(t: &Value) -> Option<&'static str> {
    let kind = |v: &Value| v.as_str().is_some_and(|s| !s.is_empty());
    if !t
        .get("rules")
        .is_none_or(|r| r.as_array().is_some_and(|a| a.iter().all(kind)))
    {
        return Some("rules lists the check kinds each answer passes before it's shown");
    }
    if !t.get("safety").is_none_or(kind) {
        return Some(
            "safety names the check kind that reads each answer before it's shown, or none",
        );
    }
    let cap_ok = t.get("cap").is_none_or(|c| {
        c.as_object().is_some_and(|o| {
            o.iter()
                .all(|(k, v)| (k == "session" || k == "day") && amount_of(v))
        })
    });
    (!cap_ok).then_some(
        "cap is {session, day}, each an amount {usd, gpu_hours} of at least one, none negative",
    )
}

pub(crate) struct Checking<'a> {
    pub holds: &'a dyn Fn(&str) -> bool,
    pub text: &'a dyn Fn(&str) -> bool,
    pub sources: &'a BTreeMap<String, Read>,
    pub typed_unchecked: bool,
}

fn typed_of(
    name: &str,
    t: &Value,
    slots: &[(String, Slot)],
    c: &Checking,
) -> Result<Option<Typed>, Value> {
    let typed: Vec<Typed> = slots
        .iter()
        .filter_map(|(slot, s)| match s {
            Slot::Typed(control, max) => Some(Typed {
                slot: slot.clone(),
                control: control.clone(),
                max: *max,
            }),
            _ => None,
        })
        .collect();
    let no =
        |slot: &str, what: String| refusal("live", what, json!({"template": name, "slot": slot}));
    let Some(first) = typed.first() else {
        return Ok(None);
    };
    if typed.len() > 1 {
        let what = format!(
            "live template {name}: slot {} is a second typed slot, and a template takes one",
            typed[1].slot
        );
        return Err(no(&typed[1].slot, what));
    }
    if !(c.text)(&first.control) {
        let what = format!("live template {name}: typed slot {} reads {}, which isn't a text control the piece declares", first.slot, first.control);
        return Err(no(&first.slot, what));
    }
    let safety = t
        .get("safety")
        .and_then(Value::as_str)
        .filter(|s| *s != "none");
    if safety.is_none() && !c.typed_unchecked {
        let what = format!("live template {name}: slot {} takes a player's typed words, so the template names a safety check that reads each answer before it's shown", first.slot);
        return Err(no(&first.slot, what));
    }
    Ok(Some(first.clone()))
}

fn template_of(name: &str, t: &Value, c: &Checking) -> Result<Template, Value> {
    let (holds, sources) = (c.holds, c.sources);
    let no = |what: &str| refused(name, format!("live template {name}: {what}"));
    let text = t
        .get("template")
        .and_then(Value::as_str)
        .ok_or_else(|| no("template is its prompt text"))?;
    if text.chars().count() > TEXT_MAX {
        return Err(no(&format!(
            "its text is {} characters, past {TEXT_MAX}",
            text.chars().count()
        )));
    }
    let given = t
        .get("slots")
        .and_then(Value::as_object)
        .ok_or_else(|| no("slots maps each slot's name to a list of values or {min, max}"))?;
    if given.len() > SLOTS_MAX {
        return Err(no(&format!(
            "it declares {} slots, past {SLOTS_MAX}",
            given.len()
        )));
    }
    let mut slots = Vec::new();
    for (slot, v) in given {
        let s = slot_of(v).ok_or_else(|| {
            no(&format!(
                "slot {slot} is a list of values, {{min, max}} with min at most max, or {{typed: <text control>, max: 1 to {TYPED_MAX}}}"
            ))
        })?;
        slots.push((slot.clone(), s));
    }
    if let Some(stray) = named(text)
        .into_iter()
        .find(|n| !slots.iter().any(|(s, _)| s == n))
    {
        return Err(no(&format!(
            "its text names {{{stray}}}, a slot it doesn't declare"
        )));
    }
    let whole =
        |v: Option<&Value>, most: u64| v.and_then(Value::as_u64).filter(|n| (1..=most).contains(n));
    let size = t.get("size").and_then(Value::as_array);
    if !size.is_some_and(|s| s.len() == 2 && s.iter().all(|n| whole(Some(n), 16_384).is_some())) {
        return Err(no("size is [w, h] in px"));
    }
    whole(t.get("per_minute"), 65_535).ok_or_else(|| no("per_minute is 1 to 65,535"))?;
    if let Some(what) = rules_of(t) {
        return Err(no(what));
    }
    let typed = typed_of(name, t, &slots, c)?;
    let fallback = t.get("fallback").and_then(Value::as_str).ok_or_else(|| {
        no("it names no fallback asset, and a live picture never plays without one")
    })?;
    if !holds(fallback) {
        return Err(no(&format!(
            "the piece carries no fallback asset {fallback}"
        )));
    }
    let asset_source = matches!(
        sources.get(&format!("reading:{name}")),
        Some(Read::Reading {
            shape: Shape::Asset,
            ..
        })
    );
    if !asset_source {
        return Err(no(&format!(
            "its answers arrive on the source {name}, which the piece declares with shape asset"
        )));
    }
    Ok(Template {
        name: name.to_string(),
        text: text.to_string(),
        slots,
        fallback: fallback.to_string(),
        typed,
    })
}

pub(crate) fn templates(live: Option<&Value>, c: &Checking) -> Result<Vec<Template>, Vec<Value>> {
    let Some(live) = live else {
        return Ok(Vec::new());
    };
    let map = live.as_object().ok_or_else(|| {
        vec![refused(
            "",
            "live maps each template's name to {template, slots, size, per_minute, fallback}"
                .into(),
        )]
    })?;
    let (ok, bad): (Vec<_>, Vec<_>) = map
        .iter()
        .map(|(name, t)| template_of(name, t, c))
        .partition(Result::is_ok);
    if bad.is_empty() {
        Ok(ok.into_iter().filter_map(Result::ok).collect())
    } else {
        Err(bad.into_iter().filter_map(Result::err).collect())
    }
}

pub(crate) fn refused_in(
    item: &str,
    templates: &[Template],
    seats: u32,
    services: &[(String, u32)],
    planted: &Planted,
) -> Option<Value> {
    let in_match = templates
        .first()
        .filter(|_| seats >= 2 && !planted.live_in_match_admitted);
    if let Some(t) = in_match {
        return Some(refused(
            &t.name,
            format!("{item} declares the live template {}, and a piece with live templates can't play in a match: its pictures have no path between copies", t.name),
        ));
    }
    (templates.is_empty() && services.iter().any(|(s, _)| s == SERVICE)).then(|| {
        refusal(
            "services",
            format!("{item} asks {SERVICE} with no live template to name"),
            json!({"service": SERVICE}),
        )
    })
}

fn text_of(v: &Value) -> String {
    match v {
        Value::String(s) => s.clone(),
        other => other.to_string(),
    }
}

fn number(n: f64) -> Value {
    if n.fract() == 0.0 && n.abs() < 1e15 {
        json!(n as i64)
    } else {
        json!(n)
    }
}

fn picked(slot: &Slot, v: f64, unchecked: bool) -> Option<Value> {
    match slot {
        Slot::List(list)
            if v.is_finite() && v.fract() == 0.0 && v >= 0.0 && (v as usize) < list.len() =>
        {
            Some(list[v as usize].clone())
        }
        Slot::Bounded(min, max) if v.is_finite() && *min <= v && v <= *max => Some(number(v)),
        Slot::Typed(..) => None,
        _ if unchecked => Some(number(v)),
        _ => None,
    }
}

fn decoded(
    templates: &[Template],
    request: &[u8],
    unchecked: bool,
) -> Option<(String, Map<String, Value>, String)> {
    let index = u32::from_le_bytes(request[..4].try_into().ok()?) as usize;
    let t = templates.get(index)?;
    let mut slots = Map::new();
    let mut prompt = t.text.clone();
    for (j, (name, slot)) in t.slots.iter().enumerate() {
        if matches!(slot, Slot::Typed(..)) {
            slots.insert(name.clone(), json!(""));
            continue;
        }
        let at = 8 + 8 * j;
        let v = f64::from_le_bytes(request[at..at + 8].try_into().ok()?);
        let value = picked(slot, v, unchecked)?;
        prompt = prompt.replace(&format!("{{{name}}}"), &text_of(&value));
        slots.insert(name.clone(), value);
    }
    Some((t.name.clone(), slots, prompt))
}

pub(crate) fn service(
    item: &str,
    templates: Vec<Template>,
    max: u32,
    step: i64,
    asks: Asks,
    unchecked: bool,
) -> Service {
    let item = item.to_string();
    Service {
        name: SERVICE.into(),
        request: REQUEST,
        result: RESULT,
        max_per_step: MAX_PER_STEP,
        fuel_per_request: FUEL_PER_REQUEST,
        answer: Rc::new(move |t, requests| {
            let k = t.div_euclid(step.max(1));
            let mut out = Vec::with_capacity(requests.len() / REQUEST as usize * RESULT as usize);
            for (i, r) in requests.chunks(REQUEST as usize).enumerate() {
                let number = (1 + i as i64 + i64::from(max) * k) as u32;
                let state: u32 = match decoded(&templates, r, unchecked) {
                    Some((template, slots, prompt)) => {
                        asks.borrow_mut().push(
                            json!({"item": item, "template": template, "request": number,
                            "step": k, "slots": slots, "prompt": prompt}),
                        );
                        0
                    }
                    None => 1,
                };
                out.extend(number.to_le_bytes());
                out.extend(state.to_le_bytes());
            }
            Ok(out)
        }),
        frozen: None,
        seeing: None,
        kinds: &[],
    }
}

pub(crate) fn bound(
    item: &str,
    services: &[crate::services::Service],
    declared: &[(String, u32)],
    templates: &[Template],
    step: i64,
    asks: &Asks,
    planted: &Planted,
) -> Vec<Service> {
    let mut out = services.to_vec();
    if let Some((_, max)) = declared.iter().find(|(s, _)| s == SERVICE) {
        if !templates.is_empty() {
            out.push(service(
                item,
                templates.to_vec(),
                *max,
                step,
                asks.clone(),
                planted.gen_ask_unchecked,
            ));
        }
    }
    out
}

pub(crate) fn pictures(
    piece: &Value,
    templates: &[Template],
    items: &[Item],
    asks: Asks,
) -> Result<Option<Rc<Pictures>>, Value> {
    let images = match piece.get("images") {
        None if templates.is_empty() => return Ok(None),
        None => Vec::new(),
        Some(v) => {
            let map = v
                .as_object()
                .ok_or_else(|| bad_image("", "images maps each image's ID to {live, request}"))?;
            let mut out = Vec::new();
            for (id, s) in map {
                let template = s
                    .get("live")
                    .and_then(Value::as_str)
                    .filter(|t| templates.iter().any(|x| &x.name == t));
                let Some(template) = template else {
                    return Err(bad_image(
                        id,
                        "live names a live template one of the piece's items declares",
                    ));
                };
                let request = s
                    .get("request")
                    .and_then(Value::as_str)
                    .filter(|r| i32_write(items, r));
                let Some(request) = request else {
                    return Err(bad_image(
                        id,
                        "request names an i32 write, <item>.<write>, holding the request's number",
                    ));
                };
                out.push(Image {
                    id: id.clone(),
                    template: template.into(),
                    request: request.into(),
                });
            }
            out
        }
    };
    let twice = templates
        .iter()
        .enumerate()
        .find(|(i, t)| templates[..*i].iter().any(|x| x.name == t.name));
    if let Some((_, t)) = twice {
        return Err(json!({"ok": false, "code": "bad_input", "template": t.name,
            "what": format!("two logic items declare the live template {}; a template's name is its source's and unique in a piece", t.name)}));
    }
    let fallbacks = templates
        .iter()
        .map(|t| (t.name.clone(), t.fallback.clone()))
        .collect();
    let typed = templates
        .iter()
        .filter_map(|t| Some((t.name.clone(), t.typed.clone()?)))
        .collect();
    Ok(Some(Rc::new(Pictures {
        fallbacks,
        typed,
        images,
        asks,
    })))
}

fn bad_image(id: &str, what: &str) -> Value {
    json!({"ok": false, "code": "bad_input", "image": id, "what": format!("images {id}: {what}")})
}

fn i32_write(items: &[Item], path: &str) -> bool {
    let Some((id, name)) = path.split_once('.') else {
        return false;
    };
    items
        .iter()
        .find(|i| i.id == id)
        .and_then(|i| i.writes.iter().find(|w| w.name == name))
        .is_some_and(|w| w.ty.name() == "i32")
}

pub fn asset_value(v: &Value) -> Option<Vec<u8>> {
    let o = v.as_object()?;
    let request = u32::try_from(o.get("request")?.as_u64()?).ok()?;
    let named = o.get("state")?.as_str()?;
    let state = STATES.iter().position(|s| *s == named)? as u32;
    let mut out = request.to_le_bytes().to_vec();
    out.extend(state.to_le_bytes());
    match o.get("sha256") {
        Some(Value::String(h)) if h.len() == 64 => {
            for i in (0..64).step_by(2) {
                out.push(u8::from_str_radix(&h[i..i + 2], 16).ok()?);
            }
        }
        None | Some(Value::Null) if state != 0 => out.extend([0; 32]),
        _ => return None,
    }
    Some(out)
}

pub fn fits_asset(b: &[u8]) -> bool {
    b.len() == ASSET_BYTES as usize && u32::from_le_bytes([b[4], b[5], b[6], b[7]]) < 3
}

fn hex(b: &[u8]) -> String {
    b.iter().map(|x| format!("{x:02x}")).collect()
}

fn answer(entries: &[Entry], template: &str, request: u64, t: i64) -> Option<String> {
    let source = format!("reading:{template}");
    entries.iter().rev().find_map(|e| {
        let crate::track::Given::Record(b) = &e.value else {
            return None;
        };
        let ours = e.control == source && e.t <= t && b.len() == ASSET_BYTES as usize;
        let ready = ours
            && u64::from(u32::from_le_bytes([b[0], b[1], b[2], b[3]])) == request
            && u32::from_le_bytes([b[4], b[5], b[6], b[7]]) == 0;
        ready.then(|| hex(&b[8..40]))
    })
}

impl Pictures {
    fn frame(
        &self,
        items: &[Item],
        arrays: &Map<String, Value>,
        t: i64,
        entries: &[Entry],
    ) -> (Value, String) {
        let mut images = Map::new();
        let mut drawn = Map::new();
        for image in &self.images {
            let request = arrays
                .get(&image.request)
                .and_then(|a| a.get(0))
                .and_then(Value::as_u64)
                .unwrap_or(0);
            let got = (request > 0)
                .then(|| answer(entries, &image.template, request, t))
                .flatten();
            let sha = got
                .clone()
                .unwrap_or_else(|| self.fallbacks[&image.template].clone());
            drawn.insert(image.id.clone(), json!(sha));
            images.insert(
                image.id.clone(),
                json!({"sha256": sha, "answer": got.is_some()}),
            );
        }
        let written: Map<String, Value> = items
            .iter()
            .flat_map(|i| i.writes.iter().map(move |w| format!("{}.{}", i.id, w.name)))
            .filter_map(|n| Some((n.clone(), arrays.get(&n)?.clone())))
            .collect();
        let bytes =
            serde_json::to_vec(&json!({"arrays": written, "images": drawn})).unwrap_or_default();
        (Value::Object(images), hex(&Sha256::digest(bytes)))
    }

    pub fn draw(&self, items: &[Item], steps: &mut Value, entries: &[Entry]) {
        if self.images.is_empty() {
            return;
        }
        for s in steps.as_array_mut().into_iter().flatten() {
            let t = s["t"].as_i64().unwrap_or(0);
            let Some(arrays) = s["arrays"].as_object() else {
                continue;
            };
            let (images, frame) = self.frame(items, arrays, t, entries);
            s["images"] = images;
            s["frame"] = json!(frame);
        }
    }

    pub fn now(
        &self,
        items: &[Item],
        arrays: &Map<String, Value>,
        t: i64,
        entries: &[Entry],
    ) -> Option<(Value, String)> {
        (!self.images.is_empty()).then(|| self.frame(items, arrays, t, entries))
    }

    pub fn take_asks(&self) -> Vec<Value> {
        std::mem::take(&mut self.asks.borrow_mut())
    }
}

pub fn drawn(piece: &crate::piece::Piece, mut steps: Value, entries: &[Entry]) -> Value {
    if let Some(p) = &piece.pictures {
        p.draw(&piece.items, &mut steps, entries);
    }
    steps
}

pub fn asked(world: &crate::world::World) -> Option<Value> {
    let piece = &world.piece;
    let p = piece.pictures.as_ref()?;
    let mut asks = p.take_asks();
    for a in &mut asks {
        let Some(typed) = a["template"].as_str().and_then(|t| p.typed.get(t)) else {
            continue;
        };
        let step = piece.items.iter().find(|i| a["item"] == i.id.as_str());
        let t = a["step"].as_i64().unwrap_or(0) * step.map_or(0, |i| i.step);
        let committed = world.track.get(&typed.control).and_then(|on| {
            on.iter().rev().find_map(|e| match &e.value {
                crate::world::Given::Text(s) if e.t <= t => Some(s.clone()),
                _ => None,
            })
        });
        let text: String = committed
            .unwrap_or_default()
            .chars()
            .take(typed.max)
            .collect();
        let prompt = a["prompt"]
            .as_str()
            .unwrap_or_default()
            .replace(&format!("{{{}}}", typed.slot), &text);
        a["slots"][&typed.slot] = json!(text);
        a["prompt"] = json!(prompt);
    }
    Some(Value::Array(asks))
}

pub fn sought(world: &crate::world::World, to: i64, out: &mut Value) {
    let piece = &world.piece;
    let Some(p) = &piece.pictures else { return };
    let mut arrays = Map::new();
    for (i, item) in piece.items.iter().enumerate() {
        arrays.extend(crate::world::arrays_json(item, world.write_region(i)));
    }
    let t = to * piece.items.first().map_or(0, |i| i.step);
    if let Some((images, frame)) = p.now(&piece.items, &arrays, t, &world.entries()) {
        out["images"] = images;
        out["frame"] = json!(frame);
    }
}

pub struct StandIn {
    refuse: bool,
    fallback_answers: bool,
    answers: Vec<(String, String, String)>,
}

pub fn stand_in(
    call: &Value,
    stored: &dyn Fn(&str) -> Option<Vec<u8>>,
    endpoint_unchecked: bool,
    fallback_answers: bool,
) -> Result<Option<StandIn>, Value> {
    let Some(live) = call.get("live").filter(|l| !l.is_null()) else {
        return Ok(None);
    };
    let endpoint = live.get("endpoint").filter(|e| !e.is_null());
    if let Some(e) = endpoint.filter(|e| *e != "stand-in" && !endpoint_unchecked) {
        let named = e.as_str().map_or_else(|| e.to_string(), str::to_string);
        return Err(
            json!({"ok": false, "code": "live.endpoint", "endpoint": named,
            "what": format!("live.endpoint {named}: a play answers its pictures from the stand-in alone, never a live endpoint")}),
        );
    }
    let mut answers = Vec::new();
    for a in live
        .get("answers")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
    {
        let field = |k: &str| a.get(k).and_then(Value::as_str).map(str::to_string);
        let (Some(template), Some(prompt), Some(sha)) =
            (field("template"), field("prompt"), field("sha256"))
        else {
            return Err(json!({"ok": false, "code": "bad_input",
                "what": format!("a recorded answer {a} needs a template, a prompt and a sha256")}));
        };
        if stored(&sha).is_none() {
            return Err(json!({"ok": false, "code": "missing", "hash": sha,
                "what": format!("the recorded picture {sha} isn't in the evidence store")}));
        }
        answers.push((template, prompt, sha));
    }
    Ok(Some(StandIn {
        refuse: live.get("refuse") == Some(&json!(true)),
        fallback_answers,
        answers,
    }))
}

impl StandIn {
    pub fn answer(&self, world: &mut crate::world::World, step: i64) -> Result<Vec<Value>, Value> {
        let Some(Value::Array(asks)) = asked(world) else {
            return Ok(Vec::new());
        };
        let mut log = Vec::new();
        for a in asks {
            let (Some(template), Some(request)) = (a["template"].as_str(), a["request"].as_u64())
            else {
                continue;
            };
            let source = format!("reading:{template}");
            let held = world.track.get(&source).is_some_and(|on| {
                on.iter().any(|e| match &e.value {
                    crate::track::Given::Record(b) if b.len() >= 4 => {
                        u64::from(u32::from_le_bytes([b[0], b[1], b[2], b[3]])) == request
                    }
                    _ => false,
                })
            });
            if held {
                continue;
            }
            let prompt = a["prompt"].as_str().unwrap_or_default();
            let sha = match (self.refuse, self.fallback_answers) {
                (true, true) => world
                    .piece
                    .pictures
                    .as_ref()
                    .and_then(|p| p.fallbacks.get(template).cloned()),
                (true, false) => None,
                _ => self
                    .answers
                    .iter()
                    .find(|(t, p, _)| t == template && p == prompt)
                    .map(|(_, _, s)| s.clone()),
            };
            let state = if sha.is_some() { "ready" } else { "refused" };
            let value = json!({"request": request, "state": state, "sha256": sha});
            let entry = Entry::parse(&json!({"reading": source, "value": value, "as_of": 0, "t": 0, "writer": "plugin"}))
                .ok_or_else(|| json!({"ok": false, "code": "bad_input", "what": format!("the stand-in's answer to request {request}")}))?;
            world.append(entry)?;
            log.push(
                json!({"step": step, "request": request, "template": template, "prompt": prompt,
                "state": state, "sha256": sha}),
            );
        }
        Ok(log)
    }
}
