import { describe, expect, it } from 'vitest';
import { fetchFromPublicWeb, publicLookup } from './site';

// IP literals and localhost resolve without touching the network
const resolve = (host: string) =>
  new Promise<string>((ok, fail) => publicLookup(host, {}, (error, address) => (error ? fail(error) : ok(String(address)))));

describe('connection-time DNS check', () => {
  it.each(['localhost', '127.0.0.1', '10.0.0.5', '169.254.169.254', '::1'])('refuses %s', async (host) => {
    await expect(resolve(host)).rejects.toThrow('blocked address');
  });

  it('lets a public address through', async () => {
    await expect(resolve('8.8.8.8')).resolves.toBe('8.8.8.8');
  });

  it('refuses to connect when the name points to this machine', async () => {
    const error = await fetchFromPublicWeb('http://localhost:45871/', {}).then(() => null, (e: Error & { cause?: Error }) => e);
    expect(error?.cause?.message).toContain('blocked address');
  });
});
