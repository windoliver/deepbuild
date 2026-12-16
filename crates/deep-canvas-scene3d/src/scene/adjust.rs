use super::*;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Adjust3 {
    pub opacity: f64,
    pub exposure: f64,
    pub contrast: f64,
    pub gamma: f64,
    pub hue: f64,
    pub saturation: f64,
    pub brightness: f64,
    pub tint: Option<[f64; 3]>,
    pub invert: bool,
}

impl Adjust3 {
    pub fn colors(&self) -> bool {
        self.exposure != 0.0
            || self.contrast != 1.0
            || self.gamma != 1.0
            || self.hue != 0.0
            || self.saturation != 1.0
            || self.brightness != 1.0
            || self.tint.is_some()
            || self.invert
    }
}

pub(super) fn groups_opacity(items: &Items<'_>, id: &str) -> f64 {
    let mut out = 1.0;
    let mut at = items
        .get(id)
        .and_then(|i| i.get("parent"))
        .and_then(Value::as_str);
    for _ in 0..64 {
        let Some(group) = at.and_then(|p| items.get(p)) else {
            break;
        };
        if group.get("kind").and_then(Value::as_str) == Some("group@1") {
            out *= num(group.pointer("/params/opacity")).map_or(1.0, |o| o.clamp(0.0, 1.0));
        }
        at = group.get("parent").and_then(Value::as_str);
    }
    out
}

pub(super) fn faded3(look: &Look3, items: &Items<'_>, id: &str) -> Option<Adjust3> {
    let own = items.get(id).and_then(|i| adjust3(look, i));
    let groups = groups_opacity(items, id);
    if groups >= 1.0 {
        return own;
    }
    let mut a = own.unwrap_or(Adjust3 {
        opacity: 1.0,
        exposure: 0.0,
        contrast: 1.0,
        gamma: 1.0,
        hue: 0.0,
        saturation: 1.0,
        brightness: 1.0,
        tint: None,
        invert: false,
    });
    a.opacity *= groups;
    Some(a)
}

fn adjust3(look: &Look3, item: &Value) -> Option<Adjust3> {
    let m = item.get("adjust")?.as_object()?;
    let n = |k: &str, d: f64| num(m.get(k)).unwrap_or(d);
    let a = Adjust3 {
        opacity: n("opacity", 1.0).clamp(0.0, 1.0),
        tint: m
            .get("tint")
            .and_then(|t| t.as_str().or_else(|| t.get("role").and_then(Value::as_str)))
            .and_then(|r| look.role(r))
            .map(|c| c.map(|v| deep_canvas::color::srgb_decode(f64::from(v) / 255.0))),
        hue: n("hue", 0.0),
        saturation: n("saturation", 1.0),
        brightness: n("brightness", 1.0),
        contrast: n("contrast", 1.0),
        exposure: n("exposure", 0.0),
        gamma: n("gamma", 1.0),
        invert: m.get("invert") == Some(&Value::Bool(true)),
    };
    (a.colors() || a.opacity < 1.0).then_some(a)
}

pub(super) fn fade_lines(look: &Look3, items: &Items<'_>, layers: &mut [Layer3]) {
    for l in layers {
        let opacity = |id: &str| {
            let owner = id.split('#').next().unwrap_or(id);
            faded3(look, items, owner).map_or(1.0, |a| a.opacity)
        };
        l.lines.retain(|line| opacity(&line.id) > 0.0);
        for line in &l.lines {
            let o = opacity(&line.id);
            if o < 1.0 {
                let faded = l.fades.get(&line.id).copied().unwrap_or(1.0) * o;
                l.fades.insert(line.id.clone(), faded);
            }
        }
    }
}
