use std::sync::Arc;

fn u16_at(data: &[u8], at: usize) -> u16 {
    u16::from_be_bytes([data[at], data[at + 1]])
}

fn u32_at(data: &[u8], at: usize) -> u32 {
    u32::from_be_bytes(data[at..at + 4].try_into().unwrap())
}

fn table(font: &[u8], tag: &[u8; 4]) -> usize {
    let count = usize::from(u16_at(font, 4));
    (0..count)
        .map(|i| 12 + 16 * i)
        .find(|&r| &font[r..r + 4] == tag)
        .map(|r| u32_at(font, r + 8) as usize)
        .unwrap()
}

fn with_os2(font: &[u8], at: usize, value: u16) -> Vec<u8> {
    let mut out = font.to_vec();
    let os2 = table(font, b"OS/2");
    out[os2 + at..os2 + at + 2].copy_from_slice(&value.to_be_bytes());
    out
}

fn collection(font: &[u8], faces: usize) -> Vec<u8> {
    let head = 12 + 4 * faces;
    let mut out = b"ttcf".to_vec();
    out.extend_from_slice(&0x0001_0000u32.to_be_bytes());
    out.extend_from_slice(&(faces as u32).to_be_bytes());
    for i in 0..faces {
        out.extend_from_slice(&((head + i * font.len()) as u32).to_be_bytes());
    }
    for i in 0..faces {
        let base = head + i * font.len();
        let mut face = font.to_vec();
        for r in 0..usize::from(u16_at(font, 4)) {
            let at = 12 + 16 * r + 8;
            let moved = u32_at(font, at) + base as u32;
            face[at..at + 4].copy_from_slice(&moved.to_be_bytes());
        }
        out.extend_from_slice(&face);
    }
    out
}

pub fn described(root: &str) -> Vec<String> {
    let read = |path: &str| std::fs::read(format!("{root}/{path}")).unwrap();
    let tuffy = read("vendor/fontdb/tests/fonts/Tuffy.ttf");
    let fonts = [
        (
            "InterVariable",
            read("crates/deep-text/fonts/InterVariable.ttf"),
        ),
        (
            "JetBrainsMono-Regular",
            read("crates/deep-text/fonts/JetBrainsMono-Regular.ttf"),
        ),
        (
            "NotoSansSC-Regular",
            read("crates/deep-text/fonts/NotoSansSC-Regular.otf"),
        ),
        (
            "NewCMMath-Regular",
            read("packages/jobs/typeset/tool/fonts/NewCMMath-Regular.otf"),
        ),
        ("Tuffy italic", with_os2(&tuffy, 62, 1)),
        ("Tuffy condensed", with_os2(&tuffy, 6, 3)),
        ("Tuffy weight 830", with_os2(&tuffy, 4, 830)),
        ("Tuffy twice in a collection", collection(&tuffy, 2)),
    ];
    let mut lines = Vec::new();
    for (name, data) in fonts {
        let mut db = fontdb::Database::new();
        db.load_font_source(fontdb::Source::Binary(Arc::new(data)));
        for face in db.faces() {
            let families: Vec<_> = face
                .families
                .iter()
                .map(|(family, language)| {
                    (
                        family.as_str(),
                        *language == fontdb::Language::English_UnitedStates,
                    )
                })
                .collect();
            lines.push(format!(
                "{name} #{}: {families:?} {} {:?} {} {:?} monospaced={}",
                face.index,
                face.post_script_name,
                face.style,
                face.weight.0,
                face.stretch,
                face.monospaced
            ));
        }
    }
    lines
}
