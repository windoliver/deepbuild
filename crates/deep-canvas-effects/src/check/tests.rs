use serde_json::{json, Value};

use super::read_and_check;
use crate::graph::Class;

fn answering(light: Value) -> Value {
    json!({"id": "cel", "kind": "material", "origin": "composed", "about": "A response.",
        "steps": {}, "outputs": {}, "cost": {"ns_per_px": 50}, "light": light})
}

fn response(first: Value) -> Value {
    json!({"steps": {"d": first, "c": {"op": "mul@1", "args": {"a": "radiance", "b": "d"}}},
        "outputs": {"radiance": "c"}})
}

fn stepped_i32_tally(prev: Value, before_add: Value, a: &str, by: i64) -> Value {
    let mut steps = json!({"e": {"op": "element@1"}, "x": {"op": "read@1", "args": {"buf": "prev", "i": "e"}},
        "n": {"op": "add@1", "args": {"a": a, "b": by}},
        "w": {"op": "write@1", "args": {"buf": "state", "i": "e", "v": "n"}}});
    if let (Some(m), Value::Object(more)) = (steps.as_object_mut(), before_add) {
        m.extend(more);
    }
    json!({"id": "tally", "kind": "compute", "origin": "composed", "about": "An i32 tally each step.",
        "inputs": {"prev": prev}, "steps": steps,
        "outputs": {"state": {"storage": {"type": "i32", "count": 64}, "carry": {"every": 60, "budget": 65536}}},
        "elements": 64, "workgroup": 64, "stepped": {"rate": 120}, "cost": {"ns_per_element": 1}})
}

fn carried_i32(range: Option<[i64; 2]>) -> Value {
    let mut prev = json!({"type": "i32", "count": 64,
        "from": {"storage": {"op": "tally", "output": "state", "step": "previous"}}});
    if let Some(r) = range {
        prev["range"] = json!(r);
    }
    prev
}

#[test]
fn an_i32_add_whose_declared_range_can_still_leave_the_i32_range_is_refused() {
    let wide = stepped_i32_tally(carried_i32(Some([0, 2_147_483_520])), Value::Null, "x", 128);
    let issues = read_and_check(&wide).expect_err("the add can reach 2^31, one past i32::MAX");
    assert!(
        issues
            .iter()
            .any(|i| i.code == "operator.value" && i.step.as_deref() == Some("n")),
        "{issues:?}"
    );
}

#[test]
fn an_i32_add_after_a_guard_step_that_bounds_its_input_stays_exact() {
    let clamp = json!({"g": {"op": "clamp@1", "args": {"x": "x", "lo": -1000, "hi": 1000}}});
    let checked = read_and_check(&stepped_i32_tally(carried_i32(None), clamp, "g", 1000))
        .expect("the guarded tally checks");
    assert_eq!(checked.class, Class::Exact);
}

#[test]
fn a_light_response_counts_once_for_each_light_a_cluster_holds() {
    let ndl = json!({"op": "dot@1", "args": {"a": "n", "b": "l"}});
    let c = read_and_check(&answering(response(ndl))).expect("it checks");
    let light = &c.responses["light"];
    assert!(light.estimate > 0.0);
    let lights = deep_canvas_scene3d::light::SHADED as f64;
    assert_eq!(c.estimate, light.estimate * lights);
    assert_eq!(c.class, Class::SameMachine);
}

#[test]
fn a_light_response_takes_no_derivative() {
    let ddx = json!({"op": "ddx@1", "args": {"x": "shadow"}});
    let issues = read_and_check(&answering(response(ddx))).unwrap_err();
    assert_eq!(issues[0].reason, Some("derivative_in_divergent_flow"));
    assert_eq!(issues[0].path.as_deref(), Some("light"));
}

