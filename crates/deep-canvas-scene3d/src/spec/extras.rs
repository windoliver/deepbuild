//! Issue #420: the builder params beyond each kind's first ones.

use super::*;

/// The builder params beyond each kind's first ones (Builder: the ten trusted builders).
pub(super) fn extras(kind: &str) -> Vec<P> {
    match kind {
        "slab@1" => vec![
            ranged(
                from_default("bevel", "m", "m", G, 0, 0.05),
                0.0,
                100.0,
            ),
            without_default("groove", "{depth, width}", "m", G, json!({"depth": 0.05, "width": 0.2}), json!({"depth": 0.08, "width": 0.3}))
            .takes("{depth: m, width: m}"),
            without_default("along", "{path, from, to}", "", G, json!({"path": [[0, 0, 0], [2, 0, 0]]}), json!({"path": [[0, 0, 0], [2, 0, 1]], "from": 0.25}))
            .takes("{path: [vec3] | curve ID, from: 0..1, to: 0..1}"),
        ],
        "lathe@1" => vec![
            without_default("ribs", "{count, depth, span}", "m", G, json!({"count": 8, "depth": 0.02, "span": 0.5}), json!({"count": 6, "depth": 0.03, "span": 0.25}))
            .takes("{count: integer, depth: m, span: 0..1}"),
            from_default("bands", "[{y0, y1, material}]", "m", G, json!([]), json!([{"y0": 0, "y1": 0.5, "material": "wood"}]))
            .takes("[{y0: m, y1: m, material}]"),
            without_default("thread", "{pitch, depth}", "m", G, json!({"pitch": 0.1, "depth": 0.01}), json!({"pitch": 0.2, "depth": 0.02}))
            .takes("{pitch: m, depth: m}"),
            without_default("rim", "polygon", "", G, json!([[1, 0], [0, 1], [-1, 0], [0, -1]]), json!([[1, 0], [0.3, 0.95], [-0.8, 0.6], [-0.8, -0.6], [0.3, -0.95]])),
        ],
        "sky@1" => vec![
            p(
                "froxels",
                "{cells, slices, range: m}",
                "",
                Value::Null,
                S,
                Value::Null,
                json!({"cells": [80, 45], "slices": 48, "range": 60}),
            )
            .takes("{cells?: [u16, u16], slices?: u8, range?: m}"),
            p(
                "shafts",
                "{lights, steps, resolution, phase}",
                "",
                Value::Null,
                S,
                Value::Null,
                json!({"steps": 12}),
            )
            .takes("{lights?: key | [light ID], steps?: u8, resolution?: half | full, phase?: f32}"),
            p(
                "atmosphere",
                "none | physical",
                "",
                json!("none"),
                S,
                json!("none"),
                json!("physical"),
            ),
            p(
                "planet",
                "{ground_radius: m, ground_albedo}",
                "",
                Value::Null,
                S,
                Value::Null,
                json!({"ground_radius": 3_390_000}),
            )
            .takes("{ground_radius?: m | text, ground_albedo?: linear RGB}"),
            p(
                "rayleigh",
                "{scattering, scale_height: m}",
                "",
                Value::Null,
                S,
                Value::Null,
                json!({"scale_height": 4_000}),
            )
            .takes("{scattering?: linear RGB, scale_height?: m | text}"),
            p(
                "mie",
                "{scattering, absorption, g, scale_height: m}",
                "",
                Value::Null,
                S,
                Value::Null,
                json!({"g": 0.5}),
            )
            .takes("{scattering?: 1/m, absorption?: 1/m, g?: f32, scale_height?: m | text}"),
            p(
                "ozone",
                "{absorption, center: m, width: m}",
                "",
                Value::Null,
                S,
                Value::Null,
                json!({"center": 20_000}),
            )
            .takes("{absorption?: linear RGB, center?: m, width?: m | text}"),
            p(
                "multi_scattering",
                "f32",
                "",
                json!(1),
                S,
                json!(1),
                json!(0.5),
            ),
            p(
                "aerial_perspective",
                "{scale, start: m}",
                "",
                Value::Null,
                S,
                Value::Null,
                json!({"scale": 2}),
            )
            .takes("{scale?: f32, start?: m}"),
            p(
                "sun_disk",
                "bool",
                "",
                json!(true),
                S,
                json!(true),
                json!(false),
            ),
        ],
        "extrude@1" => vec![ranged(
            from_default("bevel", "m", "m", G, 0, 0.05),
            0.0,
            100.0,
        )],
        "tube@1" => vec![
            ranged(
                from_default("bend", "m", "m", G, 0, 0.2),
                0.0,
                100.0,
            ),
            without_default("normal", "vec3", "", G, json!([1, 0, 0]), json!([0, 0, 1])),
        ],
        "plate@1" => vec![
            without_default("height", "field, m", "m", G, 0, json!({"wave": {"amplitude": 0.1, "wavelength": 1}}))
            .takes("m | {wave: {amplitude: m, wavelength: m, direction?: deg}} | {noise: {amplitude: m, scale: m, seed?: u64}}"),
            // #2014: a terrain plate's height field, size and spacing (Builder plate: terrain).
            without_default("terrain", "terrain", "m", G, json!({"height": 0, "size": [4, 4]}), json!({"height": "position.x * 0.25", "size": [4, 4], "spacing": 0.5}))
            .takes("{height: m | expr | {wave} | {noise} | {heightmap: {sha256, range: [m, m]}}, size: [m, m], spacing?: m, tile?: m, lod_levels?: u8 ≤ 6}"),
            // #1381: a terrain plate's horizon table, baked with it (Builder plate: terrain).
            without_default("horizon", "horizon", "", G, json!({"azimuths": 16, "size": 17}), json!({"azimuths": 16, "size": 33}))
            .takes("{azimuths: 16, size: 2..257 = 257}"),
            p(
                "meets",
                "{roads: [road ID], skin: m, slope: deg}",
                "",
                Value::Null,
                G,
                json!({"roads": ["lane"]}),
                json!({"roads": ["lane"], "slope": 45}),
            )
            .takes("{roads: [road ID], skin?: m (0.05 by default), slope?: deg (33 by default)}"),
            // #537: a terrain plate's overlays tint its cover and rebuild nothing (Builder plate: terrain overlays).
            from_default("overlays", "[overlay] ≤ 2", "", S, Value::Null, json!([]))
            .takes("[{grid: <logic>.<name>, size: [cols, rows: u16], origin?: [m, m], cell?: m, roles: [role | none] ≤ 16, opacity?: 0..1}] ≤ 2"),
            from_default("cover", "[cover] ≤ 4", "", S, Value::Null, json!([]))
            .takes("[{material: ID, where?: {slope?: {min?, max?}, height?: {min?, max?}, curvature?: {min?, max?}, aspect?: {direction: deg, min?, max?}}, blend?: m, projection?: uv | triplanar | auto, modify?: [{kind: wet | dust, where?, amount: 0..1}] ≤ 2}] ≤ 4"),
            crate::tracks::param(),
        ],
        _ => Vec::new(),
    }
}

pub(super) fn overrides() -> P {
    without_default(
        "overrides",
        "{import ID → {base_color?, metallic?, roughness?}}",
        "",
        G,
        json!({"0": {"roughness": 0.5}}),
        json!({"0": {"roughness": 0.2}}),
    )
}
