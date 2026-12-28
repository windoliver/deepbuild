use deep_canvas::document::{check_packed, CheckResult, Expansion, Issue, Packs};
use deep_canvas::registry;
use serde_json::{json, Map, Value};
use std::io::Read;
use std::process::{Command, Stdio};
use std::sync::mpsc::{channel, RecvTimeoutError};
use std::time::{Duration, Instant};

const AC1: &str = "#1930.8ff9ba99";
const AC2: &str = "#1930.4ee81d25";
const AC3: &str = "#1930.6bde67db";
const AC4: &str = "#1930.fcb8d25c";
const AC5: &str = "#1930.02669818";
const AC6: &str = "#1930.b5c512e9";

const PACK: &str = "test/fence@1.0.0";
const XS: [f64; 5] = [0.0, 1.5, 3.0, 4.5, 6.0];
const HEIGHTS: [f64; 5] = [1.0, 1.1, 1.2, 1.3, 1.4];
const CAP: &str = "65536";
const CHILD_LIMIT_BYTES: u64 = 64 * 1024 * 1024;
const CHILD_DEADLINE: Duration = Duration::from_secs(30);
const CHILD_SAMPLE: Duration = Duration::from_millis(10);
const CHILD_TEST: &str = "ac5_child_checks_the_four_recipe_value_chain_and_prints_what_it_found";
const CHILD_MARK: &str = "ACCEPTANCE-1930-AC5";

fn fence_pack(recipes: Value) -> Value {
    json!({
        "id": "test/fence", "name": "fence", "version": "1.0.0", "license": "MIT",
        "description": "fences whose posts are recipes passed in",
        "requires": {"core": ">=0.0.0", "modules": {}},
        "recipes": recipes
    })
}

fn fence_run() -> Value {
    json!({
        "id": "fence.run", "version": "1.0",
        "inputs": {
            "length": {"type": "number", "default": 6},
            "spacing": {"type": "number", "default": 1.5},
            "post": {"type": "recipe", "signature": {"height": "number"}}
        },
        "steps": {"post": {
            "op": "recipe", "kind": "post",
            "repeat": {"count": "length / spacing + 1", "as": "i"},
            "params": {"height": "1 + 0.1 * i"},
            "at": {"pos": ["i * spacing", 0, 0]}
        }}
    })
}

fn fences() -> Value {
    fence_pack(json!({
        "fence.run@1": fence_run(),
        "fence.turned@1": {
            "id": "fence.turned", "version": "1.0",
            "inputs": {
                "height": {"type": "number", "default": 1},
                "radius": {"type": "number", "default": 0.05}
            },
            "steps": {
                "shaft": {"op": "mark", "kind": "test.rect@1", "params": {"w": "2 * radius", "h": "height"}},
                "top": {"op": "mark", "kind": "test.dot@1", "params": {"radius": "radius"}}
            }
        },
        "fence.square@1": {
            "id": "fence.square", "version": "1.0",
            "inputs": {"height": {"type": "number", "default": 1}},
            "steps": {"shaft": {"op": "mark", "kind": "test.rect@1", "params": {"w": 0.1, "h": "height"}}}
        },
        "fence.lamp@1": {
            "id": "fence.lamp", "version": "1.0",
            "inputs": {"radius": {"type": "number", "default": 0.05}},
            "steps": {"top": {"op": "mark", "kind": "test.dot@1", "params": {"radius": "radius"}}}
        },
        "fence.picket@1": {
            "id": "fence.picket", "version": "1.0",
            "inputs": {"height": {"type": "choice", "options": ["low", "high"], "default": "low"}},
            "steps": {"shaft": {"op": "mark", "kind": "test.rect@1", "params": {"w": 0.1, "h": 1}}}
        },
        "fence.rail@1": {
            "id": "fence.rail", "version": "1.0",
            "inputs": {
                "height": {"type": "number", "default": 1},
                "color": {"type": "text"}
            },
            "steps": {"shaft": {"op": "mark", "kind": "test.rect@1", "params": {"w": 0.1, "h": "height"}}}
        }
    }))
}

