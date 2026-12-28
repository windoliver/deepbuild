use deep_canvas_media::reverb::{Reverb, Spec, State};

const CRITERION: &str = "#4399.64b32e35";
const RATE: i64 = 44_100;

fn stored_values(state: &State) -> Vec<f32> {
    let bytes = state.to_bytes();
    let word = |at: usize| u32::from_le_bytes(bytes[at..at + 4].try_into().unwrap());
    let lines = word(0) as usize + word(4) as usize;
    let mut at = 8;
    let mut values = Vec::new();
    for _ in 0..lines {
        let len = word(at) as usize;
        values.push(f32::from_bits(word(at + 8)));
        values.extend((0..len).map(|k| f32::from_bits(word(at + 12 + 4 * k))));
        at += 12 + 4 * len;
    }
    assert_eq!(at, bytes.len(), "{CRITERION}: the packed state walked to its end");
    values
}

#[test]
fn ac1_64b32e35_a_reverb_of_decay_0_2_s_fed_a_unit_impulse_then_5_s_of_silence_holds_no_subnormal_in_output_delay_lines_or_stores() {
    let mut reverb = Reverb::new(
        Spec {
            decay: 0.2,
            size: 1.0,
            damping: 0.5,
            mix: 0.5,
        },
        RATE,
    );
    let mut signal = vec![0f32; 2 * (1 + 5 * RATE as usize)];
    signal[..2].copy_from_slice(&[1.0, 1.0]);
    let (mut output_subnormals, mut state_subnormals, mut first_state_subnormal) = (0, 0, None);
    for (k, block) in signal.chunks_mut(2 * 1_024).enumerate() {
        reverb.process(block);
        output_subnormals += block.iter().filter(|x| x.is_subnormal()).count();
        let held = stored_values(&reverb.state)
            .into_iter()
            .filter(|x| x.is_subnormal())
            .count();
        if held > 0 && first_state_subnormal.is_none() {
            first_state_subnormal = Some(k * 1_024);
        }
        state_subnormals += held;
    }
    assert_eq!(
        (output_subnormals, state_subnormals),
        (0, 0),
        "{CRITERION}: subnormal output samples and subnormal delay-line or store values over 5 s, first held at frame {first_state_subnormal:?}"
    );
}
