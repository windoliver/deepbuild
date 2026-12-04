use std::{
    sync::mpsc::{self, RecvTimeoutError},
    thread,
    time::{Duration, Instant},
};

use deep_panel_runtime::{Fault, Limits, Move, Panel, Serial, Value};

use crate::panel_tree::{Node, Op};

const TICK: Duration = Duration::from_millis(20);

pub(crate) enum Ask {
    Render,
    Press(u32, Serial),
    Tick,
}

pub(crate) enum Told {
    Tree(Result<deep_panel_runtime::Node, Fault>),
    Pressed(Result<Vec<Move>, Fault>),
    Timed(Result<Vec<Move>, Fault>),
}

pub(crate) struct Guest {
    asks: mpsc::Sender<Ask>,
}

impl Guest {
    pub(crate) fn start(
        source: String,
        tell: impl Fn(Told) -> bool + Send + 'static,
    ) -> Result<Guest, String> {
        let (asks, inbox) = mpsc::channel();
        let (loaded, started) = mpsc::channel();
        thread::spawn(move || {
            let mut panel = match Panel::load(&source, Limits::default()) {
                Ok(panel) => panel,
                Err(fault) => {
                    let _ = loaded.send(Err(fault.to_string()));
                    return;
                }
            };
            let _ = loaded.send(Ok(()));
            let mut ticking: Option<Instant> = None;
            loop {
                let ask = match ticking {
                    Some(_) => inbox.recv_timeout(TICK),
                    None => inbox.recv().map_err(|_| RecvTimeoutError::Disconnected),
                };
                let told = match ask {
                    Ok(Ask::Render) => tell(Told::Tree(panel.render())),
                    Ok(Ask::Press(handler, serial)) => {
                        tell(Told::Pressed(panel.press(handler, serial)))
                    }
                    Ok(Ask::Tick) => {
                        ticking.get_or_insert_with(Instant::now);
                        true
                    }
                    Err(RecvTimeoutError::Timeout) => true,
                    Err(RecvTimeoutError::Disconnected) => return,
                };
                if !told {
                    return;
                }
                if let Some(since) = ticking.as_mut() {
                    let ms = since.elapsed().as_secs_f64() * 1e3;
                    *since = Instant::now();
                    let moves = panel.advance(ms);
                    if !matches!(&moves, Ok(moves) if moves.is_empty()) && !tell(Told::Timed(moves))
                    {
                        return;
                    }
                }
            }
        });
        started
            .recv()
            .map_err(|_| "the panel's guest ended before it loaded".to_owned())??;
        Ok(Guest { asks })
    }

    pub(crate) fn ask(&self, ask: Ask) -> Result<(), String> {
        self.asks
            .send(ask)
            .map_err(|_| "the panel's guest has ended".to_owned())
    }
}

pub(crate) fn fault_text(fault: &Fault) -> String {
    match fault {
        Fault::Fuel => "fuel".to_owned(),
        other => other.to_string(),
    }
}

fn behavior(name: &str) -> bool {
    matches!(name, "id" | "track_focus" | "tab_stop")
        || name.starts_with("on_")
        || (name.starts_with("overflow_") && name.ends_with("scroll"))
}

pub(crate) fn laid_out(node: &deep_panel_runtime::Node) -> Node {
    let ops = node
        .ops
        .iter()
        .filter_map(|(name, value)| {
            let args = match value {
                Value::Number(number) => format!("Number({number:?})"),
                Value::Text(text) => format!("Str({text:?})"),
                Value::Flag(true) => String::new(),
                Value::Flag(false) => return None,
                Value::Handler(_) => "fn".to_owned(),
            };
            Some(Op {
                style: !behavior(name),
                name: (*name).to_owned(),
                args,
            })
        })
        .collect();
    Node {
        kind: node.kind.to_owned(),
        label: node.text.clone(),
        ops,
        children: node.children.iter().map(laid_out).collect(),
    }
}

pub(crate) fn click_handler(node: &deep_panel_runtime::Node, id: &str) -> Option<u32> {
    let named = matches!(node.op("id"), Some(Value::Text(text)) if text == id);
    match node.op("on_click") {
        Some(Value::Handler(index)) if named => Some(*index),
        _ => node
            .children
            .iter()
            .find_map(|child| click_handler(child, id)),
    }
}
