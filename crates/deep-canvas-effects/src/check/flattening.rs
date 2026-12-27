pub const FLATTENING_PLANTED: [&str; 3] = [
    "group_steps_uncounted",
    "folds_in_half_precision",
    "graph_drawn_as_flattened",
];

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Flattening {
    pub counts_top_steps_only: bool,
    pub folds_in_half: bool,
    pub unfolded: bool,
}

impl Flattening {
    pub fn planted(name: Option<&str>) -> Flattening {
        let [uncounted, half, unfolded] = FLATTENING_PLANTED.map(|p| Some(p) == name);
        Flattening {
            counts_top_steps_only: uncounted,
            folds_in_half: half,
            unfolded,
        }
    }
}
