use std::io::{BufRead, BufReader, Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, ChildStdout, Command, Stdio};
use std::sync::{mpsc, Arc, Mutex, MutexGuard};
use std::task::{Poll, Waker};
use std::time::{Duration, Instant};

use deep_canvas_input::keys::physical_keys;
use deep_shell::ui::*;
use serde_json::{json, Value};

use crate::gamepads::Pads;

const HZ: f64 = 60.0;
const LONGEST_FRAME: Duration = Duration::from_millis(250);
const UNSEEN: Duration = Duration::from_secs(1);
const PULSE: Duration = Duration::from_millis(250);
const DRAG: f32 = 3.0;

pub(crate) fn code(key: &Keystroke) -> Option<String> {
    let held = &key.modifiers;
    if held.platform || held.control || held.alt {
        return None;
    }
    let named = |(code, _, label): &(String, i32, String)| {
        let name = code.strip_prefix("Arrow").unwrap_or(code); // copy-exception: a DOM key code, never drawn
        name.eq_ignore_ascii_case(&key.key) || *label == key.key.to_uppercase()
    };
    let (code, ..) = physical_keys().into_iter().find(named)?;
    Some(match held.shift && code == "Tab" {
        true => format!("Shift+{code}"), // copy-exception: a key the game shell reads, never drawn
        false => code,
    })
}

#[derive(Clone, Debug, PartialEq)]
pub struct Named {
    document: String,
    core: PathBuf,
    saves: PathBuf,
}

impl Named {
    pub fn of(layer: &Value) -> Option<Named> {
        let text = |name: &str| layer[name].as_str();
        Some(Named {
            document: text("document")?.into(),
            core: text("core")?.into(),
            saves: text("saves")?.into(),
        })
    }
}

enum Ask {
    Seen,
    Input(Value),
    #[cfg(feature = "canvas-fixture")]
    Pad(serde_json::Map<String, Value>),
    #[cfg(feature = "canvas-fixture")]
    Probe(mpsc::Sender<Value>),
}

#[derive(Default)]
struct Told {
    size: [f32; 2],
    frame: Option<Arc<RenderImage>>,
    step: Option<i64>,
    left: Option<String>,
    why: Option<String>,
    fresh: bool,
    over: bool,
    waker: Option<Waker>,
}

type Shared = Arc<Mutex<Told>>;

fn lock(told: &Shared) -> MutexGuard<'_, Told> {
    told.lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner)
}

fn tell(told: &Shared, what: impl FnOnce(&mut Told)) {
    let mut told = lock(told);
    what(&mut told);
    told.fresh = true;
    if let Some(waker) = told.waker.take() {
        waker.wake();
    }
}

async fn news(told: &Shared) -> bool {
    std::future::poll_fn(|cx| {
        let mut told = lock(told);
        if std::mem::take(&mut told.fresh) {
            return Poll::Ready(!told.over);
        }
        told.waker = Some(cx.waker().clone());
        Poll::Pending
    })
    .await
}

pub(crate) struct Game {
    pub(crate) named: Named,
    asks: mpsc::Sender<Ask>,
    told: Shared,
    pub(crate) painted: Option<Arc<RenderImage>>,
    at: Option<Bounds<Pixels>>,
    pressed: Option<Point<Pixels>>,
}

