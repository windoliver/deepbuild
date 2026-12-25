use deep_canvas::ops::{cos, sin, sqrt, tan, TAU};

use super::estimate::Tally;
use super::track::{phase, scattered, turned, Broken, Rng, Tracker, MOST_SCATTERS};
use super::Medium;
use crate::deviation::Bvh;
use crate::geom::{add, dot, length, scale, sub, unit, V3};
use crate::light::{AlphaMode, Light, LightKind};
use crate::scene::{Camera, Scene, Solid};
use crate::shade;
use crate::sky::Sky;

const PI: f64 = 0.5 * TAU;
const ROULETTE_AFTER: u32 = 3;
const ROULETTE_UNDER: f64 = 0.2;
const CLEAR: f64 = 1e-6;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Hit {
    pub t: f64,
    pub normal: V3,
    pub albedo: V3,
    pub emission: V3,
    pub unlit: bool,
    pub receivers: u32,
}

pub trait Surfaces: Sync {
    fn nearest(&self, o: V3, d: V3) -> Option<Hit>;
    fn blocks(&self, o: V3, d: V3, reach: f64, light: Option<&Light>) -> bool;
}

struct Part {
    solid: Solid,
    albedo: V3,
    unlit: bool,
}

pub struct Drawn {
    tree: Bvh,
    owner: Vec<u32>,
    parts: Vec<Part>,
}

fn decoded(v: u8) -> f64 {
    deep_canvas::color::srgb_decode(f64::from(v) / 255.0)
}

impl Drawn {
    pub fn of(scene: &Scene) -> Drawn {
        let (mut tris, mut owner, mut parts) = (Vec::new(), Vec::new(), Vec::new());
        for solid in scene.layers.iter().flat_map(|l| &l.solids) {
            let glass = solid.material.as_ref().is_some_and(|m| {
                matches!(m.alpha_mode, AlphaMode::Blend | AlphaMode::Mask) && solid.alpha < 1.0
            });
            if glass {
                continue;
            }
            let own = shade::triangles(solid);
            owner.extend(std::iter::repeat_n(parts.len() as u32, own.len()));
            tris.extend(own);
            parts.push(Part {
                albedo: match &solid.material {
                    Some(m) => std::array::from_fn(|k| m.base[k] * (1.0 - m.metallic)),
                    None => solid.color.map(decoded),
                },
                unlit: solid.material.as_ref().is_some_and(|m| m.unlit),
                solid: solid.clone(),
            });
        }
        Drawn {
            tree: Bvh::new(tris),
            owner,
            parts,
        }
    }

    fn part(&self, triangle: usize) -> &Part {
        &self.parts[self.owner[triangle] as usize]
    }
}

impl Surfaces for Drawn {
    fn nearest(&self, o: V3, d: V3) -> Option<Hit> {
        let (t, triangle) = self
            .tree
            .first(o, d, f64::INFINITY, |k| !self.part(k).solid.cast_only)?;
        let part = self.part(triangle);
        let normal = self.tree.normal(triangle);
        Some(Hit {
            t,
            normal: if dot(normal, d) > 0.0 {
                scale(normal, -1.0)
            } else {
                normal
            },
            albedo: part.albedo,
            emission: part.solid.emission,
            unlit: part.unlit,
            receivers: part.solid.receiver_sets,
        })
    }

    fn blocks(&self, o: V3, d: V3, reach: f64, light: Option<&Light>) -> bool {
        self.tree
            .first(o, d, reach, |k| {
                let solid = &self.part(k).solid;
                light.map_or(solid.cast_shadow, |l| shade::casts(l, solid))
            })
            .is_some()
    }
}

struct Arriving {
    toward: V3,
    distance: f64,
    light: V3,
}

fn cone_about(axis: V3, least: f64, rng: &mut Rng) -> V3 {
    let z = 1.0 - rng.unit() * (1.0 - least);
    turned(axis, z, TAU * rng.unit())
}

