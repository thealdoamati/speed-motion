import './env';
import http from 'node:http';
import crypto from 'node:crypto';
import { prisma } from '@speed-motion/db';
import { InvalidUnderstandRequest, InvalidScriptRequest, InvalidRequest, readAdjustRequest, readUnderstandRequest, readScriptRequest } from '@speed-motion/ai';
import { AssetSchema, ProjectDataSchema, type Asset } from '@speed-motion/schema';
import { adjust, describe, understand, rateLimiter, writeScript, type CallModel } from './ai';
import { AssetStorage } from './s3';
import {
  HttpError,
  FILE_LIMIT,
  JSON_LIMIT,
  AI_REQUEST_LIMIT,
  fileHeaders,
  isValidKey,
  checkRequest,
  isValidId,
  readBody,
  fileType,
} from './security';

/** The body of the describe route: a thumbnail as text, with slack over its limit. */
const THUMBNAIL_BODY_LIMIT = 320 * 1024;

const storage = new AssetStorage();

// In-memory fallback store when PostgreSQL is offline
const memoryAssets = new Map<string, Asset>();
const memoryProjects = new Map<string, unknown>();

function sendJson(res: http.ServerResponse, status: number, payload: unknown) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'X-Content-Type-Options': 'nosniff' });
  res.end(JSON.stringify(payload));
}

/** A malformed request becomes 400; the rest stays in the terminal, with no details for the caller. */
function respondError(res: http.ServerResponse, error: unknown) {
  if (error instanceof InvalidRequest || error instanceof InvalidScriptRequest || error instanceof InvalidUnderstandRequest) error = new HttpError(400, error.message);
  const malformed = error instanceof SyntaxError || error instanceof URIError || (error as Error)?.name === 'ZodError';
  const status = error instanceof HttpError ? error.status : malformed ? 400 : 500;
  if (status === 500) console.error('[speed-motion/api]', error);
  if (res.headersSent) return res.end();
  sendJson(res, status, { error: error instanceof HttpError ? error.message : status === 400 ? 'Invalid request.' : 'Server error.' });
}

function toPrismaKind(kind: Asset['kind']): 'SVG' | 'IMAGE' | 'AUDIO' | 'FONT' {
  switch (kind) {
    case 'svg':
      return 'SVG';
    case 'audio':
      return 'AUDIO';
    case 'font':
      return 'FONT';
    default:
      return 'IMAGE';
  }
}

/** `template` exists for tests: without it, the AI route uses the real provider. */
export function createApiServer(options: { model?: CallModel } = {}) {
  const ai = { model: options.model, limit: rateLimiter() };
  return http.createServer((req, res) => void handleRequest(req, res, ai).catch((error) => respondError(res, error)));
}

