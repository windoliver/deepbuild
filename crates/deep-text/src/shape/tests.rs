use std::cell::Cell;
use std::fmt::Write;

use super::{one_line, Align, Shaped, Shaper, Spec};
use crate::cache;
use crate::vertical::Flow;

thread_local! {
    pub(super) static FULL_PATH: Cell<bool> = const { Cell::new(false) };
}

fn from_font_folder(file: &str) -> Option<&'static [u8]> {
    let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("fonts")
        .join(file);
    let bytes = std::fs::read(path).ok()?;
    Some(Box::leak(bytes.into_boxed_slice()))
}

struct Seeded(u64);

impl Seeded {
    fn below(&mut self, n: usize) -> usize {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        (self.0 % n as u64) as usize
    }

    fn pick<T: Copy>(&mut self, from: &[T]) -> T {
        from[self.below(from.len())]
    }
}

const PIECES: &[&str] = &[
    "r12 c3 9e3779b1",
    "Hello, world",
    "  spaced  out ",
    "0123456789",
    "Ünïcödé façade",
    "漢字とかな",
    "简体中文排版",
    "مرحبا بالعالم",
    "שלום עולם",
    "😀👍🏽🇫🇷",
    "e\u{301}a\u{308}",
    "tab\there",
    "line\u{2028}sep",
    "wrap me across several lines please",
    "office ﬁ ﬂ",
    "abc\ndef",
    "x",
    "",
];

const FAMILIES: &[&str] = &[
    "Inter",
    "Inter",
    "JetBrains Mono",
    "Caveat",
    "STIX Two Math",
    "Noto Sans SC",
];

const FALLBACKS: &[&[&str]] = &[
    &[],
    &[],
    &["Noto Sans SC", "Noto Sans Arabic", "Noto Emoji"],
    &["Noto Emoji"],
];

fn exact(run: &Shaped) -> String {
    let mut out = format!(
        "{:?} w{:08x} h{:08x} n{} lh{:08x} gap{:08x} cut{} {:?}\n",
        run.shown,
        run.width.to_bits(),
        run.height.to_bits(),
        run.lines,
        run.line_height.to_bits(),
        run.gap.to_bits(),
        run.ellipsized,
        run.flow,
    );
    for g in &run.glyphs {
        writeln!(
            out,
            "{}/{} {:08x} #{} {:08x},{:08x} {:08x} g{} {:?} {:08x} {:?} {} {:08x},{:08x} {:08x}",
            g.font.data.id(),
            g.font.index,
            g.size.to_bits(),
            g.id,
            g.x.to_bits(),
            g.y.to_bits(),
            g.advance.to_bits(),
            g.grapheme,
            g.coords,
            g.skew.to_bits(),
            g.stand,
            g.turn,
            g.origin[0].to_bits(),
            g.origin[1].to_bits(),
            g.along.to_bits(),
        )
        .unwrap();
    }
    for d in &run.decorations {
        let rect = d.rect.map(f32::to_bits);
        writeln!(out, "{rect:08x?} g{}", d.grapheme).unwrap();
    }
    out
}

#[test]
fn every_spec_shapes_as_the_full_path_shapes_it() {
    crate::fonts::set_reader(from_font_folder, || 0.);
    let mut shaper = Shaper::new();
    let mut seeded = Seeded(0x9e37_79b9_7f4a_7c15);
    let mut alone = 0;
    for case in 0..800 {
        let text = (0..1 + seeded.below(3))
            .map(|_| seeded.pick(PIECES))
            .collect::<Vec<_>>()
            .join(" ");
        let spec = Spec {
            text: &text,
            family: seeded.pick(FAMILIES),
            fallback: seeded.pick(FALLBACKS),
            lang: seeded.pick(&[None, None, Some("zh-Hans"), Some("ar")]),
            size: seeded.pick(&[8., 11., 13., 14.5, 20., 32., 48.]),
            weight: seeded.pick(&[100, 300, 400, 400, 500, 650, 900]),
            line_height: seeded.pick(&[None, None, Some(18.), Some(31.5)]),
            width: seeded.pick(&[None, None, None, Some(40.), Some(120.), Some(400.)]),
            max_lines: seeded.pick(&[None, None, None, Some(0), Some(1), Some(2)]),
            align: seeded.pick(&[Align::Start, Align::Start, Align::Center, Align::End]),
            bound: seeded.below(5) == 0,
            tabular: seeded.below(4) == 0,
            mask: seeded.below(2) == 0,
            spans: &[],
            gap: seeded.pick(&[0., 0., 4.]),
            indent: seeded.pick(&[0., 0., 6.]),
            flow: Flow::Horizontal,
        };
        alone += usize::from(one_line(&spec, &text));
        cache::scope(1);
        let fast = shaper.shape(&spec);
        FULL_PATH.with(|full| full.set(true));
        cache::scope(2);
        let full = shaper.shape(&spec);
        FULL_PATH.with(|full| full.set(false));
        cache::scope(0);
        assert_eq!(exact(&fast), exact(&full), "case {case}: {spec:?}");
    }
    assert!(
        alone >= 300,
        "only {alone} of 800 specs took the one-line path"
    );
}
