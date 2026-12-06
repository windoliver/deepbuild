use resvg::{tiny_skia, usvg};

mod faces;

const HERE: &str = env!("CARGO_MANIFEST_DIR");

fn center_of_drawn(name: &str, mime: &str) -> [u8; 4] {
    let svg = format!(
        r#"<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="8" height="8"><image width="8" height="8" xlink:href="{name}" type="{mime}"/></svg>"#
    );
    let options = usvg::Options {
        resources_dir: Some(HERE.into()),
        ..usvg::Options::default()
    };
    let tree = usvg::Tree::from_str(&svg, &options).unwrap();
    let mut pixmap = tiny_skia::Pixmap::new(8, 8).unwrap();
    resvg::render(
        &tree,
        tiny_skia::Transform::identity(),
        &mut pixmap.as_mut(),
    );
    let p = pixmap.pixel(4, 4).unwrap().demultiply();
    [p.red(), p.green(), p.blue(), p.alpha()]
}

fn close(a: [u8; 4], b: [u8; 4]) -> bool {
    a.iter().zip(b).all(|(x, y)| x.abs_diff(y) <= 2)
}

fn main() {
    let blue = [0, 0, 255, 255];
    for (name, mime) in [
        ("blue.png", "image/png"),
        ("blue.jpg", "image/jpeg"),
        ("blue.gif", "image/gif"),
    ] {
        let got = center_of_drawn(name, mime);
        assert!(close(got, blue), "resvg drew {name} as {got:?}, not blue");
        println!("resvg draws {name} blue");
    }
    assert!(
        !close(center_of_drawn("missing.png", "image/png"), blue),
        "a missing picture must not read as blue"
    );

    let pixmap = tiny_skia::Pixmap::load_png(format!("{HERE}/blue.png")).unwrap();
    let p = pixmap.pixel(4, 4).unwrap().demultiply();
    assert_eq!([p.red(), p.green(), p.blue(), p.alpha()], blue);
    let again = tiny_skia::Pixmap::decode_png(&pixmap.encode_png().unwrap()).unwrap();
    assert_eq!(again.data(), pixmap.data());
    println!("tiny-skia decodes and re-encodes blue.png");

    let mask = tiny_skia::Mask::load_png(format!("{HERE}/gray.png")).unwrap();
    assert_eq!((mask.width(), mask.height()), (4, 4));
    assert!(mask.data().iter().all(|&v| v == 200));
    println!("tiny-skia decodes gray.png as a mask of 200");

    let v = glam::DVec3::new(1.0, 2.0, 3.0);
    let n: nalgebra::Vector3<f64> = v.into();
    assert_eq!(glam::DVec3::from(n), v);
    assert_ne!(glam::DVec3::from(n), glam::DVec3::new(1.0, 2.0, 4.0));
    println!("nalgebra converts to and from glam 0.33");

    let upstream = [
        r#"Inter-Medium #0: [("Inter", true)] Inter-Medium Normal 500 Normal monospaced=false"#,
        r#"JetBrainsMono-Regular #0: [("JetBrains Mono", true)] JetBrainsMono-Regular Normal 400 Normal monospaced=true"#,
        r#"NotoSansSC-Regular #0: [("Noto Sans SC", true), ("Noto Sans SC", false)] NotoSansSC-Regular Normal 400 Normal monospaced=false"#,
        r#"NewCMMath-Regular #0: [("NewComputerModern Math", true)] NewCMMath-Regular Normal 400 Normal monospaced=false"#,
        r#"Tuffy italic #0: [("Tuffy", true)] Tuffy Italic 500 Normal monospaced=false"#,
        r#"Tuffy condensed #0: [("Tuffy", true)] Tuffy Normal 500 Condensed monospaced=false"#,
        r#"Tuffy weight 830 #0: [("Tuffy", true)] Tuffy Normal 830 Normal monospaced=false"#,
        r#"Tuffy twice in a collection #0: [("Tuffy", true)] Tuffy Normal 500 Normal monospaced=false"#,
        r#"Tuffy twice in a collection #1: [("Tuffy", true)] Tuffy Normal 500 Normal monospaced=false"#,
    ];
    assert_eq!(faces::described(&format!("{HERE}/../..")), upstream);
    println!("fontdb reads faces as fontdb 0.23.0 on ttf-parser 0.25.1 does");
}