fn value_chain(names: &[&str], steps: &[&str], count: Option<u32>) -> Value {
    let mut recipes = Map::new();
    for (k, name) in names.iter().enumerate() {
        let repeat = count.map(|n| json!({"count": n, "as": "i"}));
        let mut step = match names.get(k + 1) {
            Some(_) => json!({
                "op": "recipe", "kind": "inner", "params": {"size": 1}
            }),
            None => json!({
                "op": "mark", "kind": "test.rect@1", "params": {"w": 1, "h": 1}
            }),
        };
        if let Some(r) = repeat {
            step["repeat"] = r;
        }
        let mut inputs = json!({"size": {"type": "number", "default": 1}});
        if let Some(next) = names.get(k + 1) {
            inputs["inner"] = json!({
                "type": "recipe", "signature": {"size": "number"},
                "default": {"recipe": format!("fence.{next}@1"), "params": {}}
            });
        }
        let mut named = Map::new();
        named.insert(steps[k].to_string(), step);
        recipes.insert(
            format!("fence.{name}@1"),
            json!({"id": format!("fence.{name}"), "version": "1.0", "inputs": inputs,
                   "steps": named}),
        );
    }
    fence_pack(Value::Object(recipes))
}

fn doc_of(items: Value) -> Value {
    json!({
        "format": 1, "id": "doc-1", "profile": "figure", "title": "T", "description": "D",
        "size": [640, 360], "packs": [PACK],
        "layers": {"main": {"writer": "agent-a", "title": "Main", "order": "a0"}},
        "items": items
    })
}

fn instance(id: &str, kind: &str, params: Value, pos: Value) -> Value {
    json!({"id": id, "kind": kind, "layer": "main", "name": id, "order": "a0",
           "params": params, "at": {"pos": pos}})
}

fn fence(id: &str, post: Value, pos: Value) -> Value {
    instance(id, "fence.run@1", json!({"length": 6, "spacing": 1.5, "post": post}), pos)
}

fn admit(manifest: &Value, tag: &str) -> Packs {
    let mut packs = Packs::default();
    let result = packs
        .admit(manifest, &registry::core())
        .map(|_| ())
        .map_err(|issues| issues.to_vec());
    assert!(
        result.is_ok(),
        "{tag} precondition: the test's fence pack is admitted: {:?}",
        listed(result.as_ref().err().map(Vec::as_slice).unwrap_or(&[]))
    );
    packs
}

fn check(doc: &Value, packs: &Packs) -> CheckResult {
    check_packed(doc, &registry::core(), packs)
}

fn said(i: &Issue) -> String {
    format!(
        "{} {} at {} ids {:?} actual {}: {} {}",
        i.severity, i.code, i.path, i.ids, i.actual, i.what, i.fix
    )
}

fn listed(issues: &[Issue]) -> Vec<String> {
    issues.iter().map(said).collect()
}

fn has_number(text: &str, n: &str) -> bool {
    text.replace(',', "")
        .split(|c: char| !c.is_ascii_digit())
        .any(|t| t == n)
}

fn expansion<'a>(result: &'a CheckResult, id: &str) -> Option<&'a Expansion> {
    result.expansions.iter().find(|e| e.instance == id)
}

fn derived<'a>(result: &'a CheckResult, instance: &str, id: &str) -> Option<&'a Value> {
    expansion(result, instance).and_then(|e| e.derived.get(id))
}

fn derived_ids(result: &CheckResult, instance: &str) -> Option<Vec<String>> {
    expansion(result, instance).map(|e| e.derived.keys().cloned().collect())
}

fn near(v: Option<f64>, want: f64) -> bool {
    v.is_some_and(|v| (v - want).abs() < 1e-6)
}

fn param(item: Option<&Value>, name: &str) -> Option<f64> {
    item.and_then(|i| i["params"][name].as_f64())
}

fn pos_x(item: Option<&Value>) -> Option<f64> {
    item.and_then(|i| i["at"]["pos"][0].as_f64())
}

fn checked_fences(items: Value, tag: &str) -> CheckResult {
    let packs = admit(&fences(), tag);
    let result = check(&doc_of(items), &packs);
    assert!(
        result.ok,
        "{tag} precondition: the document of fence.run@1 instances checks ok; it raised {:?}",
        listed(&result.issues)
    );
    result
}

fn turned(radius: f64) -> Value {
    json!({"recipe": "fence.turned@1", "params": {"radius": radius}})
}

