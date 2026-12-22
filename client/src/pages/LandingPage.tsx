import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import * as L from 'leaflet';
import { getHighlights, getMeta, type Highlight } from '../lib/api';
import type { Meta } from '../lib/types';
import { initials, yearSpan } from '../lib/format';
import FavoriteButton from '../components/FavoriteButton';
import { IconArrowRight, IconHeart, IconLink, IconMove, IconPin, IconSearch, IconSwap, KindIcon } from '../components/Icons';
import { RIO_CENTER } from '../config';

const GRAY_TILES = 'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png';

/** Mapa decorativo (não interativo) do topo, com pins dos destaques. */
function HeroMap({ items, active, onPick }: { items: Highlight[]; active: number; onPick: (i: number) => void }) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const group = useRef<L.LayerGroup | null>(null);
  const pick = useRef(onPick);
  pick.current = onPick;

  useEffect(() => {
    if (!el.current) return;
    const m = L.map(el.current, {
      center: RIO_CENTER, zoom: 15, zoomControl: false, attributionControl: true, dragging: false,
      scrollWheelZoom: false, doubleClickZoom: false, boxZoom: false, keyboard: false, touchZoom: false,
    });
    L.tileLayer(GRAY_TILES, { subdomains: 'abcd', maxZoom: 19, attribution: '&copy; OpenStreetMap &copy; CARTO' }).addTo(m);
    m.attributionControl.setPrefix(false);
    map.current = m;
    return () => { m.stop(); m.remove(); map.current = null; };
  }, []);

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    group.current?.remove();
    const g = L.layerGroup();
    items.forEach((it, i) => {
      if (it.lat == null || it.lng == null) return;
      const color = it.categories[0]?.color || '#333';
      const mk = L.marker([it.lat, it.lng], {
        icon: L.divIcon({ className: `hpin ${i === active ? 'is-active' : ''}`, html: `<span style="--c:${color}">${initials(it.name)}</span>`, iconSize: i === active ? [46, 46] : [38, 38] }),
        title: it.name,
        keyboard: false, // o mapa é ilustrativo; o cartão e as setas dão acesso ao mesmo conteúdo
      });
      mk.on('click', () => pick.current(i));
      mk.addTo(g);
    });
    g.addTo(m);
    group.current = g;
    const cur = items[active];
    if (cur?.lat != null) {
      // pin do destaque na parte de baixo, deixando espaço para o cartão
      const z = 15;
      const pt = m.project([cur.lat, cur.lng!], z).subtract([0, m.getSize().y * 0.22]);
      m.setView(m.unproject(pt, z), z, { animate: true });
    }
  }, [items, active]);

  return <div ref={el} className="heromap__map" aria-hidden="true" inert />;
}