impl Game {
    pub(crate) fn start<V: 'static>(named: Named, evidence: &Path, cx: &mut Context<V>) -> Game {
        let (asks, asked) = mpsc::channel();
        let told = Shared::default();
        let (theirs, of, evidence) = (told.clone(), named.clone(), evidence.to_owned());
        std::thread::spawn(move || {
            let ended = play(&of, &evidence, &asked, &theirs);
            tell(&theirs, |told| {
                told.over = true;
                let stopped = |why: String| crate::copy::fill("views.game_stopped", &[&why]);
                told.why = ended.err().map(stopped);
            });
        });
        let heard = told.clone();
        cx.spawn(async move |panel, cx| {
            let mut playing = true;
            while playing {
                playing = news(&heard).await;
                if panel.update(cx, |_, cx| cx.notify()).is_err() {
                    return;
                }
            }
        })
        .detach();
        Game {
            named,
            asks,
            told,
            painted: None,
            at: None,
            pressed: None,
        }
    }

    pub(crate) fn why(&self) -> Option<String> {
        lock(&self.told).why.clone()
    }

    pub(crate) fn left(&self) -> Option<String> {
        lock(&self.told).left.take()
    }

    pub(crate) fn paint(&mut self, panel: Bounds<Pixels>, window: &mut Window) -> bool {
        let _ = self.asks.send(Ask::Seen);
        let (frame, [w, h]) = {
            let told = lock(&self.told);
            (told.frame.clone(), told.size)
        };
        let Some(frame) = frame else {
            return false;
        };
        let k = (f32::from(panel.size.width) / w).min(f32::from(panel.size.height) / h);
        let drawn = size(px(w * k), px(h * k));
        let room = panel.size - drawn;
        let at = Bounds {
            origin: panel.origin + point(room.width / 2., room.height / 2.),
            size: drawn,
        };
        self.at = Some(at);
        let replaced = self.painted.replace(frame.clone());
        if let Some(old) = replaced.filter(|old| !Arc::ptr_eq(old, &frame)) {
            let _ = window.drop_image(old);
        }
        window
            .paint_image(at, at, Corners::default(), frame, 0, false)
            .is_ok()
    }

    pub(crate) fn key(&self, code: String) {
        let _ = self.asks.send(Ask::Input(json!({"key": code})));
    }

    pub(crate) fn pointer(&mut self, kind: &str, at: Point<Pixels>) -> bool {
        match kind {
            "down" if self.at.is_some_and(|drawn| drawn.contains(&at)) => self.pressed = Some(at),
            "up" => {
                let Some(from) = self.pressed.take() else {
                    return false;
                };
                let moved = f32::hypot((at.x - from.x).into(), (at.y - from.y).into());
                let input = match moved >= DRAG {
                    true => json!({"drag": [self.within(from), self.within(at)]}),
                    false => json!({"tap": self.within(from)}),
                };
                let _ = self.asks.send(Ask::Input(input));
            }
            _ => return self.pressed.is_some(),
        }
        true
    }

    fn within(&self, at: Point<Pixels>) -> [f32; 2] {
        let drawn = self.at.unwrap_or_default();
        let k = lock(&self.told).size[0] / f32::from(drawn.size.width).max(1.);
        let from = at - drawn.origin;
        [f32::from(from.x) * k, f32::from(from.y) * k]
    }
}

#[cfg(feature = "canvas-fixture")]
impl Game {
    pub(crate) fn step(&self) -> Option<i64> {
        lock(&self.told).step
    }

    pub(crate) fn drawn_at(&self) -> Option<[f32; 4]> {
        let Bounds { origin, size } = self.at?;
        Some([origin.x, origin.y, size.width, size.height].map(f32::from))
    }

    pub(crate) fn pad(&self, elements: serde_json::Map<String, Value>) {
        let _ = self.asks.send(Ask::Pad(elements));
    }

    pub(crate) fn probe(&self) -> Option<Value> {
        let (to, from) = mpsc::channel();
        self.asks.send(Ask::Probe(to)).ok()?;
        from.recv().ok()
    }
}

struct Core {
    child: Child,
    asks: ChildStdin,
    replies: BufReader<ChildStdout>,
}

impl Drop for Core {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

impl Core {
    fn start(core: &Path) -> Result<Core, String> {
        let started = Command::new(core)
            .arg("game")
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .spawn();
        let mut child = started.map_err(|e| format!("{}: {e}", core.display()))?;
        let pipes = (child.stdin.take(), child.stdout.take());
        let (Some(asks), Some(replies)) = pipes else {
            return Err(core.display().to_string());
        };
        Ok(Core {
            child,
            asks,
            replies: BufReader::new(replies),
        })
    }

    fn ask(&mut self, ask: &Value) -> Result<(Value, Vec<u8>), String> {
        let mut answered = || -> std::io::Result<(Value, Vec<u8>)> {
            writeln!(self.asks, "{ask}")?;
            let mut line = String::new();
            self.replies.read_line(&mut line)?;
            let reply: Value = serde_json::from_str(&line)?;
            let mut frame = vec![0; reply["frame"].as_u64().unwrap_or(0) as usize];
            self.replies.read_exact(&mut frame)?;
            Ok((reply, frame))
        };
        let (reply, frame) = answered().map_err(|e| e.to_string())?;
        match reply["why"].as_str() {
            Some(why) => Err(why.into()),
            None => Ok((reply, frame)),
        }
    }
}

struct Clock {
    played: Duration,
    last: Instant,
}

impl Clock {
    fn to(&mut self, now: Instant) -> i64 {
        self.played += (now - self.last).min(LONGEST_FRAME);
        self.last = now;
        (self.played.as_secs_f64() * HZ).floor() as i64
    }

