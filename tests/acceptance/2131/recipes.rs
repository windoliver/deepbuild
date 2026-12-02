use deep_canvas::document::{apply_ops, check_packed, CheckResult, Issue, Packs, Writing};
use deep_canvas::kinds::{lookup, registry as kinds_registry, Lookup};
use deep_canvas::registry;
use serde_json::{json, Value};

const AC1: &str = "#2131.e7e5120c";
const AC2: &str = "#2131.ea018690";
const AC3: &str = "#2131.9c151fa0";
const AC4: &str = "#2131.1bd7f8b9";
const AC5: &str = "#2131.feebc8a1";
const AC6: &str = "#2131.225d3bba";
const AC7: &str = "#2131.9f533089";
const AC8: &str = "#2131.335a7df9";

fn nest_pack(recipes: Value) -> Value {
    json!({
        "id": "test/nest", "name": "nest", "version": "1.0.0", "license": "MIT",
        "description": "recipes in recipes",
        "requires": {"core": ">=0.0.0", "modules": {}},
        "recipes": recipes
    })
}

fn rect_step() -> Value {
    json!({"op": "mark", "kind": "test.rect@1", "params": {"w": 10, "h": 10}})
}

fn nested_pack(inner_op: &str) -> Value {
    nest_pack(json!({
        "nest.leaf@1": {"id": "nest.leaf", "version": "1.0", "steps": {"r": rect_step()}},
        "nest.box@1": {"id": "nest.box", "version": "1.0",
                       "steps": {"inner": {"op": inner_op, "kind": "nest.leaf@1"}}}
    }))
}

fn curve_pack(inputs: Value, step: Value) -> Value {
    nest_pack(json!({"nest.row@1": {
        "id": "nest.row", "version": "1.0",
        "inputs": inputs,
        "steps": step
    }}))
}

fn doc_of(pack: &str, items: Value) -> Value {
    json!({
        "format": 1, "id": "doc-1", "profile": "figure", "title": "T", "description": "D",
        "size": [640, 360], "packs": [pack],
        "layers": {"main": {"writer": "agent-a", "title": "Main", "order": "a0"}},
        "items": items
    })
}

fn instance(id: &str, kind: &str, params: Value, pos: Value) -> Value {
    json!({"id": id, "kind": kind, "layer": "main", "name": id, "order": "a0",
           "params": params, "at": {"pos": pos}})
}

fn admitted(manifest: &Value) -> (Packs, Result<(), Vec<Issue>>) {
    let mut packs = Packs::default();
    let result = packs
        .admit(manifest, &registry::core())
        .map(|_| ())
        .map_err(|issues| issues.to_vec());
    (packs, result)
}

fn admit(manifest: &Value, tag: &str) -> Packs {
    let (packs, result) = admitted(manifest);
    assert!(
        result.is_ok(),
        "{tag} precondition: the test's pack is admitted: {:?}",
        listed(result.as_ref().err().map(Vec::as_slice).unwrap_or(&[]))
    );
    packs
}

fn check(doc: &Value, packs: &Packs) -> CheckResult {
    check_packed(doc, &registry::core(), packs)
}

fn listed(issues: &[Issue]) -> Vec<String> {
    issues
        .iter()
        .map(|i| format!("{} {} at {}: {}", i.severity, i.code, i.path, i.what))
        .collect()
}

fn derived_ids(result: &CheckResult, instance: &str) -> Option<Vec<String>> {
    result
        .expansions
        .iter()
        .find(|e| e.instance == instance)
        .map(|e| e.derived.keys().cloned().collect())
}

fn break_out(doc: &mut Value, packs: &Packs, instance: &str, item: &str) -> Result<(), Issue> {
    let kinds = kinds_registry();
    let knows = |k: &str| !matches!(lookup(&kinds, k), Lookup::UnknownKind);
    let writing = Writing {
        layer: "main",
        writer: "agent-a",
        you: false,
        base: None,
        knows: &knows,
        packs: Some(packs),
    };
    let patch = json!({"patch": "01J9Z00000000000000000AC96", "doc": "doc-1", "base": 0,
        "reason": "r", "ops": [{"op": "break_out", "instance": instance, "item": item}]});
    apply_ops(doc, &patch, "patch", "doc-1", &writing)
        .map(|_| ())
        .map_err(|e| *e)
}

