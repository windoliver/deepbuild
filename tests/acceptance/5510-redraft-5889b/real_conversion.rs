mod glb;

use deep_canvas_scene3d::scene::Labels;

fn converted() -> Vec<u8> {
    let at = std::env::var("DEEP_5510_CONVERTED_GLB").unwrap_or_default();
    if at.is_empty() {
        panic!(
            "BLOCKED: #5510.a38dd193: no real converted two-part mesh sequence to compare: set \
             DEEP_5510_CONVERTED_GLB to the .glb the asset-tools convert job wrote from an Alembic \
             source of /left and /right; this is not a pass"
        );
    }
    std::fs::read(&at).unwrap_or_else(|e| {
        panic!("BLOCKED: #5510.a38dd193: can't read {at}: {e}; this is not a pass")
    })
}

fn timing(file: &[u8]) -> (f64, f64) {
    let (doc, _) = glb::split(file).expect("#5510.a38dd193: the converted file is a .glb");
    let rate = doc["extras"]["sequence"]["frame_rate"].as_f64();
    let start = doc["extras"]["sequence"]["start"].as_f64();
    match (rate, start) {
        (Some(r), Some(s)) if r > 0.0 => (r, s),
        _ => panic!("#5510.a38dd193: no extras.sequence frame_rate and start"),
    }
}

fn flicks_at(seconds: f64) -> i64 {
    (seconds * glb::FLICKS as f64).round() as i64
}

#[test]
fn a_real_converted_two_part_sequence_plays_the_same_with_its_second_child_list_reversed() {
    let original = converted();
    let frames = glb::decoded(&original)
        .expect("#5510.a38dd193: the converted file's frames decode as triangles here");
    assert!(
        frames.len() >= 2,
        "#5510.a38dd193: the converted file holds {} frames, not two or more",
        frames.len()
    );
    let paths: Vec<Vec<String>> = frames[..2]
        .iter()
        .map(|f| f.iter().map(|p| p.name.clone()).collect())
        .collect();
    eprintln!("#5510.a38dd193: recorded child paths of frames 0 and 1: {paths:?}");
    for (f, names) in paths.iter().enumerate() {
        let unique = names.len() == 2
            && names.iter().all(|n| !n.is_empty())
            && names[0] != names[1];
        assert!(
            unique,
            "#5510.a38dd193: the converted file's frame {f} holds child paths {names:?}, not two \
             unique full object paths"
        );
    }
    let mut both = paths.clone();
    both.iter_mut().for_each(|names| names.sort());
    assert_eq!(
        both[0], both[1],
        "#5510.a38dd193: the converted file's frames 0 and 1 hold other objects"
    );
    let apart = glb::part_centre(&frames[0][0]);
    assert!(
        !glb::close(apart, glb::part_centre(&frames[0][1])),
        "#5510.a38dd193: the converted file's two parts share one centre, so no pairing shows"
    );
    let reversed = glb::reversed_second(&original);
    if let Err(why) = glb::only_second_children_differ(&original, &reversed) {
        panic!("#5510.a38dd193: the copy: {why}");
    }
    let copy = glb::decoded(&reversed).expect("#5510.a38dd193: the copy decodes");
    for (f, frame) in copy.iter().take(2).enumerate() {
        for part in frame {
            let own = glb::sorted(part.triangles.clone());
            let same = frames[f]
                .iter()
                .find(|p| p.name == part.name)
                .is_some_and(|p| glb::all_close(&glb::sorted(p.triangles.clone()), &own));
            assert!(
                same,
                "#5510.a38dd193: the copy's frame {f} decodes {} other than the original",
                part.name
            );
        }
    }
    eprintln!("#5510.a38dd193: modified file: the copy with frame 1's children reversed");
    let (rate, start) = timing(&original);
    let doc = glb::document(Some((rate, start)));
    let times = [start, start + 0.5 / rate, start + 1.0 / rate];
    for (k, seconds) in times.into_iter().enumerate() {
        let t = flicks_at(seconds);
        let played = glb::triangle_centres(&doc, &original, t, &mut Labels::new());
        let swapped = glb::triangle_centres(&doc, &reversed, t, &mut Labels::new());
        let (played, swapped) = match (played, swapped) {
            (Ok(a), Ok(b)) => (a, b),
            other => panic!("#5510.a38dd193: at {seconds} s a file was refused: {other:?}"),
        };
        assert!(
            glb::all_close(&played, &swapped),
            "#5510.a38dd193: at {seconds} s the reversed copy plays {swapped:?}, where the \
             converted file plays {played:?}"
        );
        if k != 1 {
            let frame = &frames[k / 2];
            let want = glb::sorted(frame.iter().flat_map(|p| p.triangles.clone()).collect());
            assert!(
                glb::all_close(&swapped, &want),
                "#5510.a38dd193: at {seconds} s the reversed copy plays {swapped:?}, not frame \
                 {}'s decoded triangles {want:?}",
                k / 2
            );
        }
    }
}
