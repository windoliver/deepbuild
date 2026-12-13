use std::collections::BTreeMap;

use deep_canvas_marks::dirty::{class_of, Class, Dirty};
use deep_canvas_marks::layout::{solve_items, Kept, Rect4, Refusal};
use deep_text::Shaper;
use serde_json::{json, Map, Value};

const ID: &str = "#4426.9c846860";
const SEQUENCES: u64 = 1_000;
const STEPS: usize = 12;
const PLANTED_SEQUENCES: u64 = 100;
const WORDS: [&str; 10] = [
    "Ready",
    "Blocked",
    "In review",
    "Shipped to the board",
    "A label long enough to wrap onto a second line",
    "42",
    "Owner: the layout",
    "Draft",
    "Waiting on a reading",
    "Done",
];
const LAYOUTS: [&str; 3] = ["row", "column", "grid"];
const ALIGN_MAIN: [&str; 4] = ["start", "center", "end", "between"];
const ALIGN_CROSS: [&str; 4] = ["start", "center", "end", "stretch"];
const SIZINGS: [&str; 3] = ["fixed", "hug", "fill"];
const RESIZES: [&str; 5] = ["start", "end", "both", "center", "scale"];

struct Seeded(u64);

impl Seeded {
    fn next(&mut self) -> u64 {
        self.0 = self.0.wrapping_add(0x9e37_79b9_7f4a_7c15);
        let mut z = self.0;
        z = (z ^ (z >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
        z ^ (z >> 31)
    }

    fn below(&mut self, n: usize) -> usize {
        (self.next() % n as u64) as usize
    }

    fn pick<'a, T>(&mut self, list: &'a [T]) -> &'a T {
        &list[self.below(list.len())]
    }

    fn length(&mut self) -> f64 {
        8.0 + self.below(400) as f64 * 0.375
    }
}

fn text_params(rng: &mut Seeded) -> Value {
    let mut params = json!({"text": rng.pick(&WORDS), "size": rng.pick(&[11.0, 13.0, 17.5])});
    if rng.below(2) == 0 {
        params["box"] = json!({"w": rng.pick(&[80.0, 140.5, 220.0])});
    }
    params
}

fn rect_params(rng: &mut Seeded, width: &str) -> Value {
    json!({"box": [0.0, 0.0, rng.length(), rng.length()], "width": width, "height": "fixed",
           "paint": {"fill": {"role": "ink"}}})
}

fn frame_params(rng: &mut Seeded) -> Value {
    let layout = *rng.pick(&LAYOUTS);
    let mut params = json!({"layout": layout, "gap": rng.pick(&[0.0, 4.0, 12.5]),
                            "padding": rng.pick(&[0.0, 8.0, 3.25]),
                            "align_main": rng.pick(&ALIGN_MAIN), "align_cross": rng.pick(&ALIGN_CROSS)});
    if layout == "grid" {
        params["grid"] = json!({"cols": rng.pick(&[json!(["hug", "hug"]), json!([60, "hug", 40]), json!(["hug", "hug", "hug"])])});
    }
    params
}

fn insert(items: &mut Map<String, Value>, id: &str, kind: &str, parent: Option<&str>, order: String, params: Value) {
    let mut item = json!({"id": id, "kind": kind, "layer": "main", "order": order, "params": params});
    if let Some(parent) = parent {
        item["parent"] = json!(parent);
    }
    items.insert(id.to_string(), item);
}

fn leaf(rng: &mut Seeded, items: &mut Map<String, Value>, id: &str, parent: &str, order: String) {
    match rng.below(3) {
        0 => insert(items, id, "text@1", Some(parent), order, text_params(rng)),
        1 => insert(items, id, "rect@1", Some(parent), order, rect_params(rng, "fixed")),
        _ => {
            let width = *rng.pick(&SIZINGS);
            insert(items, id, "rect@1", Some(parent), order, rect_params(rng, width))
        }
    }
}