#[test]
fn ac1_fence_run_with_fence_turned_lays_5_posts_at_x_0_to_6_from_1_0_to_1_4_tall() {
    let result = checked_fences(json!({"f1": fence("f1", turned(0.06), json!([0, 0, 0]))}), AC1);
    let ids = derived_ids(&result, "f1");
    for i in 0..5 {
        let shaft = derived(&result, "f1", &format!("f1.post.{i}.shaft"));
        assert!(
            near(pos_x(shaft), XS[i]) && near(param(shaft, "h"), HEIGHTS[i]),
            "{AC1} post {i} of fence.run@1 with post fence.turned@1 should be the derived item \
             f1.post.{i}.shaft at x = {} m, {} m tall; it is {:?}; f1 derives {:?}",
            XS[i],
            HEIGHTS[i],
            shaft,
            ids
        );
    }
    assert!(
        derived(&result, "f1", "f1.post.5.shaft").is_none() && derived(&result, "f1", "f1.post.5").is_none(),
        "{AC1} fence.run@1 at length 6 m and spacing 1.5 m repeats its post 5 times, yet derives \
         a sixth post: {:?}",
        ids
    );
}

#[test]
fn ac1_planted_twin_each_post_has_the_values_radius_0_06_not_the_recipes_default_0_05() {
    let result = checked_fences(json!({"f1": fence("f1", turned(0.06), json!([0, 0, 0]))}), AC1);
    for i in 0..5 {
        let id = format!("f1.post.{i}.top");
        let top = derived(&result, "f1", &id);
        assert!(
            near(param(top, "radius"), 0.06),
            "{AC1} the derived item {id} has radius {:?}, not the value's 0.06 m (fence.turned@1's \
             default radius is 0.05 m); it is {:?}; f1 derives {:?}",
            param(top, "radius"),
            top,
            derived_ids(&result, "f1")
        );
    }
}

#[test]
fn ac1_fence_run_with_fence_square_lays_5_boxes_0_1_wide_at_the_same_places_and_heights() {
    let result = checked_fences(
        json!({"f1": fence("f1", json!({"recipe": "fence.square@1"}), json!([0, 0, 0]))}),
        AC1,
    );
    let ids = derived_ids(&result, "f1");
    for i in 0..5 {
        let shaft = derived(&result, "f1", &format!("f1.post.{i}.shaft"));
        assert!(
            near(pos_x(shaft), XS[i])
                && near(param(shaft, "h"), HEIGHTS[i])
                && near(param(shaft, "w"), 0.1)
                && shaft.is_some_and(|s| s["kind"] == "test.rect@1"),
            "{AC1} post {i} of fence.run@1 with post fence.square@1 should be a test.rect@1 box \
             f1.post.{i}.shaft 0.1 m wide at x = {} m, {} m tall; it is {:?}; f1 derives {:?}",
            XS[i],
            HEIGHTS[i],
            shaft,
            ids
        );
    }
    assert!(
        derived(&result, "f1", "f1.post.5").is_none()
            && !ids.iter().flatten().any(|d| d.ends_with(".top")),
        "{AC1} fence.run@1 with fence.square@1 derives a sixth post or a turned post's top: {:?}",
        ids
    );
}

fn refused(post: Value, tag: &str) -> CheckResult {
    let packs = admit(&fences(), tag);
    check(&doc_of(json!({"f1": fence("f1", post, json!([0, 0, 0]))})), &packs)
}

fn refusal_of(result: &CheckResult, code: Option<&str>, words: &[&str]) -> bool {
    !result.ok
        && result.issues.iter().any(|i| {
            let text = said(i);
            i.severity == "error"
                && i.path.contains("params/post")
                && code.is_none_or(|c| i.code == c)
                && words.iter().all(|w| text.contains(w))
        })
}

