pub(crate) const SIDES: [&str; 8] = ["n", "e", "s", "w", "ne", "nw", "se", "sw"];

const EDGE: (&str, &str) = ("edge", "s");

pub(crate) fn against(side: &str, frame: [f64; 2], own: [f64; 2], margin: f64) -> Option<[f64; 2]> {
    let side = if side == EDGE.0 { EDGE.1 } else { side };
    let along = |near: char, far: char, k: usize| {
        if side.contains(near) {
            margin
        } else if side.contains(far) {
            frame[k] - margin - own[k]
        } else {
            (frame[k] - own[k]) / 2.0
        }
    };
    SIDES
        .contains(&side)
        .then(|| [along('w', 'e', 0), along('n', 's', 1)])
}
