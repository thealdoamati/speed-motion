/**
 * The iPhone Pro Max: the frame is the space black mockup the owner sent (image with the screen cut out,
 * in `device-frame.ts`); the person's photo goes underneath, on the screen, with the same zoom,
 * position and crop adjustment as other cards.
 */
import type { DeviceColor, PhonePosition } from '@speed-motion/ai';
import { IPHONE_FRAME } from './device-frame';
import { photoInBox, type Fit, type PlanImage } from './image';

/** The whole drawing (the mockup measurements). */
export const PHONE = { w: 418, h: 850 } as const;
export const SCREEN = { x: 20.35, y: 19.27, w: 375, h: 812, radius: 52 } as const;

/** There is only one device (space black); the card field `aparelho` is still accepted, with no effect. */
export const DEVICE_NAMES: Record<DeviceColor, string> = { orange: 'Orange', blue: 'Blue', silver: 'Silver' };

/** Phone height in the 1920 × 1080 scene (width follows the drawing proportion). */
export function phoneHeight(position: PhonePosition, titleHeight: number, scene = { w: 1920, h: 1080 }): number {
  if (position === 'side') return 800;
  // exiting at the bottom: larger than the screen, the base is cut
  if (position === 'down') return 1150;
  // whole: what is left below the title, without touching the edge
  return Math.round(Math.min(800, Math.max(480, scene.h - 160 - titleHeight - 56)));
}

export const phoneWidth = (height: number) => (height * PHONE.w) / PHONE.h;

/** `#rrggbb` color or nothing: the screen background goes into the SVG drawing, so nothing else is accepted. */
const safeColor = (c?: string) => (c && /^#[0-9a-f]{6}$/i.test(c) ? c : undefined);

/** How far background and photo go past the screen, under the frame, so no gap remains at the edge. */
const BLEED = 3;

/** The phone SVG with the photo on the screen; `tela` is the background behind the photo (flat color or top to bottom gradient). */
export function phoneSvg(img: PlanImage | undefined, a: Fit, _color: DeviceColor, empty: string, screen?: { from?: string; until?: string }): string {
  const t = SCREEN;
  const [from, until] = [safeColor(screen?.from) ?? '#000000', safeColor(screen?.until)];
  const background = until ? 'url(#fundoDaTela)' : from;
  const s = BLEED;
  const box = { x: t.x - s, y: t.y - s, w: t.w + 2 * s, h: t.h + 2 * s };
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${PHONE.w} ${PHONE.h}">`,
    `<defs><clipPath id="tela"><rect x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" rx="${t.radius + s}"/></clipPath>`,
    until ? `<linearGradient id="fundoDaTela" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${until}"/></linearGradient>` : '',
    '</defs>',
    `<rect x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" rx="${t.radius + s}" fill="${background}"/>`,
    '<g clip-path="url(#tela)">',
    photoInBox(img, box, a, empty),
    '</g>',
    `<image x="0" y="0" width="${PHONE.w}" height="${PHONE.h}" href="${IPHONE_FRAME}"/>`,
    '</svg>',
  ].join('');
}