async function handleRequest(req: http.IncomingMessage, res: http.ServerResponse, ai: { model?: CallModel; limit: () => void }) {
  checkRequest(req);

  const url = new URL(req.url || '/', 'http://localhost');

  if (req.method === 'GET' && url.pathname === '/api/health') {
    sendJson(res, 200, { ok: true, bucket: storage.bucket });
    return;
  }

  // List reusable assets
  if (req.method === 'GET' && url.pathname === '/api/assets') {
    try {
      const rows = await prisma.asset.findMany({ orderBy: { createdAt: 'desc' } });
      const mapped: Asset[] = rows.map((r) => ({
        id: r.id,
        name: r.name,
        kind: r.kind.toLowerCase() as Asset['kind'],
        mimeType: r.mimeType,
        sizeBytes: r.sizeBytes,
        s3Key: r.s3Key,
        url: r.url,
        width: r.width,
        height: r.height,
        durationSec: r.durationSec,
        waveformPeaks: Array.isArray(r.waveformPeaks)
          ? (r.waveformPeaks as number[])
          : null,
        fontFamily: r.fontFamily,
        createdAt: r.createdAt.toISOString(),
      }));
      sendJson(res, 200, { assets: mapped });
    } catch {
      sendJson(res, 200, { assets: Array.from(memoryAssets.values()) });
    }
    return;
  }

  // Stream asset binary from S3/MinIO or fallback cache
  if (req.method === 'GET' && url.pathname.startsWith('/api/assets/file/')) {
    const encodedKey = url.pathname.replace('/api/assets/file/', '');
    const key = decodeURIComponent(encodedKey);
    const obj = isValidKey(key) ? await storage.getObject(key) : null;
    if (!obj) {
      sendJson(res, 404, { error: 'Asset not found' });
      return;
    }
    res.writeHead(200, {
      ...fileHeaders(obj.contentType),
      'Content-Length': obj.body.length,
      'Cache-Control': 'private, max-age=31536000',
    });
    res.end(obj.body);
    return;
  }

  // Upload binary asset to S3 (MinIO) + persist metadata in Postgres
  if (req.method === 'POST' && url.pathname === '/api/assets/upload') {
    const body = await readBody(req, FILE_LIMIT);
    const rawName = decodeURIComponent(String(req.headers['x-file-name'] || 'asset'));
    const kind = String(req.headers['x-asset-kind'] || 'image') as Asset['kind'];
    const mimeType = fileType(kind, String(req.headers['x-file-mime'] || 'application/octet-stream'));
    const width = req.headers['x-asset-width'] ? Number(req.headers['x-asset-width']) : null;
    const height = req.headers['x-asset-height'] ? Number(req.headers['x-asset-height']) : null;
    const durationSec = req.headers['x-asset-duration']
      ? Number(req.headers['x-asset-duration'])
      : null;
    const fontFamily = req.headers['x-font-family']
      ? decodeURIComponent(String(req.headers['x-font-family']))
      : null;
    let waveformPeaks: number[] | null = null;
    if (req.headers['x-waveform-peaks']) {
      try {
        waveformPeaks = JSON.parse(String(req.headers['x-waveform-peaks']));
      } catch {
        waveformPeaks = null;
      }
    }

    const id = `asset_${crypto.randomUUID().slice(0, 10)}`;
    const s3Key = `${kind}/${id}_${rawName.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
    const stored = await storage.putObject(s3Key, body, mimeType);

    const asset: Asset = AssetSchema.parse({
      id,
      name: rawName,
      kind,
      mimeType,
      sizeBytes: body.length,
      s3Key,
      url: stored.url,
      width: Number.isFinite(width) ? width : null,
      height: Number.isFinite(height) ? height : null,
      durationSec: Number.isFinite(durationSec) ? durationSec : null,
      waveformPeaks,
      fontFamily,
      createdAt: new Date().toISOString(),
    });

    try {
      await prisma.asset.create({
        data: {
          id: asset.id,
          name: asset.name,
          kind: toPrismaKind(asset.kind),
          mimeType: asset.mimeType,
          sizeBytes: asset.sizeBytes,
          s3Bucket: storage.bucket,
          s3Key: asset.s3Key,
          url: asset.url,
          width: asset.width ?? null,
          height: asset.height ?? null,
          durationSec: asset.durationSec ?? null,
          waveformPeaks: asset.waveformPeaks ?? undefined,
          fontFamily: asset.fontFamily ?? null,
        },
      });
    } catch {
      memoryAssets.set(asset.id, asset);
    }

    sendJson(res, 201, { asset, storage: stored.storage });
    return;
  }

  // Save project snapshot (compositions, styles, fonts)
  if (req.method === 'PUT' && url.pathname.startsWith('/api/projects/')) {
    const id = url.pathname.replace('/api/projects/', '');
    if (!isValidId(id)) throw new HttpError(400, 'Invalid project identifier.');
    const raw = (await readBody(req, JSON_LIMIT)).toString('utf8');
    const parsed = ProjectDataSchema.parse(JSON.parse(raw));
    try {
      await prisma.project.upsert({
        where: { id },
        update: {
          name: parsed.name,
          mainCompositionId: parsed.mainCompositionId,
          favoriteFonts: parsed.favoriteFonts,
          recentFonts: parsed.recentFonts,
        },
        create: {
          id,
          name: parsed.name,
          mainCompositionId: parsed.mainCompositionId,
          favoriteFonts: parsed.favoriteFonts,
          recentFonts: parsed.recentFonts,
        },
      });
      for (const comp of parsed.compositions) {
        await prisma.composition.upsert({
          where: { id: comp.id },
          update: {
            name: comp.name,
            width: comp.width,
            height: comp.height,
            fps: comp.fps,
            totalFrames: comp.totalFrames,
            background: comp.background,
            workStart: comp.workArea[0],
            workEnd: comp.workArea[1],
            layers: comp.layers,
          },
          create: {
            id: comp.id,
            projectId: id,
            name: comp.name,
            width: comp.width,
            height: comp.height,
            fps: comp.fps,
            totalFrames: comp.totalFrames,
            background: comp.background,
            workStart: comp.workArea[0],
            workEnd: comp.workArea[1],
            layers: comp.layers,
          },
        });
      }
    } catch {
      memoryProjects.set(id, parsed);
    }
    sendJson(res, 200, { ok: true, id });
    return;
  }

  // Adjustment chat request → checked tools (spends tokens)
  if (req.method === 'POST' && url.pathname === '/api/ai/adjust') {
    const body = JSON.parse((await readBody(req, AI_REQUEST_LIMIT)).toString('utf8'));
    const request = readAdjustRequest(body);
    ai.limit();
    sendJson(res, 200, await adjust(request, ai.model));
    return;
  }

  // Understand the request and the site (the code reads the page; spends tokens)
  if (req.method === 'POST' && url.pathname === '/api/ai/understand') {
    const request = readUnderstandRequest(JSON.parse((await readBody(req, AI_REQUEST_LIMIT)).toString('utf8')));
    ai.limit();
    sendJson(res, 200, await understand(request, ai.model));
    return;
  }

  // Write the script (spends tokens): the code owns the structure, the AI only writes the text
  if (req.method === 'POST' && url.pathname === '/api/ai/script') {
    const request = readScriptRequest(JSON.parse((await readBody(req, AI_REQUEST_LIMIT)).toString('utf8')));
    ai.limit();
    sendJson(res, 200, await writeScript(request, ai.model));
    return;
  }

  // A short sentence about the uploaded photo (a small call, once per photo)
  if (req.method === 'POST' && url.pathname === '/api/ai/describe') {
    const body: unknown = JSON.parse((await readBody(req, THUMBNAIL_BODY_LIMIT)).toString('utf8'));
    ai.limit();
    sendJson(res, 200, await describe((body as { image?: unknown } | null)?.image, ai.model));
    return;
  }

  sendJson(res, 404, { error: 'Not found' });
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('server.ts')) {
  const port = Number(process.env.API_PORT || 3001);
  const server = createApiServer();
  // this computer only; opening to the network requires what is in docs/security.md
  const host = process.env.API_HOST || '127.0.0.1';
  server.listen(port, host, () => {
    console.log(`[speed-motion/api] listening on http://${host}:${port}`);
  });
}
