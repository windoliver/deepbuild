mod faces;

const HERE: &str = env!("CARGO_MANIFEST_DIR");

fn main() {
    let blue = [0, 0, 255, 255];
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
        r#"InterVariable #0: [("Inter Variable", true)] InterVariable Normal 400 Normal monospaced=false"#,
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
