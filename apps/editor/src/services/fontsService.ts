import { fontCandidates } from '@speed-motion/ai';
export type FontCategory = 'sans' | 'serif' | 'mono' | 'display';

export interface FontCatalogItem {
  family: string;
  category: FontCategory;
  weights: number[];
  source: 'google' | 'custom' | 'system';
}

export const CURATED_GOOGLE_FONTS: FontCatalogItem[] = [
  { family: 'Inter', category: 'sans', weights: [400, 500, 600, 700], source: 'google' },
  { family: 'DM Sans', category: 'sans', weights: [400, 500, 700], source: 'google' },
  { family: 'Plus Jakarta Sans', category: 'sans', weights: [400, 500, 600, 700], source: 'google' },
  { family: 'Space Grotesk', category: 'sans', weights: [400, 500, 600, 700], source: 'google' },
  { family: 'Manrope', category: 'sans', weights: [400, 500, 600, 700], source: 'google' },
  { family: 'Outfit', category: 'sans', weights: [400, 500, 600, 700], source: 'google' },
  { family: 'Sora', category: 'sans', weights: [400, 500, 600, 700], source: 'google' },
  { family: 'Playfair Display', category: 'serif', weights: [400, 500, 600, 700], source: 'google' },
  { family: 'Instrument Serif', category: 'serif', weights: [400], source: 'google' },
  { family: 'Lora', category: 'serif', weights: [400, 500, 600, 700], source: 'google' },
  { family: 'Merriweather', category: 'serif', weights: [400, 700], source: 'google' },
  { family: 'Fraunces', category: 'serif', weights: [400, 500, 600, 700], source: 'google' },
  { family: 'JetBrains Mono', category: 'mono', weights: [400, 500, 700], source: 'google' },
  { family: 'Geist Mono', category: 'mono', weights: [400, 500, 700], source: 'google' },
  { family: 'IBM Plex Mono', category: 'mono', weights: [400, 500, 600], source: 'google' },
  { family: 'Fira Code', category: 'mono', weights: [400, 500, 700], source: 'google' },
  { family: 'Bebas Neue', category: 'display', weights: [400], source: 'google' },
  { family: 'Syne', category: 'display', weights: [400, 500, 600, 700, 800], source: 'google' },
  { family: 'Unbounded', category: 'display', weights: [400, 500, 600, 700], source: 'google' },
  { family: 'Bricolage Grotesque', category: 'display', weights: [400, 500, 600, 700], source: 'google' },
];

// already ship with the app (@fontsource): do not fetch from Google
const loadedFontFamilies = new Set<string>(['Inter', 'Geist Mono', 'Plus Jakarta Sans']);
const previewLoadedFamilies = new Set<string>(['Inter', 'Geist Mono', 'Plus Jakarta Sans']);
let cachedApiList: FontCatalogItem[] | null = null;

function mapApiCategory(cat: string): FontCategory {
  if (cat === 'serif') return 'serif';
  if (cat === 'monospace') return 'mono';
  if (cat === 'display' || cat === 'handwriting') return 'display';
  return 'sans';
}

export async function getGoogleFontsCatalog(): Promise<FontCatalogItem[]> {
  if (cachedApiList) return cachedApiList;
  const apiKey = import.meta.env.VITE_GOOGLE_FONTS_API_KEY as string | undefined;
  if (!apiKey) {
    cachedApiList = CURATED_GOOGLE_FONTS;
    return cachedApiList;
  }
  try {
    const res = await fetch(
      `https://www.googleapis.com/webfonts/v1/webfonts?sort=popularity&key=${encodeURIComponent(apiKey)}`,
    );
    if (!res.ok) throw new Error('Google Fonts API failed');
    const data = (await res.json()) as {
      items?: Array<{ family: string; category: string; variants: string[] }>;
    };
    if (!data.items?.length) throw new Error('Empty items');
    cachedApiList = data.items.slice(0, 120).map((item) => ({
      family: item.family,
      category: mapApiCategory(item.category),
      weights: item.variants
        .map((v) => (v === 'regular' ? 400 : Number(v)))
        .filter((n) => Number.isFinite(n) && n >= 100 && n <= 900),
      source: 'google',
    }));
    return cachedApiList;
  } catch {
    cachedApiList = CURATED_GOOGLE_FONTS;
    return cachedApiList;
  }
}

