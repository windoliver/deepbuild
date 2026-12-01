use deep_canvas::camera::Offsets;
use deep_canvas_scene3d::frames::Frames;
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::{evaluate, Labels};
use serde_json::{json, Value};

const FLICKS_PER_SECOND: i64 = 705_600_000;
const GRAIN_RATE: f64 = 24.0;

fn look_with_stepping_grain() -> Look3 {
    Look3::read(&json!({
        "roles": {"accent": "#1aa3c8", "ground": "#000000"},
        "finish": [{"grain": {"amount": "4%", "rate": GRAIN_RATE}}]
    }))
    .expect("the look with grain reads")
}

fn fast_path_test_document(orbit: bool) -> Value {
    let mut d = json!({
        "format": 1, "profile": "scene", "title": "T", "size": [128, 96], "camera": "cam",
        "transport": {"span": "60s"},
        "items": {
            "cam": {"id": "cam", "kind": "camera@1", "name": "C", "order": "a0",
                    "params": {"projection": "perspective", "target": [0, 0, 0], "orbit": {"azimuth": 30, "elevation": 35, "distance": 14}, "fov": 40}},
            "a": {"id": "a", "kind": "mark.box@1", "name": "A", "order": "b0", "params": {"size": [1, 2, 1], "paint": {"fill": {"role": "accent"}}}, "at": {"pos": [-2, 0.5, 0], "rot": [0, 30, 0]}},
            "b": {"id": "b", "kind": "mark.box@1", "name": "B", "order": "b1", "parent": "a", "params": {"size": 0.5, "paint": {"fill": {"role": "accent"}}}, "at": {"pos": [0, 1, 0]}},
            "c": {"id": "c", "kind": "mark.box@1", "name": "C", "order": "b2", "params": {"size": 1, "paint": {"fill": {"role": "accent"}}}, "at": {"pos": [9, 0.5, -40]}}
        },
        "channels": {"slide": {"target": "items/a/at/pos/0", "type": "f32", "keys": {"k0": {"t": "0s", "value": -3, "interp": "linear"}, "k1": {"t": "60s", "value": 3, "interp": "linear"}}}}
    });
    if orbit {
        d["channels"]["orbit"] = json!({"target": "items/cam/params/orbit/azimuth", "type": "f32", "keys": {"k0": {"t": "0s", "value": 0, "interp": "linear"}, "k1": {"t": "60s", "value": 1800, "interp": "linear"}}});
    }
    d
}

#[test]
fn ac1_each_frame_under_a_stepping_grain_equals_the_whole_evaluation() {
    let look = look_with_stepping_grain();
    let grain = look.print.grain.expect("the look's print has grain");
    assert!(grain.rate > 0.0, "the grain's rate is {}", grain.rate);
    let one_grain_step = (FLICKS_PER_SECOND as f64 / grain.rate) as i64;
    let mut labels = Labels::new();
    for orbit in [false, true] {
        let d = fast_path_test_document(orbit);
        let mut frames = Frames::new(&d, &look, &mut labels).expect("the frames compile");
        for n in [17i64, 600, 1800, 3000, 3599] {
            let t = n * FLICKS_PER_SECOND / 60;
            assert!(t > one_grain_step, "frame {n} is past one grain step");
            let fast = frames
                .at(t, [128, 96], &Offsets::default(), &mut labels)
                .expect("the frame evaluates")
                .clone();
            let whole = evaluate(&d, t, &look, &mut labels).expect("the whole evaluation");
            assert!(
                whole.print.grain_step > 0,
                "orbit {orbit}, frame {n}: the whole evaluation's grain step is {}",
                whole.print.grain_step
            );
            assert_eq!(
                fast.print, whole.print,
                "orbit {orbit}, frame {n}: Frames::at's print (grain step {}) differs from the whole evaluation's (grain step {})",
                fast.print.grain_step, whole.print.grain_step
            );
            assert!(
                fast == whole,
                "orbit {orbit}, frame {n}: Frames::at's scene differs from the whole evaluation's outside print"
            );
        }
    }
}
