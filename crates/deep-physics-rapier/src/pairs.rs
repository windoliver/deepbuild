use std::sync::Arc;

use deep_canvas_physics::doc::World;
use rapier3d::prelude::*;

use crate::Twin;

type Given = (Option<f32>, Option<f32>);

pub(crate) const REACH: u128 = 1 << 96;

#[derive(Clone, Debug, Default)]
pub(crate) struct Rows {
    named: Vec<String>,
    cells: Vec<Option<Given>>,
}

impl Rows {
    pub(crate) fn new(w: &World, twin: Twin) -> Arc<Rows> {
        if twin == Twin::PairRowsIgnored {
            return Arc::default();
        }
        let mut named: Vec<String> = w
            .contact_pairs
            .iter()
            .flat_map(|p| p.between.clone())
            .collect();
        named.sort();
        named.dedup();
        let n = named.len();
        let mut cells = vec![None; n * n];
        let at = |m: &String| named.binary_search(m).unwrap_or_default();
        for p in &w.contact_pairs {
            let (i, j) = (at(&p.between[0]), at(&p.between[1]));
            let given = (
                p.friction.map(|f| f as f32),
                p.restitution.map(|r| r as f32),
            );
            cells[i * n + j] = Some(given);
            cells[j * n + i] = Some(given);
        }
        Arc::new(Rows { named, cells })
    }

    pub(crate) fn number(&self, m: Option<&String>) -> u32 {
        let at = m.and_then(|m| self.named.binary_search(m).ok());
        at.map_or(0, |i| i as u32 + 1)
    }

    fn cell(&self, a: usize, b: usize) -> Option<Given> {
        if a == 0 || b == 0 {
            return None;
        }
        let n = self.named.len();
        self.cells.get((a - 1) * n + b - 1).copied().flatten()
    }

    pub(crate) fn friction(&self, row: u32, c: &Collider) -> Option<f32> {
        self.cell(row as usize, number(c)).and_then(|g| g.0)
    }

    pub(crate) fn given(&self, c1: &Collider, c2: &Collider) -> Option<Given> {
        self.cell(number(c1), number(c2))
    }
}

fn number(c: &Collider) -> usize {
    (c.user_data >> 64) as u32 as usize
}

pub(crate) fn anew(w: &World, id: &str, twin: Twin) -> bool {
    let all = twin == Twin::EveryPairHooked && !w.contact_pairs.is_empty();
    all || crate::belt::turns(w, id, twin)
}

pub(crate) fn give(m: &mut ModifiableManifold<'_>, given: Option<Given>) {
    let Some((friction, restitution)) = given else {
        return;
    };
    if let Some(f) = friction {
        *m.friction = f;
    }
    if let Some(r) = restitution {
        *m.restitution = r;
    }
}

fn reached(world: &PhysicsWorld, c: &Collider) -> Aabb {
    let dt = world.integration_parameters.dt;
    let body = c.parent().and_then(|b| world.bodies.get(b));
    let at = match (body, c.position_wrt_parent()) {
        (Some(rb), Some(local)) => rb.position() * local,
        _ => *c.position(),
    };
    let aabb = c.shape().compute_aabb(&at);
    let travel = body.filter(|rb| !rb.is_fixed()).map_or(0.0, |rb| {
        let far = aabb.half_extents().length() + (aabb.center() - rb.center_of_mass()).length();
        let speed = rb.linvel().length() + rb.angvel().length() * far;
        2.0 * speed * dt + rb.soft_ccd_prediction()
    });
    aabb.loosened(world.integration_parameters.prediction_distance() + travel)
}

pub(crate) fn reach(world: &mut PhysicsWorld, rows: &Rows) {
    if rows.named.is_empty() {
        return;
    }
    let mut near: Vec<(ColliderHandle, usize, Aabb)> = world
        .colliders
        .iter()
        .filter(|(_, c)| number(c) != 0)
        .map(|(h, c)| (h, number(c), reached(world, c)))
        .collect();
    near.sort_by(|a, b| a.2.mins.x.total_cmp(&b.2.mins.x));
    let mut on = vec![false; near.len()];
    for i in 0..near.len() {
        for j in i + 1..near.len() {
            let (a, b) = (&near[i], &near[j]);
            if b.2.mins.x > a.2.maxs.x {
                break;
            }
            let parents = (world.colliders[a.0].parent(), world.colliders[b.0].parent());
            let apart = parents.0.is_none() || parents.0 != parents.1;
            let moving =
                |p: Option<RigidBodyHandle>| p.is_some_and(|b| !world.bodies[b].is_fixed());
            let either = moving(parents.0) || moving(parents.1);
            if apart && either && rows.cell(a.1, b.1).is_some() && a.2.intersects(&b.2) {
                (on[i], on[j]) = (true, true);
            }
        }
    }
    for (k, (h, _, _)) in near.iter().enumerate() {
        let c = &world.colliders[*h];
        let fitted = c.parent().is_some_and(|b| world.bodies[b].user_data != 0);
        let hooks = match (on[k], fitted) {
            _ if c.user_data & REACH == 0 => continue,
            (true, _) => ActiveHooks::MODIFY_SOLVER_CONTACTS,
            (false, true) => continue,
            (false, false) => ActiveHooks::empty(),
        };
        if c.active_hooks() != hooks {
            world.colliders[*h].set_active_hooks(hooks);
        }
    }
}
