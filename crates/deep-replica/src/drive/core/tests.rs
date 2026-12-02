use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;

use deep_canvas::grammar::FLICKS_PER_SECOND;
use serde_json::{json, Value};

use super::Core;

fn core() -> (Core, Arc<AtomicU64>) {
    let clock = Arc::new(AtomicU64::new(0));
    let evidence = std::env::temp_dir().join("deep-replica-core-tests");
    (
        Core::new(evidence, Default::default(), clock.clone()),
        clock,
    )
}

fn grid(core: &mut Core) -> Value {
    core.user(&json!({"call": "cells", "session": "s"}))
        .expect("a cells reply")
}

#[test]
fn a_wide_characters_glyph_sits_at_its_cell_and_the_next_one_after_both_its_cells() {
    let (mut core, _) = core();
    core.terminal("s", Some([10, 2]), "中文ab").expect("opened");
    let placed: Vec<(u64, String)> = grid(&mut core)["glyphs"][0]
        .as_array()
        .expect("glyphs for the row")
        .iter()
        .map(|g| {
            (
                g["col"].as_u64().unwrap(),
                g["g"].as_str().unwrap().to_owned(),
            )
        })
        .collect();
    assert_eq!(
        placed,
        [
            (0, "中".into()),
            (2, "文".into()),
            (4, "a".into()),
            (5, "b".into())
        ]
    );
}

#[test]
fn a_half_written_synchronized_update_shows_the_frame_before_it_until_a_second_passes() {
    let (mut core, clock) = core();
    core.terminal("s", Some([10, 2]), "old").expect("opened");
    core.terminal("s", None, "\x1b[?2026h\x1b[Hnew")
        .expect("fed");
    assert_eq!(grid(&mut core)["text"][0], "old");
    clock.store(FLICKS_PER_SECOND as u64 + 1, Ordering::Relaxed);
    assert_eq!(grid(&mut core)["text"][0], "new");
}
