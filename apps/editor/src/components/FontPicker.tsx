import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Search, Star, Upload } from 'lucide-react';
import {
  CURATED_GOOGLE_FONTS,
  type FontCatalogItem,
  type FontCategory,
  getGoogleFontsCatalog,
  loadGoogleFont,
  loadGoogleFontPreview,
  queryLocalPcFonts,
} from '../services/fontsService';

interface FontPickerProps {
  currentFamily: string;
  favoriteFonts: string[];
  recentFonts: string[];
  customFonts: FontCatalogItem[];
  onSelectFont: (item: FontCatalogItem) => void;
  onToggleFavorite: (family: string) => void;
  onUploadFontFile: (file: File) => void;
}

const FILTER_CHIPS: Array<{ id: 'all' | FontCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'sans', label: 'Sans' },
  { id: 'serif', label: 'Serif' },
  { id: 'mono', label: 'Mono' },
  { id: 'display', label: 'Display' },
];

export const FontPicker: React.FC<FontPickerProps> = ({
  currentFamily,
  favoriteFonts,
  recentFonts,
  customFonts,
  onSelectFont,
  onToggleFavorite,
  onUploadFontFile,
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [cat, setCat] = useState<'all' | FontCategory>('all');
  const [catalog, setCatalog] = useState<FontCatalogItem[]>(CURATED_GOOGLE_FONTS);
  const [pcFonts, setPcFonts] = useState<FontCatalogItem[]>([]);
  const [pcLoaded, setPcLoaded] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void getGoogleFontsCatalog().then(setCatalog);
  }, []);

  const handleLoadPcFonts = async () => {
    const local = await queryLocalPcFonts();
    setPcFonts(local);
    setPcLoaded(true);
  };

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  const allFonts = useMemo(() => {
    const seen = new Set<string>();
    const out: FontCatalogItem[] = [];
    for (const item of [...customFonts, ...pcFonts, ...catalog]) {
      if (!seen.has(item.family)) {
        seen.add(item.family);
        out.push(item);
      }
    }
    return out;
  }, [customFonts, pcFonts, catalog]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allFonts.filter((f) => {
      const catOk = cat === 'all' || f.category === cat;
      const qOk = !q || f.family.toLowerCase().includes(q);
      return catOk && qOk;
    });
  }, [allFonts, cat, query]);

  const favoriteItems = useMemo(
    () => filtered.filter((f) => favoriteFonts.includes(f.family)),
    [filtered, favoriteFonts],
  );
  const recentItems = useMemo(
    () =>
      filtered.filter(
        (f) => recentFonts.includes(f.family) && !favoriteFonts.includes(f.family),
      ),
    [filtered, recentFonts, favoriteFonts],
  );

  // Lazy-load lightweight preview glyphs when dropdown is open
  useEffect(() => {
    if (!open) return;
    filtered.slice(0, 24).forEach((f) => {
      if (f.source === 'google') loadGoogleFontPreview(f.family);
    });
  }, [open, filtered]);

  const renderFontRow = (item: FontCatalogItem) => {
    const isFav = favoriteFonts.includes(item.family);
    const isSelected = currentFamily === item.family;
    return (
      <div
        key={`${item.source}_${item.family}`}
        className={`font-row ${isSelected ? 'is-active' : ''}`}
      >
        <button
          type="button"
          className="font-row-btn"
          style={{ fontFamily: `"${item.family}", sans-serif` }}
          onClick={() => {
            if (item.source === 'google') loadGoogleFont(item.family, item.weights);
            onSelectFont(item);
            setOpen(false);
          }}
        >
          <span>{item.family}</span>
          <span className="muted-meta">{item.source === 'custom' ? 'Local' : item.category}</span>
        </button>
        <button
          type="button"
          className={`mini-icon-btn ${isFav ? 'is-flagged' : ''}`}
          onClick={() => onToggleFavorite(item.family)}
          title={isFav ? 'Remove from favorites' : 'Favorite font'}
          aria-label={`Favorite ${item.family}`}
        >
          <Star
            size={12}
            strokeWidth={1.5}
            className="ui-icon"
            fill={isFav ? 'currentColor' : 'none'}
          />
        </button>
      </div>
    );
  };

  return (
    <div className="popover-anchor" ref={wrapRef}>
      <input
        ref={fileRef}
        type="file"
        accept=".ttf,.otf,.woff2"
        className="sr-only"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onUploadFontFile(f);
          e.target.value = '';
        }}
      />

      <button
        type="button"
        className="prop-scrub-value font-trigger"
        style={{ fontFamily: `"${currentFamily}", sans-serif` }}
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        {currentFamily}
      </button>

      {open && (
        <div className="popover ui-popover-enter font-popover" role="dialog" aria-label="Font picker">
          <div className="font-search-row">
            <Search size={13} strokeWidth={1.5} className="ui-icon" />
            <input
              type="search"
              className="preset-search-input"
              placeholder="Search font..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              autoFocus
            />
            <button
              type="button"
              className="mini-icon-btn"
              onClick={() => fileRef.current?.click()}
              title="Upload font (TTF, OTF, WOFF2)"
              aria-label="Upload font"
            >
              <Upload size={13} strokeWidth={1.5} className="ui-icon" />
            </button>
          </div>

          <div className="font-filter-chips">
            {FILTER_CHIPS.map((c) => (
              <button
                key={c.id}
                type="button"
                className={`chip-btn ${cat === c.id ? 'is-active' : ''}`}
                onClick={() => setCat(c.id)}
              >
                {c.label}
              </button>
            ))}
            {!pcLoaded && (
              <button
                type="button"
                className="chip-btn pc-fonts-btn"
                onClick={() => void handleLoadPcFonts()}
                title="Load every font installed on your PC"
              >
                + PC
              </button>
            )}
          </div>

          <div className="font-list-scroll">
            {favoriteItems.length > 0 && (
              <>
                <div className="popover-section-label">Favorites</div>
                {favoriteItems.map(renderFontRow)}
                <div className="popover-divider" />
              </>
            )}

            {recentItems.length > 0 && (
              <>
                <div className="popover-section-label">Recent</div>
                {recentItems.map(renderFontRow)}
                <div className="popover-divider" />
              </>
            )}

            <div className="popover-section-label">All</div>
            {filtered.map(renderFontRow)}
          </div>
        </div>
      )}
    </div>
  );
};
