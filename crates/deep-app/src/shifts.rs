use deep_shell::ui::Shifts;

pub fn moves(was: Shifts, now: Shifts) -> Vec<(&'static str, &'static str)> {
    let side = |code, was: bool, now: bool| {
        (was != now).then_some((code, if now { "down" } else { "up" }))
    };
    [
        side("ShiftLeft", was.left, now.left), // copy-exception: a key code sent to the piece, never drawn
        side("ShiftRight", was.right, now.right), // copy-exception: a key code sent to the piece, never drawn
    ]
    .into_iter()
    .flatten()
    .collect()
}

pub fn told(held: Shifts, code: &str, phase: &str) -> Shifts {
    let down = phase == "down";
    match code {
        "ShiftLeft" => Shifts { left: down, ..held },
        _ => Shifts {
            right: down,
            ..held
        },
    }
}

pub fn kept(held: Shifts, keys: bool) -> Shifts {
    if keys {
        held
    } else {
        Shifts::default()
    }
}

pub fn let_go(held: Shifts, mut send: impl FnMut(&'static str, &'static str) -> bool) -> Shifts {
    let ups = moves(held, Shifts::default()).into_iter();
    ups.filter(|&(code, phase)| !send(code, phase))
        .fold(Shifts::default(), |owed, (code, _)| {
            told(owed, code, "down")
        })
}

pub fn settle(owed: Shifts, mut send: impl FnMut(&'static str, &'static str) -> bool) -> Shifts {
    let ups = moves(owed, Shifts::default()).into_iter();
    ups.filter(|&(code, phase)| send(code, phase))
        .fold(owed, |owed, (code, phase)| told(owed, code, phase))
}

pub fn pressed(owed: Shifts, now: Shifts) -> Shifts {
    Shifts {
        left: owed.left && !now.left,
        right: owed.right && !now.right,
    }
}

pub struct Shifted<T> {
    held: Shifts,
    on: Option<T>,
    owed: Vec<(T, Shifts)>,
}

impl<T> Default for Shifted<T> {
    fn default() -> Self {
        Self {
            held: Shifts::default(),
            on: None,
            owed: Vec::new(),
        }
    }
}

impl<T: Clone + PartialEq> Shifted<T> {
    pub fn held(&self) -> Shifts {
        self.held
    }

    pub fn left(&mut self, mut send: impl FnMut(&T, &'static str, &'static str) -> bool) {
        let held = std::mem::take(&mut self.held);
        let Some(on) = self.on.take() else {
            return;
        };
        let owed = let_go(held, |code, phase| send(&on, code, phase));
        if owed == Shifts::default() {
            return;
        }
        match self.owed.iter_mut().find(|(was, _)| *was == on) {
            Some((_, was)) => {
                *was = Shifts {
                    left: was.left || owed.left,
                    right: was.right || owed.right,
                }
            }
            None => self.owed.push((on, owed)),
        }
    }

    pub fn settle(&mut self, at: &T, mut send: impl FnMut(&T, &'static str, &'static str) -> bool) {
        for (on, owed) in self.owed.iter_mut().filter(|(on, _)| on == at) {
            *owed = settle(*owed, |code, phase| send(&*on, code, phase));
        }
        self.owed.retain(|(_, owed)| *owed != Shifts::default());
    }

    pub fn to(
        &mut self,
        at: &T,
        now: Shifts,
        mut send: impl FnMut(&T, &'static str, &'static str) -> bool,
    ) {
        if self.on.as_ref().is_some_and(|on| on != at) {
            self.left(&mut send);
        }
        self.settle(at, &mut send);
        for (code, phase) in moves(self.held, now) {
            if send(at, code, phase) {
                self.held = told(self.held, code, phase);
            }
        }
        for (_, owed) in self.owed.iter_mut().filter(|(on, _)| on == at) {
            *owed = pressed(*owed, self.held);
        }
        self.owed.retain(|(_, owed)| *owed != Shifts::default());
        self.on = (self.held != Shifts::default()).then(|| at.clone());
    }
}

#[cfg(test)]
mod tests;
