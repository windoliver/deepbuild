use deep_gpu::render::{plan, unread_keeps, Determinism, Keep, Pass, Resolution};

const AC2: &str = "AC2 #4820.ec5c3b7a";
const PLANTED: &str = "planted.keeps_unread_depth";
const KEEPS_READ: &str = "planted.keeps_read_depth";
const READER: &str = "planted.reads_depth";

fn kept(target: &'static str) -> Keep {
    Keep {
        target,
        outside: None,
    }
}

fn pass(
    name: &str,
    place: &'static str,
    reads: &[&'static str],
    writes: &[&'static str],
    keeps: Vec<Keep>,
) -> Pass {
    Pass {
        name: name.into(),
        place,
        order: 0,
        reads: reads.to_vec(),
        writes: writes.to_vec(),
        keeps,
        resolution: Resolution::Full,
        ns_per_px: 0.01,
        determinism: Determinism::SameMachine,
    }
}

fn frame_with_unread_depth() -> Vec<Pass> {
    vec![
        pass(
            PLANTED,
            "geometry",
            &[],
            &["linear", "depth"],
            vec![kept("linear"), kept("depth")],
        ),
        pass(
            "planted.tone",
            "tone_mapping",
            &["linear"],
            &["slot"],
            vec![Keep {
                target: "slot",
                outside: Some("present"),
            }],
        ),
    ]
}

fn frame_whose_next_pass_reads_depth() -> Vec<Pass> {
    vec![
        pass(
            KEEPS_READ,
            "geometry",
            &[],
            &["linear", "depth"],
            vec![kept("linear"), kept("depth")],
        ),
        pass(
            READER,
            "effects",
            &["linear", "depth"],
            &["slot"],
            vec![Keep {
                target: "slot",
                outside: Some("present"),
            }],
        ),
    ]
}

#[test]
fn ac2_ec5c3b7a_the_check_fails_a_planted_pass_that_keeps_a_depth_nothing_reads_naming_the_pass_and_the_target(
) {
    let frame = frame_with_unread_depth();
    plan(&frame).unwrap_or_else(|e| panic!("{AC2}: the planted frame is a frame the plan takes: {e}"));
    let found = unread_keeps(&frame);
    assert!(
        found
            .iter()
            .any(|line| line.contains(PLANTED) && line.contains("depth")),
        "{AC2}: the check names `{PLANTED}` and its kept `depth`, which no later pass reads; it said {found:?}"
    );
}

#[test]
fn ac2_ec5c3b7a_the_check_passes_a_pass_whose_kept_depth_the_next_pass_reads() {
    let frame = frame_whose_next_pass_reads_depth();
    plan(&frame).unwrap_or_else(|e| panic!("{AC2}: the twin frame is a frame the plan takes: {e}"));
    let found = unread_keeps(&frame);
    assert!(
        found.is_empty(),
        "{AC2}: `{KEEPS_READ}` keeps a depth `{READER}` reads next, so the check finds nothing; it said {found:?}"
    );
}
