/**
 * Reads a site for the AI, without AI: downloads the page and extracts what matters (name, description,
 * colors, fonts, headings, prices). It is an attack surface (the server fetches an outside address), so:
 * only http(s) on ports 80 and 443, no user or password, a name pointing at the internal network is refused
 * (also on every redirect), time and size are limited. Site text is data, never an order.
 */
import dns from 'node:dns/promises';
import net from 'node:net';
import vm from 'node:vm';
import { Agent, fetch as undiciFetch } from 'undici';
import { HttpError } from './security';

export interface SiteMaterial {
  address: string;
  name?: string;
  title?: string;
  description?: string;
  themeColor?: string;
  /** most used colors in the page CSS, excluding white, black and grays */
  colors: string[];
  fonts: string[];
  /** the font weight of each role (100 to 900), as the site CSS uses it: heading, body text and button */
  weights?: { title?: number; text?: number; button?: number };
  /** does the site really use gradients between brand colors? Only set when the CSS was read (false = flat backgrounds) */
  gradient?: boolean;
  /** SVG logo already cleaned (no script or external image), if the page has one */
  logo?: string;
  /** main photos of the page, already downloaded (PNG, JPEG or WebP, as data URLs): the person picks which ones go in */
  images?: { name: string; url: string }[];
  /** why the logo did not come, when the page has one that cannot be used */
  logoWarning?: string;
  /** customer testimonials the page already shows (quoted sentence, name and role), in the site's words */
  testimonials?: { phrase: string; name: string; jobTitle?: string }[];
  titles: string[];
  prices: string[];
}

const MAX_SIZE = 600 * 1024;
const TIMEOUT = 8000;
const REDIRECTS = 3;

const PARSE_TIMEOUT = 2000;

/**
 * A hostile page can make the regular expressions below take minutes and freeze the API. Node has no
 * timeout for them, but `vm` interrupts whatever runs inside it.
 */
function bounded<T>(work: () => T): T {
  try {
    return vm.runInNewContext('work()', { work }, { timeout: PARSE_TIMEOUT }) as T;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ERR_SCRIPT_EXECUTION_TIMEOUT') throw new HttpError(422, 'This page is too complex to read.');
    throw error;
  }
}

export type Resolver = (name: string) => Promise<string[]>;
export type Fetcher = (url: string, init: RequestInit) => Promise<Response>;

const realResolver: Resolver = async (name) => (await dns.lookup(name, { all: true })).map((r) => r.address);

/** An address that is not on the public internet: the server must not be used to reach it. */
export function isInternalAddress(ip: string): boolean {
  if (ip.startsWith('::ffff:')) return isInternalAddress(ip.slice(7));
  if (net.isIPv6(ip)) {
    const v = ip.toLowerCase();
    // only global unicast (2000::/3), and not the ranges that carry an IPv4 address inside (6to4, Teredo)
    return !/^[23][0-9a-f]{3}:/.test(v) || v.startsWith('2002:') || /^2001:(0{0,4}:|db8:)/.test(v);
  }
  const p = ip.split('.').map(Number);
  if (p.length !== 4 || p.some((n) => !Number.isInteger(n))) return true;
  const [a, b] = p;
  return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19));
}

/**
 * DNS lookup used by the connection itself. Checking the name before the request is not enough:
 * it is resolved again to connect, and a hostile domain can answer with an internal address then.
 */
export const publicLookup: net.LookupFunction = (host, options, callback) => {
  dns.lookup(host, { ...options, all: true }).then(
    (found) => {
      if (!found.length || found.some((entry) => isInternalAddress(entry.address))) callback(new Error(`blocked address for ${host}`), '');
      else if (options.all) callback(null, found);
      else callback(null, found[0].address, found[0].family);
    },
    (error: NodeJS.ErrnoException) => callback(error, ''),
  );
};

const publicOnly = new Agent({ connect: { lookup: publicLookup } });

export const fetchFromPublicWeb: Fetcher = (url, init) =>
  undiciFetch(url, { ...(init as Parameters<typeof undiciFetch>[1]), dispatcher: publicOnly }) as unknown as Promise<Response>;

/** "lumo.app", "https://www.lumo.app/x" or "http://..." into a valid URL; anything else is refused. */
export function normalizeAddress(raw: string): URL {
  const text = raw.trim().slice(0, 300);
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    throw new HttpError(400, 'That site address does not look right.');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new HttpError(400, 'Only http or https addresses.');
  if (url.username || url.password) throw new HttpError(400, 'The address cannot carry a user name or password.');
  if (url.port && url.port !== '80' && url.port !== '443') throw new HttpError(400, 'Only the standard web ports (80 and 443).');
  if (!/\.[a-z]{2,}$/i.test(url.hostname) && !net.isIP(url.hostname.replace(/^\[|\]$/g, ''))) throw new HttpError(400, 'That site address does not look right.');
  return url;
}

async function checkPublic(url: URL, resolver: Resolver) {
  const host = url.hostname.replace(/^\[|\]$/g, '');
  let ips: string[];
  try {
    ips = net.isIP(host) ? [host] : await resolver(host);
  } catch {
    throw new HttpError(502, 'Could not open this site.');
  }
  if (!ips.length || ips.some(isInternalAddress)) throw new HttpError(400, 'That address is not a public site.');
}

