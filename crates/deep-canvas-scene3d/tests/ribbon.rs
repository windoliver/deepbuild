use deep_canvas_motion::program::evaluated;
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::{evaluate, Labels};
use serde_json::json;

#[test]
fn seeking_a_keyed_ribbon_preserves_its_dash_phase_without_replaying_the_scene_for_every_sample() {
    let look =
        Look3::read(&json!({"roles":{"block":"#808080","ground":"#ffffff","accent":"#ff8000"}}))
            .unwrap();
    let block = |id: &str, x: f64| {
        json!({"id":id,"kind":"mark.box@1","layer":"main","order":id,"name":id,
        "params":{"size":[1,1,1],"paint":{"fill":{"role":"block"}}},"at":{"pos":[x,0,0]}})
    };
    let frame = |start: i64, at: i64| {
        let doc = json!({
            "format":1,"profile":"scene","size":[64,64],"camera":"cam",
            "transport":{"span":"60s","frame_rate":[60,1]},
            "layers":{"main":{"writer":"author","title":"Main","order":"a0"}},
            "items":{
                "cam":{"id":"cam","layer":"main","order":"a0","name":"C","kind":"camera@1",
                    "params":{"projection":"perspective","position":[0,0,20],"target":[0,0,0],"fov":40}},
                "a":block("a",-3.0),"b":block("b",3.0),
                "flow":{"id":"flow","kind":"mesh.ribbon@1","layer":"main","order":"b0","name":"Ribbon",
                    "params":{"from":"a","to":"b","value":0,"scale":1,"dash":{"length":0.45,"speed":0.17},"paint":{"fill":{"role":"block"}}}}
            },
            "channels":{"flowing":{"target":"items/flow/params/value","type":"f32","keys":{
                "a":{"t":"0s","value":0,"interp":"hold"},
                "b":{"t":format!("{start}s"),"value":0,"interp":"linear"},
                "c":{"t":format!("{}s",start+1),"value":1}
            }}}
        });
        let before = evaluated();
        let scene = evaluate(&doc, at * 705_600_000, &look, &mut Labels::new()).unwrap();
        let count = evaluated() - before;
        let ribbon = scene
            .layers
            .iter()
            .flat_map(|l| &l.solids)
            .find(|s| s.id == "flow")
            .unwrap();
        let mesh = ribbon.mesh.as_ref().unwrap();
        ((mesh.positions.clone(), mesh.attributes.clone()), count)
    };
    let (late, evaluations) = frame(25, 27);
    assert_eq!(late, frame(2, 4).0);
    assert_ne!(late, frame(25, 26).0);
    assert!(
        evaluations < 10,
        "{evaluations} full motion evaluations for a single seek"
    );
}