#[test]
fn ac2_fence_lamp_without_height_and_a_choice_height_are_refused_at_params_post() {
    let lamp = refused(json!({"recipe": "fence.lamp@1", "params": {}}), AC2);
    assert!(
        refusal_of(&lamp, None, &["fence.lamp", "height"]),
        "{AC2} a post value naming fence.lamp@1, which has no height input, raises no error at \
         params/post naming fence.lamp and height; ok = {}, the check raised {:?}",
        lamp.ok,
        listed(&lamp.issues)
    );
    let picket = refused(json!({"recipe": "fence.picket@1", "params": {}}), AC2);
    assert!(
        refusal_of(&picket, Some("out_of_range"), &["fence.picket", "height", "number", "choice"]),
        "{AC2} a post value naming fence.picket@1, whose height is a choice, raises no out_of_range \
         at params/post naming fence.picket, height, number and choice; ok = {}, the check raised {:?}",
        picket.ok,
        listed(&picket.issues)
    );
}

#[test]
fn ac2_a_value_setting_height_and_fence_rail_with_no_color_set_are_refused_at_params_post() {
    let set = refused(json!({"recipe": "fence.turned@1", "params": {"height": 2}}), AC2);
    assert!(
        refusal_of(&set, None, &["fence.turned", "height"]),
        "{AC2} a post value whose params set the signature's height raises no error at params/post \
         naming fence.turned and height; ok = {}, the check raised {:?}",
        set.ok,
        listed(&set.issues)
    );
    let rail = refused(json!({"recipe": "fence.rail@1", "params": {}}), AC2);
    assert!(
        refusal_of(&rail, None, &["fence.rail", "color"]),
        "{AC2} a post value naming fence.rail@1, whose color has no default and is set by neither \
         side, raises no error at params/post naming fence.rail and color; ok = {}, the check \
         raised {:?}",
        rail.ok,
        listed(&rail.issues)
    );
}

#[test]
fn ac3_planted_twin_fences_of_radius_0_06_and_0_04_expand_under_two_keys_and_draw_their_own_radius() {
    let result = checked_fences(
        json!({
            "f1": fence("f1", turned(0.06), json!([0, 0, 0])),
            "f2": fence("f2", turned(0.04), json!([0, 5, 0]))
        }),
        AC3,
    );
    let keys = (
        expansion(&result, "f1").map(|e| e.key.clone()),
        expansion(&result, "f2").map(|e| e.key.clone()),
    );
    assert!(
        keys.0.is_some() && keys.1.is_some() && keys.0 != keys.1,
        "{AC3} fences whose post values differ in radius (0.06 m, 0.04 m) should expand under two \
         keys; f1 and f2 have keys {:?}",
        keys
    );
    for (fence, want) in [("f1", 0.06), ("f2", 0.04)] {
        for i in 0..5 {
            let id = format!("{fence}.post.{i}.top");
            let top = derived(&result, fence, &id);
            assert!(
                near(param(top, "radius"), want) && result.draws.contains(&id),
                "{AC3} the derived item {id} should draw with radius {want} m; its radius is {:?}, \
                 draws = {}; it is {:?}",
                param(top, "radius"),
                result.draws.contains(&id),
                top
            );
        }
    }
}

#[test]
fn ac3_two_fences_with_equal_post_values_share_one_key() {
    let result = checked_fences(
        json!({
            "f1": fence("f1", turned(0.06), json!([0, 0, 0])),
            "f2": fence("f2", turned(0.06), json!([0, 5, 0]))
        }),
        AC3,
    );
    let keys = (
        expansion(&result, "f1").map(|e| e.key.clone()),
        expansion(&result, "f2").map(|e| e.key.clone()),
    );
    assert!(
        keys.0.is_some() && keys.0 == keys.1,
        "{AC3} fences with equal post values {{recipe: fence.turned@1, params: {{radius: 0.06}}}} \
         should share one key; f1 and f2 have keys {:?}",
        keys
    );
}

#[test]
fn ac4_fence_run_passed_as_its_own_post_is_refused_with_cycle_naming_the_chain() {
    let result = refused(json!({"recipe": "fence.run@1", "params": {}}), AC4);
    let cycle = result
        .issues
        .iter()
        .any(|i| i.code == "cycle" && said(i).contains("fence.run"));
    assert!(
        !result.ok && cycle,
        "{AC4} an instance of fence.run@1 whose post is fence.run@1 raises no cycle naming the \
         chain through fence.run; ok = {}, the check raised {:?}; f1 derives {:?}",
        result.ok,
        listed(&result.issues),
        derived_ids(&result, "f1")
    );
}

