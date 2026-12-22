use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::{spec, volume};
use serde_json::{json, Value};

fn read(params: &Value) -> Result<volume::Kind, String> {
    let still = [
        [1.0, 0.0, 0.0, 0.0],
        [0.0, 1.0, 0.0, 0.0],
        [0.0, 0.0, 1.0, 0.0],
    ];
    let look = Look3::from_roles([("ink".to_string(), [0; 3])].into());
    volume::parse("it", params, "it", &look, 0.0, (still, None, None))
        .map(|v| v.kind)
        .map_err(|r| format!("{} {}", r.code, r.path))
}

#[test]
fn a_volume_reads_the_same_with_a_field_at_its_declared_default_or_left_out() {
    let grid = "a".repeat(64);
    let mut differ = Vec::new();
    for base in [
        json!({"kind": "fog"}),
        json!({"kind": "cloud", "bottom": 1400}),
        json!({"kind": "smoke", "grid": grid}),
        json!({"kind": "data", "grid": grid, "dims": [2, 2, 2], "dtype": "u8", "window": [0, 1],
               "ramp": [{"at": 0, "role": "ink", "opacity": 1}]}),
    ] {
        for param in volume::schema().params {
            if param.default.is_null() || (param.name == "kind" && base["kind"] != param.default) {
                continue;
            }
            let mut written = base.clone();
            written[param.name] = param.default.clone();
            let mut left_out = written.clone();
            left_out.as_object_mut().unwrap().remove(param.name);
            let (written, left_out) = (read(&written), read(&left_out));
            if written.is_err() || written != left_out {
                differ.push(format!(
                    "{} {}: {written:?} but {left_out:?}",
                    base["kind"], param.name
                ));
            }
        }
    }
    assert!(differ.is_empty(), "{}", differ.join("\n"));
}

#[test]
fn a_sky_declares_the_froxels_its_fog_volumes_draw_in() {
    let sky = spec::of("sky@1").unwrap();
    let froxels = sky.params.iter().find(|p| p.name == "froxels").unwrap();
    let read = volume::froxels(Some(&froxels.sweep.1), "sky").unwrap();
    assert_eq!(read.map(|f| f.slices), Some(48));
}
