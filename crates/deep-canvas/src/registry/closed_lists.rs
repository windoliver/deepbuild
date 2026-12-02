use super::{
    AUDIO_PHASES, CARRIED_KINDS, CHECK_PHASES, CLASSES, DOMAINS, FRAME_PHASES, MACHINES, PLACES,
    READ_TERMS, TABLE_BUILDS,
};

pub fn closed_lists() -> Vec<(&'static str, Vec<&'static str>)> {
    vec![
        (
            "phase",
            CHECK_PHASES
                .iter()
                .chain(FRAME_PHASES)
                .chain(AUDIO_PHASES)
                .copied()
                .collect(),
        ),
        ("place", PLACES.to_vec()),
        ("read_term", READ_TERMS.to_vec()),
        ("domain", DOMAINS.to_vec()),
        ("table_build", TABLE_BUILDS.to_vec()),
        ("carried_kind", CARRIED_KINDS.to_vec()),
        ("machines", MACHINES.to_vec()),
        ("determinism", CLASSES.to_vec()),
    ]
}
