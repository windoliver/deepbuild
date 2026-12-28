use std::{
    sync::mpsc::{self, RecvTimeoutError},
    thread,
    time::{Duration, Instant},
};

use deep_panel_runtime::{Answer, Fault, Limits, Move, Panel, Serial};

const TICK: Duration = Duration::from_millis(20);

pub(crate) enum Ask {
    Render,
    Press(u32, Serial),
    Asked(serde_json::Value),
    Tick,
}

pub(crate) enum Told {
    Tree(Result<deep_panel_runtime::Node, Fault>),
    Pressed(Result<Vec<Move>, Fault>),
    Answered(Result<Answer, Fault>),
    Timed(Result<Vec<Move>, Fault>),
    Redrawn(Result<deep_panel_runtime::Node, Fault>),
}

pub(crate) struct Guest {
    asks: mpsc::Sender<Ask>,
}

impl Guest {
    pub(crate) fn start(
        files: Vec<(String, String)>,
        asked: serde_json::Value,
        tell: impl Fn(Told) -> bool + Send + 'static,
    ) -> Result<Guest, String> {
        let (asks, inbox) = mpsc::channel();
        let (loaded, started) = mpsc::channel();
        thread::spawn(move || {
            let loaded_panel = Panel::load_files("main.js", &files, Limits::default())
                .and_then(|mut panel| panel.ask(&asked).map(|_| panel));
            let mut panel = match loaded_panel {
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
                    Ok(Ask::Asked(asked)) => tell(Told::Answered(panel.ask(&asked))),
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
                    let (moves, notified) = match panel.advance_with(ms) {
                        Ok(answer) => (Ok(answer.moves), answer.notified),
                        Err(fault) => (Err(fault), false),
                    };
                    if !matches!(&moves, Ok(moves) if moves.is_empty()) && !tell(Told::Timed(moves))
                    {
                        return;
                    }
                    if notified && !tell(Told::Redrawn(panel.render())) {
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
