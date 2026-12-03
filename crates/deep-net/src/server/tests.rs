use super::*;
use crate::copy::{Array, Defect};

#[derive(Default, Clone)]
struct Word {
    word: u64,
    steps: i64,
}

impl Stepper for Word {
    fn enter(&mut self, entry: &Value) -> Result<(), Value> {
        let add = match entry.get("seat") {
            Some(s) => {
                s["player"].as_u64().unwrap() * 977 + s["state"].as_str().unwrap().len() as u64
            }
            None => {
                entry["player"].as_u64().unwrap() * 1000
                    + entry["value"].as_f64().unwrap_or(0.0) as u64
            }
        };
        self.word = self.word.wrapping_mul(31).wrapping_add(add);
        Ok(())
    }
    fn run(&mut self, step: i64, _: i64) -> Result<(), Value> {
        assert_eq!(step, self.steps);
        self.steps += 1;
        self.word = self.word.wrapping_mul(7).wrapping_add(1);
        Ok(())
    }
    fn hash(&mut self) -> u64 {
        self.word
    }
    fn step_hash(&mut self) -> u64 {
        self.word
    }
    fn fields(&mut self) -> Vec<(String, String, u64)> {
        Vec::new()
    }
    fn again(&self) -> Result<Self, Value> {
        Ok(Word::default())
    }
    fn plant(&mut self, d: &Defect) -> Result<(), Value> {
        self.word = self.word.wrapping_add(1 + d.step as u64);
        Ok(())
    }
    fn state(&mut self) -> Vec<u8> {
        self.word.to_le_bytes().to_vec()
    }
    fn value(&mut self, _: &str, _: &str) -> Option<f64> {
        Some(self.word as f64)
    }
    fn arrays(&mut self) -> Vec<Array> {
        let step = self.steps as f64;
        vec![
            array("hand.cards", 1, &[10.0 + step, 11.0, 20.0 + step, 21.0]),
            array("hand.owner", 1, &[1.0, 1.0, 2.0, 2.0]),
        ]
    }
}

fn array(path: &str, width: usize, values: &[f64]) -> Array {
    Array {
        path: path.into(),
        width,
        values: values.to_vec(),
    }
}

fn server(params: Value) -> Server {
    let mut p = json!({"host": "https://host.test"});
    for (k, v) in params.as_object().unwrap() {
        p[k] = v.clone();
    }
    let doc = json!({"items": {"s": {"kind": KIND, "params": p}},
                     "controls": {"move": {"kind": "slider", "range": [-1, 1]}}});
    Server::of(&doc).unwrap()
}

fn host(params: Value) -> Host<Word> {
    Host::new(
        server(params),
        Word::default(),
        vec!["good".into()],
        "rt".into(),
    )
}

fn hello(token: &str) -> Value {
    json!({"token": token, "runtime_digest": "rt"})
}

fn input(player: u8, value: f64) -> Value {
    json!({"type": "input", "player_id": player, "entries": [{"control": "move", "value": value}]})
}

fn code(out: &Option<Out>) -> Option<String> {
    match out {
        Some(Out::Closed(v) | Out::Refused(v)) => v["code"].as_str().map(str::to_string),
        _ => None,
    }
}

fn seated(h: &mut Host<Word>, conns: impl IntoIterator<Item = u32>) {
    for c in conns {
        h.open(c, 0);
        assert_eq!(h.message(c, 0, &hello("good")), None);
    }
}

#[test]
fn a_server_reads_its_item_with_the_kinds_defaults() {
    let s = server(json!({}));
    assert_eq!(
        (
            s.max_players,
            s.step_rate,
            s.snapshot_rate,
            s.token,
            s.join_in_progress
        ),
        (64, 60, 20, true, true)
    );
    assert_eq!(
        (s.auth_timeout, s.snapshot_every(), s.host.as_str()),
        (5 * FLICKS, 3, "host.test")
    );
    let item = |p: Value| json!({"params": p});
    assert!(players_rule(&Value::Null, "s", &item(json!({"max_players": 64}))).is_empty());
    assert!(!players_rule(&Value::Null, "s", &item(json!({"max_players": 65}))).is_empty());
    assert!(!snapshot_rule(&Value::Null, "s", &item(json!({"snapshot_rate": 25}))).is_empty());
    assert!(!host_rule(&Value::Null, "s", &item(json!({"host": "http://x.test"}))).is_empty());
}

