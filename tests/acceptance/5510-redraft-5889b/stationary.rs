mod glb;

use deep_canvas_scene3d::scene::{Labels, Refused};

fn fixture() -> (Vec<u8>, Vec<u8>) {
    let original = glb::sequence(&[
        vec![("/left", 0.0), ("/right", 10.0)],
        vec![("/left", 0.0), ("/right", 10.0)],
    ]);
    let reversed = glb::reversed_second(&original);
    if let Err(why) = glb::only_second_children_differ(&original, &reversed) {
        panic!("#5510.a38dd193: fixture: {why}");
    }
    let frames = glb::decoded(&reversed).expect("#5510.a38dd193: fixture: the copy decodes");
    let order: Vec<Vec<&str>> = frames
        .iter()
        .map(|f| f.iter().map(|p| p.name.as_str()).collect())
        .collect();
    assert_eq!(
        order,
        vec![vec!["/left", "/right"], vec!["/right", "/left"]],
        "#5510.a38dd193: fixture: the copy's child paths by frame"
    );
    for frame in &frames {
        for part in frame {
            let want = if part.name == "/left" { 0.0 } else { 10.0 };
            assert!(
                glb::close(glb::part_centre(part), [want, 0.0, 0.0]),
                "#5510.a38dd193: fixture: {} decodes centred at {:?}, not x = {want} m",
                part.name,
                glb::part_centre(part)
            );
        }
    }
    eprintln!(
        "#5510.a38dd193: modified file: the copy with frame 1's children reversed, {:?}",
        order
    );
    (original, reversed)
}

#[test]
fn reversing_only_the_second_frames_children_keeps_both_stationary_centres_on_seek_and_play() {
    let (_, reversed) = fixture();
    let doc = glb::document(Some((2.0, 0.0)));
    let want = glb::on_x(&[0.0, 10.0]);
    let check = |how: &str, quarter: i64, got: Result<Vec<[f64; 3]>, Refused>| match got {
        Ok(centres) => assert!(
            glb::all_close(&centres, &want),
            "#5510.a38dd193: on {how} at {quarter}/4 s the reversed file's triangle centres are \
             {centres:?}, not {want:?} within 0.00001 m"
        ),
        Err(refused) => panic!(
            "#5510.a38dd193: on {how} at {quarter}/4 s the reversed file was refused: {refused:?}"
        ),
    };
    for quarter in [2, 0, 1] {
        let got =
            glb::triangle_centres(&doc, &reversed, glb::flicks(quarter, 4), &mut Labels::new());
        check("seek", quarter, got);
    }
    let mut labels = Labels::new();
    for step in 0..=8 {
        let got = glb::triangle_centres(&doc, &reversed, glb::flicks(step, 16), &mut labels);
        if step % 4 == 0 {
            check("play", step / 4, got);
        }
    }
}
