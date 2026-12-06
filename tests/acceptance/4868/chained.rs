use deep_canvas_motion::eval::Validity;
use deep_canvas_motion::program::Program;
use serde_json::{json, Map, Value};

const AC2: &str = "AC2 #4868.f1360d34";
const FLICKS_PER_SECOND: i64 = 705_600_000;
const SLOTS: [(&str, usize); 6] = [("a", 0), ("a", 1), ("a", 2), ("b", 0), ("b", 1), ("b", 2)];
const NAMES: [&str; 6] = ["d0", "d1", "d2", "d3", "d4", "d5"];
const RANGES: [(f64, f64); 5] = [(0.0, 1.0), (0.0, 10.0), (-5.0, 5.0), (0.0, 100.0), (-30.0, 30.0)];

struct Link {
    id: String,
    slot: (&'static str, usize),
    expr: String,
    vars: Value,
    range: Option<(f64, f64)>,
}

struct Rng(u64);

impl Rng {
    fn next(&mut self) -> u64 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        self.0
    }

    fn below(&mut self, n: usize) -> usize {
        (self.next() % n as u64) as usize
    }
}

fn target(slot: (&str, usize)) -> String {
    format!("items/{}/at/pos/{}", slot.0, slot.1)
}

fn document(links: &[Link]) -> Map<String, Value> {
    let item = |id: &str| json!({"id": id, "kind": "rect@1", "params": {"box": [0, 0, 4, 4]}, "at": {"pos": [0, 0, 0]}});
    let mut drivers = Map::new();
    for l in links {
        let mut d = json!({"target": target(l.slot), "expr": l.expr, "vars": l.vars});
        if let Some((lo, hi)) = l.range {
            d["range"] = json!([lo, hi]);
        }
        drivers.insert(l.id.clone(), d);
    }
    let Value::Object(doc) = json!({
        "transport": {"span": "1s"},
        "items": {"a": item("a"), "b": item("b")},
        "drivers": drivers,
    }) else {
        unreachable!()
    };
    doc
}

fn chain(rng: &mut Rng) -> Vec<Link> {
    let length = 2 + rng.below(3);
    let mut names: Vec<&str> = NAMES.to_vec();
    for i in (1..names.len()).rev() {
        names.swap(i, rng.below(i + 1));
    }
    let mut slots: Vec<(&'static str, usize)> = SLOTS.to_vec();
    for i in (1..slots.len()).rev() {
        slots.swap(i, rng.below(i + 1));
    }
    (0..length)
        .map(|k| {
            let scale = rng.below(7) as i64 - 3;
            let offset = rng.below(3) as i64 - 1;
            let (expr, vars) = if k == 0 {
                (format!("t * {}", 10 * scale), json!({"t": "time"}))
            } else {
                (format!("x * {scale} + {offset}"), json!({"x": target(slots[k - 1])}))
            };
            let range = (rng.below(3) > 0).then(|| RANGES[rng.below(RANGES.len())]);
            Link {
                id: names[k].to_string(),
                slot: slots[k],
                expr,
                vars,
                range,
            }
        })
        .collect()
}

fn values_over_the_span(program: &Program, links: &[Link]) -> Vec<(i64, Vec<f64>)> {
    (0..=20)
        .map(|k| {
            let t = k * FLICKS_PER_SECOND / 20;
            let mut state = program.state();
            program.evaluate(t, Validity::Full, &mut state);
            let at = |slot: (&str, usize)| program.item_values(&state, slot.0).unwrap().0[slot.1];
            (t, links.iter().map(|l| at(l.slot)).collect())
        })
        .collect()
}

fn outside(bound: (f64, f64), v: f64) -> bool {
    v < bound.0 - 1e-9 || v > bound.1 + 1e-9
}

fn escapes(links: &[Link], bound_of: impl Fn(&Program, &Link) -> Option<(f64, f64)>) -> Result<Option<String>, ()> {
    let doc = document(links);
    let Ok(program) = Program::compile(&doc) else {
        return Err(());
    };
    for (t, values) in values_over_the_span(&program, links) {
        for (l, v) in links.iter().zip(values) {
            if let Some(range) = l.range.filter(|r| outside(*r, v)) {
                return Ok(Some(format!("driver {} is {v} at {t} flicks, outside its range {range:?}, and compile took it: {}", l.id, Value::Object(doc.clone()))));
            }
            if let Some(bound) = bound_of(&program, l).filter(|b| outside(*b, v)) {
                return Ok(Some(format!("driver {} is {v} at {t} flicks, outside its bound {bound:?}: {}", l.id, Value::Object(doc.clone()))));
            }
        }
    }
    Ok(None)
}

fn reported_bound(program: &Program, link: &Link) -> Option<(f64, f64)> {
    program.bounds().1.into_iter().find(|(id, _)| *id == link.id).and_then(|(_, b)| b)
}

fn bound_reading_the_chained_slot_at_its_base(_: &Program, link: &Link) -> Option<(f64, f64)> {
    link.vars.get("x")?;
    let offset: f64 = link.expr.rsplit(' ').next()?.parse().ok()?;
    Some((offset, offset))
}

#[test]
fn ac2_f1360d34_a_driver_reading_a_slot_a_later_driver_writes_is_held_to_its_range() {
    let links = [
        Link {
            id: "a_reads".into(),
            slot: ("a", 0),
            expr: "x".into(),
            vars: json!({"x": "items/a/at/pos/1"}),
            range: Some((0.0, 1.0)),
        },
        Link {
            id: "b_writes".into(),
            slot: ("a", 1),
            expr: "t * 10".into(),
            vars: json!({"t": "time"}),
            range: None,
        },
    ];
    if let Ok(Some(why)) = escapes(&links, reported_bound) {
        panic!("{AC2}: {why}");
    }
}

#[test]
fn ac2_f1360d34_every_chained_driver_compile_takes_stays_inside_its_range_and_its_bound() {
    let mut rng = Rng(0x4868_f136_0d34);
    let mut taken = 0;
    for _ in 0..400 {
        let links = chain(&mut rng);
        match escapes(&links, reported_bound) {
            Err(()) => {}
            Ok(None) => taken += usize::from(links.iter().any(|l| l.range.is_some())),
            Ok(Some(why)) => panic!("{AC2}: {why}"),
        }
    }
    assert!(taken >= 40, "{AC2}: compile took only {taken} of 400 chains with a range, too few to show the bound holds");
}

#[test]
fn ac2_f1360d34_the_property_finds_a_bound_that_reads_a_chained_slot_as_unwritten() {
    let mut rng = Rng(0x4868_f136_0d34);
    let found = (0..400).find_map(|_| escapes(&chain(&mut rng), bound_reading_the_chained_slot_at_its_base).ok().flatten());
    assert!(found.is_some(), "{AC2}: a bound that reads each chained slot at its unwritten base passed every chain");
}
