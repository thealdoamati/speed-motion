/** Field to type any Google Fonts family: the name is checked right away and only accepted if it exists. */
import React, { useState } from 'react';
import { findGoogleFont } from '../../services/fontsService';

export const FontField: React.FC<{ onFound: (font: string) => void }> = ({ onFound }) => {
  const [text, setText] = useState('');
  const [state, setStatus] = useState<'' | 'buscando' | 'nao-achei'>('');

  const search = async () => {
    if (!text.trim() || state === 'buscando') return;
    setStatus('buscando');
    const found = await findGoogleFont(text);
    if (!found) return setStatus('nao-achei');
    setStatus('');
    setText('');
    onFound(found);
  };

  return (
    <div className="create-field-font">
      <input
        className="create-free"
        value={text}
        maxLength={40}
        placeholder="Or type another Google Fonts family"
        aria-label="Type another font"
        onChange={(ev) => {
          setText(ev.target.value);
          setStatus('');
        }}
        onKeyDown={(ev) => ev.key === 'Enter' && void search()}
      />
      {state === 'buscando' && <p className="create-sub" role="status">Searching Google Fonts…</p>}
      {state === 'nao-achei' && <p className="create-error" role="alert">I did not find that font on Google Fonts. Check the name.</p>}
    </div>
  );
};