fn counter(ty: &str, by: Value) -> Value {
    json!({"id": "count", "kind": "compute", "origin": "composed", "about": "A count each step.",
        "inputs": {"prev": {"type": ty, "count": 64, "range": [-1000, 1000], "from": {"storage": {"op": "count", "output": "state", "step": "previous"}}}},
        "steps": {"e": {"op": "element@1"}, "x": {"op": "read@1", "args": {"buf": "prev", "i": "e"}},
            "n": {"op": "add@1", "args": {"a": "x", "b": by}}, "w": {"op": "write@1", "args": {"buf": "state", "i": "e", "v": "n"}}},
        "outputs": {"state": {"storage": {"type": ty, "count": 64}, "carry": {"every": 60, "budget": 65536}}},
        "elements": 64, "workgroup": 64, "stepped": {"rate": 120}, "cost": {"ns_per_element": 1}})
}

#[test]
fn a_stepped_operator_carries_the_class_of_its_steps() {
    let whole = read_and_check(&counter("i32", json!(3))).expect("the integer counter checks");
    assert_eq!(whole.class, Class::Exact);
    let float = read_and_check(&counter("f32", json!(0.5))).expect("the float counter checks");
    assert_eq!(float.class, Class::SameMachine);
}

mod groups {
    use serde_json::{json, Map, Value};

    use crate::check::{
        check_with, read_and_check, CheckOptions, Checked, Flattening, FLATTENING_PLANTED,
    };
    use crate::graph::{read, Arg, Issue};

    fn painted(steps: Value, output: &str, groups: Value, ns: f64) -> Value {
        json!({"id": "paint", "kind": "material", "origin": "composed", "about": "Paint from groups.",
            "inputs": {}, "steps": steps, "outputs": {"roughness": output},
            "cost": {"ns_per_px": ns}, "groups": groups})
    }

    fn call(name: &str, x: Value) -> Value {
        json!({"op": "use@1", "args": {"name": name, "x": x}})
    }

    fn group(input: &str, output: &str, steps: Value) -> Value {
        json!({"inputs": {"x": input}, "outputs": {"y": output}, "steps": steps})
    }

    fn chain(links: usize) -> Map<String, Value> {
        (1..=links)
            .map(|k| {
                let steps = if k == links {
                    json!({"y": {"op": "mul@1", "args": {"a": "x", "b": 0.5}}})
                } else {
                    json!({"in": call(&format!("g{}", k + 1), json!("x")),
                        "y": {"op": "add@1", "args": {"a": "in.y", "b": 0.125}}})
                };
                (format!("g{k}"), group("f32", "f32", steps))
            })
            .collect()
    }

    fn refusal(op: &Value) -> Issue {
        read_and_check(op).unwrap_err().remove(0)
    }

    fn fixed(c: &Checked, output: &str) -> Value {
        let Arg::Ref(id, None) = &c.op.outputs[output] else {
            panic!("{output} reads no step");
        };
        c.op.steps[id].fields["value"].clone()
    }

    #[test]
    fn four_nested_groups_flatten_and_a_fifth_is_refused_at_its_call() {
        let nested = |n| {
            painted(
                json!({"g": call("g1", json!(0.5))}),
                "g.y",
                chain(n).into(),
                9.0,
            )
        };
        let c = read_and_check(&nested(4)).unwrap();
        assert_eq!(fixed(&c, "roughness"), json!(0.625));
        let deep = refusal(&nested(5));
        assert_eq!(
            (deep.code, deep.step.as_deref()),
            ("op.group_depth", Some("g__in__in__in__in"))
        );
    }

    #[test]
    fn groups_that_call_each_other_are_refused_as_a_cycle() {
        let around = |next: &str| {
            group(
                "f32",
                "f32",
                json!({"in": call(next, json!("x")),
                "y": {"op": "add@1", "args": {"a": "in.y", "b": 1.0}}}),
            )
        };
        let groups = json!({"g1": around("g2"), "g2": around("g1")});
        let i = refusal(&painted(
            json!({"g": call("g1", json!(0.5))}),
            "g.y",
            groups,
            9.0,
        ));
        assert_eq!(i.code, "op.group_cycle");
        assert!(
            i.message.contains("g1") && i.message.contains("g2"),
            "{}",
            i.message
        );
    }

