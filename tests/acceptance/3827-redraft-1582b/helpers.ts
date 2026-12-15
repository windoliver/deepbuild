import { join, relative } from 'node:path';
import { afterAll } from 'vitest';
import { channelPackage, removeChannelPackages, type ChannelName } from '../65-redraft-1582b/channels.ts';
import { JOBS, REPO, SOURCES } from '../3827/helpers.ts';

export * from '../3827/helpers.ts';

const underPackages = (folder: string): string => relative(join(REPO, 'packages'), folder);
const CHANNEL_NAMES: readonly ChannelName[] = ['chat', 'email', 'paseo', 'text'];

export const CHANNELS = CHANNEL_NAMES.map((name) => underPackages(channelPackage(name)));
export const SHIPPED = [...CHANNELS, ...JOBS, ...SOURCES];

afterAll(removeChannelPackages, 120_000);
