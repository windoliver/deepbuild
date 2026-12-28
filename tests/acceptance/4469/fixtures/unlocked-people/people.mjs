import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const digest = (token) => createHash('sha256').update(token).digest();
const INVITE_MS = 24 * 3_600_000;

export class People {
  list = [];
  invites = [];
  constructor(dir) {
    this.file = join(dir, 'people.json');
    this.load();
  }
  load() {
    let read = {};
    try { read = JSON.parse(readFileSync(this.file, 'utf8')); } catch { read = {}; }
    this.list = Array.isArray(read.people) ? read.people : [];
    this.invites = Array.isArray(read.invites) ? read.invites.filter((i) => i.expires > Date.now()) : [];
  }
  holder(token) {
    if (typeof token !== 'string' || !token) return undefined;
    const given = digest(token);
    const found = this.list.find((p) => timingSafeEqual(Buffer.from(p.token_sha256, 'hex'), given));
    return found && { person: found.person, key: found.key };
  }
  save(list, invites) {
    const tmp = `${this.file}.${process.pid}`;
    writeFileSync(tmp, `${JSON.stringify({ v: 1, people: list, invites }, null, 2)}\n`, { mode: 0o600 });
    renameSync(tmp, this.file);
    this.load();
  }
  invite(person, forge) {
    const secret = randomBytes(32).toString('base64url');
    this.save(this.list, [...this.invites, { person, secret_sha256: digest(secret).toString('hex'), project: forge, expires: Date.now() + INVITE_MS }]);
    return secret;
  }
  redeem(secret, key) {
    if (typeof secret !== 'string' || !secret) return undefined;
    this.load();
    const given = digest(secret);
    const found = this.invites.find((i) => timingSafeEqual(Buffer.from(i.secret_sha256, 'hex'), given));
    if (!found) return undefined;
    const token = randomBytes(32).toString('base64url');
    this.save([...this.list, { person: found.person, token_sha256: digest(token).toString('hex'), projects: [found.project], key }], this.invites.filter((i) => i !== found));
    return { person: found.person, token, project: found.project };
  }
}
