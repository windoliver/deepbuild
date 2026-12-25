//! `sky@1` (#422; canvas primitives: Sky `sky@1`, its environment and its height fog): the
//! scene's background gradient, fog, stars and moon, and the environment that lights and
//! reflects, as one document's first sky reads at t.

use serde_json::Value;

use crate::look::Look3;
use crate::scene::{num, Refused};

type Vec3 = [f64; 3];

/// What fog mixes a surface toward.
#[derive(Clone, Debug, PartialEq)]
pub enum Fog {
    Color(Vec3),
    /// What the background shows along the pixel's view ray.
    Background,
}

/// What lights and reflects.
#[derive(Clone, Debug, PartialEq)]
pub enum Source {
    /// The document's own sky.
    Sky,
    /// The shipped neutral room.
    Studio,
    /// An equirectangular HDR, by its hash, with its bytes when the store holds them.
    Asset(String, Option<std::sync::Arc<Vec<u8>>>),
}

#[derive(Clone, Debug, PartialEq)]
pub struct Environment {
    pub from: Source,
    pub intensity: f64,
    /// Degrees about +Y.
    pub rotation: f64,
    /// The prefiltered cube's face, in px.
    pub size: u32,
    /// A second HDR and how far toward it, 0..1.
    pub mix: Option<(Source, f64)>,
    pub sun_from: Option<SunFrom>,
    pub moving: bool,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct SunFrom {
    pub threshold: f64,
    pub angle: f64,
}

/// What draws behind the scene.
#[derive(Clone, Debug, PartialEq)]
pub enum Background {
    Auto,
    Sky,
    Environment,
    /// An equirectangular video by its hash, and its `frames` as an image's video frames take
    /// them: the host draws its frame at t (#503).
    Video {
        asset: String,
        frames: Value,
    },
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Curve {
    Exp,
    Exp2,
    /// Clear up to `near` and full at `far`, in m from the eye (#1992).
    Linear {
        near: f64,
        far: f64,
    },
}

#[derive(Clone, Debug, PartialEq)]
pub struct Sky {
    pub id: String,
    /// The gradient's radiance above and at the horizon, linear RGB, exposed so the look shows
    /// the colors given.
    pub top: Vec3,
    pub low: Vec3,
    /// The ambient light from above and below, linear RGB (#418).
    pub ambient: [Vec3; 2],
    pub fog: Fog,
    /// 1/m; 0 is off.
    pub fog_density: f64,
    pub fog_curve: Curve,
    /// Mist below `top` (m) at `density` (1/m), added to the distance fog.
    pub fog_height: Option<(f64, f64)>,
    pub stars: f64,
    /// Azimuth, elevation and radius, in degrees.
    pub moon: Option<Vec3>,
    /// The light whose direction the sky follows.
    pub sun: Option<String>,
    pub environment: Option<Environment>,
    pub background: Background,
    /// What the background draws, as a scale; nothing it lights reads it (#1992).
    pub background_intensity: f64,
    /// The roughness whose prefiltered mip the background shows.
    pub background_blur: f64,
    /// The ground an HDR background lies on: the photo camera's height and the floor's reach.
    pub background_ground: Option<(f64, f64)>,
    /// Whether the sky names a background field of its own (`top`, `low`, `stars`, `moon`).
    pub painted: bool,
    pub atmosphere: Option<crate::atmosphere::Atmosphere>,
    pub air_sun: Option<AirSun>,
    pub shafts: Option<Shafts>,
    pub froxels: Option<crate::volume::Froxels>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Shafts {
    pub lights: Option<Vec<String>>,
    pub steps: u32,
    pub full: bool,
    pub phase: f64,
}

fn shafts(v: &Value, bad: &dyn Fn(&str) -> Refused) -> Result<Option<Shafts>, Refused> {
    if v.is_null() || v.as_str() == Some("none") {
        return Ok(None);
    }
    if !v.is_object() {
        return Err(bad("shafts"));
    }
    let lights = match v.get("lights") {
        None => None,
        Some(Value::String(s)) if s == "key" => None,
        Some(Value::Array(a)) => Some(
            a.iter()
                .map(|x| x.as_str().map(str::to_string))
                .collect::<Option<Vec<_>>>()
                .ok_or_else(|| bad("shafts/lights"))?,
        ),
        Some(_) => return Err(bad("shafts/lights")),
    };
    let steps = match v.get("steps") {
        None => 24,
        Some(x) => x
            .as_u64()
            .filter(|n| (1..=255).contains(n))
            .ok_or_else(|| bad("shafts/steps"))? as u32,
    };
    let full = match v.get("resolution") {
        None => false,
        Some(Value::String(s)) if s == "half" => false,
        Some(Value::String(s)) if s == "full" => true,
        _ => return Err(bad("shafts/resolution")),
    };
    let phase = match v.get("phase") {
        None => 0.3,
        Some(x) => num(Some(x))
            .filter(|g| (-0.99..=0.99).contains(g))
            .ok_or_else(|| bad("shafts/phase"))?,
    };
    Ok(Some(Shafts {
        lights,
        steps,
        full,
        phase,
    }))
}

#[derive(Clone, Debug, PartialEq)]
pub struct AirSun {
    pub id: String,
    pub toward: Vec3,
    pub light: Vec3,
    pub tint: Vec3,
    pub angle: f64,
    pub height: f64,
}

impl Sky {
    /// Whether the sky draws a background behind the scene (#1162): any but `auto`; `auto` with
    /// an environment or a background field of its own. A sky that only sets the ambient light
    /// leaves the look's ground behind the scene.
    pub fn draws_background(&self) -> bool {
        match self.background {
            Background::Auto => self.painted || self.environment.is_some(),
            _ => true,
        }
    }