    #[test]
    fn a_value_that_does_not_fit_a_socket_is_refused_with_both_types() {
        let double = json!({"y": {"op": "mul@1", "args": {"a": "x", "b": 2.0}}});
        for (input, output, given, named) in [
            ("f32", "f32", json!([1.0, 2.0, 3.0]), "input x takes f32"),
            (
                "vec3<f32>",
                "f32",
                json!(0.5),
                "output y is typed f32 and gets vec3<f32>",
            ),
            (
                "f32",
                "f32",
                json!("p"),
                "input x is typed f32 and gets vec3<f32>",
            ),
            ("texture", "f32", json!(0.5), "input x is typed"),
        ] {
            let steps = json!({"p": {"op": "position@1", "args": {"space": "world"}}, "g": call("g", given)});
            let i = refusal(&painted(
                steps,
                "g.y",
                json!({"g": group(input, output, double.clone())}),
                9.0,
            ));
            assert_eq!(
                (i.code, i.step.as_deref()),
                ("op.group_socket_type", Some("g"))
            );
            assert!(i.message.contains(named), "{named}: {}", i.message);
        }
    }

    #[test]
    fn a_group_reads_only_its_inputs_and_its_own_steps() {
        let reaches = json!({"y": {"op": "add@1", "args": {"a": "x", "b": "outer"}}});
        let steps = json!({"outer": {"op": "const@1", "args": {"value": 1.0, "type": "f32"}}, "g": call("g", json!(0.5))});
        let i = refusal(&painted(
            steps,
            "g.y",
            json!({"g": group("f32", "f32", reaches)}),
            9.0,
        ));
        assert_eq!(i.code, "op.group_socket_type");
        assert!(i.message.contains("outer"), "{}", i.message);
    }

    #[test]
    fn an_input_named_like_a_literal_field_still_binds() {
        let scaled =
            |steps| json!({"inputs": {"scale": "f32"}, "outputs": {"y": "f32"}, "steps": steps});
        let call = |name: &str, scale: Value| json!({"op": "use@1", "args": {"name": name, "scale": scale}});
        let groups = json!({
            "outer": scaled(json!({"in": call("inner", json!("scale")), "y": {"op": "add@1", "args": {"a": "in.y", "b": 0.25}}})),
            "inner": scaled(json!({"y": {"op": "mul@1", "args": {"a": "scale", "b": 0.5}}}))
        });
        let steps =
            json!({"first": call("inner", json!(0.5)), "g": call("outer", json!("first.y"))});
        let c = read_and_check(&painted(steps, "g.y", groups, 9.0)).unwrap();
        assert_eq!(fixed(&c, "roughness"), json!(0.375));
    }

    #[test]
    fn a_repeat_inside_a_group_reads_the_inputs_and_steps_around_it() {
        let sum = json!({
            "half": {"op": "mul@1", "args": {"a": "x", "b": 0.5}},
            "loop": {"op": "repeat@1", "args": {"count": 3, "index": "i",
                "accumulate": {"s": {"type": "f32", "init": "half"}},
                "body": {"s": {"op": "add@1", "args": {"a": "s", "b": "x"}}}}},
            "y": {"op": "min@1", "args": {"a": "loop.s", "b": 1.0}}
        });
        let op = painted(
            json!({"g": call("g", json!(0.25))}),
            "g.y",
            json!({"g": group("f32", "f32", sum)}),
            9.0,
        );
        let c = read_and_check(&op).unwrap();
        let body = c.op.steps["g__loop"].body.as_ref().unwrap();
        assert!(c.op.steps.contains_key("g__x__in"));
        assert_eq!(body.accumulate[0].0, "g__s");
        assert_eq!(
            body.steps["g__s"].args["b"],
            Arg::Ref("g__x__in".into(), None)
        );
    }

