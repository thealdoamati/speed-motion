/** The conversation with the AI, used in the script and video. */
import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronRight, X } from 'lucide-react';
import { Composer } from './Composer';
import { Dots } from './Dots';

export interface Message {
  who: 'user' | 'ai';
  text: string;
  /** what the tools did */
  achievements?: string[];
}

interface Props {
  conversation: Message[];
  thinking: boolean;
  suggestions: string[];
  /** scene in focus, so the request applies only to it */
  focus?: string;
  onBlurred?: () => void;
  onRequest: (text: string) => void;
}

/** What changed is always collapsed into a line that opens on click. */
const Done: React.FC<{ items: string[] }> = ({ items }) => (
  <details className="create-done">
    <summary>
      {items.length} {items.length === 1 ? 'change' : 'changes'}
      <ChevronRight size={13} />
    </summary>
    <ul>
      {items.map((x, i) => (
        <li key={i}>
          <Check size={12} />
          {x}
        </li>
      ))}
    </ul>
  </details>
);

export const Chat: React.FC<Props> = ({ conversation, thinking, suggestions, focus, onBlurred, onRequest }) => {
  const [text, setText] = useState('');
  const list = useRef<HTMLDivElement>(null);

  // with braces: new Chrome returns a promise from scrolling, which React would mistake for cleanup
  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [conversation, thinking]);

  const ask = (t: string) => {
    if (thinking || !t.trim()) return;
    setText('');
    onRequest(t.trim());
  };

  return (
    <section className="create-chat" aria-label="Chat with the AI">
      <header className="create-chat-top">
        <strong>Assistant</strong>
      </header>

      <div className="create-bubbles" ref={list}>
        {conversation.map((f, n) => (
          <div key={n} className={`create-bubble create-bubble-${f.who}`}>
            {f.text}
            {f.achievements && f.achievements.length > 0 && <Done items={f.achievements} />}
          </div>
        ))}
        {thinking && (
          <div className="create-bubble create-bubble-ai create-thinking" role="status">
            <Dots vivid />
            <span className="create-glowing">Thinking…</span>
          </div>
        )}
      </div>

      <div className="create-suggestions">
        {suggestions.map((s) => (
          <button type="button" key={s} className="create-sheet" onClick={() => ask(s)}>
            {s}
          </button>
        ))}
      </div>
      <Composer
        highlight
        value={text}
        onValue={setText}
        onSend={() => ask(text)}
        label="Ask for a change"
        placeholder="Ask in your own words, or speak"
        left={
          focus ? (
            <span className="create-attachment">
              {focus}
              <button type="button" onClick={onBlurred} aria-label="Apply to the whole video">
                <X size={12} />
              </button>
            </span>
          ) : (
            <span className="create-context">Whole video</span>
          )
        }
      />
    </section>
  );
};
