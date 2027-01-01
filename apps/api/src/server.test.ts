import { describe, expect, it } from 'vitest';
import { createApiServer } from './server';

describe('@speed-motion/api', () => {
  it('uploads and retrieves an asset with S3/local fallback', async () => {
    const server = createApiServer();
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;

    try {
      const svg = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/></svg>';
      const up = await fetch(`http://127.0.0.1:${port}/api/assets/upload`, {
        method: 'POST',
        headers: {
          'x-file-name': encodeURIComponent('badge.svg'),
          'x-file-mime': 'image/svg+xml',
          'x-asset-kind': 'svg',
          'x-asset-width': '24',
          'x-asset-height': '24',
        },
        body: svg,
      });
      expect(up.status).toBe(201);
      const data = (await up.json()) as { asset: { id: string; url: string; kind: string } };
      expect(data.asset.kind).toBe('svg');

      const fileRes = await fetch(`http://127.0.0.1:${port}${data.asset.url}`);
      expect(fileRes.status).toBe(200);
      expect(await fileRes.text()).toBe(svg);

      const listRes = await fetch(`http://127.0.0.1:${port}/api/assets`);
      expect(listRes.status).toBe(200);
      const listData = (await listRes.json()) as { assets: Array<{ id: string }> };
      expect(listData.assets.some((a) => a.id === data.asset.id)).toBe(true);
    } finally {
      server.close();
    }
  });
});
