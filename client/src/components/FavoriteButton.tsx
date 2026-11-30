import { useAuth } from '../lib/auth';
import { IconHeart } from './Icons';

interface Props {
  kind: 'entity' | 'street';
  id: string | number;
  label?: string;
  variant?: 'round' | 'pill';
}

/** Botão de favorito (coração). Sem login, leva para a página de entrada. */
export default function FavoriteButton({ kind, id, label, variant = 'round' }: Props) {
  const { isFavorite, toggleFavorite, user } = useAuth();
  const on = isFavorite(kind, id);
  const text = on ? 'Remover dos favoritos' : user ? 'Salvar nos favoritos' : 'Entre para salvar nos favoritos';
  return (
    <button
      type="button"
      className={`fav fav--${variant} ${on ? 'is-on' : ''}`}
      aria-pressed={on}
      title={text}
      onClick={(e) => { e.stopPropagation(); e.preventDefault(); toggleFavorite(kind, id); }}
    >
      <IconHeart filled={on} width={variant === 'pill' ? 16 : 15} height={variant === 'pill' ? 16 : 15} />
      {variant === 'pill' ? <span>{on ? 'Favorito' : label || 'Favoritar'}</span> : <span className="sr-only">{text}</span>}
    </button>
  );
}