#[test]
fn an_unauthenticated_or_late_client_is_closed_before_any_state() {
    let mut h = host(json!({}));
    h.open(1, 0);
    assert_eq!(
        code(&h.message(1, 0, &hello("bad"))).as_deref(),
        Some(AUTH_FAILED)
    );
    h.open(2, 0);
    assert_eq!(
        code(&h.message(2, 0, &input(1, 1.0))).as_deref(),
        Some(UNAUTHENTICATED)
    );
    h.open(3, 0);
    h.open(4, 0);
    let other = json!({"token": "good", "runtime_digest": "other"});
    assert_eq!(
        code(&h.message(4, 0, &other)).as_deref(),
        Some(DIGEST_MISMATCH)
    );
    let closed = h.tick(5 * FLICKS);
    assert_eq!(closed.len(), 2);
    assert!(closed
        .iter()
        .all(|(_, o)| matches!(o, Out::Closed(v) if v["code"] == AUTH_TIMEOUT)));
    assert_eq!(code(&h.message(3, 6 * FLICKS, &hello("good"))), None);
    for _ in 0..6 {
        assert!(h.step().is_empty());
    }
    assert_eq!((h.player_of(3), h.record().track.len()), (None, 0));
}

#[test]
fn a_full_server_refuses_the_next_client() {
    let mut h = host(json!({"max_players": 2}));
    seated(&mut h, [1, 2]);
    assert_eq!((h.player_of(1), h.player_of(2)), (Some(1), Some(2)));
    h.open(3, 0);
    assert_eq!(
        code(&h.message(3, 0, &hello("good"))).as_deref(),
        Some(SERVER_FULL)
    );
    let mut closed = host(json!({"join_in_progress": false}));
    closed.step();
    closed.open(1, 0);
    assert_eq!(
        code(&closed.message(1, 0, &hello("good"))).as_deref(),
        Some(SERVER_FULL)
    );
}

#[test]
fn a_spoofed_player_or_a_forged_position_changes_nothing() {
    let run = |forged: Option<Value>, trusts: bool| {
        let mut h = host(json!({}));
        h.trusts_positions = trusts;
        seated(&mut h, [1, 2]);
        h.step();
        let out = forged.and_then(|m| h.message(1, 0, &m));
        h.step();
        (code(&out), h.hash(), h.record().track)
    };
    let clean = run(None, false);
    let spoofed = run(Some(input(2, 1.0)), false);
    assert_eq!(spoofed.0.as_deref(), Some(SPOOFED_PLAYER));
    assert_eq!((spoofed.1, &spoofed.2), (clean.1, &clean.2));
    let teleport = json!({"type": "position", "player_id": 1, "item": "w", "array": "word", "index": 0, "value": 900});
    let forged = run(Some(teleport.clone()), false);
    assert_eq!(forged.0.as_deref(), Some(CLIENT_STATE));
    assert_eq!((forged.1, &forged.2), (clean.1, &clean.2));
    let trusted = run(Some(teleport), true);
    assert_eq!(trusted.0, None);
    assert_ne!(trusted.1, clean.1);
    let seat =
        json!({"type": "input", "player_id": 1, "entries": [{"control": SEAT, "value": "left"}]});
    assert_eq!(run(Some(seat), false).1, clean.1);
}

#[test]
fn a_client_joining_mid_match_gets_a_baseline_of_that_step_and_its_join_is_on_the_record() {
    let mut h = host(json!({}));
    seated(&mut h, [1]);
    for _ in 0..10 {
        h.step();
    }
    seated(&mut h, [2]);
    let out = h.step();
    let state = h.masks().body(None);
    let baseline: Vec<_> = out
        .iter()
        .filter(|(c, o)| {
            *c == 2
                && matches!(
                    o,
                    Out::Snapshot {
                        baseline: true,
                        step: 10,
                        ..
                    }
                )
        })
        .collect();
    assert_eq!(baseline.len(), 1);
    assert!(
        matches!(&baseline[0].1, Out::Snapshot { frame, players, .. } if masks::body(frame) == state && players == &[1, 2])
    );
    assert_eq!(h.record().joins, vec![(1, 0), (2, 10)]);
}