export default function LandingPage() {
  const nav = useNavigate();
  const [meta, setMeta] = useState<Meta | null>(null);
  const [hl, setHl] = useState<Highlight[]>([]);
  const [active, setActive] = useState(0);
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [year, setYear] = useState('');

  useEffect(() => {
    getMeta().then(setMeta).catch(() => undefined);
    getHighlights().then((r) => setHl(r.items)).catch(() => undefined);
  }, []);
  useEffect(() => {
    if (hl.length < 2) return;
    const t = setInterval(() => setActive((a) => (a + 1) % hl.length), 7000);
    return () => clearInterval(t);
  }, [hl.length]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const p = new URLSearchParams();
    if (q.trim()) p.set('q', q.trim());
    if (year) p.set('ano', year);
    if (cat && meta) {
      const slug = (k: string) => k.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      p.set('ocultar', meta.categories.filter((c) => c.key !== cat).map((c) => slug(c.key)).join(','));
    }
    nav(`/mapa?${p}`);
  };

  const t = meta?.totals;
  const cur = hl[active];
  const fmt = (n: number) => n.toLocaleString('pt-BR');

  return (
    <div className="landing">
      <section className="hero">
        <div className="hero__inner">
          <span className="eyebrow-pill"><i /> Almanak Laemmert · {meta ? `${meta.years[0]}–${meta.years[meta.years.length - 1]}` : '1844–1889'}</span>
          <h1 className="hero__title">
            Descubra quem cuidava da saúde no Rio <span className="hero__inline" aria-hidden="true"><span style={{ background: '#c0392b' }} /><span style={{ background: '#2471a3' }} /><span style={{ background: '#d68910' }} /></span> do século XIX
          </h1>
          <p className="hero__lead">
            Médicos, boticários, barbeiros-sangradores, parteiras e drogarias da Corte, ano a ano: onde atendiam,
            com quem se associavam e como se moveram pela cidade.
          </p>
          <form className="hsearch" onSubmit={submit} role="search">
            <label className="hsearch__field hsearch__field--grow">
              <span>Quem ou onde</span>
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nome, firma ou rua" />
            </label>
            <label className="hsearch__field">
              <span>Categoria</span>
              <select value={cat} onChange={(e) => setCat(e.target.value)}>
                <option value="">Todas</option>
                {meta?.categories.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
              </select>
            </label>
            <label className="hsearch__field">
              <span>Ano</span>
              <select value={year} onChange={(e) => setYear(e.target.value)}>
                <option value="">Qualquer</option>
                {meta?.years.map((y) => <option key={y} value={y}>{y}</option>)}
              </select>
            </label>
            <button className="hsearch__btn" aria-label="Buscar no mapa"><IconSearch /></button>
          </form>
        </div>

        <div className="heromap">
          <HeroMap items={hl} active={active} onPick={setActive} />
          <div className="heromap__fade" />
          {cur && (
            <article className="hcard" key={cur.id}>
              <div className="hcard__visual" style={{ '--c': cur.categories[0]?.color } as React.CSSProperties}>
                <span className="rcard__avatar">{initials(cur.name)}</span>
                <span className="hcard__tag">{yearSpan(cur.first, cur.last)}</span>
                <div className="rcard__fav"><FavoriteButton kind="entity" id={cur.id} /></div>
              </div>
              <div className="hcard__body">
                <h3>{cur.name}</h3>
                <p className="hcard__addr"><IconPin width={14} /> {cur.address || 'Rio de Janeiro'}</p>
                <div className="hcard__facts">
                  <span><KindIcon kind={cur.kind} width={13} height={13} /> {cur.categories.map((c) => c.short).slice(0, 2).join(', ')}</span>
                  <span>{cur.years} anos</span>
                  {cur.professionChanges > 0 && <span className="teal"><IconSwap width={13} /> {cur.professionChanges} mudança{cur.professionChanges > 1 ? 's' : ''}</span>}
                </div>
                <div className="hcard__foot">
                  <span className="muted small">{cur.rels > 0 ? `${cur.rels} vínculo${cur.rels > 1 ? 's' : ''}` : 'Perfil completo'}</span>
                  <Link className="pill pill--ghost pill--sm" to={`/perfil/${cur.slug}`}>Ver perfil</Link>
                </div>
              </div>
            </article>
          )}
          {meta && <Link to="/mapa" className="heromap__count" title="Abrir o mapa">{Math.round(meta.totals.entities / 100) / 10} mil</Link>}
        </div>
      </section>

      <section className="statsband" aria-label="O projeto em números">
        <div><strong>{t ? fmt(t.records) : '—'}</strong><span>registros<br />transcritos</span></div>
        <div><strong>{t ? fmt(t.entities) : '—'}</strong><span>pessoas, firmas<br />e instituições</span></div>
        <div><strong>{meta ? meta.years.length : '—'}</strong><span>edições do<br />Almanak</span></div>
        <div><strong>{t ? `${Math.round((t.located / t.records) * 100)}%` : '—'}</strong><span>localizados<br />no mapa</span></div>
      </section>

      <section className="features">
        <div className="features__intro">
          <span className="eyebrow">• Por que explorar</span>
          <h2>Descubra as histórias por trás de cada endereço</h2>
          <p>
            Reunimos quase vinte mil entradas do Almanak Laemmert, corrigimos grafias, juntamos registros da mesma pessoa e
            localizamos cada endereço nas ruas da época. Assim dá para acompanhar trajetórias, sociedades e mudanças de
            profissão ao longo de quatro décadas.
          </p>
          <Link className="pill pill--dark" to="/mapa">Abrir o mapa <IconArrowRight width={14} /></Link>
        </div>
        <div className="features__grid">
          <div className="fcard">
            <div className="fcard__demo"><span className="mini-search"><IconSearch width={14} /> Buscar “Cattete”…</span></div>
            <h3>Busca que entende a grafia antiga</h3>
            <p>“Catete” acha “Cattete”, “Teófilo Otoni” acha a antiga Rua das Violas, e erros de digitação são tolerados.</p>
          </div>
          <div className="fcard">
            <div className="fcard__demo"><span className="mini-badge"><IconSwap width={14} /> Barbeiro → Dentista</span></div>
            <h3>Mudanças de profissão</h3>
            <p>O histórico mostra quando alguém troca de ofício, sem confundir isso com as reclassificações do próprio Almanak.</p>
          </div>
          <div className="fcard fcard--wide">
            <div className="fcard__text">
              <h3>Trajetórias e sociedades</h3>
              <p>Veja cada mudança de endereço no mapa e as parcerias que surgem e terminam: “Fulano & C.”, viúvas que assumem o negócio, firmas que trocam de sócio.</p>
              <div className="fcard__icons"><span><IconMove width={16} /> Mudanças</span><span><IconLink width={16} /> Vínculos</span><span><IconHeart width={16} /> Favoritos</span></div>
            </div>
            <div className="fcard__map" aria-hidden="true">
              <span className="dot" style={{ left: '18%', top: '30%' }} /><span className="dot" style={{ left: '42%', top: '58%' }} /><span className="dot" style={{ left: '70%', top: '36%' }} />
              <svg viewBox="0 0 100 60" preserveAspectRatio="none"><path d="M18 18 C 30 40, 36 40, 42 35 S 60 18, 70 22" fill="none" stroke="#ff6b3d" strokeWidth="1.2" strokeDasharray="2 2" /></svg>
            </div>
          </div>
        </div>
      </section>

      {meta && (
        <section className="catband">
          <h2>O que você encontra</h2>
          <div className="catband__list">
            {meta.categories.map((c) => (
              <Link key={c.key} to={`/pessoas?cat=${encodeURIComponent(c.key)}`} className="catpill">
                <i style={{ background: c.color }} />{c.label}<small>{fmt(c.entities ?? 0)}</small>
              </Link>
            ))}
          </div>
        </section>
      )}

      <section className="ctaband">
        <div>
          <h2>Monte sua própria pesquisa</h2>
          <p>Crie uma conta gratuita para salvar pessoas e lugares como favoritos, anotar observações e filtrar o mapa pelos seus favoritos.</p>
        </div>
        <div className="btn-row">
          <Link className="pill pill--light" to="/entrar?modo=cadastro">Criar conta</Link>
          <Link className="pill pill--outline-light" to="/pessoas">Ver diretório</Link>
        </div>
      </section>
    </div>
  );
}
