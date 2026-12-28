#![cfg(feature = "full")]

use deep_canvas::schedule::{Options, Scheduler, Session};
use deep_canvas_scene3d::build::Built;
use serde_json::json;
use std::sync::Arc;

#[test]
fn translating_a_solid_reuses_its_mesh_until_a_shape_parameter_changes() {
    let doc = json!({
        "format":1,"profile":"scene","size":[320,240],"camera":"cam",
        "transport":{"span":"4s","frame_rate":[60,1]},
        "requires":{"modules":{"scene3d":"^1","motion":"^1"}},
        "layers":{"main":{"writer":"author","title":"Main","order":"a0"}},
        "items":{
            "cam":{"id":"cam","kind":"camera@1","layer":"main","order":"a0",
                   "params":{"projection":"perspective","position":[0,1,6],"target":[0,0,0],"fov":50}},
            "orb":{"id":"orb","kind":"ball@1","layer":"main","order":"a1",
                   "params":{"radius":1,"segments":24},"at":{"pos":[0,0,0]}}
        },
        "channels":{
            "rise":{"type":"f32","target":"items/orb/at/pos/1","keys":{
                "a":{"t":"0s","value":0,"interp":"linear"},"b":{"t":"3s","value":3}}},
            "grow":{"type":"f32","target":"items/orb/params/radius","keys":{
                "a":{"t":"0s","value":1,"interp":"hold"},"b":{"t":"2s","value":2}}}
        }
    });
    let sealed = deep_player::seal::sealed().unwrap();
    let mut scheduler = Scheduler::new(&sealed, Options::default());
    let mut session = Session::new(0, Default::default());
    assert!(session.load(&mut scheduler, &doc).is_empty());
    let mut at = |seconds| {
        session.frame(
            &mut scheduler,
            seconds * 705_600_000_i64,
            &Default::default(),
        );
        session
            .value(&scheduler, "scene3d.built", Some("orb"))
            .unwrap()
            .as_typed::<Built>()
            .unwrap()
    };
    let (first, next, larger, back) = (at(0_i64), at(1), at(2), at(0));
    let positions = |shape: &Built| shape.mesh.as_ref().unwrap().positions.clone();
    assert_ne!(positions(&first), positions(&larger));
    assert_eq!(positions(&first), positions(&back));
    assert!(Arc::ptr_eq(&first, &next), "translation rebuilt the ball");
}
