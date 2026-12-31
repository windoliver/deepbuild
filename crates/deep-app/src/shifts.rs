use deep_shell::ui::Shifts;

pub fn moves(was: Shifts, now: Shifts) -> Vec<(&'static str, &'static str)> {
    let side = |code, was: bool, now: bool| {
        (was != now).then_some((code, if now { "down" } else { "up" }))
    };
    [
        side("ShiftLeft", was.left, now.left),
        side("ShiftRight", was.right, now.right),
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

#[cfg(test)]
mod tests;
