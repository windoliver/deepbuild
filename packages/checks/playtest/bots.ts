// The bot as a replica plays it (#184, #555). A policy and a logic bot play as given. The first-party bots, the legal
// bot, the explorer and the descender, read only the play interface's names and act only through a listed row, which
// becomes the entry a player's gesture on that action's control would make, with the writer bot; the replica runs
// them beside the piece (deep-logic's grid_bot), so their search costs the piece no fuel and every run is one play.
// Here each is taken or refused before any run: it needs the interface, and an action it names must be declared.
import type { Party, PlayIface } from './iface.ts';
import type { Bot, Goal, Lowered, WalkerLeg } from './types.ts';

/** The first-party bots, by the field that names each. */
const GRID = ['legal', 'explorer', 'descender'] as const;
export const FIRST_PARTY = [...GRID, 'jumper', 'walker', 'roamer', 'fighter', 'driver', 'pilot', 'playmaker'] as const;
const OTHER_FORMS = [...GRID, 'walker', 'roamer', 'fighter', 'kiter', 'driver', 'pilot', 'playmaker'] as const;
const NOT_GATED = [...GRID, 'model', 'jumper', 'walker', 'roamer', 'kiter', 'fighter'] as const;

const formOf = (play: PlayIface): string => (play.grid ? 'the grid form' : play.space ? 'the space form' : play.side ? 'the side form' : play.vehicle ? 'the vehicle form' : play.craft ? 'the craft form' : play.team ? 'the team form' : play['field'] ? 'the field form' : 'no board form');

/** The bot's own name in messages: its kind. */
export function kindOf(bot: Bot): string {
  if ('local' in bot) return `local players ${bot.local.map(kindOf).join(' and ')}`;
  return FIRST_PARTY.find((k) => k in bot) ?? ('policy' in bot ? 'policy' : 'model' in bot ? 'model' : 'logic');
}

/** The bot as a replica runs it: without the input's bands, expectations and authorship. */
export function lower(bot: Bot): Lowered {
  const { by: _by, share: _share, expect: _expect, laps: _laps, ...run } = bot;
  return 'local' in run ? { local: run.local.map((b) => lower(b) as Bot) } : (run as Lowered);
}

const endOf = (leg: WalkerLeg): string => (typeof leg === 'string' ? leg : leg.drive.until);

function legsHome<L extends WalkerLeg>(to: L[], homes: { region: string; unit: number }[]): { to: L[]; units: number[] } {
  const left = [...to];
  const legs = homes.flatMap(({ region, unit }) => {
    const others = homes.map((h) => h.region).filter((r) => r !== region);
    const end = left.findIndex((leg) => endOf(leg) === region);
    const start = left.slice(0, end).findLastIndex((leg) => others.includes(endOf(leg))) + 1;
    const own = end < 0 ? [region as L] : left.splice(start, end - start + 1);
    return own.map((leg) => ({ leg, unit }));
  }).concat(left.map((leg) => ({ leg, unit: homes.at(-1)!.unit })));
  return { to: legs.map((l) => l.leg), units: legs.map((l) => l.unit) };
}

export function unitsFor(bot: Lowered, goals: Goal[], party: Party | undefined): Lowered {
  const homes = goals.flatMap(({ when }) => (typeof when !== 'string' && 'every' in when ? when.every : []));
  if (!party || !homes.length) return bot;
  if ('jumper' in bot) return { ...bot, jumper: { ...bot.jumper, ...legsHome(bot.jumper.to, homes) } };
  if ('walker' in bot) return { ...bot, walker: { ...bot.walker, ...legsHome(bot.walker.to, homes) } };
  return bot;
}

/**
 * Why a bot can't play this input, before any run, or nothing: a first-party or model bot with no play interface, a
 * model bot that can't ask as the design spells it, or a descender's `action` the interface doesn't declare.
 */