#[test]
fn the_record_replays_offline_to_its_end_state_hash() {
    let mut h = host(json!({}));
    seated(&mut h, [1, 2, 3]);
    for k in 0..120i64 {
        for c in 1..=3u8 {
            if (k + i64::from(c)) % 4 == 0 {
                h.message(u32::from(c), 0, &input(c, (k % 3) as f64 - 1.0));
            }
        }
        if k == 60 {
            h.leave(2);
        }
        h.step();
    }
    let rec = h.record();
    assert_eq!(rec.leaves, vec![(2, 60)]);
    let back = Record::from_json(&rec.to_json()).unwrap();
    assert_eq!(
        replay(&mut Word::default(), &back, h.cfg.step()),
        Ok(rec.end_state_hash)
    );
    let mut no_leave = back.clone();
    no_leave.leaves.clear();
    assert_ne!(
        replay(&mut Word::default(), &no_leave, h.cfg.step()),
        Ok(rec.end_state_hash)
    );
}

fn frames_of(out: &[(u32, Out)], conn: u32) -> Vec<Rc<[u8]>> {
    out.iter()
        .filter(|(c, _)| *c == conn)
        .filter_map(|(_, o)| match o {
            Out::Snapshot { frame, .. } => Some(frame.clone()),
            _ => None,
        })
        .collect()
}

#[test]
fn an_owner_scoped_array_reaches_only_its_owner_and_the_planted_broadcast_leaks_it() {
    let run = |broadcasts: bool| {
        let mut h = host(json!({"visibility": {"hand.cards": "owner"}}));
        h.broadcasts_full_state = broadcasts;
        seated(&mut h, [1, 2]);
        let out = h.step();
        let masks = h.masks();
        let frame = frames_of(&out, 1).pop().unwrap();
        (
            masks::sent(&frame).unwrap(),
            masks::leaks(&masks.eye(1), &frame),
        )
    };
    let (sent, leaks) = run(false);
    assert_eq!(
        sent,
        vec![
            ("hand.cards".into(), vec![0, 1]),
            ("hand.owner".into(), vec![0, 1, 2, 3])
        ]
    );
    assert_eq!(leaks, Vec::<Value>::new());
    let (sent, leaks) = run(true);
    assert_eq!(sent[0].1, vec![0, 1, 2, 3]);
    assert_eq!(
        leaks,
        [2, 3]
            .map(|i| json!({"code": VISIBILITY_LEAK, "player": 1, "array_path": "hand.cards", "index": i}))
    );
}

#[test]
fn team_and_spatial_scopes_see_teammates_and_entities_strictly_inside_the_radius() {
    let cfg = server(json!({
        "visibility": {"fog.seen": "team", "arena.beacon": "spatial"},
        "interest": {"cell_size": 25, "radius": 50}
    }));
    let masks = Masks::new(
        &cfg,
        vec![
            array("fog.seen", 1, &[1.0, 2.0, 3.0]),
            array("fog.team", 1, &[1.0, 2.0, 2.0]),
            array("fog.player_team", 1, &[2.0, 1.0]),
            array("arena.beacon", 1, &[1.0, 2.0, 3.0]),
            array("arena.owner", 1, &[1.0, 2.0, 3.0]),
            array(
                "arena.pos",
                3,
                &[0.0, 0.0, 0.0, 30.0, 0.0, 40.0, 50.0, 0.0, 0.0],
            ),
        ],
    );
    let (one, two) = (masks.eye(1), masks.eye(2));
    let seen = |e: &masks::Eye, path: &str| (0..3).filter(|i| e.sees(path, *i)).collect::<Vec<_>>();
    assert_eq!(seen(&one, "fog.seen"), vec![1, 2]);
    assert_eq!(seen(&two, "fog.seen"), vec![0]);
    assert_eq!(seen(&one, "arena.beacon"), vec![0]);
    assert_eq!(seen(&two, "arena.beacon"), vec![1, 2]);
    assert!(!masks.body(Some(&one)).is_empty());
}

#[test]
fn visibility_names_a_logic_array_and_the_arrays_its_scope_reads() {
    let doc = json!({"items": {"hand": {"kind": "logic@1", "params": {"writes": {
        "cards": {"type": "f64", "count": 4}, "owner": {"type": "i32", "count": 4}}}}}});
    let rule = |p: Value| visibility_rule(&doc, "s", &json!({"params": p}));
    assert!(rule(json!({"visibility": {"hand.cards": "owner"}})).is_empty());
    assert!(!rule(json!({"visibility": {"hand.nope": "owner"}})).is_empty());
    assert!(!rule(json!({"visibility": {"hand.cards": "team"}})).is_empty());
    assert!(!rule(json!({"visibility": {"hand.cards": "spatial"}})).is_empty());
}