const googleReady = new Map<string, Promise<void>>();

/** Loads a Google Fonts family. The promise resolves when the CSS arrived (or failed): only then is measuring text valid. */
export function loadGoogleFont(family: string, weights = [400, 500, 600, 700]): Promise<void> {
  if (typeof document === 'undefined' || loadedFontFamilies.has(family)) return googleReady.get(family) ?? Promise.resolve();
  loadedFontFamilies.add(family);
  const wStr = Array.from(new Set(weights)).sort((a, b) => a - b).join(';');
  const address = (weights: string) => `https://fonts.googleapis.com/css2?family=${encodeURIComponent(family).replace(/%20/g, '+')}:wght@${weights}&display=swap`;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = address(wStr);
  link.dataset.fontFamily = family;
  let triedDefault = wStr === '400;500;600;700';
  const ready = new Promise<void>((ok) => {
    link.onload = () => ok();
    // Google refuses the whole request if the font lacks one of the weights (e.g. 300): retry with only the usual ones
    link.onerror = () => {
      if (triedDefault) return ok();
      triedDefault = true;
      link.href = address('400;500;600;700');
    };
  });
  googleReady.set(family, ready);
  document.head.appendChild(link);
  return ready;
}

/**
 * Finds the font the person typed on Google Fonts. Google is case sensitive, so it tries the
 * ways of writing the name (see `candidatosDeFonte`); returns the right name, or undefined if it does not exist.
 */
export async function findGoogleFont(text: string): Promise<string | undefined> {
  for (const name of fontCandidates(text)) {
    try {
      const r = await fetch(`https://fonts.googleapis.com/css2?family=${encodeURIComponent(name).replace(/%20/g, '+')}:wght@400;700&display=swap`);
      if (r.ok) return name;
    } catch {
      return undefined; // no internet: cannot check
    }
  }
  return undefined;
}

export function loadGoogleFontPreview(family: string): void {
  if (
    typeof document === 'undefined' ||
    loadedFontFamilies.has(family) ||
    previewLoadedFamilies.has(family)
  ) {
    return;
  }
  previewLoadedFamilies.add(family);
  const href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(family).replace(/%20/g, '+')}&text=${encodeURIComponent(family)}&display=swap`;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = href;
  document.head.appendChild(link);
}

export function isFontCached(family: string): boolean {
  return loadedFontFamilies.has(family);
}

export async function queryLocalPcFonts(): Promise<FontCatalogItem[]> {
  const win = window as unknown as {
    queryLocalFonts?: () => Promise<Array<{ family: string }>>;
  };
  if (typeof win.queryLocalFonts !== 'function') {
    return [];
  }
  try {
    const fonts = await win.queryLocalFonts();
    const unique = new Map<string, FontCatalogItem>();
    for (const f of fonts) {
      if (!f.family || unique.has(f.family)) continue;
      const lower = f.family.toLowerCase();
      const category: FontCategory = lower.includes('mono') || lower.includes('code') || lower.includes('consola')
        ? 'mono'
        : lower.includes('serif') || lower.includes('georgia') || lower.includes('times') || lower.includes('garamond')
          ? 'serif'
          : lower.includes('display') || lower.includes('impact') || lower.includes('black')
            ? 'display'
            : 'sans';
      unique.set(f.family, {
        family: f.family,
        category,
        weights: [400, 500, 600, 700],
        source: 'system',
      });
    }
    return Array.from(unique.values()).sort((a, b) => a.family.localeCompare(b.family));
  } catch {
    return [];
  }
}

export async function registerCustomFont(
  family: string,
  url: string,
): Promise<void> {
  if (typeof FontFace === 'undefined' || loadedFontFamilies.has(family)) return;
  const face = new FontFace(family, `url(${url})`);
  const loaded = await face.load();
  document.fonts.add(loaded);
  loadedFontFamilies.add(family);
}
