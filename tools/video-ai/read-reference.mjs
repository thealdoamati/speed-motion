/**
 * Reference reader: link (X, Instagram, YouTube…) or video file →
 * frame sheets + cut times + moving stretches + movement sheets
 * (`movement-N.jpg`, consecutive frames). References are for understanding animations: read the movement
 * sheets and note the techniques in the library (`apps/api/src/library.ts`).
 *
 * Usage: node tools/video-ai/read-reference.mjs <link|file> [--start s] [--end s] [--out folder]
 * Needs ffmpeg/ffprobe (and yt-dlp for links) on PATH.
 */
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

const MAX_SECONDS = 90;
const MAX_SHEETS = 3;
const PER_SHEET = 16;
const MOVEMENT_FPS = 15;
/** movement sheets: consecutive frames, to see how things move */
const MAX_MOVEMENT_SHEETS = 10;
const PER_MOVEMENT_SHEET = 48;

/** No shell: the link and path are never interpreted as a command. */
async function execute(program, args, options = {}) {
  return run(program, args, { maxBuffer: 256 * 1024 * 1024, windowsHide: true, ...options });
}

export function downloadArgs(link, folder) {
  if (!/^https?:\/\//i.test(link)) throw new Error('The link must start with http:// or https://.');
  return [
    '--ignore-config', // does not inherit cookies/login from a user configuration
    '--no-playlist',
    '--max-filesize', '200M',
    '-f', 'bv*[height<=720]+ba/b[height<=720]/b',
    '--merge-output-format', 'mp4',
    '-o', path.join(folder, 'original.%(ext)s'),
    '--',
    link,
  ];
}

export function explainDownloadFailure(error) {
  // old yt-dlp versions fail on YouTube with a message that looks like a login one
  if (/precondition check failed|HTTP Error 400|nsig extraction|please update/i.test(error)) {
    return 'yt-dlp is outdated (run: python -m pip install -U yt-dlp) or send me the MP4 file.';
  }
  const asksLogin = /log ?in|sign in|cookies|private|rate.?limit|empty media response|not available/i.test(error);
  const reason = asksLogin
    ? 'This link asks for a login (or is private), and we do not use yours.'
    : 'I could not download the video from this link.';
  return `${reason} Download the video and send me the MP4 file.`;
}

/** Instants (s) that go to the sheets: evenly spaced + right after each cut. */
export function sheetTimes(duration, cuts) {
  const max = MAX_SHEETS * PER_SHEET;
  const afterCut = cuts.map((c) => c + 0.1).filter((t) => t < duration).slice(0, PER_SHEET);
  // ~4 frames per second, between 8 and whatever fits
  const n = Math.max(8, Math.min(max - afterCut.length, Math.round(duration * 4)));
  const even = Array.from({ length: n }, (_, i) => (duration * i) / n);
  const all = [...even, ...afterCut].sort((a, b) => a - b);
  return all.filter((t, i) => i === 0 || t - all[i - 1] > 0.03).map((t) => Math.round(t * 100) / 100);
}

/** Frames per second of the movement sheets: 8, or fewer if the video is long. */
export function movementSheetFps(duration) {
  return Math.min(8, (MAX_MOVEMENT_SHEETS * PER_MOVEMENT_SHEET) / duration);
}

async function buildMovementSheets(video, crop, duration, vertical, folder) {
  const [w, h] = vertical ? [144, 256] : [256, 144];
  const fps = movementSheetFps(duration);
  await execute('ffmpeg', [
    '-loglevel', 'error', ...crop, '-i', video, '-an',
    '-vf', `fps=${fps},scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2,tile=6x8:padding=3:color=red`,
    '-q:v', '4', '-y', path.join(folder, 'movement-%d.jpg'),
  ]);
  const total = Math.ceil((duration * fps) / PER_MOVEMENT_SHEET);
  return Array.from({ length: total }, (_, i) => path.join(folder, `movement-${i + 1}.jpg`)).filter((f) => fs.existsSync(f));
}

/** Moving stretches from the average difference between consecutive samples (0–255). */
export function movements(differences, fps, cuts) {
  const sorted = [...differences].sort((a, b) => a - b);
  const base = sorted[Math.floor(sorted.length * 0.25)] ?? 0;
  // still stays at ~0.05; a text entrance on a flat background, between 0.2 and 1
  const limit = Math.max(0.18, base * 3);
  const atCut = (i) => cuts.some((c) => Math.abs(i / fps - c) <= 1.5 / fps);
  const stretches = [];
  let current = null;
  differences.forEach((d, i) => {
    if (d <= limit || atCut(i)) return;
    if (current && i - current.end <= 2) {
      current.end = i;
      current.peak = Math.max(current.peak, d);
    } else {
      current = { ini: i, end: i, peak: d };
      stretches.push(current);
    }
  });
  return stretches
    .filter((t) => t.end > t.ini)
    .map((t) => ({
      start: Math.round((t.ini / fps) * 100) / 100,
      duration: Math.round(((t.end - t.ini + 1) / fps) * 100) / 100,
      strength: t.peak > 10 ? 'strong' : t.peak > 1.5 ? 'medium' : 'light',
    }));
}

/** There may be more than one install (executable and Python package): uses the newest. */
export function newest(options) {
  return options.filter((o) => o.version).sort((a, b) => b.version.localeCompare(a.version))[0] ?? null;
}

async function findYtDlp() {
  const options = [
    { program: 'yt-dlp', before: [] },
    { program: 'python', before: ['-m', 'yt_dlp'] },
    { program: 'python3', before: ['-m', 'yt_dlp'] },
  ];
  await Promise.all(
    options.map(async (o) => {
      try {
        o.version = (await execute(o.program, [...o.before, '--version'])).stdout.trim();
      } catch {
        o.version = '';
      }
    }),
  );
  return newest(options);
}

async function download(link, folder) {
  const args = downloadArgs(link, folder);
  const ytDlp = await findYtDlp();
  if (!ytDlp) throw new Error('yt-dlp is not installed. Send me the MP4 file.');
  try {
    await execute(ytDlp.program, [...ytDlp.before, ...args]);
  } catch (e) {
    throw new Error(explainDownloadFailure(String(e.stderr ?? e.message)));
  }
  const downloaded = fs.readdirSync(folder).find((f) => /^original\.(mp4|mkv|webm|mov)$/i.test(f));
  if (!downloaded) throw new Error(explainDownloadFailure('no file'));
  return path.join(folder, downloaded);
}

async function probe(video) {
  const { stdout } = await execute('ffprobe', [
    '-v', 'error', '-select_streams', 'v:0',
    '-show_entries', 'stream=width,height:stream_side_data=rotation:format=duration', '-of', 'json', video,
  ]);
  const info = JSON.parse(stdout);
  const s = info.streams?.[0];
  if (!s) throw new Error('This file has no video image.');
  const rotated = Math.abs(s.side_data_list?.[0]?.rotation ?? 0) === 90;
  return {
    width: rotated ? s.height : s.width,
    height: rotated ? s.width : s.height,
    duration: Number(info.format.duration),
  };
}

const formatOf = (w, h) => {
  const r = w / h;
  const names = [['16:9', 16 / 9], ['9:16', 9 / 16], ['1:1', 1], ['4:5', 4 / 5]];
  return names.find(([, v]) => Math.abs(r - v) / v < 0.04)?.[0] ?? `${w}x${h}`;
};

async function findCuts(video, crop) {
  const { stderr } = await execute('ffmpeg', [
    '-hide_banner', ...crop, '-i', video, '-an', '-vf', "select='gt(scene,0.3)',showinfo", '-f', 'null', '-',
  ]);
  return [...stderr.matchAll(/pts_time:([\d.]+)/g)].map((m) => Math.round(Number(m[1]) * 100) / 100);
}

async function measureDifferences(video, crop) {
  const w = 64;
  const h = 36;
  const { stdout } = await execute(
    'ffmpeg',
    ['-loglevel', 'error', ...crop, '-i', video, '-an', '-vf', `fps=${MOVEMENT_FPS},scale=${w}:${h},format=gray`, '-f', 'rawvideo', '-'],
    { encoding: 'buffer' },
  );
  const size = w * h;
  const diffs = [0];
  for (let o = size; o + size <= stdout.length; o += size) {
    let sum = 0;
    for (let i = 0; i < size; i++) sum += Math.abs(stdout[o + i] - stdout[o - size + i]);
    diffs.push(sum / size);
  }
  return diffs;
}

async function buildSheets(video, start, times, vertical, folder) {
  const cell = vertical ? { w: 216, h: 384 } : { w: 384, h: 216 };
  const tmp = fs.mkdtempSync(path.join(folder, 'frames-'));
  const sheets = [];
  try {
    for (let f = 0; f * PER_SHEET < times.length; f++) {
      const group = times.slice(f * PER_SHEET, (f + 1) * PER_SHEET);
      for (const [i, t] of group.entries()) {
        await execute('ffmpeg', [
          '-loglevel', 'error', '-ss', String(start + t), '-i', video, '-frames:v', '1',
          '-vf', `scale=${cell.w}:${cell.h}:force_original_aspect_ratio=decrease,pad=${cell.w}:${cell.h}:(ow-iw)/2:(oh-ih)/2`,
          '-y', path.join(tmp, `f${f}_${String(i).padStart(2, '0')}.png`),
        ]);
      }
      const columns = 4;
      const lines = Math.ceil(group.length / columns);
      const file = path.join(folder, `sheet-${f + 1}.jpg`);
      await execute('ffmpeg', [
        '-loglevel', 'error', '-framerate', '1', '-i', path.join(tmp, `f${f}_%02d.png`),
        '-vf', `tile=${columns}x${lines}:padding=4:color=red`, '-frames:v', '1', '-q:v', '3', '-y', file,
      ]);
      sheets.push({ file, times: group, width: cell.w * columns + 12, height: cell.h * lines + 4 * (lines - 1) });
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  return sheets;
}

/** Readable name + a code of the whole address (YouTube links only differ after the "?"). */
export function folderName(origin) {
  const isLink = /^https?:/i.test(origin);
  const parts = origin.replace(/^https?:\/\/(www\.)?/i, '').replace(/\.(mp4|mov|webm|mkv)$/i, '').split(/[\/]/);
  const name = (isLink ? parts.join('-').replace(/[?#].*$/, '') : (parts.at(-1) ?? ''))
    .replace(/[^a-z0-9]+/gi, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 50) || 'reference';
  return `${name}-${createHash('sha1').update(origin).digest('hex').slice(0, 8)}`;
}

export async function readReference(origin, { out, start = 0, end } = {}) {
  const folder = path.resolve(out ?? path.join(ROOT, 'references', folderName(origin)));
  fs.mkdirSync(folder, { recursive: true });
  const isLink = /^[a-z][a-z0-9+.-]+:\/\//i.test(origin);
  if (!isLink && !fs.existsSync(origin)) throw new Error(`File not found: ${origin}`);
  const video = isLink ? await download(origin, folder) : path.resolve(origin);

  const { width, height, duration: total } = await probe(video);
  const until = Math.min(end ?? total, total);
  const duration = until - start;
  if (!(duration > 0)) throw new Error('The requested stretch is outside the video.');
  if (duration > MAX_SECONDS + 0.5) {
    throw new Error(`The video has ${Math.round(total)} s. Give the stretch (up to ${MAX_SECONDS} s) with --start and --end.`);
  }

  const crop = ['-ss', String(start), '-t', String(duration)];
  const cuts = await findCuts(video, crop);
  const stretches = movements(await measureDifferences(video, crop), MOVEMENT_FPS, cuts);
  const sheets = await buildSheets(video, start, sheetTimes(duration - 0.05, cuts), height > width, folder);

  const motion = await buildMovementSheets(video, crop, duration, height > width, folder);

  const summary = {
    origin,
    duration: Math.round(duration * 100) / 100,
    format: formatOf(width, height),
    cuts,
    movements: stretches,
    sheets,
    movementSheets: motion,
    images: sheets.length,
    // approximate Claude vision rule: pixels / 750
    approximateTokens: sheets.reduce((n, f) => n + Math.ceil((f.width * f.height) / 750), 0),
  };
  fs.writeFileSync(path.join(folder, 'summary.json'), JSON.stringify(summary, null, 2));
  return summary;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const option = (name) => {
    const i = args.indexOf(`--${name}`);
    return i < 0 ? undefined : args.splice(i, 2)[1];
  };
  const [start, end, out] = [option('start'), option('end'), option('out')];
  const origin = args[0];
  if (!origin) {
    console.error('Usage: node tools/video-ai/read-reference.mjs <link|file> [--start s] [--end s] [--out folder]');
    process.exit(1);
  }
  readReference(origin, { out, start: Number(start ?? 0), end: end === undefined ? undefined : Number(end) })
    .then((r) => console.log(JSON.stringify(r, null, 2)))
    .catch((e) => {
      console.error(e.message);
      process.exit(1);
    });
}
