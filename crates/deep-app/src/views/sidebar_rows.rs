#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct SidebarRows {
    pub selected: Option<String>,
    pub focused: Option<String>,
    pub pointer: bool,
}

impl SidebarRows {
    pub fn key(&mut self, key: &str, sessions: &[String]) -> bool {
        let Some(last) = sessions.len().checked_sub(1) else {
            return false;
        };
        let at = self
            .focused
            .as_ref()
            .and_then(|f| sessions.iter().position(|s| s == f));
        let to = match key {
            "down" => at.map_or(0, |i| (i + 1).min(last)),
            "up" => at.map_or(0, |i| i.saturating_sub(1)),
            "enter" | "space" if at.is_some() => {
                let changed = self.selected != self.focused || self.pointer;
                self.selected = self.focused.clone();
                self.pointer = false;
                return changed;
            }
            _ => return false,
        };
        let changed = at != Some(to) || self.pointer;
        self.focused = Some(sessions[to].clone());
        self.pointer = false;
        changed
    }
}
