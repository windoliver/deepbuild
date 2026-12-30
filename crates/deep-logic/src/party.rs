use serde_json::Value;

use crate::grid_bot::Iface;
use crate::world::World;

#[derive(Clone, Copy, Debug, Default)]
pub struct Plants {
    pub plans_first_unit: bool,
    pub writes_self: bool,
}

#[derive(Clone, Debug)]
pub struct Party {
    units: Vec<usize>,
    switch: Option<usize>,
    most: Option<u64>,
    pressed: u64,
    plants: Plants,
    forced: Option<usize>,
}

pub fn regions<'a>(params: Option<&'a Value>, legs: Option<&'a Value>) -> Option<&'a Value> {
    let own = || params.and_then(|p| p.get("to"));
    legs.and_then(|l| l.get("to")).or_else(own)
}

pub(crate) enum Turn {
    Own,
    Press(usize),
    Wait,
}

impl Party {
    pub(crate) fn of(
        params: &Value,
        legs: Option<&Value>,
        form: &Value,
        iface: &Iface,
        plants: Plants,
    ) -> Party {
        let units = deep_canvas::document::elements_in(legs.and_then(|l| l.get("units")))
            .filter_map(|u| Some(u.as_u64()? as usize))
            .collect();
        let switch = form.get("switch").and_then(Value::as_str);
        Party {
            units,
            switch: switch.and_then(|name| iface.action(name)),
            most: params.get("switches").and_then(Value::as_u64),
            pressed: 0,
            plants,
            forced: None,
        }
    }

    pub(crate) fn planned<T>(&mut self, legs: Vec<T>) -> Vec<T> {
        if !self.plants.plans_first_unit || self.units.is_empty() {
            return legs;
        }
        let units = std::mem::take(&mut self.units);
        let first = legs.into_iter().zip(units).filter(|(_, unit)| *unit == 0);
        first.map(|(leg, _)| leg).collect()
    }

    pub(crate) fn switches(&self) -> bool {
        !self.units.is_empty()
    }

    pub(crate) fn unit(&self, leg: usize, controlled: usize) -> usize {
        self.units.get(leg).copied().unwrap_or(controlled)
    }

    pub(crate) fn turn(
        &mut self,
        leg: usize,
        controlled: usize,
        world: &World,
        iface: &Iface,
    ) -> Turn {
        let unit = self.unit(leg, controlled);
        if unit == controlled {
            self.pressed = 0;
            return Turn::Own;
        }
        if self.plants.writes_self {
            self.forced = Some(unit);
            return Turn::Wait;
        }
        let units = iface
            .array(world, "units.pos")
            .map_or(0, |u| u.len() as u64);
        let listed = |a: usize| iface.listed(world).iter().any(|r| r[0] as usize == a);
        match self.switch.filter(|a| listed(*a)) {
            Some(switch) if self.may_press(units) => Turn::Press(switch),
            _ => Turn::Wait,
        }
    }

    fn may_press(&mut self, units: u64) -> bool {
        let may = self.pressed < self.most.unwrap_or(units);
        self.pressed += u64::from(may);
        may
    }

    pub(crate) fn write_forced(&mut self, world: &mut World, iface: &Iface) {
        let Some((unit, (i, name))) = self.forced.take().zip(iface.place("units.self")) else {
            return;
        };
        let item = &world.piece.items[i];
        let Some(at) = item.write(name).map(|r| r.offset as usize) else {
            return;
        };
        let (bytes, base) = ((unit as i32).to_le_bytes(), item.writes_at as usize);
        world.lives[i].poke(base + at, &bytes);
        world.lives[i].arrays[at..at + 4].copy_from_slice(&bytes);
        world.published[i][at..at + 4].copy_from_slice(&bytes);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn presses(most: Option<u64>) -> usize {
        let mut party = Party {
            units: vec![2],
            switch: Some(1),
            most,
            pressed: 0,
            plants: Plants::default(),
            forced: None,
        };
        (0..10).filter(|_| party.may_press(3)).count()
    }

    #[test]
    fn a_bot_presses_the_switch_at_most_switches_times_in_a_row_and_once_a_unit_by_default() {
        assert_eq!(
            [presses(Some(1)), presses(Some(5)), presses(None)],
            [1, 5, 3]
        );
    }
}