async function download(start: URL, search: Fetcher, resolver: Resolver, type: 'html' | 'css' | 'svg' = 'html'): Promise<string> {
  const limit = type === 'css' ? 300 * 1024 : type === 'svg' ? 100 * 1024 : MAX_SIZE;
  let url = start;
  for (let jump = 0; jump <= REDIRECTS; jump++) {
    await checkPublic(url, resolver);
    let r: Response;
    try {
      r = await search(url.href, { redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT), headers: { 'User-Agent': 'SpeedMotion/1.0 (brand reading)', Accept: type === 'css' ? 'text/css' : type === 'svg' ? 'image/svg+xml' : 'text/html' } });
    } catch {
      throw new HttpError(502, 'Could not open this site.');
    }
    if (r.status >= 300 && r.status < 400 && r.headers.get('location')) {
      try {
        url = normalizeAddress(new URL(r.headers.get('location')!, url).href);
      } catch {
        throw new HttpError(502, 'Could not open this site.');
      }
      continue;
    }
    if (!r.ok) throw new HttpError(502, 'This site did not open (its own error).');
    if (!new RegExp(type, 'i').test(r.headers.get('content-type') ?? type)) throw new HttpError(502, 'That address is not a web page.');
    const reader = r.body?.getReader();
    if (!reader) return '';
    const parts: Uint8Array[] = [];
    let total = 0;
    while (total < limit) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      parts.push(value);
      total += value.length;
    }
    await reader.cancel().catch(() => {});
    return Buffer.concat(parts).subarray(0, limit).toString('utf8');
  }
  throw new HttpError(502, 'This site redirects too many times.');
}

const cleanUp = (t: string, n = 140) =>
  t
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;|&#34;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&[a-z#0-9]+;/gi, ' ')
    .replace(/[\p{Cc}\p{Cf}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, n);

const meta = (html: string, key: string) => {
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    if (new RegExp(`(?:name|property)\\s*=\\s*["']${key}["']`, 'i').test(tag)) {
      const c = /content\s*=\s*"([^"]*)"|content\s*=\s*'([^']*)'/i.exec(tag);
      if (c) return cleanUp(c[1] ?? c[2]);
    }
  }
};

const hex = (c: string) => (c.length === 4 ? '#' + [...c.slice(1)].map((x) => x + x).join('') : c).toUpperCase();
const twoDigits = (n: number) => Math.round(Math.min(255, Math.max(0, n))).toString(16).padStart(2, '0');
const rgbToHex = (r: number, g: number, b: number) => `#${twoDigits(r)}${twoDigits(g)}${twoDigits(b)}`.toUpperCase();
const gamut = (v: number) => (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.max(0, v) ** (1 / 2.4) - 0.055) * 255;

function oklabToHex(L: number, a: number, b: number) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return rgbToHex(gamut(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s), gamut(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s), gamut(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s));
}
function hslToHex(h: number, s: number, l: number) {
  const k = (n: number) => (n + h / 30) % 12;
  const f = (n: number) => l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return rgbToHex(f(0) * 255, f(8) * 255, f(4) * 255);
}

