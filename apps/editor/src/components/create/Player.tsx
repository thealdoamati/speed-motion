/** Plays the video drawing each frame with the same code as the export. */
import React, { useEffect, useMemo, useRef } from 'react';
import { Pause, Play } from 'lucide-react';
import { renderFrame } from '../../services/exportService';
import type { Video } from './video';

/** In the preview, without motion blur: stays light. The MP4 has it. */
const light = (video: Video) => video.layers.map((l) => ({ ...l, motionBlur: false }));

const clock = (frame: number, fps: number) => {
  const s = Math.floor(frame / fps);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

interface Props {
  video: Video;
  frame: number;
  playing: boolean;
  onFrame: (frame: number) => void;
  onPlay: (playing: boolean) => void;
}

export const Player: React.FC<Props> = ({ video, frame, playing, onFrame, onPlay }) => {
  const screen = useRef<HTMLCanvasElement>(null);
  const layers = useMemo(() => light(video), [video]);
  const { project, images } = video;
  const current = Math.min(frame, project.totalFrames - 1);

  useEffect(() => {
    const ctx = screen.current?.getContext('2d');
    if (ctx) renderFrame(ctx, current, project, layers, [], images);
  }, [current, project, layers, images]);

  // the clock rules: if the machine cannot keep up, skip frames instead of slowing down
  const startedAt = useRef(current);
  startedAt.current = current;
  useEffect(() => {
    if (!playing) return;
    const start = performance.now();
    const from = startedAt.current >= project.totalFrames - 1 ? 0 : startedAt.current;
    let id = requestAnimationFrame(function step(now) {
      const f = from + Math.floor(((now - start) / 1000) * project.fps);
      if (f >= project.totalFrames - 1) {
        onFrame(project.totalFrames - 1);
        onPlay(false);
        return;
      }
      onFrame(Math.max(from, f));
      id = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(id);
  }, [playing, project, onFrame, onPlay]);

  return (
    <div className="create-player">
      <button type="button" className="create-screen" onClick={() => onPlay(!playing)} aria-label={playing ? 'Pause video' : 'Play video'}>
        <canvas ref={screen} width={project.width} height={project.height} />
      </button>
      <div className="create-controls">
        <button type="button" className="create-icon" onClick={() => onPlay(!playing)} aria-label={playing ? 'Pause' : 'Play'}>
          {playing ? <Pause size={16} strokeWidth={1.5} /> : <Play size={16} strokeWidth={1.5} />}
        </button>
        <input
          className="create-bar"
          type="range"
          min={0}
          max={project.totalFrames - 1}
          value={current}
          onChange={(e) => {
            onPlay(false);
            onFrame(Number(e.target.value));
          }}
          aria-label="Video position"
        />
        <span className="mono create-time">
          {clock(current, project.fps)} / {clock(project.totalFrames, project.fps)}
        </span>
      </div>
    </div>
  );
};

/** One frame of each scene, already settled, as a thumbnail. */
export function thumbnails(video: Video, width = 320): string[] {
  const height = Math.round((width * video.project.height) / video.project.width);
  const big = document.createElement('canvas');
  big.width = video.project.width;
  big.height = video.project.height;
  const little = document.createElement('canvas');
  little.width = width;
  little.height = height;
  const layers = light(video);
  return video.scenes.map((c) => {
    const [g, p] = [big.getContext('2d'), little.getContext('2d')];
    if (!g || !p) return '';
    renderFrame(g, Math.max(c.from, c.until - 11), video.project, layers, [], video.images);
    p.drawImage(big, 0, 0, width, height);
    return little.toDataURL('image/jpeg', 0.8);
  });
}
