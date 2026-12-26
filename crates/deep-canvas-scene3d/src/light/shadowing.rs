//! Issue #446: the light policy's shadow fields (soft, contact and local shadows).

use super::*;
use crate::scene::Scene;

/// PCSS or Castaño's filter (Light policy: soft shadows).
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Soft {
    pub pcss: bool,
    pub blocker_taps: u32,
    pub filter_taps: u32,
    /// The most a penumbra spreads, in shadow map texels.
    pub max_penumbra: f64,
}

/// Screen-space contact shadows for the key light.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Contact {
    pub length: f64,
    pub samples: u32,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct ScreenProbes {
    pub tile_px: u32,
    pub rays_per_probe: u32,
}

impl Default for ScreenProbes {
    fn default() -> ScreenProbes {
        ScreenProbes {
            tile_px: 16,
            rays_per_probe: 16,
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Rays {
    pub auto: bool,
    pub shadows: bool,
    pub reflections: bool,
    pub ao: bool,
    pub gi: bool,
    pub max_roughness: f64,
    pub ao_length: f64,
    pub screen_probes: Option<ScreenProbes>,
    pub bounces: u8,
    pub history: bool,
    pub per_sample: [u8; 4],
    pub class_allows: bool,
}

impl Default for Rays {
    fn default() -> Rays {
        Rays {
            auto: true,
            shadows: true,
            reflections: true,
            ao: true,
            gi: true,
            max_roughness: 0.6,
            ao_length: 1.0,
            screen_probes: Some(ScreenProbes::default()),
            bounces: 2,
            history: false,
            per_sample: [1; 4],
            class_allows: true,
        }
    }
}

impl Rays {
    pub fn asked(&self) -> bool {
        self.auto && self.class_allows && (self.shadows || self.ao || self.reflections || self.gi)
    }
}

/// The light policy's shadow fields (Light policy: soft shadows, local shadows).
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Shadowing {
    pub rays: Rays,
    pub soft: Option<Soft>,
    pub contact: Option<Contact>,
    pub spots: usize,
    /// Point lights and area lights with a shadow.
    pub points: usize,
    /// A spot's map's side and each cube face's, in texels.
    pub local_map: u32,
    /// `cache: static`: a map holds until its key changes.
    pub cache: bool,
    /// `per_cluster` (#1634): the fill lights a cluster shades at most.
    pub per_cluster: usize,
    /// Shadow tiles (#2034): `shadowed.local: auto` past the fixed counts, decided once per
    /// document from its declared lights. Every shaded key light with a shadow keeps one.
    pub tiles: bool,
}

/// The most spots a policy may shadow; points take four, which the budget class never raises.
pub const MOST_SPOTS: usize = 8;
pub const MOST_POINTS: usize = 4;

impl Default for Shadowing {
    /// A document that names no `light_policy`: the key sun's tent alone, as before it had one.
    fn default() -> Shadowing {
        Shadowing {
            rays: Rays::default(),
            soft: None,
            contact: None,
            spots: 0,
            points: 0,
            local_map: 512,
            cache: true,
            per_cluster: PER_CLUSTER,
            tiles: false,
        }
    }
}

impl Shadowing {
    /// A `light_policy`'s fields before it names any: PCSS and two shadowed spots.
    pub fn named() -> Shadowing {
        Shadowing {
            soft: Some(Soft {
                pcss: true,
                blocker_taps: 16,
                filter_taps: 16,
                max_penumbra: 32.0,
            }),
            spots: 2,
            ..Shadowing::default()
        }
    }
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Shadowed {
    pub kept: Vec<(usize, f64)>,
    pub dropped: Vec<String>,
}

pub fn in_view(scene: &Scene) -> (Policy, Shadowed) {
    let policy = (scene.light_cut.clone()).unwrap_or_else(|| policy(&scene.lights, &scene.camera));
    let scores = scores(&scene.lights, &scene.camera);
    let key = scene.sun.as_ref().map(|s| s.id.as_str());
    let shadowed = shadowed(&scene.lights, &policy, &scene.shadowing, &scores, key);
    (policy, shadowed)
}

pub fn shadowed(
    lights: &[Light],
    policy: &Policy,
    budget: &Shadowing,
    scores: &[f64],
    key: Option<&str>,
) -> Shadowed {
    let mut out = Shadowed::default();
    let (mut spots, mut points) = (Vec::new(), Vec::new());
    let mut cuts = [None, None];
    for &(i, weight) in &policy.shaded {
        let l = &lights[i];
        if !l.shadow {
            continue;
        }
        if budget.tiles && l.kind != LightKind::Sun {
            out.kept.push((i, 1.0));
            continue;
        }
        let (list, cap, group): (&mut Vec<usize>, usize, usize) = match l.kind {
            LightKind::Sun => {
                if key == Some(l.id.as_str()) {
                    out.kept.push((i, 1.0));
                } else {
                    out.dropped.push(l.id.clone());
                }
                continue;
            }
            LightKind::Spot => (&mut spots, budget.spots, 0),
            _ => (&mut points, budget.points, 1),
        };
        if weight >= 1.0 && list.len() < cap {
            list.push(i);
        } else {
            out.dropped.push(l.id.clone());
            cuts[group] = cuts[group].or(Some(scores[i]));
        }
    }
    for (list, cut) in [spots, points].iter().zip(cuts) {
        for &i in list {
            let share = cut.map_or(1.0, |c| ((scores[i] - c) / (c * MARGIN)).clamp(0.0, 1.0));
            if share > 0.0 {
                out.kept.push((i, share));
            } else {
                out.dropped.push(lights[i].id.clone());
            }
        }
    }
    out
}
