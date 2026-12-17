mod glb;

use deep_canvas_scene3d::scene::{Labels, Refused};

fn fixture() -> Vec<u8> {
    let original = glb::sequence(&[
        vec![("/left", 0.0), ("/right", 10.0)],
        vec![("/left", 0.0), ("/right", 12.0)],
    ]);
    let reversed = glb::reversed_second(&original);
    if let Err(why) = glb::only_second_children_differ(&original, &reversed) {
        panic!("#5510.bdcdf6da: fixture: {why}");
    }
    let frames = glb::decoded(&reversed).expect("#5510.bdcdf6da: fixture: the copy decodes");
    let decoded: Vec<Vec<(&str, [f64; 3])>> = frames
        .iter()
        .map(|f| {
            f.iter()
                .map(|p| (p.name.as_str(), glb::part_centre(p)))
                .collect()
        })
        .collect();
    let want = [
        [("/left", 0.0), ("/right", 10.0)],
        [("/right", 12.0), ("/left", 0.0)],
    ];
    let matches = decoded.len() == 2
        && decoded.iter().zip(&want).all(|(got, want)| {
            got.len() == 2
                && got
                    .iter()
                    .zip(want)
                    .all(|((n, c), (m, x))| n == m && glb::close(*c, [*x, 0.0, 0.0]))
        });
    assert!(
        matches,
        "#5510.bdcdf6da: fixture: the copy decodes to {decoded:?}, not {want:?}"
    );
    eprintln!("#5510.bdcdf6da: modified file: frame 1's children reversed, /right at 12 m");
    reversed
}

#[test]
fn reversed_with_right_at_12_m_puts_the_centres_at_0_and_11_m_at_a_quarter_second() {
    let reversed = fixture();
    let doc = glb::document(Some((2.0, 0.0)));
    let want = glb::on_x(&[0.0, 11.0]);
    let check = |how: &str, got: Result<Vec<[f64; 3]>, Refused>| match got {
        Ok(centres) => assert!(
            glb::all_close(&centres, &want),
            "#5510.bdcdf6da: on {how} at 0.25 s the triangle centres are {centres:?}, not \
             {want:?} within 0.00001 m"
        ),
        Err(refused) => {
            panic!("#5510.bdcdf6da: on {how} at 0.25 s the reversed file was refused: {refused:?}")
        }
    };
    check(
        "seek",
        glb::triangle_centres(&doc, &reversed, glb::flicks(1, 4), &mut Labels::new()),
    );
    let mut labels = Labels::new();
    for step in 0..=4 {
        let got = glb::triangle_centres(&doc, &reversed, glb::flicks(step, 16), &mut labels);
        if step == 4 {
            check("play", got);
        }
    }
}
