use deep_shell::ui::Shifts;

pub fn moves(was: Shifts, now: Shifts) -> Vec<(&'static str, &'static str)> {
    let _ = (was, now);
    Vec::new()
}

pub fn kept(held: Shifts, keys: bool) -> Shifts {
    let _ = keys;
    held
}

#[cfg(test)]
mod tests;
