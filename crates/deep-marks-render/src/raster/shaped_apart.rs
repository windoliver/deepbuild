use deep_canvas_marks::scene;
use deep_shell::ui::label::{shape as shape_label, Label};

pub(super) fn shaped_apart(label: &Label, runs: &[scene::TextRun]) -> deep_text::Shaped {
    let text = label.text.as_str();
    let starts = deep_text::unicode::grapheme_starts(text);
    let mut cuts: Vec<usize> = runs
        .iter()
        .flat_map(|r| [r.from, r.to])
        .chain([0, starts.len()])
        .filter(|&g| g <= starts.len())
        .collect();
    cuts.sort_unstable();
    cuts.dedup();
    let byte = |g: usize| starts.get(g).copied().unwrap_or(text.len());
    let mut out = deep_text::Shaped {
        shown: text.to_string(),
        ..deep_text::Shaped::default()
    };
    for pair in cuts.windows(2) {
        let piece = shape_label(&Label {
            text: text[byte(pair[0])..byte(pair[1])].to_string(),
            spans: Vec::new(),
            ..label.clone()
        });
        for g in &piece.glyphs {
            out.glyphs.push(deep_text::Glyph {
                x: g.x + out.width,
                origin: [g.origin[0] + out.width, g.origin[1]],
                grapheme: g.grapheme + pair[0],
                ..g.clone()
            });
        }
        out.width += piece.width;
    }
    out
}
