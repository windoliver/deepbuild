use std::collections::{BTreeMap, BTreeSet};

use super::bindings::inputs_struct;
use super::procedural::{FEATURE3, PROCEDURAL};
use super::words::{declared, locals, rename, replaced, words};
use super::{
    cast, ident, input_ident, mat_output_ty, prologue, uses_noise, writer, Options, BIND_STUBS,
    CELLS, COLOR, FRAME, HASH, HOMOGRAPHY, MAT_GEOM, MAT_OUT, MAT_OUTPUTS, NOISE, RENAMES,
    SAMPLE3D, W,
};
use crate::check::{covering, derives, drawing, implicit_derivative, Checked};
use crate::graph::{Sc, Step, Ty};

const LANES: [&str; 2] = ["X", "Y"];

pub(super) struct Lanes {
    steps: BTreeSet<String>,
    moving: BTreeSet<String>,
}

impl Lanes {
    fn lane(&self, text: &str, lane: &str) -> String {
        replaced(text, |w, member| {
            (!member && self.moving.contains(w)).then(|| format!("{w}{lane}"))
        })
    }
}

impl W<'_> {
    pub(super) fn step(&mut self, id: &str, s: &Step) {
        let in_lanes_itself = s.body.as_ref().is_some_and(|b| b.stop_if.is_none());
        if in_lanes_itself || self.lanes.is_none() {
            self.written(id, s);
            return;
        }
        let lanes = self.lanes.take();
        let from = match &lanes {
            Some(lanes) if implicit_derivative(s) => self.difference(id, s, lanes),
            _ => {
                let from = self.out.len();
                self.written(id, s);
                from
            }
        };
        self.lanes = lanes;
        if self.lanes.as_ref().is_some_and(|l| l.steps.contains(id)) {
            self.beside(from);
        }
    }

    fn difference(&mut self, id: &str, s: &Step, lanes: &Lanes) -> usize {
        let v = ident(id);
        let across = |e: &str| LANES.map(|lane| format!("({}) - ({e})", lanes.lane(e, lane)));
        if s.op == "sample@1" {
            let uv = self.arg_as(s, "uv", &Ty::V(Sc::F32, 2));
            let [du, dv] = across(&uv);
            self.line(&format!("let {v}Du: vec2<f32> = {du};"));
            self.line(&format!("let {v}Dv: vec2<f32> = {dv};"));
            let from = self.out.len();
            let (tex, layer) = (self.raw(s, "tex"), self.layer(s));
            self.line(&format!(
                "let {v}: vec4<f32> = textureSampleGrad({tex}, smp, {uv}{layer}, {v}Du, {v}Dv);"
            ));
            return from;
        }
        let out = self.ty(id);
        let [dx, dy] = across(&self.arg_as(s, "x", &out));
        let d = match s.op.as_str() {
            "ddx@1" => dx,
            "ddy@1" => dy,
            _ => format!("abs({dx}) + abs({dy})"),
        };
        self.line(&format!("let {v}: {} = {d};", out.wgsl()));
        self.out.len()
    }

    pub(super) fn beside(&mut self, from: usize) {
        let moves = |l: &Lanes| words(&self.out[from..]).any(|w| l.moving.contains(w));
        if self.lanes.as_ref().is_some_and(moves) {
            self.copied(from);
        }
    }

    pub(super) fn carry(&mut self, name: &str, line: &str) {
        let from = self.out.len();
        self.line(line);
        if self.lanes.as_ref().is_some_and(|l| l.steps.contains(name)) {
            self.copied(from);
        }
    }

    fn copied(&mut self, from: usize) {
        let Some(lanes) = &mut self.lanes else {
            return;
        };
        let written = self.out[from..].replace("discard;", "");
        lanes.moving.extend(locals(&written));
        for lane in LANES {
            self.out.push_str(&lanes.lane(&written, lane));
        }
    }
}

const HELPERS: [&str; 9] = [
    HASH,
    NOISE,
    SAMPLE3D,
    CELLS,
    HOMOGRAPHY,
    COLOR,
    deep_canvas::blend::WGSL,
    FEATURE3,
    PROCEDURAL,
];