    #[test]
    fn steps_hidden_in_nested_groups_count_and_a_check_of_the_top_steps_alone_passes_them() {
        let noise = json!({"p": {"op": "compose@1", "args": {"x": "x", "y": "x", "z": "x"}},
            "n": {"op": "voronoi_3d@1", "args": {"p": "p", "seed": 1, "feature": "f1"}},
            "y": {"op": "min@1", "args": {"a": "n", "b": 1.0}}});
        let twice = json!({"a": call("heavy", json!("x")), "b": call("heavy", json!("a.y")),
            "y": {"op": "min@1", "args": {"a": "b.y", "b": 1.0}}});
        let groups =
            json!({"heavy": group("f32", "f32", noise), "twice": group("f32", "f32", twice)});
        let steps = json!({"g": call("twice", json!(0.5)), "h": call("twice", json!("g.y"))});
        let op = painted(steps, "h.y", groups, 0.01);
        assert_eq!(refusal(&op).code, "cost_understated");
        let top_only = CheckOptions {
            flattening: Flattening::planted(Some(FLATTENING_PLANTED[0])),
            ..CheckOptions::default()
        };
        check_with(&read(&op).unwrap(), top_only).unwrap();
        let costed =
            |options| check_with(&read(&painted_at(&op, 1000.0)).unwrap(), options).unwrap();
        let unfolded = CheckOptions {
            flattening: Flattening::planted(Some(FLATTENING_PLANTED[2])),
            ..CheckOptions::default()
        };
        assert_eq!(
            costed(CheckOptions::default()).estimate,
            costed(unfolded).estimate
        );
    }

    fn painted_at(op: &Value, ns: f64) -> Value {
        let mut op = op.clone();
        op["cost"]["ns_per_px"] = json!(ns);
        op
    }

    #[test]
    fn folding_fixes_what_is_known_and_drops_what_nothing_reads() {
        let wear = json!({
            "p": {"op": "position@1", "args": {"space": "world"}},
            "k": {"op": "mul@1", "args": {"a": "x", "b": 0.5}},
            "unread": {"op": "sin@1", "args": {"x": "k"}},
            "px": {"op": "split@1", "args": {"x": "p", "pick": "x"}},
            "y": {"op": "mul@1", "args": {"a": "px", "b": "k"}}
        });
        let op = painted(
            json!({"g": call("g", json!(0.5))}),
            "g.y",
            json!({"g": group("f32", "f32", wear)}),
            9.0,
        );
        let kept = |options| {
            let c = check_with(&read(&op).unwrap(), options).unwrap();
            c.op.steps
                .iter()
                .map(|(id, s)| (id.clone(), s.op.clone()))
                .collect::<Vec<_>>()
        };
        let folded = kept(CheckOptions::default());
        assert!(
            folded.contains(&("g__k".into(), "const@1".into())),
            "{folded:?}"
        );
        assert!(
            !folded.iter().any(|(id, _)| id == "g__unread"),
            "{folded:?}"
        );
        let whole = kept(CheckOptions {
            flattening: Flattening::planted(Some(FLATTENING_PLANTED[2])),
            ..CheckOptions::default()
        });
        assert!(
            whole.contains(&("g__k".into(), "mul@1".into()))
                && whole.iter().any(|(id, _)| id == "g__unread"),
            "{whole:?}"
        );
    }
}

fn striped(steps: Value, outputs: Value) -> Value {
    json!({"id": "striped", "kind": "material", "origin": "composed", "about": "Stripes.",
        "steps": steps, "outputs": outputs, "cost": {"ns_per_px": 5000}})
}