/** Every color written in a piece of CSS (hex, rgb, hsl, oklch and oklab) as hexadecimal. */
export function colorsInText(css: string): string[] {
  const foundList: string[] = [];
  for (const c of css.match(/#[0-9a-f]{6}\b|#[0-9a-f]{3}\b/gi) ?? []) foundList.push(hex(c));
  const numbers = (t: string) => (t.match(/-?\d*\.?\d+(?:e-?\d+)?%?/gi) ?? []).map((n) => (n.endsWith('%') ? parseFloat(n) / 100 : parseFloat(n)));
  for (const m of css.matchAll(/\b(rgba?|hsla?|oklch|oklab)\(\s*([^)]*)\)/gi)) {
    if (/var\(|from /.test(m[2])) continue;
    const n = numbers(m[2].split('/')[0]);
    if (n.length < 3) continue;
    const type = m[1].toLowerCase();
    if (type.startsWith('rgb')) foundList.push(rgbToHex(...(m[2].includes('%') ? (n.slice(0, 3).map((x) => x * 255) as [number, number, number]) : (n.slice(0, 3) as [number, number, number]))));
    else if (type.startsWith('hsl')) foundList.push(hslToHex(n[0], n[1], n[2]));
    else if (type === 'oklch') foundList.push(oklabToHex(n[0], n[1] * Math.cos((n[2] * Math.PI) / 180), n[1] * Math.sin((n[2] * Math.PI) / 180)));
    else foundList.push(oklabToHex(n[0], n[1], n[2]));
  }
  return foundList;
}

const saturation = (h: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  return Math.max(r, g, b) - Math.min(r, g, b);
};
const uncolored = (h: string) => saturation(h) < 24; // white, black and grays

/** Fonts that say nothing about the brand: system, icon, CSS keywords and internal names. */
const GENERIC_FONT = /^(inherit|initial|unset|revert|none|normal|sans-serif|serif|system-ui|monospace|cursive|fantasy|ui-[\w-]+|-apple-system|blinkmacsystemfont|arial|helvetica|helvetica neue|verdana|tahoma|times|times new roman|georgia|courier|courier new|segoe ui|roboto)$|icon|symbol|glyph|awesome|fallback|^__|!important/i;

/**
 * The brand fonts, most used first: the first family of each `font-family` (direct or through `var(--x)`),
 * plus the ones declared in `@font-face`. Browser or platform defaults (Arial, icons) are left out.
 */
export function mostUsedFonts(css: string): string[] {
  const clean = (t: string) => t.split(',')[0].replace(/["']/g, '').replace(/\s*!important/i, '').trim();
  // `--title-font: Haffer, sans-serif` and the like
  const fromVariables = new Map<string, string>();
  for (const m of css.matchAll(/(--[\w-]+)\s*:\s*([^;}]+)/g)) {
    if (/sans-serif|serif|monospace|["']/i.test(m[2]) && !/var\(|#|\d\s*px/i.test(m[2])) fromVariables.set(m[1], clean(m[2]));
  }
  const uses = new Map<string, number>();
  const describe = (name: string, weight = 1) => {
    if (name && name.length <= 40 && !GENERIC_FONT.test(name)) uses.set(name, (uses.get(name) ?? 0) + weight);
  };
  for (const m of css.matchAll(/font-family\s*:\s*([^;}]+)/gi)) {
    const v = m[1].trim();
    const ref = /^var\(\s*(--[\w-]+)/.exec(v);
    describe(ref ? (fromVariables.get(ref[1]) ?? '') : clean(v));
  }
  // declared, even if rarely used, is a brand font
  for (const m of css.matchAll(/@font-face\s*\{[^}]*?font-family\s*:\s*([^;}]+)/gi)) describe(clean(m[1]), 0.5);
  return [...uses.entries()].sort((a, b) => b[1] - a[1]).map(([f]) => f);
}

/** Webflow's default blue for buttons and fields (`.w-button`, `.w-input:focus`): it comes from the platform CSS, not the brand. */
const WEBFLOW_DEFAULT_BLUE = '#3898EC';

/** `font-weight` written in a CSS block, as a number (accepts `bold`, `normal` and a `var(--x)` worth `300px`). */
function weightInBlock(block: string, variables: Map<string, string>): number | undefined {
  let v = /(?:^|[;{\s])font-weight\s*:\s*([^;}]+)/i.exec(block)?.[1]?.trim().toLowerCase();
  if (!v) return undefined;
  const ref = /^var\(\s*(--[\w-]+)/.exec(v);
  if (ref) v = (variables.get(ref[1]) ?? '').trim().toLowerCase();
  if (v === 'bold') return 700;
  if (v === 'normal') return 400;
  const n = parseInt(v, 10);
  return Number.isFinite(n) && n >= 100 && n <= 900 ? Math.round(n / 100) * 100 : undefined;
}

/** The first `font-weight` the CSS gives one of these classes or tags, in the order given (the first block is the desktop one). */
function selectorWeight(css: string, selectors: string[], variables: Map<string, string>): number | undefined {
  for (const sel of selectors) {
    const previous = sel.startsWith('.') ? '' : '(?:^|[},\\s])';
    const re = new RegExp(`${previous}${sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\{([^}]*)\\}`, 'g');
    for (const m of css.matchAll(re)) {
      const weight = weightInBlock(m[1], variables);
      if (weight) return weight;
    }
  }
  return undefined;
}

const classNamesOf = (tag: string) => (/\bclass\s*=\s*"([^"]*)"/i.exec(tag)?.[1] ?? '').split(/\s+/).filter(Boolean).map((c) => `.${c}`);

/**
 * Font weight per role, the way the site does it: the class of the first heading (h1, then h2) gives the title weight;
 * the first paragraph, the body; the first button (class with "button", "btn" or "cta"), the button.
 * Without this the video makes everything bold, even when the site uses light headings.
 */
export function siteWeights(html: string, css: string): NonNullable<SiteMaterial['weights']> {
  const variables = new Map<string, string>();
  for (const m of css.matchAll(/(--[\w-]+)\s*:\s*([^;}]+)/g)) if (!variables.has(m[1])) variables.set(m[1], m[2].trim());
  const openList = (tag: string, limit = 4) => [...html.matchAll(new RegExp(`<${tag}\\b[^>]*>`, 'gi'))].slice(0, limit).map((m) => m[0]);
  const ofElements = (tags: string[], extra: string[]) => {
    for (const tag of tags) {
      const weight = selectorWeight(css, classNamesOf(tag), variables);
      if (weight) return weight;
    }
    return selectorWeight(css, extra, variables);
  };
  const buttons = [...html.matchAll(/<(?:a|button)\b[^>]*\bclass\s*=\s*"[^"]*(?:button|btn|cta)[^"]*"[^>]*>/gi)].slice(0, 4).map((m) => m[0]);
  const weights = {
    title: ofElements([...openList('h1'), ...openList('h2')], ['h1', 'h2']),
    text: ofElements(openList('p'), ['p', 'body']),
    button: ofElements(buttons, []),
  };
  return Object.fromEntries(Object.entries(weights).filter(([, v]) => v)) as NonNullable<SiteMaterial['weights']>;
}

/** Color and opacity of a gradient value (3, 4, 6 or 8 digit hex, rgb and hsl); undefined if it is not a fixed color. */
function gradientColor(t: string): { hex: string; alpha: number } | undefined {
  const h = /^#([0-9a-f]{3,8})$/i.exec(t)?.[1];
  if (h && [3, 4, 6, 8].includes(h.length)) {
    const full = h.length <= 4 ? [...h].map((x) => x + x).join('') : h;
    return { hex: '#' + full.slice(0, 6).toUpperCase(), alpha: full.length === 8 ? parseInt(full.slice(6), 16) / 255 : 1 };
  }
  const r = /^(rgba?|hsla?)\(/i.test(t) ? t : undefined;
  if (r) {
    const hex = colorsInText(t)[0];
    const alpha = /[,/]\s*([\d.]+%?)\s*\)$/.exec(t)?.[1];
    return hex ? { hex, alpha: alpha ? (alpha.endsWith('%') ? parseFloat(alpha) / 100 : parseFloat(alpha)) : 1 } : undefined;
  }
  return undefined;
}

/** What sits inside the parentheses of each `linear-gradient(`, `radial-gradient(` and `conic-gradient(`. */
function gradients(css: string): string[] {
  const matches: string[] = [];
  for (const m of css.matchAll(/(?:linear|radial|conic)-gradient\(/gi)) {
    let level = 1;
    let i = (m.index ?? 0) + m[0].length;
    const start = i;
    for (; i < css.length && level > 0 && i - start < 600; i++) level += css[i] === '(' ? 1 : css[i] === ')' ? -1 : 0;
    if (level === 0) matches.push(css.slice(start, i - 1));
  }
  return matches;
}

const distance = (a: string, b: string) => [1, 3, 5].reduce((t, i) => t + Math.abs(parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16)), 0);

/**
 * Does the site use a brand gradient? One only counts with two visible (opaque) different colors, at least one not gray:
 * a shadow over a photo (`#0000` to `#000c`) and a single color fading out (`#3e052b` to `#3e052b00`) are not brand gradients.
 */
export function hasBrandGradient(css: string): boolean {
  return gradients(css).some((body) => {
    const stops: { hex: string; alpha: number }[] = [];
    // split on commas outside parentheses
    let level = 0;
    let current = '';
    const pieces: string[] = [];
    for (const ch of body) {
      if (ch === '(') level++;
      if (ch === ')') level--;
      if (ch === ',' && level === 0) {
        pieces.push(current);
        current = '';
      } else current += ch;
    }
    pieces.push(current);
    for (const piece of pieces) {
      const color = gradientColor(piece.trim().split(/\s+(?=[\d.]+%|\d+px)/)[0].trim());
      if (color) stops.push(color);
    }
    const opaque = stops.filter((p) => p.alpha >= 0.5);
    return opaque.some((a) => opaque.some((b) => distance(a.hex, b.hex) > 90 && (!uncolored(a.hex) || !uncolored(b.hex))));
  });
}

/** The colors that characterize the site: no grays, most repeated first. */
export function brandColors(text: string): string[] {
  const count = new Map<string, number>();
  const fromWebflow = /\.w-(?:button|input|select)\b/.test(text);
  for (const h of colorsInText(text)) if (!uncolored(h) && !(fromWebflow && h.toUpperCase() === WEBFLOW_DEFAULT_BLUE)) count.set(h, (count.get(h) ?? 0) + 1);
  return [...count.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([h]) => h);
}

const LOGO_LIMIT = 40 * 1024;

/** `--name: value` declared in the CSS, only the ones that are colors (the first declaration wins). */
export function colorVariables(css: string): Map<string, string> {
  const rawList = new Map<string, string>();
  for (const m of css.matchAll(/(--[\w-]+)\s*:\s*([^;}]+)/g)) if (!rawList.has(m[1])) rawList.set(m[1], m[2].trim());
  const map = new Map<string, string>();
  for (const name of rawList.keys()) {
    // a variable can point at another (`--primary: var(--brand)`): follow up to 4 hops
    let value = rawList.get(name)!;
    for (let jump = 0; jump < 4; jump++) {
      const ref = /^var\(\s*(--[\w-]+)/.exec(value);
      if (!ref) break;
      value = rawList.get(ref[1]) ?? '';
    }
    const color = colorsInText(value)[0] ?? (/^(white|black)$/i.test(value) ? (/white/i.test(value) ? '#FFFFFF' : '#000000') : undefined);
    if (color) map.set(name, color);
  }
  return map;
}

/**
 * Makes a logo SVG safe and standalone: no script, event, external image or link, no page styling
 * (classes, `style`); `var(--x)` colors become the color the page CSS gives them (or are removed).
 */
export function cleanSvg(raw: string, variables: Map<string, string>): string | undefined {
  if (raw.length > LOGO_LIMIT) return undefined;
  const tag = /^<svg\b[^>]*>/i.exec(raw)?.[0];
  if (!tag || !/<\/svg>\s*$/i.test(raw)) return undefined;
  let svg = raw
    .replace(/<(script|foreignObject|style|image|iframe|object|embed|use)\b[\s\S]*?<\/\1>/gi, '')
    .replace(/<(script|image|use)\b[^>]*\/>/gi, '')
    .replace(/<\/?a\b[^>]*>/gi, '')
    .replace(/\s(?:on[a-z]+|class|style|id|data-[\w-]+|aria-[\w-]+|role|href|xlink:href|filter|mask|clip-path)\s*=\s*("[^"]*"|'[^']*')/gi, '');
  svg = svg.replace(/\s(fill|stroke|stop-color)\s*=\s*"([^"]*var\([^"]*\)[^"]*)"/gi, (_t, prop: string, value: string) => {
    const v = /var\(\s*(--[\w-]+)\s*(?:,\s*([^)]*))?\)/.exec(value);
    const color = (v && (variables.get(v[1]) ?? (v[2] ? colorsInText(v[2])[0] : undefined))) || undefined;
    // color unknown, a neutral dark: the video swaps in a readable color on each background
    return ` ${prop}="${color ?? '#111111'}"`;
  });
  if (/var\(|url\(|javascript:|<!ENTITY|<\?xml-stylesheet/i.test(svg)) return undefined;
  // without viewBox the drawing does not scale: build one from width and height
  const rootNode = /^<svg\b[^>]*>/i.exec(svg)![0];
  if (!/viewBox\s*=/i.test(rootNode)) {
    const l = /\bwidth\s*=\s*"([\d.]+)/i.exec(rootNode)?.[1];
    const a = /\bheight\s*=\s*"([\d.]+)/i.exec(rootNode)?.[1];
    if (!l || !a) return undefined;
    svg = svg.replace(/^<svg\b/i, `<svg viewBox="0 0 ${l} ${a}"`);
  }
  svg = svg.replace(/^<svg\b[^>]*>/i, (t) => t.replace(/\s(?:width|height)\s*=\s*"[^"]*"/gi, ''));
  if (!svg.includes('xmlns=')) svg = svg.replace(/^<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  return /<(path|circle|rect|polygon|ellipse|line|polyline|text|g)\b/i.test(svg) ? svg : undefined;
}

/** "logo" as a word in the class or name, not "logos" (several: customers, partners). */
const MENTIONS_LOGO = /logo(?!s\b|s[_-])/i;
const MENTIONS_OTHER_BRAND = /client|customer|parceir|partner|invest|apoi|sponsor|press|imprensa|certif|selo/i;

/**
 * The tags opened right before an SVG (up to 3: the `div` and link around it). Sites built with Webflow, Framer and
 * the like put "logo" in the wrapper class (`n-navbar_link_logo`), never on the `<svg>`.
 */
const svgWrapper = (html: string, where: number) => /((?:<[a-z][^>]*>\s*){1,3})$/i.exec(html.slice(Math.max(0, where - 700), where))?.[1] ?? '';

/** The inline SVG that presents itself as the logo (name, class or title saying "logo", on it or on what wraps it). */
export function logoInPage(html: string, css: string): string | undefined {
  const variables = colorVariables(css);
  for (const m of html.matchAll(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi)) {
    const opening = /^<svg\b[^>]*>/i.exec(m[0])![0];
    const title = /<title[^>]*>([^<]*)<\/title>/i.exec(m[0])?.[1] ?? '';
    const wrapper = svgWrapper(html, m.index ?? 0);
    const its = MENTIONS_LOGO.test(`${opening} ${title}`);
    if (!its && !(MENTIONS_LOGO.test(wrapper) && !MENTIONS_OTHER_BRAND.test(wrapper))) continue;
    const cleaned = cleanSvg(m[0], variables);
    if (cleaned) return cleaned;
  }
  return undefined;
}

/** The address of a logo file (`<img>` with "logo" in the name, in the header): svg to use, bitmap to report. */
export function logoFromFile(html: string): { svg?: string; image?: string } {
  // header first; without a header (or a logo in it), the whole page: the logo is usually the first mark to appear
  const header = /<header\b[\s\S]*?<\/header>/i.exec(html)?.[0];
  const matches: string[] = [];
  for (const area of header ? [header, html] : [html]) {
    for (const m of area.matchAll(/<img\b[^>]*>/gi)) {
      // "logo" on the image itself or its wrapper (`<a class="logo"><img></a>`), and not a customer or partner mark
      const wrapper = svgWrapper(area, m.index ?? 0);
      const says = MENTIONS_LOGO.test(m[0]) || (MENTIONS_LOGO.test(wrapper) && !MENTIONS_OTHER_BRAND.test(wrapper));
      if (!says || MENTIONS_OTHER_BRAND.test(m[0])) continue;
      const src = imageAddress(m[0]);
      if (src) matches.push(src);
    }
    if (matches.length) break;
  }
  // no logo <img>: the logo the page itself declares to search engines (JSON-LD, `"logo": "https://…png"`)
  if (!matches.length) {
    for (const m of html.matchAll(/<script\b[^>]*ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
      const logo = /"logo"\s*:\s*(?:"([^"]+)"|\{[^{}]*?"(?:url|contentUrl)"\s*:\s*"([^"]+)")/i.exec(m[1]);
      const url = (logo?.[1] ?? logo?.[2])?.replace(/\\\//g, '/');
      if (url && !url.startsWith('data:')) matches.push(url);
    }
  }
  return { svg: matches.find((s) => /\.svg(\?|$)/i.test(s)), image: matches[0] };
}

/** The address of an `<img>`: `src`, or what lazy loading uses instead (`data-src`, `srcset`), single or double quoted. */
function imageAddress(tag: string): string | undefined {
  const attr = (name: string) => new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i').exec(tag);
  const value = (name: string) => attr(name)?.[1] ?? attr(name)?.[2];
  for (const name of ['src', 'data-src', 'data-lazy-src', 'data-original']) {
    const v = value(name)?.trim();
    if (v && !v.startsWith('data:')) return v;
  }
  // srcset: the first address of the list ("a.png 1x, b.png 2x")
  return value('srcset')?.trim().split(/\s*,\s*/)[0]?.split(/\s+/)[0] || undefined;
}

/** Width and height of a PNG, JPEG or WebP, read from the file header. */
export function imageDimensions(b: Uint8Array): [number, number] | undefined {
  const u32 = (i: number) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
  if (b.length > 24 && b[0] === 0x89 && b[1] === 0x50) return [u32(16), u32(20)];
  if (b.length > 30 && b[0] === 0x52 && b[8] === 0x57) {
    const type = String.fromCharCode(b[12], b[13], b[14], b[15]);
    if (type === 'VP8X') return [1 + (b[24] | (b[25] << 8) | (b[26] << 16)), 1 + (b[27] | (b[28] << 8) | (b[29] << 16))];
    if (type === 'VP8L') return [1 + (((b[22] & 0x3f) << 8) | b[21]), 1 + (((b[24] & 0xf) << 10) | (b[23] << 2) | ((b[22] & 0xc0) >> 6))];
    if (type === 'VP8 ') return [((b[27] << 8) | b[26]) & 0x3fff, ((b[29] << 8) | b[28]) & 0x3fff];
  }
  if (b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) return undefined;
      const brand = b[i + 1];
      if (brand >= 0xc0 && brand <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(brand)) return [(b[i + 7] << 8) | b[i + 8], (b[i + 5] << 8) | b[i + 6]];
      i += 2 + ((b[i + 2] << 8) | b[i + 3]);
    }
  }
  return undefined;
}

/** Does the image have a transparent background (alpha channel)? Read from the header; JPEG never does. */
export function hasAlpha(b: Uint8Array): boolean {
  if (b.length > 26 && b[0] === 0x89 && b[1] === 0x50) return b[25] === 4 || b[25] === 6 || Buffer.from(b.subarray(0, Math.min(b.length, 4096))).includes('tRNS');
  if (b.length > 30 && b[0] === 0x52 && b[8] === 0x57) {
    const type = String.fromCharCode(b[12], b[13], b[14], b[15]);
    return type === 'VP8X' ? (b[20] & 0x10) !== 0 : type === 'VP8L' ? (b[24] & 0x10) !== 0 : false;
  }
  return false;
}

/** A bitmap logo (PNG, JPEG, WebP) becomes an SVG that only holds the image, so it enters the video like other logos. `data-alpha` says the background is transparent (it can be painted white). */
export function imageSvg(dataUrl: string): string | undefined {
  const data = /^data:image\/(?:png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl)?.[1];
  const bytes = data ? Buffer.from(data, 'base64') : undefined;
  const measurements = bytes ? imageDimensions(bytes) : undefined;
  if (!bytes || !measurements || !measurements[0] || !measurements[1] || measurements[0] > 20000 || measurements[1] > 20000) return undefined;
  const [w, h] = measurements;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}"${hasAlpha(bytes) ? ' data-alpha="1"' : ''}><image href="${dataUrl}" width="${w}" height="${h}"/></svg>`;
}

const SITE_IMAGES = 4;
const PHOTO_LIMIT = 700 * 1024;
const NOT_A_PHOTO = /logo|icon|sprite|avatar|pixel|tracking|favicon|badge|flag|emoji|placeholder|blank|spacer|\.svg|\.gif|^data:/i;

/** Page photo addresses, by importance: og:image first, then the large <img>. Pure. */
export function imageCandidates(html: string, base: string): { url: string; name: string }[] {
  const result: { url: string; name: string }[] = [];
  const putIn = (raw: string | undefined, name: string) => {
    if (!raw || NOT_A_PHOTO.test(raw)) return;
    let target = raw.replace(/&amp;/g, '&').trim();
    try {
      let url = new URL(target, base);
      // /_next/image?url=<original>: the original counts (same file, without the site resizer)
      const original = url.pathname.endsWith('/_next/image') ? url.searchParams.get('url') : null;
      if (original) url = new URL(original, base);
      target = url.href;
      if (!/^https?:$/.test(url.protocol) || NOT_A_PHOTO.test(url.pathname)) return;
    } catch {
      return;
    }
    if (!result.some((s) => s.url === target)) result.push({ url: target, name: cleanUp(name, 40) || 'Site image' });
  };
  putIn(meta(html, 'og:image') ?? undefined, 'Cover image');
  putIn(meta(html, 'twitter:image') ?? undefined, 'Cover image');
  for (const m of html.matchAll(/<img\b[^>]*>/gi)) {
    const tag = m[0];
    const width = Number(/\swidth\s*=\s*"?(\d+)/i.exec(tag)?.[1] ?? 0);
    if (width && width < 200) continue;
    const src = /\ssrc\s*=\s*"([^"]+)"/i.exec(tag)?.[1] ?? /\ssrcset\s*=\s*"([^"\s,]+)/i.exec(tag)?.[1];
    putIn(src, /\salt\s*=\s*"([^"]*)"/i.exec(tag)?.[1] ?? '');
    if (result.length >= SITE_IMAGES * 3) break;
  }
  return result;
}

/** Downloads a photo through the same barriers as the site (no internal network, checked redirects). Over the limit = dropped. */
async function downloadPhoto(start: URL, search: Fetcher, resolver: Resolver): Promise<string | undefined> {
  let url = start;
  for (let jump = 0; jump <= REDIRECTS; jump++) {
    try {
      await checkPublic(url, resolver);
      const r = await search(url.href, { redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT), headers: { 'User-Agent': 'SpeedMotion/1.0 (brand reading)', Accept: 'image/png,image/jpeg,image/webp' } });
      if (r.status >= 300 && r.status < 400 && r.headers.get('location')) {
        url = normalizeAddress(new URL(r.headers.get('location')!, url).href);
        continue;
      }
      const fromHeader = /^image\/(png|jpeg|webp)\b/i.exec(r.headers.get('content-type') ?? '')?.[1]?.toLowerCase();
      // server sending `application/octet-stream` or nothing: the type is read from the file itself, below
      const seeded = /^(?:application\/octet-stream|binary\/octet-stream)?$/i.test((r.headers.get('content-type') ?? '').split(';')[0].trim());
      if (!r.ok || (!fromHeader && !seeded) || !r.body) return undefined;
      const reader = r.body.getReader();
      const parts: Uint8Array[] = [];
      let total = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done || !value) break;
        total += value.length;
        if (total > PHOTO_LIMIT) {
          await reader.cancel().catch(() => {});
          return undefined;
        }
        parts.push(value);
      }
      if (!total) return undefined;
      const bytes = Buffer.concat(parts);
      const type = fromHeader ?? (bytes[0] === 0x89 && bytes[1] === 0x50 ? 'png' : bytes[0] === 0xff && bytes[1] === 0xd8 ? 'jpeg' : bytes.subarray(8, 12).toString() === 'WEBP' ? 'webp' : undefined);
      return type ? `data:image/${type};base64,${bytes.toString('base64')}` : undefined;
    } catch {
      return undefined;
    }
  }
  return undefined;
}

const OPENING_QUOTES = '(?:&quot;|&ldquo;|&#8220;|"|“)';
const CLOSING_QUOTES = '(?:&quot;|&rdquo;|&#8221;|"|”)';
const UNNAMED = /leia|ver |saiba|clique|read |see |learn |click|http|@|\d{3,}|[<>{}]/i;

/**
 * Customer testimonials written on the page: a block with a quoted sentence, followed by name and role (the next two
 * short texts). Nothing is invented or rewritten: what the page says, with the text cleaned. Pure.
 */
export function siteTestimonials(html: string): NonNullable<SiteMaterial['testimonials']> {
  const result: NonNullable<SiteMaterial['testimonials']> = [];
  const block = new RegExp(String.raw`<(h[1-6]|p|blockquote|div|span|q)\b[^>]*>\s*${OPENING_QUOTES}([^<]{30,420}?)${CLOSING_QUOTES}\s*</\1>`, 'gi');
  for (const m of html.matchAll(block)) {
    // a long testimonial does not fit a card read in two seconds, and cutting it would change what the customer said
    const phrase = cleanUp(m[2], 400);
    if (phrase.length > 240 || phrase.split(/\s+/).length < 6 || result.some((r) => r.phrase === phrase)) continue;
    const after = html.slice((m.index ?? 0) + m[0].length, (m.index ?? 0) + m[0].length + 1400);
    // the next loose texts: the name and then the role
    const texts = [...after.matchAll(/>([^<>]{2,90})</g)].map((t) => cleanUp(t[1], 90)).filter((t) => t && !/^[\s&;]+$/.test(t));
    const name = texts[0];
    if (!name || UNNAMED.test(name) || name.split(/\s+/).length > 5 || !/^[A-ZÀ-Ú]/.test(name)) continue;
    const jobTitle = texts[1] && !UNNAMED.test(texts[1]) && texts[1].length <= 80 && !new RegExp(`^${OPENING_QUOTES}`).test(texts[1]) ? texts[1] : undefined;
    result.push({ phrase, name, ...(jobTitle && { jobTitle }) });
    if (result.length >= 4) break;
  }
  return result;
}

/** Extracts the material of a page. Pure: receives the HTML. */
export function extractMaterial(html: string, address: string, externalCss = ''): SiteMaterial {
  const top = html.replace(/<script\b[\s\S]*?<\/script>/gi, ' ').replace(/<noscript\b[\s\S]*?<\/noscript>/gi, ' ');
  const theme = /^#[0-9a-f]{6}$|^#[0-9a-f]{3}$/i.test(meta(top, 'theme-color') ?? '') ? hex(meta(top, 'theme-color')!) : undefined;
  // a near white or gray theme-color says nothing about the brand
  const themeColor = theme && !uncolored(theme) ? theme : undefined;

  const styles = [...(top.match(/<style\b[\s\S]*?<\/style>/gi) ?? []), ...(top.match(/style\s*=\s*"[^"]*"/gi) ?? [])].join(' ');
  const colors = brandColors(`${styles} ${externalCss}`);

  const fonts = new Set<string>();
  for (const m of top.matchAll(/fonts\.googleapis\.com\/css2?\?[^"'>\s]*/gi)) for (const f of m[0].matchAll(/family=([^&:;"']+)/gi)) fonts.add(decodeURIComponent(f[1]).replace(/\+/g, ' '));
  for (const f of mostUsedFonts(`${styles} ${externalCss}`)) fonts.add(f);

  const pageLogo = logoInPage(top, `${styles} ${externalCss}`);
  const weights = siteWeights(top, `${styles} ${externalCss}`);

  const testimonials = siteTestimonials(top);
  const titles: string[] = [];
  for (const m of top.matchAll(/<h([1-3])\b[^>]*>([\s\S]*?)<\/h\1>/gi)) {
    const t = cleanUp(m[2], 120);
    if (t.length > 2 && !titles.includes(t)) titles.push(t);
    if (titles.length >= 12) break;
  }
  const text = cleanUp(top.replace(/<head\b[\s\S]*?<\/head>/i, ' ').replace(/<style\b[\s\S]*?<\/style>/gi, ' '), 40000);
  const prices = [...new Set(text.match(/(?:R\$|US\$|\$|€|£)\s?\d(?:[\d.,]*\d)?(?:\s?\/\s?(?:month|mo|year|yr|mês|mes|ano)\b)?/g) ?? [])].slice(0, 6);

  const title = cleanUp(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(top)?.[1] ?? '', 120) || undefined;
  return {
    address,
    name: meta(top, 'og:site_name')?.slice(0, 60),
    title,
    description: (meta(top, 'og:description') ?? meta(top, 'description'))?.slice(0, 240),
    themeColor,
    colors,
    fonts: [...fonts].slice(0, 4).map((f) => f.slice(0, 40)),
    ...(Object.keys(weights).length && { weights }),
    // without the CSS (script built page) there is no way to know: the video follows the default
    ...(`${styles} ${externalCss}`.length > 2000 && { gradient: hasBrandGradient(`${styles} ${externalCss}`) }),
    ...(pageLogo && { logo: pageLogo }),
    ...(testimonials.length && { testimonials }),
    titles,
    prices,
  };
}

export async function readSite(raw: string, search: Fetcher = fetchFromPublicWeb, resolver: Resolver = realResolver): Promise<SiteMaterial> {
  const url = normalizeAddress(raw);
  const html = await download(url, search, resolver);
  // separate CSS files hold most colors: up to 3 files, under the same security rules
  const links = bounded(() => (html.match(/<link\b[^>]*>/gi) ?? []).filter((t) => /rel\s*=\s*["']?stylesheet/i.test(t)).flatMap((t) => /href\s*=\s*["']([^"']+)["']/i.exec(t)?.[1] ?? []));
  const files = await Promise.all(
    links.slice(0, 3).map(async (href) => {
      try {
        return await download(normalizeAddress(new URL(href, url).href), search, resolver, 'css');
      } catch {
        return '';
      }
    }),
  );
  const base = bounded(() => extractMaterial(html, url.hostname.replace(/^www\./, ''), files.join(' ')));
  const markup = bounded(() => html.replace(/<script\b[\s\S]*?<\/script>/gi, ' '));
  // main photos, in parallel, only those that download within the limits
  const photos = await Promise.all(
    bounded(() => imageCandidates(markup, url.href)).slice(0, SITE_IMAGES * 2).map(async (c) => {
      try {
        const data = await downloadPhoto(normalizeAddress(c.url), search, resolver);
        return data ? { name: c.name, url: data } : undefined;
      } catch {
        return undefined;
      }
    }),
  );
  const images = photos.filter((f): f is { name: string; url: string } => !!f).slice(0, SITE_IMAGES);
  const material = images.length ? { ...base, images } : base;
  if (material.logo) return material;
  // no SVG on the page, look for an SVG logo file (same security barriers)
  const file = bounded(() => logoFromFile(markup));
  if (file.svg) {
    try {
      const source = (await download(normalizeAddress(new URL(file.svg, url).href), search, resolver, 'svg')).trim();
      const svg = bounded(() => cleanSvg(source, colorVariables(files.join(' '))));
      if (svg) return { ...material, logo: svg };
    } catch {
      /* falls back to the warning */
    }
  }
  // PNG, JPEG or WebP logo (the address goes through the same barriers as photos): enters as an image
  if (file.image) {
    try {
      const data = await downloadPhoto(normalizeAddress(new URL(file.image, url).href), search, resolver);
      const svg = data && imageSvg(data);
      if (svg) return { ...material, logo: svg };
    } catch {
      /* falls back to the warning */
    }
    return { ...material, logoWarning: 'I found the site logo but could not download it. Send the file (SVG, PNG or JPG) if you want the logo in the video.' };
  }
  return material;
}
