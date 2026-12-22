import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import Spinner from '../components/Spinner';
import MiniMap from '../components/MiniMap';
import ReportDialog from '../components/ReportDialog';
import { IconFlag, IconLink, IconPin, IconSwap, KindIcon } from '../components/Icons';
import FavoriteButton from '../components/FavoriteButton';
import Cite from '../components/Cite';
import ProfessionLanes from '../components/ProfessionLanes';
import { getProfile } from '../lib/api';
import { groupEntries, KIND_LABEL, PRECISION_LABEL, compactYears, plural, yearSpan } from '../lib/format';
import type { Entry, Profile, ProfileEvent } from '../lib/types';

const EVENT_LABEL: Record<ProfileEvent['type'], string> = {
  inicio: 'Início',
  categoria: 'Nova lista',
  profissao: 'Mudança de ofício',
  mudanca: 'Mudança',
  ausencia: 'Ausência',
  vinculo: 'Vínculo',
  'vinculo-fim': 'Fim de vínculo',
  fim: 'Último registro',
};

const REL_TYPE: Record<string, string> = {
  socio: 'Sociedade', sucessao: 'Sucessão', reorganizacao: 'Reorganização de firma', responsavel: 'Direção / responsável', familia: 'Parentesco', outro: 'Outro vínculo',
};

/** As páginas do Almanak de onde veio o perfil, como estão na planilha. */
const sourceOf = (p: Profile) => [...new Set(p.records.map((r) => r.reference.trim()).filter(Boolean))];