fn seeded_board(rng: &mut Seeded) -> Map<String, Value> {
    let mut items = Map::new();
    for r in 0..2 {
        let root = format!("r{r}");
        let mut params = frame_params(rng);
        let boxed = rng.below(2) == 0;
        if boxed {
            params["box"] = json!([rng.length(), rng.length(), 360.0, 280.0]);
            params["width"] = json!("fixed");
        }
        insert(&mut items, &root, "frame@1", None, format!("a{r}"), params);
        items[&root]["at"] = json!({"pos": [rng.length(), rng.length(), 0.0]});
        insert(&mut items, &format!("{root}.first"), "rect@1", Some(&root), "b00".into(), rect_params(rng, "fixed"));
        for k in 1..3 + rng.below(4) {
            let id = format!("{root}.k{k}");
            let order = format!("b{k:02}");
            match rng.below(5) {
                0 => {
                    insert(&mut items, &id, "frame@1", Some(&root), order, frame_params(rng));
                    for n in 0..2 + rng.below(3) {
                        leaf(rng, &mut items, &format!("{id}.n{n}"), &id, format!("c{n:02}"));
                    }
                }
                1 if boxed => {
                    let mut params = rect_params(rng, "fixed");
                    params["box"] = json!([rng.length() / 4.0, rng.length() / 4.0, rng.length() / 2.0, rng.length() / 2.0]);
                    params["position"] = json!("absolute");
                    params["resize"] = json!({"h": rng.pick(&RESIZES), "v": rng.pick(&RESIZES)});
                    insert(&mut items, &id, "rect@1", Some(&root), order, params);
                }
                2 => insert(&mut items, &id, "frame@1", Some(&root), order, json!({"box": [0.0, 0.0, rng.length(), rng.length()]})),
                _ => leaf(rng, &mut items, &id, &root, order),
            }
        }
    }
    for f in 0..2 {
        let id = format!("free{f}");
        insert(&mut items, &id, "rect@1", None, format!("z{f}"), rect_params(rng, "fixed"));
    }
    items
}

fn kind_of<'a>(items: &'a Map<String, Value>, id: &str) -> &'a str {
    items[id]["kind"].as_str().unwrap_or("")
}

fn lays_out(items: &Map<String, Value>, id: &str) -> bool {
    kind_of(items, id) == "frame@1" && items[id]["params"].get("layout").is_some()
}

fn ids_where(items: &Map<String, Value>, keep: impl Fn(&str, &Value) -> bool) -> Vec<String> {
    items.iter().filter(|(id, item)| keep(id, item)).map(|(id, _)| id.clone()).collect()
}

fn set(items: &mut Map<String, Value>, id: &str, path: &[&str], value: Value) {
    let mut at = &mut items[id];
    for key in &path[..path.len() - 1] {
        if at.get(*key).is_none() {
            at[*key] = json!({});
        }
        at = &mut at[*key];
    }
    at[path[path.len() - 1]] = value;
}

struct Patch {
    op: &'static str,
    item: String,
}

fn written(items: &mut Map<String, Value>, dirty: &mut Dirty, op: &'static str, id: &str, path: &[&str], value: Value) -> Patch {
    set(items, id, path, value);
    let class = class_of(kind_of(items, id), path);
    dirty.stamp(items, id, class);
    Patch { op, item: id.to_string() }
}

