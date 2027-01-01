/** Video font: each name shows in its own font, with the modern ones featured. */
import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { FEATURED_FONTS, EXTRA_FONTS } from '@speed-motion/ai';
import { FontField } from './FontField';
import { loadGoogleFontPreview } from '../../services/fontsService';

const GROUPS = [
  { title: 'Featured', fonts: FEATURED_FONTS as readonly string[] },
  { title: 'More options', fonts: EXTRA_FONTS as readonly string[] },
];

export const FontPickerField: React.FC<{ current: string; onPick: (font: string) => void }> = ({ current, onPick }) => {
  const [isOpen, setIsOpen] = useState(false);
  const rootNode = useRef<HTMLDivElement>(null);

  // previews only request the letters of their own name: light even with all at once
  useEffect(() => {
    if (isOpen) GROUPS.forEach((g) => g.fonts.forEach(loadGoogleFontPreview));
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const outside = (e: PointerEvent) => !rootNode.current?.contains(e.target as Node) && setIsOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setIsOpen(false);
    window.addEventListener('pointerdown', outside);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', outside);
      window.removeEventListener('keydown', onKey);
    };
  }, [isOpen]);

  return (
    <div className="create-fonts" ref={rootNode}>
      <button type="button" className="create-fonts-button" aria-haspopup="listbox" aria-expanded={isOpen} aria-label={`Font: ${current}`} onClick={() => setIsOpen((a) => !a)}>
        <span style={{ fontFamily: `"${current}", var(--font-sans)` }}>{current}</span>
        <ChevronDown size={15} aria-hidden="true" />
      </button>
      {isOpen && (
        <div className="create-fonts-list" role="listbox" aria-label="Fonts">
          {GROUPS.map((g) => (
            <React.Fragment key={g.title}>
              <span className="create-tag">{g.title}</span>
              {g.fonts.map((f) => (
                <button
                  type="button"
                  role="option"
                  key={f}
                  aria-selected={f === current}
                  onClick={() => {
                    setIsOpen(false);
                    f !== current && onPick(f);
                  }}
                >
                  <span style={{ fontFamily: `"${f}", var(--font-sans)` }}>{f}</span>
                  {f === current && <Check size={14} aria-hidden="true" />}
                </button>
              ))}
            </React.Fragment>
          ))}
          <div className="create-fonts-other">
            <FontField
              onFound={(f) => {
                setIsOpen(false);
                f !== current && onPick(f);
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
};