fn pos_of(item: &Value) -> Option<Vec<f64>> {
    item["at"]["pos"]
        .as_array()
        .map(|a| a.iter().filter_map(Value::as_f64).collect())
}

#[test]
fn ac1_a_recipe_kind_under_op_mark_is_refused_at_steps_inner_op() {
    let (packs, admission) = admitted(&nested_pack("mark"));
    let doc = doc_of(
        "test/nest@1.0.0",
        json!({"n1": instance("n1", "nest.box@1", json!({}), json!([10, 0, 0]))}),
    );
    let result = check(&doc, &packs);
    let named = result
        .issues
        .iter()
        .any(|i| i.severity == "error" && i.path.ends_with("steps/inner/op"));
    assert!(
        !result.ok && named,
        "{AC1} a document instancing nest.box, whose step `inner` is `{{op: mark, kind: \
         nest.leaf@1}}`, checks with ok = {} and no error names steps/inner/op; the pack's \
         admission gave {:?}; the check raised {:?}; n1 derived {:?}",
        result.ok,
        admission.as_ref().err().map(|e| listed(e)),
        listed(&result.issues),
        derived_ids(&result, "n1")
    );
}

#[test]
fn ac2_breaking_out_n1_inner_r_is_refused_naming_it_or_leaves_n1_expanding() {
    let packs = admit(&nested_pack("recipe"), AC2);
    let mut doc = doc_of(
        "test/nest@1.0.0",
        json!({"n1": instance("n1", "nest.box@1", json!({}), json!([10, 0, 0]))}),
    );
    let before = check(&doc, &packs);
    assert!(
        before.ok
            && derived_ids(&before, "n1").is_some_and(|d| d.contains(&"n1.inner.r".to_string())),
        "{AC2} precondition: the document checks ok and n1 derives n1.inner.r: {:?}, {:?}",
        listed(&before.issues),
        derived_ids(&before, "n1")
    );
    match break_out(&mut doc, &packs, "n1", "n1.inner.r") {
        Err(issue) => {
            let names = issue.ids.iter().any(|i| i == "n1.inner.r")
                || issue.what.contains("n1.inner.r")
                || issue.path.contains("n1.inner.r");
            assert!(
                names,
                "{AC2} break_out of n1.inner.r is refused without naming the item: {} at {} \
                 (ids {:?}): {}",
                issue.code, issue.path, issue.ids, issue.what
            );
        }
        Ok(()) => {
            let after = check(&doc, &packs);
            let expands = derived_ids(&after, "n1");
            assert!(
                after.ok && expands.is_some(),
                "{AC2} break_out of n1.inner.r applies (n1.broken_out = {}), but then the check \
                 has ok = {} and n1 expands to {:?}; the check raised {:?}",
                doc["items"]["n1"]["broken_out"],
                after.ok,
                expands,
                listed(&after.issues)
            );
        }
    }
}

fn curve_doc() -> Value {
    doc_of(
        "test/nest@1.0.0",
        json!({
            "n1": instance("n1", "nest.row@1", json!({}), json!([10, 0, 0])),
            "rail": {"id": "rail", "kind": "test.rect@1", "layer": "main", "name": "rail",
                     "order": "a1", "params": {"points": [[0, 0, 0], [4, 0, 0], [4, 0, -2]]}}
        }),
    )
}