export function refusal(bot: Bot, play: PlayIface | undefined): string | undefined {
  if ('local' in bot) {
    if (!Array.isArray(bot.local) || bot.local.length === 0) return 'local names the bots that play as local players, one each, and lists none';
    const alone = bot.local.find((b) => 'model' in b || 'local' in b || ('logic' in b && 'program' in b.logic));
    if (alone) return `the ${kindOf(alone)} bot takes no local seat; it plays a piece alone`;
    return bot.local.map((b) => refusal(b, play)).find((why) => why !== undefined);
  }
  if ((['grid', 'space', 'vehicle', 'craft', 'team'] as const).filter((k) => play?.[k]).length > 1) return undefined;
  const gated = play?.vehicle ? 'vehicle' : play?.craft ? 'craft' : play?.team ? 'team' : undefined;
  const onGated = gated && NOT_GATED.find((k) => k in bot);
  if (onGated) return `the ${onGated} bot plays another form of the play interface, and this one declares the ${gated} form`;
  if ('driver' in bot && play && !play.vehicle) return `the driver bot plays the vehicle form of the play interface, and this one declares ${formOf(play)}`;
  if ('pilot' in bot && play && !play.craft) return `the pilot bot plays the craft form of the play interface, and this one declares ${formOf(play)}`;
  if ('playmaker' in bot && play && !play.team) return `the playmaker bot plays the team form of the play interface, and this one declares ${formOf(play)}`;
  const walks = play?.side && OTHER_FORMS.find((k) => k in bot);
  if (walks) return `the ${walks} bot plays another form of the play interface, not the side form`;
  if ('jumper' in bot && play && !play.side) return `the jumper bot plays the side form of the play interface, and this one declares ${play['space'] ? 'the space form' : 'no side form'}`;
  const unknown = 'jumper' in bot && play?.side && bot.jumper.to.find((r) => !play.side!.regions?.[r]);
  if (unknown) return `the jumper bot goes to the region ${unknown}, which the side form doesn't declare`;
  const grid = play?.space && [...GRID, 'model'].find((k) => k in bot);
  if (grid) return `the ${grid} bot plays the grid form of the play interface, and this one declares the space form`;
  if ('walker' in bot && play && !play.space) return `the walker bot plays the space form of the play interface, and this one declares ${play.grid ? 'the grid form' : 'no space form'}`;
  if ('roamer' in bot && play && !play.space) return `the roamer bot plays the space form of the play interface, and this one declares ${play.grid ? 'the grid form' : 'no space form'}`;
  if ('fighter' in bot && play && !play.space) return `the fighter bot plays the space form of the play interface, and this one declares ${play.grid ? 'the grid form' : play['field'] ? 'the field form' : 'no space form'}`;
  if ('fighter' in bot && play?.space) {
    const missing = (['fire', 'sight'] as const).find((k) => play.space!.combat?.[k] === undefined) ?? (play.space.combat?.sight?.shapes === undefined ? 'sight.shapes' : undefined);
    if (missing) return `the fighter bot fires and sees through the space form's combat.${missing}, and this interface declares none`;
    const off = bot.fighter.to.find((r) => !play.space!.regions?.[r]);
    if (off) return `the fighter bot goes to the region ${off}, which the space form doesn't declare`;
  }
  const legs = 'walker' in bot && play?.space ? bot.walker.to : [];
  const nowhere = legs.map((l) => (typeof l === 'string' ? l : l.drive.until)).find((r) => !play!.space!.regions?.[r]);
  if (nowhere) return `the walker bot goes to the region ${nowhere}, which the space form doesn't declare`;
  const drives = legs.flatMap((l) => (typeof l === 'string' ? [] : [l.drive.body]));
  if (drives.length && !play!.space!.ride) return `the walker bot drives ${drives[0]}, and the space form declares no ride`;
  const unridden = drives.find((b) => !play!.space!.ride!.vehicles.includes(b));
  if (unridden) return `the walker bot drives ${unridden}, which isn't one of the ride's vehicles`;
  const kind = kindOf(bot);
  const declared = new Set(Object.keys(play?.actions ?? {}));
  if ((FIRST_PARTY.some((k) => k in bot) || 'model' in bot) && !play) return `the ${kind} plays a play interface, and the input gives none`;
  // #1048: a model bot picks among listed rows, at most once every 15 steps.
  if ('model' in bot) {
    if (!play?.legal) return `the model picks one of the rows the piece lists, and the interface declares no legal list (it declares ${formOf(play!)})`;
    if (!(typeof bot.model.provider === 'string' && /^[^@\s]+@[^@\s]+$/.test(bot.model.provider))) return 'a model bot names its provider as name@version';
    if ((bot.model.every ?? 15) < 15) return `a model bot asks at most once every 15 steps, not every ${bot.model.every}`;
    if (!['values', 'frame'].includes(bot.model.sees ?? 'values')) return `a model bot sees values or frame, not ${JSON.stringify(bot.model.sees)}`;
  }
  // A policy's string names an action on its control, or (#1048) on a text control is a commit: the replica, which
  // reads the control's kind, refuses an action the interface doesn't declare there before any run.
  if ('descender' in bot && !declared.has(bot.descender.action)) return `the ${kind} names the action ${bot.descender.action}, which the play interface doesn't declare`;
  return undefined;
}
