export default function Spinner({ label = 'Carregando…', inline = false }: { label?: string; inline?: boolean }) {
  return (
    <div className={`spinner ${inline ? 'spinner--inline' : ''}`} role="status" aria-live="polite">
      <span className="spinner__dot" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}
