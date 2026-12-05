import fc from 'fast-check';
import { expect, it } from 'vitest';
import { reachOf } from '../src/gateway-targets.js';

const octet = fc.integer({ min: 0, max: 255 });
const v4 = (a: number, b: number, c: number, d: number): string => `${a}.${b}.${c}.${d}`;

it('every link-local IPv4 address, the cloud metadata ones among them, is never a webhook target, mapped into IPv6 too', () => {
  fc.assert(fc.property(octet, octet, (c, d) => {
    expect(reachOf(v4(169, 254, c, d))).toBe('never');
    expect(reachOf(`::ffff:${v4(169, 254, c, d)}`)).toBe('never');
  }));
  for (const address of ['169.254.169.254', 'fe80::1', 'fd00:ec2::254', '100.100.100.200', '0.0.0.0', '::', 'not-an-ip', '64:ff9b::a9fe:a9fe', '64:ff9b:1::a9fe:a9fe', '2002:a9fe:a9fe::1', '2001:0:a9fe:a9fe::1']) expect(reachOf(address), address).toBe('never');
});

it('loopback, private and public addresses each read as their own reach', () => {
  fc.assert(fc.property(octet, octet, octet, (b, c, d) => {
    expect(reachOf(v4(127, b, c, d))).toBe('loopback');
    expect(reachOf(v4(10, b, c, d))).toBe('private');
  }));
  expect(reachOf('::1')).toBe('loopback');
  for (const address of ['192.168.1.20', '172.16.0.1', '172.31.255.255', '100.64.0.1', 'fd12::1', '::ffff:10.0.0.1']) expect(reachOf(address), address).toBe('private');
  for (const address of ['93.184.215.14', '172.32.0.1', '2606:4700::1111', '::ffff:8.8.8.8']) expect(reachOf(address), address).toBe('public');
});