fn arriving(light: &Light, toward_sun: V3, p: V3, rng: &mut Rng) -> Option<Arriving> {
    let e = scale(light.color, light.intensity);
    match light.kind {
        LightKind::Sun => {
            let spread = tan(light.angle.to_radians() * 0.5);
            let toward = match spread > 0.0 {
                true => cone_about(toward_sun, 1.0 / sqrt(1.0 + spread * spread), rng),
                false => toward_sun,
            };
            Some(Arriving {
                toward,
                distance: f64::INFINITY,
                light: e,
            })
        }
        LightKind::Area => {
            let a = light.area.unwrap_or(crate::light::Area {
                right: light.axes[0],
                up: light.axes[1],
                disk: false,
            });
            let (x, y) = match a.disk {
                true => {
                    let (r, turn) = (sqrt(rng.unit()), TAU * rng.unit());
                    (r * cos(turn), r * sin(turn))
                }
                false => (2.0 * rng.unit() - 1.0, 2.0 * rng.unit() - 1.0),
            };
            let q = add(light.pos, add(scale(a.right, x), scale(a.up, y)));
            let to = sub(q, p);
            let distance = length(to).max(1e-5);
            let toward = scale(to, 1.0 / distance);
            let facing = -dot(light.dir, toward);
            (facing > 0.0).then(|| Arriving {
                toward,
                distance,
                light: scale(e, 4.0 * facing / (distance * distance)),
            })
        }
        LightKind::Point | LightKind::Spot => {
            let to = sub(light.pos, p);
            let d2 = dot(to, to).max(1e-10);
            let centre = scale(to, 1.0 / sqrt(d2));
            let fade = match light.range.is_finite() && light.range > 0.0 {
                true => {
                    let q = d2 / (light.range * light.range);
                    (1.0 - q * q).clamp(0.0, 1.0)
                }
                false => 1.0,
            };
            let inside = match light.kind == LightKind::Spot {
                true => {
                    let [outer, inner] = light.cone;
                    ((-dot(centre, light.dir) - outer) / (inner - outer).max(1e-4)).clamp(0.0, 1.0)
                }
                false => 1.0,
            };
            let held = scale(e, fade * fade * inside * inside);
            let r2 = light.radius * light.radius;
            if light.radius <= 0.0 || d2 <= r2 * 1.0001 {
                return Some(Arriving {
                    toward: centre,
                    distance: sqrt(d2),
                    light: scale(held, 1.0 / d2.max(r2)),
                });
            }
            let least = sqrt(1.0 - r2 / d2);
            let toward = cone_about(centre, least, rng);
            let b = dot(to, toward);
            Some(Arriving {
                toward,
                distance: b - sqrt((b * b - d2 + r2).max(0.0)),
                light: scale(held, 2.0 * (1.0 - least) / r2),
            })
        }
    }
}

fn ambient(sky: &Sky, d: V3) -> V3 {
    let t = 0.5 * d[1] + 0.5;
    std::array::from_fn(|k| sky.ambient[1][k] + (sky.ambient[0][k] - sky.ambient[1][k]) * t)
}

fn backdrop(sky: &Sky, d: V3) -> V3 {
    let t = sqrt(d[1].max(0.0));
    std::array::from_fn(|k| (sky.low[k] + (sky.top[k] - sky.low[k]) * t) * sky.background_intensity)
}

fn times(a: V3, b: V3) -> V3 {
    std::array::from_fn(|k| a[k] * b[k])
}

fn clear_of(p: V3, normal: V3) -> V3 {
    let size = p.iter().fold(1.0, |m: f64, v| m.max(v.abs()));
    add(p, scale(normal, CLEAR * size))
}

pub struct Stage<'a> {
    pub scene: &'a Scene,
    pub surfaces: &'a dyn Surfaces,
    pub media: &'a [Medium],
    pub scatters: Option<u32>,
}

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Pixel {
    pub light: V3,
    pub error: V3,
    pub cover: f64,
    pub cover_error: f64,
}

