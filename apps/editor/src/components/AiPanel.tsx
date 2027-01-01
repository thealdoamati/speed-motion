import React, { useEffect, useRef, useState } from 'react';
import { ArrowUp, ArrowUpRight, FileVideo, Figma, Link2, Plus, X } from 'lucide-react';
import { Dots } from './create/Dots';

type RefKind = 'figma' | 'link' | 'file';
interface Reference {
  id: string;
  kind: RefKind;
  label: string;
  detail?: string;
}
interface Message {
  id: string;
  role: 'user' | 'ai';
  text: string;
  refs?: Reference[];
}

const CONNECTORS: Array<{ kind: 'figma' | 'link' | 'file'; label: string; hint: string; icon: React.ReactNode }> = [
  { kind: 'figma', label: 'Figma', hint: 'Frame or selection link', icon: <Figma size={14} strokeWidth={1.5} className="ui-icon" /> },
  { kind: 'link', label: 'Link', hint: 'YouTube, Vimeo, site, post…', icon: <Link2 size={14} strokeWidth={1.5} className="ui-icon" /> },
  { kind: 'file', label: 'File', hint: 'Reference image, GIF or video', icon: <FileVideo size={14} strokeWidth={1.5} className="ui-icon" /> },
];

const uid = () => Math.random().toString(36).slice(2, 9);

function classifyUrl(raw: string): Reference | null {
  const text = raw.trim();
  if (!text) return null;
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }
  if (!url.hostname.includes('.')) return null;
  const host = url.hostname.replace(/^www\./, '');
  const isFigma = host.endsWith('figma.com');
  return {
    id: uid(),
    kind: isFigma ? 'figma' : 'link',
    label: isFigma ? 'Figma' : host,
    detail: isFigma ? url.pathname.split('/').filter(Boolean).slice(0, 2).join('/') : url.pathname === '/' ? undefined : url.pathname,
  };
}

const SUGGESTIONS = [
  'Animate this Figma frame with fluid entrances',
  'Recreate the pace of this reference video',
  'Text with soft typing and a blurred background',
];

/**
 * The dock AI panel. Interface only: there is no AI backend for it yet (see docs/ai.md),
 * so a sent message gets an answer saying that.
 */
