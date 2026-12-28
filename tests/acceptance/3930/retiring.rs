use std::thread::sleep;
use std::time::Duration;

use deep_gpu::ring::{audit, Mark, Ring};

const AC2: &str = "AC2 #3930.a0136b71";
const FIRST_FRAMES_BUFFER: u64 = 1;
const ATTEMPTS: u64 = 1000;
const FRAME_INTERVAL: Duration = Duration::from_millis(16);

fn present(ring: &mut Ring, frame: u64) -> Option<u64> {
    if let Some((slot, _)) = ring.begin(frame) {
        ring.gpu_done(slot);
    }
    let (shown_slot, shown) = ring.latch()?;
    ring.sampled(shown_slot, frame);
    ring.completed(frame, 0);
    Some(shown)
}

fn two_slot_view_retiring_frame_1_while_buffer_1_reads_it() -> Ring {
    let mut ring = Ring::new(2, [8, 8]);
    ring.record(true);
    let (first, _) = ring.begin(1).expect("frame 1 takes a free slot");
    ring.gpu_done(first);
    let (shown_slot, shown) = ring.latch().expect("frame 1 is latched");
    assert_eq!(shown, 1);
    ring.sampled(shown_slot, FIRST_FRAMES_BUFFER);
    assert_eq!(present(&mut ring, 2), Some(2), "frame 2 is presented");
    ring
}

fn skipped(record: &[Mark]) -> usize {
    record
        .iter()
        .filter(|mark| matches!(mark, Mark::Skipped { .. }))
        .count()
}

#[test]
fn ac2_a0136b71_a_two_slot_view_whose_lost_completion_never_arrives_presents_frames_again_or_audit_flags_it_and_a_reset_recovers(
) {
    let mut ring = two_slot_view_retiring_frame_1_while_buffer_1_reads_it();
    let last_attempted = 2 + ATTEMPTS;
    let mut on_screen = None;
    for frame in 3..=last_attempted {
        on_screen = present(&mut ring, frame);
        sleep(FRAME_INTERVAL);
    }
    let record = ring.take_record();
    let resumed = on_screen == Some(last_attempted);
    let flagged = audit(&record, 2).err();
    assert!(
        resumed || flagged.is_some(),
        "{AC2}: buffer 1's completion never arrived; {} of {ATTEMPTS} frames were skipped, frame {on_screen:?} stays on screen, and audit reports clean",
        skipped(&record)
    );
    if resumed {
        return;
    }
    ring.hide();
    for frame in last_attempted + 1..=last_attempted + 10 {
        assert_eq!(
            present(&mut ring, frame),
            Some(frame),
            "{AC2}: audit flagged {flagged:?}, and after the view was reset frame {frame} is not presented"
        );
    }
}

#[test]
fn ac2_a0136b71_a_two_slot_view_whose_every_completion_arrives_skips_no_frame_and_audits_clean()
{
    let mut ring = two_slot_view_retiring_frame_1_while_buffer_1_reads_it();
    ring.completed(FIRST_FRAMES_BUFFER, 0);
    for frame in 3..=12 {
        assert_eq!(
            present(&mut ring, frame),
            Some(frame),
            "{AC2}: frame {frame} is presented once every completion arrived"
        );
    }
    let record = ring.take_record();
    assert_eq!(skipped(&record), 0, "{AC2}: no frame is skipped");
    assert_eq!(audit(&record, 2), Ok(()), "{AC2}: a healthy view audits clean");
}
