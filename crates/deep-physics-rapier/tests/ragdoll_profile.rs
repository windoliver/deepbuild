use deep_canvas::canon::sha256_hex;
use deep_physics_rapier::{bound, source};
use serde_json::{json, Value};

const ARM: &[u8] = include_bytes!("../../../packages/jobs/import/fixtures/scene/arm.glb");
const ROOT_NODE: usize = 2;
const TIP_NODE: usize = 3;

fn expanded(tip_limits: Value) -> Result<Value, Vec<(&'static str, String)>> {
    let mut profile = json!({
        "bones": {"base": {"node": ROOT_NODE}, "end": {"node": TIP_NODE}},
        "limits": {"base": {"swing": [0, 5], "twist": [-5, 5]}, "end": tip_limits}
    });
    if tip_limits.is_null() {
        profile["limits"].as_object_mut().unwrap().remove("end");
    }
    let profile = serde_json::to_vec(&profile).unwrap();
    let (arm, limits) = (sha256_hex(ARM), sha256_hex(&profile));
    let bone = json!({"radius": 0.1, "mass": 1});
    let scene = json!({
        "format": 1, "profile": "scene", "size": [640, 360],
        "transport": {"frame_rate": [60, 1], "span": "1s"},
        "items": {"hero": {"kind": "mesh.asset@1", "params": {"sha256": arm, "node": {"scene": 0}}}},
        "worlds": {"lab": {"kind": "physics.world@1", "ragdolls": {"doll": {
            "skin": "hero", "profile": limits, "map": {"root": bone, "tip": bone}
        }}}}
    });
    let read = |sha: &str| match sha {
        _ if sha == arm => Some(ARM.to_vec()),
        _ if sha == limits => Some(profile.clone()),
        _ => None,
    };
    let sourced = source::sourced(&scene, &read);
    bound::expand(Some(&sourced), &scene["worlds"]["lab"])
        .map_err(|e| e.into_iter().map(|r| (r.code, r.path)).collect())
}

#[test]
fn a_bone_takes_the_swing_and_twist_its_map_leaves_out_from_the_profile() {
    let world = expanded(json!({"swing": [0, 30], "twist": [-10, 20]})).unwrap();
    let joint = &world["joints"]["doll#tip"];
    assert_eq!(
        [&joint["swing"], &joint["twist"]].map(|v| [&v[0], &v[1]].map(Value::as_f64)),
        [[Some(30.0); 2], [Some(-10.0), Some(20.0)]]
    );
}

#[test]
fn a_profile_bone_with_no_limit_is_refused_as_a_map_bone_with_none_is() {
    assert_eq!(
        expanded(Value::Null).unwrap_err(),
        [(
            "physics.missing_field",
            "ragdolls/doll/map/tip".to_string()
        )]
    );
}
