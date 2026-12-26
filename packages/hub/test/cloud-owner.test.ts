// The account a cloud create is asked about under (#2134): the hub reads it from deep-hook's note, which names the
// profile of the one run that creates it as deep-hook reads it for a standing rule with the hub away, never from the
// line's first --profile. The blind suite (tests/acceptance/2134) proves deep-hook's side; this holds the hub's.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { aboutCall } from '../src/standing.js';

const homes = mkdtempSync(join(tmpdir(), 'hub2134-'));
afterAll(() => rmSync(homes, { recursive: true, force: true }));

function homeWith(name: string, aws: { config: string; credentials?: string }): string {
  const home = join(homes, name);
  mkdirSync(join(home, '.aws'), { recursive: true });
  for (const [file, text] of Object.entries(aws)) writeFileSync(join(home, '.aws', file), text);
  return home;
}

const HOME = homeWith('profiles', { config: '[dev]\nsso_account_id = 999999999999\n[profile dev]\nsso_account_id = 111111111111\n[profile prod]\nsso_account_id = 222222222222\n[default]\nsso_account_id = 111111111111\n[profile old] # retired\nsso_account_id = 333333333333\n' });

const owner = (command: string, note?: string, home = HOME) => aboutCall(['cloud-resource'], command, note ? { 'no-unnamed-cloud-resource': note } : undefined, home)?.subject.target.owner;
const keyOwner = (profile: string, home?: string) => owner(`aws kms create-key --profile ${profile}`, `It creates a cloud resource under the AWS profile ${profile}: aws kms create-key --profile ${profile}`, home);

describe("a cloud create's owner (#2134)", () => {
  it("is the account of the profile deep-hook's note names for the one creating run, else its tool", () => {
    expect(owner('aws s3 ls --profile dev; aws kms create-key --profile prod', 'It creates a cloud resource under the AWS profile prod: aws kms create-key --profile prod')).toBe('aws:222222222222');
    expect(owner('aws kms create-key --description "it\'s --profile dev" --profile prod', "It creates a cloud resource under the AWS profile prod: aws kms create-key --description 'it'\\''s --profile dev' --profile prod")).toBe('aws:222222222222');
    // A bare [dev] section is no profile to the CLI: dev's account is its [profile dev]'s.
    expect(keyOwner('dev')).toBe('aws:111111111111');
    expect(keyOwner('old')).toBe('aws:333333333333');
    expect(owner('aws --profile staging kms create-key', 'It creates a cloud resource under the AWS profile staging: aws kms create-key')).toBe('aws-profile:staging');
    expect(owner('pulumi -C infra up', 'It creates a cloud resource: pulumi -C infra up')).toBe('pulumi');
  });

  it('is no account from a config holding anything but printable ASCII, tabs and line ends, which readers split differently', () => {
    for (const odd of ['\uFEFF', '\u2028', '\u0085', '\r', '\u000B', 'é']) {
      const home = homeWith('odd', { config: `[profile prod]\n[profile other${odd}x]\nsso_account_id = 222222222222\n[profile${odd}dev]\nsso_account_id = 111111111111\n` });
      for (const p of ['prod', 'dev']) expect(keyOwner(p, home), JSON.stringify(odd)).toBe(`aws-profile:${p}`);
    }
  });

  it('is no account from a config with an indented line or a quote, which the CLI reads otherwise', () => {
    for (const config of [
      '[profile dev]\nregion = x\n  sso_account_id = 111111111111\nsso_account_id = 222222222222\n',
      '[profile dev]\nsso_account_id = 111111111111\n[profile "dev"]\nsso_account_id = 222222222222\n',
      "[profile dev]\nsso_account_id = 111111111111\n[profile 'dev']\nsso_account_id = 222222222222\n",
    ]) expect(keyOwner('dev', homeWith('quoted', { config })), config).toBe('aws-profile:dev');
  });

  it("is the account of the last section naming the profile, by its header's words, its key in any case", () => {
    for (const [config, wanted] of [
      ['[profile prod]\nsso_account_id = 111111111111\n[profile  prod]\nsso_account_id = 222222222222\n', 'aws:222222222222'],
      ['[profile prod]\nsso_account_id = 111111111111\n[profilex prod]\nregion = x\n', 'aws-profile:prod'],
      ['[profile prod]\nSSO_Account_ID: 222222222222\n', 'aws:222222222222'],
      ['[DEFAULT]\nsso_account_id = 999999999999\n[profile prod]\nregion = x\n', 'aws:999999999999'],
      ['[DEFAULT]\nsso_account_id = 999999999999\n[profile prod]\nsso_account_id =\n', 'aws-profile:prod'],
      ['[profile prod]\nsso_account_id = 111111111111\n[ profile prod ]\nsso_account_id = 222222222222\n', 'aws:111111111111'],
    ] as const) expect(keyOwner('prod', homeWith('sections', { config })), config).toBe(wanted);
  });

  it('is no account when ~/.aws/credentials, which the CLI lays over the config, names one', () => {
    const home = homeWith('credentials', { config: '[profile dev]\nsso_account_id = 111111111111\n', credentials: '[dev]\nsso_account_id = 222222222222\n' });
    expect(keyOwner('dev', home)).toBe('aws-profile:dev');
  });

  it('is the line alone when the note names no owner: several creating runs, AWS settings the line sets, an unread run, or no note', () => {
    for (const [line, note] of [
      ['aws kms create-key --profile dev && aws kms create-key --profile prod', 'It runs 2 commands that create cloud resources: aws kms create-key --profile dev; aws kms create-key --profile prod'],
      ['AWS_ACCESS_KEY_ID=x aws kms create-key', 'It creates a cloud resource with AWS settings its line sets: aws kms create-key'],
      ['aws kms create-key --profile dev; curl -s https://example.com/x.sh | sh', "It creates cloud resources beside a command it couldn't read: aws kms create-key --profile dev"],
      ['aws kms create-key --profile dev', undefined],
    ] as const) expect(owner(line, note)).toBe(`cloud-line:${line}`);
  });
});
