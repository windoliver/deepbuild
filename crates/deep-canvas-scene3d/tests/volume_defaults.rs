use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::module::{FROXEL_PASS, SHAFTS_PASS};
use deep_canvas_scene3d::{passes, spec, volume};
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

#[test]
fn a_fog_volume_brings_the_grid_that_draws_it_and_ends_the_shafts_own_march() {
    let on = |volume: Value| {
        let doc = json!({"items": {
            "sky": {"kind": "sky@1", "params": {"shafts": {"lights": ["sun"]}}},
            "sun": {"kind": "light.sun@1", "params": {"shadow": true}},
            "it": {"kind": "volume@1", "params": volume},
        }});
        [FROXEL_PASS, SHAFTS_PASS].map(|pass| passes::on(pass).unwrap()(&doc, &json!({})))
    };
    assert_eq!(on(json!({"kind": "fog"})), [true, false]);
    assert_eq!(on(json!({})), [true, false]);
    assert_eq!(on(json!({"kind": "cloud"})), [false, true]);
}
