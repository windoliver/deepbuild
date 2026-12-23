use super::Layout;

const SOUND: &[u8] = include_bytes!("../../layouts/story_graph.stg");
const CHOICE_TO: usize = 180;
const BARK_SPEAKER: usize = 3_044;
const SOURCE: usize = 3_136;

const SPEAKER: u64 = 8;
const VALUE: u64 = 16;
const NODE: u64 = 984;
const CHOICE: u64 = 112;
const BARK: u64 = 96;
const OBJECTIVE: u64 = 32;

pub(super) fn layout() -> Layout {
    Layout {
        name: "story.graph@1",
        max_bytes: 64
            + SPEAKER * 64
            + VALUE * 256
            + 4 * 256
            + NODE * 4_096
            + BARK * 1_024
            + OBJECTIVE * 256
            + 4 * 16,
        doc: include_str!("../../layouts/story_graph.txt").trim_ascii_end(),
        program: |_| include_str!("../../layouts/story_graph.wat").to_string(),
        twins: || {
            vec![
                changed(SOURCE, 0),
                changed(CHOICE_TO, -1),
                changed(CHOICE_TO, 3),
                changed(BARK_SPEAKER, 0),
            ]
        },
        fixtures: || vec![SOUND.to_vec()],
        field,
    }
}

fn changed(at: usize, to: i32) -> Vec<u8> {
    let mut bytes = SOUND.to_vec();
    bytes[at..at + 4].copy_from_slice(&to.to_le_bytes());
    bytes
}

fn named(at: u64, names: &[(u64, &str)]) -> String {
    let (_, name) = names
        .iter()
        .rfind(|(from, _)| *from <= at)
        .expect("a row's first field is at 0");
    if name.is_empty() {
        String::new()
    } else {
        format!(".{name}")
    }
}

fn effect(at: u64) -> String {
    format!(
        "then[{}]{}",
        at / 12,
        named(at % 12, &[(0, "op"), (4, "index"), (8, "by")])
    )
}

fn node_field(at: u64) -> String {
    if (40..88).contains(&at) {
        return format!(".{}", effect(at - 40));
    }
    if at < 40 {
        return named(
            at,
            &[
                (0, ""),
                (4, "line"),
                (8, "take"),
                (12, "next"),
                (16, "length"),
                (24, "ending"),
                (28, "choices"),
                (32, "then"),
                (36, "reserved"),
            ],
        );
    }
    let (c, at) = ((at - 88) / CHOICE, (at - 88) % CHOICE);
    let rest = match at {
        0..16 => named(at, &[(0, "text"), (4, "to"), (8, "when"), (12, "then")]),
        16..64 => format!(
            ".when[{}]{}",
            (at - 16) / 12,
            named((at - 16) % 12, &[(0, "value"), (4, "cmp"), (8, "to")])
        ),
        _ => format!(".{}", effect(at - 64)),
    };
    format!(".choices[{c}]{rest}")
}

fn bark_field(at: u64) -> String {
    if at >= 32 {
        return format!(".lines[{}]", (at - 32) / 4);
    }
    named(
        at,
        &[
            (0, "situation"),
            (4, "speaker"),
            (8, "priority"),
            (12, "lines"),
            (16, "cooldown"),
            (24, "wait"),
        ],
    )
}

fn objective_field(at: u64) -> String {
    if at >= 16 {
        return format!(".opens[{}]", (at - 16) / 4);
    }
    named(
        at,
        &[
            (0, "source"),
            (4, "source.index"),
            (8, "hint"),
            (12, "opens"),
        ],
    )
}

type Section = (&'static str, u64, u64, fn(u64) -> String);

fn field(bytes: &[u8], off: u64) -> String {
    let count = |at: usize| {
        bytes
            .get(at..at + 4)
            .map_or(0, |x| u64::from(u32::from_le_bytes(x.try_into().unwrap())))
    };
    if off < 64 {
        return format!(
            "header{}",
            named(
                off,
                &[
                    (0, "magic"),
                    (4, "version"),
                    (8, "speakers"),
                    (12, "values"),
                    (16, "starts"),
                    (20, "nodes"),
                    (24, "barks"),
                    (28, "objectives"),
                    (32, "endings"),
                    (36, "reserved")
                ]
            )
        );
    }
    let sections: [Section; 7] = [
        ("speakers", SPEAKER, SPEAKER * count(8), |at| {
            named(at, &[(0, "name"), (4, "voice")])
        }),
        ("values", VALUE, VALUE * count(12), |at| {
            named(
                at,
                &[(0, "min"), (4, "max"), (8, "start"), (12, "reserved")],
            )
        }),
        ("starts", 4, 8 * count(16).div_ceil(2), |_| String::new()),
        ("nodes", NODE, NODE * count(20), node_field),
        ("barks", BARK, BARK * count(24), bark_field),
        (
            "objectives",
            OBJECTIVE,
            OBJECTIVE * count(28),
            objective_field,
        ),
        ("endings", 4, 8 * count(32).div_ceil(2), |_| String::new()),
    ];
    let mut at = off - 64;
    for (name, row, size, inside) in sections {
        if at < size {
            return format!("{name}[{}]{}", at / row, inside(at % row));
        }
        at -= size;
    }
    "past the endings".into()
}