export const AiPanel: React.FC = () => {
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState('');
  const [refs, setRefs] = useState<Reference[]>([]);
  const [menuOpen, setMenuOpen] = useState(false);
  const [urlMode, setUrlMode] = useState<'figma' | 'link' | null>(null);
  const [url, setUrl] = useState('');
  const [urlError, setUrlError] = useState(false);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const urlRef = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const ta = taRef.current;
    if (!ta) return;
    ta.style.height = 'auto';
    ta.style.height = `${Math.min(ta.scrollHeight, 220)}px`;
  }, [text]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [messages.length]);

  useEffect(() => {
    if (!menuOpen) return;
    const close = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) {
        setMenuOpen(false);
        setUrlMode(null);
      }
    };
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, [menuOpen]);

  useEffect(() => {
    if (urlMode) urlRef.current?.focus();
  }, [urlMode]);

  const addUrl = () => {
    const r = classifyUrl(url);
    if (!r) {
      setUrlError(true);
      return;
    }
    setRefs((prev) => [...prev, r]);
    setUrl('');
    setUrlError(false);
    setUrlMode(null);
    setMenuOpen(false);
    taRef.current?.focus();
  };

  const addFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const added: Reference[] = Array.from(files).map((f) => ({
      id: uid(),
      kind: 'file',
      label: f.name,
      detail: `${(f.size / 1024 / 1024).toFixed(1)} MB`,
    }));
    setRefs((prev) => [...prev, ...added]);
    setMenuOpen(false);
  };

  const canSend = text.trim().length > 0 || refs.length > 0;
  const send = () => {
    if (!canSend) return;
    const sent: Message = { id: uid(), role: 'user', text: text.trim(), refs };
    const n = refs.length;
    const reply: Message = {
      id: uid(),
      role: 'ai',
      text:
        `I got the request${n ? ` e ${n} reference${n > 1 ? 's' : ''}` : ''}. ` +
        'AI generation is not connected in this version yet. Once it is, the animation will be created as editable presets and keyframes on the timeline.',
    };
    setMessages((m) => [...m, sent, reply]);
    setText('');
    setRefs([]);
  };

  const refIcon = (k: RefKind) =>
    k === 'figma' ? <Figma size={12} strokeWidth={1.5} className="ui-icon" /> : k === 'link' ? <Link2 size={12} strokeWidth={1.5} className="ui-icon" /> : <FileVideo size={12} strokeWidth={1.5} className="ui-icon" />;

  const empty = messages.length === 0;
  const composer = (
      <div className="ai-composer-wrap">
        <div className="ai-composer create-glow">
          {refs.length > 0 && (
            <div className="ai-refs">
              {refs.map((r) => (
                <span key={r.id} className="ai-ref" title={r.detail ? `${r.label} · ${r.detail}` : r.label}>
                  {refIcon(r.kind)}
                  <span>{r.label}</span>
                  {r.detail && <span className="ai-ref-detail">{r.detail}</span>}
                  <button type="button" className="ai-ref-x" aria-label="Remove reference" onClick={() => setRefs((p) => p.filter((x) => x.id !== r.id))}>
                    <X size={10} strokeWidth={1.75} />
                  </button>
                </span>
              ))}
            </div>
          )}
          <textarea
            ref={taRef}
            className="ai-input"
            rows={1}
            value={text}
            placeholder="Describe the animation or paste a reference link…"
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              e.stopPropagation(); // typing does not trigger editor shortcuts
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                send();
              }
            }}
            onPaste={(e) => {
              const pasted = e.clipboardData.getData('text');
              const r = /^\s*(https?:\/\/\S+)\s*$/i.test(pasted) ? classifyUrl(pasted) : null;
              if (r) {
                e.preventDefault();
                setRefs((prev) => [...prev, r]);
              }
            }}
          />
          <div className="ai-actions">
            <div className="ai-menu-anchor" ref={menuRef}>
              <button
                type="button"
                className={`ai-plus ${menuOpen ? 'is-open' : ''}`}
                aria-label="Add a reference or connector"
                aria-expanded={menuOpen}
                onClick={() => {
                  setMenuOpen((o) => !o);
                  setUrlMode(null);
                }}
              >
                <Plus size={14} strokeWidth={1.75} />
              </button>
              {menuOpen && (
                <div className="ai-menu ui-popover-enter" role="menu">
                  {urlMode ? (
                    <form
                      className="ai-url-form"
                      onSubmit={(e) => {
                        e.preventDefault();
                        addUrl();
                      }}
                    >
                      <span className="ai-menu-title">{urlMode === 'figma' ? 'Figma link' : 'Reference link'}</span>
                      <input
                        ref={urlRef}
                        className={`ai-url-input ${urlError ? 'is-error' : ''}`}
                        value={url}
                        placeholder={urlMode === 'figma' ? 'https://www.figma.com/design/…' : 'https://…'}
                        onChange={(e) => {
                          setUrl(e.target.value);
                          setUrlError(false);
                        }}
                        onKeyDown={(e) => {
                          e.stopPropagation();
                          if (e.key === 'Escape') setUrlMode(null);
                        }}
                      />
                      <div className="ai-url-actions">
                        <button type="button" className="btn-ghost-sm" onClick={() => setUrlMode(null)}>
                          Back
                        </button>
                        <button type="submit" className="btn-ghost-sm">
                          Add
                        </button>
                      </div>
                    </form>
                  ) : (
                    <>
                      <span className="ai-menu-title">Connectors</span>
                      {CONNECTORS.map((c) => (
                        <button
                          key={c.kind}
                          type="button"
                          className="ai-menu-item"
                          role="menuitem"
                          onClick={() => (c.kind === 'file' ? fileRef.current?.click() : setUrlMode(c.kind))}
                        >
                          {c.icon}
                          <span className="ai-menu-text">
                            <span>{c.label}</span>
                            <span className="ai-menu-hint">{c.hint}</span>
                          </span>
                        </button>
                      ))}
                    </>
                  )}
                </div>
              )}
              <input
                ref={fileRef}
                type="file"
                hidden
                multiple
                accept="image/*,video/*,.gif,.json"
                onChange={(e) => {
                  addFiles(e.target.files);
                  e.target.value = '';
                }}
              />
            </div>
            <span className="ai-hint">Enter sends · Shift+Enter adds a line</span>
            <button type="button" className="ai-send" disabled={!canSend} aria-label="Send" onClick={send}>
              <ArrowUp size={14} strokeWidth={2} />
            </button>
          </div>
        </div>
      </div>
  );

  return (
    <div className="ai-panel" data-empty={empty}>
      <div className="create-aura" aria-hidden="true">
        <i />
        <i />
        <i />
      </div>
      <div className="ai-scroll">
        {empty ? (
          <h2 className="ai-title">What are we animating?</h2>
        ) : (
          <div className="ai-thread">
            {messages.map((m) => (
              <div key={m.id} className={`ai-msg is-${m.role}`}>
                {m.role === 'ai' && (
                  <span className="ai-avatar">
                    <Dots />
                  </span>
                )}
                <div className="ai-bubble">
                  {m.refs && m.refs.length > 0 && (
                    <div className="ai-refs">
                      {m.refs.map((r) => (
                        <span key={r.id} className="ai-ref is-static">
                          {refIcon(r.kind)}
                          <span>{r.label}</span>
                        </span>
                      ))}
                    </div>
                  )}
                  {m.text && <p>{m.text}</p>}
                </div>
              </div>
            ))}
            <div ref={endRef} />
          </div>
        )}
      </div>
      {composer}
      {empty && (
        <div className="ai-suggestions">
          {SUGGESTIONS.map((s) => (
            <button key={s} type="button" className="ai-suggestion" onClick={() => { setText(s); taRef.current?.focus(); }}>
              {s}
              <ArrowUpRight size={12} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
