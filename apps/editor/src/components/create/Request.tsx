/** First step: a sentence (or speech) and whatever the person has at hand. */
import React, { useRef, useState } from 'react';
import { ArrowUpRight, Building2, Globe, Image as ImageIcon, ImagePlus, Link2, Megaphone, Rocket, X } from 'lucide-react';
import { logoUsage, type Attachments } from '../../ai/agent';
import { readImage, imageLogo } from './images';
import { MAX_IMAGES } from '../../video/image';
import { Composer } from './Composer';

const EXAMPLES = [
  { title: 'Launch', Icon: Rocket, request: 'Launch video for our financial management app for small businesses.' },
  { title: 'News', Icon: Megaphone, request: 'Announce the new automatic billing feature to existing customers.' },
  { title: 'Company', Icon: Building2, request: 'Introduce the company in 30 seconds for the top of the website.' },
];

const SO_LINK = /^(https?:\/\/)?([\w-]+\.)+[a-z]{2,}(\/\S*)?$/i;
const FOR_VIDEO = /(youtube|youtu\.be|instagram|tiktok|vimeo|x\.com|twitter|behance|dribbble)/i;

export const Request: React.FC<{ onSend: (request: string, attachments: Attachments) => void; /** why the last request did not go through (the AI refused, the network dropped) */ error?: string }> = ({ onSend, error }) => {
  const [request, setRequest] = useState('');
  const [attachments, setAttachments] = useState<Attachments>({ references: [] });
  const [field, setField] = useState<'site' | 'reference' | null>(null);
  const [value, setValue] = useState('');
  const file = useRef<HTMLInputElement>(null);

  const store = (which: 'site' | 'reference', raw: string) => {
    const v = raw.trim();
    if (v) setAttachments((a) => (which === 'site' ? { ...a, site: v } : { ...a, references: [...a.references.filter((x) => x !== v), v] }));
    setValue('');
    setField(null);
  };
  const open = (which: 'site' | 'reference') => {
    setValue('');
    setField((c) => (c === which ? null : which));
  };
  /** Pasting an address already adds it, no Enter needed. */
  const paste = (which?: 'site' | 'reference') => (e: React.ClipboardEvent) => {
    const pasted = e.clipboardData.getData('text').trim();
    if (!SO_LINK.test(pasted)) return;
    e.preventDefault();
    store(which ?? (FOR_VIDEO.test(pasted) ? 'reference' : 'site'), pasted);
  };

  const hasAttachment = !!(attachments.logos?.length || attachments.images?.length || attachments.site || attachments.references.length);
  const [imageError, setImageError] = useState('');
  const photos = useRef<HTMLInputElement>(null);
  const chip = (label: string, Icon: typeof Globe, remove: () => void) => (
    <span className="create-attachment" key={label}>
      <Icon size={13} />
      {label}
      <button type="button" onClick={remove} aria-label={`Remove ${label}`}>
        <X size={12} />
      </button>
    </span>
  );
  const attach = (label: string, Icon: typeof Globe, action: () => void, isOpen?: boolean) => (
    <button type="button" className="create-pill" onClick={action} aria-expanded={isOpen} aria-label={label}>
      <Icon size={15} /> {label}
    </button>
  );

  return (
    <div className="create-center create-start">
      <div className="create-aura" aria-hidden="true">
        <i />
        <i />
        <i />
      </div>
      <h1 className="create-title create-appear">What video are we making?</h1>
      <p className="create-sub create-appear">Type or speak in one sentence. I only ask what is missing.</p>

      <div className="create-width create-appear">
        <Composer
          highlight
          focus
          lines={3}
          value={request}
          onValue={setRequest}
          mayBeEmpty={hasAttachment}
          onSend={() => onSend(request.trim() || `Video about ${attachments.site ?? 'the attached brand'}`, attachments)}
          label="Your request"
          placeholder="E.g.: launch video for our finance app"
          onPaste={paste()}
          above={
            <>
              {hasAttachment && (
                <div className="create-attachments">
                  {attachments.logos?.map((l) => chip(l.name, ImageIcon, () => setAttachments((a) => ({ ...a, logos: a.logos?.filter((x) => x.name !== l.name) }))))}
                  {attachments.images?.map((im, n) => chip(`${im.name} (${n + 1})`, ImageIcon, () => setAttachments((a) => ({ ...a, images: a.images?.filter((x) => x !== im) }))))}
                  {attachments.site && chip(attachments.site, Globe, () => setAttachments((a) => ({ ...a, site: undefined })))}
                  {attachments.references.map((r) => chip(r, Link2, () => setAttachments((a) => ({ ...a, references: a.references.filter((x) => x !== r) }))))}
                </div>
              )}
              {field && (
                <form
                  className="create-field-link create-appear"
                  onSubmit={(e) => {
                    e.preventDefault();
                    store(field, value);
                  }}
                >
                  <input
                    key={field}
                    value={value}
                    onChange={(e) => setValue(e.target.value)}
                    onPaste={paste(field)}
                    placeholder={field === 'site' ? 'Paste or type the site' : 'Paste the link of a video you like'}
                    aria-label={field === 'site' ? 'Site address' : 'Reference link'}
                    autoFocus
                  />
                  <button type="submit" className="create-button">
                    Add
                  </button>
                </form>
              )}
            </>
          }
          left={
            <div className="create-attach">
              {attach('Logo', ImageIcon, () => file.current?.click())}
              {attach('Image', ImagePlus, () => photos.current?.click())}
              {attach('Site', Globe, () => open('site'), field === 'site')}
              {attach('Reference', Link2, () => open('reference'), field === 'reference')}
            </div>
          }
        />
        {imageError && <p className="create-error" role="alert">{imageError}</p>}
        {error && <p className="create-error" role="alert">{error}</p>}
        <input
          ref={photos}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          aria-label="Send images"
          multiple
          hidden
          onChange={(e) => {
            const picked = [...(e.target.files ?? [])];
            e.target.value = '';
            setImageError('');
            void Promise.all(picked.map(readImage)).then(
              (freshList) => setAttachments((a) => ({ ...a, images: [...(a.images ?? []), ...freshList].slice(0, MAX_IMAGES) })),
              (error: Error) => setImageError(error.message),
            );
          }}
        />
        <input
          ref={file}
          type="file"
          accept=".svg,image/svg+xml,image/png,image/jpeg,image/webp"
          multiple
          hidden
          onChange={(e) => {
            const picked = [...(e.target.files ?? [])];
            setImageError('');
            void Promise.all(
              picked.map(async (f) => ({
                name: f.name,
                svg: /svg/.test(f.type) || /\.svg$/i.test(f.name) ? await f.text() : await imageLogo(f),
                usage: logoUsage(f.name),
              })),
            )
              .then((nextList) => setAttachments((a) => ({ ...a, logos: [...(a.logos ?? []).filter((x) => !nextList.some((n) => n.name === x.name)), ...nextList] })))
              .catch((error: Error) => setImageError(error.message));
            e.target.value = '';
          }}
        />

        <p className="create-or">No idea? Click an example</p>
        <div className="create-examples">
          {EXAMPLES.map(({ title, Icon, request: text }, n) => (
            <button type="button" key={title} className="create-example" onClick={() => setRequest(text)} style={{ animationDelay: `${200 + n * 90}ms` }}>
              <span className="create-example-icon">
                <Icon size={16} />
              </span>
              <ArrowUpRight size={16} className="create-example-arrow" />
              <strong>{title}</strong>
              <span>{text}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
