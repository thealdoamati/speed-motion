/** Creation flow: request → questions → script → video. The chat uses the AI; the script is still the sample. */
import React, { useCallback, useRef, useState } from 'react';
import { Download, Moon, PenTool, Redo2, Sun, Undo2 } from 'lucide-react';
import { serverAgent } from '../../ai/server';
import type { Agent, Attachments, Understanding, Answers } from '../../ai/agent';
import { checkCalls } from '@speed-motion/ai';
import { applyAll, describeChange, pin } from '../../ai/apply';
import { begin, undo, change, redo, type History } from './history';
import { interpret } from '../../ai/interpret';
import type { ToolCall } from '@speed-motion/ai';
import { MAX_IMAGES } from '../../video/image';
import { placeImages } from '../../video/photos';
import type { Plan } from '../../video/plan';
import { exportCompositionToMp4 } from '../../services/exportService';
import type { ThemeMode } from '../../types/motion';
import { Chat, type Message } from './Chat';
import { Skeleton, type Waiting } from './Skeleton';
import { Studio, type Change } from './Studio';
import { Request } from './Request';
import { Brand } from '../brand/Brand';
import { Questions } from './Questions';
import { Script } from './Script';
import { generateVideo, whatFits, type Video } from './video';
import './create.css';

const STEPS = [
  { id: 'request', name: 'Request' },
  { id: 'questions', name: 'Questions' },
  { id: 'script', name: 'Script' },
  { id: 'studio', name: 'Video' },
] as const;

/** Everything that must survive a trip to the full editor and back. */
export interface Session {
  step: (typeof STEPS)[number]['id'];
  understanding?: Understanding;
  answers: Answers;
  script?: Plan;
  video?: History<Video>;
  conversation: Message[];
}
export const NEW_SESSION: Session = { step: 'request', answers: {}, conversation: [] };

const agent: Agent = serverAgent();
const pause = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

interface Props {
  session: Session;
  onSession: (f: (s: Session) => Session) => void;
  theme: ThemeMode;
  onTheme: () => void;
  /** opens the full editor; with a video, takes it along */
  onEditor: (video?: Video) => void;
}

