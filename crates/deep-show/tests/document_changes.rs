use std::io::Write;
use std::process::{Command, Stdio};

use serde_json::{json, Value};

const DOC: &str = "01JC3224D00000000000000001";
const CLAIM: &str = "claim:01JC3224C00000000000000001";
const REQ: &str = "req:01JC3224Q00000000000000001";
const PATCH: &str = "01JC3224P00000000000000001";

fn run(name: &str, claims: Value, calls: Vec<Value>) -> Vec<Value> {
    let store = std::env::temp_dir().join(format!("deep-show-3224-{name}-{}", std::process::id()));
    std::fs::create_dir_all(&store).expect("the store");
    let session = |n: &str, pid: u64| json!({"thread": format!("thread-{n}"), "name": n, "process": {"pid": pid, "start": 1000}});
    let scenario = json!({
        "evidence": store,
        "sessions": {"alpha": session("alpha", 4100), "beta": session("beta", 4200)},
        "processes": [{"pid": 1, "ppid": 0, "start": 0}, {"pid": 4100, "ppid": 1, "start": 1000}, {"pid": 4200, "ppid": 1, "start": 1000}],
        "panels": {"main": {"rect": [0, 0, 800, 600]}},
        "docs": {DOC: {"panel": "main"}},
        "claims": claims,
        "calls": calls,
    });
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-show"))
        .arg("run")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("deep-show runs");
    writeln!(child.stdin.take().expect("stdin"), "{scenario}").expect("written");
    let out = child.wait_with_output().expect("deep-show answers");
    std::fs::remove_dir_all(&store).ok();
    let answer: Value = serde_json::from_slice(&out.stdout).expect("one JSON answer");
    answer["replies"].as_array().expect("replies").clone()
}

fn scene(items: Value, markers: Value) -> Value {
    json!({"format": 1, "profile": "scene", "title": "Probe", "description": "A probe.", "size": [480, 360],
        "transport": {"span": "20s", "frame_rate": [60, 1]},
        "requires": {"modules": {"scene3d": "^1", "motion": "^1"}}, "markers": markers, "items": items})
}

fn block(id: &str, x: f64) -> Value {
    json!({"id": id, "kind": "mark.box@1", "name": id, "order": "a0", "params": {"size": [1, 1, 1]}, "at": {"pos": [x, 0.5, 0]}})
}

fn cue(frame: u64) -> Value {
    json!({"kind": "cue", "t": format!("{frame}f"), "payload": {"v": 1}})
}

fn show(session: &str, document: Value) -> Value {
    json!({"call": "deep_show", "session": session, "doc": DOC, "document": document, "include": ["issues"]})
}

fn revisions() -> Value {
    json!({"call": "revisions", "doc": DOC})
}

fn verdict() -> Value {
    json!({"call": "verdict", "claim": CLAIM})
}

fn presented(reply: &Value) -> u64 {
    assert_eq!(reply["outcome"], "presented", "{reply}");
    reply["rev"].as_u64().expect("a revision")
}

fn current_hash(listed: &Value) -> String {
    let rows = listed["revisions"].as_array().expect("revisions");
    let current = rows.iter().find(|row| row["state"] == "current");
    current.expect("a current revision")["hash"]
        .as_str()
        .expect("a hash")
        .to_string()
}

fn alphas_claim(since: &str, within: Value) -> Value {
    let check =
        json!({"kind": "document.changes", "since": since, "within": within, "created": "refuse"});
    json!({CLAIM: {"session": "alpha", "deliverables": [DOC], "requirements": [{"id": REQ, "check": check}]}})
}

#[test]
fn another_writers_marker_is_not_read_as_the_working_agents() {
    let both_wrote = || {
        vec![
            show(
                "alpha",
                scene(json!({"a": block("a", 0.0)}), json!({"alpha_cue": cue(30)})),
            ),
            show(
                "beta",
                scene(json!({"b": block("b", 3.0)}), json!({"beta_cue": cue(60)})),
            ),
        ]
    };
    let mut listing = both_wrote();
    listing.push(revisions());
    let listed = run("two-writers-since", json!({}), listing);
    presented(&listed[0]);
    presented(&listed[1]);
    let since = current_hash(&listed[2]);

    let mut calls = both_wrote();
    calls.push(show(
        "beta",
        scene(json!({"b": block("b", 4.0)}), json!({"beta_cue": cue(90)})),
    ));
    calls.push(verdict());
    let judged = run("two-writers-judged", alphas_claim(&since, json!([])), calls);
    assert_eq!(
        judged[2]["changed"],
        json!(["b", "beta_cue"]),
        "{}",
        judged[2]
    );
    presented(&judged[2]);
    let row = &judged[3]["requirements"][0];
    assert_eq!(row["result"], "PASS", "{row}");
    assert_eq!(row["unchanged"], json!(["a", "alpha_cue"]), "{row}");
    assert_eq!(row["changed"], json!([]), "{row}");
}

#[test]
fn a_field_no_op_sets_is_put_back_by_a_delete_and_a_create() {
    let paint = json!({"id": "oak", "kind": "material@1", "name": "oak", "order": "a0",
        "params": {"base_color": [0.45, 0.3, 0.16, 1], "roughness": 0.7}});
    let house = |door_x: f64, rug_paint: Option<&str>| {
        let mut rug = block("rug", -2.0);
        if let Some(name) = rug_paint {
            rug["material"] = json!(name);
        }
        let mut door = block("door", door_x);
        door["material"] = json!("oak");
        scene(json!({"oak": paint, "rug": rug, "door": door}), json!({}))
    };
    let since = current_hash(
        &run(
            "put-back-since",
            json!({}),
            vec![show("alpha", house(0.0, None)), revisions()],
        )[1],
    );
    let door_only = vec![
        show("alpha", house(0.0, None)),
        show("alpha", house(1.0, None)),
        revisions(),
    ];
    let door_only = current_hash(&run("put-back-door", json!({}), door_only)[2]);

    let claims = alphas_claim(&since, json!(["door"]));
    let painted = vec![
        show("alpha", house(0.0, None)),
        show("alpha", house(1.0, Some("oak"))),
        verdict(),
    ];
    let judged = run("put-back-judged", claims.clone(), painted.clone());
    let base = presented(&judged[1]);
    let row = &judged[2]["requirements"][0];
    assert_eq!(row["result"], "FAIL", "{row}");
    let issue = &row["issues"][0];
    assert_eq!(
        (&issue["ids"], &issue["path"]),
        (&json!(["rug"]), &json!("items/rug/material")),
        "{row}"
    );
    let ops = issue["fix_ops"].as_array().expect("the fix as patch ops");
    let named: Vec<&Value> = ops.iter().map(|op| &op["op"]).collect();
    assert_eq!(named, [&json!("delete"), &json!("create")], "{issue}");

    let patch = json!({"patch": PATCH, "doc": DOC, "base": base, "reason": "the fix the check names", "ops": ops});
    let mut fixed = painted[..2].to_vec();
    fixed.push(json!({"call": "deep_show", "session": "alpha", "doc": DOC, "patch": patch}));
    fixed.push(revisions());
    fixed.push(verdict());
    let fixed = run("put-back-fixed", claims, fixed);
    assert_eq!(fixed[2]["outcome"], "applied", "{}", fixed[2]);
    assert_eq!(current_hash(&fixed[3]), door_only);
    let row = &fixed[4]["requirements"][0];
    assert_eq!(row["result"], "PASS", "{row}");
    assert_eq!(row["changed"], json!(["door"]), "{row}");
}
