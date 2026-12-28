import { expect, test } from 'vitest';
import { AC, TEST_MS, answerThroughTunnel, filterHoldingOneCredentialFor, stubUpstreamOnLoopback, upstreamCertificateTheFilterTrusts } from './helpers.ts';

const certificate = upstreamCertificateTheFilterTrusts();

test(`${AC.headerName} a request whose header name holds the stand-in (X-<stand-in>: 1) is answered 403, reported as stand-in-in-header-name and never sent upstream`, async () => {
  const upstream = await stubUpstreamOnLoopback(certificate);
  const allowed = `127.0.0.1:${upstream.port}`;
  const filter = await filterHoldingOneCredentialFor([allowed]);

  const answer = await answerThroughTunnel(filter.egress, allowed, ['GET /v1/items HTTP/1.1', `Host: ${allowed}`, `X-${filter.standIn}: 1`]);
  expect({ status: answer.status, refused: filter.refused, upstream: upstream.received }).toEqual({ status: 403, refused: ['stand-in-in-header-name'], upstream: [] });
}, TEST_MS);
