import { describe, expect, it } from 'vitest';
import { failsNaming, none } from '../549/helpers.ts';
import { AC, datagramDesignFindings, readDesign } from './helpers.ts';

describe(`${AC[1]} the design names the datagram transport under Relay protocol`, () => {
  it(`${AC[1]} Relay protocol names a datagram transport other than relay@2, how the app and the web player negotiate it, and its fallback to the WebSocket`, () => {
    none(datagramDesignFindings(readDesign()), 'the design under Relay protocol');
  });

  it(`${AC[1]} (planted) a design that calls the transport relay@2, one that gives it no fallback and one that names no transport are each caught`, () => {
    const design = readDesign();
    const without = (kept: (line: string) => boolean): string => design.split('\n').filter(kept).join('\n');
    failsNaming(datagramDesignFindings(design.replaceAll('relay-datagram@1', 'relay@2')), [/relay@2, a relay protocol's own name/], 'the design that calls it relay@2');
    failsNaming(datagramDesignFindings(without((l) => !/fallback|falls back/i.test(l))), [/no fallback to the WebSocket/], 'the design with no fallback');
    expect(datagramDesignFindings(without((l) => !/datagram transport/i.test(l))), 'the design that names no transport').toEqual(['Relay protocol names no datagram transport']);
  });
});
