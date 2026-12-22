use deep_canvas_scene3d::light::PATTERNS;
use deep_canvas_scene3d::scene::Solid;

use super::Mat;
use crate::op_writes;

pub(super) const GLASS_IGNORES_BASE_COLOR: u32 = 0x10_0000;
pub(super) const WITHOUT_PATTERN: u32 = 0x20_0000;
pub(super) const ROUND_HIGHLIGHT: u32 = 0x40_0000;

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
    pub(super) coat_normal: bool,
}

fn reads_a_color(s: &Solid) -> bool {
    op_writes(s, &["base_color"])
        || (s.maps.as_ref()).is_some_and(|m| m.base_color.is_some())
        || (s.mesh.as_ref()).is_some_and(|m| m.attributes.contains_key("color.r"))
}

impl Uses {
    pub(super) fn of<'a>(parts: impl Iterator<Item = (&'a Solid, &'a Mat)>, planted: u32) -> Self {
        let mut uses = Self::default();
        for (s, m) in parts {
            let pattern = m.info[2] != 0;
            let white = m.base[..3] == [1.0; 3] && !pattern && !reads_a_color(s);
            uses.glass_color |= (m.coat[2] > 0.0 || op_writes(s, &["transmission"])) && !white;
            uses.pattern |= pattern;
            uses.anisotropy |= m.film[3] != 0.0 || op_writes(s, &["anisotropy"]);
            uses.coat_normal |= op_writes(s, &["coat_normal"]);
        }
        uses.glass_color &= planted & GLASS_IGNORES_BASE_COLOR == 0;
        uses.pattern &= planted & WITHOUT_PATTERN == 0;
        uses.anisotropy &= planted & ROUND_HIGHLIGHT == 0;
        uses
    }

    pub(super) fn text(self) -> String {
        let means = PATTERN_MEANS
            .map(|[tone, rough, cell]| format!("vec3<f32>({tone:?}, {rough:?}, {cell:?})"));
        format!(
            "const USES_GLASS_COLOR: bool = {};\n\
             const USES_PATTERN: bool = {};\n\
             const USES_ANISOTROPY: bool = {};\n\
             const USES_COAT_NORMAL: bool = {};\n\
             const PATTERN_MEANS = array<vec3<f32>, {}>({});\n",
            self.glass_color,
            self.pattern,
            self.anisotropy,
            self.coat_normal,
            means.len(),
            means.join(", ")
        )
    }
}

#[cfg(test)]
mod tests {
    use deep_canvas_scene3d::pattern::pattern;

    use super::*;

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
}
