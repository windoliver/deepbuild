use std::sync::OnceLock;

use deep_text::fonts::{plant, Planted};
use deep_text::{set_reader, unicode, Shaped, Shaper, Spec};

const DEVANAGARI: &str = "NotoSansDevanagari-Regular.ttf";

fn without_shaping_tables(face: &[u8]) -> Vec<u8> {
    let mut out = face.to_vec();
    let tables = usize::from(u16::from_be_bytes([face[4], face[5]]));
    for k in 0..tables {
        let at = 12 + 16 * k;
        let renamed: &[u8; 4] = match &face[at..at + 4] {
            b"GDEF" => b"GDEA",
            b"GPOS" => b"GPOA",
            b"GSUB" => b"GSUA",
            _ => continue,
        };
        out[at..at + 4].copy_from_slice(renamed);
    }
    out
}

fn devanagari_stripped(file: &str) -> Option<&'static [u8]> {
    static STRIPPED: OnceLock<Vec<u8>> = OnceLock::new();
    if file == DEVANAGARI {
        let face = include_bytes!("../fonts/NotoSansDevanagari-Regular.ttf");
        return Some(STRIPPED.get_or_init(|| without_shaping_tables(face)));
    }
    deep_fonts::read(file)
}

fn clusters_set_as_their_code_points(run: &Shaped, text: &str) -> Vec<String> {
    unicode::grapheme_clusters(text)
        .into_iter()
        .enumerate()
        .filter(|(k, g)| {
            let glyphs = run.glyphs.iter().filter(|x| x.grapheme == *k).count();
            g.chars().count() > 1 && glyphs >= g.chars().count()
        })
        .map(|(_, g)| g.to_owned())
        .collect()
}

#[test]
fn a_devanagari_face_without_its_shaping_tables_is_named_by_the_cluster_it_sets_as_code_points() {
    plant(Planted { skips_digest: true });
    set_reader(devanagari_stripped, deep_fonts::clock_ms);
    let mut shaper = Shaper::new();
    let text = "क्ष";
    let run = shaper.shape(&Spec {
        fallback: &["Noto Sans Devanagari"],
        ..Spec::label(text)
    });
    assert_eq!(
        shaper.missing(
            &Spec {
                fallback: &["Noto Sans Devanagari"],
                ..Spec::label(text)
            },
            text
        ),
        Vec::<String>::new()
    );
    assert_eq!(
        clusters_set_as_their_code_points(&run, text),
        vec![text.to_owned()]
    );
}
