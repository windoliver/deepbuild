#![cfg(feature = "logic")]

use deep_canvas::camera::FLICKS_PER_SECOND;
use deep_canvas::canon::sha256_hex;
use deep_canvas::registry::{BuildSet, Registry};
use deep_canvas::schedule::{Options, Scheduler, Session};
use deep_logic::module::{State, STATE};
use serde_json::{json, Value};

const LIBRARY: &[u8] = include_bytes!("../../../packs/roads-1.0.0/objects/roads.wasm");
const PROGRAM: &[u8] = include_bytes!("../../../packs/roads-1.0.0/objects/dwell.wasm");
const ONE_STREETCAR: &str = include_str!("../../../packs/roads-1.0.0/fixtures/dwell.json");
const STREET: &[u8] = include_bytes!("../../../packs/roads-1.0.0/fixtures/street.shapes");

fn line_no_pack_holds(name: &[u8; 6]) -> Vec<u8> {
    let at = (STREET.windows(6)).position(|w| w == b"street").unwrap();
    let mut renamed = STREET.to_vec();
    renamed[at..at + 6].copy_from_slice(name);
    renamed
}

#[test]
fn a_documents_streetcar_runs_on_the_documents_own_street_and_track_files() {
    let [avenue, tracks] = [b"avenue", b"tracks"].map(line_no_pack_holds);
    let files = [LIBRARY.to_vec(), PROGRAM.to_vec(), avenue, tracks].map(|f| (sha256_hex(&f), f));
    let read = |sha: &str| files.iter().find(|f| f.0 == sha).map(|f| f.1.clone());

    let fixture: Value = serde_json::from_str(ONE_STREETCAR).unwrap();
    let mut traffic = fixture["item"].clone();
    let params = &mut traffic["params"];
    params["links"] = json!([{"name": "roads_ref@1.0.0", "asset": files[0].0}]);
    params["roads"]["roads"] = json!(files[2].0);
    params["roads"]["transit"]["tracks"] = json!(files[3].0);
    params["roads"]["transit"]["stops"][0]["track"] = json!("tracks");
    let doc = json!({
        "format": 1, "profile": "scene", "size": [640, 360], "seed": 1,
        "transport": {"frame_rate": [60, 1], "span": "1s"},
        "items": {"map": fixture["items"]["map"], "traffic": traffic},
    });

    let sealed = Registry::new(BuildSet::Full)
        .with(deep_canvas_sandbox::module::module())
        .with(deep_logic::module::module())
        .seal()
        .expect("the logic and sandbox modules seal together");
    let form = deep_play::form::played(&sealed, &doc, &[], &read)
        .unwrap_or_else(|i| panic!("the document is refused: {}", i.to_json()));
    let mut scheduler = Scheduler::new(&sealed, Options::default());
    let mut session = Session::new(0, Default::default());
    session.load(&mut scheduler, &form);
    session.frame(&mut scheduler, FLICKS_PER_SECOND / 2, &Default::default());
    let issues = &session.report.issues;
    assert!(issues.is_empty(), "a frame's logic step fails: {issues:?}");
    let stepped = session.value(&scheduler, STATE, None).unwrap();
    let state = stepped.as_typed::<State>().unwrap();
    let alive = &state.arrays["traffic.alive"];
    let present = alive.iter().filter(|a| **a == json!(true)).count();
    assert_eq!(present, 1, "streetcars on the street after half a second");
}
