mod fixture;

use deep_canvas_effects::interp::Image;
use fixture::{added_by_the_steps_of, cases, dabs, hash, moment, pixels, Program, Stage, FLOOD, FRAMES, GROUND, KERNEL, OPERATORS, PASSES, SIZE, SPARKS, STROKES, TALLY, TOGETHER};
use serde_json::Value;

const ID: &str = "#2656.e2217a13";
const BASE_PIXELS: &str = include_str!("base_pixels.json");

fn base_on_this_gpu(stage: &Stage) -> Value {
    let base: Value = serde_json::from_str(BASE_PIXELS).expect("the base's hashes are JSON");
    let (drew, draws) = (base["device"].as_str().unwrap_or_default(), stage.device_name());
    assert_eq!(drew, draws, "INCONCLUSIVE: {ID}: the base's frames were drawn on {drew}, and this is {draws}");
    base
}

fn unlike_the_base(stage: &Stage, base: &Value, name: &str, program: Program<'_>) -> Option<String> {
    let recorded: Vec<&str> = base["frames"][name].as_array().into_iter().flatten().filter_map(Value::as_str).collect();
    assert_eq!(recorded.len(), FRAMES, "BLOCKED: {ID}: the base's hashes of {name}");
    let drawn = stage.frames(program);
    let other: Vec<String> = drawn.iter().zip(recorded).enumerate().filter(|(_, (f, was))| hash(f) != *was).map(|(n, _)| n.to_string()).collect();
    (!other.is_empty()).then(|| format!("{name}: frames {} hash otherwise than on the merge base", other.join(", ")))
}

fn added(frame: &Image, [x, y]: [u32; 2]) -> [f64; 3] {
    let px = frame.px[(y * SIZE[0] + x) as usize];
    [0, 1, 2].map(|c| px[c] - GROUND[c])
}

fn strokes_not_laid_where_their_dabs_are(stage: &Stage) -> Vec<String> {
    let drawn = stage.frames(Program { passes: &[STROKES], ..Program::default() });
    let mut wrong = Vec::new();
    for (n, frame) in drawn.iter().enumerate() {
        let frame = pixels(frame);
        for (i, dab) in dabs(moment(n)).iter().enumerate() {
            let over = added(&frame, dab.at.map(|v| v as u32));
            let opacity = [0, 1, 2].map(|c| over[c] / (dab.color[c] - GROUND[c]));
            if opacity.iter().any(|a| !(0.69..=1.01).contains(a) || (a - opacity[0]).abs() > 0.01) {
                wrong.push(format!("{STROKES}: frame {n}, dab {i}: its centre lies over the ground at {opacity:?}, not at one opacity of 0.7 to 1"));
            }
        }
    }
    wrong
}

fn items_that_add_nothing(stage: &Stage, pass: &'static str, items: [&'static str; 2]) -> Vec<String> {
    let whole = stage.frames(Program { passes: &[pass], ..Program::default() });
    let mut wrong = Vec::new();
    for item in items {
        let without = stage.frames(Program { passes: &[pass], without_item: Some(item), ..Program::default() });
        for (n, (with, without)) in whole.iter().zip(&without).enumerate() {
            let brighter = pixels(with).px.iter().zip(&pixels(without).px).filter(|(a, b)| a[0] + a[1] + a[2] > b[0] + b[1] + b[2]).count();
            if brighter < 20 {
                wrong.push(format!("{pass}: frame {n}: {item} adds light to {brighter} pixels"));
            }
        }
    }
    wrong
}

fn operators_unlike_their_steps(stage: &Stage, clears: bool) -> Vec<String> {
    let mut wrong = Vec::new();
    for operator in OPERATORS {
        let drawn = stage.frames(Program { passes: &[operator], skips_the_clears: !clears, ..Program::default() });
        for (n, frame) in drawn.iter().enumerate() {
            let frame = pixels(frame);
            let off = (0..SIZE[1]).flat_map(|y| (0..SIZE[0]).map(move |x| [x, y])).find_map(|at| {
                let (want, got) = (added_by_the_steps_of(operator, moment(n), at), added(&frame, at));
                want.iter().zip(got).any(|(w, g)| (w - g).abs() > 0.005).then_some((at, want, got))
            });
            if let Some((at, want, got)) = off {
                wrong.push(format!("{operator}: frame {n}: its steps add {want:?} at {at:?}, and the frame holds {got:?} over the ground"));
            }
        }
    }
    wrong
}

#[test]
#[cfg_attr(not(target_os = "macos"), ignore = "INCONCLUSIVE (platform): needs Metal: the merge base's frames were drawn by a Mac's GPU")]
fn ten_frames_of_each_pass_hash_as_they_do_on_the_merge_base() {
    let stage = Stage::open();
    let base = base_on_this_gpu(&stage);
    let unlike: Vec<String> = cases().iter().filter_map(|(name, passes)| unlike_the_base(&stage, &base, name, Program { passes, ..Program::default() })).collect();
    println!("PROOF {ID}: {} of {} cases hash in all {FRAMES} frames as at {}", cases().len() - unlike.len(), cases().len(), base["base"].as_str().unwrap_or_default());
    assert!(unlike.is_empty(), "{ID}:\n{}", unlike.join("\n"));
}

#[test]
#[cfg_attr(not(target_os = "macos"), ignore = "INCONCLUSIVE (platform): needs Metal: the merge base's frames were drawn by a Mac's GPU")]
fn each_pass_puts_what_its_settings_and_steps_declare_into_every_one_of_its_ten_frames() {
    let stage = Stage::open();
    let mut wrong = strokes_not_laid_where_their_dabs_are(&stage);
    wrong.extend(items_that_add_nothing(&stage, SPARKS, ["embers", "puffs"]));
    wrong.extend(items_that_add_nothing(&stage, KERNEL, ["shower", "trails"]));
    wrong.extend(operators_unlike_their_steps(&stage, true));
    assert!(wrong.is_empty(), "{ID}:\n{}", wrong.join("\n"));
}

#[test]
#[cfg_attr(not(target_os = "macos"), ignore = "INCONCLUSIVE (platform): needs Metal: the merge base's frames were drawn by a Mac's GPU")]
fn a_planted_chain_that_draws_a_pass_from_last_frames_words_or_skips_the_clears_fails_naming_the_pass() {
    let stage = Stage::open();
    let base = base_on_this_gpu(&stage);
    let mut plants: Vec<(Vec<&str>, Program<'_>)> = PASSES.into_iter().map(|pass| (vec![pass], Program { on_last_frames_words: Some(pass), ..Program::default() })).collect();
    plants.push((vec![TALLY, FLOOD], Program { skips_the_clears: true, ..Program::default() }));
    for (planted, plant) in plants {
        let failures: Vec<String> = cases()
            .iter()
            .filter_map(|(name, passes)| unlike_the_base(&stage, &base, name, Program { passes, ..plant }))
            .collect();
        let named: Vec<&str> = failures.iter().filter_map(|f| f.split(": ").next()).collect();
        assert_eq!(named, [planted.as_slice(), &[TOGETHER]].concat(), "{ID}: the chain planted in {planted:?} fails there and where every pass runs: {failures:?}");
    }
    let unclear = operators_unlike_their_steps(&stage, false);
    for operator in [TALLY, FLOOD] {
        assert_eq!(unclear.iter().filter(|w| w.starts_with(operator)).count(), FRAMES, "{ID}: the chain that skips the clears fails every frame of {operator}: {unclear:?}");
    }
}
