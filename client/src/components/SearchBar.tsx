// Barra de busca com sugestões (estilo Google Maps): pessoas, lugares, categorias e anos.
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { searchAll } from '../lib/api';
import type { SearchResult } from '../lib/types';
import { yearSpan } from '../lib/format';
import { IconClock, IconClose, IconFilter, IconRoad, IconSearch, KindIcon } from './Icons';

type Item =
  | { type: 'entity'; data: SearchResult['entities'][number] }
  | { type: 'street'; data: SearchResult['streets'][number] }
  | { type: 'category'; data: SearchResult['categories'][number] }
  | { type: 'year'; year: number }
  | { type: 'text'; text: string };

interface Props {
  initial?: string;
  placeholder?: string;
  leading?: ReactNode;
  trailing?: ReactNode;
  autoFocus?: boolean;
  categoryLabel?: (key: string) => string;
  onPickEntity?: (e: SearchResult['entities'][number]) => void;
  onPickStreet?: (s: SearchResult['streets'][number]) => void;
  onPickCategory?: (key: string) => void;
  onPickYear?: (y: number) => void;
  onSubmitText?: (q: string) => void;
  onClear?: () => void;
  className?: string;
}

export default function SearchBar(props: Props) {
  const { initial = '', placeholder = 'Buscar pessoa, firma, rua ou ano…', leading, trailing, autoFocus, categoryLabel } = props;
  const [text, setText] = useState(initial);
  const [res, setRes] = useState<SearchResult | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [loading, setLoading] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();

  useEffect(() => setText(initial), [initial]);

  useEffect(() => {
    const q = text.trim();
    if (q.length < 2) { setRes(null); return; }
    const ctrl = new AbortController();
    setLoading(true);
    const t = setTimeout(() => {
      searchAll(q, 8, ctrl.signal).then(setRes).catch(() => undefined).finally(() => setLoading(false));
    }, 140);
    return () => { clearTimeout(t); ctrl.abort(); };
  }, [text]);

  useEffect(() => {
    const close = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const items: Item[] = useMemo(() => {
    const out: Item[] = [];
    if (!res) return out;
    if (res.year) out.push({ type: 'year', year: res.year });
    for (const c of res.categories) out.push({ type: 'category', data: c });
    for (const e of res.entities.slice(0, 6)) out.push({ type: 'entity', data: e });
    for (const s of res.streets.slice(0, 4)) out.push({ type: 'street', data: s });
    if (props.onSubmitText && res.query) out.push({ type: 'text', text: res.query });
    return out;
  }, [res, props.onSubmitText]);

  const pick = (it: Item) => {
    setOpen(false);
    setActive(-1);
    if (it.type === 'entity') { props.onPickEntity?.(it.data); setText(''); }
    else if (it.type === 'street') { props.onPickStreet?.(it.data); setText(''); }
    else if (it.type === 'category') { props.onPickCategory?.(it.data.key); setText(''); }
    else if (it.type === 'year') { props.onPickYear?.(it.year); setText(text.replace(String(it.year), '').trim()); }
    else props.onSubmitText?.(it.text);
    input.current?.blur();
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setActive((a) => Math.min(items.length - 1, a + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(-1, a - 1)); }
    else if (e.key === 'Escape') { setOpen(false); input.current?.blur(); }
    else if (e.key === 'Enter') {
      e.preventDefault();
      if (active >= 0 && items[active]) pick(items[active]);
      else if (text.trim()) {
        const ym = text.match(/^\s*(18[4-8]\d)\s*$/);
        if (ym) pick({ type: 'year', year: Number(ym[1]) });
        else if (props.onSubmitText) pick({ type: 'text', text: text.trim() });
        else if (items[0]) pick(items[0]);
      }
    }
  };

  let lastGroup = '';
  const group = (it: Item) => (it.type === 'entity' ? 'Pessoas e estabelecimentos' : it.type === 'street' ? 'Lugares' : it.type === 'category' ? 'Categorias' : '');

  return (
    <div className={`searchbar ${open && items.length ? 'is-open' : ''} ${props.className || ''}`} ref={box}>
      <div className="searchbar__field">
        {leading}
        <IconSearch className="searchbar__icon" />
        <input
          ref={input}
          type="search"
          role="combobox"
          aria-expanded={open && items.length > 0}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
          aria-label={placeholder}
          placeholder={placeholder}
          value={text}
          autoFocus={autoFocus}
          onChange={(e) => { setText(e.target.value); setOpen(true); setActive(-1); }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKey}
        />
        {loading && <span className="searchbar__spin" aria-hidden="true" />}
        {text && <button className="searchbar__clear" aria-label="Limpar" onClick={() => { setText(''); setRes(null); props.onClear?.(); input.current?.focus(); }}><IconClose width={16} /></button>}
        {trailing}
      </div>
      {open && items.length > 0 && (
        <ul className="searchbar__list" id={listId} role="listbox">
          {items.map((it, i) => {
            const g = group(it);
            const head = g && g !== lastGroup ? g : '';
            if (g) lastGroup = g;
            return (
              <li key={i} role="none">
                {head && <div className="searchbar__group">{head}</div>}
                <button role="option" id={`${listId}-${i}`} aria-selected={i === active} className={`sugg-item ${i === active ? 'is-active' : ''}`}
                  onMouseEnter={() => setActive(i)} onClick={() => pick(it)}>
                  {it.type === 'entity' && (<>
                    <span className="sugg-item__icon"><KindIcon kind={it.data.kind} width={16} height={16} /></span>
                    <span className="sugg-item__main"><strong>{it.data.name}</strong><small>{it.data.categories.map((c) => categoryLabel?.(c) || c).join(' · ')}</small></span>
                    <span className="sugg-item__meta">{yearSpan(it.data.firstYear, it.data.lastYear)}</span>
                  </>)}
                  {it.type === 'street' && (<>
                    <span className="sugg-item__icon sugg-item__icon--place"><IconRoad width={16} height={16} /></span>
                    <span className="sugg-item__main"><strong>{it.data.name}</strong><small>{it.data.current ? `hoje: ${it.data.current}` : 'logradouro'}</small></span>
                    <span className="sugg-item__meta">{it.data.people} pessoas</span>
                  </>)}
                  {it.type === 'category' && (<>
                    <span className="sugg-item__icon" style={{ background: `color-mix(in srgb, ${it.data.color} 65%, #000)`, color: '#fff' }}><IconFilter width={14} height={14} /></span>
                    <span className="sugg-item__main"><strong>{it.data.label}</strong><small>Mostrar só esta categoria</small></span>
                  </>)}
                  {it.type === 'year' && (<>
                    <span className="sugg-item__icon sugg-item__icon--year"><IconClock width={16} height={16} /></span>
                    <span className="sugg-item__main"><strong>Ir para {it.year}</strong><small>Ver o Almanak deste ano</small></span>
                  </>)}
                  {it.type === 'text' && (<>
                    <span className="sugg-item__icon"><IconSearch width={16} height={16} /></span>
                    <span className="sugg-item__main"><strong>Filtrar por “{it.text}”</strong><small>Mostrar todos os resultados no mapa</small></span>
                  </>)}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
