use super::Layout;

const SOUND: &[u8] = include_bytes!("../../layouts/team_rules.tmr");
const HEAD: u64 = 144;
const SLOT: u64 = 80;

const NUMBERS: [&str; 11] = [
    "pitch[0]",
    "pitch[1]",
    "goal.width",
    "goal.height",
    "ball.radius",
    "speeds.top",
    "speeds.turn",
    "speeds.pass",
    "speeds.reaction",
    "speeds.control.radius",
    "speeds.control.speed",
];

pub(super) fn layout() -> Layout {
    Layout {
        name: "team.rules@1",
        max_bytes: 1_024,
        doc: include_str!("../../layouts/team_rules.txt").trim_ascii_end(),
        program: |_| include_str!("../../layouts/team_rules.wat").to_string(),
        twins: || {
            vec![
                changed(8, &0u32.to_le_bytes()),
                changed(56, &0f64.to_le_bytes()),
                changed(HEAD as usize + 32, &2f64.to_le_bytes()),
                changed(HEAD as usize + 48, &60f64.to_le_bytes()),
                SOUND[..SOUND.len() - SLOT as usize].to_vec(),
            ]
        },
        fixtures: || vec![SOUND.to_vec()],
        field,
    }
}

fn changed(at: usize, to: &[u8]) -> Vec<u8> {
    let mut bytes = SOUND.to_vec();
    bytes[at..at + to.len()].copy_from_slice(to);
    bytes
}

fn field(bytes: &[u8], off: u64) -> String {
    let stated = bytes.get(8..12).map_or(0, |x| {
        u64::from(u32::from_le_bytes(x.try_into().expect("four bytes")))
    });
    let size = HEAD + SLOT * stated;
    if off >= 20 && (off >= size || off >= bytes.len() as u64) {
        return "slots".into();
    }
    match off {
        0..4 => "magic".into(),
        4..8 => "version".into(),
        8..12 => "per_side".into(),
        12..16 => "offside".into(),
        16..20 => "periods".into(),
        20..24 => "reserved".into(),
        24..112 => NUMBERS[((off - 24) / 8) as usize].into(),
        112..HEAD => format!("periods[{}]", (off - 112) / 8),
        _ => {
            let (slot, at) = ((off - HEAD) / SLOT, (off - HEAD) % SLOT);
            let axis = at / 8 % 2;
            let part = match at {
                0..16 => format!("home.attack[{axis}]"),
                16..32 => format!("home.defend[{axis}]"),
                32..48 => format!("pull[{axis}]"),
                _ => "band".into(),
            };
            format!("slots[{slot}].{part}")
        }
    }
}
