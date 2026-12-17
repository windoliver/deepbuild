use serde_json::json;

use super::{ident, lit, Ty, W};
use crate::check::Seeded;

impl W<'_> {
    pub(super) fn fbm(&mut self, id: &str, f: &Seeded, p: &str, seed: &str) -> String {
        let v = format!("fbm_{}", ident(id));
        let n = f.octaves;
        let (mut amp, mut norm) = (1.0, 0.0);
        for _ in 0..n {
            norm += amp;
            amp *= f.gain;
        }
        let f32_lit = |x: f64| lit(&json!(x), &Ty::F32);
        let period = if self.options.period_first_octave {
            format!("select(vec2<u32>(0u), {v}_period, {v}_k == 0u)")
        } else {
            format!("{v}_period")
        };
        self.line(&format!("var {v}_sum: f32 = 0.0;"));
        self.line(&format!("var {v}_amp: f32 = 1.0;"));
        self.line(&format!("var {v}_scale: f32 = 1.0;"));
        self.line(&format!(
            "var {v}_period: vec2<u32> = vec2<u32>({}u, {}u);",
            f.period[0], f.period[1]
        ));
        self.line(&format!(
            "for (var {v}_k: u32 = 0u; {v}_k < {n}u; {v}_k = {v}_k + 1u) {{"
        ));
        self.line(&format!(
            "    {v}_sum = {v}_sum + {v}_amp * deep_noise2({p} * {v}_scale, {seed} + {v}_k, {period});"
        ));
        self.line(&format!("    {v}_amp = {v}_amp * {};", f32_lit(f.gain)));
        self.line(&format!(
            "    {v}_scale = {v}_scale * {};",
            f32_lit(f.lacunarity)
        ));
        self.line(&format!(
            "    {v}_period = {v}_period * {}u;",
            f.lacunarity as u32
        ));
        self.line("}");
        format!("{v}_sum / {}", f32_lit(norm))
    }
}
