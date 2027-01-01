import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApiServer } from './server';

const server = createApiServer();
let portNumber = 0;
let base = '';

beforeAll(async () => {
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', () => ok()));
  portNumber = (server.address() as AddressInfo).port;
  base = `http://127.0.0.1:${portNumber}`;
});
afterAll(() => void server.close());

const send = (headers: Record<string, string>, body = 'x') => fetch(`${base}/api/assets/upload`, { method: 'POST', headers, body });

describe('API security', () => {
  it('refuses another site and an outside domain, accepts the editor', async () => {
    const svg = { 'x-asset-kind': 'svg', 'x-file-mime': 'image/svg+xml' };
    expect((await send({ ...svg, Origin: 'https://site-qualquer.example' })).status).toBe(403);
    expect((await send({ ...svg, Origin: 'null' })).status).toBe(403);
    const editor = await send({ ...svg, Origin: 'http://localhost:5173' });
    expect(editor.status).toBe(201);
    expect(editor.headers.get('access-control-allow-origin')).toBeNull();

    const fake = await new Promise<number>((ok) => http.get({ port: portNumber, path: '/api/assets', headers: { Host: 'attacker.example' } }, (r) => ok(r.statusCode!)));
    expect(fake).toBe(403);
  });

  it('does not accept a page disguised as a file', async () => {
    expect((await send({ 'x-asset-kind': 'image', 'x-file-mime': 'text/html' })).status).toBe(415);
    expect((await send({ 'x-asset-kind': 'qualquer' })).status).toBe(400);
  });

  it('serves files without letting them run', async () => {
    const r = await send({ 'x-asset-kind': 'svg', 'x-file-mime': 'image/svg+xml' }, '<svg><script>alert(1)</script></svg>');
    const { asset } = (await r.json()) as { asset: { url: string } };
    const file = await fetch(base + asset.url);
    expect(file.headers.get('x-content-type-options')).toBe('nosniff');
    expect(file.headers.get('content-security-policy')).toContain('sandbox');
  });

  it('a malformed request does not take the server down', async () => {
    expect((await fetch(`${base}/api/projects/x`, { method: 'PUT', body: '{' })).status).toBe(400);
    expect((await fetch(`${base}/api/projects/x`, { method: 'PUT', body: '{}' })).status).toBe(400);
    expect((await fetch(`${base}/api/assets/file/%E0%A4%A`)).status).toBe(400);
    expect((await fetch(`${base}/api/assets/file/..%2F..%2F.env`)).status).toBe(404);
    expect((await send({ 'x-file-name': '%E0%A4%A', 'x-asset-kind': 'svg' })).status).toBe(400);
    expect((await fetch(`${base}/api/health`)).status).toBe(200);
  });

  it('limits the size', async () => {
    const r = await fetch(`${base}/api/projects/x`, { method: 'PUT', body: Buffer.alloc(11 * 1024 * 1024) });
    expect(r.status).toBe(413);
  });
});
