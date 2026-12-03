import { expect, test } from 'vitest';
import { AC, TEST_MS, certificatePresentedFor, filterHoldingNoCredential, filterHoldingOneCredentialFor, hostAndPortOf, ipSubjectAltNamesInHex, statusOfConnectTo, stubUpstreamOnLoopback, upstreamCertificateTheFilterTrusts } from './helpers.ts';

const certificate = upstreamCertificateTheFilterTrusts();

test(`${AC.ipv6} CONNECT ::1 and CONNECT 2001:db8::1, refused as hosts no credential names, are reported as the hosts ::1 and 2001:db8::1 on port 443`, async () => {
  const filter = await filterHoldingNoCredential();
  const statuses = [await statusOfConnectTo(filter.egress, '::1'), await statusOfConnectTo(filter.egress, '2001:db8::1')];
  expect({ statuses, reported: filter.targets.map(hostAndPortOf) }).toEqual({ statuses: [403, 403], reported: [{ host: '::1', port: 443 }, { host: '2001:db8::1', port: 443 }] });
}, TEST_MS);

test(`${AC.ipv6} the certificate the filter presents for the host ::ffff:127.0.0.1 names it as the 16 bytes 00000000000000000000ffff7f000001`, async () => {
  const upstream = await stubUpstreamOnLoopback(certificate);
  const mapped = `[::ffff:127.0.0.1]:${upstream.port}`;
  const filter = await filterHoldingOneCredentialFor([mapped]);
  const presented = await certificatePresentedFor(filter.egress, mapped);
  const sixteenByteNames = typeof presented === 'number' ? [`CONNECT answered ${presented}`] : ipSubjectAltNamesInHex(presented).filter((hex) => hex.length === 32);
  expect([...new Set(sixteenByteNames)]).toEqual(['00000000000000000000ffff7f000001']);
}, TEST_MS);