#[test]
fn ac4_planted_twin_a_chain_of_values_five_recipes_deep_is_refused_naming_5_and_4() {
    let doc = doc_of(json!({"n1": instance("n1", "fence.d1@1", json!({}), json!([0, 0, 0]))}));
    let four = check(
        &doc,
        &admit(&value_chain(&["d1", "d2", "d3", "d4"], &["inner"; 4], None), AC4),
    );
    assert!(
        four.ok && expansion(&four, "n1").is_some(),
        "{AC4} precondition: a chain of values four recipes deep, fence.d1@1 passed fence.d2@1 \
         passed fence.d3@1 passed fence.d4@1, checks ok and expands; ok = {}, the check raised {:?}",
        four.ok,
        listed(&four.issues)
    );
    let five = check(
        &doc,
        &admit(&value_chain(&["d1", "d2", "d3", "d4", "d5"], &["inner"; 5], None), AC4),
    );
    let deep = five
        .issues
        .iter()
        .any(|i| i.code == "out_of_range" && has_number(&said(i), "5") && has_number(&said(i), "4"));
    assert!(
        !five.ok && deep && expansion(&five, "n1").is_none(),
        "{AC4} a chain of values five recipes deep, fence.d1@1 to fence.d5@1, is admitted or \
         refused without an out_of_range naming the depth 5 and the limit 4; ok = {}, the check \
         raised {:?}; n1 derives {:?}",
        five.ok,
        listed(&five.issues),
        derived_ids(&five, "n1")
    );
}

fn chain_pack() -> Value {
    value_chain(
        &["block", "floor", "room", "shelf"],
        &["floors", "rooms", "shelves", "books"],
        Some(1024),
    )
}

#[test]
#[ignore = "run by ac5's test in a child process under a memory limit and a deadline"]
fn ac5_child_checks_the_four_recipe_value_chain_and_prints_what_it_found() {
    let packs = admit(&chain_pack(), AC5);
    let doc = doc_of(json!({"t1": instance("t1", "fence.block@1", json!({}), json!([0, 0, 0]))}));
    let began = Instant::now();
    let result = check(&doc, &packs);
    let check_ms = began.elapsed().as_secs_f64() * 1000.0;
    let issues: Vec<Value> = result
        .issues
        .iter()
        .map(|i| json!({"code": i.code, "path": i.path, "ids": i.ids, "said": said(i)}))
        .collect();
    println!("{CHILD_MARK} {}", json!({"ms": check_ms, "ok": result.ok, "issues": issues}));
}

fn rss_bytes(pid: u32) -> Option<u64> {
    let out = Command::new("ps")
        .args(["-o", "rss=", "-p", &pid.to_string()])
        .output()
        .ok()?;
    String::from_utf8_lossy(&out.stdout)
        .trim()
        .parse::<u64>()
        .ok()
        .map(|kb| kb * 1024)
}