export const CreateScreen: React.FC<Props> = ({ session, onSession, theme, onTheme, onEditor }) => {
  const [waiting, setWaiting] = useState<Waiting | null>(null);
  const [thinking, setThinking] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [focus, setFocus] = useState<number | null>(null);
  const [frame, setFrame] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [exporting, setExporting] = useState<number | null>(null);
  const [lastChange, setChange] = useState<Change | null>(null);
  const by = useCallback((part: Partial<Session>) => onSession((s) => ({ ...s, ...part })), [onSession]);
  const speak = (...messages: Message[]) => onSession((s) => ({ ...s, conversation: [...s.conversation, ...messages] }));
  const video = session.video?.now;
  const noVideo = session.step === 'studio' && !!video && !waiting;
  // the AI takes a few seconds: used to check the video is still the same when it answers
  const lastOne = useRef(session);
  lastOne.current = session;

  const understand = async (request: string, attachments: Attachments) => {
    setWaiting('questions');
    setErrors([]);
    let understanding: Understanding;
    try {
      understanding = await agent.understand(request, attachments);
    } catch (error) {
      // without this the loading never stopped when the AI refused (invalid key, no credit)
      setWaiting(null);
      return setErrors([error instanceof Error ? error.message : 'I could not understand the request. Try again.']);
    }
    setWaiting(null);
    by({ step: 'questions', understanding, answers: {}, conversation: [] });
  };
  const writeScript = async () => {
    setWaiting('script');
    setErrors([]);
    let script: Plan;
    try {
      script = await agent.writeScript(session.understanding!, session.answers);
    } catch (error) {
      setWaiting(null);
      return setErrors([error instanceof Error ? error.message : 'Could not write the script.']);
    }
    setWaiting(null);
    setErrors([]);
    setFocus(null);
    // the images the person (or the site) brought follow the plan, for image cards
    const images = session.understanding!.attachments.images;
    if (images?.length) script = placeImages({ ...script, images: Object.fromEntries(images.slice(0, MAX_IMAGES).map((im, i) => [`i${i + 1}`, im])) });
    by({ step: 'script', script, conversation: [{ who: 'ai', text: `I wrote ${script.scenes.length} beats. Want to change something? Just ask.` }] });
  };
  const build = async () => {
    setWaiting('video');
    const [r] = await Promise.all([generateVideo(session.script!), pause(2600)]);
    setWaiting(null);
    if (!r.ok) return setErrors(r.errors);
    const next = { ...r.video, plan: pin(r.video.plan, r.video.scenes) };
    setFocus(null);
    setChange(null);
    setFrame(0);
    setPlaying(true);
    by({ step: 'studio', script: next.plan, video: begin(next) });
    speak({ who: 'ai', text: `Ready: ${next.scenes.length} scenes, ${Math.round(next.project.totalFrames / next.project.fps)} seconds. Watch it and tell me what to change.` });
  };
  /** rebuilds and tells the studio what changed, so it can show it */
  const swapVideo = async (plan: Plan, call?: ToolCall, others = 0) => {
    const r = await generateVideo(plan);
    if (!r.ok) return r.errors;
    const next = { ...r.video, plan: pin(r.video.plan, r.video.scenes) };
    const losesEdits = lastOne.current.video?.now.noEditor;
    onSession((s) => ({ ...s, video: change(s.video!, next), script: next.plan }));
    if (losesEdits) speak({ who: 'ai', text: 'I rebuilt the video with that change, so the edits made in the full editor are gone. Undo brings them back.' });
    setChange({ call, text: call ? describeChange(call) + (others ? ` and more: ${others}` : '') : 'Card updated', video: next });
    return [];
  };

  /** Switches tab. Returning to the video with a changed script, rebuilds (and it can be undone). */
  const goTo = async (step: Session['step']) => {
    const { script, video: v } = lastOne.current;
    if (step !== 'studio' || !script || !v || script === v.now.plan) return by({ step });
    setWaiting('video');
    const reasons = await swapVideo(script);
    setWaiting(null);
    setChange(null);
    if (reasons.length) {
      setErrors(reasons);
      return by({ step: 'script' });
    }
    by({ step });
  };

  /** A request in the conversation: code solves the common ones, the AI the rest; both use the tools. */
  const ask = async (text: string) => {
    const plan = noVideo ? video!.plan : session.script!;
    const scene = focus === null ? undefined : Math.min(focus, plan.scenes.length - 1) + 1;
    const durations = noVideo ? video!.scenes.map((c) => (c.until - c.from + 1) / video!.project.fps) : undefined;
    speak({ who: 'user', text });

    let calls = interpret(text, plan, { scene, durations });
    let answer = 'Done.';
    if (typeof calls === 'string') return speak({ who: 'ai', text: calls });
    if (!calls) {
      setThinking(true);
      let r: Awaited<ReturnType<Agent['adjust']>>;
      try {
        r = await agent.adjust(plan, scene, text, session.conversation);
      } catch (error) {
        return speak({ who: 'ai', text: `${(error as Error).message} The video stays as it was.` });
      } finally {
        setThinking(false);
      }
      const now = noVideo ? lastOne.current.video?.now.plan : lastOne.current.script;
      if (now !== plan) return speak({ who: 'ai', text: 'The video changed while I was thinking. Please ask again.' });
      // the answer from any AI is checked before touching the video
      const checked = checkCalls(r.calls.map(({ name, ...input }) => ({ name, input })), plan.scenes.length, Object.keys(plan.images ?? {}));
      calls = checked.calls;
      answer = checked.rejected ? 'One of the changes made no sense and was left out.' : r.answer;
    }
    if (!calls.length) return speak({ who: 'ai', text: answer });
    const next = applyAll(plan, calls);
    if (noVideo) {
      setThinking(true);
      let reasons = await swapVideo(next, calls[0], calls.length - 1);
      // one change that does not fit does not take the others down: apply one by one and leave out only the failing one
      if (reasons.length && calls.length > 1) {
        const part = await whatFits(plan, calls);
        if (part.done.length && !(await swapVideo(part.plan, part.done[0], part.done.length - 1)).length) {
          calls = part.done;
          answer = `I did what fit. Left out: ${part.reasons.join(' ')}`;
          reasons = [];
        }
      }
      setThinking(false);
      if (reasons.length) return speak({ who: 'ai', text: `That did not work: ${reasons.join(' ')} The video stays as it was.` });
    } else {
      setErrors([]);
      by({ script: next });
    }
    speak({ who: 'ai', text: answer, achievements: calls.map(describeChange) });
  };

  const exportVideo = async () => {
    setPlaying(false);
    setExporting(0);
    try {
      const blob = await exportCompositionToMp4(video!.project, video!.layers, [], { onProgress: setExporting });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${video!.project.name}.mp4`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      speak({ who: 'ai', text: e instanceof Error ? e.message : 'Could not export.' });
    } finally {
      setExporting(null);
    }
  };

  const current = STEPS.findIndex((p) => p.id === session.step);
  const reachable = (id: Session['step']) => id === 'request' || (id === 'questions' && !!session.understanding) || (id === 'script' && !!session.script) || (id === 'studio' && !!video);

  const chat = (
    <Chat
      conversation={session.conversation}
      thinking={thinking}
      suggestions={noVideo ? ['Shorter phrases', 'More impact', 'Blue color', 'Faster'] : ['Shorter phrases', 'More impact', 'Remove scene 3']}
      focus={focus === null ? undefined : `Scene ${focus + 1}`}
      onBlurred={() => setFocus(null)}
      onRequest={(t) => void ask(t)}
    />
  );

  return (
    <div className="create">
      <header className="create-top">
        <div className="create-top-start">
          <button type="button" className="create-brand" onClick={() => onSession(() => NEW_SESSION)} title="Start another video">
            <Brand />
          </button>
          {noVideo && (
            <>
              <button type="button" className="create-round" disabled={!session.video!.before.length} onClick={() => onSession((s) => ({ ...s, video: undo(s.video!), script: undo(s.video!).now.plan }))} aria-label="Undo" title="Undo">
                <Undo2 size={16} />
              </button>
              <button type="button" className="create-round" disabled={!session.video!.after.length} onClick={() => onSession((s) => ({ ...s, video: redo(s.video!), script: redo(s.video!).now.plan }))} aria-label="Redo" title="Redo">
                <Redo2 size={16} />
              </button>
            </>
          )}
        </div>

        <nav className="create-tabs" aria-label="Steps">
          <i className="create-tabs-marker" style={{ transform: `translateX(${current * 100}%)` }} aria-hidden="true" />
          {STEPS.map((p, i) => (
            <button type="button" key={p.id} aria-current={i === current ? 'step' : undefined} disabled={!reachable(p.id) || !!waiting} onClick={() => void goTo(p.id)}>
              {p.name}
            </button>
          ))}
        </nav>

        <div className="create-top-end">
          <span className="create-badge" title="The questions and the script are still fixed; the adjustment chat uses the AI">
            Sample script
          </span>
          <button type="button" className="create-theme" onClick={onTheme} aria-label="Change theme" data-theme={theme}>
            <Sun size={15} />
            <Moon size={15} />
          </button>
          <button type="button" className="create-round" onClick={() => onEditor(noVideo ? video : undefined)} aria-label={noVideo ? 'Open in the editor' : 'Full editor'} title={noVideo ? 'Open in the editor' : 'Full editor'}>
            <PenTool size={16} />
          </button>
          {noVideo && (
            <button type="button" className="create-button create-button-strong" onClick={() => void exportVideo()} disabled={exporting !== null}>
              <Download size={15} />
              {exporting === null ? 'Export' : `${Math.round(exporting)}%`}
            </button>
          )}
        </div>
      </header>

      <main className="create-body">
        {waiting ? (
          <Skeleton from={waiting} />
        ) : noVideo ? (
          <Studio
            video={video!}
            chat={chat}
            focus={focus}
            onFocused={setFocus}
            onChange={swapVideo}
            lastChange={lastChange}
            onUndo={() => {
              setChange(null);
              onSession((s) => ({ ...s, video: undo(s.video!), script: undo(s.video!).now.plan }));
            }}
            frame={frame}
            playing={playing}
            onFrame={setFrame}
            onPlay={setPlaying}
          />
        ) : session.step === 'script' && session.script ? (
          <Script
            plan={session.script}
            errors={errors}
            chat={chat}
            onChange={(script) => {
              setErrors([]);
              by({ script });
            }}
            onBuild={() => void build()}
          />
        ) : session.step === 'questions' && session.understanding ? (
          <Questions e={session.understanding} answers={session.answers} onChange={(understanding, answers) => by({ understanding, answers })} onContinue={() => void writeScript()} notification={errors[0]} />
        ) : (
          <Request onSend={(p, a) => void understand(p, a)} error={errors[0]} />
        )}
      </main>
    </div>
  );
};
