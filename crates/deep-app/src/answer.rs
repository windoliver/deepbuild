//! Issue #327: the card's answer, as the `ask.answer` params the shell signs as the device you paired and sends to
//! the hub. The answer the card sends is the option the shell chose, with the words or image you typed beside it
//! as its reason, bound to the plan digest the card showed; words with no option are `decision: none`.
//!
//! Issue #1454: [`send`] is that path: the app's own device signs the params and the hub takes them. It blocks while the
//! OS confirms you, so the card runs it off the main thread, on a connection of its own.

use std::io::Read;
use std::sync::Mutex;

use serde_json::{json, Map, Value};

use crate::device::Device;
use crate::hub::{HubClient, HubError};

/// Signs `params`, the card's `ask.answer` params, for `ask.answer` on this hub, and sends them. A device the hub no
/// longer knows, as after a restore, pairs again, once.
pub fn send(params: &Value) -> Result<Value, HubError> {
    signed("ask.answer", params)
}

/// The receipt's Undo inside the hub's hold (#1101): `ask.undo`, the hub's undo that `deep inbox undo` calls, signed
/// as an answer is, so the held step never starts.
pub fn undo(params: &Value) -> Result<Value, HubError> {
    signed("ask.undo", params)
}

pub fn fix(params: &Value) -> Result<Value, HubError> {
    signed("doctor.fix", params)
}

pub fn used(rows: Vec<Value>) {
    if rows.is_empty() || crate::hub::local().is_some() {
        return;
    }
    std::thread::spawn(move || {
        let reported = HubClient::app().and_then(|mut hub| {
            rows.into_iter()
                .try_for_each(|row| hub.call("card.used", row).map(|_| ()))
        });
        if let Err(error) = reported {
            eprintln!("deep-app: the card's usage didn't reach the hub: {error:?}");
        }
    });
}

type Untaken = (String, Map<String, Value>, String);

// cache: entries 1, bytes one write's params
static UNTAKEN: Mutex<Option<Untaken>> = Mutex::new(None);

/// Signs `params` with a request ID drawn once (#2354), and sends them again once if a dropped connection cut the reply.
fn signed(method: &str, params: &Value) -> Result<Value, HubError> {
    let mut params = params.as_object().cloned().unwrap_or_default();
    let unsent = params.clone();
    let kept = UNTAKEN.lock().unwrap_or_else(|e| e.into_inner()).take();
    let request = match kept {
        Some((was, sent, request)) if was == method && sent == unsent => request,
        _ => fresh()?,
    };
    params.insert("request".into(), Value::String(request.clone()));
    let sent = match send_signed(method, &params) {
        Err(HubError::Io(_)) => send_signed(method, &params),
        Err(HubError::Protocol(said)) if said == crate::hub::CLOSED => send_signed(method, &params),
        sent => sent,
    };
    if sent.is_err() {
        *UNTAKEN.lock().unwrap_or_else(|e| e.into_inner()) =
            Some((method.to_owned(), unsent, request));
    }
    sent
}

fn fresh() -> Result<String, HubError> {
    let mut bytes = [0u8; 16];
    std::fs::File::open("/dev/urandom")?.read_exact(&mut bytes)?;
    Ok(bytes.iter().map(|byte| format!("{byte:02x}")).collect())
}

fn send_signed(method: &str, params: &Map<String, Value>) -> Result<Value, HubError> {
    // A replica's copy of the hub takes the call as the card wrote it: it has no device to pair (#1462).
    if let Some(local) = crate::hub::local() {
        return local(method, &Value::Object(params.clone()));
    }
    let mut client = HubClient::app()?;
    // The hub's ID, as its hello names it: what the signature is for (#1579).
    let hub = client.hello["hub"].as_str().unwrap_or_default().to_owned();
    let device = Device::paired(&mut client)?;
    match client.call(method, device.sign(method, &hub, params.clone())?) {
        Err(HubError::Refused(refusal))
            if refusal["code"] == "credential"
                && refusal["path"] == "/params/signature/signed/device" =>
        {
            Device::forget();
            let device = Device::paired(&mut client)?;
            client.call(method, device.sign(method, &hub, params.clone())?)
        }
        reply => reply,
    }
}

pub fn since_view(error: &HubError, view: Option<u64>) -> Vec<Value> {
    let (HubError::Refused(refusal), Some(view)) = (error, view) else {
        return Vec::new();
    };
    if refusal["path"] != "/params/view" {
        return Vec::new();
    }
    crate::hub::call_app("events.read", json!({ "after": view }))
        .ok()
        .and_then(|page| page["events"].as_array().cloned())
        .unwrap_or_default()
}

pub fn hand_on(params: &Value) -> Result<Value, HubError> {
    signed("ask.hand_on", params)
}

/// The OS confirming you for one press the card can't trust by itself: the hub asks, naming the ask and the option.
#[cfg(not(feature = "test-confirm"))]
pub fn confirm(ask: &str, reason: &str) -> Result<(), HubError> {
    crate::hub::call_app("ask.confirm", json!({ "ask": ask, "reason": reason })).map(|_| ())
}

/// A file stands in for the OS's prompt, read at each ask: holding `confirmed` is you, anything else a cancelled prompt.
#[cfg(feature = "test-confirm")]
pub fn confirm(_: &str, _: &str) -> Result<(), HubError> {
    let said = std::env::var_os("DEEP_APP_TEST_CONFIRM").map(std::fs::read_to_string);
    match said {
        Some(Ok(said)) if said.trim() == "confirmed" => Ok(()),
        _ => Err(HubError::Protocol("the prompt was cancelled".to_owned())),
    }
}

/// What the card answers with: the option the shell chose, if any, your words beside it, and the plan digest the
/// card showed for an authority ask.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Answer {
    pub option: Option<String>,
    pub words: Option<String>,
    /// The image you attached, by its SHA-256 in the evidence store.
    pub image: Option<String>,
    pub plan_hash: Option<String>,
    /// The click token an approval binds, from the armed hardware press.
    pub token: Option<String>,
    /// For a batch approved in part: the asks of the batch the approval runs, by index in the batch.
    pub steps: Option<Vec<usize>>,
    /// On a taste call (#3234): each picture it judges, whether it was shown, its largest scale and its time drawn.
    pub pictures: Option<Vec<Value>>,
}

impl Answer {
    /// The `ask.answer` params, before signing.
    pub fn params(&self, ask: &str) -> Map<String, Value> {
        let mut params = Map::new();
        params.insert("ask".into(), Value::String(ask.to_owned()));
        if let Some(option) = &self.option {
            params.insert("option".into(), Value::String(option.clone()));
        }
        if let Some(words) = &self.words {
            params.insert("words".into(), Value::String(words.clone()));
        }
        if let Some(image) = &self.image {
            params.insert("image".into(), Value::String(image.clone()));
        }
        if let Some(plan_hash) = &self.plan_hash {
            params.insert("plan_hash".into(), Value::String(plan_hash.clone()));
        }
        if let Some(token) = &self.token {
            params.insert("token".into(), Value::String(token.clone()));
        }
        if let Some(steps) = &self.steps {
            params.insert("steps".into(), json!(steps));
        }
        if let Some(pictures) = &self.pictures {
            params.insert("pictures".into(), Value::Array(pictures.clone()));
        }
        params
    }
}
