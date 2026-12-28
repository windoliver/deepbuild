import { describe, expect, it } from 'vitest';
import { credentialAt, eraseCredential, keyOf, targetOf, throughTheHelperOnly, utf8Hex, windowsSecretStore, writeCredential } from './windows.ts';

const B1 = 'B1 #5309.daac7d12';
const B2 = 'B2 #5309.19051a0a';
const VALUE = 'mk/test+51f0c9= "quoted" and \\ spaced é';
const OTHER = 'mk/second+7a21=';

describe(`${B1} the helper's Credential Manager store on Windows`, () => {
  it(`${B1} on Windows, the store keeps a value as a generic local-machine credential with TargetName deepbuild.secret/<key>, UserName <key> and the value's UTF-8 bytes, replaces it on a second set and removes it on delete, spawning nothing but dist/helper and putting the value on no command line`, async () => {
    const store = await windowsSecretStore();
    const key = keyOf('kept');
    try {
      await throughTheHelperOnly(() => store.set(key, VALUE), [VALUE]);
      expect(credentialAt(targetOf(key))).toEqual({ Found: true, Type: 1, Persist: 2, TargetName: targetOf(key), UserName: key, Blob: utf8Hex(VALUE) });
      await throughTheHelperOnly(() => store.set(key, OTHER), [VALUE, OTHER]);
      expect(credentialAt(targetOf(key)).Blob, 'a second set replaces the value').toBe(utf8Hex(OTHER));
      await throughTheHelperOnly(() => store.delete(key), [VALUE, OTHER]);
      expect(credentialAt(targetOf(key)).Found, 'delete removes the credential').toBe(false);
    } finally {
      eraseCredential(targetOf(key));
    }
  });

  it(`${B1} on Windows, get reads the value another program wrote with CredWriteW as a generic credential with TargetName deepbuild.secret/<key> and UserName <key>, spawning nothing but dist/helper and putting the value on no command line`, async () => {
    const store = await windowsSecretStore();
    const key = keyOf('written-outside');
    try {
      writeCredential(targetOf(key), key, VALUE);
      expect(await throughTheHelperOnly(() => store.get(key), [VALUE])).toBe(VALUE);
    } finally {
      eraseCredential(targetOf(key));
    }
  });
});

describe(`${B2} osSecrets() on win32`, () => {
  it(`${B2} on Windows, osSecrets() keeps a source's secret in the Credential Manager: a key nothing holds reads undefined, a set value reads back and CredReadW finds it, and after delete it reads undefined, CredReadW finds nothing and a second delete resolves`, async () => {
    const store = await windowsSecretStore();
    const key = keyOf('source');
    try {
      await expect(store.get(key), 'a key nothing holds').resolves.toBeUndefined();
      await expect(store.set(key, VALUE), 'set').resolves.toBeUndefined();
      await expect(store.get(key), 'get after set').resolves.toBe(VALUE);
      expect(credentialAt(targetOf(key)).Blob, "the Credential Manager's blob after set").toBe(utf8Hex(VALUE));
      await expect(store.delete(key), 'delete').resolves.toBeUndefined();
      await expect(store.get(key), 'get after delete').resolves.toBeUndefined();
      expect(credentialAt(targetOf(key)).Found, 'the credential after delete').toBe(false);
      await expect(store.delete(key), 'delete of a key nothing holds').resolves.toBeUndefined();
    } finally {
      eraseCredential(targetOf(key));
    }
  });
});
