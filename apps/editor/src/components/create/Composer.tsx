/** The AI field: type or speak. It is the main control of each step. */
import React, { useEffect, useRef, useState } from 'react';
import { ArrowUp, Mic, Square } from 'lucide-react';

/** Browser dictation (in Chrome the audio is recognized by Google's service). */
interface Recognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
  onend: () => void;
  onerror: (e: { error: string }) => void;
  start(): void;
  stop(): void;
}
const Dictation = (): (new () => Recognition) | undefined => {
  const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
};

interface Props {
  value: string;
  onValue: (v: string) => void;
  onSend: () => void;
  label: string;
  placeholder: string;
  /** sends even without text (there is an attachment) */
  mayBeEmpty?: boolean;
  lines?: number;
  /** buttons or context, in the bottom corner */
  left?: React.ReactNode;
  above?: React.ReactNode;
  highlight?: boolean;
  onPaste?: (e: React.ClipboardEvent<HTMLTextAreaElement>) => void;
  focus?: boolean;
}

export const Composer: React.FC<Props> = ({ value, onValue, onSend, label, placeholder, mayBeEmpty, lines = 2, left, above, highlight, onPaste, focus }) => {
  const [listening, setListening] = useState(false);
  const [notification, setWarning] = useState('');
  const current = useRef<Recognition | null>(null);
  useEffect(() => () => current.current?.stop(), []);

  const can = !!value.trim() || !!mayBeEmpty;
  const send = () => {
    current.current?.stop();
    if (can) onSend();
  };

  const speak = () => {
    if (listening) return current.current?.stop();
    const ClassName = Dictation();
    if (!ClassName) return setWarning('This browser has no dictation. Use Chrome or type.');
    const r = new ClassName();
    const before = value ? `${value.trim()} ` : '';
    r.lang = navigator.language;
    r.interimResults = true;
    r.continuous = true;
    r.onresult = (e) => onValue(before + Array.from(e.results, (x) => x[0].transcript).join(''));
    r.onend = () => setListening(false);
    r.onerror = (e) => {
      setListening(false);
      setWarning(e.error === 'not-allowed' ? 'Allow the microphone in the browser to speak.' : 'I could not hear you. Try again or type.');
    };
    current.current = r;
    setWarning('');
    setListening(true);
    r.start();
  };

  return (
    <div className={`create-composer ${highlight ? 'create-glow' : ''}`}>
      {above}
      <textarea
        value={value}
        rows={lines}
        onChange={(e) => onValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            send();
          }
        }}
        onPaste={onPaste}
        placeholder={listening ? 'Go ahead, I am listening…' : placeholder}
        aria-label={label}
        autoFocus={focus}
      />
      <div className="create-composer-base">
        {left}
        <button type="button" className="create-icon create-mic" data-listening={listening} onClick={speak} aria-label={listening ? 'Stop listening' : 'Speak'} title={listening ? 'Stop' : 'Speak instead of typing'}>
          {listening ? <Square size={14} /> : <Mic size={18} />}
        </button>
        <button type="button" className="create-send" onClick={send} disabled={!can} aria-label="Send">
          <ArrowUp size={18} />
        </button>
      </div>
      {notification && (
        <p className="create-notice" role="status">
          {notification}
        </p>
      )}
    </div>
  );
};
