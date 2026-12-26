use super::Layout;

pub(super) fn layout() -> Layout {
    Layout {
        name: "life.table@1",
        max_bytes: LIFE_TABLE_MAX,
        doc: LIFE_TABLE_DOC,
        program: |_| life_table(),
        twins: life_table_twins,
        fixtures: || vec![life_table_fixture()],
        field: life_table_field,
    }
}

const LIFE_TABLE_DOC: &str = "The data a life.lib@1 library reads (#6005), little-endian. Header (64 bytes): magic `LIFT` at 0, version u32 = 1 at 4, day.length f64 at 8 (s, above 0), day.start f64 at 16 (h, 0 to below 24), affinity.decay f64 at 24 (per game h, 0 or more), affinity.reach f64 at 32 (m, 0 or more), counts u32 at 40 (needs, 1 to 16), 44 (temperaments, 1 to 16), 48 (offers, 1 to 1,024) and 52 (schedule blocks, 0 to 32), 8 bytes 0 at 56. Then needs[i] of 24 bytes (drift per game h, 0 or more; low and met, 0 to 100, f64), temperaments[i] of 144 bytes (16 weights f64, 0 or more, one a need; mood.amplitude f64 at 128, 0 to 1; mood.period f64 at 136, game h above 0), offers[i] of 80 bytes (node u32; slots u32 at 4, 1 to 255; need count u32 at 8, 1 to 4; u32 0 at 12; then 4 × {need u32 below the need count, u32 0, gain f64 per game h, 0 or more} from 16) and schedule[i] of 280 bytes (temperament u32 below the count or 0xFFFFFFFF for all; offer count u32 at 4, at most 64; from and to f64 at 8 and 16, hours 0 to 24; then 64 u32 offer indices from 24, each of the first count below the offer count). The bytes end there: exactly 64 + 24 needs + 144 temperaments + 80 offers + 280 blocks long.";

const LIFE_TABLE_MAX: u64 = 64 + 24 * 16 + 144 * 16 + 80 * 1_024 + 280 * 32;

fn life_table() -> String {
    include_str!("../../../../packs/life-1.0.0/src/life_table.wat").to_string()
}

struct Need(f64, f64, f64);
struct Offer(u32, u32, Vec<(u32, f64)>);

fn life_table_bytes(needs: &[Need], weights: &[f64], offers: &[Offer]) -> Vec<u8> {
    let mut w = b"LIFT".to_vec();
    w.extend(1u32.to_le_bytes());
    for v in [1_440.0f64, 8.0, 4.0, 2.0] {
        w.extend(v.to_le_bytes());
    }
    for v in [needs.len() as u32, 1, offers.len() as u32, 0, 0, 0] {
        w.extend(v.to_le_bytes());
    }
    for Need(drift, low, met) in needs {
        for v in [drift, low, met] {
            w.extend(v.to_le_bytes());
        }
    }
    for i in 0..16 {
        w.extend(weights.get(i).copied().unwrap_or(0.0).to_le_bytes());
    }
    w.extend(0.0f64.to_le_bytes());
    w.extend(6.0f64.to_le_bytes());
    for Offer(node, slots, served) in offers {
        for v in [*node, *slots, served.len() as u32, 0] {
            w.extend(v.to_le_bytes());
        }
        for j in 0..4 {
            let (need, gain) = served.get(j).copied().unwrap_or((0, 0.0));
            w.extend(need.to_le_bytes());
            w.extend(0u32.to_le_bytes());
            w.extend(gain.to_le_bytes());
        }
    }
    w
}

fn life_table_fixture() -> Vec<u8> {
    life_table_bytes(
        &[Need(25.0, 40.0, 90.0), Need(0.0, 10.0, 100.0)],
        &[1.0, 1.0],
        &[
            Offer(6, 1, vec![(1, 1.0)]),
            Offer(10, 1, vec![(0, 1.0)]),
            Offer(2, 1, vec![(0, 1.0)]),
        ],
    )
}

fn life_table_twins() -> Vec<Vec<u8>> {
    let seventeen: Vec<Need> = (0..17).map(|_| Need(1.0, 10.0, 90.0)).collect();
    vec![
        life_table_bytes(&seventeen, &[1.0], &[Offer(0, 1, vec![(0, 1.0)])]),
        life_table_bytes(
            &[Need(1.0, 10.0, 90.0)],
            &[1.0],
            &[Offer(0, 1, vec![(1, 1.0)])],
        ),
    ]
}

fn life_table_field(b: &[u8], off: u64) -> String {
    let count = |at: usize| {
        b.get(at..at + 4)
            .map_or(0, |x| u32::from_le_bytes(x.try_into().unwrap()) as u64)
    };
    let header = [
        (4, "magic"),
        (8, "version"),
        (16, "day.length"),
        (24, "day.start"),
        (32, "affinity.decay"),
        (40, "affinity.reach"),
        (44, "need_count"),
        (48, "temperament_count"),
        (52, "offer_count"),
        (56, "block_count"),
        (64, "reserved"),
    ];
    if let Some((_, name)) = header.iter().find(|(end, _)| off < *end) {
        return format!("header.{name}");
    }
    let (needs, temps, offers) = (count(40).min(16), count(44).min(16), count(48).min(1_024));
    let mut at = off - 64;
    if at < 24 * needs {
        let name = ["drift", "low", "met"][(at % 24 / 8) as usize];
        return format!("needs[{}].{name}", at / 24);
    }
    at -= 24 * needs;
    if at < 144 * temps {
        let (i, r) = (at / 144, at % 144);
        return match r {
            0..=127 => format!("temperaments[{i}].weights[{}]", r / 8),
            128..=135 => format!("temperaments[{i}].mood.amplitude"),
            _ => format!("temperaments[{i}].mood.period"),
        };
    }
    at -= 144 * temps;
    if at < 80 * offers {
        let (i, r) = (at / 80, at % 80);
        return match r {
            0..=3 => format!("offers[{i}].node"),
            4..=7 => format!("offers[{i}].slots"),
            8..=11 => format!("offers[{i}].need_count"),
            12..=15 => format!("offers[{i}].reserved"),
            _ => {
                let (j, s) = ((r - 16) / 16, (r - 16) % 16);
                let name = match s {
                    0..=3 => "need",
                    4..=7 => "reserved",
                    _ => "gain",
                };
                format!("offers[{i}].needs[{j}].{name}")
            }
        };
    }
    at -= 80 * offers;
    let (i, r) = (at / 280, at % 280);
    match r {
        0..=3 => format!("schedule[{i}].temperament"),
        4..=7 => format!("schedule[{i}].offer_count"),
        8..=15 => format!("schedule[{i}].from"),
        16..=23 => format!("schedule[{i}].to"),
        _ => format!("schedule[{i}].offers[{}]", (r - 24) / 4),
    }
}