    /// Whether the background shows the environment rather than the sky's own fields.
    pub fn shows_environment(&self) -> bool {
        if self.atmosphere.is_some() {
            return true;
        }
        match (&self.background, &self.environment) {
            (Background::Environment, Some(_)) => true,
            (Background::Auto, Some(e)) => matches!(e.from, Source::Asset(..)),
            _ => false,
        }
    }
}

fn srgb_decode(c: f64) -> f64 {
    deep_canvas::color::srgb_decode(c)
}

/// A color: linear RGB numbers, `#rrggbb` (sRGB), or a look role.
fn color(v: &Value, look: &Look3) -> Option<Vec3> {
    match v {
        Value::Array(a) if a.len() == 3 || a.len() == 4 => {
            let mut out = [0.0; 3];
            for (o, x) in out.iter_mut().zip(a) {
                *o = num(Some(x)).filter(|x| *x >= 0.0)?;
            }
            Some(out)
        }
        Value::String(s) => {
            let rgb = if let Some(h) = s.strip_prefix('#') {
                if h.len() != 6 || !h.chars().all(|c| c.is_ascii_hexdigit()) {
                    return None;
                }
                let b = |i: usize| u8::from_str_radix(&h[i..i + 2], 16).ok();
                [b(0)?, b(2)?, b(4)?]
            } else {
                *look.roles.get(s.as_str())?
            };
            Some(rgb.map(|c| srgb_decode(f64::from(c) / 255.0)))
        }
        _ => None,
    }
}

fn is_sha(s: &str) -> bool {
    s.len() == 64 && s.chars().all(|c| c.is_ascii_hexdigit())
}

/// The sky `id` with `params`, read through `assets` for its HDRs; `exposure` is the look's
/// scale, which the sky's own `exposure` (EV100) replaces when set, so the background shows its
/// colors under it.
pub fn parse(
    id: &str,
    params: &Value,
    look: &Look3,
    assets: Option<crate::scene::Assets<'_>>,
    planted: Option<&str>,
) -> Result<Sky, Refused> {
    let path = format!("items/{id}/params");
    let bad = |k: &str| Refused {
        code: "out_of_range",
        path: format!("{path}/{k}"),
    };
    let col = |k: &str, default: Vec3| -> Result<Vec3, Refused> {
        match params.get(k) {
            None => Ok(default),
            Some(v) => color(v, look).ok_or_else(|| bad(k)),
        }
    };
    let f = |k: &str, default: f64| -> Result<f64, Refused> {
        match params.get(k) {
            None => Ok(default),
            Some(v) => num(Some(v)).ok_or_else(|| bad(k)),
        }
    };
    let scale = match params.get("exposure") {
        None => look.exposure,
        Some(v) => {
            let ev = num(Some(v)).ok_or_else(|| bad("exposure"))?;
            1.0 / (1.2 * deep_canvas::ops::pow(2.0, ev))
        }
    }
    .max(1e-12);
    let shown = |c: Vec3| c.map(|v| v / scale);
    let atmosphere =
        crate::atmosphere::parse(params, &path, planted == Some(crate::atmosphere::PLANTED))?;
    let top = if atmosphere.is_some() {
        [0.0; 3]
    } else {
        shown(col("top", [0.0; 3])?)
    };
    let low = if atmosphere.is_some() {
        [0.0; 3]
    } else {
        shown(col("low", [0.0; 3])?)
    };
    let ambient = [col("ambient_top", [0.0; 3])?, col("ambient_low", [0.0; 3])?];
    let fog = match params.get("fog") {
        None => Fog::Color([0.0; 3]),
        Some(Value::String(s)) if s == "background" => Fog::Background,
        Some(v) => Fog::Color(shown(color(v, look).ok_or_else(|| bad("fog"))?)),
    };
    let fog_density = f("fog_density", 0.0)?;
    if fog_density < 0.0 {
        return Err(bad("fog_density"));
    }
    let fog_curve = match params.get("fog_curve") {
        None | Some(Value::Null) => Curve::Exp2,
        Some(Value::String(s)) if s == "exp2" => Curve::Exp2,
        Some(Value::String(s)) if s == "exp" => Curve::Exp,
        // `{"linear": {"near": m, "far": m}}`, as other variants with fields; near ≥ far is
        // refused naming the sky's curve (#1992).
        Some(v) => match (
            num(v.pointer("/linear/near")),
            num(v.pointer("/linear/far")),
        ) {
            (Some(near), Some(far)) if near < far => Curve::Linear { near, far },
            _ => return Err(bad("fog_curve")),
        },
    };
    let fog_height = match params.get("fog_height") {
        None | Some(Value::Null) => None,
        Some(h) => {
            let top = num(h.get("top")).ok_or_else(|| bad("fog_height/top"))?;
            let density = match h.get("density") {
                None => 0.0,
                Some(v) => num(Some(v))
                    .filter(|d| *d >= 0.0)
                    .ok_or_else(|| bad("fog_height/density"))?,
            };
            (density > 0.0).then_some((top, density))
        }
    };
    let stars = f("stars", 0.0)?;
    if !(0.0..=1.0).contains(&stars) {
        return Err(bad("stars"));
    }
    let moon = match params.get("moon") {
        None | Some(Value::Null) => None,
        Some(m) => Some([
            num(m.get("azimuth")).ok_or_else(|| bad("moon/azimuth"))?,
            num(m.get("elevation")).ok_or_else(|| bad("moon/elevation"))?,
            num(m.get("radius")).ok_or_else(|| bad("moon/radius"))?,
        ]),
    };
    let sun = params
        .get("sun")
        .and_then(Value::as_str)
        .map(str::to_string);
    let source = |v: &Value, k: &str| -> Result<Source, Refused> {
        match v.as_str() {
            Some("sky") => Ok(Source::Sky),
            Some("studio") => Ok(Source::Studio),
            // Never a URL: an HDR comes by its hash from the document's assets; with them, one
            // that isn't there is missing, never a black environment (#1729).
            Some(s) if is_sha(s) => match (assets, assets.and_then(|a| a(s))) {
                (Some(_), None) => Err(Refused {
                    code: "asset_missing",
                    path: format!("{path}/{k}"),
                }),
                (_, bytes) => Ok(Source::Asset(s.to_string(), bytes.map(std::sync::Arc::new))),
            },
            _ => Err(bad(k)),
        }
    };
    let environment = match params.get("environment") {
        None | Some(Value::Null) => None,
        Some(e) => {
            let from = source(e.get("from").unwrap_or(&Value::Null), "environment/from")?;
            let intensity = match e.get("intensity") {
                None => 1.0,
                Some(v) => num(Some(v))
                    .filter(|x| *x >= 0.0)
                    .ok_or_else(|| bad("environment/intensity"))?,
            };
            let rotation = match e.get("rotation") {
                None => 0.0,
                Some(v) => num(Some(v)).ok_or_else(|| bad("environment/rotation"))?,
            };
            let size = match e.get("size") {
                None => 256,
                Some(v) => v
                    .as_u64()
                    .filter(|s| (8..=2048).contains(s) && s.is_power_of_two())
                    .ok_or_else(|| bad("environment/size"))? as u32,
            };
            let mix = match e.get("mix") {
                None | Some(Value::Null) => None,
                Some(m) => {
                    let to = source(m.get("to").unwrap_or(&Value::Null), "environment/mix/to")?;
                    if !matches!(to, Source::Asset(..)) {
                        return Err(bad("environment/mix/to"));
                    }
                    let by = match m.get("by") {
                        None => 0.0,
                        Some(v) => num(Some(v))
                            .filter(|b| (0.0..=1.0).contains(b))
                            .ok_or_else(|| bad("environment/mix/by"))?,
                    };
                    Some((to, by))
                }
            };
            let sun_from = match e.get("sun_from") {
                None | Some(Value::Null) => None,
                Some(Value::String(s)) if s == "none" => None,
                Some(v) => {
                    let threshold = match v.get("threshold") {
                        None => 10.0,
                        Some(x) => num(Some(x))
                            .filter(|t| *t > 0.0)
                            .ok_or_else(|| bad("environment/sun_from/threshold"))?,
                    };
                    let angle = match v.get("angle") {
                        None => 0.53,
                        Some(x) => num(Some(x))
                            .filter(|a| *a > 0.0 && *a < 90.0)
                            .ok_or_else(|| bad("environment/sun_from/angle"))?,
                    };
                    if !matches!(from, Source::Asset(..)) || mix.is_some() {
                        return Err(bad("environment/sun_from"));
                    }
                    Some(SunFrom { threshold, angle })
                }
            };
            Some(Environment {
                from,
                intensity,
                rotation,
                size,
                mix,
                sun_from,
                moving: false,
            })
        }
    };
    let background = match params.get("background") {
        None => Background::Auto,
        Some(Value::String(s)) => match s.as_str() {
            "auto" => Background::Auto,
            "sky" => Background::Sky,
            "environment" => Background::Environment,
            _ => return Err(bad("background")),
        },
        Some(v) => match v.pointer("/video/asset").and_then(Value::as_str) {
            Some(sha) if is_sha(sha) => Background::Video {
                asset: sha.to_string(),
                frames: v.pointer("/video/frames").cloned().unwrap_or_default(),
            },
            _ => return Err(bad("background")),
        },
    };
    let background_intensity = f("background_intensity", 1.0)?;
    if background_intensity < 0.0 {
        return Err(bad("background_intensity"));
    }
    let background_blur = f("background_blur", 0.0)?;
    if !(0.0..=1.0).contains(&background_blur) {
        return Err(bad("background_blur"));
    }
    let background_ground = match params.get("background_ground") {
        None | Some(Value::Null) => None,
        Some(Value::String(s)) if s == "none" => None,
        Some(g) => {
            let h = num(g.get("height")).ok_or_else(|| bad("background_ground/height"))?;
            let r = num(g.get("radius"))
                .filter(|r| *r > h)
                .ok_or_else(|| bad("background_ground/radius"))?;
            Some((h, r))
        }
    };
    let sky = Sky {
        id: id.to_string(),
        top,
        low,
        ambient,
        fog,
        fog_density,
        fog_curve,
        fog_height,
        stars,
        moon,
        sun,
        environment,
        background,
        background_intensity,
        background_blur,
        background_ground,
        painted: atmosphere.is_some()
            || stars > 0.0
            || ["top", "low", "moon"]
                .iter()
                .any(|k| params.get(*k).is_some_and(|v| !v.is_null())),
        atmosphere,
        air_sun: None,
        shafts: match params.get("shafts") {
            None => None,
            Some(v) => shafts(v, &bad)?,
        },
        froxels: crate::volume::froxels(params.get("froxels"), &path)?,
    };
    // A video's frames can't be blurred or laid on a ground, and a ground needs a background
    // that shows the environment; each refused naming its field.
    if matches!(sky.background, Background::Video { .. }) && sky.background_blur > 0.0 {
        return Err(bad("background_blur"));
    }
    if sky.background_ground.is_some() && !sky.shows_environment() {
        return Err(bad("background_ground"));
    }
    // The froxel grid (#175) scatters light rather than mixing in a color, so it can't take
    // background fog (#426): refused naming the sky's fog.
    if sky.fog == Fog::Background
        && sky.froxels.is_some()
        && planted != Some(crate::volume::PLANTED_BACKGROUND_FOG)
    {
        return Err(bad("fog"));
    }
    if matches!(sky.background, Background::Environment) && sky.environment.is_none() {
        return Err(bad("background"));
    }
    // A 360° video behind the scene takes its frames as `image@1`'s video frames do, which only
    // a host with the document's assets decodes (#503): without them it's refused naming the
    // field, never drawn as an empty sky.
    if matches!(sky.background, Background::Video { .. }) && assets.is_none() {
        return Err(Refused {
            code: "unsupported",
            path: format!("{path}/background"),
        });
    }
    Ok(sky)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    const SHA: &str = "ab12ab12ab12ab12ab12ab12ab12ab12ab12ab12ab12ab12ab12ab12ab12ab12";

    fn video(extra: Value) -> Value {
        let mut p = json!({"environment": {"from": "studio"},
            "background": {"video": {"asset": SHA, "frames": {"start": 0}}}});
        p.as_object_mut()
            .unwrap()
            .extend(extra.as_object().unwrap().clone());
        p
    }

    /// #503: with the document's assets a video background parses with its frames, its blur and
    /// ground are still refused naming each field, and without assets it's refused as before.
    #[test]
    fn a_video_background_draws_where_assets_are_and_never_blurs() {
        let look = Look3::from_roles(Default::default());
        let none = |_: &str| -> Option<Vec<u8>> { None };
        let assets: crate::scene::Assets<'_> = &none;
        let sky = parse("sky", &video(json!({})), &look, Some(assets), None).unwrap();
        assert_eq!(
            sky.background,
            Background::Video {
                asset: SHA.into(),
                frames: json!({"start": 0})
            }
        );
        let refused = |extra: Value, a| parse("sky", &video(extra), &look, a, None).unwrap_err();
        let blur = refused(json!({"background_blur": 0.5}), Some(assets));
        assert_eq!(
            (blur.code, blur.path.as_str()),
            ("out_of_range", "items/sky/params/background_blur")
        );
        let ground = refused(
            json!({"background_ground": {"height": 1, "radius": 5}}),
            Some(assets),
        );
        assert_eq!(ground.path, "items/sky/params/background_ground");
        let bare = refused(json!({}), None);
        assert_eq!(
            (bare.code, bare.path.as_str()),
            ("unsupported", "items/sky/params/background")
        );
    }

    fn read(params: &Value) -> Sky {
        let look = Look3::from_roles([("ink".to_string(), [0; 3])].into());
        parse("sky", params, &look, None, None).unwrap()
    }

    fn declared() -> Vec<crate::spec::P> {
        crate::spec::of("sky@1").unwrap().params
    }

    #[test]
    fn a_sky_declares_every_field_its_air_and_shafts_are_read_from() {
        let mut wrong = Vec::new();
        for (field, value) in [
            ("atmosphere", json!("physical")),
            (
                "planet",
                json!({"ground_radius": "3390 km", "ground_albedo": [0.2, 0.1, 0.1]}),
            ),
            ("top", json!(80_000)),
            (
                "rayleigh",
                json!({"scattering": [1e-6, 2e-6, 4e-6], "scale_height": 4_000}),
            ),
            (
                "mie",
                json!({"scattering": 2e-6, "absorption": 0, "g": 0.5, "scale_height": 900}),
            ),
            (
                "ozone",
                json!({"absorption": [0, 1e-6, 0], "center": 20_000, "width": "20 km"}),
            ),
            ("multi_scattering", json!(0)),
            ("aerial_perspective", json!({"scale": 2, "start": 100})),
            ("sun_disk", json!(false)),
            (
                "shafts",
                json!({"lights": ["sun"], "steps": 12, "resolution": "full", "phase": 0.6}),
            ),
        ] {
            let plain = match field {
                "atmosphere" => json!({}),
                _ => json!({"atmosphere": "physical"}),
            };
            let mut set = plain.clone();
            set[field] = value.clone();
            if read(&set) == read(&plain) {
                wrong.push(format!("{field}: its reader ignores {value}"));
            }
            match declared().iter().find(|p| p.name == field) {
                None => wrong.push(format!("{field}: not declared")),
                Some(p) => {
                    let form = deep_canvas::form::parse(p.declared()).unwrap();
                    if let Some(got) = form.miss(&value) {
                        wrong.push(format!("{field}: {} doesn't take {got}", p.declared()));
                    }
                }
            }
        }
        assert!(wrong.is_empty(), "{}", wrong.join("\n"));
    }

    #[test]
    fn a_sky_reads_the_same_with_a_field_at_its_declared_default_or_left_out() {
        let mut differ = Vec::new();
        for plain in [json!({}), json!({"atmosphere": "physical"})] {
            for param in declared() {
                if param.default.is_null() || plain.get(param.name).is_some() {
                    continue;
                }
                let mut written = plain.clone();
                written[param.name] = param.default.clone();
                if read(&written) != read(&plain) {
                    differ.push(format!("{} {} on {plain}", param.name, param.default));
                }
            }
        }
        assert!(differ.is_empty(), "{}", differ.join("\n"));
    }
}
