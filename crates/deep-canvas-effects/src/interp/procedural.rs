use deep_canvas::steps::procedural as pr;

use super::{as_l, f32r, key, Prog, Sc, Ty, L, P, V};

fn vec3(v: V) -> [f64; 3] {
    let l = as_l(v, Sc::F32, 3).v;
    [l[0], l[1], l[2]]
}

fn seed_of(v: V) -> u32 {
    as_l(v, Sc::U32, 1).v[0] as u32
}

impl Prog<'_> {
    pub(super) fn procedural(
        &self,
        p: &P<'_>,
        regs: &mut [V],
        pos: [f64; 2],
    ) -> Option<Result<V, String>> {
        let g = |port: &str| self.arg(regs, p, port).0;
        let f = |x: f64| V::N(Sc::F32, L::one(x));
        let fields = || crate::check::seeded_fields(p.s).map_err(|e| format!("{}: {e}", p.name));
        let uv = [
            pos[0] / f64::from(self.size[0]),
            pos[1] / f64::from(self.size[1]),
        ];
        let v = match p.name {
            "voronoi_3d" => pr::Feature::parse(p.s.fields.get("feature"))
                .map(|feature| f(pr::voronoi3d(vec3(g("p")), seed_of(g("seed")), feature))),
            "fbm_3d" | "ridge_3d" => fields().map(|o| {
                let run = if p.name == "fbm_3d" {
                    pr::fbm3d
                } else {
                    pr::ridge3d
                };
                let (lac, gain) = (f32r(o.lacunarity), f32r(o.gain));
                f(run(vec3(g("p")), seed_of(g("seed")), o.octaves, lac, gain))
            }),
            "brick_3d" => Ok(f(pr::brick3d(vec3(g("p")), seed_of(g("seed"))))),
            "wave_3d" => pr::wave_of(&|k| p.s.fields.get(k)).map(|w| {
                let w = pr::Wave {
                    scale: f32r(w.scale),
                    phase: f32r(w.phase),
                    ..w
                };
                f(pr::wave3d(vec3(g("p")), &w))
            }),
            "color_ramp" => pr::ramp_of(p.s.fields.get("stops"), p.s.fields.get("space"))
                .map(|r| V::N(Sc::F32, L::of(&r.at(as_l(g("x"), Sc::F32, 1).v[0])))),
            "triplanar_sample" => {
                let (tex, pt, n) = (g("tex"), vec3(g("p")), vec3(g("n")));
                self.triplanar(p, regs, tex, pt, n)
            }
            "cells" => return Some(self.cells(p, regs)),
            "surface.curvature" => Ok(f(pr::harness_surface(uv).0)),
            "surface.pointiness" => Ok(f(pr::harness_surface(uv).1)),
            _ => return None,
        };
        Some(v.map_err(|e| format!("step {}: {e}", p.id)))
    }

    fn cells(&self, p: &P<'_>, regs: &mut [V]) -> Result<V, String> {
        let g = |port: &str| self.arg(regs, p, port).0;
        let name = p.name;
        let f = crate::check::seeded_fields(p.s).map_err(|e| format!("{name}: {e}"))?;
        let (jitter, metric) =
            crate::check::cell_fields(p.s).map_err(|e| format!("{name}: {e}"))?;
        let dims = match p.args.iter().find(|(q, _, _)| *q == "p") {
            Some((_, _, Ty::V(_, n))) => *n as usize,
            _ => 2,
        };
        let q = as_l(g("p"), Sc::F32, dims).v;
        let c = deep_canvas::steps::cells(
            &q[..dims],
            seed_of(g("seed")),
            f32r(jitter),
            metric,
            f.period,
        );
        let ports = [
            ("f1", V::N(Sc::F32, L::one(c.f1))),
            ("f2", V::N(Sc::F32, L::one(c.f2))),
            ("id", V::N(Sc::U32, L::one(f64::from(c.id)))),
            ("center", V::N(Sc::F32, L::of(&c.center))),
        ];
        self.ports(p, regs, ports);
        Ok(V::N(Sc::F32, L::one(c.f1)))
    }

    fn triplanar(
        &self,
        p: &P<'_>,
        regs: &mut [V],
        tex: V,
        pt: [f64; 3],
        n: [f64; 3],
    ) -> Result<V, String> {
        let img = self.image(tex)?;
        let at = |x: usize, y: usize| img.at(x as i64, y as i64);
        let size = [img.w as usize, img.h as usize];
        let (color, w) = pr::triplanar(size, pt, n, &at);
        let ports = [
            ("color", V::N(Sc::F32, L::of(&color))),
            ("weights", V::N(Sc::F32, L::of(&w))),
        ];
        self.ports(p, regs, ports);
        Ok(V::N(Sc::F32, L::of(&color)))
    }

    fn ports<const N: usize>(&self, p: &P<'_>, regs: &mut [V], ports: [(&str, V); N]) {
        for (port, v) in ports {
            if let Some(&k) = self.slots.get(&key(p.id, Some(port))) {
                if k < regs.len() {
                    regs[k] = v;
                }
            }
        }
    }
}