#[test]
fn only_the_steps_that_feed_a_derivative_count_three_times_at_a_hit() {
    let noise = json!({"op": "noise@1", "args": {"p": "p", "seed": 1}});
    let steps = json!({"at": {"op": "position@1", "args": {"space": "world"}},
        "flat": {"op": "split@1", "args": {"x": "at", "pick": "xy"}},
        "p": {"op": "clamp@1", "args": {"x": "flat", "lo": -100, "hi": 100}},
        "a": noise, "b": noise, "w": {"op": "fwidth@1", "args": {"x": "a"}},
        "c": {"op": "add@1", "args": {"a": "w", "b": "b"}}});
    let c = read_and_check(&striped(steps, json!({"roughness": "c"}))).expect("it checks");
    let beside: Vec<&str> = c.hit.beside.iter().map(String::as_str).collect();
    assert_eq!(beside, ["a", "at", "flat", "p"]);
    assert!(
        c.hit.estimate > 1.9 * c.estimate && c.hit.estimate < 2.1 * c.estimate,
        "one of two equal noises runs three times: {} of {}",
        c.hit.estimate,
        c.estimate
    );
}

#[test]
fn a_view_step_is_found_through_the_repeat_a_discard_reads_and_not_beside_it() {
    let discarding = |body: Value, cond: &str| {
        json!({"at": {"op": "screen_uv@1"}, "x": {"op": "split@1", "args": {"x": "at", "pick": "x"}},
            "r": {"op": "repeat@1", "args": {"count": 2, "accumulate": {"n": {"type": "f32", "init": 0}}, "body": {"n": body}}},
            "hole": {"op": "lt@1", "args": {"a": cond, "b": 0.5}},
            "gone": {"op": "discard_if@1", "args": {"cond": "hole"}}})
    };
    let reads = |steps: Value| {
        let c = read_and_check(&striped(steps, json!({"alpha": "x"}))).expect("it checks");
        super::discard_reads_view(&c.op)
    };
    let add = |b: Value| json!({"op": "add@1", "args": {"a": "n", "b": b}});
    assert_eq!(
        reads(discarding(add(json!("x")), "r.n")).as_deref(),
        Some("screen_uv@1")
    );
    assert_eq!(reads(discarding(add(json!(0.25)), "r.n")), None);
}

#[test]
fn a_loop_hides_nothing_that_a_hole_reads() {
    let now = json!({"now": {"type": "f32", "from": {"time": true}, "range": [0, 4]}});
    let heat = json!({"heat": {"type": "f32", "from": {"array": {"source": "game.heat", "as": "f32", "count": 2}}, "default": 0, "range": [0, 1]}});
    let reads = |loop_reads: Value, inputs: Value| {
        let start = json!({"n": {"type": "f32", "init": 0}});
        let add = json!({"n": {"op": "add@1", "args": {"a": "n", "b": 0.25}}});
        let mut args = json!({"count": 2, "index": "i", "accumulate": start, "body": add});
        let with = loop_reads.as_object().expect("a loop's own arguments");
        (args.as_object_mut().expect("arguments")).extend(with.clone());
        let steps = json!({"t": {"op": "t@1"}, "at": {"op": "screen_uv@1"},
            "x": {"op": "split@1", "args": {"x": "at", "pick": "x"}},
            "beside": {"op": "mul@1", "args": {"a": "t", "b": "x"}},
            "r": {"op": "repeat@1", "args": args}});
        let mut op = striped(steps, json!({"alpha": "r.n", "roughness": "beside"}));
        op["inputs"] = inputs;
        super::reads_behind(&read_and_check(&op).expect("it checks").op, &["alpha"])
    };
    let adding = |b: Value| json!({"body": {"n": {"op": "add@1", "args": {"a": "n", "b": b}}}});
    let none = super::Reads::default();
    let time = super::Reads {
        time: true,
        ..none.clone()
    };
    assert_eq!(reads(json!({}), json!({})), none);
    assert_eq!(reads(adding(json!("t")), json!({})), time);
    assert_eq!(reads(adding(json!("now")), now.clone()), time);
    assert_eq!(reads(json!({"count": "now"}), now), time);
    let from_t = json!({"accumulate": {"n": {"type": "f32", "init": "t"}}});
    assert_eq!(reads(from_t, json!({})), time);
    let until = json!({"body": {"n": {"op": "add@1", "args": {"a": "n", "b": 0.25}}, "late": {"op": "gt@1", "args": {"a": "t", "b": 1}}}, "stop_if": "late"});
    assert_eq!(reads(until, json!({})), time);
    let camera = super::Reads {
        camera: true,
        ..none.clone()
    };
    assert_eq!(reads(adding(json!("x")), json!({})), camera);
    let of_an_array = json!({"body": {"h": {"op": "read@1", "args": {"buf": "heat", "i": "i"}}, "n": {"op": "add@1", "args": {"a": "n", "b": "h"}}}});
    let arrays = super::Reads {
        arrays: vec!["heat".into()],
        ..none
    };
    assert_eq!(reads(of_an_array, heat), arrays);
}

