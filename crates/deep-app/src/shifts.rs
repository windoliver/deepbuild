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

pub fn let_go(held: Shifts, send: impl FnMut(&'static str, &'static str) -> bool) -> Shifts {
    let _ = (held, send);
    Shifts::default()
}

pub fn settle(owed: Shifts, send: impl FnMut(&'static str, &'static str) -> bool) -> Shifts {
    let _ = send;
    owed
}

#[cfg(test)]
mod tests;