#[test]
fn ac3_a_copy_along_a_curve_item_breaks_out() {
    let packs = admit(
        &curve_pack(
            json!({"rail": {"type": "ID", "default": "rail"}}),
            json!({"post": {"op": "mark", "kind": "test.rect@1",
                            "repeat": {"along": "rail", "count": 4, "as": "i"},
                            "params": {"w": 1, "h": 1}}}),
        ),
        AC3,
    );
    let mut doc = curve_doc();
    let before = check(&doc, &packs);
    assert!(
        derived_ids(&before, "n1").is_some_and(|d| d.contains(&"n1.post.1".to_string())),
        "{AC3} precondition: the check of the curve test's document expands n1 to n1.post.1: \
         {:?}, {:?}",
        listed(&before.issues),
        derived_ids(&before, "n1")
    );
    let applied = break_out(&mut doc, &packs, "n1", "n1.post.1");
    let held = doc["items"].get("n1.post.1").is_some();
    let listed_out = doc["items"]["n1"]["broken_out"]
        .as_array()
        .is_some_and(|l| l.iter().any(|v| v == "n1.post.1"));
    assert!(
        applied.is_ok() && held && listed_out,
        "{AC3} break_out {{instance: n1, item: n1.post.1}}: applied = {}, the document holds \
         n1.post.1 = {held}, n1.broken_out = {}",
        match &applied {
            Ok(()) => "yes".to_string(),
            Err(e) => format!("refused {} at {}: {}", e.code, e.path, e.what),
        },
        doc["items"]["n1"]["broken_out"]
    );
}

#[test]
fn ac4_a_false_condition_leaves_out_a_step_along_no_rail() {
    let packs = admit(
        &curve_pack(
            json!({"fence": {"type": "bool", "default": false},
                   "rail": {"type": "ID", "default": ""}}),
            json!({"base": rect_step(),
                   "post": {"op": "mark", "kind": "test.rect@1", "when": "fence",
                            "repeat": {"along": "rail", "count": 4, "as": "i"},
                            "params": {"w": 1, "h": 1}}}),
        ),
        AC4,
    );
    let doc = doc_of(
        "test/nest@1.0.0",
        json!({"n1": instance("n1", "nest.row@1", json!({"fence": false}), json!([10, 0, 0]))}),
    );
    let result = check(&doc, &packs);
    let derived = derived_ids(&result, "n1");
    let from_post: Vec<String> = derived
        .iter()
        .flatten()
        .filter(|d| d.starts_with("n1.post"))
        .cloned()
        .collect();
    assert!(
        result.ok && derived.is_some() && from_post.is_empty(),
        "{AC4} an instance with fence: false and no rail checks with ok = {}, n1 expands to \
         {:?} (from the step `post`: {:?}); the check raised {:?}",
        result.ok,
        derived,
        from_post,
        listed(&result.issues)
    );
}

#[test]
fn ac5_a_step_at_with_only_rot_stands_at_the_instances_origin() {
    let packs = admit(
        &json!({
            "id": "test/chart", "name": "chart", "version": "1.0.0", "license": "MIT",
            "description": "bars",
            "requires": {"core": ">=0.0.0", "modules": {}},
            "recipes": {"chart.bars@1": {
                "id": "chart.bars", "version": "1.0",
                "inputs": {"n": {"type": "integer", "default": 3, "min": 1, "max": 12}},
                "steps": {"bars": {
                    "op": "mark", "kind": "test.rect@1",
                    "repeat": {"count": "n", "as": "i"},
                    "params": {"w": 16, "h": "40 + 8 * i"},
                    "at": {"rot": [0, 0, 90]}
                }}
            }}
        }),
        AC5,
    );
    let doc = doc_of(
        "test/chart@1.0.0",
        json!({"c1": instance("c1", "chart.bars@1", json!({"n": 1}), json!([40, 40, 0]))}),
    );
    let result = check(&doc, &packs);
    let item = result
        .expansions
        .iter()
        .find(|e| e.instance == "c1")
        .and_then(|e| e.derived.get("c1.bars.0"))
        .cloned();
    let pos = item.as_ref().and_then(pos_of);
    assert!(
        pos.as_deref() == Some(&[40.0, 40.0, 0.0][..]),
        "{AC5} the derived item c1.bars.0 of a step `at: {{rot: [0, 0, 90]}}` under an instance \
         at pos [40, 40, 0] has at.pos {:?}, not [40, 40, 0]; its at is {}; the check raised {:?}",
        pos,
        item.as_ref().map(|i| i["at"].clone()).unwrap_or(Value::Null),
        listed(&result.issues)
    );
}