#[test]
fn a_depth_offset_with_no_bound_is_refused_naming_it() {
    let steps = json!({"lift": {"op": "const@1", "args": {"value": 0.02, "type": "f32"}}});
    let mut op = striped(steps, json!({"depth_offset": "lift"}));
    let issues = read_and_check(&op).unwrap_err();
    assert_eq!(issues[0].code, "operator.depth_max_missing");
    op["depth_max"] = json!(0.05);
    assert_eq!(read_and_check(&op).unwrap().op.depth_max, Some(0.05));
}

mod stacks {
    use serde_json::{json, Value};

    use crate::module::binding_refusals;

    fn refused(material: Value, steps: Value, outputs: Value) -> Vec<String> {
        let doc = json!({"items": {
            "worn": material,
            "paint": {"id": "paint", "kind": "gpu.material@1", "params": {
                "about": "A finish.", "origin": "composed", "inputs": {}, "steps": steps,
                "outputs": outputs, "cost": {"ns_per_px": 10}}}
        }});
        (binding_refusals(&doc).iter())
            .map(|i| {
                format!(
                    "{} {}",
                    i["code"].as_str().unwrap(),
                    i["path"].as_str().unwrap()
                )
            })
            .collect()
    }

    fn stack() -> Value {
        json!({"id": "worn", "kind": "material.slabs@1", "params": {"op": "paint",
            "slabs": [{"kind": "conductor", "color": [1, 1, 1], "roughness": 0.4}]}})
    }

    fn fixed(ty: &str, value: Value) -> Value {
        json!({"it": {"op": "const@1", "args": {"value": value, "type": ty}}})
    }

    #[test]
    fn a_stack_takes_only_the_outputs_and_steps_it_can_draw() {
        let whole = || fixed("vec4<f32>", json!([1, 1, 0, 0]));
        let half = || fixed("f32", json!(0.5));
        let none: Vec<String> = Vec::new();
        assert_eq!(refused(stack(), whole(), json!({"slab_mask": "it"})), none);
        assert_eq!(refused(stack(), half(), json!({"roughness": "it"})), none);
        assert_eq!(
            refused(stack(), half(), json!({"alpha": "it"})),
            ["operator_kind_rule items/paint/params/outputs/alpha"]
        );
        let plain = json!({"id": "worn", "kind": "material@1", "params": {"op": "paint"}});
        assert_eq!(
            refused(plain, whole(), json!({"slab_mask": "it"})),
            ["operator_kind_rule items/paint/params/outputs/slab_mask"]
        );
        let behind = json!({
            "at": {"op": "screen_uv@1", "args": {}},
            "seen": {"op": "backdrop@1", "args": {"uv": "at", "lod": 0}}
        });
        assert_eq!(
            refused(stack(), behind, json!({"base_color": "seen.rgb"})),
            ["operator_kind_rule items/paint/params/steps/seen"]
        );
    }
}
