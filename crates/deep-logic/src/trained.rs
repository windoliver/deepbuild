use deep_policy::{key, named, refused, shown, Player, Policy, Row};
use serde_json::{json, Value};

use crate::grid_bot::Iface;
use crate::piece::Piece;
use crate::world::World;

#[derive(Clone, Debug)]
pub struct Place {
    pub item: usize,
    pub array: String,
    pub row: usize,
}

pub fn place(play: &Value, piece: &Piece, name: &str) -> Result<Place, Value> {
    let (_, path, row) = named(play)
        .into_iter()
        .find(|(n, _, _)| n == name)
        .ok_or_else(|| {
            refused(
                "play.missing",
                name,
                format!("{name}: the play interface declares no name {name}"),
            )
        })?;
    let item = path.split_once('.').and_then(|(id, array)| {
        piece
            .items
            .iter()
            .position(|i| i.id == id && i.writes.iter().any(|w| w.name == array))
            .map(|item| (item, array.to_string()))
    });
    let (item, array) = item.ok_or_else(|| {
        refused(
            "play.missing",
            name,
            format!("{name}: the piece publishes no array {path}"),
        )
    })?;
    Ok(Place { item, array, row })
}

pub fn observed(world: &World, reads: &[Place]) -> u64 {
    let arrays: Vec<Vec<Value>> = reads
        .iter()
        .map(|p| world.array(p.item, &p.array).unwrap_or_default())
        .collect();
    let slices: Vec<&[Value]> = arrays.iter().map(Vec::as_slice).collect();
    key(&slices)
}

pub fn number(world: &World, p: &Place) -> f64 {
    let v = world.array(p.item, &p.array).unwrap_or_default();
    match v.get(p.row) {
        Some(Value::Bool(b)) => f64::from(u8::from(*b)),
        Some(x) => x.as_f64().unwrap_or(0.0),
        None => 0.0,
    }
}

pub fn policy_of(bot: &Value) -> Option<&str> {
    bot.pointer("/logic/policy").and_then(Value::as_str)
}

pub struct Trained {
    player: Player,
    reads: Vec<Place>,
    every: i64,
}

impl Trained {
    pub fn of(
        bot: &Value,
        play: Option<&Value>,
        piece: &Piece,
        stored: &dyn Fn(&str) -> Option<Vec<u8>>,
        seed: u64,
        plays: &[u64],
    ) -> Result<Option<Trained>, Value> {
        let Some(sha) = policy_of(bot) else {
            return Ok(None);
        };
        let play = play.ok_or_else(|| {
            refused(
                "bad_input",
                "play",
                "a policy plays a play interface's listed rows, and the play gives none".into(),
            )
        })?;
        if play.get("legal").is_none() {
            return Err(refused(
                "bad_input",
                "legal",
                "a policy acts only through listed rows, and the play interface declares no legal list".into(),
            ));
        }
        let bytes = stored(sha)
            .filter(|b| deep_policy::sha256_hex(b) == sha)
            .ok_or_else(|| {
                refused(
                    "policy.missing",
                    sha,
                    format!("the policy {sha} isn't among the play's assets"),
                )
            })?;
        let policy = Policy::parse(&bytes).map_err(|e| refused("policy.bad", sha, e))?;
        shown(play, &policy.reads, &format!("the policy {sha}"))?;
        let trained_on = policy.seeds();
        if let Some(s) = std::iter::once(&seed)
            .chain(plays)
            .find(|s| trained_on.contains(s))
        {
            return Err(json!({"ok": false, "code": "policy.seed", "seed": s,
                "what": format!("the policy {sha} trained on seed {s}, which this check plays")}));
        }
        let reads = policy
            .reads
            .iter()
            .map(|n| place(play, piece, n))
            .collect::<Result<_, _>>()?;
        let every = i64::from(policy.every);
        Ok(Some(Trained {
            player: Player::new(policy, seed),
            reads,
            every,
        }))
    }

    pub fn act(&mut self, k: i64, world: &World, iface: &Iface) -> Option<Row> {
        if k % self.every != 0 {
            return None;
        }
        let listed = iface.listed(world);
        self.player.act(k, observed(world, &self.reads), &listed)
    }
}
