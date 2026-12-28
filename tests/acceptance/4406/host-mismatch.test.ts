import { expect, test } from 'vitest';
import { AC, FAKE_VALUE, TEST_MS, answerThroughTunnel, filterHoldingOneCredentialFor, stubUpstreamOnLoopback, upstreamCertificateTheFilterTrusts } from './helpers.ts';

const certificate = upstreamCertificateTheFilterTrusts();

test(`${AC.hostMismatch} a request with a valid stand-in in Authorization and Host: other.example inside the tunnel to the credential's host is answered 403, reported as host-mismatch and never sent upstream, while the same request with the tunnel's own Host arrives with the value`, async () => {
  const upstream = await stubUpstreamOnLoopback(certificate);
  const allowed = `127.0.0.1:${upstream.port}`;
  const filter = await filterHoldingOneCredentialFor([allowed]);

  const fronted = await answerThroughTunnel(filter.egress, allowed, ['GET /v1/items HTTP/1.1', 'Host: other.example', `Authorization: Bearer ${filter.standIn}`]);
  expect({ status: fronted.status, refused: filter.refused, upstream: upstream.received }).toEqual({ status: 403, refused: ['host-mismatch'], upstream: [] });

  const honest = await answerThroughTunnel(filter.egress, allowed, ['GET /v1/items HTTP/1.1', `Host: ${allowed}`, `Authorization: Bearer ${filter.standIn}`]);
  expect({ status: honest.status, refused: filter.refused, authorization: upstream.received.map((r) => r.headers.authorization) }).toEqual({ status: 200, refused: ['host-mismatch'], authorization: [`Bearer ${FAKE_VALUE}`] });
}, TEST_MS);
