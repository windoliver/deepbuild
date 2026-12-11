use deep_fonts as _;
use deep_text::fonts::SHIPPED_FALLBACK as FALLBACK;
use deep_text::outlines::{outline_of, Cmd};
use deep_text::{face_of, unicode, Glyph, Shaper, Spec};

const FIXTURES: &[(&str, &str, &str)] = &[
    ("Noto Sans KR", "안녕하세요 세계", "NotoSansKR-Regular.otf"),
    (
        "Noto Sans Hebrew",
        "שלום עולם",
        "NotoSansHebrew-Regular.ttf",
    ),
    (
        "Noto Sans Devanagari",
        "नमस्ते दुनिया क्ष",
        "NotoSansDevanagari-Regular.ttf",
    ),
    (
        "Noto Sans Bengali",
        "ওহে বিশ্ব",
        "NotoSansBengali-Regular.ttf",
    ),
    ("Noto Sans Tamil", "வணக்கம் உலகம்", "NotoSansTamil-Regular.ttf"),
    (
        "Noto Sans Telugu",
        "హలో ప్రపంచం",
        "NotoSansTelugu-Regular.ttf",
    ),
    (
        "Noto Sans Thai",
        "สวัสดีชาวโลก น้ำ",
        "NotoSansThai-Regular.ttf",
    ),
];

fn spec<'a>(text: &'a str, fallback: &'a [&'a str]) -> Spec<'a> {
    Spec {
        fallback,
        ..Spec::label(text)
    }
}

fn faces_off_their_script(glyphs: &[Glyph], text: &str, file: &str) -> Vec<String> {
    let clusters = unicode::grapheme_clusters(text);
    let mut out = Vec::new();
    for (k, cluster) in clusters.iter().enumerate() {
        if cluster.trim().is_empty() {
            continue;
        }
        let own: Vec<&Glyph> = glyphs.iter().filter(|g| g.grapheme == k).collect();
        let off = own.is_empty()
            || own
                .iter()
                .any(|g| g.id == 0 || face_of(&g.font).map(|f| f.file) != Some(file));
        if off {
            out.push((*cluster).to_owned());
        }
    }
    out
}

fn ink_span(g: &Glyph) -> Option<[f32; 2]> {
    let xs: Vec<f64> = outline_of(g)?
        .iter()
        .flat_map(|cmd| match *cmd {
            Cmd::Move(p) | Cmd::Line(p) => vec![p[0]],
            Cmd::Quad(a, p) => vec![a[0], p[0]],
            Cmd::Cubic(a, b, p) => vec![a[0], b[0], p[0]],
            Cmd::Close => vec![],
        })
        .collect();
    let lo = xs.iter().copied().fold(f64::MAX, f64::min) as f32;
    let hi = xs.iter().copied().fold(f64::MIN, f64::max) as f32;
    (lo <= hi).then_some([g.x + lo, g.x + hi])
}

#[test]
fn each_script_draws_every_grapheme_in_its_own_face_at_13_u() {
    let mut shaper = Shaper::new();
    for &(_, text, file) in FIXTURES {
        let spec = spec(text, FALLBACK);
        assert_eq!(spec.size, 13.);
        assert_eq!(shaper.missing(&spec, text), Vec::<String>::new(), "{text}");
        let run = shaper.shape(&spec);
        assert_eq!(
            faces_off_their_script(&run.glyphs, text, file),
            Vec::<String>::new(),
            "{text}"
        );
        let drawn = shaper.drawn(&spec, text);
        assert!(
            drawn.iter().all(|d| d.grapheme.trim().is_empty() || d.ink),
            "{text}: {drawn:?}"
        );
    }
}

#[test]
fn a_fallback_list_without_the_scripts_face_names_its_first_grapheme_missing() {
    let mut shaper = Shaper::new();
    for &(family, text, _) in FIXTURES {
        let without: Vec<&str> = FALLBACK.iter().copied().filter(|f| *f != family).collect();
        let missing = shaper.missing(&spec(text, &without), text);
        assert_eq!(
            missing.first().map(String::as_str),
            unicode::grapheme_clusters(text).first().copied(),
            "{family}"
        );
    }
}

#[test]
fn the_devanagari_cluster_is_one_grapheme_of_fewer_glyphs_than_code_points() {
    let mut shaper = Shaper::new();
    let text = "क्ष";
    assert_eq!(unicode::grapheme_clusters(text), vec![text]);
    let run = shaper.shape(&spec(text, FALLBACK));
    assert!(run.glyphs.iter().all(|g| g.grapheme == 0));
    assert!(
        run.glyphs.len() < text.chars().count(),
        "{} glyphs",
        run.glyphs.len()
    );
}

#[test]
fn a_thai_mark_sits_on_its_base() {
    let mut shaper = Shaper::new();
    let text = "กี";
    let run = shaper.shape(&spec(text, FALLBACK));
    let [base, mark] = run.glyphs.as_slice() else {
        panic!("{} glyphs", run.glyphs.len());
    };
    assert_eq!((base.grapheme, mark.grapheme), (0, 0));
    let (b, m) = (ink_span(base).unwrap(), ink_span(mark).unwrap());
    assert!(
        m[0] >= b[0] - 0.5 && m[1] <= b[1] + 0.5,
        "mark {m:?} over base {b:?}"
    );
}

#[test]
fn a_hebrew_line_runs_right_to_left_in_the_hebrew_face() {
    let mut shaper = Shaper::new();
    let text = "שלום";
    let run = shaper.shape(&spec(text, FALLBACK));
    assert_eq!(
        faces_off_their_script(&run.glyphs, text, "NotoSansHebrew-Regular.ttf"),
        Vec::<String>::new()
    );
    let x = |k: usize| run.glyphs.iter().find(|g| g.grapheme == k).unwrap().x;
    assert!(x(0) > x(1) && x(1) > x(2) && x(2) > x(3));
}

#[test]
fn a_thai_sentence_wider_than_its_box_does_not_fit_and_ellipsizes_on_a_grapheme_boundary() {
    let mut shaper = Shaper::new();
    let text = "ภาษาไทยเขียนต่อกันโดยไม่เว้นวรรคระหว่างคำน้ำ";
    let boxed = Spec {
        width: Some(120.),
        ..spec(text, FALLBACK)
    };
    assert_eq!(shaper.missing(&boxed, text), Vec::<String>::new());
    assert!(!shaper.fit(&boxed, None).fits);
    let run = shaper.shape(&boxed);
    assert!(run.ellipsized && run.width <= 120.);
    let kept = run.shown.strip_suffix('…').unwrap();
    assert!(
        unicode::grapheme_starts(text).contains(&kept.len()) && !kept.is_empty(),
        "{kept:?}"
    );
}
