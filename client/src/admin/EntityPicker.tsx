import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { yearSpan } from '../lib/format';

export interface PickedEntity { id: number; name: string; first: number | null; last: number | null; cats: string }

export default function EntityPicker({ onPick, placeholder = 'Buscar perfil pelo nome…', exclude }: { onPick: (e: PickedEntity) => void; placeholder?: string; exclude?: number }) {
  const [q, setQ] = useState('');
  const [items, setItems] = useState<PickedEntity[]>([]);
  useEffect(() => {
    if (q.trim().length < 2) { setItems([]); return; }
    const t = setTimeout(() => {
      api<{ items: PickedEntity[] }>(`/admin/entities?q=${encodeURIComponent(q)}&limit=12`).then((r) => setItems(r.items.filter((i) => i.id !== exclude)));
    }, 200);
    return () => clearTimeout(t);
  }, [q, exclude]);
  return (
    <div className="picker">
      <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} aria-label={placeholder} />
      {items.length > 0 && (
        <ul className="picker__list">
          {items.map((i) => (
            <li key={i.id}>
              <button type="button" onClick={() => { onPick(i); setQ(''); setItems([]); }}>
                <strong>{i.name}</strong> <span className="muted">{yearSpan(i.first, i.last)} · {i.cats?.split(',').join(', ')}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