export default function ProfilePage() {
  const { id = '' } = useParams();
  const nav = useNavigate();
  const [p, setP] = useState<Profile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [active, setActive] = useState<number | null>(null);
  const [report, setReport] = useState(false);
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    setP(null);
    setError(null);
    setActive(null);
    getProfile(id).then((x) => {
      // perfil mesclado: troca o endereço antigo pelo atual
      if (id !== x.entity.slug) { nav(`/perfil/${x.entity.slug}`, { replace: true }); return; }
      setP(x); document.title = `${x.entity.name} · Histórias Atlânticas`; }).catch((e) => setError(e.message));
    return () => { document.title = 'Histórias Atlânticas'; };
  }, [id, nav]);

  const color = p?.categories[0]?.color;
  const recordsByYear = useMemo(() => {
    if (!p) return [];
    const m = new Map<number | string, Entry[]>();
    for (const r of groupEntries(p.records)) {
      const k = r.year ?? 's/ano';
      if (!m.has(k)) m.set(k, []);
      m.get(k)!.push(r);
    }
    return [...m.entries()];
  }, [p]);

  if (error) return <div className="page page--narrow"><h1>Perfil não encontrado</h1><p>{error}</p><Link to="/pessoas" className="pill pill--dark">Ver diretório</Link></div>;
  if (!p) return <Spinner label="Carregando perfil…" />;

  const moves = p.events.filter((e) => e.type === 'mudanca').length;
  const visibleRecords = showAll ? recordsByYear : recordsByYear.slice(0, 8);

  return (
    <div className="page profile">
      <nav className="crumbs" aria-label="Navegação">
        <Link to="/pessoas">Pessoas e estabelecimentos</Link> <span aria-hidden="true">/</span> <span>{p.entity.name}</span>
      </nav>

      <header className="profile__head">
        <div className="profile__avatar" style={{ '--c': color } as React.CSSProperties} aria-hidden="true"><KindIcon kind={p.entity.kind} width={30} height={30} /></div>
        <div className="profile__title">
          <div className="entity__kind">{KIND_LABEL[p.entity.kind]}</div>
          <h1>{p.entity.name}</h1>
          <div className="chips">
            {p.categories.map((c) => <span key={c.key} className="chip" style={{ '--c': c.color } as React.CSSProperties}>{c.label}</span>)}
          </div>
        </div>
        <div className="profile__actions">
          <Link className="pill pill--dark" to={`/mapa?e=${p.entity.id}&ano=${p.firstYear ?? ''}`}><IconPin width={14} /> Ver no mapa</Link>
          <FavoriteButton kind="entity" id={p.entity.id} variant="pill" />
          <a className="pill pill--ghost" href="#citar"><IconLink width={14} /> Como citar</a>
          <button className="pill pill--ghost" onClick={() => setReport(true)}><IconFlag width={14} /> Sugerir correção</button>
        </div>
      </header>

      <dl className="stats">
        <div><dt>Período no Almanak</dt><dd>{yearSpan(p.firstYear, p.lastYear)}</dd></div>
        <div><dt>Anos com registro</dt><dd>{p.yearsActive.length}</dd></div>
        <div><dt>Endereços</dt><dd>{p.periods.length}</dd></div>
        <div><dt>Mudanças</dt><dd>{moves}</dd></div>
        <div><dt>Vínculos</dt><dd>{p.relationships.length}</dd></div>
        <div><dt>Mudanças de ofício</dt><dd>{p.professions.changes.filter((c) => c.real).length}</dd></div>
      </dl>
      {p.entity.notes && <p className="profile__notes">{p.entity.notes}</p>}

      <div className="profile__grid">
        <section className="card profile__map" aria-labelledby="h-traj">
          <h2 id="h-traj">Trajetória pela cidade</h2>
          {p.addressNote && <p className="notice notice--warn">{p.addressNote}</p>}
          <MiniMap periods={p.periods} color={color} active={active} onSelect={setActive} />
          <ol className="periods periods--wide">
            {p.periods.map((per, i) => (
              <li key={i} className={active === i ? 'is-current' : ''}>
                <button className="periods__btn" onClick={() => setActive(i)}>
                  <span className="periods__n" style={{ '--c': color } as React.CSSProperties}>{i + 1}</span>
                  <span className="periods__years">{yearSpan(per.from, per.to)}</span>
                  <span className="periods__addr">
                    {per.addressText}
                    {per.currentName && per.currentName !== per.streetName && <small>atual: {per.currentName}</small>}
                    {per.lat == null && <small className="warn">sem localização no mapa</small>}
                    {per.precision === 'aproximada' && <small>{PRECISION_LABEL.aproximada}</small>}
                  </span>
                </button>
                {per.streetId && <Link className="periods__place" to={`/local/${per.streetId}`} aria-label={`Ver quem mais estava em ${per.streetName}`}>rua</Link>}
              </li>
            ))}
          </ol>
        </section>

        <section className="card" aria-labelledby="h-time">
          <h2 id="h-time">Linha do tempo</h2>
          <ol className="events">
            {p.events.map((e, i) => (
              <li key={i} className={`event event--${e.type}`}>
                <span className="event__year">{e.year}</span>
                <span className="event__dot" aria-hidden="true" />
                <div className="event__body">
                  <span className="event__type">{EVENT_LABEL[e.type]}</span>
                  <p>{e.text}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>
      </div>

      {p.professions.spans.length > 0 && p.firstYear && (
        <section className="card" aria-labelledby="h-prof">
          <h2 id="h-prof">Atividades ao longo do tempo</h2>
          <p className="muted small">Em que listas do Almanak este registro aparece a cada ano. As mudanças de ofício ficam destacadas; trocar só de lista (de loja para armazém de drogas, por exemplo) não conta como mudança.</p>
          <ProfessionLanes spans={p.professions.spans} from={p.firstYear} to={p.lastYear!} />
          {p.professions.changes.length > 0 && (
            <ul className="changes">
              {p.professions.changes.map((c) => (
                <li key={c.year} className={c.real ? 'is-real' : ''}><strong>{c.year}</strong> <IconSwap width={14} /> {c.text}</li>
              ))}
            </ul>
          )}
        </section>
      )}

      <section className="card" aria-labelledby="h-rel">
        <h2 id="h-rel">Vínculos, sociedades e sucessões</h2>
        {p.relationships.length === 0 ? (
          <p className="muted">Nenhum vínculo identificado até agora.</p>
        ) : (
          <ul className="relcards">
            {p.relationships.map((r) => (
              <li key={r.id} className="relcard">
                <div className="relcard__type"><IconLink width={16} /> {REL_TYPE[r.type] || r.type}
                  <span className={`tag ${r.status === 'confirmada' ? 'tag--ok' : 'tag--maybe'}`}>{r.status === 'confirmada' ? 'confirmado' : 'possível'}</span>
                </div>
                <div className="relcard__main">
                  <span className="muted">{r.label}</span>{' '}
                  <Link to={`/perfil/${r.other.slug}`}><KindIcon kind={r.other.kind} width={14} height={14} /> {r.other.name}</Link>
                </div>
                <div className="relcard__years">
                  Vínculo: <strong>{yearSpan(r.startYear, r.endYear)}</strong>
                  {r.other.firstYear && <> · {r.other.name.length > 30 ? 'outra parte' : r.other.name} no Almanak: {yearSpan(r.other.firstYear, r.other.lastYear)}</>}
                </div>
                {r.evidence && <p className="relcard__evidence">{r.evidence}</p>}
              </li>
            ))}
          </ul>
        )}
        <p className="hint">Vínculos “possíveis” foram detectados automaticamente (nomes na razão social, endereço em comum, anúncios) e ainda aguardam confirmação da equipe.</p>
      </section>

      <div className="profile__grid">
        {p.nameVariants.length > 1 && (
          <section className="card" aria-labelledby="h-names">
            <h2 id="h-names">Grafias registradas</h2>
            <ul className="variants">
              {p.nameVariants.map((v) => <li key={v.name}><strong>{v.name}</strong> <span className="muted">{compactYears(v.years)}</span></li>)}
            </ul>
          </section>
        )}
        {p.ads.length > 0 && (
          <section className="card" aria-labelledby="h-ads">
            <h2 id="h-ads">Anúncios</h2>
            {p.ads.map((a) => (
              <figure key={a.text} className="ad">
                <blockquote>“{a.text}”</blockquote>
                <figcaption>{compactYears(a.years)}</figcaption>
              </figure>
            ))}
          </section>
        )}
      </div>

      <section className="card" aria-labelledby="h-src">
        <h2 id="h-src">Registros no Almanak Laemmert</h2>
        <p className="muted">{plural(recordsByYear.reduce((n, [, rs]) => n + rs.length, 0), 'registro', 'registros')}. Quando o mesmo registro foi transcrito em mais de uma lista, ele aparece uma vez, com todas as listas.</p>
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Ano</th><th>Listas</th><th>Nome</th><th>Endereço</th><th>Fonte</th></tr></thead>
            <tbody>
              {visibleRecords.flatMap(([y, rs]) => rs.map((r, i) => (
                <tr key={r.id}>
                  <td data-label="Ano">{i === 0 ? y : ''}</td>
                  <td data-label="Listas"><span className="lists">{r.lists.map((c) => <span key={c.key}><span className="dot" style={{ background: c.color }} /> {c.short}</span>)}</span></td>
                  <td data-label="Nome">{r.name}</td>
                  <td data-label="Endereço">{r.address}</td>
                  <td data-label="Fonte" className="muted">{r.reference}</td>
                </tr>
              )))}
            </tbody>
          </table>
        </div>
        {recordsByYear.length > 8 && (
          <button className="pill pill--ghost" onClick={() => setShowAll((s) => !s)}>{showAll ? 'Mostrar menos' : `Mostrar todos os ${recordsByYear.length} anos`}</button>
        )}
      </section>

      <Cite what={{ title: p.entity.name, path: `/perfil/${p.entity.slug}` }} source={sourceOf(p)} />

      {report && <ReportDialog entityId={p.entity.id} entityName={p.entity.name} onClose={() => setReport(false)} />}
    </div>
  );
}
