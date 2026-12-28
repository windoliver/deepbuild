mod glb;

use deep_canvas_scene3d::scene::Labels;

fn fixture() -> Vec<u8> {
    let original = glb::sequence(&[
        vec![("/left", 0.0), ("/right", 10.0)],
        vec![("/left", 0.0), ("/right", 10.0)],
    ]);
    let doubled = glb::edited(&original, |doc| {
        let root = glb::second_root(doc).expect("a second frame");
        let second = doc["nodes"][root]["children"][1].as_u64().expect("a child") as usize;
        doc["nodes"][second]["name"] = serde_json::json!("/left");
    });
    let frames = glb::decoded(&doubled).expect("#5510.c73f62b2: fixture: the copy decodes");
    let order: Vec<Vec<(&str, f64)>> = frames
        .iter()
        .map(|f| {
            f.iter()
                .map(|p| (p.name.as_str(), glb::part_centre(p)[0]))
                .collect()
        })
        .collect();
    assert_eq!(
        order,
        vec![
            vec![("/left", 0.0), ("/right", 10.0)],
            vec![("/left", 0.0), ("/left", 10.0)]
        ],
        "#5510.c73f62b2: fixture: the copy's child paths and centres by frame"
    );
    eprintln!("#5510.c73f62b2: modified file: the copy whose frame 1 names its second child /left");
    doubled
}

fn names_frame_and_path(path: &str) -> bool {
    let words: Vec<&str> = path
        .split(|c: char| !c.is_ascii_alphanumeric())
        .filter(|w| !w.is_empty())
        .collect();
    words.contains(&"1") && words.contains(&"left")
}

#[test]
fn a_second_frame_naming_one_path_twice_is_refused_naming_the_frame_and_path_and_never_mixed() {
    let doubled = fixture();
    let doc = glb::document(Some((2.0, 0.0)));
    for quarter in [0, 1, 2] {
        let got =
            glb::triangle_centres(&doc, &doubled, glb::flicks(quarter, 4), &mut Labels::new());
        match got {
            Err(refused) => assert!(
                names_frame_and_path(&refused.path),
                "#5510.c73f62b2: at {quarter}/4 s the doubled file was refused as {} at {}, \
                 which doesn't name frame 1 and the path /left",
                refused.code,
                refused.path
            ),
            Ok(centres) if quarter == 0 => assert!(
                glb::all_close(&centres, &glb::on_x(&[0.0, 10.0])),
                "#5510.c73f62b2: at 0 s the doubled file presented {centres:?}, not frame 0's \
                 centres at 0 and 10 m"
            ),
            Ok(centres) => panic!(
                "#5510.c73f62b2: at {quarter}/4 s the doubled file presented {centres:?} \
                 instead of being refused naming frame 1 and /left"
            ),
        }
    }
}
