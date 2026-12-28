import { BlockList, isIP } from 'node:net';

const NEVER = new BlockList();
for (const [net, bits] of [['169.254.0.0', 16], ['0.0.0.0', 8], ['100.100.100.200', 32]] as const) NEVER.addSubnet(net, bits, 'ipv4');
for (const [net, bits] of [['fe80::', 10], ['fd00:ec2::254', 128], ['::', 128], ['64:ff9b::', 96], ['64:ff9b:1::', 48], ['2002::', 16], ['2001::', 32]] as const) NEVER.addSubnet(net, bits, 'ipv6');

const LOOPBACK = new BlockList();
LOOPBACK.addSubnet('127.0.0.0', 8, 'ipv4');
LOOPBACK.addAddress('::1', 'ipv6');

const PRIVATE = new BlockList();
for (const [net, bits] of [['10.0.0.0', 8], ['172.16.0.0', 12], ['192.168.0.0', 16], ['100.64.0.0', 10], ['192.0.0.0', 24], ['198.18.0.0', 15], ['224.0.0.0', 3]] as const) PRIVATE.addSubnet(net, bits, 'ipv4');
for (const [net, bits] of [['fc00::', 7], ['ff00::', 8], ['2001:db8::', 32]] as const) PRIVATE.addSubnet(net, bits, 'ipv6');

type TargetReach = 'public' | 'private' | 'loopback' | 'never';

export function reachOf(address: string): TargetReach {
  const v4 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address)?.[1];
  if (v4) return reachOf(v4);
  const family = isIP(address);
  if (!family) return 'never';
  const type = family === 4 ? 'ipv4' : 'ipv6';
  if (NEVER.check(address, type)) return 'never';
  if (LOOPBACK.check(address, type)) return 'loopback';
  return PRIVATE.check(address, type) ? 'private' : 'public';
}