    fn wait(&self, step: i64) -> Duration {
        Duration::from_secs_f64(step as f64 / HZ).saturating_sub(self.played)
    }
}

fn open(named: &Named, evidence: &Path) -> Value {
    let open = json!({"document": named.document, "evidence": evidence, "saves": named.saves});
    #[cfg(feature = "canvas-fixture")]
    let open = crate::canvas_fixture::opened(open);
    open
}

fn play(
    named: &Named,
    evidence: &Path,
    asked: &mpsc::Receiver<Ask>,
    told: &Shared,
) -> Result<(), String> {
    let mut core = Core::start(&named.core)?;
    let (opened, _) = core.ask(&open(named, evidence))?;
    let size = [0, 1].map(|i| opened["size"][i].as_f64().unwrap_or(1.) as f32);
    tell(told, |told| told.size = size);
    let mut pads = Pads::default();
    #[cfg(feature = "canvas-fixture")]
    let mut row = deep_canvas_input::pads::Row::default();
    let mut inputs: Vec<Value> = Vec::new();
    let mut steps = 0;
    let mut seen: Option<Instant> = None;
    let mut pulsed = Instant::now();
    let mut clock = Clock {
        played: Duration::ZERO,
        last: Instant::now(),
    };
    loop {
        let shown = seen.is_some_and(|at| at.elapsed() < UNSEEN);
        let next = match shown {
            true => asked.recv_timeout(clock.wait(steps + 1)),
            false => asked
                .recv()
                .map_err(|_| mpsc::RecvTimeoutError::Disconnected),
        };
        match next {
            Err(mpsc::RecvTimeoutError::Disconnected) => return Ok(()),
            Err(mpsc::RecvTimeoutError::Timeout) => {}
            Ok(Ask::Seen) => {
                if !shown {
                    clock.last = Instant::now();
                }
                seen = Some(Instant::now());
            }
            Ok(Ask::Input(input)) => inputs.push(input),
            #[cfg(feature = "canvas-fixture")]
            Ok(Ask::Pad(elements)) => inputs.extend(
                crate::gamepads::presses(&mut row, &elements)
                    .into_iter()
                    .map(|button| json!({"pad": button})),
            ),
            #[cfg(feature = "canvas-fixture")]
            Ok(Ask::Probe(to)) => {
                let _ = to.send(core.ask(&json!({}))?.0);
            }
        }
        let to = match seen {
            Some(_) => clock.to(Instant::now()),
            None => continue,
        };
        if to <= steps {
            continue;
        }
        #[cfg(feature = "canvas-fixture")]
        let reads_pads = !crate::canvas_fixture::running();
        #[cfg(not(feature = "canvas-fixture"))]
        let reads_pads = true;
        if reads_pads {
            let pressed = pads.pressed().into_iter();
            inputs.extend(pressed.map(|button| json!({"pad": button})));
        }
        let ask = json!({"to": to, "inputs": std::mem::take(&mut inputs)});
        let (reply, frame) = core.ask(&ask)?;
        steps = to;
        if frame.is_empty() && reply["left"].is_null() && pulsed.elapsed() < PULSE {
            lock(told).step = Some(to - 1);
            continue;
        }
        pulsed = Instant::now();
        let pixels = image::RgbaImage::from_raw(size[0] as u32, size[1] as u32, frame);
        let image = pixels.map(|p| Arc::new(RenderImage::new([image::shell::frame(p)])));
        let unkept = reply["unkept"].as_str();
        tell(told, |told| {
            told.step = Some(to - 1);
            told.frame = image.or_else(|| told.frame.take());
            told.why = unkept.map(|why| crate::copy::fill("views.game_unsaved", &[&why]));
            told.left = (reply["left"].as_str().map(str::to_owned)).or_else(|| told.left.take());
        });
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_late_frame_moves_the_game_by_at_most_a_quarter_second() {
        let start = Instant::now();
        let mut clock = Clock {
            played: Duration::ZERO,
            last: start,
        };
        assert_eq!(clock.to(start + Duration::from_millis(100)), 6);
        assert_eq!(clock.to(start + Duration::from_secs(60)), 21);
    }

    #[test]
    fn keystrokes_name_the_dom_codes_a_game_reads() {
        let stroke = |key: &str| Keystroke {
            key: key.into(),
            modifiers: Modifiers::default(),
            key_char: None,
        };
        let named = ["down", "enter", "c", "1", "-", "f5"].map(|k| code(&stroke(k)));
        let codes = ["ArrowDown", "Enter", "KeyC", "Digit1", "Minus", "F5"];
        assert_eq!(named, codes.map(|c| Some(c.to_owned())));
        let mut tab = stroke("tab");
        tab.modifiers.shift = true;
        assert_eq!(code(&tab).as_deref(), Some("Shift+Tab"));
        let mut quit = stroke("q");
        quit.modifiers.platform = true;
        assert_eq!(code(&quit), None);
    }
}
