//! #213: the physics module's between-step service `physics.cast@1`, as the app and the web player
//! bind it (#172): its entry in the core's `logic.service@1`, which the physics module fills, and
//! the service the host binds for a document's logic items, answering on the document's worlds
//! through the backend's caster.

use std::borrow::Cow;
use std::cell::RefCell;
use std::rc::Rc;
use std::sync::{Arc, Mutex, RwLock};

use deep_canvas::contributed;
use deep_canvas::registry::{Registrar, Sealed, SealedOutline};
use deep_logic::services::{Frozen, Service};
use deep_physics_rapier::cast::{self, Caster};
use deep_physics_rapier::source::{sourced, Assets};
use serde_json::Value;

const ASKED: [&str; 2] = [cast::NAME, cast::SYNC_NAME];

pub(crate) fn with_meshes<'a>(form: &'a Value, read: Assets<'_>) -> Cow<'a, Value> {
    let items = form.get("items").and_then(Value::as_object);
    let casts = items.into_iter().flatten().any(|(_, i)| {
        let services = i.pointer("/params/services");
        services.is_some_and(|s| ASKED.iter().any(|name| s.get(name).is_some()))
    });
    match casts {
        true => sourced(form, read),
        false => Cow::Borrowed(form),
    }
}

/// `physics.cast@1` answering on `form`'s worlds and the core input track `track`; `late`, the
/// planted service that answers from each world after its next step.
pub fn service(form: &Value, track: &[Value], late: bool) -> Service {
    let caster = RefCell::new(Caster::new(form, track, late));
    Service {
        name: cast::NAME.into(),
        request: cast::REQUEST as u32,
        result: cast::RESULT as u32,
        max_per_step: cast::MAX_PER_STEP,
        fuel_per_request: cast::FUEL_PER_REQUEST,
        answer: Rc::new(move |t, r| caster.borrow_mut().answer(t, r)),
        frozen: None,
        seeing: None,
        kinds: &[],
    }
}

struct Held {
    caster: RwLock<Caster>,
    t: Mutex<Option<i64>>,
    hashes: Mutex<Value>,
    live: Option<Mutex<Vec<usize>>>,
}

impl Frozen for Held {
    fn freeze(&self, t: i64) {
        let mut at = self.t.lock().expect("the time held");
        if *at != Some(t) {
            let mut c = self.caster.write().expect("the caster");
            c.ahead = 0;
            c.freeze(t);
            *self.hashes.lock().expect("the hashes") = c.hashes();
            *at = Some(t);
            if let Some(askers) = &self.live {
                askers.lock().expect("the askers").clear();
            }
        }
    }

    fn query(&self, asker: usize, request: &[u8]) -> Vec<u8> {
        let Some(askers) = &self.live else {
            return self.caster.read().expect("the caster").frozen(request);
        };
        let ahead = {
            let mut a = askers.lock().expect("the askers");
            let n = a.iter().position(|x| *x == asker).unwrap_or_else(|| {
                a.push(asker);
                a.len() - 1
            });
            n as i64
        };
        let t = self.t.lock().expect("the time held").unwrap_or(0);
        let mut c = self.caster.write().expect("the caster");
        c.ahead = ahead;
        c.freeze(t);
        c.frozen(request)
    }

    fn hashes(&self) -> Value {
        self.hashes.lock().expect("the hashes").clone()
    }
}

pub fn sync_service(form: &Value, track: &[Value], live: bool) -> Service {
    let held = Held {
        caster: RwLock::new(Caster::new(form, track, false)),
        t: Mutex::new(None),
        hashes: Mutex::new(Value::Null),
        live: live.then(Mutex::default),
    };
    Service {
        name: cast::SYNC_NAME.into(),
        request: cast::REQUEST as u32,
        result: cast::RESULT as u32,
        max_per_step: cast::SYNC_MAX_PER_STEP,
        fuel_per_request: cast::SYNC_FUEL_PER_REQUEST,
        answer: Rc::new(|_, _| Err("an in-step service answers during the step".into())),
        frozen: Some(Arc::new(held)),
        seeing: None,
        kinds: &[],
    }
}

pub fn services(
    sealed: &Sealed,
    form: &Value,
    track: &[Value],
    late: bool,
    live: bool,
    read: &dyn Fn(&str) -> Option<Vec<u8>>,
    shade: Option<&str>,
) -> Vec<Service> {
    let held = |name: &str| {
        sealed
            .registry("logic.service@1")
            .is_some_and(|r| r.entries.iter().any(|e| e.name == name))
    };
    let mut out = Vec::new();
    let scene = with_meshes(form, read);
    if held(cast::NAME) {
        out.push(service(&scene, track, late));
    }
    if held(cast::SYNC_NAME) {
        out.push(sync_service(&scene, track, live));
    }
    #[cfg(feature = "scene3d")]
    if held(deep_canvas_scene3d::shade::NAME) {
        let (outlines, fills) = (&sealed.outlines, &sealed.fills);
        out.push(crate::shade::service(
            outlines, fills, form, track, read, shade,
        ));
    }
    #[cfg(not(feature = "scene3d"))]
    let _ = shade;
    out
}

pub fn bound(
    doc: &Value,
    outlines: &[SealedOutline],
    fills: &[contributed::Sealed],
) -> Vec<Service> {
    let track = doc.get("track").and_then(Value::as_array);
    let track = track.map_or(&[][..], Vec::as_slice);
    #[allow(unused_mut)]
    let mut out = vec![service(doc, track, false), sync_service(doc, track, false)];
    #[cfg(feature = "scene3d")]
    {
        let read = |sha: &str| deep_canvas::base64::decode(doc["inlined"][sha].as_str()?);
        out.push(crate::shade::service(
            outlines, fills, doc, track, &read, None,
        ));
    }
    #[cfg(not(feature = "scene3d"))]
    let _ = (outlines, fills);
    out
}

/// The physics module's entries in `logic.service@1`.
pub fn register(r: &mut Registrar) {
    r.entry("logic.service@1", cast::NAME, cast::entry(), "R6");
    r.entry("logic.service@1", cast::SYNC_NAME, cast::sync_entry(), "R6");
    r.entry_described("ray, sweep and overlap hits a logic item reads during its own step, from the worlds as that step began");
}
