// People in the record (#1337; design: One hub for a project shared by several people, and People in the record under
// Socket roles). The hub's owner is `you`, as every event has always named. Each other person on a project holds a
// credential of their own, kept here only as its digest, and a connection that presents it stamps that person as the
// actor of every event it sends. An event's own fields never name its actor. The people on a project are those this
// hub holds credentials for; with none, the hub reads and writes exactly as a one-person hub always has.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { projectIdOf, shareProjects } from './paths.js';

/** The hub's owner: the actor every event of a one-person hub names, and every event an older record holds. */
export const OWNER = 'you';
/** A person's name: a forge login's shape, never the owner's. */
const NAME = /^[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?$/;

/**
 * One credential: its holder, its digest, and from #1338 the ID of the key it is bound to, which the holder's machine
 * proves over the network connection. A person holds one per machine they joined from.
 */
interface Person { person: string; token_sha256: string; projects: string[]; key?: string }
/** A one-time invite (#1338), kept only as its digest until it is spent or it lapses. */
interface Invite { person: string; secret_sha256: string; project: string; expires: number }
const digest = (token: string): Buffer => createHash('sha256').update(token).digest();
/** How long an invite stays good. */
const INVITE_MS = 24 * 3_600_000;
const SCHEMA = `CREATE TABLE IF NOT EXISTS people (token_sha256 TEXT PRIMARY KEY, person TEXT NOT NULL, projects TEXT NOT NULL, key TEXT) STRICT;
CREATE TABLE IF NOT EXISTS invites (secret_sha256 TEXT PRIMARY KEY, person TEXT NOT NULL, project TEXT NOT NULL, expires INTEGER NOT NULL) STRICT`;

export class People {
  private list: Person[] = [];
  private invites: Invite[] = [];
  /** The IDs of every project people share here. */
  private shared = new Set<string>();
  private readonly file: string;
  private readonly legacy: string;
  private db: Database.Database | undefined;
  constructor(dir: string) {
    this.file = join(dir, 'people.db');
    this.legacy = join(dir, 'people.json');
    this.load();
  }
  private open(create: boolean): Database.Database | undefined {
    if (this.db) return this.db;
    if (!create && !existsSync(this.file) && !existsSync(this.legacy)) return undefined;
    const db = new Database(this.file, { timeout: 5000 });
    db.pragma('journal_mode = WAL');
    db.pragma('synchronous = FULL');
    if (process.platform === 'darwin') db.pragma('fullfsync = ON');
    db.exec(SCHEMA);
    this.db = db;
    if (existsSync(this.legacy)) this.migrate(db);
    return db;
  }
  private migrate(db: Database.Database): void {
    let read: { people?: unknown; invites?: unknown } = {};
    try { read = JSON.parse(readFileSync(this.legacy, 'utf8')) as typeof read; } catch { /* unreadable: nothing to move */ }
    const people = Array.isArray(read.people) ? (read.people as Person[]).filter(valid) : [];
    const invites = Array.isArray(read.invites) ? (read.invites as Invite[]).filter((i) => typeof i?.secret_sha256 === 'string' && typeof i.person === 'string' && typeof i.project === 'string' && typeof i.expires === 'number') : [];
    db.transaction(() => {
      for (const p of people) db.prepare('INSERT OR IGNORE INTO people (token_sha256, person, projects, key) VALUES (?, ?, ?, ?)').run(p.token_sha256, p.person, JSON.stringify(p.projects), p.key ?? null);
      for (const i of invites) db.prepare('INSERT OR IGNORE INTO invites (secret_sha256, person, project, expires) VALUES (?, ?, ?, ?)').run(i.secret_sha256, i.person, i.project, i.expires);
    }).immediate();
    try { renameSync(this.legacy, `${this.legacy}.moved`); } catch { /* another process moved it first */ }
  }
  /** Reads the people again, and names the forge repos they share for this thread's repoOf. */
  load(): void {
    const db = this.open(false);
    const rows = db ? db.prepare('SELECT person, token_sha256, projects, key FROM people').all() as { person: string; token_sha256: string; projects: string; key: string | null }[] : [];
    this.list = rows.map((r) => ({ person: r.person, token_sha256: r.token_sha256, projects: JSON.parse(r.projects) as string[], ...(r.key ? { key: r.key } : {}) })).filter(valid);
    this.invites = db ? db.prepare('SELECT person, secret_sha256, project, expires FROM invites WHERE expires > ?').all(Date.now()) as Invite[] : [];
    const forges = [...this.list.flatMap((p) => p.projects), ...this.invites.map((i) => i.project)];
    this.shared = new Set(forges.map(projectIdOf));
    shareProjects(forges);
  }
  /** Whether anyone besides the owner is on any project here, an invited person included: without, nothing reads or writes differently. */
  get any(): boolean { return this.list.length > 0 || this.invites.length > 0; }
  /** The person a credential belongs to, with the key it is bound to; undefined for any other value. */
  holder(token: unknown): { person: string; key: string | undefined } | undefined {
    if (typeof token !== 'string' || !token) return undefined;
    const given = digest(token);
    const found = this.list.find((p) => timingSafeEqual(Buffer.from(p.token_sha256, 'hex'), given));
    return found && { person: found.person, key: found.key };
  }
  live(token: unknown): boolean {
    if (typeof token !== 'string' || !token) return false;
    const db = this.open(false);
    return Boolean(db?.prepare('SELECT 1 FROM people WHERE token_sha256 = ?').pluck().get(digest(token).toString('hex')));
  }
  /** The IDs of the projects a person is on; the owner is on every shared project. */
  projects(person: string): Set<string> {
    return person === OWNER ? this.shared : new Set(this.list.filter((p) => p.person === person).flatMap((p) => p.projects.map(projectIdOf)));
  }
  on(project: string): string[] {
    return [OWNER, ...new Set(this.list.filter((p) => p.projects.some((forge) => projectIdOf(forge) === project)).map((p) => p.person))];
  }
  private change<T>(work: (db: Database.Database) => T): T {
    const db = this.open(true)!;
    const result = db.transaction(() => work(db)).immediate();
    this.load();
    return result;
  }
  /**
   * Adds a person to the project of a forge repo, with a new credential, returned once and kept only as its digest; a
   * person already here joins one more project and their earlier credential stops counting.
   */
  add(person: string, forge: string): { person: string; token: string; project: string } {
    named(person);
    const token = randomBytes(32).toString('base64url');
    this.change((db) => {
      const had = (db.prepare('SELECT projects FROM people WHERE person = ?').all(person) as { projects: string }[]).flatMap((r) => JSON.parse(r.projects) as string[]);
      db.prepare('DELETE FROM people WHERE person = ?').run(person);
      db.prepare('INSERT INTO people (token_sha256, person, projects, key) VALUES (?, ?, ?, NULL)').run(digest(token).toString('hex'), person, JSON.stringify([...new Set([...had, forge])]));
    });
    return { person, token, project: projectIdOf(forge) };
  }
  /** A one-time invite for a person to the project of a forge repo (#1338): its secret, returned once. */
  invite(person: string, forge: string): string {
    named(person);
    const secret = randomBytes(32).toString('base64url');
    this.change((db) => db.prepare('INSERT INTO invites (secret_sha256, person, project, expires) VALUES (?, ?, ?, ?)').run(digest(secret).toString('hex'), person, forge, Date.now() + INVITE_MS));
    return secret;
  }
  /** Spends an invite (#1338) for a new credential bound to the key `key` the joining machine proved; undefined once spent, lapsed or unknown. */
  redeem(secret: unknown, key: string): { person: string; token: string; project: string } | undefined {
    if (typeof secret !== 'string' || !secret || !this.open(false)) return undefined;
    const token = randomBytes(32).toString('base64url');
    const spent = this.change((db) => {
      const found = db.prepare('DELETE FROM invites WHERE secret_sha256 = ? AND expires > ? RETURNING person, project').get(digest(secret).toString('hex'), Date.now()) as { person: string; project: string } | undefined;
      if (found) db.prepare('INSERT INTO people (token_sha256, person, projects, key) VALUES (?, ?, ?, ?)').run(digest(token).toString('hex'), found.person, JSON.stringify([found.project]), key);
      return found;
    });
    return spent && { person: spent.person, token, project: spent.project };
  }
  /** Revokes every credential and open invite a person holds (#1338); how many there were. */
  revoke(person: string): number {
    if (!this.open(false)) return 0;
    return this.change((db) => db.prepare('DELETE FROM people WHERE person = ?').run(person).changes + db.prepare('DELETE FROM invites WHERE person = ?').run(person).changes);
  }
}

function valid(p: Person): boolean {
  return typeof p?.person === 'string' && typeof p.token_sha256 === 'string' && /^[0-9a-f]{64}$/.test(p.token_sha256) && Array.isArray(p.projects);
}

function named(person: string): void {
  if (!NAME.test(person) || person === OWNER) throw Error(`name the person as a forge login (lowercase letters, digits and dashes), not ${JSON.stringify(person)}`);
}

/**
 * Who may see an event (#1337): a project people share is seen by everyone on it; anything else is its actor's personal
 * scope, which for the owner is `you`, as before.
 */
export const scopeOf = (people: People, actor: string, project: string | undefined): string =>
  project && people.projects(OWNER).has(project) ? `repo:${project}` : actor === OWNER ? OWNER : `person:${actor}`;

/** What an invite carries (#1338): where the hub is reached, its ID, the one-time secret, and the project and person. */
interface InviteText { v: 1; address: string; hub: string; secret: string; project: string; person: string }
const INVITE_PREFIX = 'deepbuild-invite:';
export const inviteText = (invite: InviteText): string => `${INVITE_PREFIX}${Buffer.from(JSON.stringify(invite)).toString('base64url')}`;
/** An invite's text read back, or why it isn't one. */
export function inviteOf(text: string): InviteText | string {
  if (!text.startsWith(INVITE_PREFIX)) return `an invite starts ${INVITE_PREFIX}`;
  try {
    const v = JSON.parse(Buffer.from(text.slice(INVITE_PREFIX.length), 'base64url').toString('utf8')) as Partial<InviteText>;
    if (v.v === 1 && [v.address, v.hub, v.secret, v.project, v.person].every((x) => typeof x === 'string' && x)) return v as InviteText;
  } catch { /* below */ }
  return 'the invite is cut or altered: copy it again, whole';
}

export const personOf = (role: string): string | undefined => (role.startsWith('person:') ? role.slice('person:'.length) : undefined);
