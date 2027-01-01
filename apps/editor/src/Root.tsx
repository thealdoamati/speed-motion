/** Which screen is open: Create (the first) or the full editor. `?editor` goes straight to the editor. */
import React, { useEffect, useRef, useState } from 'react';
import { App } from './App';
import { CreateScreen, NEW_SESSION, type Session } from './components/create/CreateScreen';
import { withEdits, type Video } from './components/create/video';
import { change } from './components/create/history';
import { saveCurrentProject, type CurrentProjectData } from './components/ProjectsModal';
import { storing, store, recover } from './components/create/persist';
import type { ThemeMode } from './types/motion';

const savedTheme = (): ThemeMode => {
  try {
    return (localStorage.getItem('speed-motion-theme') ?? localStorage.getItem('motion-mcp-theme')) === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
};

export const Root: React.FC = () => {
  const [screen, setScreen] = useState<'create' | 'editor'>(() => (new URLSearchParams(window.location.search).has('editor') ? 'editor' : 'create'));
  const [session, setSession] = useState<Session>(NEW_SESSION);
  const [theme, setTheme] = useState<ThemeMode>(savedTheme);
  // in dev, refresh returns to where it stopped, without calling the AI again
  const [recovered, setRecovered] = useState(!storing);
  useEffect(() => {
    if (!storing) return;
    void recover().then((s) => {
      if (s) setSession(s);
      setRecovered(true);
    });
  }, []);
  useEffect(() => {
    if (recovered) store(session);
  }, [session, recovered]);

  useEffect(() => {
    if (screen !== 'create') return;
    document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem('speed-motion-theme', theme);
    } catch {
      // ignore
    }
  }, [screen, theme]);

  /** the Create video that was opened in the editor */
  const carried = useRef<Video | null>(null);

  // the video becomes a new project in the library: nothing already saved is overwritten
  const openEditor = async (video?: Video) => {
    if (video) await saveCurrentProject({ project: video.project, layers: video.layers, assets: video.assets ?? [], workArea: [0, video.project.totalFrames] }, null);
    carried.current = video ?? null;
    setScreen('editor');
  };

  /** Goes back to Create bringing what was changed (if it is still the same video); it can be undone. */
  const goBack = async (edited?: CurrentProjectData) => {
    const before = carried.current;
    if (before && edited && edited.project.name === before.project.name) {
      const next = await withEdits(before, edited);
      setSession((s) => (s.video ? { ...s, step: 'studio', video: change(s.video, next) } : s));
    }
    setTheme(savedTheme());
    setScreen('create');
  };

  if (!recovered && screen === 'create') return null;
  if (screen === 'editor')
    return <App onCreate={(edited) => void goBack(edited)} />;
  return <CreateScreen session={session} onSession={setSession} theme={theme} onTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))} onEditor={(v) => void openEditor(v)} />;
};
