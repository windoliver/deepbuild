import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { KTX2_REFUSED, mapped, ramp16 } from './fixtures.mjs';
import { admitted, brief, contentsOf, decodedMap, judgeFails, judgePasses, ktx2, names, none, probeOne, rowAt, tidy, TEST_MS } from './helpers.mjs';

after(tidy);

function ktxProblems(entry, field, value) {
  if (admitted(entry) || entry?.code === undefined) return [`the probe admits the base color map with ${field} ${value}, where it must refuse it: ${brief(entry, 400)}`];
  const text = `${entry.what ?? ''} ${entry.path ?? ''}`;
  return names(text, field, value) ? [] : [`the refusal (${entry.code}) doesn't name the header field ${field} and its value ${value}: ${brief(text, 400)}`];
}

test('AC3 #1995.5744d410 a base color map in KTX2 with layerCount 4, faceCount 6, pixelDepth 2 or a block format the transcoder doesn\'t read is each refused, naming the header field and its value', { timeout: TEST_MS }, () => {
  judgePasses(ktxProblems({ code: 'unreadable_image', path: '/images/0', what: 'image 0: a KTX2 with layerCount 4' }, 'layerCount', 4), 'the right refusal');
  judgeFails(ktxProblems({ code: undefined, errors: [], probe: { mesh: {} } }, 'layerCount', 4), 'admits', 'a decoder that reads the first layer and admits the file');
  judgeFails(ktxProblems({ code: 'unreadable_image', path: '/images/0', what: 'image 0: a KTX2 map with layers, faces or frames' }, 'layerCount', 4), 'layerCount', 'a refusal that names no field');
  judgeFails(ktxProblems({ code: 'unreadable_image', path: '/images/0', what: 'image 0: layerCount 44' }, 'layerCount', 4), 'layerCount', 'a refusal that names another value');

  const control = probeOne(mapped(ktx2(), 'image/ktx2'), 'ktx2-plain');
  assert.ok(admitted(control), `the same material with a plain 8 px UASTC KTX2 of one layer, one face and no depth is admitted: ${brief(control, 500)}`);
  const failures = KTX2_REFUSED.flatMap(({ field, value, bytes }) => ktxProblems(probeOne(mapped(bytes(), 'image/ktx2'), `ktx2-${field}`), field, value));
  none(failures, 'each KTX2 map is refused, naming its header field and value');
});

const IMAGE = '/images/0';

function rampProblems(decoded, rows) {
  if (Number.isInteger(decoded?.distinct) && decoded.distinct > 256) return [];
  const row = rowAt(rows, IMAGE);
  const said = row?.state === 'dropped' && typeof row.why === 'string' && /16\D{1,24}8(?!\d)/.test(row.why);
  return said ? [] : [`the image ${IMAGE} (ramp16) decodes to ${decoded?.distinct ?? 'no'} distinct values in ${decoded?.format ?? 'no format'} (${brief(decoded ?? null, 200)}), and the import receipt has no dropped row for it reading 16 bits to 8: ${brief(row ?? null, 300)}`];
}

test('AC3 #1995.5744d410 a 16-bit PNG ramp of 65,536 levels decodes to more than 256 distinct values, or its import receipt has a dropped row reading 16 bits to 8', { timeout: TEST_MS }, () => {
  judgePasses(rampProblems({ format: 'rgba16unorm', distinct: 65_536 }, []), 'a decoder that keeps 16 bits');
  judgePasses(rampProblems({ format: 'rgba8unorm', distinct: 256 }, [{ path: IMAGE, kind: 'image', state: 'dropped', why: 'narrowed from 16 bits to 8' }]), 'a narrowing listed as a dropped row');
  judgeFails(rampProblems({ format: 'rgba8unorm', distinct: 256 }, [{ path: IMAGE, kind: 'image', state: 'kept', why: '' }]), IMAGE, 'a decoder that narrows without the row');

  const bytes = ramp16();
  assert.ok(bytes[24] === 16 && bytes[25] === 0, 'the fixture is a 16-bit grayscale PNG');
  const entry = probeOne(mapped(bytes, 'image/png'), 'ramp16');
  assert.ok(admitted(entry), `the material with the 16-bit ramp is admitted: ${brief(entry, 500)}`);
  const decoded = decodedMap(bytes, 'ramp16.png');
  assert.ok(!('refused' in decoded), `the texture decoder refuses the 16-bit ramp: ${brief(decoded)}`);
  none(rampProblems(decoded, contentsOf(entry, 'the 16-bit ramp')), 'the 16-bit ramp stays 16 bits or its narrowing is a dropped row');
});