impl Stage<'_> {
    fn toward_sun(&self, light: &Light) -> V3 {
        match &self.scene.sun {
            Some(s) => s.toward,
            None => scale(light.dir, -1.0),
        }
    }

    fn direct(
        &self,
        p: V3,
        receivers: u32,
        share: impl Fn(V3) -> f64,
        tracker: &Tracker<'_>,
        rng: &mut Rng,
    ) -> Result<V3, Broken> {
        let mut sum = [0.0; 3];
        for light in &self.scene.lights {
            if light.receiver_bit != 0 && light.receiver_bit & receivers == 0 {
                continue;
            }
            let Some(a) = arriving(light, self.toward_sun(light), p, rng) else {
                continue;
            };
            let share = share(a.toward);
            if share <= 0.0 || a.light == [0.0; 3] {
                continue;
            }
            if self
                .surfaces
                .blocks(p, a.toward, a.distance * 0.9999, Some(light))
            {
                continue;
            }
            let through = tracker.transmittance(p, a.toward, a.distance, rng)?;
            sum = add(sum, scale(times(a.light, through), share));
        }
        Ok(sum)
    }

    fn past(&self, light: V3, weight: V3) -> (V3, f64) {
        let least = weight[0].min(weight[1]).min(weight[2]);
        let tint = weight.map(|w| w - least);
        let ground = self.scene.ground.map(decoded);
        (add(light, times(tint, ground)), 1.0 - least)
    }

    fn path(
        &self,
        o: V3,
        d: V3,
        tracker: &Tracker<'_>,
        rng: &mut Rng,
    ) -> Result<(V3, f64), Broken> {
        let (mut o, mut d, mut weight, mut light) = (o, d, [1.0; 3], [0.0; 3]);
        let mut scatters = 0u32;
        loop {
            let hit = self.surfaces.nearest(o, d);
            let reach = hit.map_or(f64::INFINITY, |h| h.t);
            let flight = tracker.collide(o, d, reach, rng)?;
            weight = times(weight, flight.weight);
            let spent = self.scatters.is_some_and(|most| scatters >= most);
            if let Some(c) = &flight.hit {
                if spent {
                    break;
                }
                let medium = &self.media[c.medium];
                light = add(light, times(weight, medium.emission));
                weight = times(weight, medium.albedo());
                o = add(o, scale(d, c.t));
                let g = medium.g;
                let seen = self.direct(o, u32::MAX, |l| phase(g, dot(d, l)), tracker, rng)?;
                light = add(light, times(weight, seen));
                d = scattered(g, d, rng);
            } else if let Some(h) = hit {
                light = add(light, times(weight, h.emission));
                if h.unlit {
                    light = add(light, times(weight, h.albedo));
                    break;
                }
                if spent {
                    break;
                }
                weight = times(weight, h.albedo);
                o = clear_of(add(o, scale(d, h.t)), h.normal);
                let facing = |l| dot(h.normal, l).max(0.0) / PI;
                let seen = self.direct(o, h.receivers, facing, tracker, rng)?;
                light = add(light, times(weight, seen));
                d = turned(h.normal, sqrt(rng.unit()), TAU * rng.unit());
            } else {
                let Some(sky) = &self.scene.sky else {
                    if scatters == 0 {
                        return Ok(self.past(light, weight));
                    }
                    break;
                };
                if scatters > 0 {
                    light = add(light, times(weight, ambient(sky, d)));
                } else if sky.draws_background() {
                    light = add(light, times(weight, backdrop(sky, d)));
                } else {
                    return Ok(self.past(light, weight));
                }
                break;
            }
            scatters += 1;
            if scatters == MOST_SCATTERS {
                let through = flight.hit.map(|c| self.media[c.medium].item.clone());
                return Err(Broken::Unfinished {
                    item: through.unwrap_or_default(),
                });
            }
            let left = weight[0].max(weight[1]).max(weight[2]);
            if left <= 0.0 {
                break;
            }
            if scatters >= ROULETTE_AFTER {
                let survives = (left / ROULETTE_UNDER).min(1.0);
                if rng.unit() >= survives {
                    break;
                }
                weight = scale(weight, 1.0 / survives);
            }
        }
        Ok((light, 1.0))
    }

    fn eye_ray(camera: &Camera, size: [u32; 2], at: [f64; 2]) -> (V3, V3) {
        let [x, y] = [0, 1].map(|k| at[k] / f64::from(size[k].max(1)) * camera.size[k]);
        let far = camera.unproject(x, y, 1.0);
        match camera.perspective {
            true => (camera.eye, unit(sub(far, camera.eye))),
            false => (camera.unproject(x, y, camera.near), camera.forward),
        }
    }

    pub fn pixel(
        &self,
        size: [u32; 2],
        at: [u32; 2],
        samples: u32,
        seed: u64,
    ) -> Result<Pixel, Broken> {
        let tracker = Tracker {
            media: self.media,
            majorant_share: 1.0,
        };
        let place = u64::from(at[1]) * u64::from(size[0]) + u64::from(at[0]);
        let (mut light, mut cover) = (Tally::default(), Tally::default());
        for k in 0..samples {
            let mut rng = Rng::new(seed, place * u64::from(samples) + u64::from(k));
            let on = [0, 1].map(|k| f64::from(at[k]) + rng.unit());
            let (o, d) = Self::eye_ray(&self.scene.camera, size, on);
            let (l, covered) = self.path(o, d, &tracker, &mut rng)?;
            light.add(l);
            cover.add([covered; 3]);
        }
        Ok(Pixel {
            light: light.mean(),
            error: light.error(),
            cover: cover.mean()[0],
            cover_error: cover.error()[0],
        })
    }
}
