// Plan (JSON) → video: builds with `apps/editor/src/video/build.ts`, checks the whole video and writes
// the editor project, the frame sheet and the MP4. Needs the editor running (`pnpm dev`).
//   node tools/video-ai/build-plan.mjs references/nimbus/plan.json [--no-mp4]
// In the plan, logos are SVG file paths, relative to the plan folder.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const require = createRequire(path.join(ROOT, 'apps/editor/package.json'));
const { chromium } = require('@playwright/test');

const [file, ...options] = process.argv.slice(2);
if (!file) {
  console.error('Usage: node tools/video-ai/build-plan.mjs <plan.json> [--no-mp4]');
  process.exit(1);
}
const folder = path.dirname(path.resolve(file));
const plan = JSON.parse(fs.readFileSync(file, 'utf8'));
for (const [key, logoPath] of Object.entries(plan.brand?.logo ?? {})) plan.brand.logo[key] = fs.readFileSync(path.join(folder, logoPath), 'utf8');
async function build({ plan, withMp4 }) {
  const { build: buildVideo, browserMetrics } = await import('/src/video/build.ts');
  const { checkVideo } = await import('/src/video/check.ts');
  const { ICON_FONT } = await import('/src/video/components.ts');
  const lib = await import('/src/services/projectLibrary.ts');
  const ex = await import('/src/services/exportService.ts');

  const { title, body, mono } = plan.brand.theme;
  const family = (f, weights) => `family=${f.replace(/ /g, '+')}:wght@${weights}`;
  for (const href of [
    ...[
      [title, '500;600;700'],
      [body, '400;500;600;700'],
      [mono, '400;500'],
    ].map(([f, p]) => `https://fonts.googleapis.com/css2?${family(f, p)}&display=swap`),
    'https://fonts.googleapis.com/icon?family=Material+Icons+Outlined',
  ]) {
    const css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = href;
    await new Promise((ok, error) => {
      css.onload = ok;
      css.onerror = () => error(new Error('did not download: ' + href));
      document.head.append(css);
    });
  }
  for (const f of [`700 60px "${title}"`, `500 60px "${title}"`, `400 30px "${body}"`, `600 30px "${body}"`, `400 30px "${mono}"`, `400 30px "${ICON_FONT}"`])
    if (!(await document.fonts.load(f, 'AaBbCc?.0123')).length) throw new Error('font did not load: ' + f);

  const video = buildVideo(plan, browserMetrics(title));
  if (!video.ok) return { errors: video.errors };

  const file = { kind: 'speed-motion-project', version: 1, project: video.project, layers: video.layers, assets: [], workArea: [0, video.project.totalFrames] };
  const p = lib.parseProjectFile(JSON.parse(JSON.stringify(file)));
  const notifications = checkVideo(p.layers, p.project, p.project.totalFrames);

  const images = new Map();
  for (const l of p.layers.filter((l) => l.kind === 'image' || l.kind === 'svg')) {
    const img = new Image();
    img.src = l.mediaUrl || `data:image/svg+xml;charset=utf-8,${encodeURIComponent(l.svgMarkup)}`;
    await img.decode();
    images.set(l.mediaUrl || `svg:${l.id}`, img);
  }
  const { resolveGroups } = await import('/src/engine/groups.ts');
  const resolved = resolveGroups(p.layers);
  const canvas = document.createElement('canvas');
  canvas.width = p.project.width;
  canvas.height = p.project.height;
  const out = canvas.getContext('2d');
  // a frame with the scene settled, for the sheet
  const frames = video.scenes.map((scene, i) => {
    ex.renderFrame(out, scene.until - 10, p.project, resolved, [], images);
    return { name: `${String(i + 1).padStart(2, '0')} ${scene.name}`, data: canvas.toDataURL('image/jpeg', 0.92).split(',')[1] };
  });

  let mp4;
  if (withMp4) {
    const blob = await ex.exportCompositionToMp4(p.project, p.layers, []);
    mp4 = await new Promise((ok) => {
      const reader = new FileReader();
      reader.onload = () => ok(reader.result.split(',')[1]);
      reader.readAsDataURL(blob);
    });
  }
  return { file, notifications, frames, mp4, seconds: p.project.totalFrames / p.project.fps, scenes: video.scenes };
}

const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'] });
const page = await browser.newPage();
const pageErrors = [];
page.on('console', (m) => m.type() === 'error' && pageErrors.push(m.text()));
page.on('pageerror', (e) => pageErrors.push(e.message));
await page.route((u) => u.pathname.startsWith('/api/'), (r) => r.fulfill({ json: { assets: [] } }));
await page.goto('http://localhost:5173/');
page.setDefaultTimeout(0);
const r = await page.evaluate(build, { plan, withMp4: !options.includes('--no-mp4') });

if (r.errors) {
  console.log('Plan refused:\n- ' + r.errors.join('\n- '));
  process.exitCode = 1;
} else {
  const outFolder = path.join(folder, 'built');
  fs.mkdirSync(outFolder, { recursive: true });
  fs.writeFileSync(path.join(outFolder, 'video.motion.json'), JSON.stringify(r.file));
  if (r.mp4) fs.writeFileSync(path.join(outFolder, 'video.mp4'), Buffer.from(r.mp4, 'base64'));
  const sheet = await browser.newPage({ viewport: { width: 1600, height: 400 } });
  await sheet.setContent(
    `<body style="margin:0;padding:12px;background:#222;display:grid;grid-template-columns:repeat(3,1fr);gap:12px;font:14px sans-serif;color:#ddd">${r.frames
      .map((q) => `<figure style="margin:0"><img style="width:100%;display:block" src="data:image/jpeg;base64,${q.data}"><figcaption style="padding-top:4px">${q.name}</figcaption></figure>`)
      .join('')}</body>`,
  );
  await sheet.screenshot({ path: path.join(outFolder, 'sheet.png'), fullPage: true });
  console.log({ seconds: r.seconds, notifications: r.notifications, errors: pageErrors, outFolder });
  console.log(r.scenes.map((c) => `${c.name}: ${((c.until - c.from + 1) / 30).toFixed(1)} s, text ${c.entrance ?? '-'}, transition ${c.transition ?? '-'}`).join('\n'));
}
await browser.close();
