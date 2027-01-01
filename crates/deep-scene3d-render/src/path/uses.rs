use deep_canvas_scene3d::light::PATTERNS;
use deep_canvas_scene3d::scene::Solid;

use super::{Mat, M_HAIR};
use crate::lobe_table::{flake_spread, slab_entry};
use crate::op_writes;

pub(super) const GLASS_IGNORES_BASE_COLOR: u64 = 0x200_0000;
pub(super) const WITHOUT_PATTERN: u64 = 1 << 35;
pub(super) const ROUND_HIGHLIGHT: u64 = 1 << 36;
pub(super) const WITHOUT_FLAKES_OR_RETROREFLECTION: u64 = 1 << 37;
pub(super) const GUIDED_FORGETS_MIS: u64 = 1 << 38;
const CATCHER: &str = include_str!("../path_catch.wgsl");
const NO_CATCHER: &str = include_str!("../path_no_catcher.wgsl");

pub(super) const PATTERN_MEANS: [[f32; 3]; PATTERNS.len()] = [
    [0.9937, 0.1, 0.25],
    [0.8794, 0.0674, 0.6],
    [0.8447, 0.0, 0.3],
    [0.8499, 0.0, 0.11],
    [0.9639, 0.2, 0.33],
    [0.8999, 0.25, 0.083],
    [0.7407, 0.0566, 0.18],
    [0.9393, -0.38, 3.5],
    [0.89, 0.05, 0.17],
    [0.694, 0.15, 0.33],
];

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub(crate) struct Uses {
    pub(super) glass_color: bool,
    pub(super) pattern: bool,
    pub(super) anisotropy: bool,
    pub(super) brushed_glass: bool,
    pub(super) reflects_round: bool,
    pub(super) refracts_round: bool,
    pub(super) coat_normal: bool,
    pub(super) coat_glow: bool,
    pub(super) sheet: bool,
    pub(super) stacks: bool,
    pub(super) flakes: bool,
    pub(super) retro: bool,
    pub(super) media: bool,
    pub(super) catchers: bool,
    pub(super) shaped_lamps: bool,
    pub(super) guiding: bool,
    pub(super) guided_forgets_mis: bool,
    pub(super) tag_last: bool,
    pub(super) tag_worst: bool,
}

fn reads_a_color(s: &Solid) -> bool {
    op_writes(s, &["base_color"])
        || (s.maps.as_ref()).is_some_and(|m| m.base_color.is_some())
        || (s.mesh.as_ref()).is_some_and(|m| m.attributes.contains_key("color.r"))
}

pub(super) fn transmits(s: &Solid, m: &Mat) -> bool {
    m.coat[2] > 0.0 || op_writes(s, &["transmission"])
}

pub(super) fn flakes_as_one_lobe(s: &Solid, m: &mut Mat) {
    let lobes = s.material.as_ref().map(|held| &held.lobes);
    if let Some((l, slabs)) = lobes.and_then(|l| Some((l, l.slabs.as_ref()?))) {
        m.slabs = slab_entry(slabs, flake_spread(l)).v;
    }
}

impl Uses {
    pub(super) fn laid(m: &Mat) -> Self {
        let own = m.info[0] & M_HAIR == 0;
        let anisotropy = m.film[3] != 0.0;
        Self {
            anisotropy,
            brushed_glass: anisotropy && m.coat[2] > 0.0,
            flakes: own && m.hair2[0] > 0.0,
            retro: own && m.hair[3] > 0.0,
            ..Self::default()
        }
    }

    pub(super) fn of<'a>(parts: impl Iterator<Item = (&'a Solid, &'a Mat)>, planted: u64) -> Self {
        let mut uses = Self::default();
        for (s, m) in parts {
            let pattern = m.info[2] & 0xffff != 0;
            let white = m.base[..3] == [1.0; 3] && !pattern && !reads_a_color(s);
            uses.glass_color |= transmits(s, m) && !white;
            uses.pattern |= pattern;
            let laid = Self::laid(m);
            let brushed = laid.anisotropy || op_writes(s, &["anisotropy"]);
            uses.anisotropy |= brushed;
            uses.brushed_glass |= brushed && transmits(s, m);
            uses.flakes |= laid.flakes;
            uses.retro |= laid.retro;
            uses.coat_normal |= op_writes(s, &["coat_normal"]);
            uses.coat_glow |= (m.spec[3] > 0.0 || op_writes(s, &["coat"]))
                && (m.emit[..3] != [0.0; 3] || op_writes(s, &["emission"]));
            uses.stacks |= m.info[1] > 0;
        }
        uses.glass_color &= planted & GLASS_IGNORES_BASE_COLOR == 0;
        uses.pattern &= planted & WITHOUT_PATTERN == 0;
        uses.anisotropy &= planted & ROUND_HIGHLIGHT == 0;
        uses.flakes &= planted & WITHOUT_FLAKES_OR_RETROREFLECTION == 0;
        uses.retro &= planted & WITHOUT_FLAKES_OR_RETROREFLECTION == 0;
        uses.brushed_glass &= uses.anisotropy;
        uses
    }

    pub(super) fn text(self) -> String {
        let means = PATTERN_MEANS
            .map(|[tone, rough, cell]| format!("vec3<f32>({tone:?}, {rough:?}, {cell:?})"));
        format!(
            "const USES_GLASS_COLOR: bool = {};\n\
             const USES_PATTERN: bool = {};\n\
             const USES_ANISOTROPY: bool = {};\n\
             const USES_BRUSHED_GLASS: bool = {};\n\
             const REFLECTS_ROUND: bool = {};\n\
             const REFRACTS_ROUND: bool = {};\n\
             const USES_COAT_NORMAL: bool = {};\n\
             const USES_COAT_GLOW: bool = {};\n\
             const USES_SHEET: bool = {};\n\
             const USES_STACKS: bool = {};\n\
             const USES_FLAKES: bool = {};\n\
             const USES_RETRO: bool = {};\n\
             const USES_MEDIA: bool = {};\n\
             const USES_SHAPED_LAMPS: bool = {};\n\
             const USES_GUIDING: bool = {};\n\
             const GUIDED_FORGETS_MIS: bool = {};\n\
             const TAG_LAST: bool = {};\n\
             const TAG_WORST: bool = {};\n\
             const PATTERN_MEANS = array<vec3<f32>, {}>({});\n{}",
            self.glass_color,
            self.pattern,
            self.anisotropy,
            self.brushed_glass,
            self.reflects_round,
            self.refracts_round,
            self.coat_normal,
            self.coat_glow,
            self.sheet,
            self.stacks,
            self.flakes,
            self.retro,
            self.media,
            self.shaped_lamps,
            self.guiding,
            self.guided_forgets_mis,
            self.tag_last,
            self.tag_worst,
            means.len(),
            means.join(", "),
            if self.catchers { CATCHER } else { NO_CATCHER },
        )
    }
}

