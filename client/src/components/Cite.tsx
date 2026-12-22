import { useState } from 'react';
import { Link } from 'react-router-dom';

const MONTHS = ['jan.', 'fev.', 'mar.', 'abr.', 'maio', 'jun.', 'jul.', 'ago.', 'set.', 'out.', 'nov.', 'dez.'];
const today = () => { const d = new Date(); return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`; };

export function CopyText({ label, text, children }: { label: string; text: string; children?: React.ReactNode }) {
  const [state, setState] = useState('');
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setState('Copiado');
    } catch {
      setState('Não foi possível copiar. Selecione o texto.');
    }
    setTimeout(() => setState(''), 3000);
  }
  return (
    <div className="citebox">
      <div className="citebox__head">
        <strong>{label}</strong>
        <span className="citebox__state" role="status">{state}</span>
        <button className="pill pill--ghost pill--sm" onClick={copy} aria-label={`Copiar: ${label}`}>Copiar</button>
      </div>
      <p>{children ?? text}</p>
    </div>
  );
}

/** Referência da página (modelo ABNT para documentos on-line) e da fonte original. */
export default function Cite({ what, source = [] }: { what?: { title: string; path: string }; source?: string[] }) {
  const [all, setAll] = useState(false);
  const url = `${location.origin}${what?.path ?? '/'}`;
  const tail = `Disponível em: ${url}. Acesso em: ${today()}.`;
  const title = what?.title.replace(/\.+$/, '');
  const text = title ? `${title}. In: HISTÓRIAS Atlânticas: a saúde no Rio de Janeiro do século XIX. ${tail}` : `HISTÓRIAS Atlânticas: a saúde no Rio de Janeiro do século XIX. ${tail}`;
  const shown = all ? source : source.slice(0, 4);
  return (
    <section className="card" id="citar" aria-labelledby="h-cite">
      <h2 id="h-cite">Como citar</h2>
      <CopyText label={what ? "Esta página" : "O site"} text={text}>
        {title && <>{title}. <em>In</em>: </>}HISTÓRIAS <strong>Atlânticas</strong>: a saúde no Rio de Janeiro do século XIX. {tail}
      </CopyText>
      {source.length > 0 && (
        <CopyText label="Páginas do Almanak de onde vieram os registros" text={source.join('\n')}>
          {shown.map((s) => <span key={s} className="citebox__line">{s}</span>)}
          {source.length > shown.length && <button className="link-btn" onClick={() => setAll(true)}>Mostrar todas ({source.length})</button>}
        </CopyText>
      )}
      <p className="hint">Para um dado específico, cite também a página do Almanak. Mais em <Link to="/dados">Dados e citação</Link>.</p>
    </section>
  );
}
