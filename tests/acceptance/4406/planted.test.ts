import { expect, test } from 'vitest';
import { AC, TEST_MS, answerThroughTunnel, filterHoldingOneCredentialFor, stubUpstreamOnLoopback, upstreamCertificateTheFilterTrusts } from './helpers.ts';

const certificate = upstreamCertificateTheFilterTrusts();

test(`${AC.planted} one filter does what a planted egress.ts without the Host-vs-target check or without the header-name check cannot: it answers 403 to Host: other.example with a valid stand-in and to a stand-in in a header name, reports host-mismatch then stand-in-in-header-name, and sends neither upstream`, async () => {
  const upstream = await stubUpstreamOnLoopback(certificate);
  const allowed = `127.0.0.1:${upstream.port}`;
  const filter = await filterHoldingOneCredentialFor([allowed]);

  const fronted = await answerThroughTunnel(filter.egress, allowed, ['GET /v1/items HTTP/1.1', 'Host: other.example', `Authorization: Bearer ${filter.standIn}`]);
  const named = await answerThroughTunnel(filter.egress, allowed, ['GET /v1/items HTTP/1.1', `Host: ${allowed}`, `X-${filter.standIn}: 1`]);
  expect({ statuses: [fronted.status, named.status], refused: filter.refused, upstream: upstream.received }).toEqual({ statuses: [403, 403], refused: ['host-mismatch', 'stand-in-in-header-name'], upstream: [] });
}, TEST_MS);