#[cfg(test)]
mod tests {
    use std::sync::Arc;

    use deep_canvas_scene3d::geom::Mesh;
    use deep_canvas_scene3d::light::{MapSlot, Maps, Wrap};
    use deep_canvas_scene3d::look::Look3;
    use deep_canvas_scene3d::pattern::pattern;
    use deep_canvas_scene3d::scene::{evaluate, Labels};
    use serde_json::{json, Value};

    use super::super::mat_of;
    use super::*;
    use crate::tests::stamped;

    const SAMPLES: u32 = 1 << 13;
    const EVEN_STEPS: [f64; 3] = [
        0.819_172_513_396_164_4,
        0.671_043_606_703_789_2,
        0.549_700_477_901_970_2,
    ];
    const CELLS: f64 = 64.0;

    #[test]
    fn a_pattern_too_far_to_see_reads_the_average_of_the_pattern_up_close() {
        for ((id, name), [tone, rough, cell]) in (1..).zip(PATTERNS).zip(PATTERN_MEANS) {
            let mut sum = [0.0; 2];
            for n in 0..SAMPLES {
                let at = EVEN_STEPS
                    .map(|s| ((f64::from(n) * s).fract() * CELLS * f64::from(cell)) as f32);
                let read = pattern(id, at, [0.0, 0.0, 1.0], 5, None).expect("a pattern");
                sum = [0, 1].map(|k| sum[k] + f64::from(read[k]) / f64::from(SAMPLES));
            }
            let off = [sum[0] - f64::from(tone), sum[1] - f64::from(rough)];
            assert!(
                off.iter().all(|o| o.abs() < 0.01),
                "{name} averages {sum:?}, not {tone} and {rough}"
            );
        }
    }

    fn worn(field: &str, value: Value) -> Solid {
        let mut skin = json!({"base_color": [1, 1, 1, 1], "transmission": 1});
        skin[field] = value;
        let doc = stamped(
            &[
                (
                    "cam",
                    json!({"kind": "camera@1", "params": {"projection": "orthographic",
                        "position": [0, 0, 20], "target": [0, 0, 0], "view_width": 2, "near": 0.1, "far": 100}}),
                ),
                (
                    "tint",
                    json!({"kind": "gpu.material@1", "params": {"kind": "material", "origin": "composed", "about": "One color.",
                        "steps": {"red": {"op": "const@1", "args": {"value": [1, 0, 0], "type": "vec3"}}},
                        "outputs": {"base_color": "red"}, "cost": {"ns_per_px": 50}}}),
                ),
                ("skin", json!({"kind": "material@1", "params": skin})),
                (
                    "pane",
                    json!({"kind": "mark.box@1", "params": {"size": [1, 1, 1]}, "at": {"pos": [0, 0, 0]}, "material": "skin"}),
                ),
            ],
            json!({}),
        );
        let look = Look3::read(&json!({"basis": "physical"})).unwrap();
        let mut scene = evaluate(&doc, 0, &look, &mut Labels::new()).unwrap();
        scene.layers.remove(0).solids.remove(0)
    }

    fn uses(s: &Solid) -> Uses {
        Uses::of([(s, &mat_of(s))].into_iter(), 0)
    }

    #[test]
    fn glass_is_drawn_in_color_wherever_a_part_has_a_color_to_give_it() {
        let white = worn("roughness", json!(0));
        let mut mapped = white.clone();
        mapped.maps = Some(Arc::new(Maps {
            base_color: Some(MapSlot {
                sha: "a".repeat(64),
                uv: 0,
                transform: [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0]],
                wrap: [Wrap::Repeat; 2],
                taps: None,
                nearest: false,
                chain: None,
            }),
            ..Maps::default()
        }));
        let mut painted = white.clone();
        painted.mesh = Some(Arc::new(Mesh {
            attributes: [("color.r".to_owned(), vec![1.0])].into(),
            ..Mesh::default()
        }));
        let patterned = worn("pattern", json!("wood"));
        let colored = [
            ("its field", worn("base_color", json!([1, 0, 0, 1]))),
            ("its operator", worn("op", json!("tint"))),
            ("its map", mapped),
            ("its vertices", painted),
            ("its pattern", patterned),
        ];
        for (from, glass) in &colored {
            assert!(
                uses(glass).glass_color,
                "glass colored by {from} draws white"
            );
        }
        for plain in [white, worn("pattern_seed", json!(5))] {
            assert_eq!(uses(&plain), Uses::default());
        }
    }
}