fn patched(rng: &mut Seeded, items: &mut Map<String, Value>, dirty: &mut Dirty, step: usize) -> Patch {
    let rects = ids_where(items, |_, i| i["kind"] == "rect@1");
    let texts = ids_where(items, |_, i| i["kind"] == "text@1");
    let frames = ids_where(items, |id, _| lays_out(items, id));
    let children = ids_where(items, |_, i| i.get("parent").is_some());
    let leaves = ids_where(items, |id, i| i.get("parent").is_some() && !items.values().any(|o| o["parent"] == json!(id)));
    let roots = ids_where(items, |_, i| i["kind"] == "frame@1" && i.get("parent").is_none());
    match rng.below(12) {
        0 if !texts.is_empty() => {
            let id = rng.pick(&texts).clone();
            written(items, dirty, "retext", &id, &["params", "text"], json!(rng.pick(&WORDS)))
        }
        1 if !texts.is_empty() => {
            let id = rng.pick(&texts).clone();
            written(items, dirty, "text size", &id, &["params", "size"], json!(rng.pick(&[11.0, 13.0, 17.5, 24.0])))
        }
        2 if !frames.is_empty() => {
            let id = rng.pick(&frames).clone();
            let (field, value) = match rng.below(5) {
                0 => ("gap", json!(rng.pick(&[0.0, 6.0, 12.5]))),
                1 => ("padding", json!(rng.pick(&[0.0, 2.75, 10.0]))),
                2 => ("align_main", json!(rng.pick(&ALIGN_MAIN))),
                3 => ("align_cross", json!(rng.pick(&ALIGN_CROSS))),
                _ => ("layout", json!(rng.pick(&LAYOUTS))),
            };
            written(items, dirty, "frame field", &id, &["params", field], value)
        }
        3 if !children.is_empty() => {
            let id = rng.pick(&children).clone();
            if kind_of(items, &id) == "rect@1" {
                written(items, dirty, "sizing", &id, &["params", "width"], json!(rng.pick(&SIZINGS)))
            } else {
                written(items, dirty, "sizing", &id, &["params", "width"], json!(rng.pick(&["hug", "fill"])))
            }
        }
        4 if !roots.is_empty() => {
            let id = rng.pick(&roots).clone();
            written(items, dirty, "root move", &id, &["at", "pos"], json!([rng.length(), rng.length(), 0.0]))
        }
        5 => {
            let id = rng.pick(&ids_where(items, |_, _| true)).clone();
            written(items, dirty, "move", &id, &["at", "pos"], json!([rng.length(), -rng.length(), 0.0]))
        }
        6 if !rects.is_empty() => {
            let id = rng.pick(&rects).clone();
            written(items, dirty, "recolor", &id, &["params", "paint"], json!({"fill": {"role": rng.pick(&["ink", "accent", "muted"])}}))
        }
        7 if !frames.is_empty() => {
            let parent = rng.pick(&frames).clone();
            let id = format!("added{step}");
            let order = format!("b{:02}x", rng.below(8));
            leaf(rng, items, &id, &parent, order);
            dirty.stamp(items, &id, Class::Presence);
            Patch { op: "add", item: id }
        }
        8 if !leaves.is_empty() => {
            let id = rng.pick(&leaves).clone();
            dirty.stamp(items, &id, Class::Presence);
            items.remove(&id);
            Patch { op: "remove", item: id }
        }
        9 if !children.is_empty() => {
            let id = rng.pick(&children).clone();
            written(items, dirty, "reorder", &id, &["order"], json!(format!("b{:02}y", rng.below(8))))
        }
        10 if !children.is_empty() => {
            let id = rng.pick(&children).clone();
            written(items, dirty, "visible", &id, &["visible"], json!(rng.below(2) == 0))
        }
        _ if !rects.is_empty() => {
            let id = rng.pick(&rects).clone();
            let mut b: Vec<f64> = items[&id]["params"]["box"].as_array().map_or(vec![0.0; 4], |b| b.iter().map(|v| v.as_f64().unwrap_or(0.0)).collect());
            b[2] = rng.length();
            b[3] = rng.length();
            written(items, dirty, "resize", &id, &["params", "box"], json!(b))
        }
        _ => Patch { op: "none", item: String::new() },
    }
}