#[test]
fn ac6_a_channel_on_an_input_a_count_reads_through_a_let_is_refused_at_its_target() {
    let packs = admit(
        &nest_pack(json!({"nest.fence@1": {
            "id": "nest.fence", "version": "1.0",
            "inputs": {"posts": {"type": "integer", "default": 2, "min": 1, "max": 12}},
            "let": {"n": "posts * 2"},
            "steps": {"post": {"op": "mark", "kind": "test.rect@1",
                               "repeat": {"count": "n", "as": "i"},
                               "params": {"w": 1, "h": 1}}}
        }})),
        AC6,
    );
    let mut doc = doc_of(
        "test/nest@1.0.0",
        json!({"f1": instance("f1", "nest.fence@1", json!({"posts": 2}), json!([0, 0, 0]))}),
    );
    doc["channels"] = json!({"grow": {"target": "items/f1/params/posts", "type": "f32",
        "keys": {"k0": {"t": "0s", "value": 2, "interp": "linear"},
                 "k1": {"t": "1s", "value": 6}}}});
    let result = check(&doc, &packs);
    let refused = result
        .issues
        .iter()
        .any(|i| i.code == "out_of_range" && i.path == "channels/grow/target");
    assert!(
        refused,
        "{AC6} a document channel on items/f1/params/posts, which the count reads through the \
         let n = posts * 2, raises no out_of_range at channels/grow/target; ok = {}, the check \
         raised {:?}",
        result.ok,
        listed(&result.issues)
    );
}

#[test]
fn ac7_a_failing_recipe_let_is_reported_at_items_id_let_n() {
    let packs = admit(
        &nest_pack(json!({"nest.part@1": {
            "id": "nest.part", "version": "1.0",
            "inputs": {"zero": {"type": "number", "default": 1}},
            "let": {"n": "1 / zero"},
            "steps": {"bar": {"op": "mark", "kind": "test.rect@1", "params": {"w": "n", "h": 1}}}
        }})),
        AC7,
    );
    let doc = doc_of(
        "test/nest@1.0.0",
        json!({"f1": instance("f1", "nest.part@1", json!({"zero": 0}), json!([0, 0, 0]))}),
    );
    let result = check(&doc, &packs);
    let at_let = result.issues.iter().any(|i| i.path == "items/f1/let/n");
    assert!(
        at_let,
        "{AC7} the let n = 1 / zero of an instance f1 with zero = 0 raises no issue at \
         items/f1/let/n; ok = {}, the check raised {:?}",
        result.ok,
        listed(&result.issues)
    );
}

#[test]
fn ac8_a_repeat_with_a_count_and_no_as_is_told_as_is_missing() {
    let (_, admission) = admitted(&nest_pack(json!({"nest.posts@1": {
        "id": "nest.posts", "version": "1.0",
        "steps": {"post": {"op": "mark", "kind": "test.rect@1",
                           "repeat": {"count": 3},
                           "params": {"w": 1, "h": 1}}}
    }})));
    let issues = admission.err().unwrap_or_default();
    let at_repeat: Vec<&Issue> = issues
        .iter()
        .filter(|i| i.path.ends_with("steps/post/repeat"))
        .collect();
    let names_as = |what: &str| {
        what.split(|c: char| !c.is_ascii_alphanumeric() && c != '_')
            .any(|w| w == "as")
    };
    let says_count_missing = |what: &str| {
        let w = what.to_lowercase();
        [
            "without a count",
            "no count",
            "count is missing",
            "missing count",
            "missing a count",
            "lacks a count",
            "has no count",
            "needs a count",
        ]
        .iter()
        .any(|p| w.contains(p))
    };
    let told = at_repeat
        .iter()
        .any(|i| names_as(&i.what) && !says_count_missing(&i.what));
    let wrong: Vec<&str> = at_repeat
        .iter()
        .filter(|i| says_count_missing(&i.what))
        .map(|i| i.what.as_str())
        .collect();
    assert!(
        told && wrong.is_empty(),
        "{AC8} the pack check of a step `repeat: {{count: 3}}` with no `as` raises at \
         steps/post/repeat {:?}, none naming `as` without saying a count is missing (said a \
         count is missing: {:?}); all issues {:?}",
        at_repeat.iter().map(|i| i.what.as_str()).collect::<Vec<_>>(),
        wrong,
        listed(&issues)
    );
}