#[test]
fn ac5_four_recipe_values_each_repeating_1024_are_refused_over_budget_in_a_child_under_64_mb_in_under_1_s() {
    let exe = std::env::current_exe().expect("the test binary's own path");
    let mut child = Command::new(exe)
        .args(["--ignored", "--exact", CHILD_TEST, "--nocapture", "--test-threads=1"])
        .env("RUST_BACKTRACE", "0")
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .expect("the child test binary starts");
    let mut stdout = child.stdout.take().expect("the child's stdout");
    let mut stderr = child.stderr.take().expect("the child's stderr");
    let out = std::thread::spawn(move || {
        let mut s = String::new();
        let _ = stdout.read_to_string(&mut s);
        s
    });
    let err = std::thread::spawn(move || {
        let mut s = String::new();
        let _ = stderr.read_to_string(&mut s);
        s
    });
    let pid = child.id();
    let (ended, ends) = channel();
    let waiter = std::thread::spawn(move || {
        let status = child.wait();
        let _ = ended.send(());
        status
    });
    let began = Instant::now();
    let (mut peak, mut stopped) = (0u64, None);
    loop {
        match ends.recv_timeout(CHILD_SAMPLE) {
            Ok(()) | Err(RecvTimeoutError::Disconnected) => break,
            Err(RecvTimeoutError::Timeout) => {}
        }
        if let Some(bytes) = rss_bytes(pid) {
            peak = peak.max(bytes);
            if bytes > CHILD_LIMIT_BYTES {
                stopped = Some(format!("its resident memory reached {bytes} bytes, past the limit of {CHILD_LIMIT_BYTES}"));
            }
        }
        if stopped.is_none() && began.elapsed() > CHILD_DEADLINE {
            stopped = Some(format!("it ran past the deadline of {} s", CHILD_DEADLINE.as_secs()));
        }
        if stopped.is_some() {
            let _ = Command::new("kill").args(["-KILL", &pid.to_string()]).status();
            let _ = ends.recv();
            break;
        }
    }
    let _ = waiter.join();
    let (out, err) = (out.join().unwrap_or_default(), err.join().unwrap_or_default());
    assert!(
        stopped.is_none(),
        "{AC5} the child checking t1, a fence.block@1 passed fence.floor@1 passed fence.room@1 \
         passed fence.shelf@1, each repeating 1,024 times, was stopped: {}; peak {peak} bytes; \
         stderr ends {:?}",
        stopped.unwrap_or_default(),
        err.chars().rev().take(1500).collect::<String>().chars().rev().collect::<String>()
    );
    let line = out
        .lines()
        .find_map(|l| l.split_once(CHILD_MARK).map(|(_, rest)| rest.trim()))
        .unwrap_or_else(|| panic!("{AC5} the child printed no {CHILD_MARK} line; stdout {out:?}; stderr {err:?}"));
    let report: Value = serde_json::Deserializer::from_str(line)
        .into_iter::<Value>()
        .next()
        .and_then(Result::ok)
        .unwrap_or_else(|| panic!("{AC5} the text after {CHILD_MARK} is no JSON value: {line:?}"));
    let reported_ms = report["ms"].as_f64().unwrap_or(f64::INFINITY);
    let steps = ["steps/floors", "steps/rooms", "steps/shelves", "steps/books"];
    let refusal = report["issues"].as_array().into_iter().flatten().any(|i| {
        let text = i["said"].as_str().unwrap_or("");
        let path = i["path"].as_str().unwrap_or("");
        i["code"] == "over_budget"
            && i["ids"]
                .as_array()
                .is_some_and(|ids| ids.iter().filter_map(Value::as_str).any(|d| d == "t1" || d.starts_with("t1.")))
            && steps.iter().any(|s| path.contains(s))
            && has_number(text, CAP)
    });
    assert!(
        report["ok"] == false && refusal && reported_ms < 1000.0,
        "{AC5} the check of t1 took {reported_ms} ms (under 1,000 wanted), ok = {}, and should raise \
         over_budget naming t1, a step of the chain (floors, rooms, shelves or books) and the cap \
         {CAP}; peak {peak} bytes; it raised {}",
        report["ok"],
        report["issues"]
    );
}

fn driven(section: &str, entry: Value, target: &str) {
    let packs = admit(&fences(), AC6);
    let mut doc = doc_of(json!({"f1": fence("f1", turned(0.06), json!([0, 0, 0]))}));
    doc[section] = json!({"grow": entry});
    let result = check(&doc, &packs);
    let refusal = result.issues.iter().any(|i| {
        let text = said(i);
        i.severity == "error"
            && (i.path.starts_with(&format!("{section}/grow")) || i.ids.iter().any(|d| d == "grow"))
            && text.contains(target)
    });
    assert!(
        !result.ok && refusal,
        "{AC6} a {section} entry grow targeting {target} raises no error naming {section}/grow and \
         the path {target}; ok = {}, the check raised {:?}",
        result.ok,
        listed(&result.issues)
    );
}

#[test]
fn ac6_a_channel_on_items_f1_params_post_params_radius_is_refused_naming_it_and_the_path() {
    let target = "items/f1/params/post/params/radius";
    driven(
        "channels",
        json!({"target": target, "type": "f32",
               "keys": {"k0": {"t": "0s", "value": 0.06, "interp": "linear"},
                        "k1": {"t": "1s", "value": 0.08}}}),
        target,
    );
}

#[test]
fn ac6_a_driver_bound_to_items_f1_params_post_is_refused_naming_it_and_the_path() {
    let target = "items/f1/params/post";
    driven("drivers", json!({"target": target, "expr": "1"}), target);
}
