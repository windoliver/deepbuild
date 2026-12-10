use crate::*;

const FIRE: i64 = 602;
const LATE: i64 = 603;
const RAN: i64 = 610;
const FROM: i64 = 596;
const TO: i64 = 660;

fn yard() -> Rapier {
    let doc: Value = serde_json::from_str(&std::fs::read_to_string(std::env::var("YARD").unwrap()).unwrap()).unwrap();
    let w = deep_canvas_physics::check::check(&doc, &RAPIER3D, &deep_canvas_physics::roles::TABLE).unwrap_or_else(|e| panic!("{e:?}"));
    let mut b = Rapier::default();
    b.build(&w).unwrap();
    b
}

fn shown(_: &Rapier) -> Vec<String> {
    let mut ids: Vec<String> = (0..30).map(|k| format!("wall_{k:02}")).collect();
    ids.push("plate".into());
    ids
}

fn fnv(bytes: &[u8]) -> String {
    let mut h: u64 = 0xcbf29ce484222325;
    for b in bytes {
        h ^= *b as u64;
        h = h.wrapping_mul(0x100000001b3);
    }
    format!("{h:016x}")
}

fn frame(b: &Rapier, ids: &[String], step: i64, tag: &str) -> Value {
    let bodies: Vec<Value> = ids
        .iter()
        .map(|id| {
            let rb = &b.world.bodies[b.handle_of(id).unwrap()];
            let (p, q) = (rb.translation(), rb.rotation());
            json!({"id": id, "p": [p.x, p.y, p.z], "q": [q.x, q.y, q.z, q.w], "asleep": rb.is_sleeping()})
        })
        .collect();
    let bytes = b.state_bytes();
    let awake = b.world.bodies.iter().filter(|(_, rb)| rb.is_dynamic() && !rb.is_sleeping()).count();
    json!({"step": step, "tag": tag, "hash": fnv(&bytes), "awake": awake, "bodies": bodies})
}

fn advance(b: &mut Rapier, s: i64) {
    if s == FIRE {
        let h = b.handle_of("plate").unwrap();
        b.world.bodies[h].set_linvel(Vector::new(12.0, 0.0, 0.0), true);
    }
    for _ in 0..2 {
        b.step(&[], &Targets::default()).unwrap();
    }
}

fn run(rollback: bool, skips_wake: bool) -> Vec<Value> {
    let mut b = yard();
    let ids = shown(&b);
    let mut rec = Recorder::new(9, false, skips_wake);
    let mut out = Vec::new();
    let mut s = 0i64;
    let mut rolled = !rollback;
    while s < TO {
        if s >= FROM {
            out.push(frame(&b, &ids, s, "run"));
        }
        rec.keep(&mut b, s, s as u64);
        advance(&mut b, s);
        s += 1;
        if !rolled && s == RAN + 1 {
            rec.back(&mut b, LATE).unwrap().unwrap();
            out.push(frame(&b, &ids, LATE, "restored"));
            rolled = true;
            s = LATE;
            let _ = rec.keep(&mut b, s, s as u64);
            advance(&mut b, s);
            s += 1;
        }
    }
    out.push(frame(&b, &ids, TO, "run"));
    out
}

#[test]
#[ignore]
fn evidence_4039_poses() {
    let out = json!({
        "on_time": run(false, false),
        "rolled_back": run(true, false),
        "planted": run(true, true),
    });
    std::fs::write(std::env::var("OUT").unwrap(), serde_json::to_string(&out).unwrap()).unwrap();
}