fn exact(result: Result<&BTreeMap<String, Rect4>, Refusal>) -> Result<BTreeMap<String, [u64; 4]>, Refusal> {
    result.map(|boxes| boxes.iter().map(|(id, b)| (id.clone(), b.map(f64::to_bits))).collect())
}

fn mismatch(kept: &Result<BTreeMap<String, [u64; 4]>, Refusal>, fresh: &Result<BTreeMap<String, [u64; 4]>, Refusal>) -> Option<String> {
    match (kept, fresh) {
        (Ok(k), Ok(f)) => {
            let ids: std::collections::BTreeSet<&String> = k.keys().chain(f.keys()).collect();
            ids.into_iter().find_map(|id| {
                let (a, b) = (k.get(id), f.get(id));
                (a != b).then(|| format!("{id}: retained {:?}, fresh {:?}", a.map(|x| x.map(f64::from_bits)), b.map(|x| x.map(f64::from_bits))))
            })
        }
        (Err(a), Err(b)) if a == b => None,
        (a, b) => Some(format!("retained {:?}, fresh {:?}", a.as_ref().err(), b.as_ref().err())),
    }
}

#[derive(Clone, Copy, PartialEq)]
enum Missed {
    Nothing,
    FirstRectGrowth,
}

fn sequence(seed: u64, missed: Missed, shaper: &mut Shaper) -> Result<(), String> {
    let mut rng = Seeded(seed);
    let mut items = seeded_board(&mut rng);
    let mut dirty = Dirty::default();
    let mut kept = Kept::default();
    let compared = |step: usize, op: &str, item: &str, items: &Map<String, Value>, dirty: &Dirty, kept: &mut Kept, shaper: &mut Shaper| {
        let retained = exact(kept.solve(items, None, dirty, shaper));
        let fresh = exact(solve_items(items, None, shaper).as_ref().map_err(Clone::clone));
        match mismatch(&retained, &fresh) {
            Some(why) => Err(format!("sequence {seed}, step {step} ({op} on {item}): {why}")),
            None => Ok(()),
        }
    };
    compared(0, "cold solve", "", &items, &dirty, &mut kept, shaper)?;
    if missed == Missed::FirstRectGrowth {
        let id = "r0.first";
        let mut b = items[id]["params"]["box"].clone();
        b[2] = json!(b[2].as_f64().unwrap_or(0.0) + 7.0);
        set(&mut items, id, &["params", "box"], b);
        compared(1, "unstamped resize", id, &items, &dirty, &mut kept, shaper)?;
    }
    for step in 1..=STEPS {
        let patch = patched(&mut rng, &mut items, &mut dirty, step);
        compared(step, patch.op, &patch.item, &items, &dirty, &mut kept, shaper)?;
    }
    Ok(())
}

#[test]
fn ac3_9c846860_retained_boxes_match_a_fresh_cold_solve_bit_for_bit_over_1000_seeded_patch_sequences() {
    let mut shaper = Shaper::new();
    let failed: Vec<String> = (1..=SEQUENCES).filter_map(|seed| sequence(seed, Missed::Nothing, &mut shaper).err()).collect();
    assert!(
        failed.is_empty(),
        "{ID}: {} of {SEQUENCES} sequences of {STEPS} patches left a retained box that differs from a fresh solve; first: {}",
        failed.len(),
        failed.first().map_or("", String::as_str)
    );
}

#[test]
fn ac3_9c846860_planted_retained_solver_that_misses_an_update_fails_the_parity_check() {
    let mut shaper = Shaper::new();
    for seed in 1..=PLANTED_SEQUENCES {
        match sequence(seed, Missed::FirstRectGrowth, &mut shaper) {
            Ok(()) => panic!("{ID}: sequence {seed} passed parity though its retained solve never heard that r0.first grew by 7"),
            Err(why) => assert!(
                why.contains("unstamped resize") && why.contains("r0.first"),
                "{ID}: sequence {seed} failed, but not on the missed update to r0.first: {why}"
            ),
        }
    }
}