pub struct Hit {
    pub inputs: String,
    pub functions: String,
    pub helpers: BTreeSet<&'static str>,
}

fn at(c: &Checked, dropped: &str) -> (String, String) {
    let mut w = writer(c, Options::default());
    w.lanes = derives(&c.op).then(|| Lanes {
        steps: c.hit.beside.clone(),
        moving: BTreeSet::from(["g".to_string()]),
    });
    w.line("let pos = g.pos;");
    w.beside(0);
    w.line("var o: MatOut;");
    prologue(&mut w);
    for (name, bit, store) in MAT_OUTPUTS {
        let Some(a) = c.op.outputs.get(*name) else {
            continue;
        };
        let (e, t) = w.arg(a);
        w.line(&store.replace("{v}", &cast(&e, &t, &mat_output_ty(name))));
        w.line(&format!("o.wrote.x = o.wrote.x | {bit}u;"));
    }
    w.line("return o;");
    (w.out.replace("discard;", dropped), w.globals)
}

pub fn at_hit(c: &Checked, slot: usize, reads: &[(String, String)]) -> Hit {
    let mut shades = c.clone();
    let drawn = drawing(&c.op);
    shades.order.retain(|id| drawn.contains(id));
    let (shade, _) = at(&shades, "");
    let mut covers = c.clone();
    let fed = covering(&c.op);
    covers.order.retain(|id| fed.contains(id));
    (covers.op.outputs).retain(|o, _| o == "alpha" || o == "shadow_filter");
    let (cover, _) = at(&covers, "o.wrote.w = 1u; return o;");
    let (_, mut consts) = at(c, "");
    let mut helpers = BTreeSet::from([HASH]);
    for helper in HELPERS {
        if consts.contains(helper) {
            consts = consts.replace(helper, "");
            helpers.insert(helper);
        }
    }
    if uses_noise(&c.op.steps) {
        helpers.insert(NOISE);
    }
    if c.op.steps.values().any(|s| s.op == "sample3d@1") {
        helpers.insert(SAMPLE3D);
    }
    if c.op.inputs.values().any(|i| i.bind_read()) {
        helpers.insert(BIND_STUBS);
    }
    let own: Vec<(String, String)> = (declared(&consts).into_iter())
        .map(|n| (n.clone(), format!("h{slot}_{n}")))
        .chain([("inputs".to_string(), format!("hit_inputs.h{slot}"))])
        .chain(reads.iter().cloned())
        .collect();
    let names: BTreeMap<&str, &str> = (RENAMES.iter().copied())
        .chain(own.iter().map(|(from, to)| (from.as_str(), to.as_str())))
        .collect();
    let of = "(g: MatGeom, gX: MatGeom, gY: MatGeom) -> MatOut";
    Hit {
        inputs: inputs_struct(c, &format!("h{slot}_Inputs")),
        functions: replaced(
            &format!(
                "{consts}fn h{slot}_shade{of} {{\n{shade}}}\nfn h{slot}_cover{of} {{\n{cover}}}\n"
            ),
            |name, member| {
                let to = names.get(name).filter(|_| !member);
                to.map(|to| to.to_string())
            },
        ),
        helpers,
    }
}

pub fn shared_at_hits(helpers: &BTreeSet<&'static str>) -> String {
    let mut m = FRAME.replace(
        "@group(0) @binding(0) var<uniform> frame",
        "var<private> frame",
    );
    m.push_str(MAT_GEOM);
    m.push_str(MAT_OUT);
    for helper in HELPERS.iter().chain([&BIND_STUBS]) {
        if helpers.contains(helper) {
            m.push_str(helper);
        }
    }
    rename(&m, RENAMES)
}

pub fn storage_types(c: &Checked) -> Vec<(String, String)> {
    (c.storage_inputs.iter())
        .map(|n| (input_ident(n), c.op.inputs[n].ty.wgsl()))
        .collect()
}
