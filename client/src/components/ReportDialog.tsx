import { useEffect, useRef, useState } from 'react';
import { sendReport } from '../lib/api';
import { IconClose } from './Icons';

export default function ReportDialog({ entityId, entityName, onClose }: { entityId: number; entityName: string; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [message, setMessage] = useState('');
  const [contact, setContact] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [err, setErr] = useState('');

  useEffect(() => {
    const d = ref.current;
    d?.showModal();
    return () => d?.close();
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setState('sending');
    try {
      await sendReport({ entityId, message, contact });
      setState('sent');
    } catch (ex) {
      setErr((ex as Error).message);
      setState('error');
    }
  };

  return (
    <dialog ref={ref} className="dialog" onClose={onClose} aria-labelledby="report-title">
      <div className="dialog__head">
        <h2 id="report-title">Sugerir correção</h2>
        <button className="icon-btn" onClick={onClose} aria-label="Fechar"><IconClose /></button>
      </div>
      {state === 'sent' ? (
        <div className="dialog__body">
          <p>Obrigado! Sua sugestão foi enviada para a equipe do projeto e será revisada.</p>
          <button className="btn btn--primary" onClick={onClose}>Fechar</button>
        </div>
      ) : (
        <form className="dialog__body form" onSubmit={submit}>
          <p className="muted">Sobre: <strong>{entityName}</strong></p>
          <label>O que está errado ou faltando?
            <textarea required minLength={5} rows={5} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Ex.: o nome correto é…, este endereço é de 1858 e não 1857, esta pessoa é a mesma que…" />
          </label>
          <label>Contato (opcional)
            <input type="text" value={contact} onChange={(e) => setContact(e.target.value)} placeholder="E-mail ou nome, caso a equipe precise falar com você" />
          </label>
          <p className="legal">O contato só é visto pela equipe e é apagado 180 dias depois de o relato ser resolvido. <a href="/privacidade" target="_blank" rel="noreferrer">Política de privacidade</a></p>
          {state === 'error' && <p className="error">{err}</p>}
          <div className="btn-row">
            <button type="button" className="btn" onClick={onClose}>Cancelar</button>
            <button type="submit" className="btn btn--primary" disabled={state === 'sending'}>{state === 'sending' ? 'Enviando…' : 'Enviar'}</button>
          </div>
        </form>
      )}
    </dialog>
  );
}
