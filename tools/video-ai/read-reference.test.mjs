// "Done when": a link or MP4 becomes sheets and cuts;
// a link that asks for login explains it and asks for the MP4; each video reports images and tokens.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  downloadArgs, explainDownloadFailure, movementSheetFps, readReference, newest, movements, folderName, sheetTimes,
} from './read-reference.mjs';

const temFfmpeg = (() => {
  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
})();

test('only accepts http(s) links and never uses the user login', () => {
  const args = downloadArgs('https://x.com/someone/status/1', 'folder');
  assert.ok(args.includes('--ignore-config'), 'ignores config that could carry cookies');
  assert.ok(!args.some((a) => a.startsWith('--cookies') || a === '--username' || a === '--netrc'));
  assert.deepEqual(args.slice(-2), ['--', 'https://x.com/someone/status/1']);
  assert.throws(() => downloadArgs('file:///c:/secret', 'folder'), /http/);
  assert.throws(() => downloadArgs('--exec=calc', 'folder'), /http/);
});

test('different YouTube links do not share a folder', () => {
  const a = folderName('https://www.youtube.com/watch?v=aaaaaaaaaaa');
  const b = folderName('https://www.youtube.com/watch?v=bbbbbbbbbbb');
  assert.notEqual(a, b);
  assert.match(a, /^youtube-com-watch-[0-9a-f]{8}$/);
});

test('a link asking for login explains and asks for the MP4', () => {
  const msg = explainDownloadFailure('ERROR: [Instagram] abc: login required to access this content');
  assert.match(msg, /login/i);
  assert.match(msg, /MP4/);
  assert.match(explainDownloadFailure('ERROR: Unsupported URL: https://example.com'), /MP4/);
});

test('uses the newest yt-dlp and warns when it is outdated', () => {
  assert.equal(newest([{ version: '2024.08.06' }, { version: '2026.10.26' }, { version: '' }]).version, '2026.10.26');
  assert.equal(newest([{ version: '' }]), null);
  const msg = explainDownloadFailure('HTTP Error 400: Bad Request\nERROR: Please sign in');
  assert.match(msg, /outdated/);
});

test('sheets have at most 48 frames and include the frame right after each cut', () => {
  const t = sheetTimes(90, [10.01, 55.5]);
  assert.ok(t.length <= 48);
  assert.ok(t.some((x) => Math.abs(x - 10.11) < 0.02));
  assert.ok(t.some((x) => Math.abs(x - 55.6) < 0.02));
  assert.deepEqual(t, [...t].sort((a, b) => a - b));
  assert.ok(sheetTimes(2, []).length >= 8, 'a short video still shows the pace');
});

test('movements join neighbor samples and ignore the cuts', () => {
  // 15 samples per second: still, 1 to 2 s of movement, still, hard cut at 3 s
  const diffs = Array.from({ length: 60 }, (_, i) => (i >= 15 && i < 30 ? 6 : i === 45 ? 80 : 0.2));
  const m = movements(diffs, 15, [3]);
  assert.equal(m.length, 1);
  assert.ok(Math.abs(m[0].start - 1) < 0.1);
  assert.ok(Math.abs(m[0].duration - 1) < 0.2);
});

test('a discreet text entrance also counts as movement', () => {
  const diffs = Array.from({ length: 45 }, (_, i) => (i >= 15 && i < 27 ? 0.4 : 0.05));
  const m = movements(diffs, 15, []);
  assert.equal(m.length, 1);
  assert.equal(m[0].strength, 'light');
});

test('an MP4 becomes sheets, cuts and a summary with the size in tokens', { skip: !temFfmpeg && 'without ffmpeg' }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ref-'));
  const video = path.join(dir, 'sample.mp4');
  // 2 s red + 2 s blue = one cut at 2 s
  execFileSync('ffmpeg', ['-loglevel', 'error', '-f', 'lavfi', '-i', 'color=red:s=640x360:d=2:r=30',
    '-f', 'lavfi', '-i', 'color=blue:s=640x360:d=2:r=30', '-filter_complex', '[0][1]concat=n=2', '-pix_fmt', 'yuv420p', video]);
  const r = await readReference(video, { out: path.join(dir, 'exit') });
  assert.ok(Math.abs(r.duration - 4) < 0.1);
  assert.equal(r.format, '16:9');
  assert.equal(r.cuts.length, 1);
  assert.ok(Math.abs(r.cuts[0] - 2) < 0.1);
  assert.ok(r.sheets.length >= 1);
  assert.ok(r.sheets.every((f) => fs.existsSync(f.file) && f.times.length <= 16));
  assert.ok(r.approximateTokens > 0 && r.approximateTokens < 8000);
  assert.ok(fs.existsSync(path.join(dir, 'exit', 'summary.json')));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('a long video asks for the stretch', { skip: !temFfmpeg && 'without ffmpeg' }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ref-'));
  const video = path.join(dir, 'long.mp4');
  execFileSync('ffmpeg', ['-loglevel', 'error', '-f', 'lavfi', '-i', 'color=black:s=160x90:d=95:r=5', '-pix_fmt', 'yuv420p', video]);
  await assert.rejects(readReference(video, { out: path.join(dir, 's') }), /stretch/);
  const r = await readReference(video, { out: path.join(dir, 's'), start: 5, end: 15 });
  assert.ok(Math.abs(r.duration - 10) < 0.3);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('movement sheets: 8 frames per second, fewer on long video', () => {
  assert.equal(movementSheetFps(30), 8);
  assert.ok(movementSheetFps(90) < 8);
  assert.ok(movementSheetFps(90) * 90 <= 480);
});
