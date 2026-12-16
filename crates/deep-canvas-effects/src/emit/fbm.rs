use serde_json::json;

use super::{ident, lit, Ty, W};
use crate::check::Seeded;

impl W<'_> {
    pub(super) fn fbm(&mut self, id: &str, f: &Seeded, p: &str, seed: &str) -> String {
        let v = ident(id);
        let n = f.octaves;
        let (mut amps, mut scales, mut periods) = (Vec::new(), Vec::new(), Vec::new());
        let (mut amp, mut scale, mut per, mut norm) = (1.0, 1.0, f.period, 0.0);
        for k in 0..n {
            let wraps = k == 0 || !self.options.period_first_octave;
            let at = if wraps { per } else { [0; 3] };
            amps.push(lit(&json!(amp), &Ty::F32));
            scales.push(lit(&json!(scale), &Ty::F32));
            periods.push(format!("vec2<u32>({}u, {}u)", at[0], at[1]));
            norm += amp;
            amp *= f.gain;
            scale *= f.lacunarity;
            per = per.map(|x| x.wrapping_mul(f.lacunarity as u32));
        }
        self.line(&format!(
            "var {v}_amp = array<f32, {n}>({});",
            amps.join(", ")
        ));
        self.line(&format!(
            "var {v}_scale = array<f32, {n}>({});",
            scales.join(", ")
        ));
        self.line(&format!(
            "var {v}_period = array<vec2<u32>, {n}>({});",
            periods.join(", ")
        ));
        self.line(&format!("var {v}_sum: f32 = 0.0;"));
        self.line(&format!(
            "for (var {v}_k: u32 = 0u; {v}_k < {n}u; {v}_k = {v}_k + 1u) {{"
        ));
        self.line(&format!(
            "    {v}_sum = {v}_sum + {v}_amp[{v}_k] * deep_noise2({p} * {v}_scale[{v}_k], {seed} + {v}_k, {v}_period[{v}_k]);"
        ));
        self.line("}");
        format!("{v}_sum / {}", lit(&json!(norm), &Ty::F32))
    }
}
