use super::programs::LOGIC;

pub(super) const STEP_OPS: &[&str] = &[
    "mark",
    "item",
    "builder",
    "recipe",
    "cue",
    "shot",
    "marker",
    "strip",
    "transition",
    "driver",
    "place",
    "value",
    "control",
    LOGIC,
];

pub fn section_of(op: &str) -> Option<&'static str> {
    match op {
        "shot" => Some("shots"),
        "marker" => Some("markers"),
        "strip" => Some("strips"),
        "transition" => Some("transitions"),
        "driver" => Some("drivers"),
        "value" => Some("data"),
        "control" => Some("controls"),
        _ => None,
    }
}
