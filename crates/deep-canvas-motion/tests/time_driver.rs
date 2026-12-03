use deep_canvas_motion::clock::{meets, run, Mode, View};
use deep_canvas_motion::eval::Validity;
use deep_canvas_motion::program::Program;
use serde_json::{json, Map, Value};

const S: i64 = 705_600_000;
const VSYNC: i64 = S / 60;

fn circling() -> Map<String, Value> {
    let doc = json!({"format": 1, "id": "time-driver", "size": [2000, 1000],
        "transport": {"span": "10s"},
        "layers": {"main": {"order": "a0"}},
        "items": {"truck": {"id": "truck", "kind": "rect@1", "layer": "main",
                            "params": {"box": [-10, -10, 20, 20]}, "at": {"pos": [100, 100, 0]}}},
        "drivers": {"around": {"target": "items/truck/at/pos/0", "expr": "100 + 50 * cos(t)",
                               "vars": {"t": "time"}}}});
    doc.as_object().expect("an object").clone()
}

fn presented(view: Option<&View<'_>>) -> Vec<i64> {
    let doc = circling();
    let program = Program::compile(&doc).expect("the document reads");
    let mut out = Vec::new();
    run(
        &doc,
        &program,
        S,
        VSYNC,
        Mode::Armed,
        Validity::Full,
        view,
        |v| {
            if v.presented {
                out.push(v.t);
            }
        },
    );
    out
}

#[test]
fn a_frame_a_time_driver_moves_is_valid_one_flick() {
    let program = Program::compile(&circling()).expect("the document reads");
    let mut state = program.state();
    program.evaluate(S, Validity::Full, &mut state);
    assert_eq!(state.valid_until, Some(S + 1));
}

#[test]
fn a_time_driver_keeps_the_armed_clock_presenting_every_vsync() {
    assert_eq!(presented(None).len(), 61);
    let view = View {
        rect: [0.0, 0.0, 500.0, 500.0],
        pans: &[],
        meets,
        stale_return: false,
    };
    assert_eq!(presented(Some(&view)).len(), 61);
}

#[test]
fn a_time_driver_on_an_item_out_of_view_that_only_turns_it_stops_the_clock() {
    let mut doc = circling();
    doc["drivers"]["around"]["target"] = json!("items/truck/at/rot/2");
    doc["items"]["truck"]["at"]["pos"] = json!([1500, 100, 0]);
    let program = Program::compile(&doc).expect("the document reads");
    let view = View {
        rect: [0.0, 0.0, 500.0, 500.0],
        pans: &[],
        meets,
        stale_return: false,
    };
    let mut out = Vec::new();
    run(
        &doc,
        &program,
        S,
        VSYNC,
        Mode::Armed,
        Validity::Full,
        Some(&view),
        |v| {
            if v.presented {
                out.push(v.t);
            }
        },
    );
    assert_eq!(out, vec![0]);
}
