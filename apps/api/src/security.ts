/**
 * The API barriers. By default it only serves this computer; publishing requires what is described
 * in docs/security.md. The variables open exceptions, they never close anything.
 */
import type http from 'node:http';
import type { AssetKind } from '@speed-motion/schema';

export class HttpError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];
const list = (v?: string) => (v ?? '').split(',').map((x) => x.trim()).filter(Boolean);

const hostName = (address: string) => {
  try {
    return new URL(address).hostname;
  } catch {
    return '';
  }
};

/**
 * `Host` blocks DNS rebinding (an outside domain pointed at 127.0.0.1); `Origin` blocks another
 * site using the API through the person's browser. A request without `Origin` does not come from another site.
 */
export function checkRequest(req: http.IncomingMessage): void {
  const host = hostName(`http://${req.headers.host ?? ''}`);
  if (!LOCAL_HOSTS.includes(host) && !list(process.env.ALLOWED_HOSTS).includes(host)) throw new HttpError(403, 'Address not allowed.');
  const origin = req.headers.origin;
  if (origin === undefined) return;
  if (!LOCAL_HOSTS.includes(hostName(origin)) && !list(process.env.ALLOWED_ORIGINS).includes(origin)) throw new HttpError(403, 'Origin not allowed.');
}

export const FILE_LIMIT = Number(process.env.MAX_UPLOAD_MB || 100) * 1024 * 1024;
export const JSON_LIMIT = 10 * 1024 * 1024;
/** summarized video + conversation: well below this */
export const AI_REQUEST_LIMIT = 100 * 1024;

/** Reads the body up to the limit; anything beyond is discarded without holding memory. */
export async function readBody(req: http.IncomingMessage, limit: number): Promise<Buffer> {
  const parts: Buffer[] = [];
  let size = 0;
  for await (const part of req) {
    size += (part as Buffer).length;
    if (size <= limit) parts.push(part as Buffer);
  }
  if (size > limit) throw new HttpError(413, 'File too large.');
  return Buffer.concat(parts);
}

/** Only types the browser does not run as a page. */
const KINDS: Record<AssetKind, RegExp> = {
  svg: /^image\/svg\+xml$/,
  image: /^image\/(png|jpeg|webp|gif|avif|bmp|tiff|heic|x-icon)$/,
  audio: /^audio\/[\w.+-]+$/,
  font: /^(font\/[\w.+-]+|application\/(x-)?font-[\w.+-]+|application\/vnd\.ms-opentype)$/,
};
const GENERIC = 'application/octet-stream';

export function fileType(kind: AssetKind, mime: string): string {
  if (!Object.hasOwn(KINDS, kind)) throw new HttpError(400, 'Unknown file type.');
  if (mime === GENERIC) return kind === 'svg' ? 'image/svg+xml' : GENERIC;
  if (!KINDS[kind].test(mime)) throw new HttpError(415, 'File format not accepted.');
  return mime;
}

/** Headers of a file sent by someone: it never becomes a page or runs code. */
export function fileHeaders(type: string): Record<string, string> {
  const isAccepted = Object.values(KINDS).some((r) => r.test(type));
  return {
    'Content-Type': isAccepted ? type : GENERIC,
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
    'Cross-Origin-Resource-Policy': 'same-origin',
    ...(!isAccepted && { 'Content-Disposition': 'attachment' }),
  };
}

/** Keys the upload itself generates: `type/name`, no extra slashes. */
export const isValidKey = (key: string) => /^(svg|image|audio|font)\/[\w.-]+$/.test(key);
export const isValidId = (id: string) => /^[\w-]{1,64}$/.test(id);
